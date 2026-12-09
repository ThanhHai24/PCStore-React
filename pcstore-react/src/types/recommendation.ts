import type { Product } from './product';

export type RecommendationStrategy =
  | 'CONTENT_SIMILARITY'
  | 'HARDWARE_COMPANION'
  | 'SPMF_RULE_COMPATIBLE'
  | 'CO_PURCHASE_COMPATIBLE'
  | 'CART_COMPANION_COMPATIBLE'
  | 'PERSONALIZED_HYBRID'
  | 'TRENDING_POPULAR'
  | 'COLD_START_TRENDING';

export interface ProductRecommendationDto {
  productId: number;
  productCode?: string | null;
  productName: string;
  slug?: string | null;
  price: number;
  imageUrl?: string | null;
  brandId?: number | null;
  brandName?: string | null;
  primaryCategoryId?: number | null;
  primaryCategoryName?: string | null;
  productType?: string | null;
  recommendationReason?: string | null;
  strategy?: RecommendationStrategy | string | null;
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
  recommendationStrategy?: string;
  isFallback?: boolean;
}

export interface RecommendationModelInfoResponse {
  modelName: string;
  indexedProducts: number;
  inStockProducts: number;
  vocabularySize: number;
  coPurchasePairs: number;
  activeProductClusters: number;
  activeMiningRules: number;
  miningRuleOrigin: 'NONE' | 'REAL' | 'DEMO_BENCHMARK' | string;
  adaptiveMiningAlpha: number;
  excludeSeedOrders: boolean;
  warmUsers: number;
  lastBuiltAt: string | null;
  buildTimeMs: number;
}
