import { API_ENDPOINTS } from '../config/api';
import { fetchWithAuth, refreshAccessToken } from './apiClient';
import { parseJwt } from './authService';
import { getDefaultImageForProduct, getProductPath } from './productService';
import type { ProductCardProps } from '../components/storePage/boxProductCategory/productCard';
import type {
  PersonalizedRecommendationResponse,
  ProductRecommendationDto,
  RecommendationModelInfoResponse,
  RecommendedProduct,
} from '../types/recommendation';

export type {
  PersonalizedRecommendationResponse,
  ProductRecommendationDto,
  RecommendationModelInfoResponse,
  RecommendedProduct,
  RecommendationStrategy,
} from '../types/recommendation';

/**
 * Raw DTO trả về từ BE RecommendedProductResponse
 */
interface BackendRecommendedProductResponse {
  id?: number;
  productId?: number;
  name?: string;
  productName?: string;
  code?: string | null;
  productCode?: string | null;
  slug?: string | null;
  price?: number | null;
  imageUrl?: string | null;
  brandId?: number | null;
  brandName?: string | null;
  primaryCategoryId?: number | null;
  primaryCategoryName?: string | null;
  productType?: string | null;
  availableStock?: number | null;
  inStock?: boolean | null;
  averageRating?: number | null;
  reviewCount?: number | null;
  soldCount?: number | null;
  score?: number | null;
  strategy?: string | null;
  reason?: string | null;
  recommendationReason?: string | null;
  fallback?: boolean | null;
}

function getOptionalAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  try {
    const token = localStorage.getItem('pcstore_token');
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Ignore storage errors
  }
  return headers;
}

/**
 * Đảm bảo Access Token còn hiệu lực trước khi gọi endpoint permitAll có cá nhân hóa (/for-you),
 * tránh việc BE JwtAuthFilter âm thầm bỏ qua token hết hạn và trả kết quả khách vãng lai.
 */
async function getOptionalFreshAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  try {
    let token = localStorage.getItem('pcstore_token');
    const refreshToken = localStorage.getItem('pcstore_refresh_token');

    if (token) {
      const jwt = parseJwt(token);
      const isExpiringSoon = !jwt?.exp || jwt.exp * 1000 <= Date.now() + 15_000;
      if (isExpiringSoon && refreshToken) {
        const refreshed = await refreshAccessToken();
        token = refreshed;
      } else if (isExpiringSoon && !refreshToken) {
        token = null;
      }
    } else if (refreshToken) {
      token = await refreshAccessToken();
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Ignore storage/refresh errors and fall back to anonymous headers
  }
  return headers;
}

function sanitizeProductIdList(ids: Array<string | number> | undefined, maxCount: number): number[] {
  if (!ids || ids.length === 0) return [];
  const unique: number[] = [];
  const seen = new Set<number>();
  for (const raw of ids) {
    const num = Number(raw);
    if (Number.isInteger(num) && num > 0 && !seen.has(num)) {
      seen.add(num);
      unique.push(num);
      if (unique.length >= maxCount) break;
    }
  }
  return unique;
}

function resolveStrategyBadge(strategy?: string | null, isFallback?: boolean): string | undefined {
  if (isFallback || strategy === 'COLD_START_TRENDING') {
    return undefined;
  }
  switch (strategy) {
    case 'SPMF_RULE_COMPATIBLE':
    case 'CO_PURCHASE_COMPATIBLE':
      return 'MUA KÈM';
    case 'HARDWARE_COMPANION':
    case 'CART_COMPANION_COMPATIBLE':
      return 'TƯƠNG THÍCH';
    case 'PERSONALIZED_HYBRID':
      return 'CHO BẠN';
    case 'TRENDING_POPULAR':
      return 'XU HƯỚNG';
    case 'CONTENT_SIMILARITY':
    default:
      return 'GỢI Ý';
  }
}

