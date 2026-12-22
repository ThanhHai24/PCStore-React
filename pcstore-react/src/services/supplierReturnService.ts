import { API_ENDPOINTS } from '../config/api';
import { fetchWithAuth } from './apiClient';
import { adminSupplierService } from './adminSupplierService';
import { deliveryService } from './deliveryService';
import type { ProductSerialStatus } from '../types/adminGoodsReceipt';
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

// Track packed state for PENDING orders in-session so UI doesn't immediately revert to WAITING_PACK on reload
const packedOrdersSessionMap = new Map<
  string,
  { warehouseStaff: string; warehouseNotes?: string; packedAt: string }
>();

function mapUIStatusToBackend(status?: string): string | undefined {
  if (!status || status === 'ALL') return undefined;
  const s = status.trim().toUpperCase();
  if (s === '0' || s === 'PENDING' || s === 'WAITING_PACK' || s === 'WAITING_HANDOVER') return 'PENDING';
  if (s === '1' || s === 'DELIVERING' || s === 'HANDED_OVER') return 'DELIVERING';
  if (s === '2' || s === 'COMPLETED' || s === 'DELIVERED_TO_SUPPLIER') return 'COMPLETED';
  if (s === '3' || s === 'CANCELLED') return 'CANCELLED';
  if (s === '4' || s === 'RETURNED' || s === 'RETURNED_TO_WAREHOUSE') return 'RETURNED';
  return undefined;
}

function mapBackendStatusToUI(
  status: BackendPurchaseReturnResponse['status'],
  orderId?: string | number
): SupplierReturnStatus {
  const s = String(status).toUpperCase();
  if (s === '1' || s === 'DELIVERING') return 'HANDED_OVER';
  if (s === '2' || s === 'COMPLETED') return 'COMPLETED';
  if (s === '3' || s === 'CANCELLED') return 'CANCELLED';
  // BE RETURNED(4) = giao thất bại, hoàn hàng về lại kho (trạng thái kết thúc)
  if (s === '4' || s === 'RETURNED') return 'RETURNED_TO_WAREHOUSE';
  if (orderId !== undefined && packedOrdersSessionMap.has(String(orderId))) {
    return 'WAITING_HANDOVER';
  }
  return 'WAITING_PACK';
}

