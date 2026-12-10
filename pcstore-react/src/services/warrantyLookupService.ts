import { API_ENDPOINTS } from '../config/api';
import { fetchWithAuth } from './apiClient';
import { productService, getDefaultImageForProduct, parseSpecsTable } from './productService';
import type { ProductWarrantyStatus, WarrantyTimelineEvent } from '../types/adminWarranty';
import type { ProductResponse } from '../types/adminProduct';
import type { SpecItem } from '../types/product';

/**
 * Schema PolicyItem từ BE (GET /api/warranties/lookup?serialNumber=...)
 */
export interface BackendWarrantyPolicyItem {
  warrantyId?: number;
  policyId?: number;
  policyName?: string | null;
  policyDescription?: string | null;
  durationDays?: number;
  startDate?: string | null;
  endDate?: string | null;
  active?: boolean;
  status?: string | null;
  remainingDays?: number;
}

/**
 * Schema TimelineItem từ BE (GET /api/warranties/lookup?serialNumber=...)
 */
export interface BackendWarrantyTimelineItem {
  id?: string;
  timestamp?: string | null;
  title?: string | null;
  description?: string | null;
  actor?: string | null;
  type?: string | null;
  badgeColor?: string | null;
}

/**
 * Schema CustomerWarrantyLookupResponse từ BE (GET /api/warranties/lookup?serialNumber=...)
 */
export interface CustomerWarrantyLookupResponse {
  serialNumber: string;
  replacementSerial?: boolean;
  originalSerialNumber?: string | null;
  replacedInRequestCode?: string | null;
  retiredByExchange?: boolean;
  currentActiveSerialNumber?: string | null;
  productId?: number;
  productName?: string | null;
  productCode?: string | null;
  productImageUrl?: string | null;
  brandName?: string | null;
  categoryName?: string | null;
  maskedOrderCode?: string | null;
  maskedCustomerName?: string | null;
  maskedCustomerPhone?: string | null;
  purchaseDate?: string | null;
  warrantyStartDate?: string | null;
  warrantyEndDate?: string | null;
  policyName?: string | null;
  durationDays?: number;
  active?: boolean;
  status?: string | null;
  remainingDays?: number;
  totalRequests?: number;
  policies?: BackendWarrantyPolicyItem[];
  timeline?: BackendWarrantyTimelineItem[];
}

export type WarrantyLookupStatus = ProductWarrantyStatus | 'VOIDED';

export interface WarrantyPolicyDetail {
  warrantyId?: number;
  policyId?: number;
  policyName: string;
  policyDescription?: string;
  durationDays: number;
  durationMonths: number;
  startDate?: string | null;
  endDate?: string | null;
  active: boolean;
  status: WarrantyLookupStatus;
  remainingDays: number;
}

export interface WarrantyLookupResult {
  serialNumber: string;
  replacementSerial: boolean;
  originalSerialNumber?: string;
  replacedInRequestCode?: string;
  retiredByExchange?: boolean;
  currentActiveSerialNumber?: string;
  warrantyStatus: WarrantyLookupStatus;
  active: boolean;
  // Warranty dates & duration
  startDate?: string | null;
  endDate?: string | null;
  durationDays: number;
  durationMonths: number;
  remainingDays: number;
  usedDays: number;
  progressPercent: number;
  policyName: string;
  policyDescription?: string;
  policies: WarrantyPolicyDetail[];
  // Product details
  productId?: number;
  productName: string;
  productCode: string;
  productImage: string;
  brandName: string;
  categoryName: string;
  productPrice?: number;
  specifications: SpecItem[];
  // Masked order & ownership info (từ BE)
  maskedOrderCode?: string;
  purchaseDate?: string | null;
  maskedCustomerName?: string;
  maskedCustomerPhone?: string;
  // Service history
  totalRequests: number;
  timeline: WarrantyTimelineEvent[];
}

export type WarrantyLookupErrorKind = 'VALIDATION' | 'NOT_FOUND' | 'SERVER' | 'NETWORK';

export class WarrantyLookupError extends Error {
  readonly kind: WarrantyLookupErrorKind;
  readonly status?: number;

  constructor(kind: WarrantyLookupErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'WarrantyLookupError';
    this.kind = kind;
    this.status = status;
  }
}

