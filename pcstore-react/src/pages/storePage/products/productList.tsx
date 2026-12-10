import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useParams, useSearchParams, useNavigate } from 'react-router-dom';
import {
  Search,
  SlidersHorizontal,
  X,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  LayoutGrid,
  List,
  AlertCircle,
  RefreshCw,
  PackageSearch,
  Check,
  ArrowUpDown,
  RotateCcw,
} from 'lucide-react';
import { getProducts, formatProductToCardProps } from '../../../services/productService';
import {
  recommendationService,
  mapRecommendationToCardProps,
} from '../../../services/recommendationService';
import { categoryService } from '../../../services/categoryService';
import { brandService } from '../../../services/brandService';
import type { ProductResponse } from '../../../types/adminProduct';
import type { CategoryResponse, CategoryTreeResponse } from '../../../types/adminCategory';
import type { BrandResponse } from '../../../types/adminBrand';
import ProductCard, { type ProductCardProps } from '../../../components/storePage/boxProductCategory/productCard';
import ProductListItem from '../../../components/storePage/products/productListItem';
import {
  PRICE_RANGES,
  PRODUCT_TYPE_OPTIONS,
  SORT_OPTIONS,
  type SortOption,
  resolveCategoryFromDb,
  productMatchesDbCategory,
  matchesSearchKeyword,
  addRecentSearch,
  normalizeText,
  collectDescendantCategoryIds,
} from '../../../utils/productFilterHelper';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle';

const PAGE_SIZE = 16;

const QUICK_SUGGESTIONS = [
  'RTX 4070',
  'Core i5',
  'Ryzen 7',
  'PC Gaming',
  'RAM DDR5',
  'SSD 1TB',
];

function parsePositiveNumber(val: string | null): number | undefined {
  if (!val || !val.trim()) return undefined;
  const num = Number(val.replace(/[^\d]/g, ''));
  return Number.isFinite(num) && num >= 0 ? num : undefined;
}

