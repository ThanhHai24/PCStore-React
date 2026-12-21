import { API_ENDPOINTS } from '../config/api';
import { fetchWithAuth } from './apiClient';
import type {
  AssociationRuleResponse,
  CustomerClusterSummaryResponse,
  MiningDataOrigin,
  MiningModelType,
  MiningRunRequest,
  MiningRunResponse,
  PageResponseProductClusterSample,
  ProductClusterSummaryResponse,
  SequentialPatternResponse,
} from '../types/adminMining';

async function handleResponse<T>(res: Response, fallbackMsg: string): Promise<T> {
  const contentType = res.headers.get('content-type');
  const isJson = Boolean(
    contentType && (contentType.includes('application/json') || contentType.includes('+json'))
  );
  const data = isJson ? await res.json().catch(() => null) : await res.text().catch(() => null);

  if (!res.ok) {
    const msg =
      (typeof data === 'object' && data !== null
        ? data.detail || data.message || data.error
        : typeof data === 'string' && data
          ? data
          : null) || `${fallbackMsg} (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export const adminMiningService = {
  /** POST /api/admin/mining/run */
  async runMining(request: MiningRunRequest): Promise<MiningRunResponse> {
    const res = await fetchWithAuth(API_ENDPOINTS.MINING.RUN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    return handleResponse<MiningRunResponse>(res, 'Không thể chạy thuật toán khai phá dữ liệu');
  },

  /** GET /api/admin/mining/runs */
  async listRuns(params?: {
    modelType?: MiningModelType;
    dataOrigin?: MiningDataOrigin;
    limit?: number;
  }): Promise<MiningRunResponse[]> {
    const query = new URLSearchParams();
    if (params?.modelType) query.set('modelType', params.modelType);
    if (params?.dataOrigin) query.set('dataOrigin', params.dataOrigin);
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    const qs = query.toString();
    const res = await fetchWithAuth(`${API_ENDPOINTS.MINING.RUNS}${qs ? `?${qs}` : ''}`);
    return handleResponse<MiningRunResponse[]>(res, 'Không thể tải lịch sử phiên chạy khai phá');
  },

  /** POST /api/admin/mining/runs/{id}/activate */
  async activateRun(id: number | string): Promise<MiningRunResponse> {
    const res = await fetchWithAuth(API_ENDPOINTS.MINING.ACTIVATE_RUN(id), {
      method: 'POST',
    });
    return handleResponse<MiningRunResponse>(res, `Không thể kích hoạt phiên khai phá #${id}`);
  },

  /** GET /api/admin/mining/product-clusters */
  async getProductClusters(runId?: number): Promise<ProductClusterSummaryResponse> {
    const qs = runId !== undefined ? `?runId=${runId}` : '';
    const res = await fetchWithAuth(`${API_ENDPOINTS.MINING.PRODUCT_CLUSTERS}${qs}`);
    return handleResponse<ProductClusterSummaryResponse>(res, 'Không thể tải kết quả phân cụm sản phẩm');
  },

  /** GET /api/admin/mining/product-clusters/items */
  async getProductClusterItems(params?: {
    runId?: number;
    clusterId?: number;
    categoryId?: number;
    keyword?: string;
    page?: number;
    size?: number;
  }): Promise<PageResponseProductClusterSample> {
    const query = new URLSearchParams();
    if (params?.runId !== undefined) query.set('runId', String(params.runId));
    if (params?.clusterId !== undefined) query.set('clusterId', String(params.clusterId));
    if (params?.categoryId !== undefined) query.set('categoryId', String(params.categoryId));
    if (params?.keyword && params.keyword.trim()) query.set('keyword', params.keyword.trim());
    if (params?.page !== undefined) query.set('page', String(params.page));
    if (params?.size !== undefined) query.set('size', String(params.size));
    const qs = query.toString();
    const res = await fetchWithAuth(`${API_ENDPOINTS.MINING.PRODUCT_CLUSTER_ITEMS}${qs ? `?${qs}` : ''}`);
    return handleResponse<PageResponseProductClusterSample>(res, 'Không thể tải danh sách sản phẩm phân cụm');
  },

  /** GET /api/admin/mining/association-rules */
  async getAssociationRules(params?: {
    runId?: number;
    minLift?: number;
    minConfidence?: number;
    limit?: number;
  }): Promise<AssociationRuleResponse[]> {
    const query = new URLSearchParams();
    if (params?.runId !== undefined) query.set('runId', String(params.runId));
    if (params?.minLift !== undefined) query.set('minLift', String(params.minLift));
    if (params?.minConfidence !== undefined) query.set('minConfidence', String(params.minConfidence));
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    const qs = query.toString();
    const res = await fetchWithAuth(`${API_ENDPOINTS.MINING.ASSOCIATION_RULES}${qs ? `?${qs}` : ''}`);
    return handleResponse<AssociationRuleResponse[]>(res, 'Không thể tải luật kết hợp mua kèm');
  },

  /** GET /api/admin/mining/sequential-patterns */
  async getSequentialPatterns(params?: {
    runId?: number;
    limit?: number;
  }): Promise<SequentialPatternResponse[]> {
    const query = new URLSearchParams();
    if (params?.runId !== undefined) query.set('runId', String(params.runId));
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    const qs = query.toString();
    const res = await fetchWithAuth(`${API_ENDPOINTS.MINING.SEQUENTIAL_PATTERNS}${qs ? `?${qs}` : ''}`);
    return handleResponse<SequentialPatternResponse[]>(res, 'Không thể tải mẫu chuỗi hành vi mua');
  },

  /** GET /api/admin/mining/clusters/summary */
  async getCustomerClustersSummary(runId?: number): Promise<CustomerClusterSummaryResponse> {
    const qs = runId !== undefined ? `?runId=${runId}` : '';
    const res = await fetchWithAuth(`${API_ENDPOINTS.MINING.CUSTOMER_CLUSTERS_SUMMARY}${qs}`);
    return handleResponse<CustomerClusterSummaryResponse>(res, 'Không thể tải thống kê phân cụm khách hàng RFM');
  },
};
