import { API_ENDPOINTS } from '../config/api';
import { fetchWithAuth } from './apiClient';
import { adminSupplierService } from './adminSupplierService';
import { productService } from './productService';
import { deliveryService } from './deliveryService';
import type { ProductSerialResponse, ProductSerialStatus } from '../types/adminGoodsReceipt';
import type {
  SupplierReturnOrder,
  SupplierReturnStatus,
  ReturnResolutionType,
  DefectiveSerialCandidate,
  SupplierReturnItem,
} from '../types/supplierReturn';

interface BackendPurchaseReturnItem {
  id: number;
  purchaseReturnId: number;
  productSerialId: number;
  serialNumber: string;
  productId: number;
  productCode: string;
  productName: string;
  unitCost: number;
  receiptCode?: string | null;
  receiptDate?: string | null;
}

interface BackendPurchaseReturnResponse {
  id: number;
  code: string;
  name?: string | null;
  supplierId: number;
  supplierCode?: string | null;
  supplierName?: string | null;
  reason?: string | null;
  description?: string | null;
  returnDate?: string | null;
  totalAmount: number;
  totalItems: number;
  status: 'PENDING' | 'DELIVERING' | 'COMPLETED' | 'CANCELLED' | 'RETURNED' | number;
  items?: BackendPurchaseReturnItem[];
  createdDate?: string | null;
  createdBy?: number | null;
  lastModifiedDate?: string | null;
  lastModifiedBy?: number | null;
}

interface BackendAvailableSerialResponse {
  productSerialId: number;
  serialNumber: string;
  productId: number;
  productCode: string;
  productName: string;
  status: ProductSerialStatus;
  unitCost: number;
  receiptCode?: string | null;
  receiptDate?: string | null;
}

function mapBackendStatusToUI(status: BackendPurchaseReturnResponse['status']): SupplierReturnStatus {
  const s = String(status).toUpperCase();
  if (s === '1' || s === 'DELIVERING') return 'HANDED_OVER';
  if (s === '2' || s === 'COMPLETED') return 'COMPLETED';
  if (s === '3' || s === 'CANCELLED') return 'CANCELLED';
  if (s === '4' || s === 'RETURNED') return 'DELIVERED_SUPPLIER';
  return 'WAITING_PACK';
}

function mapBackendToUI(raw: BackendPurchaseReturnResponse): SupplierReturnOrder {
  const uiStatus = mapBackendStatusToUI(raw.status);
  const items: SupplierReturnItem[] = (raw.items || []).map((it) => ({
    id: String(it.id),
    serialId: it.productSerialId,
    serialNumber: it.serialNumber,
    productId: it.productId,
    productName: it.productName,
    productCode: it.productCode,
    productPrice: it.unitCost || 0,
    defectReason: raw.reason || 'Lỗi kỹ thuật / hoàn trả NCC',
    goodsReceiptCode: it.receiptCode || undefined,
    isPacked: uiStatus !== 'WAITING_PACK',
  }));

  return {
    id: String(raw.id),
    code: raw.code,
    supplierId: raw.supplierId,
    supplierName: raw.supplierName || `NCC #${raw.supplierId}`,
    supplierCode: raw.supplierCode || `NCC-${raw.supplierId}`,
    supplierPhone: '---',
    supplierEmail: '---',
    status: uiStatus,
    resolution: 'REPLACE',
    returnReasonGeneral: raw.reason || '',
    managerNotes: raw.description || undefined,
    items,
    totalQuantity: raw.totalItems ?? items.length,
    totalEstimatedValue: raw.totalAmount ?? items.reduce((sum, i) => sum + i.productPrice, 0),
    createdByName: raw.createdBy ? `User #${raw.createdBy}` : 'Quản lý',
    createdAt: raw.returnDate || raw.createdDate || new Date().toISOString(),
    history: [
      {
        id: `log-init-${raw.id}`,
        stageNumber: 1,
        stageName: 'GĐ 1: Khởi tạo phiếu hoàn trả',
        title: raw.name || `Tạo phiếu hoàn trả ${raw.code}`,
        actorName: raw.createdBy ? `User #${raw.createdBy}` : 'Hệ thống',
        actorRole: 'QUẢN LÝ CỬA HÀNG',
        timestamp: raw.createdDate || new Date().toISOString(),
        note: raw.reason || undefined,
      },
    ],
  };
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null);
  return data?.detail || data?.message || data?.error || `${fallback} (${res.status})`;
}