function normalizeBackendRecommendation(
  raw: BackendRecommendedProductResponse
): ProductRecommendationDto {
  const productId = Number(raw.id ?? raw.productId ?? 0);
  const availableStock =
    typeof raw.availableStock === 'number' ? Math.max(0, raw.availableStock) : null;
  const inStock =
    typeof raw.inStock === 'boolean'
      ? raw.inStock
      : availableStock !== null
      ? availableStock > 0
      : true;

  const isColdStartFallback =
    raw.strategy === 'COLD_START_TRENDING' ||
    raw.strategy === 'TRENDING_FALLBACK' ||
    raw.strategy === 'COLD_START';

  return {
    productId,
    productCode: raw.code ?? raw.productCode ?? null,
    productName: raw.name ?? raw.productName ?? `Sản phẩm #${productId}`,
    slug: raw.slug ?? null,
    price: Number(raw.price ?? 0),
    imageUrl: raw.imageUrl ?? null,
    brandId: raw.brandId ?? null,
    brandName: raw.brandName ?? null,
    primaryCategoryId: raw.primaryCategoryId ?? null,
    primaryCategoryName: raw.primaryCategoryName ?? null,
    productType: raw.productType ?? null,
    recommendationReason: raw.reason ?? raw.recommendationReason ?? null,
    strategy: raw.strategy ?? null,
    score: raw.score ?? null,
    availableStock,
    inStock,
    averageRating: raw.averageRating ?? null,
    reviewCount: raw.reviewCount ?? null,
    soldCount: raw.soldCount ?? null,
    fallback: raw.fallback ?? isColdStartFallback,
  };
}

export function mapRecommendationToProduct(dto: ProductRecommendationDto): RecommendedProduct {
  const priceNum = dto.price != null ? Number(dto.price) : 0;
  const priceStr = priceNum > 0 ? `${priceNum.toLocaleString('vi-VN')}đ` : 'Liên hệ';

  const firstUrl = dto.imageUrl?.split(/[;,\n]/)[0]?.trim();
  const image =
    firstUrl && !firstUrl.includes('example.com')
      ? firstUrl
      : getDefaultImageForProduct({
          name: dto.productName,
          productType: dto.productType ?? undefined,
        });

  const isFallback = Boolean(dto.fallback);

  return {
    id: String(dto.productId),
    slug: dto.slug || undefined,
    title: dto.productName || `Sản phẩm #${dto.productId}`,
    images: [image],
    thumbnails: [image],
    price: priceStr,
    numericPrice: priceNum,
    badge: resolveStrategyBadge(dto.strategy, isFallback),
    inStock: dto.inStock ?? true,
    stockQuantity: typeof dto.availableStock === 'number' ? dto.availableStock : undefined,
    warrantyInfo: 'Bảo hành chính hãng',
    rating: dto.averageRating ?? 5,
    reviewCount: dto.reviewCount ?? 0,
    viewCount: 0,
    commentCount: 0,
    purchaseCount: dto.soldCount ?? 0,
    promotions: dto.recommendationReason ? [dto.recommendationReason] : [],
    specsTable: [],
    categoryName: dto.primaryCategoryName || undefined,
    brand: dto.brandName || undefined,
    recommendationReason: dto.recommendationReason || undefined,
    recommendationScore: dto.score ?? undefined,
    recommendationStrategy: dto.strategy || undefined,
    isFallback,
  };
}

export function mapRecommendationToCardProps(dto: ProductRecommendationDto): ProductCardProps {
  const product = mapRecommendationToProduct(dto);
  return {
    id: product.id,
    slug: product.slug,
    title: product.title,
    image: product.images[0],
    price: product.price,
    marketPrice: product.marketPrice,
    discountPercent: product.discountPercent,
    badge: product.badge,
    inStock: product.inStock,
    stockQuantity: product.stockQuantity,
    link: getProductPath(product),
    recommendationReason: product.recommendationReason,
  };
}

