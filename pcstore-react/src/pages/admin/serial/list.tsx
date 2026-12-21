import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { escapeHtml } from '../../../utils/sanitize';
import {
    Barcode,
    RefreshCw,
    Package,
    Ticket,
    CheckCircle2,
    AlertTriangle,
    Warehouse,
    RotateCcw,
    Send,
    CheckSquare,
    Sparkles,
    Eye,
    Printer,
    Copy,
    Check,
    Clock,
    ShieldAlert,
    Zap,
    X,
} from 'lucide-react';
import { AdminFilter, type FilterField } from '../../../components/admin/common/filter';
import {
    AdminTable,
    AdminActionDropdown,
    type Column,
} from '../../../components/admin/common/table';
import {
    AdminModal,
    AdminInput,
    AdminButton,
    AdminLabel,
    AdminModalFooter,
    type ModalTab,
} from '../../../components/admin/common/modal';
import { useToast } from '../../../components/admin/common/toast';
import { adminGoodsReceiptService } from '../../../services/adminGoodsReceiptService';
import { adminProductService } from '../../../services/adminProductService';
import { productService } from '../../../services/productService';
import type {
    ProductSerialResponse,
    ProductSerialStatus,
    GoodsReceiptResponse,
} from '../../../types/adminGoodsReceipt';
import type { ProductResponse } from '../../../types/adminProduct';
import { formatDateTime } from '../../../utils/date';
import { getValidFirstImageUrl } from '../../../utils/image';

// Flattened UI Model for Serials Table
export interface ProductSerialUI {
    id: string; // for table rowKey
    numericId: number;
    serialNumber: string;
    productId: number;
    productName: string;
    productCode: string;
    productImage?: string | null;
    goodsReceiptId?: number | null;
    goodsReceiptCode?: string | null;
    receiptDate?: string | null;
    status: ProductSerialStatus;
    isTerminated: boolean;
    createdDate?: string | null;
    createdBy?: number | null;
    lastModifiedDate?: string | null;
    lastModifiedBy?: number | null;
    rawSerial: ProductSerialResponse;
}

// Helpers
// Status definitions and styling
export const SERIAL_STATUS_MAP: Record<
    ProductSerialStatus,
    {
        label: string;
        color: string;
        bgColor: string;
        borderColor: string;
        dotColor: string;
        badgeClass: string;
        icon: React.ElementType;
        description: string;
    }
> = {
    GOOD_CONDITION: {
        label: 'Đạt chuẩn (Tốt)',
        color: 'text-emerald-700',
        bgColor: 'bg-emerald-50',
        borderColor: 'border-emerald-200',
        dotColor: 'bg-emerald-500',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        icon: CheckCircle2,
        description: 'Sản phẩm đạt chuẩn kỹ thuật khi nhận hàng, sẵn sàng nhập kho',
    },
    DEFECTIVE: {
        label: 'Lỗi / Hư hỏng',
        color: 'text-rose-700',
        bgColor: 'bg-rose-50',
        borderColor: 'border-rose-200',
        dotColor: 'bg-rose-500',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        icon: AlertTriangle,
        description: 'Sản phẩm lỗi ngoại quan hoặc không hoạt động, cần lập biên bản hoàn trả NCC',
    },
    IN_STOCK: {
        label: 'Trong kho',
        color: 'text-blue-700',
        bgColor: 'bg-blue-50',
        borderColor: 'border-blue-200',
        dotColor: 'bg-emerald-500',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
        icon: Warehouse,
        description: 'Đang lưu trữ trong kho và sẵn sàng xuất bán cho khách hàng',
    },
    PENDING_RETURN: {
        label: 'Chờ hoàn trả NCC',
        color: 'text-amber-700',
        bgColor: 'bg-amber-50',
        borderColor: 'border-amber-200',
        dotColor: 'bg-amber-500',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
        icon: RotateCcw,
        description: 'Hàng lỗi đã được ghi nhận, đang chờ phía nhà cung cấp tiếp nhận đổi trả',
    },
    RETURNING: {
        label: 'Đang gửi trả NCC',
        color: 'text-orange-700',
        bgColor: 'bg-orange-50',
        borderColor: 'border-orange-200',
        dotColor: 'bg-amber-500',
        badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
        icon: RotateCcw,
        description: 'Hàng hóa đang trên đường vận chuyển hoàn trả cho nhà cung cấp',
    },
    RETURNED: {
        label: 'Đã hoàn trả NCC',
        color: 'text-slate-700',
        bgColor: 'bg-slate-100',
        borderColor: 'border-slate-200',
        dotColor: 'bg-slate-400',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
        icon: Check,
        description: 'Đã hoàn tất đổi trả và bồi hoàn với nhà cung cấp',
    },
    PACKING: {
        label: 'Đang đóng gói',
        color: 'text-blue-700',
        bgColor: 'bg-blue-50',
        borderColor: 'border-blue-200',
        dotColor: 'bg-blue-500',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
        icon: Package,
        description: 'Sản phẩm đã được chọn cho đơn hàng và đang đóng gói',
    },
    DELIVERING: {
        label: 'Đang giao hàng',
        color: 'text-sky-700',
        bgColor: 'bg-sky-50',
        borderColor: 'border-sky-200',
        dotColor: 'bg-sky-500',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
        icon: Send,
        description: 'Đang trên đường giao đến tay khách hàng',
    },
    SOLD: {
        label: 'Đã xuất bán',
        color: 'text-slate-700',
        bgColor: 'bg-slate-100',
        borderColor: 'border-slate-200',
        dotColor: 'bg-slate-600',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
        icon: CheckSquare,
        description: 'Đã giao dịch thành công cho khách hàng, kích hoạt bảo hành',
    },
    USING_BY_TECHNICAL: {
        label: 'Kỹ thuật đang mượn',
        color: 'text-teal-700',
        bgColor: 'bg-teal-50',
        borderColor: 'border-teal-200',
        dotColor: 'bg-teal-500',
        badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
        icon: Sparkles,
        description: 'Đang được bộ phận kỹ thuật mượn để thử nghiệm hoặc bảo hành máy',
    },
};

function ProductThumbnail({ src, alt }: { src?: string | null; alt: string }) {
    const [hasError, setHasError] = useState(false);

    useEffect(() => {
        setHasError(false);
    }, [src]);

    if (!src || hasError) {
        return (
            <div className="w-9 h-9 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                <Package className="w-4 h-4" />
            </div>
        );
    }

    return (
        <img
            src={src}
            alt={alt}
            className="w-9 h-9 rounded-md object-cover border border-slate-200 shrink-0 bg-slate-50"
            onError={() => setHasError(true)}
        />
    );
}

