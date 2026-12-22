import { adminOrderService } from './adminOrderService';
import { adminGoodsReceiptService } from './adminGoodsReceiptService';
import { deliveryService, type DeliveryResponse, type DeliveryStatus } from './deliveryService';
import { getProductById } from './productService';
import type { ProductResponse } from '../types/adminProduct';
import type { OrderResponse, OrderStatus } from '../types/adminOrder';
import type {
  OrderFulfillmentRecord,
  OrderFulfillmentStatus,
  AssignedOrderSerialItem,
  CarrierHandoverInfo,
  CarrierTrackingEvent,
} from '../types/orderFulfillment';

const LEGACY_STORAGE_KEYS = [
  'pcstore_order_fulfillment_records_v1',
  'pcstore_order_fulfillment_records_v2',
];

// In-memory session cache derived strictly from Backend OrderResponse & DeliveryResponse
const fulfillmentCache = new Map<number, OrderFulfillmentRecord>();

// Clear any legacy localStorage mock caches on module load
try {
  LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
} catch {
  // ignore storage access errors
}

function extractAssignedSerialsFromOrder(order: OrderResponse): AssignedOrderSerialItem[] {
  const result: AssignedOrderSerialItem[] = [];
  const serialStatus: AssignedOrderSerialItem['status'] =
    order.status === 'COMPLETED'
      ? 'SOLD'
      : order.status === 'DELIVERING'
      ? 'PACKED'
      : 'ASSIGNED';

  (order.items || []).forEach((item) => {
    (item.serialNumbers || []).forEach((sn, idx) => {
      result.push({
        id: `${order.id}-${item.id}-${sn}-${idx}`,
        orderId: order.id,
        orderCode: order.code,
        orderItemId: item.id,
        productId: item.productId,
        productName: item.productName,
        productCode: item.productCode,
        productPrice: item.unitPrice,
        serialNumber: sn,
        receiptDate: order.lastModifiedDate || order.createdDate || '',
        assignedAt: order.lastModifiedDate || order.createdDate || new Date().toISOString(),
        assignedBy: 'Hệ thống',
        status: serialStatus,
      });
    });
  });

  return result;
}

function areAllItemsAssignedSerials(order: OrderResponse): boolean {
  const items = order.items || [];
  if (items.length === 0) return false;
  return items.every((item) => (item.serialNumbers?.length || 0) >= item.quantity);
}

/**
 * Chuyển trạng thái vận đơn đúng theo máy trạng thái BE:
 * PICKED_UP -> IN_TRANSIT -> DELIVERED (không nhảy thẳng PICKED_UP -> DELIVERED)
 * PICKED_UP / IN_TRANSIT -> RETURNED
 */
async function transitionDeliveryToTarget(
  delivery: DeliveryResponse,
  targetStatus: DeliveryStatus
): Promise<DeliveryResponse> {
  if (delivery.status === targetStatus) {
    return delivery;
  }
  let current = delivery;
  if (targetStatus === 'DELIVERED' && current.status === 'PICKED_UP') {
    current = await deliveryService.updateDeliveryStatus(current.id, 'IN_TRANSIT');
  }
  if (current.status === targetStatus) {
    return current;
  }
  return deliveryService.updateDeliveryStatus(current.id, targetStatus);
}

function deriveFulfillmentStatusFromOrder(order: OrderResponse): {
  fulfillmentStatus: OrderFulfillmentStatus;
  stage: 1 | 2 | 3 | 4;
  stageName: string;
} {
  switch (order.status) {
    case 'PENDING':
      return {
        fulfillmentStatus: 'PENDING_REVIEW',
        stage: 2,
        stageName: 'GĐ 2: Thẩm định đơn hàng',
      };
    case 'CONFIRMED':
      return {
        fulfillmentStatus: 'READY_TO_PACK',
        stage: 3,
        stageName: 'GĐ 3: Chờ kho soạn hàng & Đóng gói',
      };
    case 'DELIVERING':
      if (areAllItemsAssignedSerials(order)) {
        return {
          fulfillmentStatus: 'PACKED_WAITING_HANDOVER',
          stage: 3,
          stageName: 'GĐ 3: Đóng gói hoàn tất - Chờ bàn giao ĐVVC',
        };
      }
      return {
        fulfillmentStatus: 'PACKING_IN_PROGRESS',
        stage: 3,
        stageName: 'GĐ 3: Soạn hàng FIFO & Đóng gói',
      };
    case 'COMPLETED':
      return {
        fulfillmentStatus: 'COMPLETED',
        stage: 4,
        stageName: 'GĐ 4: Hoàn tất quy trình bán hàng',
      };
    case 'RETURNED':
      return {
        fulfillmentStatus: 'DELIVERY_FAILED_RETURNED',
        stage: 4,
        stageName: 'GĐ 4: Giao thất bại - Hoàn về kho',
      };
    case 'CANCELLED':
    case 'REJECTED':
      return {
        fulfillmentStatus: 'OUT_OF_STOCK_CANCELLED',
        stage: 2,
        stageName: 'GĐ 2: Đã hủy / Từ chối đơn',
      };
    default:
      return {
        fulfillmentStatus: 'PENDING_REVIEW',
        stage: 2,
        stageName: 'GĐ 2: Thẩm định đơn hàng',
      };
  }
}

