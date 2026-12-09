export type BackendBrandStatus = 'ACTIVE' | 'INACTIVE' | 0 | 1;

export interface BrandResponse {
  id: number;
  name: string;
  slug: string;
  description?: string | null;
  status: 'ACTIVE' | 'INACTIVE' | number;
  isDeleted?: boolean | number;
  createdDate?: string | null;
  createdBy?: number | null;
  lastModifiedDate?: string | null;
  lastModifiedBy?: number | null;
}

export interface PageResponseBrandResponse {
  content: BrandResponse[];
  pageNumber: number;
  pageSize: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
  empty: boolean;
}

export interface BrandCreateRequest {
  name: string;
  slug?: string;
  description?: string;
  status?: BackendBrandStatus;
}

export interface BrandUpdateRequest {
  name: string;
  slug?: string;
  description?: string;
  status?: BackendBrandStatus;
}

export interface BrandStatusUpdateRequest {
  status: BackendBrandStatus;
}

export interface GetBrandsParams {
  keyword?: string;
  status?: BackendBrandStatus | string; // 'ACTIVE', 'INACTIVE', or 'ALL'
  page?: number; // 0-based
  size?: number;
  sort?: string[];
}
