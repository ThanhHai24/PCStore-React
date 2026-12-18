import type { PageResponse } from './adminAnalytics';

export type MiningModelType =
  | 'PRODUCT_CLUSTERING'
  | 'ASSOCIATION_RULE'
  | 'SEQUENTIAL_PATTERN'
  | 'RFM_CLUSTERING';

export type MiningDataOrigin = 'REAL' | 'DEMO_BENCHMARK';

export type SequenceGranularity = 'CATEGORY' | 'PRODUCT';

export type MiningRunStatus = 'RUNNING' | 'SUCCESS' | 'FAILED' | 'SKIPPED_INSUFFICIENT_DATA' | string;

export interface MiningRunRequest {
  modelType: MiningModelType;
  dataOrigin?: MiningDataOrigin;
  minSupport?: number;
  minConfidence?: number;
  minLift?: number;
  k?: number;
  granularity?: SequenceGranularity;
  activateOnSuccess?: boolean;
}

export interface MiningRunResponse {
  id: number;
  modelType: MiningModelType;
  algorithmName: string;
  dataOrigin: MiningDataOrigin;
  parameters?: Record<string, unknown> | null;
  metrics?: Record<string, unknown> | null;
  recordCount: number;
  status: MiningRunStatus;
  active: boolean;
  note?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdBy?: number | null;
}

export interface ProductClusterSample {
  productId: number;
  productName: string;
  productCode: string;
  categoryName?: string | null;
  clusterId: number;
  clusterLabel: string;
  priceVnd: number;
  specScore: number;
  silhouetteSample: number;
}

export interface ProductClusterGroup {
  clusterId: number;
  clusterLabel: string;
  productCount: number;
  minPriceVnd: number;
  avgPriceVnd: number;
  maxPriceVnd: number;
  avgSpecScore: number;
  avgSilhouette: number;
  sampleProducts: ProductClusterSample[];
}

export interface ProductClusterSummaryResponse {
  runId?: number | null;
  dataOrigin?: MiningDataOrigin | null;
  finishedAt?: string | null;
  totalProducts: number;
  globalSilhouetteScore: number;
  clusters: ProductClusterGroup[];
}

export type PageResponseProductClusterSample = PageResponse<ProductClusterSample>;

export interface AssociationRuleItemRef {
  id: number;
  name: string;
  code?: string | null;
}

export interface AssociationRuleResponse {
  id: number;
  runId: number;
  antecedents: AssociationRuleItemRef[];
  consequents: AssociationRuleItemRef[];
  support: number;
  confidence: number;
  lift: number;
  occurrenceCount: number;
}

export interface SequentialPatternStepItem {
  id: number;
  name: string;
}

export interface SequentialPatternResponse {
  id: number;
  runId: number;
  granularity: SequenceGranularity;
  steps: SequentialPatternStepItem[][];
  readableJourney: string;
  supportCount: number;
  supportRatio: number;
}

export interface CustomerClusterMember {
  userId: number;
  username: string;
  fullName: string;
  recencyDays: number;
  frequency: number;
  monetaryVnd: number;
  silhouetteSample: number;
}

export interface CustomerClusterGroup {
  clusterId: number;
  clusterLabel: string;
  customerCount: number;
  totalRevenueVnd: number;
  avgRecencyDays: number;
  avgFrequency: number;
  avgMonetaryVnd: number;
  avgSilhouette: number;
  members: CustomerClusterMember[];
}

export interface CustomerClusterSummaryResponse {
  runId?: number | null;
  dataOrigin?: MiningDataOrigin | null;
  finishedAt?: string | null;
  totalCustomers: number;
  globalSilhouetteScore: number;
  clusters: CustomerClusterGroup[];
}