export default function ProductSerialList() {
    const { toast } = useToast();
    const location = useLocation();
    const navigate = useNavigate();

    // Data states
    const [rawSerials, setRawSerials] = useState<ProductSerialResponse[]>([]);
    const [totalElements, setTotalElements] = useState<number>(0);
    const [totalPages, setTotalPages] = useState<number>(1);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    // Metadata dictionaries
    const [products, setProducts] = useState<ProductResponse[]>([]);
    const [extraProducts, setExtraProducts] = useState<Record<number, ProductResponse>>({});
    const [isProductsLoaded, setIsProductsLoaded] = useState<boolean>(false);
    const [receipts, setReceipts] = useState<GoodsReceiptResponse[]>([]);
    const fetchedProductIdsRef = useRef<Set<number>>(new Set());
    const loadRequestIdRef = useRef<number>(0);

    // Filters & Pagination
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>('ALL');
    const [productFilter, setProductFilter] = useState<string>('ALL');
    const [receiptFilter, setReceiptFilter] = useState<string>('ALL');
    const [terminatedFilter, setTerminatedFilter] = useState<string>('ALL');
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [pageSize, setPageSize] = useState<number>(15);

    // Detail Modal State
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
    const [selectedSerial, setSelectedSerial] = useState<ProductSerialUI | null>(null);
    const [activeDetailTab, setActiveDetailTab] = useState<'info' | 'lifecycle' | 'barcode'>('info');

    // Quick Scanner Modal State
    const [isScannerModalOpen, setIsScannerModalOpen] = useState(false);
    const [quickScanInput, setQuickScanInput] = useState('');
    const [scannedResult, setScannedResult] = useState<ProductSerialUI | null>(null);
    const [isScanningLookup, setIsScanningLookup] = useState(false);
    const scanInputRef = useRef<HTMLInputElement | null>(null);

    // Copy indicator state
    const [copiedSerial, setCopiedSerial] = useState<string | null>(null);

    // Maps for fast lookups
    const productMap = useMemo(() => {
        const map = new Map<number, ProductResponse>();
        products.forEach((p) => map.set(Number(p.id), p));
        Object.values(extraProducts).forEach((p) => map.set(Number(p.id), p));
        return map;
    }, [products, extraProducts]);

    const receiptByItemId = useMemo(() => {
        const map = new Map<number, GoodsReceiptResponse>();
        receipts.forEach((gr) => {
            (gr.items || []).forEach((item) => {
                map.set(Number(item.id), gr);
            });
        });
        return map;
    }, [receipts]);

    // Load lookup metadata once (products & goods receipts for display/filter dropdowns)
    useEffect(() => {
        let cancelled = false;
        const loadProducts = async (): Promise<ProductResponse[]> => {
            try {
                const res = await adminProductService.getAllProducts({ page: 0, size: 100 });
                return res.content || [];
            } catch {
                try {
                    const fallbackRes = await productService.getProducts({ page: 0, size: 100 });
                    return (fallbackRes.content || []) as unknown as ProductResponse[];
                } catch {
                    return [];
                }
            }
        };

        Promise.all([
            loadProducts(),
            adminGoodsReceiptService.getAllReceipts({ page: 0, size: 100 }).catch(() => ({ content: [] as GoodsReceiptResponse[] })),
        ]).then(([prodList, grRes]) => {
            if (cancelled) return;
            setProducts(prodList);
            setIsProductsLoaded(true);
            setReceipts(grRes.content || []);
        });
        return () => {
            cancelled = true;
        };
    }, []);

    // Fetch any missing products referenced by current page serials (e.g. beyond first 100 products)
    useEffect(() => {
        if (!isProductsLoaded || rawSerials.length === 0) return;

        const missingIds = Array.from(
            new Set(
                rawSerials
                    .map((s) => Number(s.productId))
                    .filter((id) => Number.isFinite(id) && id > 0 && !productMap.has(id) && !fetchedProductIdsRef.current.has(id))
            )
        );

        if (missingIds.length === 0) return;

        missingIds.forEach((id) => fetchedProductIdsRef.current.add(id));

        let cancelled = false;
        Promise.all(
            missingIds.map((id) =>
                adminProductService
                    .getProductById(id)
                    .catch(() => productService.getProductById(id))
                    .catch(() => null)
            )
        ).then((results) => {
            if (cancelled) return;
            const found = results.filter((p): p is ProductResponse => Boolean(p && p.id != null));
            if (found.length > 0) {
                setExtraProducts((prev) => {
                    const next = { ...prev };
                    found.forEach((p) => {
                        next[Number(p.id)] = p;
                    });
                    return next;
                });
            }
        });

        return () => {
            cancelled = true;
        };
    }, [isProductsLoaded, rawSerials, productMap]);

    /**
     * Load paginated Serials from Backend (GET /api/product-serials)
     * Supports searching by both Serial Number and Product Name / SKU
     */
    const loadAllSerials = useCallback(
        async (isRefresh = false) => {
            const reqId = ++loadRequestIdRef.current;
            if (isRefresh) {
                setIsRefreshing(true);
            } else {
                setIsLoading(true);
            }
            setError(null);

            const trimmedQuery = searchQuery.trim();
            const normalizedStatus = (statusFilter && statusFilter !== 'ALL' ? statusFilter : undefined) as any;
            const selectedProductId = productFilter && productFilter !== 'ALL' ? Number(productFilter) : undefined;

            try {
                // Case 1: No search query OR a specific product is already selected -> standard server-side pagination
                if (!trimmedQuery || selectedProductId !== undefined) {
                    const serialRes = await adminGoodsReceiptService.getAllSerials({
                        keyword: trimmedQuery || undefined,
                        status: normalizedStatus,
                        productId: selectedProductId,
                        page: currentPage - 1,
                        size: pageSize,
                    });

                    if (reqId !== loadRequestIdRef.current) return;

                    const serialItems = serialRes.content || [];
                    const total = serialRes.totalElements ?? serialItems.length;
                    setTotalElements(total);
                    setTotalPages(Math.max(1, serialRes.totalPages || Math.ceil(total / pageSize)));
                    setRawSerials(serialItems);
                    return;
                }

                // Case 2: Search query without productFilter -> search both by serial keyword AND by product name/SKU
                const searchMatchingProducts = async (): Promise<ProductResponse[]> => {
                    try {
                        const res = await adminProductService.getAllProducts({
                            keyword: trimmedQuery,
                            page: 0,
                            size: 15,
                        });
                        return res.content || [];
                    } catch {
                        try {
                            const fallback = await productService.getProducts({
                                keyword: trimmedQuery,
                                page: 0,
                                size: 15,
                            });
                            return (fallback.content || []) as unknown as ProductResponse[];
                        } catch {
                            return [];
                        }
                    }
                };

                const [serialByKeywordRes, matchingProducts] = await Promise.all([
                    adminGoodsReceiptService
                        .getAllSerials({
                            keyword: trimmedQuery,
                            status: normalizedStatus,
                            page: currentPage - 1,
                            size: pageSize,
                        })
                        .catch(() => ({
                            content: [] as ProductSerialResponse[],
                            totalElements: 0,
                            totalPages: 1,
                        })),
                    searchMatchingProducts(),
                ]);

                if (reqId !== loadRequestIdRef.current) return;

                // Cache matched products immediately so names & images render without extra lookups
                if (matchingProducts.length > 0) {
                    setExtraProducts((prev) => {
                        const next = { ...prev };
                        matchingProducts.forEach((p) => {
                            next[Number(p.id)] = p;
                        });
                        return next;
                    });
                }

                const keywordSerials = serialByKeywordRes.content || [];

                // Subcase 2a: No product matched -> pure serial search result
                if (matchingProducts.length === 0) {
                    const total = serialByKeywordRes.totalElements ?? keywordSerials.length;
                    setTotalElements(total);
                    setTotalPages(Math.max(1, serialByKeywordRes.totalPages || Math.ceil(total / pageSize)));
                    setRawSerials(keywordSerials);
                    return;
                }

                // Subcase 2b: Exactly 1 product matched and no direct serial keyword match -> clean server-side pagination by productId
                if (matchingProducts.length === 1 && keywordSerials.length === 0) {
                    const prodSerialRes = await adminGoodsReceiptService.getAllSerials({
                        productId: matchingProducts[0].id,
                        status: normalizedStatus,
                        page: currentPage - 1,
                        size: pageSize,
                    });

                    if (reqId !== loadRequestIdRef.current) return;

                    const items = prodSerialRes.content || [];
                    const total = prodSerialRes.totalElements ?? items.length;
                    setTotalElements(total);
                    setTotalPages(Math.max(1, prodSerialRes.totalPages || Math.ceil(total / pageSize)));
                    setRawSerials(items);
                    return;
                }

                // Subcase 2c: Multiple products matched (or both serial & product matches) -> merge, deduplicate & paginate
                const productSerialResponses = await Promise.all(
                    matchingProducts.map((p) =>
                        adminGoodsReceiptService
                            .getAllSerials({
                                productId: p.id,
                                status: normalizedStatus,
                                page: 0,
                                size: 100,
                            })
                            .catch(() => ({ content: [] as ProductSerialResponse[] }))
                    )
                );

                if (reqId !== loadRequestIdRef.current) return;

                const mergedMap = new Map<string, ProductSerialResponse>();
                keywordSerials.forEach((s) => mergedMap.set(String(s.id || s.serialNumber), s));
                productSerialResponses.forEach((res) => {
                    (res.content || []).forEach((s) => mergedMap.set(String(s.id || s.serialNumber), s));
                });

                const mergedList = Array.from(mergedMap.values()).sort((a, b) => {
                    const timeA = a.createdDate ? new Date(a.createdDate).getTime() : 0;
                    const timeB = b.createdDate ? new Date(b.createdDate).getTime() : 0;
                    if (timeB !== timeA) return timeB - timeA;
                    return (b.id || 0) - (a.id || 0);
                });

                const total = mergedList.length;
                const startIdx = (currentPage - 1) * pageSize;
                const pageSlice = mergedList.slice(startIdx, startIdx + pageSize);

                setTotalElements(total);
                setTotalPages(Math.max(1, Math.ceil(total / pageSize)));
                setRawSerials(pageSlice);
            } catch (err: any) {
                if (reqId !== loadRequestIdRef.current) return;
                const msg = err?.message || 'Không thể tải danh sách Serial từ hệ thống.';
                setError(msg);
                toast.error(msg);
            } finally {
                if (reqId === loadRequestIdRef.current) {
                    setIsLoading(false);
                    setIsRefreshing(false);
                }
            }
        },
        [toast, searchQuery, statusFilter, productFilter, currentPage, pageSize]
    );

    const serials: ProductSerialUI[] = useMemo(() => {
        return rawSerials.map((ser) => {
            const prod = productMap.get(Number(ser.productId));
            const gr = ser.receiptItemId ? receiptByItemId.get(Number(ser.receiptItemId)) : undefined;
            return {
                id: String(ser.id || ser.serialNumber),
                numericId: ser.id,
                serialNumber: ser.serialNumber,
                productId: ser.productId,
                productName: prod?.name || `Sản phẩm #${ser.productId}`,
                productCode: prod?.code || `SP-${ser.productId}`,
                productImage: getValidFirstImageUrl(prod?.imageUrl) || null,
                goodsReceiptId: gr?.id,
                goodsReceiptCode: gr?.code,
                receiptDate: gr?.receivedAt ? formatDateTime(gr.receivedAt) : undefined,
                status: ser.status,
                isTerminated: Boolean(ser.isTerminated || ser.terminated),
                createdDate: formatDateTime(ser.createdDate),
                createdBy: ser.createdBy,
                lastModifiedDate: formatDateTime(ser.lastModifiedDate),
                lastModifiedBy: ser.lastModifiedBy,
                rawSerial: ser,
            };
        });
    }, [rawSerials, productMap, receiptByItemId]);

    useEffect(() => {
        loadAllSerials();
    }, [loadAllSerials]);

    // Handle URL search param (e.g. ?serial=DEMO-SN-00019 or ?productId=10005)
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const qSerial = params.get('serial') || params.get('serialNumber');
        const qProd = params.get('productId');
        const qReceipt = params.get('receiptId') || params.get('goodsReceiptId');
        const qStatus = params.get('status');
        const qTerminated = params.get('terminated');

        if (qSerial) setSearchQuery(qSerial);
        if (qProd) setProductFilter(qProd);
        if (qReceipt) setReceiptFilter(qReceipt);
        if (qStatus) setStatusFilter(qStatus);
        if (qTerminated) setTerminatedFilter(qTerminated);
    }, [location.search]);

    /**
     * Filtered serials computation (applies client-only filters not sent to backend)
     */
    const filteredSerials = useMemo(() => {
        return serials.filter((s) => {
            // Status filter
            const matchStatus = statusFilter === 'ALL' || s.status === statusFilter;

            // Product filter
            const matchProduct =
                productFilter === 'ALL' ||
                String(s.productId) === String(productFilter) ||
                s.productCode.toLowerCase() === productFilter.toLowerCase();

            // Receipt filter
            const matchReceipt =
                receiptFilter === 'ALL' ||
                String(s.goodsReceiptId) === String(receiptFilter) ||
                (s.goodsReceiptCode && s.goodsReceiptCode.toLowerCase() === receiptFilter.toLowerCase());

            // Terminated filter
            const matchTerminated =
                terminatedFilter === 'ALL' ||
                (terminatedFilter === 'ACTIVE' && !s.isTerminated) ||
                (terminatedFilter === 'TERMINATED' && s.isTerminated);

            return matchStatus && matchProduct && matchReceipt && matchTerminated;
        });
    }, [serials, statusFilter, productFilter, receiptFilter, terminatedFilter]);

    // Paginated serials (already paginated server-side)
    const paginatedSerials = filteredSerials;

    /**
     * KPI Stats
     */
    const kpiStats = useMemo(() => {
        const total = totalElements || serials.length;
        let inStock = 0;
        let sold = 0;
        let defective = 0;
        let technical = 0;

        serials.forEach((s) => {
            if (s.status === 'IN_STOCK' || s.status === 'GOOD_CONDITION') inStock++;
            if (s.status === 'SOLD' || s.status === 'DELIVERING' || s.status === 'PACKING') sold++;
            if (
                s.status === 'DEFECTIVE' ||
                s.status === 'PENDING_RETURN' ||
                s.status === 'RETURNING' ||
                s.status === 'RETURNED'
            )
                defective++;
            if (s.status === 'USING_BY_TECHNICAL' || s.isTerminated) technical++;
        });

        return {
            total,
            inStock,
            sold,
            defective,
            technical,
        };
    }, [serials, totalElements]);

    /**
     * Copy Serial to clipboard
     */
    const handleCopy = (text: string) => {
        navigator.clipboard.writeText(text);
        setCopiedSerial(text);
        toast.success(`Đã sao chép mã Serial: ${text}`);
        setTimeout(() => setCopiedSerial(null), 2000);
    };

    /**
     * Open Quick Scanner Modal
     */
    const handleOpenScanner = () => {
        setQuickScanInput('');
        setScannedResult(null);
        setIsScannerModalOpen(true);
        setTimeout(() => {
            scanInputRef.current?.focus();
        }, 150);
    };

    /**
     * Execute Quick Barcode Lookup
     */
    const handleQuickScanLookup = async (inputVal?: string) => {
        const query = (inputVal !== undefined ? inputVal : quickScanInput).trim();
        if (!query) return;

        setIsScanningLookup(true);
        try {
            // First check locally
            const localFound = serials.find(
                (s) => s.serialNumber.toLowerCase() === query.toLowerCase()
            );
            if (localFound) {
                setScannedResult(localFound);
                toast.success(`Đã tìm thấy Serial: ${localFound.serialNumber}`);
                return;
            }

            // Fallback: Query backend API /api/product-serials/by-serial/{serialNumber}
            const apiFound = await adminGoodsReceiptService.getSerialByNumber(query);
            let prod = productMap.get(Number(apiFound.productId));
            if (!prod && apiFound.productId) {
                const fetched = await adminProductService
                    .getProductById(apiFound.productId)
                    .catch(() => productService.getProductById(apiFound.productId))
                    .catch(() => null);
                if (fetched) {
                    prod = fetched;
                    setExtraProducts((prev) => ({ ...prev, [Number(fetched.id)]: fetched }));
                }
            }
            const gr = apiFound.receiptItemId ? receiptByItemId.get(Number(apiFound.receiptItemId)) : undefined;

            const resultUI: ProductSerialUI = {
                id: String(apiFound.id || apiFound.serialNumber),
                numericId: apiFound.id,
                serialNumber: apiFound.serialNumber,
                productId: apiFound.productId,
                productName: prod?.name || `Sản phẩm #${apiFound.productId}`,
                productCode: prod?.code || `SP-${apiFound.productId}`,
                productImage: getValidFirstImageUrl(prod?.imageUrl) || null,
                goodsReceiptId: gr?.id,
                goodsReceiptCode: gr?.code,
                receiptDate: gr?.receivedAt ? formatDateTime(gr.receivedAt) : undefined,
                status: apiFound.status,
                isTerminated: Boolean(apiFound.isTerminated || apiFound.terminated),
                createdDate: formatDateTime(apiFound.createdDate),
                createdBy: apiFound.createdBy,
                lastModifiedDate: formatDateTime(apiFound.lastModifiedDate),
                lastModifiedBy: apiFound.lastModifiedBy,
                rawSerial: apiFound,
            };

            setScannedResult(resultUI);
            toast.success(`Đã tra cứu thành công từ hệ thống: ${resultUI.serialNumber}`);
        } catch (err: any) {
            toast.error(`Không tìm thấy mã Serial "${query}" trong hệ thống!`);
            setScannedResult(null);
        } finally {
            setIsScanningLookup(false);
        }
    };

    /**
     * View Details Modal
     */
    const handleViewDetail = async (item: ProductSerialUI) => {
        setSelectedSerial(item);
        setActiveDetailTab('info');
        setIsDetailModalOpen(true);

        if (item.numericId) {
            try {
                const fresh = await adminGoodsReceiptService.getSerialById(item.numericId);
                setSelectedSerial((prev) =>
                    prev && prev.numericId === fresh.id
                        ? {
                              ...prev,
                              status: fresh.status,
                              isTerminated: Boolean(fresh.isTerminated || fresh.terminated),
                              lastModifiedDate: formatDateTime(fresh.lastModifiedDate),
                              lastModifiedBy: fresh.lastModifiedBy,
                              rawSerial: fresh,
                          }
                        : prev
                );
            } catch {
                // Keep optimistic row data if detail fetch fails
            }
        }
    };

    /**
     * Print Barcode Label
     */
    const handlePrintBarcode = (item: ProductSerialUI) => {
        const printWindow = window.open('', '_blank');
        if (!printWindow) return;
        printWindow.opener = null;

        printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>In tem Serial - ${escapeHtml(item.serialNumber)}</title>
                <style>
                    body {
                        margin: 0;
                        padding: 16px;
                        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                        display: flex;
                        justify-content: center;
                        align-items: center;
                    }
                    .label-box {
                        width: 320px;
                        border: 2px dashed #000;
                        padding: 14px;
                        border-radius: 8px;
                        text-align: center;
                        background: #fff;
                    }
                    .store-name {
                        font-size: 11px;
                        font-weight: bold;
                        text-transform: uppercase;
                        letter-spacing: 1px;
                        color: #555;
                        margin-bottom: 4px;
                    }
                    .product-name {
                        font-size: 13px;
                        font-weight: bold;
                        line-height: 1.3;
                        margin-bottom: 4px;
                    }
                    .product-code {
                        font-size: 11px;
                        color: #666;
                        margin-bottom: 10px;
                    }
                    .barcode-lines {
                        font-family: monospace;
                        font-size: 28px;
                        letter-spacing: 4px;
                        font-weight: bold;
                        background: repeating-linear-gradient(
                            to right,
                            #000 0,
                            #000 2px,
                            transparent 2px,
                            transparent 4px,
                            #000 4px,
                            #000 7px,
                            transparent 7px,
                            transparent 10px
                        );
                        height: 50px;
                        margin: 8px 0;
                    }
                    .serial-text {
                        font-family: monospace;
                        font-size: 14px;
                        font-weight: bold;
                        letter-spacing: 2px;
                    }
                    .status-tag {
                        display: inline-block;
                        margin-top: 8px;
                        padding: 2px 8px;
                        font-size: 10px;
                        font-weight: bold;
                        border: 1px solid #333;
                        border-radius: 4px;
                    }
                </style>
            </head>
            <body>
                <div class="label-box">
                    <div class="store-name">PCStore Vietnam - Warranty Seal</div>
                    <div class="product-name">${escapeHtml(item.productName)}</div>
                    <div class="product-code">Mã SP: ${escapeHtml(item.productCode)}</div>
                    <div class="barcode-lines"></div>
                    <div class="serial-text">${escapeHtml(item.serialNumber)}</div>
                    <div class="status-tag">TÌNH TRẠNG: ${escapeHtml(item.status)}</div>
                </div>
            </body>
            </html>
        `);
        printWindow.document.close();
        printWindow.focus();
        setTimeout(() => {
            printWindow.print();
        }, 300);
    };

    // Filter fields configuration for AdminFilter
    const filterFields: FilterField[] = useMemo(
        () => [
            {
                id: 'status',
                name: 'status',
                label: 'Trạng thái vòng đời',
                type: 'select',
                placeholder: 'Tất cả trạng thái',
                icon: Clock,
                options: [
                    { label: 'Trong kho khả dụng', value: 'IN_STOCK' },
                    { label: 'Đạt chuẩn', value: 'GOOD_CONDITION' },
                    { label: 'Lỗi hỏng', value: 'DEFECTIVE' },
                    { label: 'Chờ hoàn trả NCC', value: 'PENDING_RETURN' },
                    { label: 'Đang gửi trả NCC', value: 'RETURNING' },
                    { label: 'Đã hoàn trả NCC', value: 'RETURNED' },
                    { label: 'Đang đóng gói', value: 'PACKING' },
                    { label: 'Đang giao hàng', value: 'DELIVERING' },
                    { label: 'Đã xuất bán', value: 'SOLD' },
                    { label: 'Kỹ thuật mượn', value: 'USING_BY_TECHNICAL' },
                ],
            },
            {
                id: 'productId',
                name: 'productId',
                label: 'Sản phẩm',
                type: 'select',
                placeholder: 'Tất cả sản phẩm',
                icon: Package,
                options: Array.from(productMap.values()).map((p) => ({
                    label: `${p.code} - ${p.name}`,
                    value: String(p.id),
                })),
            },
            {
                id: 'receiptId',
                name: 'receiptId',
                label: 'Phiếu nhập kho nguồn',
                type: 'select',
                placeholder: 'Tất cả phiếu nhập',
                icon: Ticket,
                options: receipts.map((r) => ({
                    label: `${r.code} (${r.status})`,
                    value: String(r.id),
                })),
            },
            {
                id: 'terminated',
                name: 'terminated',
                label: 'Tình trạng hiệu lực',
                type: 'select',
                placeholder: 'Tất cả hiệu lực',
                icon: ShieldAlert,
                options: [
                    { label: 'Đang hoạt động (Active)', value: 'ACTIVE' },
                    { label: 'Đã hủy / Kết thúc (Terminated)', value: 'TERMINATED' },
                ],
            },
        ],
        [productMap, receipts]
    );

    // Active filter values passed to AdminFilter (only truly active filters)
    const filterValues = useMemo(() => {
        const vals: Record<string, any> = {};
        if (statusFilter && statusFilter !== 'ALL') {
            vals.status = statusFilter;
        }
        if (productFilter && productFilter !== 'ALL') {
            vals.productId = productFilter;
        }
        if (receiptFilter && receiptFilter !== 'ALL') {
            vals.receiptId = receiptFilter;
        }
        if (terminatedFilter && terminatedFilter !== 'ALL') {
            vals.terminated = terminatedFilter;
        }
        return vals;
    }, [statusFilter, productFilter, receiptFilter, terminatedFilter]);

    // Handle filter changes from AdminFilter (dropdowns, chips, clear button)
    const handleFilterChange = (newValues: Record<string, any>) => {
        setStatusFilter(newValues.status || 'ALL');
        setProductFilter(newValues.productId || 'ALL');
        setReceiptFilter(newValues.receiptId || 'ALL');
        setTerminatedFilter(newValues.terminated || 'ALL');
        setCurrentPage(1);
    };

    // Handle complete filter reset
    const handleResetFilters = () => {
        setSearchQuery('');
        setStatusFilter('ALL');
        setProductFilter('ALL');
        setReceiptFilter('ALL');
        setTerminatedFilter('ALL');
        setCurrentPage(1);
    };

    const renderSerialStatusIndicator = (status: ProductSerialStatus, isTerminated = false) => {
        const conf = SERIAL_STATUS_MAP[status] || {
            label: status,
            dotColor: 'bg-slate-400',
            description: '',
        };
        return (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap" title={conf.description}>
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isTerminated ? 'bg-rose-500' : conf.dotColor}`} />
                <span className={isTerminated ? 'text-slate-500 line-through' : 'text-slate-700'}>
                    {conf.label}
                </span>
                {isTerminated && (
                    <span className="text-[11px] text-rose-600 font-medium">(Đã hủy)</span>
                )}
            </div>
        );
    };

    // Columns definition
    const columns: Column<ProductSerialUI>[] = [
        {
            key: 'serialNumber',
            header: 'Mã Serial',
            render: (item) => (
                <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <button
                            type="button"
                            className="font-mono text-xs font-semibold tabular-nums text-slate-900 hover:text-blue-600 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-sm whitespace-nowrap"
                            onClick={(e) => {
                                e.stopPropagation();
                                handleViewDetail(item);
                            }}
                        >
                            {item.serialNumber}
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                handleCopy(item.serialNumber);
                            }}
                            className="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 shrink-0"
                            title="Sao chép số Serial"
                        >
                            {copiedSerial === item.serialNumber ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                                <Copy className="w-3 h-3" />
                            )}
                        </button>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums whitespace-nowrap">
                        ID: #{item.numericId}
                    </div>
                </div>
            ),
        },
        {
            key: 'product',
            header: 'Sản phẩm',
            render: (item) => (
                <div className="flex items-center gap-3 min-w-0">
                    <ProductThumbnail src={item.productImage} alt={item.productName} />
                    <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 line-clamp-1 max-w-[240px]" title={item.productName}>
                            {item.productName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                            {item.productCode}
                        </div>
                    </div>
                </div>
            ),
        },
        {
            key: 'status',
            header: 'Trạng thái & Tình trạng',
            render: (item) => renderSerialStatusIndicator(item.status, item.isTerminated),
        },
        {
            key: 'receipt',
            header: 'Chứng từ liên kết',
            render: (item) => (
                <div className="whitespace-nowrap">
                    {item.goodsReceiptCode ? (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/admin/import-ticket?keyword=${item.goodsReceiptCode}`);
                            }}
                            className="font-mono text-xs font-medium tabular-nums text-blue-600 hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-sm"
                        >
                            {item.goodsReceiptCode}
                        </button>
                    ) : (
                        <span className="text-xs text-slate-400">---</span>
                    )}
                </div>
            ),
        },
        {
            key: 'receiptDate',
            header: 'Ngày nhập kho',
            align: 'right',
            render: (item) => (
                <div className="text-xs text-slate-600 text-right tabular-nums whitespace-nowrap">
                    {item.receiptDate || item.createdDate || '---'}
                </div>
            ),
        },
        {
            key: 'actions',
            header: 'Thao tác',
            align: 'right',
            render: (item) => (
                <AdminActionDropdown
                    onView={() => handleViewDetail(item)}
                    viewLabel="Xem chi tiết & Vòng đời Serial"
                    actions={[
                        {
                            key: 'print-barcode',
                            label: 'In tem mã vạch Barcode',
                            icon: Printer,
                            variant: 'primary',
                            onClick: () => handlePrintBarcode(item),
                        },
                    ]}
                />
            ),
        },
    ];

    // Detail Modal Tabs
    const detailTabs: ModalTab[] = [
        { id: 'info', label: 'Thông tin chung', icon: Barcode },
        { id: 'lifecycle', label: 'Lịch sử vòng đời', icon: Clock },
        { id: 'barcode', label: 'Tem mã vạch', icon: Printer },
    ];

    return (
        <div className="space-y-4">
            {/* Compact Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                        Quản lý serial sản phẩm
                    </h1>
                    <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
                        {kpiStats.total.toLocaleString('vi-VN')} serial · {kpiStats.inStock} trong kho · {kpiStats.sold} đã bán · {kpiStats.defective} lỗi / trả NCC
                    </p>
                </div>

                {/* Header Utility Action */}
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => loadAllSerials(true)}
                        disabled={isRefreshing || isLoading}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                        title="Tải lại dữ liệu"
                    >
                        <RefreshCw className={`w-4 h-4 text-slate-500 ${isRefreshing ? 'animate-spin text-blue-600' : ''}`} />
                        <span>Làm mới</span>
                    </button>
                </div>
            </div>

            {/* Error Banner */}
            {error && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-md flex items-center justify-between gap-3 text-rose-800 text-sm">
                    <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>{error}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => loadAllSerials(true)}
                        className="px-3 py-1.5 bg-rose-600 text-white rounded-md text-xs font-medium hover:bg-rose-700 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                    >
                        Thử lại
                    </button>
                </div>
            )}

            {/* Single-row Toolbar: Search + Filters + Primary CTA */}
            <AdminFilter
                searchQuery={searchQuery}
                onSearchChange={(q) => {
                    setSearchQuery(q);
                    setCurrentPage(1);
                }}
                searchPlaceholder="Tìm mã Serial, tên sản phẩm, mã SKU..."
                fields={filterFields}
                values={filterValues}
                onFilterChange={handleFilterChange}
                onReset={handleResetFilters}
                actions={
                    <button
                        type="button"
                        onClick={handleOpenScanner}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-md border border-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
                    >
                        <Zap className="w-3.5 h-3.5 text-white" />
                        <span>Quét nhanh Barcode</span>
                    </button>
                }
            />

            {/* Main Table (Border-first, no outer card-in-card) */}
            <AdminTable<ProductSerialUI>
                columns={columns}
                data={paginatedSerials}
                rowKey="id"
                loading={isLoading}
                emptyText="Không tìm thấy mã Serial nào phù hợp với bộ lọc."
                emptyIcon={Barcode}
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={totalElements}
                pageSize={pageSize}
                pageSizeOptions={[15, 30, 50]}
                onPageChange={setCurrentPage}
                onPageSizeChange={(sz) => {
                    setPageSize(sz);
                    setCurrentPage(1);
                }}
                showPageSizeSelector={true}
                itemUnitName="serial"
                onRowClick={(item) => handleViewDetail(item)}
            />

            {/* ======================================================== */}
            {/* FAST BARCODE SCANNER MODAL                                */}
            {/* ======================================================== */}
            <AdminModal
                isOpen={isScannerModalOpen}
                onClose={() => setIsScannerModalOpen(false)}
                title="Quét nhanh Barcode / Serial"
                subtitle="Đặt con trỏ vào ô bên dưới để quét mã vạch hoặc nhập số serial rồi nhấn Enter"
                size="md"
                footer={
                    <AdminModalFooter className="justify-between">
                        <span className="text-xs text-slate-400">
                            Nhấn <strong className="text-slate-600">Esc</strong> để đóng.
                        </span>
                        <div className="flex items-center gap-2">
                            <AdminButton
                                type="button"
                                variant="secondary"
                                onClick={() => setIsScannerModalOpen(false)}
                            >
                                Đóng
                            </AdminButton>
                            <AdminButton
                                type="button"
                                variant="primary"
                                onClick={() => handleQuickScanLookup()}
                            >
                                Tra cứu Serial
                            </AdminButton>
                        </div>
                    </AdminModalFooter>
                }
            >
                <div className="space-y-4">
                    <AdminInput
                        ref={scanInputRef}
                        type="text"
                        value={quickScanInput}
                        onChange={(e) => setQuickScanInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                handleQuickScanLookup();
                            }
                        }}
                        placeholder="Quét mã vạch Serial vào đây..."
                        prefixIcon={Barcode}
                        className="font-mono tabular-nums text-sm py-2.5"
                        autoFocus
                    />

                    {/* Scanner result */}
                    {isScanningLookup ? (
                        <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-md">
                            <RefreshCw className="w-5 h-5 animate-spin mx-auto text-blue-600 mb-2" />
                            Đang tra cứu thông tin Serial...
                        </div>
                    ) : scannedResult ? (
                        <div className="p-4 bg-slate-50/60 rounded-md border border-slate-200 space-y-3">
                            <div className="flex justify-between items-start gap-3">
                                <div className="min-w-0">
                                    <div className="text-[11px] text-slate-500 uppercase tracking-wider font-semibold">Kết quả tra cứu</div>
                                    <div className="font-mono text-base font-semibold tabular-nums text-slate-900 mt-0.5">{scannedResult.serialNumber}</div>
                                    <div className="text-xs font-medium text-slate-800 mt-0.5">{scannedResult.productName}</div>
                                    <div className="text-xs text-slate-500 font-mono tabular-nums">SKU: {scannedResult.productCode}</div>
                                </div>
                                <div className="shrink-0">
                                    {renderSerialStatusIndicator(scannedResult.status, scannedResult.isTerminated)}
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs pt-2.5 border-t border-slate-200 tabular-nums">
                                <div>
                                    <span className="text-slate-500">Phiếu nhập: </span>
                                    <strong className="font-mono text-slate-800">{scannedResult.goodsReceiptCode || '---'}</strong>
                                </div>
                                <div className="text-right">
                                    <span className="text-slate-500">Ngày nhập: </span>
                                    <strong className="text-slate-800">{scannedResult.receiptDate || '---'}</strong>
                                </div>
                            </div>

                            <div className="flex justify-end pt-1">
                                <AdminButton
                                    type="button"
                                    size="sm"
                                    variant="primary"
                                    onClick={() => {
                                        setIsScannerModalOpen(false);
                                        handleViewDetail(scannedResult);
                                    }}
                                    icon={Eye}
                                >
                                    Xem chi tiết vòng đời
                                </AdminButton>
                            </div>
                        </div>
                    ) : null}
                </div>
            </AdminModal>

            {/* ======================================================== */}
            {/* DETAIL & LIFECYCLE MODAL                                 */}
            {/* ======================================================== */}
            {selectedSerial && (
                <AdminModal
                    isOpen={isDetailModalOpen}
                    onClose={() => setIsDetailModalOpen(false)}
                    title={
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="font-mono tabular-nums text-slate-900">{selectedSerial.serialNumber}</span>
                            <span className="text-slate-300">·</span>
                            {renderSerialStatusIndicator(selectedSerial.status, selectedSerial.isTerminated)}
                        </div>
                    }
                    subtitle={`${selectedSerial.productName} • SKU: ${selectedSerial.productCode}`}
                    size="xl"
                    tabs={detailTabs}
                    activeTab={activeDetailTab}
                    onTabChange={(t) => setActiveDetailTab(t as any)}
                    showFooter={true}
                    footer={
                        <AdminModalFooter className="justify-between">
                            <span className="text-xs text-slate-500 tabular-nums">
                                ID: <span className="font-mono text-slate-700">#{selectedSerial.numericId}</span>
                            </span>
                            <div className="flex items-center gap-2">
                                <AdminButton
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => handlePrintBarcode(selectedSerial)}
                                    icon={Printer}
                                >
                                    In tem mã vạch
                                </AdminButton>
                                <AdminButton
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => setIsDetailModalOpen(false)}
                                >
                                    Đóng
                                </AdminButton>
                            </div>
                        </AdminModalFooter>
                    }
                >
                    {/* Tab 1: General Info */}
                    {activeDetailTab === 'info' && (
                        <div className="space-y-4">
                            {/* Metadata Summary Grid */}
                            <div className="border border-slate-200 rounded-md grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50/60 p-3.5 text-sm">
                                <div>
                                    <div className="text-xs text-slate-500">Mã Serial</div>
                                    <div className="font-mono font-semibold tabular-nums text-slate-900 mt-0.5 truncate" title={selectedSerial.serialNumber}>
                                        {selectedSerial.serialNumber}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-xs text-slate-500">Mã SKU</div>
                                    <div className="font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                                        {selectedSerial.productCode}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-xs text-slate-500">Phiếu nhập kho</div>
                                    <div className="font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                                        {selectedSerial.goodsReceiptCode || '---'}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-xs text-slate-500">Hiệu lực</div>
                                    <div className={`font-medium text-xs mt-1 ${selectedSerial.isTerminated ? 'text-rose-600' : 'text-emerald-700'}`}>
                                        {selectedSerial.isTerminated ? 'Đã hủy' : 'Đang hoạt động'}
                                    </div>
                                </div>
                            </div>

                            {/* Status Description Bar */}
                            <div className="p-3.5 rounded-md border border-slate-200 bg-white text-xs text-slate-600 flex items-center gap-2.5">
                                {renderSerialStatusIndicator(selectedSerial.status, selectedSerial.isTerminated)}
                                <span className="text-slate-300">|</span>
                                <span>{SERIAL_STATUS_MAP[selectedSerial.status]?.description}</span>
                            </div>

                            {/* 2-column Specification Grid */}
                            <div className="border border-slate-200 rounded-md bg-white grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 text-sm">
                                <div className="p-4 space-y-2.5">
                                    <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                                        Định danh Serial
                                    </div>
                                    <dl className="space-y-2 text-xs">
                                        <div className="flex justify-between gap-3">
                                            <dt className="text-slate-500">Mã Serial</dt>
                                            <dd className="font-mono font-semibold tabular-nums text-slate-900">{selectedSerial.serialNumber}</dd>
                                        </div>
                                        <div className="flex justify-between gap-3">
                                            <dt className="text-slate-500">ID hệ thống</dt>
                                            <dd className="font-mono tabular-nums text-slate-700">#{selectedSerial.numericId}</dd>
                                        </div>
                                        <div className="flex justify-between gap-3">
                                            <dt className="text-slate-500">Thời gian tạo</dt>
                                            <dd className="text-slate-700 tabular-nums">{selectedSerial.createdDate}</dd>
                                        </div>
                                    </dl>
                                </div>

                                <div className="p-4 space-y-2.5">
                                    <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                                        Sản phẩm & Chứng từ gốc
                                    </div>
                                    <dl className="space-y-2 text-xs">
                                        <div className="flex justify-between gap-3">
                                            <dt className="text-slate-500 shrink-0">Sản phẩm</dt>
                                            <dd className="font-medium text-slate-900 text-right line-clamp-1">{selectedSerial.productName}</dd>
                                        </div>
                                        <div className="flex justify-between gap-3">
                                            <dt className="text-slate-500">Mã SKU</dt>
                                            <dd className="font-mono font-semibold tabular-nums text-slate-900">{selectedSerial.productCode}</dd>
                                        </div>
                                        <div className="flex justify-between gap-3">
                                            <dt className="text-slate-500">Ngày nhập kho</dt>
                                            <dd className="text-slate-700 tabular-nums">{selectedSerial.receiptDate || '---'}</dd>
                                        </div>
                                    </dl>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Tab 2: Lifecycle History List (Flat divide-y) */}
                    {activeDetailTab === 'lifecycle' && (
                        <div className="space-y-3">
                            <div className="text-xs text-slate-500">
                                Lịch sử luân chuyển vòng đời của mã Serial theo từng giai đoạn trong hệ thống:
                            </div>

                            <div className="border border-slate-200 rounded-md bg-white divide-y divide-slate-200/80 text-xs">
                                {/* Step 1: Receiving */}
                                <div className="p-3.5 flex items-start justify-between gap-4">
                                    <div className="flex items-start gap-3">
                                        <span className="w-5 h-5 rounded-md bg-emerald-600 text-white flex items-center justify-center text-[11px] font-semibold tabular-nums shrink-0 mt-0.5">
                                            1
                                        </span>
                                        <div>
                                            <div className="font-semibold text-slate-900">Tiếp nhận & Quét mã tại Phiếu nhập kho</div>
                                            <div className="text-slate-600 mt-0.5">
                                                Ghi nhận mã Serial <span className="font-mono font-medium text-slate-900 tabular-nums">{selectedSerial.serialNumber}</span> từ lô hàng nhập kho.
                                            </div>
                                        </div>
                                    </div>
                                    <div className="text-right text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
                                        <div>{selectedSerial.goodsReceiptCode || '---'}</div>
                                        <div className="text-slate-400 mt-0.5">{selectedSerial.createdDate}</div>
                                    </div>
                                </div>

                                {/* Step 2: Quality Inspection */}
                                <div className="p-3.5 flex items-start justify-between gap-4">
                                    <div className="flex items-start gap-3">
                                        <span
                                            className={`w-5 h-5 rounded-md text-white flex items-center justify-center text-[11px] font-semibold tabular-nums shrink-0 mt-0.5 ${
                                                selectedSerial.status === 'DEFECTIVE' || selectedSerial.status === 'PENDING_RETURN'
                                                    ? 'bg-rose-600'
                                                    : 'bg-blue-600'
                                            }`}
                                        >
                                            2
                                        </span>
                                        <div>
                                            <div className="font-semibold text-slate-900">Kiểm định & Phân loại chất lượng</div>
                                            <div className="mt-0.5">
                                                {selectedSerial.status === 'DEFECTIVE' || selectedSerial.status === 'PENDING_RETURN' ? (
                                                    <span className="text-rose-700 font-medium">
                                                        Phát hiện lỗi kỹ thuật / ngoại quan. Chờ lập phiếu hoàn trả NCC.
                                                    </span>
                                                ) : (
                                                    <span className="text-emerald-700 font-medium">
                                                        Đạt tiêu chuẩn kỹ thuật.
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                                        {selectedSerial.receiptDate || '---'}
                                    </span>
                                </div>

                                {/* Step 3: Warehouse Inbound */}
                                <div className="p-3.5 flex items-start justify-between gap-4">
                                    <div className="flex items-start gap-3">
                                        <span
                                            className={`w-5 h-5 rounded-md text-white flex items-center justify-center text-[11px] font-semibold tabular-nums shrink-0 mt-0.5 ${
                                                selectedSerial.status === 'IN_STOCK' || selectedSerial.status === 'SOLD'
                                                    ? 'bg-emerald-600'
                                                    : 'bg-slate-300'
                                            }`}
                                        >
                                            3
                                        </span>
                                        <div>
                                            <div className="font-semibold text-slate-900">Nhập kho lưu trữ khả dụng</div>
                                            <div className="text-slate-500 mt-0.5">
                                                Cập nhật tăng tồn kho khả dụng của sản phẩm trong hệ thống kho.
                                            </div>
                                        </div>
                                    </div>
                                    <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                                        {selectedSerial.lastModifiedDate || '---'}
                                    </span>
                                </div>

                                {/* Step 4: Dispatch or Sold */}
                                <div className="p-3.5 flex items-start justify-between gap-4">
                                    <div className="flex items-start gap-3">
                                        <span
                                            className={`w-5 h-5 rounded-md text-white flex items-center justify-center text-[11px] font-semibold tabular-nums shrink-0 mt-0.5 ${
                                                selectedSerial.status === 'SOLD' ? 'bg-slate-800' : 'bg-slate-300'
                                            }`}
                                        >
                                            4
                                        </span>
                                        <div>
                                            <div className="font-semibold text-slate-900">Xuất bán & Kích hoạt bảo hành</div>
                                            <div className="text-slate-500 mt-0.5">
                                                {selectedSerial.status === 'SOLD'
                                                    ? 'Thiết bị đã được xuất bán cho khách hàng và kích hoạt bảo hành.'
                                                    : 'Thiết bị chưa xuất bán hoặc đang lưu kho chờ đơn hàng.'}
                                            </div>
                                        </div>
                                    </div>
                                    <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                                        {selectedSerial.status === 'SOLD' ? selectedSerial.lastModifiedDate || '---' : 'Chưa phát sinh'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Tab 3: Barcode Label Preview */}
                    {activeDetailTab === 'barcode' && (
                        <div className="space-y-4 py-2 text-center">
                            <div className="text-xs text-slate-500">
                                Mẫu tem mã vạch Barcode dùng để dán lên bao bì sản phẩm hoặc linh kiện:
                            </div>

                            <div className="inline-block p-6 bg-white border border-dashed border-slate-400 rounded-md text-center max-w-sm w-full mx-auto space-y-2">
                                <div className="text-[10px] uppercase font-semibold text-slate-500 tracking-wider">
                                    PCStore Vietnam - Warranty Seal
                                </div>
                                <div className="font-semibold text-sm text-slate-900">{selectedSerial.productName}</div>
                                <div className="text-xs text-slate-500 font-mono tabular-nums">SKU: {selectedSerial.productCode}</div>

                                {/* Simulated Barcode Lines */}
                                <div
                                    className="h-12 w-full my-2 bg-repeat-x"
                                    style={{
                                        backgroundImage:
                                            'repeating-linear-gradient(to right, #000 0, #000 2px, transparent 2px, transparent 4px, #000 4px, #000 7px, transparent 7px, transparent 10px)',
                                    }}
                                />

                                <div className="font-mono text-base font-bold tabular-nums text-slate-900 tracking-widest">
                                    {selectedSerial.serialNumber}
                                </div>

                                <div className="pt-1.5 flex justify-center">
                                    {renderSerialStatusIndicator(selectedSerial.status, selectedSerial.isTerminated)}
                                </div>
                            </div>
                        </div>
                    )}
                </AdminModal>
            )}
        </div>
    );
}