function formatPriceShort(value?: number): string {
  if (value === undefined) return '';
  if (value >= 1_000_000) {
    const m = value / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)} triệu`;
  }
  return `${value.toLocaleString('vi-VN')}đ`;
}

function isActiveCategoryStatus(status: CategoryResponse['status']): boolean {
  return status !== 0 && String(status).toUpperCase() !== 'INACTIVE';
}

function filterActiveTree(nodes: CategoryTreeResponse[]): CategoryTreeResponse[] {
  return nodes
    .filter((n) => isActiveCategoryStatus(n.status))
    .map((n) => ({
      ...n,
      children: n.children ? filterActiveTree(n.children) : [],
    }));
}

function buildTreeFromFlat(flat: CategoryResponse[]): CategoryTreeResponse[] {
  const nodeMap = new Map<number, CategoryTreeResponse>();
  flat.forEach((c) => {
    nodeMap.set(Number(c.id), {
      id: Number(c.id),
      name: c.name,
      slug: c.slug,
      description: c.description,
      status: c.status,
      parentId: c.parentId != null ? Number(c.parentId) : null,
      children: [],
    });
  });

  const roots: CategoryTreeResponse[] = [];
  nodeMap.forEach((node) => {
    if (node.parentId != null && nodeMap.has(node.parentId)) {
      nodeMap.get(node.parentId)!.children!.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

function flattenActiveTree(nodes: CategoryTreeResponse[]): CategoryResponse[] {
  const result: CategoryResponse[] = [];
  const walk = (list: CategoryTreeResponse[]) => {
    for (const n of list) {
      result.push({
        id: Number(n.id),
        name: n.name,
        slug: n.slug,
        description: n.description,
        status: n.status,
        parentId: n.parentId != null ? Number(n.parentId) : null,
      });
      if (n.children && n.children.length > 0) {
        walk(n.children);
      }
    }
  };
  walk(nodes);
  return result;
}

function findCategoryPathIds(
  targetId: number,
  nodes: CategoryTreeResponse[],
  trail: number[] = []
): number[] | null {
  for (const node of nodes) {
    const nid = Number(node.id);
    const nextTrail = [...trail, nid];
    if (nid === targetId) return nextTrail;
    if (node.children && node.children.length > 0) {
      const found = findCategoryPathIds(targetId, node.children, nextTrail);
      if (found) return found;
    }
  }
  return null;
}

export const StoreProductList: React.FC = () => {
  const { slug: routeCategorySlug } = useParams<{ slug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Remote data states
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [totalResults, setTotalResults] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [allActiveCount, setAllActiveCount] = useState<number>(0);
  const [categoryCounts, setCategoryCounts] = useState<Map<number, number>>(new Map());
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [categoryTree, setCategoryTree] = useState<CategoryTreeResponse[]>([]);
  const [brands, setBrands] = useState<BrandResponse[]>([]);
  const [metaLoaded, setMetaLoaded] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // URL-synced filters
  const searchQuery =
    searchParams.get('search') ||
    searchParams.get('keyword') ||
    searchParams.get('q') ||
    '';
  const queryCategoryParam = searchParams.get('categoryId') || '';
  const activeCategorySlugOrId = routeCategorySlug || queryCategoryParam || undefined;

  const selectedBrandIds = useMemo(() => {
    const raw = searchParams.get('brandId') || '';
    if (!raw.trim()) return [] as number[];
    return raw
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
  }, [searchParams]);

  const selectedProductType = (
    searchParams.get('type') ||
    searchParams.get('productType') ||
    'ALL'
  ).toUpperCase();

  const minPrice = parsePositiveNumber(searchParams.get('minPrice'));
  const maxPrice = parsePositiveNumber(searchParams.get('maxPrice'));
  const onlyInStock = searchParams.get('inStock') === 'true';

  const sortBy = ((): SortOption => {
    const raw = searchParams.get('sort') as SortOption | null;
    if (raw && SORT_OPTIONS.some((o) => o.value === raw)) return raw;
    return 'newest';
  })();

  const currentPage = Math.max(1, Number(searchParams.get('page')) || 1);
  const viewMode: 'grid' | 'list' = searchParams.get('view') === 'list' ? 'list' : 'grid';

  // Local UI state
  const priceSyncKey = `${minPrice ?? ''}-${maxPrice ?? ''}`;
  const [customMinInput, setCustomMinInput] = useState(minPrice !== undefined ? String(minPrice) : '');
  const [customMaxInput, setCustomMaxInput] = useState(maxPrice !== undefined ? String(maxPrice) : '');
  const [prevPriceSyncKey, setPrevPriceSyncKey] = useState(priceSyncKey);
  if (priceSyncKey !== prevPriceSyncKey) {
    setPrevPriceSyncKey(priceSyncKey);
    setCustomMinInput(minPrice !== undefined ? String(minPrice) : '');
    setCustomMaxInput(maxPrice !== undefined ? String(maxPrice) : '');
  }

  const [brandSearch, setBrandSearch] = useState('');
  const [showAllBrands, setShowAllBrands] = useState(false);
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Set<number>>(new Set());
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  // 1. Tải metadata (danh mục, thương hiệu, tổng số sản phẩm) 1 lần
  const loadMetadata = useCallback(async () => {
    const [categoriesRes, treeRes, brandsRes, totalCountRes] = await Promise.allSettled([
      categoryService.getCategories(),
      categoryService.getCategoryTree(),
      brandService.getBrands(),
      getProducts({ page: 0, size: 1, status: 'ACTIVE' }),
    ]);

    const rawActiveCats =
      categoriesRes.status === 'fulfilled' && categoriesRes.value?.content
        ? categoriesRes.value.content.filter((c) => isActiveCategoryStatus(c.status))
        : [];

    const rawActiveTree =
      treeRes.status === 'fulfilled' && Array.isArray(treeRes.value)
        ? filterActiveTree(treeRes.value)
        : [];

    const treeData = rawActiveTree.length > 0 ? rawActiveTree : buildTreeFromFlat(rawActiveCats);
    const activeCats = rawActiveCats.length > 0 ? rawActiveCats : flattenActiveTree(treeData);

    const activeBrands =
      brandsRes.status === 'fulfilled' && brandsRes.value?.content
        ? brandsRes.value.content.filter(
            (b) => b.status !== 0 && String(b.status).toUpperCase() !== 'INACTIVE'
          )
        : [];

    const totalActive =
      totalCountRes.status === 'fulfilled' ? (totalCountRes.value?.totalElements ?? 0) : 0;

    return { activeCats, treeData, activeBrands, totalActive };
  }, []);

  useEffect(() => {
    let cancelled = false;

    loadMetadata()
      .then(({ activeCats, treeData, activeBrands, totalActive }) => {
        if (cancelled) return;
        setCategories(activeCats);
        setCategoryTree(treeData);
        setBrands(activeBrands);
        setAllActiveCount(totalActive);
        setMetaLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Lỗi tải danh mục/thương hiệu:', err);
        setMetaLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [loadMetadata]);

  // Helper: tải số lượng sản phẩm (size=1) cho các danh mục đang hiển thị trong sidebar
  const fetchedCategoryCountIdsRef = React.useRef<Set<number>>(new Set());

  const fetchCountsForCategoryIds = useCallback(async (ids: number[]) => {
    const missing = ids.filter((id) => !fetchedCategoryCountIdsRef.current.has(id));
    if (missing.length === 0) return;
    missing.forEach((id) => fetchedCategoryCountIdsRef.current.add(id));

    const results = await Promise.allSettled(
      missing.map(async (catId) => {
        const res = await getProducts({ page: 0, size: 1, status: 'ACTIVE', categoryId: catId });
        return { catId, total: res.totalElements ?? 0 };
      })
    );

    setCategoryCounts((prev) => {
      const next = new Map(prev);
      for (const r of results) {
        if (r.status === 'fulfilled') {
          next.set(r.value.catId, r.value.total);
        }
      }
      return next;
    });
  }, []);

  // Tải số lượng cho các danh mục gốc + các danh mục con đang mở rộng
  useEffect(() => {
    if (categoryTree.length === 0) return;
    const visibleIds: number[] = [];
    const collectVisible = (nodes: CategoryTreeResponse[]) => {
      for (const n of nodes) {
        const nid = Number(n.id);
        visibleIds.push(nid);
        if (expandedCategoryIds.has(nid) && n.children && n.children.length > 0) {
          collectVisible(n.children);
        }
      }
    };
    collectVisible(categoryTree);
    fetchCountsForCategoryIds(visibleIds);
  }, [categoryTree, expandedCategoryIds, fetchCountsForCategoryIds]);

  const handleRetryFetch = () => {
    setLoading(true);
    setError(null);
    setReloadTick((t) => t + 1);
  };

  // Lookup maps
  const categoryMap = useMemo(() => {
    const map = new Map<number, CategoryResponse>();
    categories.forEach((c) => map.set(c.id, c));
    return map;
  }, [categories]);

  const brandMap = useMemo(() => {
    const map = new Map<number, string>();
    brands.forEach((b) => map.set(b.id, b.name));
    return map;
  }, [brands]);

  // Resolved active category strictly from DB
  const activeDbCategory = useMemo(
    () => resolveCategoryFromDb(activeCategorySlugOrId, categories, categoryTree),
    [activeCategorySlugOrId, categories, categoryTree]
  );
  const isUnknownCategorySlug = Boolean(metaLoaded && activeCategorySlugOrId && !activeDbCategory);

  // Tự động mở rộng nhánh danh mục cha chứa danh mục đang chọn
  useEffect(() => {
    if (!activeDbCategory || categoryTree.length === 0) return;
    const pathIds = findCategoryPathIds(Number(activeDbCategory.category.id), categoryTree);
    if (pathIds && pathIds.length > 0) {
      setExpandedCategoryIds((prev) => {
        const next = new Set(prev);
        pathIds.forEach((pid) => next.add(pid));
        return next;
      });
    }
  }, [activeDbCategory, categoryTree]);

  const toggleCategoryExpand = (catId: number) => {
    setExpandedCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) {
        next.delete(catId);
      } else {
        next.add(catId);
      }
      return next;
    });
  };

  // Dynamic document title
  const pageTitle = useMemo(() => {
    const trimmedSearch = searchQuery.trim();
    if (trimmedSearch && activeDbCategory) {
      return `Tìm kiếm "${trimmedSearch}" trong ${activeDbCategory.category.name}`;
    }
    if (trimmedSearch) {
      return `Tìm kiếm "${trimmedSearch}"`;
    }
    if (activeDbCategory) {
      return activeDbCategory.category.name;
    }
    if (activeCategorySlugOrId && !metaLoaded) {
      return 'Danh mục sản phẩm';
    }
    return 'Tất cả sản phẩm';
  }, [searchQuery, activeDbCategory, activeCategorySlugOrId, metaLoaded]);

  useDocumentTitle(pageTitle);

  // Helper to update URL search params
  const updateParams = useCallback(
    (updates: Record<string, string | null>, resetPage = true) => {
      const next = new URLSearchParams(searchParams);
      // Clean alias params when updating search
      if ('search' in updates) {
        next.delete('keyword');
        next.delete('q');
      }
      if ('type' in updates) {
        next.delete('productType');
      }

      Object.entries(updates).forEach(([key, val]) => {
        if (val === null || val === '' || val === 'ALL') {
          next.delete(key);
        } else {
          next.set(key, val);
        }
      });

      if (resetPage) {
        next.delete('page');
      }

      setSearchParams(next, { replace: false });
    },
    [searchParams, setSearchParams]
  );

  // 2. Gọi API sản phẩm mỗi khi filter / danh mục / từ khóa / sắp xếp / trang thay đổi
  const needsClientSideFiltering =
    minPrice !== undefined ||
    maxPrice !== undefined ||
    selectedBrandIds.length > 1 ||
    onlyInStock;

  useEffect(() => {
    // Chờ metadata xong nếu URL có slug danh mục để resolve categoryId chính xác
    if (activeCategorySlugOrId && !metaLoaded) return;

    if (isUnknownCategorySlug) {
      setProducts([]);
      setTotalResults(0);
      setTotalPages(1);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const sortParam: string[] = (() => {
      switch (sortBy) {
        case 'price_asc':
          return ['price,asc'];
        case 'price_desc':
          return ['price,desc'];
        case 'name_asc':
          return ['name,asc'];
        case 'name_desc':
          return ['name,desc'];
        case 'newest':
        default:
          return ['id,desc'];
      }
    })();

    const baseParams = {
      status: 'ACTIVE',
      categoryId: activeDbCategory ? activeDbCategory.category.id : undefined,
      keyword: searchQuery.trim() || undefined,
      productType: selectedProductType !== 'ALL' ? selectedProductType : undefined,
      brandId: selectedBrandIds.length === 1 ? selectedBrandIds[0] : undefined,
      sort: sortParam,
    };

    const runFetch = async () => {
      if (!needsClientSideFiltering) {
        // Phân trang trực tiếp trên server: chỉ lấy đúng 16 sản phẩm của trang hiện tại
        const res = await getProducts({
          ...baseParams,
          page: Math.max(0, currentPage - 1),
          size: PAGE_SIZE,
        });
        if (cancelled) return;
        setProducts(res.content || []);
        setTotalResults(res.totalElements ?? (res.content?.length || 0));
        setTotalPages(Math.max(1, res.totalPages || 1));
      } else {
        // Khi có bộ lọc khoảng giá / nhiều hãng / chỉ còn hàng (BE chưa hỗ trợ trực tiếp),
        // vẫn gửi toàn bộ điều kiện server-side để thu hẹp tập dữ liệu rồi lọc phần còn lại
        const res = await getProducts({
          ...baseParams,
          page: 0,
          size: 500,
        });
        if (cancelled) return;
        let list = (res.content || []).filter((product) => {
          if (selectedBrandIds.length > 1) {
            if (!product.brandId || !selectedBrandIds.includes(product.brandId)) {
              return false;
            }
          }
          const priceNum = product.price != null ? Number(product.price) : 0;
          if (minPrice !== undefined && priceNum < minPrice) return false;
          if (maxPrice !== undefined && priceNum > maxPrice) return false;
          if (
            onlyInStock &&
            (String(product.status).toUpperCase() === 'OUT_OF_STOCK' ||
              (typeof product.availableStock === 'number' && product.availableStock <= 0))
          ) {
            return false;
          }
          return true;
        });

        const nextTotal = list.length;
        const nextTotalPages = Math.max(1, Math.ceil(nextTotal / PAGE_SIZE));
        const clampedPage = Math.min(currentPage, nextTotalPages);
        const start = (clampedPage - 1) * PAGE_SIZE;

        setProducts(list.slice(start, start + PAGE_SIZE));
        setTotalResults(nextTotal);
        setTotalPages(nextTotalPages);
      }
    };

    runFetch()
      .catch((err) => {
        if (cancelled) return;
        console.error('Lỗi tải danh sách sản phẩm:', err);
        setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi khi tải sản phẩm.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    metaLoaded,
    activeCategorySlugOrId,
    isUnknownCategorySlug,
    activeDbCategory,
    searchQuery,
    selectedProductType,
    selectedBrandIds,
    minPrice,
    maxPrice,
    onlyInStock,
    sortBy,
    currentPage,
    needsClientSideFiltering,
    reloadTick,
  ]);

  const safePage = Math.min(currentPage, totalPages);
  const paginatedProducts = products;

  // Gợi ý linh kiện & phụ kiện tương thích qua GET /api/recommendations/for-items
  const [recommendedForItems, setRecommendedForItems] = useState<ProductCardProps[]>([]);
  const recommendationSeedIdsKey = useMemo(() => {
    const ids = paginatedProducts
      .slice(0, 6)
      .map((p) => Number(p.id))
      .filter((n) => Number.isFinite(n) && n > 0);
    return ids.join(',');
  }, [paginatedProducts]);

  useEffect(() => {
    if (!recommendationSeedIdsKey) {
      setRecommendedForItems([]);
      return;
    }
    let cancelled = false;
    const seedIds = recommendationSeedIdsKey.split(',').map(Number);

    recommendationService
      .getItemsRecommendations(seedIds, 8)
      .then((list) => {
        if (!cancelled) {
          setRecommendedForItems(list.map(mapRecommendationToCardProps));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRecommendedForItems([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [recommendationSeedIdsKey]);

  const filteredBrandList = useMemo(() => {
    const q = normalizeText(brandSearch);
    return brands.filter((b) => !q || normalizeText(b.name).includes(q));
  }, [brands, brandSearch]);

  // Active filter count (for badge & clear button)
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (searchQuery.trim()) count++;
    if (activeDbCategory || isUnknownCategorySlug) count++;
    if (selectedBrandIds.length > 0) count += selectedBrandIds.length;
    if (selectedProductType !== 'ALL') count++;
    if (minPrice !== undefined || maxPrice !== undefined) count++;
    if (onlyInStock) count++;
    return count;
  }, [
    searchQuery,
    activeDbCategory,
    isUnknownCategorySlug,
    selectedBrandIds,
    selectedProductType,
    minPrice,
    maxPrice,
    onlyInStock,
  ]);

  // Handlers
  const handleSelectCategory = (cat?: CategoryResponse) => {
    const next = new URLSearchParams(searchParams);
    next.delete('categoryId');
    next.delete('page');
    const qs = next.toString();

    if (!cat) {
      navigate(`/products${qs ? `?${qs}` : ''}`);
    } else if (cat.slug) {
      navigate(`/category/${cat.slug}${qs ? `?${qs}` : ''}`);
    } else {
      next.set('categoryId', String(cat.id));
      navigate(`/products?${next.toString()}`);
    }
    setIsMobileFilterOpen(false);
  };

  const handleToggleBrand = (brandId: number) => {
    const exists = selectedBrandIds.includes(brandId);
    const nextIds = exists
      ? selectedBrandIds.filter((id) => id !== brandId)
      : [...selectedBrandIds, brandId];
    updateParams({ brandId: nextIds.length > 0 ? nextIds.join(',') : null });
  };

  const handleSelectPricePreset = (min?: number, max?: number) => {
    const isSame = minPrice === min && maxPrice === max;
    if (isSame) {
      updateParams({ minPrice: null, maxPrice: null });
    } else {
      updateParams({
        minPrice: min !== undefined ? String(min) : null,
        maxPrice: max !== undefined ? String(max) : null,
      });
    }
  };

  const handleApplyCustomPrice = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedMin = parsePositiveNumber(customMinInput);
    const parsedMax = parsePositiveNumber(customMaxInput);
    if (parsedMin !== undefined && parsedMax !== undefined && parsedMin > parsedMax) {
      updateParams({ minPrice: String(parsedMax), maxPrice: String(parsedMin) });
    } else {
      updateParams({
        minPrice: parsedMin !== undefined ? String(parsedMin) : null,
        maxPrice: parsedMax !== undefined ? String(parsedMax) : null,
      });
    }
    setIsMobileFilterOpen(false);
  };

  const handleClearAllFilters = () => {
    setCustomMinInput('');
    setCustomMaxInput('');
    navigate('/products');
    setIsMobileFilterOpen(false);
  };

  const handlePageChange = (page: number) => {
    if (page < 1 || page > totalPages || page === safePage) return;
    updateParams({ page: page === 1 ? null : String(page) }, false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Pagination numbers with ellipsis
  const pageNumbers = useMemo(() => {
    const pages: (number | 'ellipsis')[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (safePage > 3) pages.push('ellipsis');
      const start = Math.max(2, safePage - 1);
      const end = Math.min(totalPages - 1, safePage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (safePage < totalPages - 2) pages.push('ellipsis');
      pages.push(totalPages);
    }
    return pages;
  }, [totalPages, safePage]);

  // Sidebar filter content (reused for desktop & mobile drawer)
  const renderCategoryTreeNodes = (nodes: CategoryTreeResponse[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      const nodeId = Number(node.id);
      const hasChildren = Boolean(node.children && node.children.length > 0);
      const isSelected = Number(activeDbCategory?.category.id) === nodeId;
      const isAncestorOfSelected = Boolean(
        !isSelected &&
        activeDbCategory &&
        hasChildren &&
        collectDescendantCategoryIds(nodeId, categoryTree, categories).has(
          Number(activeDbCategory.category.id)
        )
      );
      const isExpanded = expandedCategoryIds.has(nodeId);
      const count = categoryCounts.get(nodeId);

      return (
        <li key={nodeId}>
          <div className="flex items-center gap-0.5">
            {hasChildren ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCategoryExpand(nodeId);
                }}
                aria-label={isExpanded ? `Thu gọn ${node.name}` : `Mở rộng ${node.name}`}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              depth === 0 && <span className="w-5 shrink-0" />
            )}
            <button
              type="button"
              onClick={() => {
                if (hasChildren && !isExpanded) {
                  setExpandedCategoryIds((prev) => new Set(prev).add(nodeId));
                }
                handleSelectCategory({
                  id: nodeId,
                  name: node.name,
                  slug: node.slug,
                  description: node.description,
                  status: node.status,
                  parentId: node.parentId ?? null,
                });
              }}
              className={`flex-1 min-w-0 flex items-center justify-between px-2 py-1.5 rounded-md transition-colors text-left cursor-pointer ${isSelected
                ? 'bg-blue-600 text-white font-semibold'
                : isAncestorOfSelected
                  ? 'bg-blue-50 text-blue-700 font-medium'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 font-normal'
                }`}
            >
              <span className="truncate pr-2">{node.name}</span>
              {count !== undefined && (
                <span
                  className={`text-[11px] shrink-0 tabular-nums ${isSelected
                    ? 'text-blue-100 font-medium'
                    : isAncestorOfSelected
                      ? 'text-blue-600 font-medium'
                      : 'text-slate-400'
                    }`}
                >
                  {count}
                </span>
              )}
            </button>
          </div>

          {hasChildren && isExpanded && (
            <ul className="mt-0.5 ml-3 pl-2 border-l border-slate-200 space-y-0.5">
              {renderCategoryTreeNodes(node.children!, depth + 1)}
            </ul>
          )}
        </li>
      );
    });
  };

  const renderFilterSidebarContent = () => {
    const visibleBrands = showAllBrands ? filteredBrandList : filteredBrandList.slice(0, 8);

    return (
      <div className="divide-y divide-slate-200">
        {/* 1. Danh mục sản phẩm */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-[13px] font-semibold text-slate-900">
              Danh mục
            </h3>
            {(activeDbCategory || isUnknownCategorySlug) && (
              <button
                type="button"
                onClick={() => handleSelectCategory(undefined)}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                Tất cả
              </button>
            )}
          </div>

          <ul className="space-y-0.5 text-xs max-h-[340px] overflow-y-auto pr-1">
            <li>
              <button
                type="button"
                onClick={() => handleSelectCategory(undefined)}
                className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md transition-colors cursor-pointer ${!activeDbCategory && !isUnknownCategorySlug
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
              >
                <span>Tất cả sản phẩm</span>
                <span className="text-[11px] text-slate-500 font-medium tabular-nums">
                  {allActiveCount}
                </span>
              </button>
            </li>

            {renderCategoryTreeNodes(categoryTree)}
          </ul>
        </div>

        {/* 2. Khoảng giá */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-[13px] font-semibold text-slate-900">
              Khoảng giá
            </h3>
            {(minPrice !== undefined || maxPrice !== undefined) && (
              <button
                type="button"
                onClick={() => updateParams({ minPrice: null, maxPrice: null })}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                Đặt lại
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 mb-3">
            {PRICE_RANGES.map((range) => {
              const isActive = minPrice === range.min && maxPrice === range.max;
              return (
                <button
                  key={range.id}
                  type="button"
                  onClick={() => handleSelectPricePreset(range.min, range.max)}
                  className={`px-2 py-1.5 rounded-md text-[11px] font-medium border transition-colors text-center tabular-nums cursor-pointer ${isActive
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:text-blue-600'
                    }`}
                >
                  {range.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleApplyCustomPrice} className="space-y-2 pt-2.5 border-t border-slate-100">
            <div className="text-[11px] text-slate-500">Hoặc nhập khoảng giá (VNĐ)</div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                step={500000}
                value={customMinInput}
                onChange={(e) => setCustomMinInput(e.target.value)}
                placeholder="Từ"
                className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md tabular-nums text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
              />
              <span className="text-slate-400 text-xs">-</span>
              <input
                type="number"
                min={0}
                step={500000}
                value={customMaxInput}
                onChange={(e) => setCustomMaxInput(e.target.value)}
                placeholder="Đến"
                className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md tabular-nums text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              className="w-full py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Áp dụng giá
            </button>
          </form>
        </div>

        {/* 3. Thương hiệu */}
        {brands.length > 0 && (
          <div className="p-4">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-[13px] font-semibold text-slate-900">
                Thương hiệu
              </h3>
              {selectedBrandIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateParams({ brandId: null })}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer tabular-nums"
                >
                  Bỏ chọn ({selectedBrandIds.length})
                </button>
              )}
            </div>

            {brands.length > 6 && (
              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={brandSearch}
                  onChange={(e) => setBrandSearch(e.target.value)}
                  placeholder="Tìm thương hiệu..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>
            )}

            <div className="space-y-1 max-h-52 overflow-y-auto pr-1">
              {visibleBrands.map((brand) => {
                const checked = selectedBrandIds.includes(brand.id);
                return (
                  <label
                    key={brand.id}
                    className={`flex items-center justify-between px-2 py-1.5 rounded-md text-xs cursor-pointer transition-colors ${checked ? 'bg-blue-50 text-blue-700 font-medium' : 'hover:bg-slate-50 text-slate-700'
                      }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${checked
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 bg-white'
                          }`}
                      >
                        {checked && <Check className="w-3 h-3 stroke-[2.75]" />}
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleBrand(brand.id)}
                        className="sr-only"
                      />
                      <span className="truncate">{brand.name}</span>
                    </div>
                  </label>
                );
              })}

              {filteredBrandList.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-2">
                  Không tìm thấy thương hiệu
                </p>
              )}
            </div>

            {filteredBrandList.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllBrands((prev) => !prev)}
                className="mt-2 w-full text-left text-xs font-medium text-blue-600 hover:text-blue-700 py-1 cursor-pointer tabular-nums"
              >
                {showAllBrands
                  ? 'Thu gọn'
                  : `Xem thêm ${filteredBrandList.length - 8} thương hiệu`}
              </button>
            )}
          </div>
        )}

        {/* 4. Loại sản phẩm */}
        <div className="p-4">
          <h3 className="text-[13px] font-semibold text-slate-900 mb-2.5">
            Loại sản phẩm
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {PRODUCT_TYPE_OPTIONS.map((opt) => {
              const active = selectedProductType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateParams({ type: opt.value === 'ALL' ? null : opt.value })}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${active
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:text-blue-600'
                    }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. Tình trạng kho */}
        <div className="p-4">
          <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
            <span className="text-xs font-medium text-slate-800">Chỉ hiện sản phẩm còn hàng</span>
            <button
              type="button"
              role="switch"
              aria-checked={onlyInStock}
              onClick={() => updateParams({ inStock: onlyInStock ? null : 'true' })}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${onlyInStock ? 'bg-blue-600' : 'bg-slate-300'
                }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${onlyInStock ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
              />
            </button>
          </label>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-slate-50 min-h-[calc(100vh-120px)] overflow-x-clip">
      <div className="max-w-[1280px] mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-6 space-y-4">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
          <Link to="/" className="hover:text-blue-600 transition-colors">
            Trang chủ
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <Link
            to="/products"
            className={`transition-colors ${!activeDbCategory && !isUnknownCategorySlug && !searchQuery
              ? 'text-slate-900 font-medium'
              : 'hover:text-blue-600'
              }`}
          >
            Sản phẩm
          </Link>
          {activeDbCategory && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-slate-900 font-medium">{activeDbCategory.category.name}</span>
            </>
          )}
          {isUnknownCategorySlug && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-slate-900 font-medium">Danh mục không tồn tại</span>
            </>
          )}
          {searchQuery && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-blue-600 font-medium">Tìm kiếm: "{searchQuery}"</span>
            </>
          )}
        </nav>

        {/* Clean Page Header */}
        <header className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {activeDbCategory
              ? activeDbCategory.category.name
              : isUnknownCategorySlug
                ? 'Danh mục không tồn tại'
                : searchQuery
                  ? `Kết quả tìm kiếm cho "${searchQuery}"`
                  : 'Tất cả sản phẩm'}
          </h1>
          {(activeDbCategory?.category.description || isUnknownCategorySlug || searchQuery) && (
            <p className="text-xs sm:text-sm text-slate-600 max-w-3xl">
              {activeDbCategory?.category.description ||
                (isUnknownCategorySlug
                  ? `Không tìm thấy danh mục "${activeCategorySlugOrId}" trong hệ thống.`
                  : `Hiển thị các sản phẩm khớp với từ khóa "${searchQuery}".`)}
            </p>
          )}
        </header>

        {/* Main 2-Column Layout: Sticky Fixed-Width Sidebar + Product Listing */}
        <div className="flex flex-col lg:flex-row gap-5 items-start">
          {/* Desktop Sidebar (~250px fixed width, sticky, divider-separated groups) */}
          <aside className="hidden lg:block w-[250px] shrink-0 sticky top-20 self-start bg-white rounded-lg border border-slate-200">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                <span>Bộ lọc</span>
              </div>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Xóa tất cả
                </button>
              )}
            </div>
            {renderFilterSidebarContent()}
          </aside>

          {/* Product List Column */}
          <div className="flex-1 min-w-0 w-full space-y-4">
            {/* Toolbar: Count, Sort Dropdown, View Switch + Active Filter Chips */}
            <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {/* Mobile Filter Drawer Trigger */}
                  <button
                    type="button"
                    onClick={() => setIsMobileFilterOpen(true)}
                    className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white text-slate-800 border border-slate-200 hover:border-blue-300 text-xs font-medium cursor-pointer shrink-0"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                    <span>Bộ lọc</span>
                    {activeFilterCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-semibold tabular-nums leading-none">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>

                  <span className="text-xs sm:text-[13px] text-slate-600 tabular-nums truncate">
                    {loading ? (
                      'Đang tải sản phẩm...'
                    ) : totalResults > 0 ? (
                      <>
                        Hiển thị{' '}
                        <span className="font-semibold text-slate-900">
                          {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, totalResults)}
                        </span>{' '}
                        trong <span className="font-semibold text-slate-900">{totalResults}</span> sản phẩm
                      </>
                    ) : (
                      <span className="font-medium text-slate-900">0 sản phẩm</span>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {/* Sort Dropdown (unified clean select on desktop & mobile) */}
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="product-sort-select"
                      className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-500"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" />
                      <span>Sắp xếp:</span>
                    </label>
                    <select
                      id="product-sort-select"
                      value={sortBy}
                      onChange={(e) =>
                        updateParams({
                          sort: e.target.value === 'newest' ? null : e.target.value,
                        })
                      }
                      aria-label="Sắp xếp sản phẩm"
                      className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 cursor-pointer"
                    >
                      {SORT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* View Mode Switch */}
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                    <button
                      type="button"
                      onClick={() => updateParams({ view: null }, false)}
                      title="Xem dạng lưới"
                      aria-label="Xem dạng lưới"
                      className={`p-1.5 rounded transition-colors cursor-pointer ${viewMode === 'grid'
                        ? 'bg-white text-blue-600 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                        }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateParams({ view: 'list' }, false)}
                      title="Xem dạng danh sách"
                      aria-label="Xem dạng danh sách"
                      className={`p-1.5 rounded transition-colors cursor-pointer ${viewMode === 'list'
                        ? 'bg-white text-blue-600 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                        }`}
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Active Filter Chips inside Toolbar */}
              {activeFilterCount > 0 && (
                <div className="pt-2.5 border-t border-slate-100 flex items-center flex-wrap gap-1.5">
                  <span className="text-xs text-slate-500 mr-0.5">Đang lọc:</span>

                  {searchQuery.trim() && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium">
                      <span>Từ khóa: "{searchQuery}"</span>
                      <button
                        type="button"
                        onClick={() => updateParams({ search: null })}
                        aria-label="Xóa từ khóa tìm kiếm"
                        className="text-slate-400 hover:text-slate-900 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  )}

                  {activeDbCategory && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-xs font-medium">
                      <span>Danh mục: {activeDbCategory.category.name}</span>
                      <button
                        type="button"
                        onClick={() => handleSelectCategory(undefined)}
                        aria-label="Xóa lọc danh mục"
                        className="text-blue-500 hover:text-blue-800 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  )}

                  {selectedBrandIds.map((bId) => (
                    <span
                      key={bId}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium"
                    >
                      <span>Hãng: {brandMap.get(bId) || `#${bId}`}</span>
                      <button
                        type="button"
                        onClick={() => handleToggleBrand(bId)}
                        aria-label={`Xóa hãng ${brandMap.get(bId) || bId}`}
                        className="text-slate-400 hover:text-slate-900 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}

                  {selectedProductType !== 'ALL' && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium">
                      <span>
                        Loại:{' '}
                        {PRODUCT_TYPE_OPTIONS.find((o) => o.value === selectedProductType)?.label ||
                          selectedProductType}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateParams({ type: null })}
                        aria-label="Xóa lọc loại sản phẩm"
                        className="text-slate-400 hover:text-slate-900 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  )}

                  {(minPrice !== undefined || maxPrice !== undefined) && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium tabular-nums">
                      <span>
                        Giá:{' '}
                        {minPrice !== undefined && maxPrice !== undefined
                          ? `${formatPriceShort(minPrice)} – ${formatPriceShort(maxPrice)}`
                          : minPrice !== undefined
                            ? `Từ ${formatPriceShort(minPrice)}`
                            : `Dưới ${formatPriceShort(maxPrice)}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateParams({ minPrice: null, maxPrice: null })}
                        aria-label="Xóa lọc khoảng giá"
                        className="text-slate-400 hover:text-slate-900 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  )}

                  {onlyInStock && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium">
                      <span>Còn hàng</span>
                      <button
                        type="button"
                        onClick={() => updateParams({ inStock: null })}
                        aria-label="Xóa lọc còn hàng"
                        className="text-slate-400 hover:text-slate-900 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={handleClearAllFilters}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Xóa tất cả</span>
                  </button>
                </div>
              )}
            </div>

            {/* Product Listing States */}
            {loading ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-white rounded-lg border border-slate-200 p-3 flex flex-col justify-between animate-pulse"
                  >
                    <div>
                      <div className="w-full aspect-[4/3] bg-slate-100 rounded-md mb-3" />
                      <div className="space-y-1.5 min-h-[2.5rem]">
                        <div className="h-3.5 bg-slate-200 rounded w-full" />
                        <div className="h-3.5 bg-slate-200 rounded w-3/4" />
                      </div>
                      <div className="mt-2 flex gap-1">
                        <div className="h-4 bg-slate-100 rounded-md w-14" />
                        <div className="h-4 bg-slate-100 rounded-md w-12" />
                      </div>
                      <div className="h-5 bg-slate-200 rounded w-1/2 mt-3" />
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                      <div className="h-3.5 bg-slate-100 rounded w-16" />
                      <div className="h-7 w-9 bg-slate-100 rounded-md" />
                    </div>
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="flex flex-col items-center justify-center py-14 px-6 bg-white rounded-lg border border-slate-200 text-center space-y-4">
                <AlertCircle className="w-10 h-10 text-slate-400" />
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Không thể tải danh sách sản phẩm</h3>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-md">{error}</p>
                </div>
                <button
                  type="button"
                  onClick={handleRetryFetch}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-md text-xs font-medium hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Thử lại</span>
                </button>
              </div>
            ) : paginatedProducts.length === 0 ? (
              <div className="bg-white rounded-lg border border-slate-200 py-14 px-6 text-center space-y-5">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-slate-100 text-slate-500">
                  <PackageSearch className="w-6 h-6" />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="text-base font-semibold text-slate-900">
                    Không tìm thấy sản phẩm phù hợp
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500">
                    Không có sản phẩm nào khớp với bộ lọc hiện tại. Thử điều chỉnh khoảng giá, đổi từ khóa hoặc xóa bớt tiêu chí lọc.
                  </p>
                </div>

                <div className="flex items-center justify-center gap-2.5 flex-wrap">
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllFilters}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Xem tất cả sản phẩm</span>
                    </button>
                  )}
                  <Link
                    to="/"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-200 hover:border-blue-300 hover:text-blue-600 text-slate-700 text-xs font-medium transition-colors"
                  >
                    Quay lại trang chủ
                  </Link>
                </div>

                {/* Suggested keywords */}
                <div className="pt-4 border-t border-slate-100 max-w-lg mx-auto">
                  <div className="text-xs text-slate-500 mb-2">
                    Gợi ý tìm kiếm nhanh
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {QUICK_SUGGESTIONS.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => {
                          addRecentSearch(term);
                          navigate(`/products?search=${encodeURIComponent(term)}`);
                        }}
                        className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {paginatedProducts.map((product) => (
                  <ProductCard key={product.id} {...formatProductToCardProps(product)} />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {paginatedProducts.map((product) => (
                  <ProductListItem
                    key={product.id}
                    product={product}
                    categoryName={
                      product.primaryCategoryId
                        ? categoryMap.get(product.primaryCategoryId)?.name
                        : undefined
                    }
                    brandName={product.brandId ? brandMap.get(product.brandId) : undefined}
                  />
                ))}
              </div>
            )}

            {/* Pagination */}
            {!loading && !error && totalPages > 1 && (
              <div className="pt-2 flex items-center justify-center gap-1.5 flex-wrap tabular-nums">
                <button
                  type="button"
                  onClick={() => handlePageChange(safePage - 1)}
                  disabled={safePage <= 1}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Trước</span>
                </button>

                {pageNumbers.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`e-${idx}`} className="px-2 text-slate-400 text-xs select-none">
                      ...
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => handlePageChange(item)}
                      className={`min-w-[34px] h-8 px-2.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${item === safePage
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:text-blue-600'
                        }`}
                    >
                      {item}
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => handlePageChange(safePage + 1)}
                  disabled={safePage >= totalPages}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <span className="hidden sm:inline">Sau</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Gợi ý sản phẩm tương thích (GET /api/recommendations/for-items) */}
            {recommendedForItems.length > 0 && (
              <section className="mt-8 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      Gợi ý linh kiện &amp; phụ kiện tương thích
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Đề xuất phối ghép dựa trên các sản phẩm bạn đang xem
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                  {recommendedForItems.slice(0, 8).map((card) => (
                    <ProductCard key={card.id} {...card} />
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Filter Slide-Over Drawer */}
      {isMobileFilterOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setIsMobileFilterOpen(false)}
          />
          <div className="relative z-10 w-[85vw] max-w-[320px] bg-white h-full overflow-y-auto border-r border-slate-200 flex flex-col">
            <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
                <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                <span>Bộ lọc sản phẩm</span>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(false)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Đóng bộ lọc"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1">{renderFilterSidebarContent()}</div>
            <div className="sticky bottom-0 bg-white border-t border-slate-200 p-3 flex items-center gap-2">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="flex-1 py-2 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Đặt lại
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(false)}
                className="flex-1 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium tabular-nums cursor-pointer"
              >
                Xem {totalResults} sản phẩm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StoreProductList;