export const recommendationService = {
  /**
   * GET /api/recommendations/similar/{productId}
   */
  async getSimilarProducts(
    productId: string | number,
    limit: number = 8
  ): Promise<ProductRecommendationDto[]> {
    const safeLimit = Math.min(24, Math.max(1, limit));
    const response = await fetch(API_ENDPOINTS.RECOMMENDATIONS.SIMILAR(productId, safeLimit), {
      method: 'GET',
      headers: getOptionalAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error(`Không thể tải sản phẩm tương tự (${response.status})`);
    }

    const data = await response.json();
    const list: BackendRecommendedProductResponse[] = Array.isArray(data)
      ? data
      : Array.isArray(data?.products)
      ? data.products
      : [];
    return list.map(normalizeBackendRecommendation);
  },

  /**
   * GET /api/recommendations/bought-together/{productId}
   */
  async getFrequentlyBoughtTogether(
    productId: string | number,
    limit: number = 6
  ): Promise<ProductRecommendationDto[]> {
    const safeLimit = Math.min(24, Math.max(1, limit));
    const response = await fetch(
      API_ENDPOINTS.RECOMMENDATIONS.FREQUENTLY_BOUGHT_TOGETHER(productId, safeLimit),
      {
        method: 'GET',
        headers: getOptionalAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new Error(`Không thể tải sản phẩm thường mua cùng nhau (${response.status})`);
    }

    const data = await response.json();
    const list: BackendRecommendedProductResponse[] = Array.isArray(data)
      ? data
      : Array.isArray(data?.products)
      ? data.products
      : [];
    return list.map(normalizeBackendRecommendation);
  },

  /**
   * GET /api/recommendations/for-cart (Authenticated)
   */
  async getCartRecommendations(limit: number = 6): Promise<ProductRecommendationDto[]> {
    const safeLimit = Math.min(24, Math.max(1, limit));
    const response = await fetchWithAuth(API_ENDPOINTS.RECOMMENDATIONS.FOR_CART(safeLimit), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`Không thể tải gợi ý hoàn thiện giỏ hàng (${response.status})`);
    }

    const data = await response.json();
    return Array.isArray(data)
      ? (data as BackendRecommendedProductResponse[]).map(normalizeBackendRecommendation)
      : [];
  },

  /**
   * GET /api/recommendations/for-items (Guest Cart & PC Builder)
   */
  async getItemsRecommendations(
    productIds: Array<string | number>,
    limit: number = 6
  ): Promise<ProductRecommendationDto[]> {
    const safeLimit = Math.min(24, Math.max(1, limit));
    const safeIds = sanitizeProductIdList(productIds, 20);
    const response = await fetch(
      API_ENDPOINTS.RECOMMENDATIONS.FOR_ITEMS(safeIds, safeLimit),
      {
        method: 'GET',
        headers: getOptionalAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new Error(`Không thể tải gợi ý tương thích cho danh sách sản phẩm (${response.status})`);
    }

    const data = await response.json();
    return Array.isArray(data)
      ? (data as BackendRecommendedProductResponse[]).map(normalizeBackendRecommendation)
      : [];
  },

  /**
   * GET /api/recommendations/for-you
   */
  async getPersonalizedRecommendations(
    limit: number = 12,
    recentIds?: Array<string | number>
  ): Promise<PersonalizedRecommendationResponse> {
    const safeLimit = Math.min(24, Math.max(1, limit));
    const safeRecentIds = sanitizeProductIdList(recentIds, 10);
    const headers = await getOptionalFreshAuthHeaders();

    const response = await fetch(
      API_ENDPOINTS.RECOMMENDATIONS.PERSONALIZED(safeLimit, safeRecentIds),
      {
        method: 'GET',
        headers,
      }
    );

    if (!response.ok) {
      throw new Error(`Không thể tải gợi ý cá nhân hóa (${response.status})`);
    }

    const data = await response.json();
    if (Array.isArray(data)) {
      const products = (data as BackendRecommendedProductResponse[]).map(
        normalizeBackendRecommendation
      );
      const firstStrategy = products[0]?.strategy ?? null;
      return {
        strategy: firstStrategy,
        isFallback: products.length === 0 || products.every((p) => Boolean(p.fallback)),
        products,
      };
    }

    const rawProducts: BackendRecommendedProductResponse[] = Array.isArray(data?.products)
      ? data.products
      : [];
    return {
      ...data,
      products: rawProducts.map(normalizeBackendRecommendation),
    };
  },

  /**
   * GET /api/recommendations/trending
   */
  async getTrendingProducts(
    categoryId?: string | number,
    limit: number = 12
  ): Promise<ProductRecommendationDto[]> {
    const safeLimit = Math.min(24, Math.max(1, limit));
    const response = await fetch(API_ENDPOINTS.RECOMMENDATIONS.TRENDING(categoryId, safeLimit), {
      method: 'GET',
      headers: getOptionalAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error(`Không thể tải sản phẩm nổi bật (${response.status})`);
    }

    const data = await response.json();
    return Array.isArray(data)
      ? (data as BackendRecommendedProductResponse[]).map(normalizeBackendRecommendation)
      : [];
  },

  /**
   * GET /api/admin/recommendations/status
   */
  async getModelStatus(): Promise<RecommendationModelInfoResponse> {
    const response = await fetchWithAuth(API_ENDPOINTS.RECOMMENDATIONS.ADMIN_STATUS, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Không thể tải trạng thái mô hình gợi ý (${response.status})`);
    }
    return response.json();
  },

  /**
   * POST /api/admin/recommendations/refresh
   */
  async refreshModel(): Promise<RecommendationModelInfoResponse> {
    const response = await fetchWithAuth(API_ENDPOINTS.RECOMMENDATIONS.ADMIN_REFRESH, {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Không thể làm mới mô hình gợi ý (${response.status})`);
    }
    return response.json();
  },
};