function normalizeWarrantyStatus(
  rawStatus?: string | null,
  active?: boolean,
  remainingDays?: number
): WarrantyLookupStatus {
  const upper = (rawStatus || '').trim().toUpperCase();
  if (upper === 'VOIDED' || upper === 'VOID') return 'VOIDED';
  if (upper === 'EXPIRED' || upper === 'NO_WARRANTY') return 'EXPIRED';
  if (upper === 'EXPIRING_SOON') return 'EXPIRING_SOON';
  if (upper === 'ACTIVE') return 'ACTIVE';

  if (active === false) return 'VOIDED';
  if (typeof remainingDays === 'number') {
    if (remainingDays <= 0) return 'EXPIRED';
    if (remainingDays <= 30) return 'EXPIRING_SOON';
  }
  return 'ACTIVE';
}

function computeDateMetrics(
  startDateIso?: string | null,
  endDateIso?: string | null,
  durationDaysInput?: number,
  remainingDaysInput?: number
): {
  durationDays: number;
  durationMonths: number;
  remainingDays: number;
  usedDays: number;
  progressPercent: number;
} {
  const start = startDateIso ? new Date(startDateIso) : null;
  const end = endDateIso ? new Date(endDateIso) : null;
  const hasValidRange = Boolean(
    start && end && !isNaN(start.getTime()) && !isNaN(end.getTime())
  );

  let durationDays = durationDaysInput && durationDaysInput > 0 ? durationDaysInput : 0;
  if (!durationDays && hasValidRange && start && end) {
    const totalMs = Math.max(1, end.getTime() - start.getTime());
    durationDays = Math.max(1, Math.round(totalMs / (1000 * 60 * 60 * 24)));
  }

  let remainingDays =
    typeof remainingDaysInput === 'number' ? Math.max(0, remainingDaysInput) : 0;
  if (typeof remainingDaysInput !== 'number' && end && !isNaN(end.getTime())) {
    const remainingMs = end.getTime() - Date.now();
    remainingDays = Math.max(0, Math.ceil(remainingMs / (1000 * 60 * 60 * 24)));
  }

  const safeTotal = Math.max(1, durationDays || remainingDays || 1);
  const usedDays = Math.max(0, Math.min(safeTotal, safeTotal - remainingDays));
  const progressPercent = Math.min(100, Math.max(0, Math.round((remainingDays / safeTotal) * 100)));
  const durationMonths = durationDays > 0 ? Math.max(1, Math.round(durationDays / 30)) : 0;

  return {
    durationDays,
    durationMonths,
    remainingDays,
    usedDays,
    progressPercent,
  };
}

function mapTimelineType(rawType?: string | null): WarrantyTimelineEvent['type'] {
  const upper = (rawType || '').trim().toUpperCase();
  if (
    upper === 'SALE' ||
    upper === 'WARRANTY_ACTIVE' ||
    upper === 'INTAKE' ||
    upper === 'INSPECTION' ||
    upper === 'PARTS' ||
    upper === 'REPAIR' ||
    upper === 'COMPLETE' ||
    upper === 'REJECT'
  ) {
    return upper;
  }
  if (upper === 'REQUEST_CREATE' || upper === 'REQUEST_CREATED') return 'INTAKE';
  if (upper === 'DIAGNOSIS') return 'INSPECTION';
  if (upper === 'PART_REPLACE' || upper === 'SERIAL_REPLACED') return 'PARTS';
  if (upper === 'VOID' || upper === 'VOIDED') return 'REJECT';
  return 'WARRANTY_ACTIVE';
}

function pickFirstValidImage(url?: string | null): string | null {
  if (!url) return null;
  const first = url.split(/[;,\n]/)[0]?.trim();
  if (!first || first.includes('example.com')) return null;
  return first;
}

async function enrichPublicProductInfo(productId?: number): Promise<ProductResponse | undefined> {
  if (!productId) return undefined;
  try {
    return await productService.getProductById(productId);
  } catch {
    return undefined;
  }
}

