import { API_ENDPOINTS } from '../config/api';
import { fetchWithAuth } from './apiClient';
import { getDefaultImageForProduct, getProductPath } from './productService';
import type { Product } from '../types/product';
import type { ProductCardProps } from '../components/storePage/boxProductCategory/productCard';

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

export interface ProductRecommendationDto {
  productId: number;
  productCode?: string | null;
  slug?: string | null;
  productName: string;
  price: number;
  imageUrl?: string | null;
  recommendationReason?: string | null;
  strategy?: string | null;
  score?: number | null;
  availableStock?: number | null;
  inStock?: boolean | null;
  averageRating?: number | null;
  reviewCount?: number | null;
  soldCount?: number | null;
  fallback?: boolean | null;
}

export interface PersonalizedRecommendationResponse {
  customerId?: number | null;
  clusterId?: number | null;
  clusterLabel?: string | null;
  strategy?: string | null;
  isFallback?: boolean | null;
  fallbackReason?: string | null;
  products: ProductRecommendationDto[];
}

export interface RecommendedProduct extends Product {
  recommendationReason?: string;
  recommendationScore?: number;
  isFallback?: boolean;
}

export interface RecommendationModelInfoResponse {
  modelName?: string;
  indexedProducts?: number;
  inStockProducts?: number;
  vocabularySize?: number;
  coPurchasePairs?: number;
  activeProductClusters?: number;
  activeMiningRules?: number;
  miningRuleOrigin?: string | null;
  adaptiveMiningAlpha?: number;
  excludeSeedOrders?: boolean;
  warmUsers?: number;
  lastBuiltAt?: string | null;
  buildTimeMs?: number;
  [key: string]: unknown;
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

function normalizeBackendRecommendation(raw: BackendRecommendedProductResponse): ProductRecommendationDto {
  const productId = Number(raw.id ?? raw.productId ?? 0);
  const availableStock =
    typeof raw.availableStock === 'number' ? Math.max(0, raw.availableStock) : null;
  const inStock =
    typeof raw.inStock === 'boolean'
      ? raw.inStock
      : availableStock !== null
      ? availableStock > 0
      : true;

  return {
    productId,
    productCode: raw.code ?? raw.productCode ?? null,
    slug: raw.slug ?? null,
    productName: raw.name ?? raw.productName ?? `Sản phẩm #${productId}`,
    price: Number(raw.price ?? 0),
    imageUrl: raw.imageUrl ?? null,
    recommendationReason: raw.reason ?? raw.recommendationReason ?? null,
    strategy: raw.strategy ?? null,
    score: raw.score ?? null,
    availableStock,
    inStock,
    averageRating: raw.averageRating ?? null,
    reviewCount: raw.reviewCount ?? null,
    soldCount: raw.soldCount ?? null,
    fallback: raw.fallback ?? (raw.strategy === 'TRENDING_FALLBACK' || raw.strategy === 'COLD_START'),
  };
}

export function mapRecommendationToProduct(dto: ProductRecommendationDto): RecommendedProduct {
  const priceNum = dto.price != null ? Number(dto.price) : 0;
  const priceStr = priceNum > 0 ? `${priceNum.toLocaleString('vi-VN')}đ` : 'Liên hệ';

  const firstUrl = dto.imageUrl?.split(/[;,\n]/)[0]?.trim();
  const image =
    firstUrl && !firstUrl.includes('example.com')
      ? firstUrl
      : getDefaultImageForProduct({ name: dto.productName });

  return {
    id: String(dto.productId),
    slug: dto.slug || undefined,
    title: dto.productName || `Sản phẩm #${dto.productId}`,
    images: [image],
    thumbnails: [image],
    price: priceStr,
    numericPrice: priceNum,
    marketPrice: undefined,
    discountPercent: undefined,
    badge: dto.fallback ? undefined : 'GỢI Ý',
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
    recommendationReason: dto.recommendationReason || undefined,
    recommendationScore: dto.score ?? undefined,
    isFallback: dto.fallback ?? false,
  };
}

export function mapRecommendationToCardProps(dto: ProductRecommendationDto): ProductCardProps {
  const priceNum = dto.price != null ? Number(dto.price) : 0;
  const priceStr = priceNum > 0 ? `${priceNum.toLocaleString('vi-VN')}đ` : 'Liên hệ';

  const firstUrl = dto.imageUrl?.split(/[;,\n]/)[0]?.trim();
  const image =
    firstUrl && !firstUrl.includes('example.com')
      ? firstUrl
      : getDefaultImageForProduct({ name: dto.productName });

  return {
    id: dto.productId,
    slug: dto.slug || undefined,
    title: dto.productName || `Sản phẩm #${dto.productId}`,
    image,
    price: priceStr,
    badge: dto.fallback ? undefined : 'HOT',
    promotion: dto.recommendationReason || undefined,
    inStock: dto.inStock ?? true,
    stockQuantity: typeof dto.availableStock === 'number' ? dto.availableStock : undefined,
    link: getProductPath({ id: dto.productId, slug: dto.slug || undefined }),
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
   * GET /api/recommendations/for-cart (khách hàng đã đăng nhập)
   */
  async getCartRecommendations(limit: number = 8): Promise<ProductRecommendationDto[]> {
    const safeLimit = Math.min(20, Math.max(1, limit));
    const response = await fetchWithAuth(API_ENDPOINTS.RECOMMENDATIONS.FOR_CART(safeLimit), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Không thể tải gợi ý cho giỏ hàng (${response.status})`);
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
   * GET /api/recommendations/for-items (giỏ hàng khách vãng lai / Build PC)
   */
  async getItemsRecommendations(
    productIds: Array<string | number>,
    limit: number = 8
  ): Promise<ProductRecommendationDto[]> {
    if (!productIds || productIds.length === 0) return [];
    const safeLimit = Math.min(20, Math.max(1, limit));
    const response = await fetch(API_ENDPOINTS.RECOMMENDATIONS.FOR_ITEMS(productIds, safeLimit), {
      method: 'GET',
      headers: getOptionalAuthHeaders(),
    });
    if (!response.ok) {
      throw new Error(`Không thể tải gợi ý theo danh sách sản phẩm (${response.status})`);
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
   * GET /api/recommendations/for-you
   */
  async getPersonalizedRecommendations(
    limit: number = 12,
    recentIds?: Array<string | number>
  ): Promise<PersonalizedRecommendationResponse> {
    const safeLimit = Math.min(24, Math.max(1, limit));
    const url = API_ENDPOINTS.RECOMMENDATIONS.PERSONALIZED(safeLimit, recentIds);
    const hasToken = Boolean(localStorage.getItem('pcstore_token'));
    const response = hasToken
      ? await fetchWithAuth(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        })
      : await fetch(url, {
          method: 'GET',
          headers: getOptionalAuthHeaders(),
        });

    if (!response.ok) {
      throw new Error(`Không thể tải gợi ý cá nhân hóa (${response.status})`);
    }

    const data = await response.json();
    // BE trả về mảng List<RecommendedProductResponse> trực tiếp
    if (Array.isArray(data)) {
      const products = (data as BackendRecommendedProductResponse[]).map(
        normalizeBackendRecommendation
      );
      const firstStrategy = products[0]?.strategy ?? null;
      return {
        strategy: firstStrategy,
        isFallback: products.every((p) => Boolean(p.fallback)),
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