function mapBackendToUI(raw: BackendPurchaseReturnResponse): SupplierReturnOrder {
  const uiStatus = mapBackendStatusToUI(raw.status, raw.id);
  const packedMeta = packedOrdersSessionMap.get(String(raw.id));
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
    packedAt: packedMeta?.packedAt,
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
    warehouseNotes: packedMeta?.warehouseNotes,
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
   * Lấy danh sách phiếu hoàn hàng phân trang từ Backend GET /api/purchase-returns
   */
  async getOrdersPage(params?: {
    keyword?: string;
    status?: string;
    supplierId?: number | string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    size?: number;
    sort?: string;
  }): Promise<{
    items: SupplierReturnOrder[];
    totalElements: number;
    totalPages: number;
  }> {
    const query = new URLSearchParams();
    query.set('page', String(params?.page ?? 0));
    query.set('size', String(params?.size ?? 10));
    query.set('sort', params?.sort || 'createdDate,DESC');
    if (params?.keyword?.trim()) query.set('keyword', params.keyword.trim());
    const backendStatus = mapUIStatusToBackend(params?.status);
    if (backendStatus) query.set('status', backendStatus);
    if (params?.supplierId !== undefined && params?.supplierId !== '' && params?.supplierId !== 'ALL') {
      query.set('supplierId', String(params.supplierId));
    }
    if (params?.fromDate) query.set('fromDate', params.fromDate);
    if (params?.toDate) query.set('toDate', params.toDate);

    const res = await fetchWithAuth(`${API_ENDPOINTS.ADMIN.PURCHASE_RETURNS}?${query.toString()}`);
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Không thể tải danh sách phiếu hoàn trả'));
    }
    const pageData = await res.json();
    const list: BackendPurchaseReturnResponse[] = pageData?.content || [];

    const deliveryEntries = await Promise.all(
      list.map(async (raw) => {
        const deliv = await deliveryService
          .getDeliveryByResource('PURCHASE_RETURN', raw.id)
          .catch(() => null);
        return [raw.id, deliv] as const;
      })
    );
    const deliveryByReturnId = new Map(deliveryEntries);

    const items = list.map((raw) => {
      const uiOrder = mapBackendToUI(raw);
      const deliv = deliveryByReturnId.get(raw.id);
      if (deliv) {
        uiOrder.carrierName = deliv.carrierName || uiOrder.carrierName;
        uiOrder.trackingNumber = deliv.trackingCode || uiOrder.trackingNumber;
        uiOrder.deliveryStatus = deliv.status;
      }
      return uiOrder;
    });

    const totalElements = Number(pageData?.totalElements ?? items.length);
    const totalPages = Math.max(
      1,
      Number(pageData?.totalPages ?? Math.ceil(totalElements / (params?.size ?? 10)))
    );

    return { items, totalElements, totalPages };
  },

  /**
   * Lấy danh sách phiếu hoàn hàng từ Backend GET /api/purchase-returns kèm thông tin vận đơn /api/deliveries
   */
  async getOrders(params?: {
    keyword?: string;
    status?: string;
    supplierId?: number | string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    size?: number;
    sort?: string;
  }): Promise<SupplierReturnOrder[]> {
    const query = new URLSearchParams();
    query.set('page', String(params?.page ?? 0));
    query.set('size', String(params?.size ?? 100));
    query.set('sort', params?.sort || 'createdDate,DESC');
    if (params?.keyword?.trim()) query.set('keyword', params.keyword.trim());
    const backendStatus = mapUIStatusToBackend(params?.status);
    if (backendStatus) query.set('status', backendStatus);
    if (params?.supplierId !== undefined && params.supplierId !== '' && params.supplierId !== 'ALL') {
      query.set('supplierId', String(params.supplierId));
    }
    if (params?.fromDate) query.set('fromDate', params.fromDate);
    if (params?.toDate) query.set('toDate', params.toDate);

    const [res, deliveryPage] = await Promise.all([
      fetchWithAuth(`${API_ENDPOINTS.ADMIN.PURCHASE_RETURNS}?${query.toString()}`),
      deliveryService
        .getDeliveries({ resourceType: 'PURCHASE_RETURN', page: 0, size: 100 })
        .catch(() => null),
    ]);
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Không thể tải danh sách phiếu hoàn trả'));
    }
    const pageData = await res.json();
    const list: BackendPurchaseReturnResponse[] = pageData?.content || [];

    const deliveryByReturnId = new Map<
      number,
      {
        carrierName?: string | null;
        trackingCode?: string | null;
        status?: 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'RETURNED';
      }
    >();
    (deliveryPage?.content || []).forEach((d) => {
      deliveryByReturnId.set(d.resourceId, {
        carrierName: d.carrierName,
        trackingCode: d.trackingCode,
        status: d.status,
      });
    });

    return list.map((raw) => {
      const uiOrder = mapBackendToUI(raw);
      const deliv = deliveryByReturnId.get(raw.id);
      if (deliv) {
        uiOrder.carrierName = deliv.carrierName || uiOrder.carrierName;
        uiOrder.trackingNumber = deliv.trackingCode || uiOrder.trackingNumber;
        uiOrder.deliveryStatus = deliv.status;
      }
      return uiOrder;
    });
  },

  /**
   * Lấy chi tiết một phiếu hoàn hàng từ Backend GET /api/purchase-returns/{id}
   */
  async getOrderById(id: string | number): Promise<SupplierReturnOrder> {
    const [res, deliv] = await Promise.all([
      fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURN_DETAIL(id)),
      deliveryService.getDeliveryByResource('PURCHASE_RETURN', Number(id)).catch(() => null),
    ]);
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `Không tìm thấy phiếu hoàn trả #${id}`));
    }
    const raw: BackendPurchaseReturnResponse = await res.json();
    const uiOrder = mapBackendToUI(raw);
    if (deliv) {
      uiOrder.carrierName = deliv.carrierName || uiOrder.carrierName;
      uiOrder.trackingNumber = deliv.trackingCode || uiOrder.trackingNumber;
      uiOrder.deliveryStatus = deliv.status;
    }
    return uiOrder;
  },

  /**
   * Tra cứu nhanh phiếu hoàn trả theo mã code (GET /api/purchase-returns/by-code/{code})
   */
  async getOrderByCode(code: string): Promise<SupplierReturnOrder> {
    const res = await fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURN_BY_CODE(code));
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `Không tìm thấy phiếu hoàn trả ${code}`));
    }
    const raw: BackendPurchaseReturnResponse = await res.json();
    return mapBackendToUI(raw);
  },

  /**
   * Cập nhật phiếu hoàn trả khi ở trạng thái PENDING (PUT /api/purchase-returns/{id})
   */
  async updateOrder(
    id: string | number,
    payload: {
      code: string;
      name?: string;
      reason?: string;
      description?: string;
      returnDate?: string;
      serialNumbers?: string[];
      productSerialIds?: number[];
    }
  ): Promise<SupplierReturnOrder> {
    const res = await fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURN_DETAIL(id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `Không thể cập nhật phiếu hoàn trả #${id}`));
    }
    return mapBackendToUI(await res.json());
  },

  /**
   * Hủy phiếu hoàn trả:
   * - Nếu phiếu đang có vận đơn trên /api/deliveries (đang DELIVERING), cập nhật vận đơn -> RETURNED để tránh 409 Conflict từ BE.
   * - Ngược lại gọi PATCH /api/purchase-returns/{id}/status -> CANCELLED.
   */
  async cancelOrder(id: string | number, note?: string): Promise<SupplierReturnOrder> {
    const existingDelivery = await deliveryService
      .getDeliveryByResource('PURCHASE_RETURN', id)
      .catch(() => null);

    if (existingDelivery && existingDelivery.status !== 'DELIVERED' && existingDelivery.status !== 'RETURNED') {
      await deliveryService.updateDeliveryStatus(existingDelivery.id, 'RETURNED');
      return this.getOrderById(id);
    }

    const res = await fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURN_STATUS(id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'CANCELLED', note: note?.trim() || undefined }),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `Không thể hủy phiếu hoàn trả #${id}`));
    }
    return mapBackendToUI(await res.json());
  },

  /**
   * Xóa phiếu hoàn trả ở trạng thái PENDING (DELETE /api/purchase-returns/{id})
   */
  async deleteOrder(id: string | number): Promise<void> {
    const res = await fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURN_DETAIL(id), {
      method: 'DELETE',
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `Không thể xóa phiếu hoàn trả #${id}`));
    }
  },

  /**
   * Kiểm tra nhanh tính hợp lệ serial khi quét barcode (GET /api/purchase-returns/validate-serial)
   */
  async validateSerial(
    supplierId: number | string,
    serialNumber: string
  ): Promise<BackendAvailableSerialResponse> {
    const query = new URLSearchParams({
      supplierId: String(supplierId),
      serialNumber: serialNumber.trim(),
    });
    const res = await fetchWithAuth(
      `${API_ENDPOINTS.ADMIN.PURCHASE_RETURN_VALIDATE_SERIAL}?${query.toString()}`
    );
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `Serial "${serialNumber}" không hợp lệ để hoàn trả`));
    }
    return res.json();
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
   * GIAI ĐOẠN 2: Xác nhận đóng gói (lưu trạng thái đã đóng gói trong phiên chờ bàn giao ĐVVC; BE chỉ có trạng thái PENDING -> DELIVERING)
   */
  async confirmPacking(
    orderId: string,
    input: { warehouseStaff: string; warehouseNotes?: string; packedItemIds: string[] }
  ): Promise<SupplierReturnOrder> {
    packedOrdersSessionMap.set(String(orderId), {
      warehouseStaff: input.warehouseStaff,
      warehouseNotes: input.warehouseNotes,
      packedAt: new Date().toISOString(),
    });
    const order = await this.getOrderById(orderId);
    return {
      ...order,
      status: order.status === 'WAITING_PACK' ? 'WAITING_HANDOVER' : order.status,
      warehouseNotes: input.warehouseNotes,
      items: order.items.map((it) => ({ ...it, isPacked: true })),
    };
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
    void _input;
    const existing = await deliveryService.getDeliveryByResource('PURCHASE_RETURN', Number(orderId));
    if (existing) {
      if (existing.status === 'PICKED_UP') {
        throw new Error(
          'Vận đơn đang ở trạng thái Đã lấy hàng. Vui lòng vào Bàn giao vận chuyển (/admin/warehouse/handover?tab=purchase_return) chuyển sang Đang vận chuyển trước khi xác nhận đã giao tới NCC.'
        );
      }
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
   * GIAI ĐOẠN 4: Xác nhận hoàn tất
   * Nếu có vận đơn: cập nhật vận đơn -> DELIVERED (BE tự chuyển phiếu sang COMPLETED, tránh 409 Conflict).
   * Nếu chưa có vận đơn: gọi PATCH /api/purchase-returns/{id}/status -> COMPLETED kèm note.
   */
  async completeOrder(
    orderId: string,
    input: { managerName: string; supplierFeedbackNote: string }
  ): Promise<SupplierReturnOrder> {
    const existing = await deliveryService.getDeliveryByResource('PURCHASE_RETURN', Number(orderId));
    if (existing) {
      if (existing.status === 'PICKED_UP') {
        throw new Error(
          'Vận đơn đang ở trạng thái Đã lấy hàng. Vui lòng vào Bàn giao vận chuyển (/admin/warehouse/handover?tab=purchase_return) chuyển sang Đang vận chuyển trước khi xác nhận đã giao tới NCC.'
        );
      }
      if (existing.status !== 'DELIVERED') {
        await deliveryService.updateDeliveryStatus(existing.id, 'DELIVERED');
      }
      return this.getOrderById(orderId);
    }

    const res = await fetchWithAuth(API_ENDPOINTS.ADMIN.PURCHASE_RETURN_STATUS(orderId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'COMPLETED',
        note: input.supplierFeedbackNote?.trim() || undefined,
      }),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Không thể hoàn tất phiếu hoàn trả'));
    }
    return mapBackendToUI(await res.json());
  },

  /**
   * Lấy danh sách serial lỗi đủ điều kiện chờ hoàn trả NCC (DEFECTIVE & PENDING_RETURN chưa thuộc đơn hoàn đang hoạt động)
   * Lấy qua GET /api/purchase-returns/available-serials theo từng NCC để có đủ thông tin phiếu nhập, NCC và giá vốn.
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
    const page = Math.max(0, params.page ?? 0);
    const size = Math.max(1, params.size ?? 10);
    const supRes = await adminSupplierService.getAllSuppliers({ size: 200 }).catch(() => ({ content: [] }));
    const allSuppliers = supRes?.content || [];

    const hasSpecificSupplier =
      params.supplierId !== undefined &&
      params.supplierId !== '' &&
      params.supplierId !== 'ALL' &&
      Number(params.supplierId) > 0;

    const targetSuppliers = hasSpecificSupplier
      ? allSuppliers.filter((s) => Number(s.id) === Number(params.supplierId))
      : allSuppliers;

    // Trường hợp lọc theo supplierId nhưng chưa có trong danh sách suppliers
    const supplierList =
      targetSuppliers.length > 0
        ? targetSuppliers.map((s) => ({ id: s.id, name: s.name, code: s.code }))
        : hasSpecificSupplier
        ? [{ id: Number(params.supplierId), name: undefined, code: undefined }]
        : [];

    const perSupplierLists = await Promise.all(
      supplierList.map((s) =>
        this.getAvailableSerialsForSupplier(s.id, { name: s.name, code: s.code }).catch(() => [])
      )
    );

    const uniqueBySerial = new Map<string, DefectiveSerialCandidate>();
    perSupplierLists.flat().forEach((item) => {
      if (!uniqueBySerial.has(item.serialNumber)) {
        uniqueBySerial.set(item.serialNumber, item);
      }
    });

    let merged = Array.from(uniqueBySerial.values());

    // Lọc tìm kiếm theo serial, tên/mã linh kiện, mã phiếu nhập, tên/mã NCC
    const q = params.keyword?.trim().toLowerCase();
    if (q) {
      merged = merged.filter(
        (item) =>
          item.serialNumber.toLowerCase().includes(q) ||
          item.productName.toLowerCase().includes(q) ||
          item.productCode.toLowerCase().includes(q) ||
          (item.goodsReceiptCode && item.goodsReceiptCode.toLowerCase().includes(q)) ||
          item.supplierName.toLowerCase().includes(q) ||
          item.supplierCode.toLowerCase().includes(q) ||
          item.defectReason.toLowerCase().includes(q)
      );
    }

    // Sắp xếp mới nhất lên đầu theo ngày nhập hoặc serialId
    merged.sort((a, b) => {
      const timeA = a.receiptDate ? new Date(a.receiptDate).getTime() : 0;
      const timeB = b.receiptDate ? new Date(b.receiptDate).getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      return (b.serialId || 0) - (a.serialId || 0);
    });

    const totalElements = merged.length;
    const totalPages = Math.max(1, Math.ceil(totalElements / size));
    const start = page * size;
    const items = merged.slice(start, start + size);

    return {
      items,
      totalElements,
      totalPages,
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
    const defectiveStatuses = new Set<string>(['DEFECTIVE', 'PENDING_RETURN']);
    return (data || [])
      .filter((ser) => defectiveStatuses.has(String(ser.status || '').toUpperCase()))
      .map((ser) => {
        const normalizedStatus = String(ser.status || '').toUpperCase();
        const defectReason =
          normalizedStatus === 'PENDING_RETURN'
            ? 'Hàng lỗi khi kiểm nhập kho — chờ lập phiếu hoàn trả NCC'
            : 'Linh kiện lỗi / hư hỏng — đủ điều kiện hoàn trả NCC';

        return {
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
          defectReason,
          status: ser.status,
          isInActiveReturnOrder: false,
        };
      });
  },

  /**
   * Lấy danh sách serial chờ hoàn trả (dùng cho modal tạo phiếu hoàn hàng)
   */
  async getDefectiveSerialsCandidates(supplierId?: string | number): Promise<DefectiveSerialCandidate[]> {
    if (supplierId && supplierId !== 'ALL' && Number(supplierId) > 0) {
      return this.getAvailableSerialsForSupplier(Number(supplierId));
    }
    const res = await this.getPendingReturnSerials({
      page: 0,
      size: 100,
      supplierId,
      status: 'PENDING_RETURN',
    });
    return res.items;
  },
};