export const supplierReturnService = {
  /**
   * Lấy danh sách phiếu hoàn hàng từ Backend GET /api/purchase-returns kèm thông tin vận đơn /api/deliveries
   */
  async getOrders(): Promise<SupplierReturnOrder[]> {
    const [res, deliveryPage] = await Promise.all([
      fetchWithAuth(`${API_ENDPOINTS.ADMIN.PURCHASE_RETURNS}?page=0&size=100&sort=createdDate,DESC`),
      deliveryService
        .getDeliveries({ resourceType: 'PURCHASE_RETURN', page: 0, size: 100 })
        .catch(() => null),
    ]);
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Không thể tải danh sách phiếu hoàn trả'));
    }
    const pageData = await res.json();
    const list: BackendPurchaseReturnResponse[] = pageData?.content || [];

    const deliveryByReturnId = new Map<number, { carrierName?: string | null; trackingCode?: string | null }>();
    (deliveryPage?.content || []).forEach((d) => {
      deliveryByReturnId.set(d.resourceId, {
        carrierName: d.carrierName,
        trackingCode: d.trackingCode,
      });
    });

    return list.map((raw) => {
      const uiOrder = mapBackendToUI(raw);
      const deliv = deliveryByReturnId.get(raw.id);
      if (deliv) {
        uiOrder.carrierName = deliv.carrierName || uiOrder.carrierName;
        uiOrder.trackingNumber = deliv.trackingCode || uiOrder.trackingNumber;
      }
      return uiOrder;
    });
  },

  /**
   * Lấy chi tiết một phiếu hoàn hàng từ Backend GET /api/purchase-returns/{id}
   */
  async getOrderById(id: string | number): Promise<SupplierReturnOrder> {
    const res = await fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURN_DETAIL(id));
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `Không tìm thấy phiếu hoàn trả #${id}`));
    }
    const raw: BackendPurchaseReturnResponse = await res.json();
    return mapBackendToUI(raw);
  },

  /**
   * GIAI ĐOẠN 1: Tạo phiếu hoàn trả mới qua POST /api/purchase-returns
   */
  async createOrder(input: {
    supplierId: number;
    supplierName: string;
    supplierCode: string;
    supplierPhone: string;
    supplierEmail: string;
    supplierAddress?: string;
    resolution: ReturnResolutionType;
    returnReasonGeneral: string;
    managerNotes?: string;
    createdByName: string;
    selectedSerials: DefectiveSerialCandidate[];
  }): Promise<SupplierReturnOrder> {
    const code = `PR-${Date.now().toString().slice(-8)}`;
    const payload = {
      code,
      name: `Hoàn trả hàng ${input.supplierName}`,
      supplierId: input.supplierId,
      reason: input.returnReasonGeneral,
      description: input.managerNotes || undefined,
      returnDate: new Date().toISOString(),
      status: 'PENDING',
      serialNumbers: input.selectedSerials.map((s) => s.serialNumber),
      productSerialIds: input.selectedSerials.map((s) => s.serialId).filter((id) => Boolean(id)),
    };

    const res = await fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURNS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Không thể tạo phiếu hoàn trả'));
    }
    const created: BackendPurchaseReturnResponse = await res.json();
    return mapBackendToUI(created);
  },

  /**
   * GIAI ĐOẠN 2: Xác nhận đóng gói (chuyển sang sẵn sàng bàn giao ĐVVC)
   */
  async confirmPacking(
    orderId: string,
    input: { warehouseStaff: string; warehouseNotes?: string; packedItemIds: string[] }
  ): Promise<SupplierReturnOrder> {
    const order = await this.getOrderById(orderId);
    if (order.status === 'WAITING_PACK') {
      return {
        ...order,
        status: 'WAITING_HANDOVER',
        warehouseStaff: input.warehouseStaff,
        warehouseNotes: input.warehouseNotes,
        items: order.items.map((it) => ({ ...it, isPacked: true })),
      };
    }
    return order;
  },

  /**
   * GIAI ĐOẠN 2 -> 3: Bàn giao cho ĐVVC
   * Tạo/cập nhật vận đơn trên /api/deliveries (BE tự chuyển phiếu hoàn trả PENDING -> DELIVERING và serial -> RETURNING)
   */
  async handoverToCarrier(
    orderId: string,
    input: {
      carrierName: string;
      trackingNumber: string;
      carrierPhone?: string;
      carrierNotes?: string;
      staffName: string;
    }
  ): Promise<SupplierReturnOrder> {
    const returnId = Number(orderId);
    const existing = await deliveryService.getDeliveryByResource('PURCHASE_RETURN', returnId);
    if (existing) {
      await deliveryService.updateDeliveryMetadata(existing.id, {
        carrierName: input.carrierName,
        trackingCode: input.trackingNumber,
      });
      // Đảm bảo trạng thái phiếu hoàn trả đã ở DELIVERING
      const res = await fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURN_STATUS(orderId), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'DELIVERING' }),
      });
      if (!res.ok) {
        throw new Error(await parseErrorMessage(res, 'Không thể cập nhật bàn giao ĐVVC'));
      }
      const mapped = mapBackendToUI(await res.json());
      mapped.carrierName = input.carrierName;
      mapped.trackingNumber = input.trackingNumber;
      return mapped;
    }

    // Tạo vận đơn mới — BE PurchaseReturnDeliveryHandler.startDelivery tự chuyển phiếu sang DELIVERING
    await deliveryService.createDelivery({
      resourceType: 'PURCHASE_RETURN',
      resourceId: returnId,
      carrierName: input.carrierName,
      trackingCode: input.trackingNumber,
      shippingFee: 0,
    });

    const refreshed = await this.getOrderById(orderId);
    refreshed.carrierName = input.carrierName;
    refreshed.trackingNumber = input.trackingNumber;
    return refreshed;
  },

  /**
   * GIAI ĐOẠN 3 -> 4: Xác nhận đã giao tới NCC
   * Khi có vận đơn: cập nhật vận đơn -> DELIVERED (BE tự đồng bộ phiếu sang COMPLETED & serial sang RETURNED)
   * Khi không có vận đơn: cập nhật trực tiếp phiếu sang COMPLETED
   */
  async confirmDeliveredToSupplier(
    orderId: string,
    _input: { receivedByAtSupplier: string; deliveryNotes?: string }
  ): Promise<SupplierReturnOrder> {
    const existing = await deliveryService.getDeliveryByResource('PURCHASE_RETURN', Number(orderId));
    if (existing) {
      if (existing.status !== 'DELIVERED') {
        await deliveryService.updateDeliveryStatus(existing.id, 'DELIVERED');
      }
      return this.getOrderById(orderId);
    }

    const res = await fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURN_STATUS(orderId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Không thể cập nhật trạng thái đã giao NCC'));
    }
    return mapBackendToUI(await res.json());
  },

  /**
   * GIAI ĐOẠN 4: Xác nhận hoàn tất (PATCH /api/purchase-returns/{id}/status -> COMPLETED)
   */
  async completeOrder(
    orderId: string,
    _input: { managerName: string; supplierFeedbackNote: string }
  ): Promise<SupplierReturnOrder> {
    const res = await fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURN_STATUS(orderId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Không thể hoàn tất phiếu hoàn trả'));
    }
    return mapBackendToUI(await res.json());
  },

  /**
   * Lấy danh sách serial chờ hoàn trả phân trang trực tiếp từ GET /api/product-serials?status=PENDING_RETURN
   */
  async getPendingReturnSerials(params: {
    page?: number;
    size?: number;
    supplierId?: string | number;
    keyword?: string;
    status?: string;
  } = {}): Promise<{
    items: DefectiveSerialCandidate[];
    totalElements: number;
    totalPages: number;
  }> {
    const query = new URLSearchParams();
    query.set('status', params.status || 'PENDING_RETURN');
    query.set('page', String(params.page ?? 0));
    query.set('size', String(params.size ?? 10));
    query.set('sort', 'createdDate,DESC');

    if (params.supplierId && params.supplierId !== 'ALL') {
      query.set('supplierId', String(params.supplierId));
    }
    if (params.keyword && params.keyword.trim()) {
      query.set('keyword', params.keyword.trim());
    }

    const url = `${API_ENDPOINTS.ADMIN.PRODUCT_SERIALS}?${query.toString()}`;
    const [serialRes, prodRes, supRes] = await Promise.all([
      fetchWithAuth(url),
      productService.getProducts({ size: 200 }).catch(() => ({ content: [] })),
      adminSupplierService.getAllSuppliers({ size: 100 }).catch(() => ({ content: [] })),
    ]);

    if (!serialRes.ok) {
      throw new Error(await parseErrorMessage(serialRes, 'Không thể tải danh sách serial chờ hoàn trả'));
    }

    const pageData = await serialRes.json();
    const rawSerials: ProductSerialResponse[] = pageData?.content || [];
    const prodMap = new Map<number, any>();
    (prodRes?.content || []).forEach((p: any) => prodMap.set(p.id, p));

    const supMap = new Map<number, any>();
    (supRes?.content || []).forEach((s: any) => supMap.set(s.id, s));

    const items: DefectiveSerialCandidate[] = rawSerials.map((ser) => {
      const prod = prodMap.get(ser.productId);
      const supId = prod?.supplierId ? Number(prod.supplierId) : (params.supplierId && params.supplierId !== 'ALL' ? Number(params.supplierId) : 0);
      const sup = supId ? supMap.get(supId) : undefined;
      return {
        serialId: ser.id,
        serialNumber: ser.serialNumber,
        productId: ser.productId,
        productName: prod?.name || `Sản phẩm #${ser.productId}`,
        productCode: prod?.code || `SP-${ser.productId}`,
        productPrice: prod?.price || 0,
        supplierId: sup?.id || supId || 0,
        supplierName: sup?.name || (supId ? `NCC #${supId}` : 'Theo phiếu nhập'),
        supplierCode: sup?.code || (supId ? `NCC-${supId}` : '---'),
        defectReason: `Trạng thái kho: ${ser.status}`,
        status: ser.status,
        isInActiveReturnOrder: false,
      };
    });

    return {
      items,
      totalElements: pageData?.totalElements ?? items.length,
      totalPages: pageData?.totalPages ?? 1,
    };
  },

  /**
   * Lấy danh sách serial đủ điều kiện hoàn trả theo đúng Nhà cung cấp từ BE
   * GET /api/purchase-returns/available-serials?supplierId=...
   */
  async getAvailableSerialsForSupplier(
    supplierId: number,
    supplierInfo?: { name?: string; code?: string },
    keyword?: string
  ): Promise<DefectiveSerialCandidate[]> {
    const query = new URLSearchParams();
    query.set('supplierId', String(supplierId));
    if (keyword && keyword.trim()) {
      query.set('keyword', keyword.trim());
    }

    const res = await fetchWithAuth(
      `${API_ENDPOINTS.ADMIN.PURCHASE_RETURN_AVAILABLE_SERIALS}?${query.toString()}`
    );
    if (!res.ok) {
      throw new Error(
        await parseErrorMessage(res, 'Không thể tải danh sách serial lỗi đủ điều kiện hoàn trả')
      );
    }

    const data: BackendAvailableSerialResponse[] = await res.json();
    return (data || []).map((ser) => ({
      serialId: ser.productSerialId,
      serialNumber: ser.serialNumber,
      productId: ser.productId,
      productName: ser.productName || `Sản phẩm #${ser.productId}`,
      productCode: ser.productCode || `SP-${ser.productId}`,
      productPrice: ser.unitCost || 0,
      supplierId,
      supplierName: supplierInfo?.name || `NCC #${supplierId}`,
      supplierCode: supplierInfo?.code || `NCC-${supplierId}`,
      goodsReceiptCode: ser.receiptCode || undefined,
      receiptDate: ser.receiptDate || undefined,
      defectReason: `Trạng thái kho: ${ser.status}`,
      status: ser.status,
      isInActiveReturnOrder: false,
    }));
  },

  /**
   * Lấy danh sách serial chờ hoàn trả (dùng cho modal tạo phiếu hoàn hàng)
   */
  async getDefectiveSerialsCandidates(supplierId?: string | number): Promise<DefectiveSerialCandidate[]> {
    if (supplierId && supplierId !== 'ALL' && Number(supplierId) > 0) {
      return this.getAvailableSerialsForSupplier(Number(supplierId));
    }
    const [pendingRes, defectiveRes] = await Promise.all([
      this.getPendingReturnSerials({ page: 0, size: 100, supplierId, status: 'PENDING_RETURN' }),
      this.getPendingReturnSerials({ page: 0, size: 100, supplierId, status: 'DEFECTIVE' }).catch(() => ({
        items: [],
        totalElements: 0,
        totalPages: 1,
      })),
    ]);
    const seen = new Set<number>();
    const merged: DefectiveSerialCandidate[] = [];
    for (const item of [...defectiveRes.items, ...pendingRes.items]) {
      if (!seen.has(item.serialId)) {
        seen.add(item.serialId);
        merged.push(item);
      }
    }
    return merged;
  },
};
