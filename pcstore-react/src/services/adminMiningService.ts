import { API_ENDPOINTS } from '../config/api';
import { fetchWithAuth } from './apiClient';
import type {
  AssociationRuleResponse,
  CustomerClusterSummaryResponse,
  MiningDataOrigin,
  MiningModelType,
  MiningPageResponse,
  MiningRunRequest,
  MiningRunResponse,
  ProductClusterSample,
  ProductClusterSummaryResponse,
  SequentialPatternResponse,
} from '../types/adminMining';

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return fallback;
    const parsed = JSON.parse(text) as { message?: string; error?: string; detail?: string };
    return parsed.message || parsed.detail || parsed.error || fallback;
  } catch {
    return fallback;
  }
}

export const adminMiningService = {
  /**
   * POST /api/admin/mining/run
   */
  async runMining(payload: MiningRunRequest): Promise<MiningRunResponse> {
    const response = await fetchWithAuth(API_ENDPOINTS.ADMIN_MINING.RUN, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(
        await parseErrorMessage(
          response,
          `Không thể thực thi thuật toán khai phá (${response.status})`
        )
      );
    }

    return response.json();
  },

  /**
   * GET /api/admin/mining/runs
   */
  async listRuns(params?: {
    modelType?: MiningModelType | '';
    dataOrigin?: MiningDataOrigin | '';
    limit?: number;
  }): Promise<MiningRunResponse[]> {
    const response = await fetchWithAuth(
      API_ENDPOINTS.ADMIN_MINING.RUNS({
        modelType: params?.modelType || undefined,
        dataOrigin: params?.dataOrigin || undefined,
        limit: params?.limit,
      }),
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      }
    );

    if (!response.ok) {
      throw new Error(
        await parseErrorMessage(
          response,
          `Không thể tải lịch sử phiên chạy khai phá (${response.status})`
        )
      );
    }

    const data = await response.json();
    return Array.isArray(data) ? data : [];
  },

  /**
   * POST /api/admin/mining/runs/{id}/activate
   */
  async activateRun(runId: number): Promise<MiningRunResponse> {
    const response = await fetchWithAuth(API_ENDPOINTS.ADMIN_MINING.ACTIVATE_RUN(runId), {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(
        await parseErrorMessage(
          response,
          `Không thể kích hoạt phiên chạy #${runId} (${response.status})`
        )
      );
    }

    return response.json();
  },

  /**
   * GET /api/admin/mining/product-clusters
   */
  async getProductClusters(runId?: number): Promise<ProductClusterSummaryResponse> {
    const response = await fetchWithAuth(API_ENDPOINTS.ADMIN_MINING.PRODUCT_CLUSTERS(runId), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(
        await parseErrorMessage(
          response,
          `Không thể tải tổng hợp phân cụm sản phẩm (${response.status})`
        )
      );
    }

    return response.json();
  },

  /**
   * GET /api/admin/mining/product-clusters/items
   */
  async getProductClusterItems(params?: {
    runId?: number;
    clusterId?: number;
    categoryId?: number;
    keyword?: string;
    page?: number;
    size?: number;
  }): Promise<MiningPageResponse<ProductClusterSample>> {
    const response = await fetchWithAuth(
      API_ENDPOINTS.ADMIN_MINING.PRODUCT_CLUSTER_ITEMS(params),
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      }
    );

    if (!response.ok) {
      throw new Error(
        await parseErrorMessage(
          response,
          `Không thể tải danh sách sản phẩm trong cụm (${response.status})`
        )
      );
    }

    return response.json();
  },

  /**
   * GET /api/admin/mining/association-rules
   */
  async getAssociationRules(params?: {
    runId?: number;
    minLift?: number;
    minConfidence?: number;
    limit?: number;
  }): Promise<AssociationRuleResponse[]> {
    const response = await fetchWithAuth(API_ENDPOINTS.ADMIN_MINING.ASSOCIATION_RULES(params), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(
        await parseErrorMessage(
          response,
          `Không thể tải danh sách luật kết hợp (${response.status})`
        )
      );
    }

    const data = await response.json();
    return Array.isArray(data) ? data : [];
  },

  /**
   * GET /api/admin/mining/sequential-patterns
   */
  async getSequentialPatterns(params?: {
    runId?: number;
    limit?: number;
  }): Promise<SequentialPatternResponse[]> {
    const response = await fetchWithAuth(API_ENDPOINTS.ADMIN_MINING.SEQUENTIAL_PATTERNS(params), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(
        await parseErrorMessage(
          response,
          `Không thể tải chuỗi hành vi mua nối tiếp (${response.status})`
        )
      );
    }

    const data = await response.json();
    return Array.isArray(data) ? data : [];
  },

  /**
   * GET /api/admin/mining/clusters/summary
   */
  async getCustomerClustersSummary(runId?: number): Promise<CustomerClusterSummaryResponse> {
    const response = await fetchWithAuth(API_ENDPOINTS.ADMIN_MINING.CUSTOMER_CLUSTERS(runId), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(
        await parseErrorMessage(
          response,
          `Không thể tải thống kê phân cụm khách hàng RFM (${response.status})`
        )
      );
    }

    return response.json();
  },
};