export const warrantyLookupService = {
  /**
   * Tra cứu bảo hành công khai theo mã Serial (S/N) qua Swagger endpoint:
   * GET /api/warranties/lookup?serialNumber={serialNumber}
   * Không yêu cầu đăng nhập (public endpoint, không gửi auth token).
   */
  async lookupBySerial(serialInput: string): Promise<WarrantyLookupResult> {
    const cleanSerial = serialInput.trim();
    if (!cleanSerial) {
      throw new WarrantyLookupError('VALIDATION', 'Vui lòng nhập mã số Serial (S/N) để tra cứu.');
    }

    let res: Response;
    try {
      res = await fetch(API_ENDPOINTS.WARRANTIES.LOOKUP(cleanSerial), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      });
    } catch {
      throw new WarrantyLookupError(
        'NETWORK',
        'Không thể kết nối đến máy chủ tra cứu bảo hành. Vui lòng kiểm tra kết nối mạng và thử lại.'
      );
    }

    if (res.status === 404) {
      const errData = await res.json().catch(() => null);
      throw new WarrantyLookupError(
        'NOT_FOUND',
        errData?.detail ||
          errData?.message ||
          `Không tìm thấy dữ liệu bảo hành cho mã Serial "${cleanSerial}".`,
        404
      );
    }

    if (res.status === 400 || res.status === 422) {
      const errData = await res.json().catch(() => null);
      throw new WarrantyLookupError(
        'VALIDATION',
        errData?.detail ||
          errData?.message ||
          'Mã Serial không hợp lệ. Vui lòng kiểm tra lại định dạng mã.',
        res.status
      );
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      throw new WarrantyLookupError(
        'SERVER',
        errData?.detail ||
          errData?.message ||
          'Hệ thống tra cứu đang gặp sự cố. Vui lòng thử lại sau ít phút.',
        res.status
      );
    }

    const data: CustomerWarrantyLookupResponse = await res.json();

    const prod = await enrichPublicProductInfo(data.productId);
    const productName =
      data.productName?.trim() || prod?.name || `Sản phẩm (${data.serialNumber || cleanSerial})`;
    const productCode = data.productCode?.trim() || prod?.code || '—';

    const image =
      pickFirstValidImage(data.productImageUrl) ||
      pickFirstValidImage(prod?.imageUrl) ||
      getDefaultImageForProduct(prod || { name: productName });

    const metrics = computeDateMetrics(
      data.warrantyStartDate,
      data.warrantyEndDate,
      data.durationDays,
      data.remainingDays
    );

    const warrantyStatus = normalizeWarrantyStatus(
      data.status,
      data.active,
      metrics.remainingDays
    );

    const policies: WarrantyPolicyDetail[] = (data.policies || []).map((p) => {
      const pMetrics = computeDateMetrics(p.startDate, p.endDate, p.durationDays, p.remainingDays);
      const pStatus = normalizeWarrantyStatus(p.status, p.active, pMetrics.remainingDays);
      return {
        warrantyId: p.warrantyId,
        policyId: p.policyId,
        policyName: p.policyName?.trim() || 'Chính sách bảo hành chính hãng',
        policyDescription: p.policyDescription?.trim() || undefined,
        durationDays: pMetrics.durationDays,
        durationMonths: pMetrics.durationMonths,
        startDate: p.startDate || null,
        endDate: p.endDate || null,
        active: p.active ?? (pStatus === 'ACTIVE' || pStatus === 'EXPIRING_SOON'),
        status: pStatus,
        remainingDays: pMetrics.remainingDays,
      };
    });

    const primaryPolicy = policies[0];
    const policyName =
      data.policyName?.trim() ||
      primaryPolicy?.policyName ||
      (metrics.durationMonths > 0
        ? `Bảo hành chính hãng ${metrics.durationMonths} tháng`
        : 'Bảo hành chính hãng');
    const policyDescription = primaryPolicy?.policyDescription;

    const timeline: WarrantyTimelineEvent[] = (data.timeline || []).map((ev, idx) => ({
      id: ev.id || `evt-${idx}`,
      timestamp: ev.timestamp || data.warrantyStartDate || '',
      title: ev.title?.trim() || 'Cập nhật bảo hành',
      description: ev.description?.trim() || '',
      actor: ev.actor?.trim() || 'Hệ thống',
      type: mapTimelineType(ev.type),
      badgeColor: ev.badgeColor || undefined,
    }));

    const specifications = parseSpecsTable(prod?.specification, prod?.name || productName);

    return {
      serialNumber: data.serialNumber || cleanSerial,
      replacementSerial: Boolean(data.replacementSerial),
      originalSerialNumber: data.originalSerialNumber?.trim() || undefined,
      replacedInRequestCode: data.replacedInRequestCode?.trim() || undefined,
      retiredByExchange: Boolean(data.retiredByExchange),
      currentActiveSerialNumber: data.currentActiveSerialNumber?.trim() || undefined,
      warrantyStatus,
      active:
        data.active ?? (warrantyStatus === 'ACTIVE' || warrantyStatus === 'EXPIRING_SOON'),
      startDate: data.warrantyStartDate || null,
      endDate: data.warrantyEndDate || null,
      durationDays: metrics.durationDays,
      durationMonths: metrics.durationMonths,
      remainingDays: metrics.remainingDays,
      usedDays: metrics.usedDays,
      progressPercent: metrics.progressPercent,
      policyName,
      policyDescription,
      policies,
      productId: data.productId || prod?.id,
      productName,
      productCode,
      productImage: image,
      brandName: data.brandName?.trim() || 'Chính hãng',
      categoryName: data.categoryName?.trim() || 'Linh kiện & Thiết bị PC',
      productPrice: prod?.price ?? undefined,
      specifications,
      maskedOrderCode: data.maskedOrderCode?.trim() || undefined,
      purchaseDate: data.purchaseDate || null,
      maskedCustomerName: data.maskedCustomerName?.trim() || undefined,
      maskedCustomerPhone: data.maskedCustomerPhone?.trim() || undefined,
      totalRequests: data.totalRequests ?? 0,
      timeline,
    };
  },

  /**
   * Danh sách bảo hành của khách hàng đang đăng nhập (GET /api/warranties/my)
   */
  async getMyWarranties(params: {
    keyword?: string;
    status?: string;
    page?: number;
    size?: number;
  } = {}): Promise<{
    content: Array<{
      warrantyId: number;
      orderId: number;
      orderCode: string;
      purchaseDate?: string | null;
      serialNumber: string;
      currentSerialNumber?: string | null;
      productId: number;
      productName: string;
      productCode: string;
      productImageUrl?: string | null;
      brandName?: string | null;
      categoryName?: string | null;
      policyId: number;
      policyName: string;
      durationDays: number;
      startDate: string;
      endDate: string;
      active: boolean;
      status: string;
      remainingDays: number;
      requestsCount: number;
    }>;
    totalElements: number;
    totalPages: number;
    pageNumber: number;
    pageSize: number;
  }> {
    const query = new URLSearchParams();
    if (params.keyword?.trim()) query.set('keyword', params.keyword.trim());
    if (params.status && params.status !== 'ALL') query.set('status', params.status);
    if (params.page !== undefined) query.set('page', String(params.page));
    if (params.size !== undefined) query.set('size', String(params.size));

    const qs = query.toString();
    const res = await fetchWithAuth(`${API_ENDPOINTS.WARRANTIES.MY}${qs ? `?${qs}` : ''}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      throw new Error(
        errData?.detail || errData?.message || `Không thể tải danh sách bảo hành (${res.status})`
      );
    }
    return res.json();
  },

  /**
   * [Staff only: ADMIN, MANAGER, STAFF_SALES, STAFF_TECH]
   * Tra cứu bảo hành đã kích hoạt theo đơn hàng (GET /api/warranties?orderId=...)
   * Lưu ý: Không gọi với vai trò CUSTOMER (BE trả 403 Forbidden).
   */
  async getWarrantiesByOrder(orderId: number | string): Promise<Array<Record<string, unknown>>> {
    const res = await fetchWithAuth(API_ENDPOINTS.WARRANTIES.BY_ORDER(orderId), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      throw new Error(
        errData?.detail || errData?.message || `Không thể tải bảo hành của đơn #${orderId} (${res.status})`
      );
    }
    return res.json();
  },

  /**
   * [Staff only: ADMIN, MANAGER, STAFF_SALES, STAFF_TECH]
   * Gửi yêu cầu tiếp nhận bảo hành (POST /api/warranty-requests)
   * Lưu ý: Không gọi với vai trò CUSTOMER (BE trả 403 Forbidden).
   */
  async createWarrantyRequest(payload: {
    warrantyId: number;
    customerId: number;
    issueDescription: string;
    parts?: Array<{
      type?: 'WARRANTY' | 'REPAIR' | 'UPGRADE';
      productId?: number | null;
      quantity: number;
      warrantyCoveragePercent?: number;
      unitCost?: number;
      productSerialIds?: number[];
      serialNumbers?: string[];
    }>;
  }): Promise<Record<string, unknown>> {
    const res = await fetchWithAuth(API_ENDPOINTS.WARRANTIES.REQUESTS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      throw new Error(
        errData?.detail || errData?.message || `Không thể tạo yêu cầu bảo hành (${res.status})`
      );
    }
    return res.json();
  },
};

export default warrantyLookupService;