export const orderFulfillmentService = {
  /**
   * Lấy danh sách hồ sơ fulfillment hiện tại trong bộ nhớ phiên (đồng bộ từ Backend)
   */
  getFulfillments(): OrderFulfillmentRecord[] {
    return Array.from(fulfillmentCache.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  },

  /**
   * Lấy chi tiết hồ sơ fulfillment theo Order ID hoặc Code
   */
  getFulfillmentByOrderId(idOrCode: number | string): OrderFulfillmentRecord | undefined {
    const numId = Number(idOrCode);
    if (!Number.isNaN(numId) && fulfillmentCache.has(numId)) {
      return fulfillmentCache.get(numId);
    }
    const strCode = String(idOrCode);
    for (const rec of fulfillmentCache.values()) {
      if (rec.orderCode === strCode) return rec;
    }
    return undefined;
  },

  /**
   * Xóa hồ sơ fulfillment khi đơn hàng bị xóa khỏi hệ thống
   */
  removeFulfillmentRecord(idOrCode: number | string): void {
    const numId = Number(idOrCode);
    if (!Number.isNaN(numId)) {
      fulfillmentCache.delete(numId);
    }
    const strCode = String(idOrCode);
    for (const [key, rec] of fulfillmentCache.entries()) {
      if (rec.orderCode === strCode) {
        fulfillmentCache.delete(key);
      }
    }
  },

  /**
   * Đồng bộ hồ sơ fulfillment từ dữ liệu OrderResponse thật của Backend
   */
  ensureFulfillmentRecord(order: OrderResponse): OrderFulfillmentRecord {
    const existing = fulfillmentCache.get(order.id);
    const derived = deriveFulfillmentStatusFromOrder(order);
    const assignedFromBackend = extractAssignedSerialsFromOrder(order);

    if (existing) {
      // Giữ lại thông tin vận đơn nếu đã được đồng bộ từ /api/deliveries cho đơn DELIVERING
      const hasCarrierHandover = Boolean(existing.carrierInfo) && order.status === 'DELIVERING';
      const nextStatus: OrderFulfillmentStatus = hasCarrierHandover
        ? existing.fulfillmentStatus
        : derived.fulfillmentStatus;
      const nextStage: 1 | 2 | 3 | 4 = hasCarrierHandover ? existing.stage : derived.stage;
      const nextStageName = hasCarrierHandover ? existing.stageName : derived.stageName;

      const updated: OrderFulfillmentRecord = {
        ...existing,
        orderCode: order.code,
        orderType: order.type,
        customerName: order.customerName || order.recipientName,
        customerPhone: order.customerPhone || order.recipientPhone,
        customerEmail: order.customerEmail || undefined,
        recipientName: order.recipientName,
        recipientPhone: order.recipientPhone,
        address: order.address,
        note: order.note || undefined,
        totalAmount: order.totalAmount,
        finalAmount: order.finalAmount,
        backendStatus: order.status,
        stage: nextStage,
        stageName: nextStageName,
        fulfillmentStatus: nextStatus,
        assignedSerials:
          assignedFromBackend.length > 0 ? assignedFromBackend : existing.assignedSerials,
      };
      fulfillmentCache.set(order.id, updated);
      return updated;
    }

    const newRecord: OrderFulfillmentRecord = {
      orderId: order.id,
      orderCode: order.code,
      orderType: order.type,
      customerName: order.customerName || order.recipientName,
      customerPhone: order.customerPhone || order.recipientPhone,
      customerEmail: order.customerEmail || undefined,
      recipientName: order.recipientName,
      recipientPhone: order.recipientPhone,
      address: order.address,
      note: order.note || undefined,
      totalAmount: order.totalAmount,
      finalAmount: order.finalAmount,
      createdAt: order.createdDate || new Date().toISOString(),
      stage: derived.stage,
      stageName: derived.stageName,
      fulfillmentStatus: derived.fulfillmentStatus,
      backendStatus: order.status,
      assignedSerials: assignedFromBackend,
      carrierTimeline: [
        {
          id: `evt-${order.id}-init`,
          timestamp: order.createdDate || new Date().toISOString(),
          statusTitle: 'Khởi tạo đơn đặt hàng',
          description: 'Khách hàng đặt hàng trực tuyến trên hệ thống.',
          actorRole: 'KHÁCH HÀNG',
          actorName: order.customerName || order.recipientName,
        },
      ],
    };

    fulfillmentCache.set(order.id, newRecord);
    return newRecord;
  },

  /**
   * GIAI ĐOẠN 2 - BƯỚC 2: Kiểm tra số lượng tồn kho khả dụng thực tế từ Backend
   * - Sản phẩm thường: đếm serial IN_STOCK của chính sản phẩm đó.
   * - Bộ PC có cấu hình linh kiện (productType === 'PC' & items.length > 0):
   *   không tính tồn kho cho dòng bộ PC, mà kiểm tra tồn kho theo từng linh kiện cấu thành.
   */
  async checkStockAvailability(order: OrderResponse): Promise<{
    isAvailable: boolean;
    itemsCheck: {
      productId: number;
      productName: string;
      productCode: string;
      requestedQty: number;
      inStockQty: number;
      isSufficient: boolean;
      isPcBundle?: boolean;
      components?: {
        productId: number;
        productName: string;
        productCode: string;
        requestedQty: number;
        inStockQty: number;
        isSufficient: boolean;
      }[];
    }[];
  }> {
    const items = order.items || [];
    const uniqueOrderProductIds = Array.from(new Set(items.map((it) => it.productId)));

    // 1. Nạp chi tiết sản phẩm để nhận diện bộ PC có danh sách linh kiện cấu thành
    const productDetailEntries = await Promise.all(
      uniqueOrderProductIds.map(async (productId) => {
        try {
          const detail = await getProductById(productId);
          return [productId, detail] as const;
        } catch {
          return [productId, null as ProductResponse | null] as const;
        }
      })
    );
    const productDetailMap = new Map<number, ProductResponse | null>(productDetailEntries);

    // 2. Gom toàn bộ leaf productIds cần kiểm tra serial IN_STOCK (linh kiện con của PC + sản phẩm thường)
    const leafProductIds = new Set<number>();
    const totalDemandByLeaf = new Map<number, number>();

    items.forEach((item) => {
      const detail = productDetailMap.get(item.productId);
      const isPcBundle =
        detail?.productType === 'PC' &&
        Array.isArray(detail.items) &&
        detail.items.length > 0;

      if (isPcBundle && detail?.items) {
        detail.items.forEach((comp) => {
          const compNeed = Math.max(1, Number(comp.quantity) || 1) * Math.max(1, item.quantity || 1);
          leafProductIds.add(comp.productId);
          totalDemandByLeaf.set(comp.productId, (totalDemandByLeaf.get(comp.productId) || 0) + compNeed);
        });
      } else {
        const need = Math.max(1, item.quantity || 1);
        leafProductIds.add(item.productId);
        totalDemandByLeaf.set(item.productId, (totalDemandByLeaf.get(item.productId) || 0) + need);
      }
    });

    const stockEntries = await Promise.all(
      Array.from(leafProductIds).map(async (productId) => {
        const res = await adminGoodsReceiptService.getActiveSerialsByProduct(productId, {
          status: 'IN_STOCK',
          page: 0,
          size: 1,
        });
        return [productId, Number(res.totalElements ?? res.content?.length ?? 0)] as const;
      })
    );

    const stockMap = new Map<number, number>(stockEntries);

    const itemsCheck = items.map((item) => {
      const detail = productDetailMap.get(item.productId);
      const isPcBundle =
        detail?.productType === 'PC' &&
        Array.isArray(detail.items) &&
        detail.items.length > 0;

      if (isPcBundle && detail?.items) {
        let minBuildableSets = Number.POSITIVE_INFINITY;
        const components = detail.items.map((comp) => {
          const unitCompQty = Math.max(1, Number(comp.quantity) || 1);
          const requestedQty = unitCompQty * Math.max(1, item.quantity || 1);
          const inStockQty = stockMap.get(comp.productId) ?? 0;
          const totalDemand = totalDemandByLeaf.get(comp.productId) ?? requestedQty;
          const isSufficient = inStockQty >= totalDemand;
          minBuildableSets = Math.min(minBuildableSets, Math.floor(inStockQty / unitCompQty));
          return {
            productId: comp.productId,
            productName: comp.productName || `Linh kiện #${comp.productId}`,
            productCode: comp.productCode || `SP-${comp.productId}`,
            requestedQty,
            inStockQty,
            isSufficient,
          };
        });

        const buildableQty = Number.isFinite(minBuildableSets) ? minBuildableSets : 0;
        return {
          productId: item.productId,
          productName: item.productName,
          productCode: item.productCode,
          requestedQty: item.quantity,
          inStockQty: buildableQty,
          isSufficient: components.every((c) => c.isSufficient),
          isPcBundle: true,
          components,
        };
      }

      const inStockQty = stockMap.get(item.productId) ?? 0;
      const totalDemand = totalDemandByLeaf.get(item.productId) ?? item.quantity;
      return {
        productId: item.productId,
        productName: item.productName,
        productCode: item.productCode,
        requestedQty: item.quantity,
        inStockQty,
        isSufficient: inStockQty >= totalDemand,
        isPcBundle: false,
      };
    });

    return {
      isAvailable: itemsCheck.every((it) =>
        it.isPcBundle && it.components ? it.components.every((c) => c.isSufficient) : it.isSufficient
      ),
      itemsCheck,
    };
  },

  /**
   * GIAI ĐOẠN 2 - BƯỚC 3 (NHÁNH CÒN HÀNG):
   * Nhân viên bán hàng xác nhận đơn đặt hàng trên Backend và chuyển sang kho đóng gói
   */
  async approveOrderToPackaging(
    orderId: number,
    payload: {
      staffName: string;
      notes?: string;
      stockCheckResult?: unknown;
    }
  ): Promise<OrderFulfillmentRecord> {
    // Bắt buộc đồng bộ Backend trước — nếu BE từ chối sẽ ném lỗi về UI
    const updatedOrder = await adminOrderService.updateOrderStatus(orderId, 'CONFIRMED');
    const baseRecord = this.ensureFulfillmentRecord(updatedOrder);
    const now = new Date().toISOString();

    const updatedTimeline: CarrierTrackingEvent[] = [
      ...baseRecord.carrierTimeline,
      {
        id: `evt-${orderId}-${Date.now()}`,
        timestamp: now,
        statusTitle: 'Bán hàng xác nhận đơn & Gửi yêu cầu đóng gói xuống kho',
        description: `Nhân viên bán hàng ${payload.staffName} đã thẩm định tồn kho khả dụng đáp ứng đủ và xác nhận đơn.${payload.notes ? ` (Ghi chú: ${payload.notes})` : ''}`,
        actorRole: 'NHÂN VIÊN BÁN HÀNG',
        actorName: payload.staffName,
      },
    ];

    const updatedRecord: OrderFulfillmentRecord = {
      ...baseRecord,
      stage: 3,
      stageName: 'GĐ 3: Chờ kho soạn hàng & Đóng gói',
      fulfillmentStatus: 'READY_TO_PACK',
      backendStatus: updatedOrder.status,
      appraisalStaffName: payload.staffName,
      appraisalAt: now,
      appraisalNotes: payload.notes || 'Tồn kho khả dụng đầy đủ, chuyển yêu cầu đóng gói sang kho.',
      stockCheckResult: payload.stockCheckResult as OrderFulfillmentRecord['stockCheckResult'],
      carrierTimeline: updatedTimeline,
    };

    fulfillmentCache.set(orderId, updatedRecord);
    return updatedRecord;
  },

  /**
   * GIAI ĐOẠN 2 - BƯỚC 3 (NHÁNH HẾT HÀNG):
   * Nhân viên bán hàng cập nhật hủy đơn trên Backend sau khi khách hàng đồng ý hủy
   */
  async cancelOrderOutOfStock(
    orderId: number,
    payload: {
      staffName: string;
      cancellationReason: string;
      customerAgreed: boolean;
    }
  ): Promise<OrderFulfillmentRecord> {
    if (!payload.customerAgreed) {
      throw new Error('Cần có xác nhận đồng ý hủy đơn từ khách hàng trước khi hủy.');
    }

    // Bắt buộc đồng bộ Backend trước
    const updatedOrder = await adminOrderService.updateOrderStatus(orderId, 'CANCELLED');
    const baseRecord = this.ensureFulfillmentRecord(updatedOrder);
    const now = new Date().toISOString();

    const updatedTimeline: CarrierTrackingEvent[] = [
      ...baseRecord.carrierTimeline,
      {
        id: `evt-${orderId}-${Date.now()}-1`,
        timestamp: now,
        statusTitle: 'Thẩm định tồn kho: Hết hàng tồn khả dụng',
        description: `Nhân viên bán hàng ${payload.staffName} kiểm tra tồn kho không đủ đáp ứng và đề xuất hủy đơn.`,
        actorRole: 'NHÂN VIÊN BÁN HÀNG',
        actorName: payload.staffName,
      },
      {
        id: `evt-${orderId}-${Date.now()}-2`,
        timestamp: now,
        statusTitle: 'Khách hàng đồng ý hủy đơn đặt hàng',
        description: `Lý do: ${payload.cancellationReason}. Đã cập nhật trạng thái HỦY ĐƠN trên hệ thống.`,
        actorRole: 'KHÁCH HÀNG',
      },
    ];

    const updatedRecord: OrderFulfillmentRecord = {
      ...baseRecord,
      stage: 2,
      stageName: 'GĐ 2: Hết hàng - Đã hủy đơn',
      fulfillmentStatus: 'OUT_OF_STOCK_CANCELLED',
      backendStatus: updatedOrder.status,
      appraisalStaffName: payload.staffName,
      appraisalAt: now,
      cancellationReason: payload.cancellationReason,
      customerCancellationAgreed: payload.customerAgreed,
      carrierTimeline: updatedTimeline,
    };

    fulfillmentCache.set(orderId, updatedRecord);
    return updatedRecord;
  },

  /**
   * GIAI ĐOẠN 3 - BƯỚC 2: Lấy hàng theo nguyên tắc "Nhập trước - Xuất trước" (FIFO)
   * Truy vấn trực tiếp các mã Serial trạng thái IN_STOCK từ Backend, sắp xếp tăng dần theo ngày tạo (createdDate,asc)
   */
  async getFifoAvailableSerials(
    productId: number,
    quantityNeeded = 1
  ): Promise<
    {
      serialNumber: string;
      serialId: number;
      receiptCode: string;
      receiptDate: string;
      warehouseLocation: string;
      isFifoRecommended: boolean;
    }[]
  > {
    const fetchSize = Math.max(quantityNeeded + 20, 50);
    const res = await adminGoodsReceiptService.getActiveSerialsByProduct(productId, {
      status: 'IN_STOCK',
      page: 0,
      size: fetchSize,
      sort: ['createdDate,asc'],
    });

    const serials = (res.content || []).filter(
      (ser) => !ser.isTerminated && !ser.terminated && ser.status === 'IN_STOCK'
    );

    // Đảm bảo sắp xếp FIFO (nhập sớm nhất lên đầu)
    serials.sort((a, b) => {
      const timeA = a.createdDate ? new Date(a.createdDate).getTime() : 0;
      const timeB = b.createdDate ? new Date(b.createdDate).getTime() : 0;
      return timeA !== timeB ? timeA - timeB : a.id - b.id;
    });

    return serials.map((ser, idx) => {
      const dateStr = ser.createdDate
        ? new Date(ser.createdDate).toLocaleDateString('vi-VN')
        : '---';
      return {
        serialNumber: ser.serialNumber,
        serialId: ser.id,
        receiptCode: ser.receiptItemId ? `PN-#${ser.receiptItemId}` : 'Kho chính',
        receiptDate: dateStr,
        warehouseLocation: 'Kho chính',
        isFifoRecommended: idx < quantityNeeded,
      };
    });
  },

  /**
   * GIAI ĐOẠN 3 - BƯỚC 3 & 4: Nhân viên kho quét mã Serial & Đóng gói sản phẩm hoàn tất
   */
  async confirmPackaging(
    orderId: number,
    payload: {
      warehouseStaffName: string;
      assignedSerials: AssignedOrderSerialItem[];
      packingNotes?: string;
      boxWeightKg?: number;
      boxDimensionsCm?: string;
    }
  ): Promise<OrderFulfillmentRecord> {
    const itemSerialsMap: Record<number, string[]> = {};
    payload.assignedSerials.forEach((s) => {
      if (s.orderItemId && s.serialNumber) {
        if (!itemSerialsMap[s.orderItemId]) {
          itemSerialsMap[s.orderItemId] = [];
        }
        itemSerialsMap[s.orderItemId].push(s.serialNumber.trim());
      }
    });

    if (Object.keys(itemSerialsMap).length === 0) {
      throw new Error('Vui lòng quét đầy đủ mã serial cho các sản phẩm trước khi xác nhận đóng gói.');
    }

    // Bắt buộc gọi Backend assignSerials trước — nếu serial không hợp lệ / không IN_STOCK sẽ ném lỗi về UI
    const updatedOrder = await adminOrderService.assignSerials(orderId, itemSerialsMap);
    const baseRecord = this.ensureFulfillmentRecord(updatedOrder);
    const now = new Date().toISOString();

    const serialListText = payload.assignedSerials
      .map((s) => `${s.productName} (SN: ${s.serialNumber})`)
      .join(', ');

    const updatedTimeline: CarrierTrackingEvent[] = [
      ...baseRecord.carrierTimeline,
      {
        id: `evt-${orderId}-${Date.now()}-pack1`,
        timestamp: now,
        statusTitle: 'Lấy hàng theo nguyên tắc FIFO & Quét mã Serial',
        description: `Nhân viên kho ${payload.warehouseStaffName} đã gán mã Serial vào đơn hàng: ${serialListText}.`,
        actorRole: 'NHÂN VIÊN KHO',
        actorName: payload.warehouseStaffName,
      },
      {
        id: `evt-${orderId}-${Date.now()}-pack2`,
        timestamp: now,
        statusTitle: 'Đóng gói kiện hàng thành công & Chờ bàn giao ĐVVC',
        description: `Kiện hàng đã được đóng gói hoàn tất. Kích thước: ${payload.boxDimensionsCm || '40x30x20 cm'}, Trọng lượng: ${payload.boxWeightKg || 2.5} kg.`,
        actorRole: 'NHÂN VIÊN KHO',
        actorName: payload.warehouseStaffName,
      },
    ];

    const updatedRecord: OrderFulfillmentRecord = {
      ...baseRecord,
      stage: 3,
      stageName: 'GĐ 3: Đóng gói hoàn tất - Chờ bàn giao ĐVVC',
      fulfillmentStatus: 'PACKED_WAITING_HANDOVER',
      backendStatus: updatedOrder.status,
      warehouseStaffName: payload.warehouseStaffName,
      packedAt: now,
      packingNotes: payload.packingNotes,
      boxWeightKg: payload.boxWeightKg,
      boxDimensionsCm: payload.boxDimensionsCm,
      packingChecklistCompleted: true,
      assignedSerials: payload.assignedSerials.map((s) => ({ ...s, status: 'PACKED' })),
      carrierTimeline: updatedTimeline,
    };

    fulfillmentCache.set(orderId, updatedRecord);
    return updatedRecord;
  },

  /**
   * GIAI ĐOẠN 3 - BƯỚC 5 & GIAI ĐOẠN 4 - BƯỚC 1:
   * Bàn giao đơn hàng cho ĐVVC ngoài hệ thống
   */
  async handoverToCarrier(
    orderId: number,
    payload: {
      carrierName: string;
      carrierCode?: string;
      trackingNumber: string;
      driverName?: string;
      driverPhone?: string;
      licensePlate?: string;
      handoverStaffName: string;
      handoverNotes?: string;
      shippingFee?: number;
      estimatedDeliveryDate?: string;
    }
  ): Promise<OrderFulfillmentRecord> {
    // 1. Tạo hoặc cập nhật vận đơn thật trên Backend (/api/deliveries)
    // Khi tạo vận đơn mới, BE OrderDeliveryHandler tự động chuyển đơn sang DELIVERING & serial sang DELIVERING
    const existingDelivery = await deliveryService.getDeliveryByResource('ORDER', orderId);
    let updatedOrder: OrderResponse;
    if (existingDelivery) {
      await deliveryService.updateDeliveryMetadata(existingDelivery.id, {
        carrierName: payload.carrierName,
        trackingCode: payload.trackingNumber,
        shippingFee: payload.shippingFee ?? 0,
      });
      updatedOrder = await adminOrderService.getOrderById(orderId);
      if (updatedOrder.status !== 'DELIVERING') {
        updatedOrder = await adminOrderService.handoverToCarrier(orderId);
      }
    } else {
      await deliveryService.createDelivery({
        resourceType: 'ORDER',
        resourceId: orderId,
        carrierName: payload.carrierName,
        trackingCode: payload.trackingNumber,
        shippingFee: payload.shippingFee ?? 0,
      });
      updatedOrder = await adminOrderService.getOrderById(orderId);
    }
    const baseRecord = this.ensureFulfillmentRecord(updatedOrder);
    const now = new Date().toISOString();

    const carrierInfo: CarrierHandoverInfo = {
      carrierName: payload.carrierName,
      carrierCode: payload.carrierCode,
      trackingNumber: payload.trackingNumber,
      driverName: payload.driverName,
      driverPhone: payload.driverPhone,
      licensePlate: payload.licensePlate,
      handoverStaffName: payload.handoverStaffName,
      handoverAt: now,
      handoverNotes: payload.handoverNotes,
      shippingFee: payload.shippingFee,
      estimatedDeliveryDate: payload.estimatedDeliveryDate,
    };

    const updatedTimeline: CarrierTrackingEvent[] = [
      ...baseRecord.carrierTimeline,
      {
        id: `evt-${orderId}-${Date.now()}-handover`,
        timestamp: now,
        statusTitle: `Bàn giao kiện hàng cho ĐVVC: ${payload.carrierName}`,
        description: `Nhân viên kho ${payload.handoverStaffName} đã bàn giao kiện hàng cho đối tác vận chuyển. Mã vận đơn: ${payload.trackingNumber}.`,
        actorRole: 'NHÂN VIÊN KHO',
        actorName: payload.handoverStaffName,
      },
    ];

    const updatedRecord: OrderFulfillmentRecord = {
      ...baseRecord,
      stage: 4,
      stageName: 'GĐ 4: Vận chuyển (ĐVVC ngoài)',
      fulfillmentStatus: 'HANDED_OVER_TO_CARRIER',
      backendStatus: updatedOrder.status,
      carrierInfo,
      assignedSerials: baseRecord.assignedSerials.map((s) => ({ ...s, status: 'HANDED_OVER' })),
      carrierTimeline: updatedTimeline,
    };

    fulfillmentCache.set(orderId, updatedRecord);
    return updatedRecord;
  },

  /**
   * Đồng bộ danh sách đơn hàng & vận đơn thực tế từ Backend
   */
  /**
   * Lấy danh sách vận đơn ORDER phân trang từ GET /api/deliveries (chỉ tải chi tiết đơn cho trang hiện tại)
   */
  async getDeliveriesPage(params: {
    page?: number;
    size?: number;
    status?: DeliveryStatus;
    carrierName?: string;
    keyword?: string;
    fromDate?: string;
    toDate?: string;
  } = {}): Promise<{
    items: OrderFulfillmentRecord[];
    totalElements: number;
    totalPages: number;
  }> {
    const page = params.page ?? 0;
    const size = params.size ?? 10;

    const deliveryPage = await deliveryService.getDeliveries({
      resourceType: 'ORDER',
      page,
      size,
      status: params.status,
      carrierName: params.carrierName,
      keyword: params.keyword?.trim() || undefined,
      fromDate: params.fromDate,
      toDate: params.toDate,
    });

    const deliveries = deliveryPage?.content || [];
    const orderEntries = await Promise.all(
      deliveries.map(async (d) => {
        const order = await adminOrderService.getOrderById(d.resourceId).catch(() => null);
        return [d.resourceId, order] as const;
      })
    );
    const orderMap = new Map<number, OrderResponse | null>(orderEntries);

    const mapDeliveryStatus = (st: DeliveryStatus): OrderFulfillmentStatus => {
      if (st === 'DELIVERED') return 'COMPLETED';
      if (st === 'IN_TRANSIT') return 'SHIPPING_IN_TRANSIT';
      if (st === 'RETURNED') return 'DELIVERY_FAILED_RETURNED';
      return 'HANDED_OVER_TO_CARRIER';
    };

    const items: OrderFulfillmentRecord[] = [];
    for (const deliv of deliveries) {
      const order = orderMap.get(deliv.resourceId);
      const baseRec = order
        ? this.ensureFulfillmentRecord(order)
        : fulfillmentCache.get(deliv.resourceId);
      if (!baseRec) continue;

      const mappedStatus = mapDeliveryStatus(deliv.status);
      const updated: OrderFulfillmentRecord = {
        ...baseRec,
        stage: 4,
        stageName:
          mappedStatus === 'COMPLETED'
            ? 'GĐ 4: Hoàn tất quy trình bán hàng'
            : mappedStatus === 'DELIVERY_FAILED_RETURNED'
              ? 'GĐ 4: Giao thất bại - Hoàn về kho'
              : 'GĐ 4: Vận chuyển (ĐVVC ngoài)',
        fulfillmentStatus: mappedStatus,
        backendStatus:
          deliv.status === 'DELIVERED'
            ? 'COMPLETED'
            : deliv.status === 'RETURNED'
              ? 'RETURNED'
              : baseRec.backendStatus,
        carrierInfo: {
          ...(baseRec.carrierInfo || {
            carrierName: deliv.carrierName || 'ĐVVC ngoài',
            trackingNumber: deliv.trackingCode || `VD-${deliv.id}`,
            handoverStaffName: 'Hệ thống',
            handoverAt: deliv.createdDate || new Date().toISOString(),
          }),
          carrierName: deliv.carrierName || baseRec.carrierInfo?.carrierName || 'ĐVVC ngoài',
          trackingNumber: deliv.trackingCode || baseRec.carrierInfo?.trackingNumber || `VD-${deliv.id}`,
          shippingFee: deliv.shippingFee ?? baseRec.carrierInfo?.shippingFee ?? 0,
        },
      };
      fulfillmentCache.set(deliv.resourceId, updated);
      items.push(updated);
    }

    const totalElements = Number(deliveryPage?.totalElements ?? items.length);
    const totalPages = Math.max(1, Number(deliveryPage?.totalPages ?? Math.ceil(totalElements / size)));
    return { items, totalElements, totalPages };
  },

  /**
   * Lấy danh sách đơn DELIVERING chờ bàn giao phân trang từ GET /api/orders
   */
  async getWaitingHandoverOrdersPage(params: {
    page?: number;
    size?: number;
    keyword?: string;
    type?: 'ONLINE' | 'IN_STORE';
    fromDate?: string;
    toDate?: string;
  } = {}): Promise<{
    items: OrderFulfillmentRecord[];
    totalElements: number;
    totalPages: number;
  }> {
    const page = params.page ?? 0;
    const size = params.size ?? 10;

    const ordersPage = await adminOrderService.getAllOrders({
      status: 'DELIVERING',
      page,
      size,
      keyword: params.keyword?.trim() || undefined,
      type: params.type,
      fromDate: params.fromDate,
      toDate: params.toDate,
      sort: ['createdDate,desc'],
    });

    const orders = ordersPage?.content || [];
    const deliveryChecks = await Promise.all(
      orders.map(async (o) => {
        const deliv = await deliveryService.getDeliveryByResource('ORDER', o.id).catch(() => null);
        return [o.id, deliv] as const;
      })
    );
    const deliveryMap = new Map<number, DeliveryResponse | null>(deliveryChecks);

    const items: OrderFulfillmentRecord[] = [];
    for (const order of orders) {
      const rec = this.ensureFulfillmentRecord(order);
      const deliv = deliveryMap.get(order.id);
      if (!deliv) {
        items.push(rec);
      }
    }

    const totalElements = Number(ordersPage?.totalElements ?? items.length);
    const totalPages = Math.max(1, Number(ordersPage?.totalPages ?? Math.ceil(totalElements / size)));
    return { items, totalElements, totalPages };
  },

  /**
   * Lấy tổng số lượng cho 3 tab trên trang Quản lý đơn bàn giao (không phụ thuộc tab đang mở hay phân trang)
   */
  async getHandoverTabCounts(): Promise<{
    waitingHandover: number;
    handedOver: number;
    purchaseReturn: number;
  }> {
    const [
      deliveringOrdersPage,
      orderDeliveriesPage,
      pickedUpPage,
      inTransitPage,
      purchaseReturnPage,
    ] = await Promise.all([
      adminOrderService.getAllOrders({
        status: 'DELIVERING',
        page: 0,
        size: 100,
        sort: ['createdDate,desc'],
      }),
      deliveryService.getDeliveries({
        resourceType: 'ORDER',
        page: 0,
        size: 1,
      }),
      deliveryService.getDeliveries({
        resourceType: 'ORDER',
        status: 'PICKED_UP',
        page: 0,
        size: 100,
      }),
      deliveryService.getDeliveries({
        resourceType: 'ORDER',
        status: 'IN_TRANSIT',
        page: 0,
        size: 100,
      }),
      deliveryService.getDeliveries({
        resourceType: 'PURCHASE_RETURN',
        page: 0,
        size: 1,
      }),
    ]);

    const activeDeliveryOrderIds = new Set<number>([
      ...(pickedUpPage?.content || []).map((d) => d.resourceId),
      ...(inTransitPage?.content || []).map((d) => d.resourceId),
    ]);

    const waitingHandover = (deliveringOrdersPage?.content || []).filter(
      (order) => !activeDeliveryOrderIds.has(order.id) && areAllItemsAssignedSerials(order)
    ).length;

    return {
      waitingHandover,
      handedOver: Number(orderDeliveriesPage?.totalElements ?? 0),
      purchaseReturn: Number(purchaseReturnPage?.totalElements ?? 0),
    };
  },

  async syncFromBackendDeliveries(): Promise<OrderFulfillmentRecord[]> {
    const [deliveryPage, ordersPage] = await Promise.all([
      deliveryService.getDeliveries({ resourceType: 'ORDER', page: 0, size: 100 }),
      adminOrderService.getAllOrders({ page: 0, size: 100 }),
    ]);

    const orderMap = new Map<number, OrderResponse>();
    const activeIds = new Set<number>();
    (ordersPage?.content || []).forEach((o) => {
      orderMap.set(o.id, o);
      activeIds.add(o.id);
      if (o.status === 'CONFIRMED' || o.status === 'DELIVERING' || o.status === 'COMPLETED') {
        this.ensureFulfillmentRecord(o);
      }
    });

    // Dọn các bản ghi không còn nằm trong danh sách trả về từ Backend
    for (const cachedId of Array.from(fulfillmentCache.keys())) {
      if (!activeIds.has(cachedId)) {
        fulfillmentCache.delete(cachedId);
      }
    }

    const mapDeliveryStatus = (st: DeliveryStatus): OrderFulfillmentStatus => {
      if (st === 'DELIVERED') return 'COMPLETED';
      if (st === 'IN_TRANSIT') return 'SHIPPING_IN_TRANSIT';
      if (st === 'RETURNED') return 'DELIVERY_FAILED_RETURNED';
      return 'HANDED_OVER_TO_CARRIER';
    };

    const applyDelivery = (deliv: DeliveryResponse) => {
      let rec = fulfillmentCache.get(deliv.resourceId);
      if (!rec) {
        const order = orderMap.get(deliv.resourceId);
        if (!order) return;
        rec = this.ensureFulfillmentRecord(order);
      }

      const mappedStatus = mapDeliveryStatus(deliv.status);
      const updated: OrderFulfillmentRecord = {
        ...rec,
        stage: 4,
        stageName:
          mappedStatus === 'COMPLETED'
            ? 'GĐ 4: Hoàn tất quy trình bán hàng'
            : mappedStatus === 'DELIVERY_FAILED_RETURNED'
              ? 'GĐ 4: Giao thất bại - Hoàn về kho'
              : 'GĐ 4: Vận chuyển (ĐVVC ngoài)',
        fulfillmentStatus: mappedStatus,
        backendStatus:
          deliv.status === 'DELIVERED'
            ? 'COMPLETED'
            : deliv.status === 'RETURNED'
              ? 'RETURNED'
              : rec.backendStatus,
        carrierInfo: {
          ...(rec.carrierInfo || {
            carrierName: deliv.carrierName || 'ĐVVC ngoài',
            trackingNumber: deliv.trackingCode || `VD-${deliv.id}`,
            handoverStaffName: 'Hệ thống',
            handoverAt: deliv.createdDate || new Date().toISOString(),
          }),
          carrierName: deliv.carrierName || rec.carrierInfo?.carrierName || 'ĐVVC ngoài',
          trackingNumber: deliv.trackingCode || rec.carrierInfo?.trackingNumber || `VD-${deliv.id}`,
          shippingFee: deliv.shippingFee ?? rec.carrierInfo?.shippingFee ?? 0,
        },
      };
      fulfillmentCache.set(deliv.resourceId, updated);
    };

    deliveryPage.content.forEach(applyDelivery);
    return this.getFulfillments();
  },

  /**
   * Cập nhật thông tin mã vận đơn / ĐVVC / cước phí qua PATCH /api/deliveries/{id}
   */
  async updateDeliveryMetadata(
    orderId: number,
    payload: { carrierName?: string; trackingCode?: string; shippingFee?: number }
  ): Promise<DeliveryResponse | null> {
    const existing = await deliveryService.getDeliveryByResource('ORDER', orderId);
    if (!existing) return null;
    const updated = await deliveryService.updateDeliveryMetadata(existing.id, payload);
    const rec = fulfillmentCache.get(orderId);
    if (rec && rec.carrierInfo) {
      fulfillmentCache.set(orderId, {
        ...rec,
        carrierInfo: {
          ...rec.carrierInfo,
          carrierName: updated.carrierName || rec.carrierInfo.carrierName,
          trackingNumber: updated.trackingCode || rec.carrierInfo.trackingNumber,
          shippingFee: updated.shippingFee,
        },
      });
    }
    return updated;
  },

  /**
   * GIAI ĐOẠN 4 - BƯỚC 1 & 2: Cập nhật trạng thái vận đơn trên Backend
   */
  async addCarrierTimelineEvent(
    orderId: number,
    event: {
      statusTitle: string;
      description: string;
      location?: string;
      fulfillmentStatus?: OrderFulfillmentStatus;
    }
  ): Promise<OrderFulfillmentRecord> {
    const record = fulfillmentCache.get(orderId);
    if (!record) {
      throw new Error('Không tìm thấy thông tin đơn hàng cần cập nhật vận đơn.');
    }

    const existingDelivery = await deliveryService.getDeliveryByResource('ORDER', orderId);
    const targetStatus: DeliveryStatus | null =
      event.fulfillmentStatus === 'SHIPPING_IN_TRANSIT' ||
      event.fulfillmentStatus === 'OUT_FOR_DELIVERY'
        ? 'IN_TRANSIT'
        : event.fulfillmentStatus === 'DELIVERED_SUCCESS' ||
          event.fulfillmentStatus === 'COMPLETED'
        ? 'DELIVERED'
        : event.fulfillmentStatus === 'OUT_OF_STOCK_CANCELLED' ||
          event.fulfillmentStatus === 'DELIVERY_FAILED_RETURNED'
        ? 'RETURNED'
        : null;

    if (targetStatus) {
      if (!existingDelivery) {
        throw new Error('Đơn hàng chưa có vận đơn trên hệ thống để cập nhật trạng thái giao vận.');
      }
      await transitionDeliveryToTarget(existingDelivery, targetStatus);
    }

    const now = new Date().toISOString();
    const newEvent: CarrierTrackingEvent = {
      id: `evt-${orderId}-${Date.now()}`,
      timestamp: now,
      statusTitle: event.statusTitle,
      description: event.description,
      location: event.location,
      actorRole: 'ĐƠN VỊ VẬN CHUYỂN',
      actorName: record.carrierInfo?.carrierName || 'Đơn vị vận chuyển ngoài',
    };

    const updatedRecord: OrderFulfillmentRecord = {
      ...record,
      fulfillmentStatus: event.fulfillmentStatus || record.fulfillmentStatus,
      carrierTimeline: [...record.carrierTimeline, newEvent],
    };

    fulfillmentCache.set(orderId, updatedRecord);
    return updatedRecord;
  },

  /**
   * Cập nhật trạng thái đơn hàng từ trang Quản lý đơn hàng (Admin):
   * Nếu đơn đang có vận đơn và chuyển sang COMPLETED / CANCELLED / RETURNED,
   * sẽ đồng bộ thông qua trạng thái vận đơn (/api/deliveries/{id}/status) để tuân thủ nghiệp vụ BE.
   */
  async updateOrderStatusAwareOfDelivery(
    orderId: number,
    targetStatus: OrderStatus
  ): Promise<OrderResponse> {
    if (
      targetStatus === 'COMPLETED' ||
      targetStatus === 'CANCELLED' ||
      targetStatus === 'RETURNED'
    ) {
      const existingDelivery = await deliveryService.getDeliveryByResource('ORDER', orderId);
      if (existingDelivery) {
        const deliveryTarget: DeliveryStatus =
          targetStatus === 'COMPLETED' ? 'DELIVERED' : 'RETURNED';
        await transitionDeliveryToTarget(existingDelivery, deliveryTarget);
        return adminOrderService.getOrderById(orderId);
      }
    }
    return adminOrderService.updateOrderStatus(orderId, targetStatus);
  },

  /**
   * GIAI ĐOẠN 4 - BƯỚC 3: Xác nhận giao hàng thành công & Hoàn tất đơn hàng (Serial -> SOLD)
   */
  async confirmCustomerDelivery(
    orderId: number,
    payload: {
      customerName: string;
      customerNotes?: string;
      inspectionPassed: boolean;
      staffName?: string;
    }
  ): Promise<OrderFulfillmentRecord> {
    // Bắt buộc đồng bộ sang Backend trước — không nuốt lỗi, không fallback sang /complete nếu đã có vận đơn
    const existingDelivery = await deliveryService.getDeliveryByResource('ORDER', orderId);
    if (existingDelivery) {
      await transitionDeliveryToTarget(existingDelivery, 'DELIVERED');
    } else {
      await adminOrderService.completeOrder(orderId);
    }

    let record = fulfillmentCache.get(orderId);
    if (!record) {
      const order = await adminOrderService.getOrderById(orderId);
      record = this.ensureFulfillmentRecord(order);
    }

    const now = new Date().toISOString();
    const updatedTimeline: CarrierTrackingEvent[] = [
      ...record.carrierTimeline,
      {
        id: `evt-${orderId}-${Date.now()}-cust`,
        timestamp: now,
        statusTitle: 'Khách hàng xác nhận nhận hàng thành công',
        description: `Khách hàng ${payload.customerName} đã kiểm tra ngoại quan (${payload.inspectionPassed ? 'Đạt chuẩn' : 'Có ghi chú'}) và xác nhận nhận hàng. Toàn bộ serial chuyển sang SOLD.${payload.customerNotes ? ` (${payload.customerNotes})` : ''}`,
        actorRole: 'KHÁCH HÀNG',
        actorName: payload.customerName,
      },
    ];

    const updatedRecord: OrderFulfillmentRecord = {
      ...record,
      stage: 4,
      stageName: 'GĐ 4: Hoàn tất quy trình bán hàng',
      fulfillmentStatus: 'COMPLETED',
      backendStatus: 'COMPLETED',
      customerReceivedAt: now,
      customerInspectionPassed: payload.inspectionPassed,
      customerNotes: payload.customerNotes,
      completedAt: now,
      completedStaffName: payload.staffName || 'Khách hàng & Bán hàng',
      assignedSerials: record.assignedSerials.map((s) => ({ ...s, status: 'SOLD' })),
      carrierTimeline: updatedTimeline,
    };

    fulfillmentCache.set(orderId, updatedRecord);
    return updatedRecord;
  },

  /**
   * GIAI ĐOẠN 4 - NHÁNH THẤT BẠI: Giao hàng không thành công (khách không nhận hàng)
   * Chuyển vận đơn sang RETURNED -> BE tự động chuyển đơn sang RETURNED và hoàn toàn bộ serial về IN_STOCK
   */
  async markCustomerDeliveryFailed(
    orderId: number,
    payload: {
      customerName: string;
      reason?: string;
      staffName?: string;
    }
  ): Promise<OrderFulfillmentRecord> {
    const existingDelivery = await deliveryService.getDeliveryByResource('ORDER', orderId);
    if (existingDelivery) {
      await transitionDeliveryToTarget(existingDelivery, 'RETURNED');
    } else {
      await adminOrderService.updateOrderStatus(orderId, 'RETURNED');
    }

    let record = fulfillmentCache.get(orderId);
    if (!record) {
      const order = await adminOrderService.getOrderById(orderId);
      record = this.ensureFulfillmentRecord(order);
    }

    const now = new Date().toISOString();
    const updatedTimeline: CarrierTrackingEvent[] = [
      ...record.carrierTimeline,
      {
        id: `evt-${orderId}-${Date.now()}-fail`,
        timestamp: now,
        statusTitle: 'Giao hàng không thành công - Hoàn hàng về kho',
        description:
          payload.reason ||
          `Giao hàng tới ${payload.customerName} không thành công. Đã chuyển vận đơn sang hoàn kho và thu hồi toàn bộ serial về trạng thái IN_STOCK.`,
        actorRole: 'ĐƠN VỊ VẬN CHUYỂN',
        actorName: payload.staffName || record.carrierInfo?.carrierName || 'ĐVVC',
      },
    ];

    const updatedRecord: OrderFulfillmentRecord = {
      ...record,
      stage: 4,
      stageName: 'GĐ 4: Giao thất bại - Hoàn về kho',
      fulfillmentStatus: 'DELIVERY_FAILED_RETURNED',
      backendStatus: 'RETURNED',
      customerNotes: payload.reason,
      assignedSerials: [],
      carrierTimeline: updatedTimeline,
    };

    fulfillmentCache.set(orderId, updatedRecord);
    return updatedRecord;
  },

  /**
   * Xóa cache phiên cục bộ
   */
  resetSampleData(): OrderFulfillmentRecord[] {
    fulfillmentCache.clear();
    try {
      LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
    } catch {
      // ignore
    }
    return [];
  },
};
