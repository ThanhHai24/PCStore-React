import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { sanitizeHtml } from '../../../utils/sanitize';
import {
    Plus,
    Edit,
    Trash2,
    Eye,
    EyeOff,
    Download,
    Check,
    Upload,
    RefreshCw,
    Image as ImageIcon,
    FileText,
    Cpu,
    Layers,
    AlertCircle,
    Package,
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
    AdminSelect,
    AdminButton,
    AdminModalFooter,
    CategoryMultiSelect,
    type ModalTab,
} from '../../../components/admin/common/modal';
import { SunEditorField } from '../../../components/admin/common/SunEditorField';
import { useToast } from '../../../components/admin/common/toast';
import { ConfirmModal, useConfirmModal } from '../../../components/admin/common/confirmModal';
import { adminProductService } from '../../../services/adminProductService';
import { adminCategoryService } from '../../../services/adminCategoryService';
import { adminBrandService } from '../../../services/adminBrandService';
import type { CategoryResponse } from '../../../types/adminCategory';
import type { BrandResponse } from '../../../types/adminBrand';
import type {
    ProductResponse,
    BackendProductStatus,
    ProductType,
    BuildingPcItemRequest,
    BuildingPcItemResponse
} from '../../../types/adminProduct';
import { DynamicSpecForm } from '../../../components/admin/DynamicSpecForm';
import {
    getSpecTemplateForCategory,
    cleanEmptySpecsForSaving,
} from '../../../config/specTemplates';
import { uploadImage, validateImageFile } from '../../../services/imgbbService';
import { useFormValidation, isBlank } from '../../../hooks/useFormValidation';

export interface ProductImageItem {
    id: string;
    url: string;
    file?: File;
}

export interface AdminProductItem {
    id: string;
    numericId: number;
    name: string;
    sku: string;
    slug: string;
    brandId: number | null;
    brand: string;
    categoryIds: number[];
    primaryCategoryId: number | null;
    category: string;
    categoryNames?: string[];
    productType: ProductType;
    price: number;
    image: string;
    gallery: string[];
    status: BackendProductStatus;
    specification: string;
    description: string;
    createdAt?: string;
    lastModifiedAt?: string;
    items?: BuildingPcItemResponse[];
}

const DEFAULT_PRODUCT_IMAGE =
    'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&q=80&w=600';

const formatVND = (price: number) => {
    return new Intl.NumberFormat('vi-VN', {
        style: 'currency',
        currency: 'VND',
    }).format(price);
};

const generateSlug = (name: string) => {
    return name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');
};

/**
 * Kiểm tra xem danh mục có thuộc nhóm máy tính / PC hay không
 */
export const isPCCategory = (catName?: string) => {
    if (!catName) return false;
    const lower = catName.toLowerCase().trim();
    return (
        lower.includes('máy tính để bàn') ||
        lower.includes('máy bộ') ||
        lower.includes('nguyên bộ') ||
        lower.includes('desktop') ||
        lower.includes('pc đồng bộ') ||
        lower.includes('pc gaming') ||
        lower.includes('pc đồ họa') ||
        lower.includes('pc văn phòng') ||
        lower.includes('bộ nâng cấp pc') ||
        lower.includes('nâng cấp pc') ||
        lower.includes('bộ máy tính') ||
        lower.startsWith('pc ') ||
        lower.endsWith(' pc') ||
        lower.includes(' pc ') ||
        lower === 'pc'
    );
};

/**
 * Trích xuất danh sách ảnh từ chuỗi JSON specification và đối chiếu catalog linh kiện
 */
export const getComponentImagesWithCatalog = (
    specJson: string,
    catalog: any[] = []
): Array<{ key: string; name: string; image: string }> => {
    try {
        if (!specJson || !specJson.trim()) return [];
        const parsed = JSON.parse(specJson);
        if (!Array.isArray(parsed)) return [];
        const list: Array<{ key: string; name: string; image: string }> = [];
        const seenImages = new Set<string>();

        for (const item of parsed) {
            let img = item.productImage || item.imageUrl || item.image;
            if (!img && item.productId && catalog && catalog.length > 0) {
                const found = catalog.find((c: any) => String(c.id ?? c.numericId) === String(item.productId));
                if (found) {
                    img = found.image || found.imageUrl;
                }
            }
            if (img && typeof img === 'string') {
                const clean = img.split(';')[0].trim();
                if (clean && !seenImages.has(clean) && !clean.startsWith('blob:')) {
                    seenImages.add(clean);
                    list.push({
                        key: item.key || 'Linh kiện',
                        name: item.name || '',
                        image: clean,
                    });
                }
            }
        }
        return list;
    } catch {
        return [];
    }
};

// ============================================================================
// PC MEDIA TAB COMPONENT (Phần 1: Ảnh đại diện | Phần 2: Ảnh cấu hình tối đa 10)
// ============================================================================
interface ProductMediaTabProps {
    avatarUrl: string;
    avatarFile: File | null;
    onAvatarUrlChange: (url: string) => void;
    onAvatarFileSelect: (file: File) => void;
    onAvatarReset: () => void;
    gallery: ProductImageItem[];
    onAddGalleryFiles: (files: FileList | File[]) => void;
    onAddGalleryUrl: (url: string) => void;
    onRemoveGalleryItem: (id: string) => void;
}

function ProductMediaTab({
    avatarUrl,
    avatarFile,
    onAvatarUrlChange,
    onAvatarFileSelect,
    onAvatarReset,
    gallery,
    onAddGalleryFiles,
    onAddGalleryUrl,
    onRemoveGalleryItem,
}: ProductMediaTabProps) {
    const [galleryUrlInput, setGalleryUrlInput] = useState('');
    const [isAvatarDragOver, setIsAvatarDragOver] = useState(false);
    const [isGalleryDragOver, setIsGalleryDragOver] = useState(false);
    const avatarFileInputRef = useRef<HTMLInputElement>(null);
    const galleryFileInputRef = useRef<HTMLInputElement>(null);

    const handleAvatarFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            onAvatarFileSelect(file);
        }
        if (e.target) e.target.value = '';
    };

    const handleGalleryFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            onAddGalleryFiles(e.target.files);
        }
        if (e.target) e.target.value = '';
    };

    const handleGalleryUrlSubmit = (e?: React.FormEvent) => {
        e?.preventDefault();
        if (galleryUrlInput.trim()) {
            onAddGalleryUrl(galleryUrlInput.trim());
            setGalleryUrlInput('');
        }
    };

    const isGalleryFull = gallery.length >= 10;

    return (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            {/* LEFT (4 cols): ẢNH ĐẠI DIỆN CẤU HÌNH PC */}
            <div className="md:col-span-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                        Ảnh đại diện cấu hình PC
                    </h3>
                    {avatarUrl !== DEFAULT_PRODUCT_IMAGE && (
                        <button
                            type="button"
                            onClick={onAvatarReset}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600 transition-colors cursor-pointer"
                            title="Đặt lại ảnh mẫu mặc định"
                        >
                            <RefreshCw className="w-3 h-3" />
                            Đặt lại
                        </button>
                    )}
                </div>

                {/* 1:1 Preview Box */}
                <div className="relative aspect-square w-full rounded-md border border-slate-200 bg-slate-50 p-3 flex items-center justify-center overflow-hidden">
                    <img
                        src={avatarUrl || DEFAULT_PRODUCT_IMAGE}
                        alt="Ảnh đại diện"
                        className="w-full h-full object-contain"
                        onError={(e) => {
                            (e.target as HTMLImageElement).src = DEFAULT_PRODUCT_IMAGE;
                        }}
                    />
                    {avatarFile && (
                        <span className="absolute bottom-2 left-2 right-2 truncate rounded-md bg-slate-900/75 px-2 py-0.5 text-[11px] font-medium text-white">
                            {avatarFile.name}
                        </span>
                    )}
                </div>

                {/* Compact Avatar Dropzone */}
                <div
                    role="button"
                    tabIndex={0}
                    onClick={() => avatarFileInputRef.current?.click()}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            avatarFileInputRef.current?.click();
                        }
                    }}
                    onDragOver={(e) => {
                        e.preventDefault();
                        setIsAvatarDragOver(true);
                    }}
                    onDragLeave={() => setIsAvatarDragOver(false)}
                    onDrop={(e) => {
                        e.preventDefault();
                        setIsAvatarDragOver(false);
                        const file = e.dataTransfer.files?.[0];
                        if (file) onAvatarFileSelect(file);
                    }}
                    className={`rounded-md border border-dashed px-3 py-3 text-center transition-colors cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-600 ${
                        isAvatarDragOver
                            ? 'border-blue-600 bg-blue-50/50'
                            : 'border-slate-300 bg-white hover:border-blue-500 hover:bg-slate-50/60'
                    }`}
                >
                    <Upload className="w-4 h-4 text-slate-500 mx-auto mb-1" />
                    <p className="text-xs text-slate-700">
                        Kéo thả ảnh hoặc{' '}
                        <span className="font-medium text-blue-600">chọn tệp</span>
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                        PNG, JPG, WebP · Tối đa 32 MB
                    </p>
                </div>
                <input
                    ref={avatarFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFileInput}
                    className="hidden"
                />

                {/* Subtle Avatar URL Control */}
                <div>
                    <input
                        type="url"
                        value={avatarUrl === DEFAULT_PRODUCT_IMAGE ? '' : avatarUrl}
                        onChange={(e) => onAvatarUrlChange(e.target.value)}
                        placeholder="Hoặc dán URL ảnh đại diện..."
                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                    />
                </div>
            </div>

            {/* RIGHT (8 cols): BỘ SƯU TẬP ẢNH CẤU HÌNH */}
            <div className="md:col-span-8 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                        Bộ sưu tập ảnh cấu hình
                        <span
                            className={`text-xs font-medium tabular-nums ${
                                isGalleryFull ? 'text-amber-700' : 'text-slate-500'
                            }`}
                        >
                            ({gallery.length}/10)
                        </span>
                    </h3>
                    <span className="text-[11px] text-slate-400 hidden sm:inline">
                        Tối đa 10 ảnh · 32 MB/ảnh
                    </span>
                </div>

                {/* Compact Multi-Upload Dropzone */}
                {!isGalleryFull ? (
                    <div
                        role="button"
                        tabIndex={0}
                        onClick={() => galleryFileInputRef.current?.click()}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                galleryFileInputRef.current?.click();
                            }
                        }}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setIsGalleryDragOver(true);
                        }}
                        onDragLeave={() => setIsGalleryDragOver(false)}
                        onDrop={(e) => {
                            e.preventDefault();
                            setIsGalleryDragOver(false);
                            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                                onAddGalleryFiles(e.dataTransfer.files);
                            }
                        }}
                        className={`rounded-md border border-dashed px-4 py-4 text-center transition-colors cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-600 ${
                            isGalleryDragOver
                                ? 'border-blue-600 bg-blue-50/50'
                                : 'border-slate-300 bg-white hover:border-blue-500 hover:bg-slate-50/60'
                        }`}
                    >
                        <Upload className="w-5 h-5 text-slate-500 mx-auto mb-1.5" />
                        <p className="text-xs text-slate-700">
                            Kéo thả nhiều ảnh vào đây hoặc{' '}
                            <span className="font-medium text-blue-600">duyệt từ máy tính</span>
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                            PNG, JPG, WebP, GIF · Còn có thể thêm {10 - gallery.length} ảnh
                        </p>
                    </div>
                ) : (
                    <div className="px-3 py-2.5 rounded-md bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-800">
                        <span className="font-medium flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                            Đã đạt giới hạn 10 ảnh cấu hình.
                        </span>
                        <span className="text-[11px] text-amber-700">
                            Xóa bớt ảnh để thêm mới
                        </span>
                    </div>
                )}
                <input
                    ref={galleryFileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleGalleryFileInput}
                    className="hidden"
                />

                {/* Subtle Add Gallery URL Bar */}
                {!isGalleryFull && (
                    <div className="flex items-center gap-2">
                        <input
                            type="url"
                            value={galleryUrlInput}
                            onChange={(e) => setGalleryUrlInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleGalleryUrlSubmit();
                                }
                            }}
                            placeholder="Hoặc dán URL ảnh bổ sung..."
                            className="flex-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                        />
                        <button
                            type="button"
                            onClick={() => handleGalleryUrlSubmit()}
                            disabled={!galleryUrlInput.trim()}
                            className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                        >
                            Thêm URL
                        </button>
                    </div>
                )}

                {/* Tight Thumbnail Grid */}
                {gallery.length === 0 ? (
                    <div className="border border-dashed border-slate-200 rounded-md py-6 text-center bg-slate-50/50">
                        <ImageIcon className="w-5 h-5 text-slate-400 mx-auto mb-1.5" />
                        <p className="text-xs font-medium text-slate-500">
                            Chưa có ảnh nào trong bộ sưu tập
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
                        {gallery.map((item, idx) => (
                            <div
                                key={item.id}
                                className="group relative aspect-square rounded-md bg-white border border-slate-200 p-1 overflow-hidden hover:border-slate-300 transition-colors flex items-center justify-center"
                            >
                                {/* Index Pill */}
                                <span className="absolute top-1 left-1 z-10 bg-slate-900/75 text-white text-[10px] font-medium px-1.5 py-0.5 rounded-md tabular-nums">
                                    #{idx + 1}
                                </span>

                                {/* Preview Badge if pending upload */}
                                {item.file && (
                                    <span
                                        className="absolute bottom-1 left-1 z-10 bg-slate-800/80 text-white text-[10px] font-medium px-1.5 py-0.5 rounded-md"
                                        title="Ảnh xem trước"
                                    >
                                        Mới
                                    </span>
                                )}

                                {/* Hover Delete Button */}
                                <button
                                    type="button"
                                    onClick={() => onRemoveGalleryItem(item.id)}
                                    className="absolute top-1 right-1 z-10 w-6 h-6 rounded-md bg-slate-900/75 hover:bg-red-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
                                    title="Xóa ảnh này"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                </button>

                                {/* Thumbnail Image */}
                                <img
                                    src={item.url}
                                    alt={`Ảnh cấu hình #${idx + 1}`}
                                    className="w-full h-full object-contain"
                                    onError={(e) => {
                                        (e.target as HTMLImageElement).src = DEFAULT_PRODUCT_IMAGE;
                                    }}
                                />
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

// ============================================================================
// MAIN PC CONFIG LIST COMPONENT
// ============================================================================
export default function PCConfigList() {
    const { showToast } = useToast();
    const { confirm, confirmModalProps } = useConfirmModal();

    // Data States
    const [products, setProducts] = useState<AdminProductItem[]>([]);
    const [categories, setCategories] = useState<CategoryResponse[]>([]);
    const [brands, setBrands] = useState<BrandResponse[]>([]);
    const [availableComponentProducts, setAvailableComponentProducts] = useState<any[]>([]);

    // Loading & Refreshing States
    const [loading, setLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isUploadingProductImage, setIsUploadingProductImage] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Filter & Search States
    const [searchQuery, setSearchQuery] = useState('');
    const [filters, setFilters] = useState<Record<string, string>>({
        brandId: '',
        categoryId: '',
        status: '',
    });

    // Pagination States
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [totalElements, setTotalElements] = useState(0);
    const [totalPages, setTotalPages] = useState(1);

    // Modal Visibility & Tab States
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
    const [selectedProduct, setSelectedProduct] = useState<AdminProductItem | null>(null);

    const [activeAddTab, setActiveAddTab] = useState('basic');
    const [activeEditTab, setActiveEditTab] = useState('basic');
    const [activeDetailTab, setActiveDetailTab] = useState('overview');

    // Danh sách danh mục chỉ thuộc nhóm PC
    const pcCategories = useMemo(() => {
        const filtered = categories.filter((c) => isPCCategory(c.name));
        return filtered.length > 0 ? filtered : categories;
    }, [categories]);

    // Add Form State (Luôn cố định productType = 'PC')
    const [addForm, setAddForm] = useState({
        name: '',
        sku: '',
        slug: '',
        brandId: '' as string | number,
        categoryIds: [] as number[],
        primaryCategoryId: null as number | null,
        productType: 'PC' as ProductType,
        price: 15000000,
        status: 'ACTIVE' as BackendProductStatus,
        specification: getSpecTemplateForCategory('PC').defaultSpecsJson,
        description: '',
        image: DEFAULT_PRODUCT_IMAGE,
    });

    // Edit Form State
    const [editForm, setEditForm] = useState<AdminProductItem | null>(null);

    const addFormRef = useRef<HTMLFormElement>(null);
    const editFormRef = useRef<HTMLFormElement>(null);

    const addValidation = useFormValidation<typeof addForm>({
        containerRef: addFormRef,
        fieldTabMap: {
            name: 'basic',
            sku: 'basic',
            slug: 'basic',
            categoryIds: 'basic',
            price: 'basic',
            specification: 'specs',
        },
        onSwitchTab: setActiveAddTab,
        rules: {
            name: (val) => (isBlank(val) ? 'Vui lòng nhập tên cấu hình PC' : undefined),
            sku: (val) => (isBlank(val) ? 'Vui lòng nhập mã SKU cấu hình PC' : undefined),
            slug: (val) => (isBlank(val) ? 'Vui lòng nhập đường dẫn tĩnh' : undefined),
            categoryIds: (val) => (!val || val.length === 0 ? 'Vui lòng chọn danh mục PC' : undefined),
            price: (val) => (Number(val) <= 0 ? 'Giá bán phải lớn hơn 0' : undefined),
            specification: (val) =>
                extractPcItemsFromSpecs(val).length === 0
                    ? 'Vui lòng chọn ít nhất 1 linh kiện từ kho cho cấu hình PC'
                    : undefined,
        },
    });

    const editValidation = useFormValidation<AdminProductItem>({
        containerRef: editFormRef,
        fieldTabMap: {
            name: 'basic',
            sku: 'basic',
            slug: 'basic',
            categoryIds: 'basic',
            price: 'basic',
        },
        onSwitchTab: setActiveEditTab,
        rules: {
            name: (val) => (isBlank(val) ? 'Vui lòng nhập tên cấu hình PC' : undefined),
            sku: (val) => (isBlank(val) ? 'Vui lòng nhập mã SKU cấu hình PC' : undefined),
            slug: (val) => (isBlank(val) ? 'Vui lòng nhập đường dẫn tĩnh' : undefined),
            categoryIds: (val) => (!val || val.length === 0 ? 'Vui lòng chọn danh mục PC' : undefined),
            price: (val) => (Number(val) <= 0 ? 'Giá bán phải lớn hơn 0' : undefined),
        },
    });

    // Image Input references & upload states
    const [addGallery, setAddGallery] = useState<ProductImageItem[]>([]);
    const [editGallery, setEditGallery] = useState<ProductImageItem[]>([]);
    const [addSelectedFile, setAddSelectedFile] = useState<File | null>(null);
    const [editSelectedFile, setEditSelectedFile] = useState<File | null>(null);

    // Helper: Trích xuất danh sách linh kiện BuildingPcItemRequest từ chuỗi JSON specification
    const extractPcItemsFromSpecs = (specJson: string): BuildingPcItemRequest[] => {
        try {
            if (!specJson || !specJson.trim()) return [];
            const parsed = JSON.parse(specJson);
            if (!Array.isArray(parsed)) return [];

            return parsed
                .filter((item: any) => item.productId && Number(item.productId) > 0)
                .map((item: any) => ({
                    productId: Number(item.productId),
                    quantity: item.quantity ? Math.max(1, Number(item.quantity)) : 1,
                }));
        } catch {
            return [];
        }
    };

    // Load initial reference data: Categories, Brands, Components catalog
    useEffect(() => {
        const fetchInitialData = async () => {
            try {
                const [cats, brs, comps] = await Promise.all([
                    adminCategoryService.getAllCategories({ size: 100, sort: ['name,ASC'] }).catch(() => null),
                    adminBrandService.getAllBrands({ size: 100, sort: ['name,ASC'] }).catch(() => null),
                    adminProductService.getAllProducts({ size: 100 }).catch(() => ({ content: [] })),
                ]);
                if (cats?.content) {
                    setCategories(cats.content);
                }
                if (brs?.content) {
                    setBrands(brs.content);
                }
                setAvailableComponentProducts(comps.content || []);
            } catch (err) {
                console.error('Failed to load reference metadata:', err);
            }
        };
        fetchInitialData();
    }, []);

    // Load Products with filters (chỉ lấy cấu hình PC)
    const loadProducts = useCallback(
        async (isBackground = false) => {
            if (!isBackground) {
                setLoading(true);
            } else {
                setIsRefreshing(true);
            }
            setError(null);

            try {
                const pageIndex = Math.max(0, currentPage - 1);

                // Luôn truy vấn lọc productType = 'PC'
                const response = await adminProductService.getAllProducts({
                    keyword: searchQuery.trim() || undefined,
                    status: filters.status || undefined,
                    productType: 'PC',
                    brandId: filters.brandId || undefined,
                    categoryId: filters.categoryId || undefined,
                    page: pageIndex,
                    size: pageSize,
                    sort: ['id,DESC'],
                });

                const content = response.content || [];
                setTotalElements(response.totalElements ?? content.length);
                setTotalPages(response.totalPages || 1);

                // Map backend ProductResponse to AdminProductItem
                const mappedItems: AdminProductItem[] = content.map((p: ProductResponse) => {
                    let formattedCreatedDate = 'Chưa cập nhật';
                    if (p.createdDate) {
                        try {
                            formattedCreatedDate = new Date(p.createdDate).toLocaleDateString('vi-VN', {
                                year: 'numeric',
                                month: '2-digit',
                                day: '2-digit',
                            });
                        } catch {
                            formattedCreatedDate = p.createdDate.split('T')[0] || 'Chưa cập nhật';
                        }
                    }

                    // Resolve Brand Name
                    const matchedBrand = brands.find((b) => b.id === p.brandId);
                    const brandName = matchedBrand?.name || (p.brandId ? `Brand #${p.brandId}` : 'Chưa gán');

                    // Resolve Category Names (multi-category)
                    const rawCategoryIds = Array.isArray(p.categoryIds)
                        ? Array.from(new Set(p.categoryIds.map(Number).filter((id) => !Number.isNaN(id) && id > 0)))
                        : [];
                    const resolvedPrimaryCatId =
                        p.primaryCategoryId !== undefined && p.primaryCategoryId !== null
                            ? Number(p.primaryCategoryId)
                            : (rawCategoryIds[0] ?? null);
                    const normalizedCategoryIds =
                        resolvedPrimaryCatId !== null && !rawCategoryIds.includes(resolvedPrimaryCatId)
                            ? [resolvedPrimaryCatId, ...rawCategoryIds]
                            : rawCategoryIds;
                    const categoryNames = normalizedCategoryIds.map((id) => {
                        const matched = categories.find((c) => c.id === id);
                        return matched?.name || `Danh mục #${id}`;
                    });
                    const matchedPrimaryCat = categories.find((c) => c.id === resolvedPrimaryCatId);
                    const categoryName =
                        matchedPrimaryCat?.name ||
                        categoryNames[0] ||
                        (resolvedPrimaryCatId ? `Danh mục #${resolvedPrimaryCatId}` : 'PC Đồng bộ');

                    const rawImageUrl = p.imageUrl?.trim() || '';
                    const splitUrls = rawImageUrl
                        ? rawImageUrl
                            .split(';')
                            .map((u) => u.trim())
                            .filter(Boolean)
                        : [];

                    const avatarImage = splitUrls[0] || DEFAULT_PRODUCT_IMAGE;
                    const galleryImages = splitUrls.slice(1);

                    return {
                        id: String(p.id),
                        numericId: p.id,
                        name: p.name || 'Chưa đặt tên cấu hình',
                        sku: p.code || `PC-${p.id}`,
                        slug: p.slug || '',
                        brandId: p.brandId ?? null,
                        brand: brandName,
                        categoryIds: normalizedCategoryIds,
                        primaryCategoryId: resolvedPrimaryCatId,
                        category: categoryName,
                        categoryNames,
                        productType: 'PC',
                        price: typeof p.price === 'number' ? p.price : 0,
                        image: avatarImage,
                        gallery: galleryImages,
                        status: (p.status as BackendProductStatus) || 'ACTIVE',
                        specification: p.specification || '',
                        description: p.description || 'Chưa có bài viết mô tả sản phẩm cấu hình PC.',
                        createdAt: formattedCreatedDate,
                        lastModifiedAt: p.lastModifiedDate ? p.lastModifiedDate.split('T')[0] : undefined,
                        items: p.items || [],
                    };
                });

                setProducts(mappedItems);
            } catch (err: any) {
                console.error('Error fetching PC configurations from API:', err);
                setError(err.message || 'Không thể tải danh sách cấu hình PC từ máy chủ');
                showToast(err.message || 'Lỗi tải danh sách cấu hình PC', 'error');
            } finally {
                setLoading(false);
                setIsRefreshing(false);
            }
        },
        [currentPage, pageSize, searchQuery, filters, brands, categories, showToast]
    );

    useEffect(() => {
        loadProducts();
    }, [loadProducts]);

    // Filter Configurations for AdminFilter
    const filterFields: FilterField[] = [
        {
            name: 'brandId',
            label: 'Thương hiệu',
            type: 'select',
            placeholder: 'Tất cả thương hiệu',
            options: [
                { label: 'Tất cả thương hiệu', value: '' },
                ...brands.map((b) => ({
                    label: b.name,
                    value: String(b.id),
                })),
            ],
        },
        {
            name: 'categoryId',
            label: 'Danh mục PC',
            type: 'select',
            placeholder: 'Tất cả danh mục PC',
            options: [
                { label: 'Tất cả danh mục PC', value: '' },
                ...pcCategories.map((c) => ({
                    label: c.name,
                    value: String(c.id),
                })),
            ],
        },
        {
            name: 'status',
            label: 'Trạng thái kinh doanh',
            type: 'select',
            placeholder: 'Tất cả trạng thái',
            options: [
                { label: 'Tất cả trạng thái', value: '' },
                { label: 'Đang bán', value: 'ACTIVE' },
                { label: 'Hết hàng', value: 'OUT_OF_STOCK' },
                { label: 'Tạm ẩn', value: 'INACTIVE' },
            ],
        },
    ];

    // Filter change handler
    const handleFilterChange = (newFilters: Record<string, string>) => {
        setFilters(newFilters);
        setCurrentPage(1);
    };

    const handleClearFilters = () => {
        setFilters({
            brandId: '',
            categoryId: '',
            status: '',
        });
        setSearchQuery('');
        setCurrentPage(1);
        showToast('Đã đặt lại bộ lọc', 'info');
    };

    // CSV Export Handler
    const handleExportCSV = () => {
        if (products.length === 0) {
            showToast('Không có dữ liệu cấu hình PC để xuất file', 'warning');
            return;
        }

        const headers = ['Mã cấu hình', 'Tên cấu hình PC', 'Thương hiệu', 'Danh mục', 'Giá bán (VND)', 'Trạng thái', 'Ngày tạo'];
        const rows = products.map((p) => [
            p.sku,
            `"${p.name.replace(/"/g, '""')}"`,
            `"${p.brand}"`,
            `"${p.category}"`,
            p.price,
            p.status,
            p.createdAt,
        ]);

        const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', `danh-sach-cau-hinh-pc-${new Date().toISOString().slice(0, 10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast('Xuất danh sách cấu hình PC thành công!', 'success');
    };

    // Delete Product API Handler
    const handleDeleteProduct = (p: AdminProductItem) => {
        confirm(
            {
                title: 'Xóa cấu hình PC',
                message: (
                    <>
                        Bạn có chắc chắn muốn xóa cấu hình{' '}
                        <span className="font-medium text-slate-900">{p.name}</span> (Mã:{' '}
                        <span className="font-mono font-medium text-slate-900">{p.sku}</span>) khỏi hệ
                        thống?
                    </>
                ),
                description:
                    'Hành động này không thể hoàn tác. Cấu hình PC này sẽ bị xóa khỏi danh mục kinh doanh.',
                confirmText: 'Xóa cấu hình',
                variant: 'danger',
            },
            async () => {
                try {
                    await adminProductService.deleteProduct(p.numericId);
                    showToast(`Đã xóa thành công cấu hình "${p.name}"`, 'success');
                    loadProducts(true);
                } catch (err: any) {
                    showToast(`Xóa cấu hình thất bại: ${err.message}`, 'error');
                }
            }
        );
    };

    // Quick Status Toggle Handler
    const handleToggleStatus = (p: AdminProductItem) => {
        const nextStatus: BackendProductStatus = p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        const isHiding = nextStatus === 'INACTIVE';
        const actionText = isHiding ? 'Tạm ẩn cấu hình' : 'Mở bán cấu hình';

        confirm(
            {
                title: isHiding ? 'Tạm ẩn cấu hình PC' : 'Mở bán cấu hình PC',
                message: (
                    <>
                        Bạn có chắc chắn muốn {actionText.toLowerCase()}{' '}
                        <span className="font-medium text-slate-900">{p.name}</span>?
                    </>
                ),
                confirmText: actionText,
                variant: isHiding ? 'warning' : 'info',
            },
            async () => {
                try {
                    await adminProductService.updateProductStatus(p.numericId, nextStatus);
                    showToast(`Đã chuyển trạng thái cấu hình "${p.sku}" thành ${nextStatus}`, 'success');
                    loadProducts(true);
                } catch (err: any) {
                    showToast(`Cập nhật trạng thái thất bại: ${err.message}`, 'error');
                }
            }
        );
    };

    // Open Edit Modal
    const handleOpenEditModal = (p: AdminProductItem) => {
        let spec = p.specification;
        if (!spec || !spec.trim() || spec.trim() === '[]') {
            spec = getSpecTemplateForCategory('PC').defaultSpecsJson;
        }

        const normalizedEditCatIds = Array.from(
            new Set(
                [
                    ...(p.categoryIds || []),
                    ...(p.primaryCategoryId ? [Number(p.primaryCategoryId)] : []),
                ]
                    .map(Number)
                    .filter((id) => !Number.isNaN(id) && id > 0)
            )
        );
        const normalizedEditPrimaryId =
            p.primaryCategoryId && normalizedEditCatIds.includes(Number(p.primaryCategoryId))
                ? Number(p.primaryCategoryId)
                : (normalizedEditCatIds[0] ?? null);

        setEditForm({
            ...p,
            productType: 'PC',
            categoryIds: normalizedEditCatIds,
            primaryCategoryId: normalizedEditPrimaryId,
            specification: spec,
        });
        setEditSelectedFile(null);
        setEditGallery(
            (p.gallery || []).map((url, idx) => ({
                id: `edit-gal-${idx}-${Date.now()}`,
                url,
            }))
        );
        setActiveEditTab('basic');
        editValidation.resetErrors();
        setIsEditModalOpen(true);
    };

    // Avatar File Handlers
    const handleAvatarFileSelect = (file: File, isEdit: boolean) => {
        const validation = validateImageFile(file, 32);
        if (!validation.valid) {
            showToast(validation.error || 'Tệp hình ảnh không hợp lệ', 'error');
            return;
        }
        const objectUrl = URL.createObjectURL(file);
        if (isEdit) {
            setEditSelectedFile(file);
            setEditForm((prev) => (prev ? { ...prev, image: objectUrl } : null));
        } else {
            setAddSelectedFile(file);
            setAddForm((prev) => ({ ...prev, image: objectUrl }));
        }
    };

    // Gallery File Handlers
    const handleAddGalleryFiles = (files: FileList | File[], isEdit: boolean) => {
        const currentGallery = isEdit ? editGallery : addGallery;
        const availableSlots = 10 - currentGallery.length;
        if (availableSlots <= 0) {
            showToast('Đã đạt tối đa 10 ảnh trong thư viện. Vui lòng xóa bớt ảnh trước khi thêm.', 'warning');
            return;
        }

        const fileArray = Array.from(files).slice(0, availableSlots);
        if (fileArray.length < files.length) {
            showToast(`Chỉ có thể thêm tối đa 10 ảnh. Đã nhận ${fileArray.length} ảnh đầu tiên.`, 'info');
        }

        const newItems: ProductImageItem[] = [];
        for (const file of fileArray) {
            const validation = validateImageFile(file, 32);
            if (!validation.valid) {
                showToast(`Bỏ qua tệp "${file.name}": ${validation.error}`, 'warning');
                continue;
            }
            newItems.push({
                id: `gal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                url: URL.createObjectURL(file),
                file,
            });
        }
        if (newItems.length > 0) {
            if (isEdit) {
                setEditGallery((prev) => [...prev, ...newItems]);
            } else {
                setAddGallery((prev) => [...prev, ...newItems]);
            }
            showToast(`Đã thêm ${newItems.length} ảnh xem trước vào thư viện.`, 'info');
        }
    };

    const handleAddGalleryUrl = (url: string, isEdit: boolean) => {
        const trimmed = url.trim();
        if (!trimmed) {
            showToast('Vui lòng nhập đường dẫn URL ảnh hợp lệ', 'error');
            return;
        }
        const currentGallery = isEdit ? editGallery : addGallery;
        if (currentGallery.length >= 10) {
            showToast('Đã đạt tối đa 10 ảnh trong thư viện. Vui lòng xóa bớt ảnh trước khi thêm.', 'warning');
            return;
        }

        const newItem: ProductImageItem = {
            id: `gal-url-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            url: trimmed,
        };
        if (isEdit) {
            setEditGallery((prev) => [...prev, newItem]);
        } else {
            setAddGallery((prev) => [...prev, newItem]);
        }
        showToast('Đã thêm ảnh vào thư viện ảnh PC', 'success');
    };

    const handleRemoveGalleryItem = (id: string, isEdit: boolean) => {
        if (isEdit) {
            setEditGallery((prev) => prev.filter((item) => item.id !== id));
        } else {
            setAddGallery((prev) => prev.filter((item) => item.id !== id));
        }
    };

    // Callback khi chọn linh kiện trong tab Specs (load ảnh linh kiện)
    const handleComponentSelectedInSpecs = (slotKey: string, product: any, isEdit: boolean) => {
        const rawImg = product.image || product.imageUrl || '';
        const cleanImg = rawImg ? rawImg.split(';')[0].trim() : '';
        if (!cleanImg) return;

        if (isEdit) {
            setEditForm((prev) => {
                if (!prev) return null;
                // Nếu ảnh hiện tại là mặc định hoặc linh kiện là Case, tự động gán làm ảnh đại diện
                if (prev.image === DEFAULT_PRODUCT_IMAGE || !prev.image || slotKey.toUpperCase() === 'CASE') {
                    return { ...prev, image: cleanImg };
                }
                return prev;
            });
        } else {
            setAddForm((prev) => {
                if (prev.image === DEFAULT_PRODUCT_IMAGE || !prev.image || slotKey.toUpperCase() === 'CASE') {
                    return { ...prev, image: cleanImg };
                }
                return prev;
            });
        }
        showToast(`Đã nạp ảnh linh kiện ${slotKey} (${product.name})`, 'info');
    };

    // Edit Product Submit
    const handleEditSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editForm) return;
        if (!editValidation.validateAll(editForm)) return;

        setIsSubmitting(true);
        let finalAvatarUrl = editForm.image;

        // 1. Upload Avatar nếu có file mới
        if (editSelectedFile) {
            setIsUploadingProductImage(true);
            try {
                finalAvatarUrl = await uploadImage(editSelectedFile);
                setEditSelectedFile(null);
            } catch (err: any) {
                console.error('Lỗi tải ảnh đại diện lên ImgBB:', err);
                showToast(`Tải ảnh đại diện lên ImgBB thất bại: ${err.message}. Hệ thống giữ nguyên ảnh hiện tại.`, 'warning');
                finalAvatarUrl = editForm.image && !editForm.image.startsWith('blob:') ? editForm.image : DEFAULT_PRODUCT_IMAGE;
            } finally {
                setIsUploadingProductImage(false);
            }
        }

        // 2. Upload các file ảnh sản phẩm trong gallery
        const hasPendingGalleryUploads = editGallery.some((item) => !!item.file);
        const finalGalleryUrls: string[] = [];

        if (hasPendingGalleryUploads) {
            setIsUploadingProductImage(true);
        }

        try {
            const uploadPromises = editGallery.map(async (item) => {
                if (item.file) {
                    try {
                        return await uploadImage(item.file);
                    } catch (err: any) {
                        console.warn('Lỗi tải 1 ảnh gallery lên ImgBB:', err);
                        return '';
                    }
                }
                if (item.url && !item.url.startsWith('blob:')) {
                    return item.url;
                }
                return '';
            });

            const uploadedUrls = await Promise.all(uploadPromises);
            for (const u of uploadedUrls) {
                if (u && u.trim().length > 0) {
                    finalGalleryUrls.push(u.trim());
                }
            }
        } catch (err: any) {
            console.error('Lỗi upload gallery:', err);
        } finally {
            setIsUploadingProductImage(false);
        }

        // 3. Ghép URLs ảnh (đảm bảo không chứa link blob)
        let cleanedAvatarUrl = (finalAvatarUrl || '').trim();
        if (!cleanedAvatarUrl || cleanedAvatarUrl.startsWith('blob:')) {
            cleanedAvatarUrl = DEFAULT_PRODUCT_IMAGE;
        }
        const combinedImageUrl = [cleanedAvatarUrl, ...finalGalleryUrls].filter(Boolean).join(';');

        try {
            const brandIdNum = editForm.brandId ? Number(editForm.brandId) : null;
            const selectedCatIds = Array.from(
                new Set((editForm.categoryIds || []).map(Number).filter((id) => !Number.isNaN(id) && id > 0))
            );
            const primaryCatIdNum =
                editForm.primaryCategoryId && selectedCatIds.includes(Number(editForm.primaryCategoryId))
                    ? Number(editForm.primaryCategoryId)
                    : (selectedCatIds[0] ?? null);
            const pcItems = extractPcItemsFromSpecs(editForm.specification);

            await adminProductService.updateProduct(editForm.numericId, {
                name: editForm.name.trim(),
                code: editForm.sku.trim().toUpperCase(),
                slug: editForm.slug.trim() || generateSlug(editForm.name),
                price: Number(editForm.price) || 0,
                productType: 'PC',
                status: editForm.status,
                imageUrl: combinedImageUrl,
                brandId: brandIdNum,
                primaryCategoryId: primaryCatIdNum,
                categoryIds: selectedCatIds,
                specification: cleanEmptySpecsForSaving(editForm.specification),
                description: editForm.description,
                items: pcItems.length > 0 ? pcItems : undefined,
            });

            showToast(`Cập nhật thông tin cấu hình "${editForm.name.slice(0, 30)}..." thành công`, 'success');
            setIsEditModalOpen(false);
            loadProducts(true);
        } catch (err: any) {
            showToast(`Cập nhật thất bại: ${err.message}`, 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    // Add Product Submit (Luôn gửi productType = 'PC')
    const handleAddSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!addValidation.validateAll(addForm)) return;

        const pcItems = extractPcItemsFromSpecs(addForm.specification);

        setIsSubmitting(true);
        let finalAvatarUrl = addForm.image;

        // 1. Upload Avatar
        if (addSelectedFile) {
            setIsUploadingProductImage(true);
            try {
                finalAvatarUrl = await uploadImage(addSelectedFile);
                setAddSelectedFile(null);
            } catch (err: any) {
                console.error('Lỗi tải ảnh đại diện lên ImgBB:', err);
                showToast(`Tải ảnh đại diện lên ImgBB thất bại: ${err.message}. Hệ thống sử dụng ảnh mặc định.`, 'warning');
                finalAvatarUrl = DEFAULT_PRODUCT_IMAGE;
            } finally {
                setIsUploadingProductImage(false);
            }
        }

        // 2. Upload Gallery
        const hasPendingGalleryUploads = addGallery.some((item) => !!item.file);
        const finalGalleryUrls: string[] = [];

        if (hasPendingGalleryUploads) {
            setIsUploadingProductImage(true);
        }

        try {
            const uploadPromises = addGallery.map(async (item) => {
                if (item.file) {
                    try {
                        return await uploadImage(item.file);
                    } catch (err: any) {
                        console.warn('Lỗi tải ảnh phụ lên ImgBB:', err);
                        return '';
                    }
                }
                if (item.url && !item.url.startsWith('blob:')) {
                    return item.url;
                }
                return '';
            });

            const uploadedUrls = await Promise.all(uploadPromises);
            for (const u of uploadedUrls) {
                if (u && u.trim().length > 0) {
                    finalGalleryUrls.push(u.trim());
                }
            }
        } catch (err: any) {
            console.error('Lỗi khi tải ảnh thư viện:', err);
        } finally {
            setIsUploadingProductImage(false);
        }

        // 3. Ghép URLs ảnh (đảm bảo không gửi link blob)
        let cleanedAvatarUrl = (finalAvatarUrl || '').trim();
        if (!cleanedAvatarUrl || cleanedAvatarUrl.startsWith('blob:')) {
            cleanedAvatarUrl = DEFAULT_PRODUCT_IMAGE;
        }
        const combinedImageUrl = [cleanedAvatarUrl, ...finalGalleryUrls].filter(Boolean).join(';');

        try {
            const finalSlug = addForm.slug.trim() || generateSlug(addForm.name);
            const brandIdNum = addForm.brandId ? Number(addForm.brandId) : null;
            const selectedCatIds = Array.from(
                new Set((addForm.categoryIds || []).map(Number).filter((id) => !Number.isNaN(id) && id > 0))
            );
            const primaryCatIdNum =
                addForm.primaryCategoryId && selectedCatIds.includes(Number(addForm.primaryCategoryId))
                    ? Number(addForm.primaryCategoryId)
                    : (selectedCatIds[0] ?? null);

            // Gọi API tạo sản phẩm với productType = 'PC'
            await adminProductService.createProduct({
                name: addForm.name.trim(),
                code: addForm.sku.trim().toUpperCase(),
                slug: finalSlug,
                price: Number(addForm.price) || 0,
                productType: 'PC',
                status: addForm.status,
                imageUrl: combinedImageUrl,
                brandId: brandIdNum,
                primaryCategoryId: primaryCatIdNum,
                categoryIds: selectedCatIds,
                specification: cleanEmptySpecsForSaving(addForm.specification),
                description: addForm.description,
                items: pcItems,
            });

            showToast(`Đã thêm mới thành công cấu hình PC "${addForm.name}"`, 'success');
            setIsAddModalOpen(false);

            // Reset Add Form
            const defaultSpecs = getSpecTemplateForCategory('PC').defaultSpecsJson;
            const resetCat = pcCategories[0];

            setAddForm({
                name: '',
                sku: '',
                slug: '',
                brandId: '',
                categoryIds: resetCat ? [resetCat.id] : [],
                primaryCategoryId: resetCat?.id ?? null,
                productType: 'PC',
                price: 15000000,
                status: 'ACTIVE',
                specification: defaultSpecs,
                description: '',
                image: DEFAULT_PRODUCT_IMAGE,
            });
            setAddSelectedFile(null);
            setAddGallery([]);
            setActiveAddTab('basic');

            loadProducts(true);
        } catch (err: any) {
            showToast(`Thêm cấu hình PC thất bại: ${err.message}`, 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleCopy = (text: string, label: string) => {
        navigator.clipboard.writeText(text);
        showToast(`Đã sao chép ${label}: ${text}`, 'info');
    };

    // Helper: Extract short key component summary (CPU / VGA / RAM) for table row
    const getKeySpecsSummary = (specJson: string): string => {
        try {
            if (!specJson || !specJson.trim()) return '';
            const parsed = JSON.parse(specJson);
            if (!Array.isArray(parsed)) return '';
            const priorityKeys = ['CPU', 'VGA', 'RAM'];
            const parts: string[] = [];
            for (const pk of priorityKeys) {
                const found = parsed.find(
                    (it: any) => String(it.key || '').toUpperCase().includes(pk) && (it.name || it.value)
                );
                if (found) {
                    const label = String(found.name || found.value || '').trim();
                    if (label) parts.push(label);
                }
            }
            return parts.join(' · ');
        } catch {
            return '';
        }
    };

    // Helper: Restrained Status Indicator (small dot + neutral text)
    const renderStatusIndicator = (status: BackendProductStatus) => {
        const isAct = status === 'ACTIVE';
        const isOut = status === 'OUT_OF_STOCK';
        return (
            <span className={`inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap ${isAct || isOut ? 'text-slate-700' : 'text-slate-500'}`}>
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isAct ? 'bg-emerald-500' : isOut ? 'bg-amber-500' : 'bg-slate-400'}`} />
                {isAct ? 'Đang bán' : isOut ? 'Hết hàng' : 'Tạm ẩn'}
            </span>
        );
    };

    // Columns Definition for AdminTable
    const columns: Column<AdminProductItem>[] = [
        {
            key: 'product',
            header: 'Cấu hình PC',
            align: 'left',
            render: (p: AdminProductItem) => {
                const keySummary = getKeySpecsSummary(p.specification);
                return (
                    <div className="flex items-center gap-3 min-w-[260px] max-w-[360px]">
                        <div className="w-10 h-10 aspect-square rounded-md bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center p-0.5">
                            <img
                                src={p.image}
                                alt={p.name}
                                className="w-full h-full object-contain"
                                onError={(e) => {
                                    (e.target as HTMLImageElement).src = DEFAULT_PRODUCT_IMAGE;
                                }}
                            />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="font-medium text-slate-900 text-[13px] leading-snug truncate" title={p.name}>
                                {p.name}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 min-w-0">
                                <span
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleCopy(p.sku, 'Mã cấu hình');
                                    }}
                                    className="font-mono tabular-nums text-slate-500 hover:text-blue-600 cursor-pointer transition-colors shrink-0"
                                    title="Nhấn để sao chép SKU"
                                >
                                    {p.sku}
                                </span>
                                {keySummary ? (
                                    <>
                                        <span className="text-slate-300 shrink-0">·</span>
                                        <span className="truncate" title={keySummary}>
                                            {keySummary}
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <span className="text-slate-300 shrink-0">·</span>
                                        <span className="truncate">{p.brand}</span>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                );
            },
        },
        {
            key: 'category',
            header: 'Danh mục',
            align: 'left',
            render: (p: AdminProductItem) => (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                    {p.category}
                </span>
            ),
        },
        {
            key: 'specsSummary',
            header: 'Linh kiện',
            align: 'right',
            render: (p: AdminProductItem) => {
                const pcItems = extractPcItemsFromSpecs(p.specification);
                const count = pcItems.length > 0 ? pcItems.length : (p.items?.length || 0);

                return (
                    <span className={`text-xs font-medium tabular-nums whitespace-nowrap ${count > 0 ? 'text-slate-800' : 'text-slate-400'}`}>
                        {count > 0 ? `${count} món` : '0'}
                    </span>
                );
            },
        },
        {
            key: 'price',
            header: 'Tổng giá trị',
            align: 'right',
            render: (p: AdminProductItem) => (
                <span className="font-semibold text-slate-900 text-[13px] tabular-nums whitespace-nowrap">
                    {formatVND(p.price)}
                </span>
            ),
        },
        {
            key: 'status',
            header: 'Trạng thái',
            align: 'left',
            render: (p: AdminProductItem) => renderStatusIndicator(p.status),
        },
        {
            key: 'createdAt',
            header: 'Ngày tạo',
            align: 'right',
            render: (p: AdminProductItem) => (
                <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {p.createdAt}
                </span>
            ),
        },
        {
            key: 'actions',
            header: 'Thao tác',
            align: 'right',
            render: (p: AdminProductItem) => (
                <AdminActionDropdown
                    onView={() => {
                        setSelectedProduct(p);
                        setActiveDetailTab('overview');
                        setIsDetailModalOpen(true);
                    }}
                    viewLabel="Xem chi tiết cấu hình"
                    onEdit={() => handleOpenEditModal(p)}
                    editLabel="Chỉnh sửa cấu hình"
                    moreActions={[
                        {
                            key: 'toggle-status',
                            label: p.status === 'ACTIVE' ? 'Tạm ẩn cấu hình' : 'Mở bán cấu hình',
                            description:
                                p.status === 'ACTIVE'
                                    ? 'Ngừng hiển thị cấu hình trên cửa hàng'
                                    : 'Hiển thị lại cấu hình PC',
                            icon: p.status === 'ACTIVE' ? EyeOff : Eye,
                            variant: p.status === 'ACTIVE' ? 'warning' : 'success',
                            onClick: () => handleToggleStatus(p),
                        },
                    ]}
                    onDelete={() => handleDeleteProduct(p)}
                    deleteLabel="Xóa cấu hình PC"
                    deleteDescription="Xóa cấu hình PC khỏi hệ thống"
                />
            ),
        },
    ];

    // Modal Tabs Definition (đồng bộ với Thêm/Sửa sản phẩm, tab cuối là Linh kiện cấu hình)
    const modalTabs: ModalTab[] = [
        { id: 'basic', label: 'Thông tin cơ bản', icon: Package },
        { id: 'media', label: 'Hình ảnh', icon: ImageIcon },
        { id: 'description', label: 'Mô tả cấu hình', icon: FileText },
        { id: 'specs', label: 'Linh kiện cấu hình', icon: Cpu },
    ];

    const detailTabs: ModalTab[] = [
        { id: 'overview', label: 'Tổng quan cấu hình', icon: Eye },
        { id: 'components', label: 'Danh sách linh kiện PC', icon: Cpu },
        { id: 'gallery', label: 'Thư viện ảnh', icon: ImageIcon },
        { id: 'description', label: 'Bài viết mô tả', icon: Layers },
    ];

    const handleOpenAddModal = () => {
        const defaultSpecs = getSpecTemplateForCategory('PC').defaultSpecsJson;
        const defaultCat = pcCategories[0];

        setAddForm({
            name: '',
            sku: `PC-${Date.now().toString(36).slice(-5).toUpperCase()}`,
            slug: '',
            brandId: '',
            categoryIds: defaultCat ? [defaultCat.id] : [],
            primaryCategoryId: defaultCat?.id ?? null,
            productType: 'PC',
            price: 15000000,
            status: 'ACTIVE',
            specification: defaultSpecs,
            description: '',
            image: DEFAULT_PRODUCT_IMAGE,
        });
        setAddSelectedFile(null);
        setAddGallery([]);
        setActiveAddTab('basic');
        addValidation.resetErrors();
        setIsAddModalOpen(true);
    };

    return (
        <div className="w-full space-y-4 min-w-0 font-sans">
            {/* Compact Page Header (Borderless) */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                    <div className="flex items-baseline gap-2.5">
                        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight truncate">
                            Quản lý cấu hình PC
                        </h1>
                        <span className="text-xs font-medium text-slate-500 tabular-nums shrink-0">
                            {totalElements} cấu hình
                        </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                        Quản lý cấu hình máy bộ, PC đồng bộ và danh sách linh kiện thành phần
                    </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => loadProducts(true)}
                        disabled={isRefreshing}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
                        title="Tải lại dữ liệu"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`} />
                        <span className="hidden sm:inline">Làm mới</span>
                    </button>
                    <button
                        type="button"
                        onClick={handleExportCSV}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
                    >
                        <Download className="w-3.5 h-3.5 text-slate-500" />
                        <span className="hidden sm:inline">Xuất Excel</span>
                    </button>
                </div>
            </div>

            {/* ERROR ALERT */}
            {error && (
                <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                        <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                        <span className="truncate">{error}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => loadProducts()}
                        className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium transition-colors shrink-0 cursor-pointer"
                    >
                        Thử lại
                    </button>
                </div>
            )}

            {/* Unified Toolbar: Search + Filter (Brand, PC Category, Status) + Add PC Config */}
            <AdminFilter
                fields={filterFields}
                searchQuery={searchQuery}
                values={filters}
                onSearch={(val) => {
                    setSearchQuery(val);
                    setCurrentPage(1);
                }}
                onFilterChange={handleFilterChange}
                onReset={handleClearFilters}
                searchPlaceholder="Tìm theo tên cấu hình PC, mã SKU hoặc đường dẫn slug..."
                actions={
                    <button
                        type="button"
                        onClick={handleOpenAddModal}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-md bg-blue-600 text-white text-xs font-semibold border border-blue-600 hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
                    >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Thêm cấu hình PC</span>
                    </button>
                }
            />

            {/* TABLE (Single Border-First Frame, No Card-in-Card) */}
            <AdminTable
                columns={columns}
                data={products}
                loading={loading}
                rowKey="id"
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={totalElements}
                pageSize={pageSize}
                pageSizeOptions={[10, 15, 20]}
                onPageChange={(page: number) => setCurrentPage(page)}
                onPageSizeChange={(newSize: number) => {
                    setPageSize(newSize);
                    setCurrentPage(1);
                }}
                onRowClick={(item: AdminProductItem) => {
                    setSelectedProduct(item);
                    setActiveDetailTab('overview');
                    setIsDetailModalOpen(true);
                }}
                itemUnitName="cấu hình PC"
                emptyText="Không tìm thấy cấu hình PC nào phù hợp với bộ lọc."
            />

            {/* ========================================================================= */}
            {/* ADD PC CONFIG MODAL                                                       */}
            {/* ========================================================================= */}
            <AdminModal
                isOpen={isAddModalOpen}
                onClose={() => !isSubmitting && setIsAddModalOpen(false)}
                title="Thêm mới cấu hình PC"
                size="2xl"
                tabs={modalTabs}
                activeTab={activeAddTab}
                onTabChange={setActiveAddTab}
                formRef={addFormRef}
                onSubmit={handleAddSubmit}
                footer={
                    <AdminModalFooter
                        onCancel={() => setIsAddModalOpen(false)}
                        onSubmit={() => {}}
                        submitType="submit"
                        cancelText="Hủy"
                        isSubmitting={isSubmitting || isUploadingProductImage}
                        submittingText={isUploadingProductImage ? 'Đang tải ảnh lên...' : 'Đang thêm...'}
                        submitText="Thêm"
                    />
                }
            >
                <div className="space-y-5">
                    {/* TAB 1: THÔNG TIN CƠ BẢN */}
                    {activeAddTab === 'basic' && (
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                            {/* Row 1: Tên cấu hình PC */}
                            <AdminInput
                                containerClassName="md:col-span-12"
                                label="Tên cấu hình PC"
                                required
                                placeholder="Ví dụ: PC Gaming MSI Intel Core i5 14400F / RTX 4060 8GB / 16GB DDR5"
                                value={addForm.name}
                                error={addValidation.errors.name}
                                onBlur={() => addValidation.handleBlur('name', addForm)}
                                onChange={(e) => {
                                    const newName = e.target.value;
                                    const nextSlug = generateSlug(newName);
                                    addValidation.clearFieldError('name');
                                    if (nextSlug) addValidation.clearFieldError('slug');
                                    setAddForm((prev) => ({
                                        ...prev,
                                        name: newName,
                                        slug: nextSlug,
                                    }));
                                }}
                            />

                            {/* Row 2: Đường dẫn tĩnh + Mã SKU */}
                            <AdminInput
                                containerClassName="md:col-span-7"
                                label="Đường dẫn tĩnh"
                                required
                                action={
                                    <AdminButton
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        icon={RefreshCw}
                                        onClick={() => {
                                            const nextSlug = generateSlug(addForm.name);
                                            if (nextSlug) addValidation.clearFieldError('slug');
                                            setAddForm((prev) => ({ ...prev, slug: nextSlug }));
                                        }}
                                    >
                                        Tạo lại slug
                                    </AdminButton>
                                }
                                prefixText="/pc/"
                                value={addForm.slug}
                                error={addValidation.errors.slug}
                                onBlur={() => addValidation.handleBlur('slug', addForm)}
                                onChange={(e) => {
                                    addValidation.clearFieldError('slug');
                                    setAddForm({ ...addForm, slug: e.target.value });
                                }}
                                className="font-mono"
                            />

                            <AdminInput
                                containerClassName="md:col-span-5"
                                label="Mã SKU cấu hình"
                                required
                                placeholder="PC-GAMING-01"
                                value={addForm.sku}
                                error={addValidation.errors.sku}
                                onBlur={() => addValidation.handleBlur('sku', addForm)}
                                onChange={(e) => {
                                    addValidation.clearFieldError('sku');
                                    setAddForm({ ...addForm, sku: e.target.value.toUpperCase() });
                                }}
                                className="font-mono uppercase"
                            />

                            {/* Row 3: Danh mục PC + Thương hiệu */}
                            <div className="md:col-span-7">
                                <CategoryMultiSelect
                                    label="Danh mục PC"
                                    required
                                    categories={pcCategories}
                                    selectedIds={addForm.categoryIds}
                                    primaryCategoryId={addForm.primaryCategoryId}
                                    error={addValidation.errors.categoryIds}
                                    onBlur={() => addValidation.handleBlur('categoryIds', addForm)}
                                    helperText="Có thể chọn nhiều danh mục cho 1 cấu hình PC. Nhấn biểu tượng ngôi sao (★) để chọn danh mục chính."
                                    onChange={(nextIds, nextPrimaryId) => {
                                        if (nextIds.length > 0) addValidation.clearFieldError('categoryIds');
                                        setAddForm((prev) => ({
                                            ...prev,
                                            categoryIds: nextIds,
                                            primaryCategoryId: nextPrimaryId,
                                        }));
                                    }}
                                />
                            </div>

                            <AdminSelect
                                containerClassName="md:col-span-5"
                                label="Thương hiệu"
                                placeholder="Chọn thương hiệu..."
                                value={addForm.brandId}
                                onChange={(e) => setAddForm({ ...addForm, brandId: e.target.value })}
                            >
                                {brands.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name}
                                    </option>
                                ))}
                            </AdminSelect>

                            {/* Row 4: Giá bán niêm yết + Trạng thái kinh doanh */}
                            <AdminInput
                                containerClassName="md:col-span-7"
                                label="Giá bán niêm yết (VNĐ)"
                                required
                                type="number"
                                min="0"
                                step="50000"
                                suffixText="VNĐ"
                                value={addForm.price}
                                error={addValidation.errors.price}
                                onBlur={() => addValidation.handleBlur('price', addForm)}
                                onChange={(e) => {
                                    addValidation.clearFieldError('price');
                                    setAddForm({ ...addForm, price: Number(e.target.value) || 0 });
                                }}
                                helperText={`Hiển thị: ${formatVND(addForm.price)}`}
                                inputClassName="font-semibold text-slate-900 tabular-nums"
                            />

                            <AdminSelect
                                containerClassName="md:col-span-5"
                                label="Trạng thái kinh doanh"
                                required
                                value={addForm.status}
                                onChange={(e) => setAddForm({ ...addForm, status: e.target.value as BackendProductStatus })}
                            >
                                <option value="ACTIVE">Đang bán</option>
                                <option value="OUT_OF_STOCK">Hết hàng</option>
                                <option value="INACTIVE">Ngừng kinh doanh</option>
                            </AdminSelect>
                        </div>
                    )}

                    {/* TAB 2: HÌNH ẢNH */}
                    {activeAddTab === 'media' && (
                        <ProductMediaTab
                            avatarUrl={addForm.image}
                            avatarFile={addSelectedFile}
                            onAvatarUrlChange={(url) => {
                                setAddSelectedFile(null);
                                setAddForm((prev) => ({ ...prev, image: url }));
                            }}
                            onAvatarFileSelect={(file) => handleAvatarFileSelect(file, false)}
                            onAvatarReset={() => {
                                setAddSelectedFile(null);
                                setAddForm((prev) => ({ ...prev, image: DEFAULT_PRODUCT_IMAGE }));
                            }}
                            gallery={addGallery}
                            onAddGalleryFiles={(files) => handleAddGalleryFiles(files, false)}
                            onAddGalleryUrl={(url) => handleAddGalleryUrl(url, false)}
                            onRemoveGalleryItem={(id) => handleRemoveGalleryItem(id, false)}
                        />
                    )}

                    {/* TAB 3: MÔ TẢ CẤU HÌNH */}
                    {activeAddTab === 'description' && (
                        <SunEditorField
                            label="Mô tả chi tiết cấu hình PC"
                            placeholder="Nhập thông tin giới thiệu, hiệu năng chơi game, ứng dụng đồ họa, chế độ bảo hành..."
                            value={addForm.description}
                            onChange={(html) => setAddForm((prev) => ({ ...prev, description: html }))}
                        />
                    )}

                    {/* TAB 4: LINH KIỆN CẤU HÌNH (PC BUILDER SPEC FORM) */}
                    {activeAddTab === 'specs' && (
                        <DynamicSpecForm
                            value={addForm.specification}
                            error={addValidation.errors.specification}
                            onChange={(newSpec) => {
                                if (extractPcItemsFromSpecs(newSpec).length > 0) {
                                    addValidation.clearFieldError('specification');
                                }
                                setAddForm({ ...addForm, specification: newSpec });
                            }}
                            productType="PC"
                            categoryName="PC"
                            categories={categories}
                            availableProducts={availableComponentProducts}
                            onSelectComponentProduct={(slotKey, prod) => handleComponentSelectedInSpecs(slotKey, prod, false)}
                        />
                    )}
                </div>
            </AdminModal>

            {/* ========================================================================= */}
            {/* EDIT PC CONFIG MODAL                                                      */}
            {/* ========================================================================= */}
            {editForm && (
                <AdminModal
                    isOpen={isEditModalOpen}
                    onClose={() => !isSubmitting && setIsEditModalOpen(false)}
                    title={`Chỉnh sửa: ${editForm.name}`}
                    description={`ID: #${editForm.numericId} • Mã SKU: ${editForm.sku}`}
                    size="2xl"
                    tabs={modalTabs}
                    activeTab={activeEditTab}
                    onTabChange={setActiveEditTab}
                    formRef={editFormRef}
                    onSubmit={handleEditSubmit}
                    footer={
                        <AdminModalFooter
                            onCancel={() => setIsEditModalOpen(false)}
                            onSubmit={() => {}}
                            submitType="submit"
                            cancelText="Hủy"
                            isSubmitting={isSubmitting || isUploadingProductImage}
                            submittingText={isUploadingProductImage ? 'Đang tải ảnh lên...' : 'Đang lưu...'}
                            submitText="Lưu"
                            submitIcon={Check}
                        />
                    }
                >
                    <div className="space-y-5">
                        {/* TAB 1: THÔNG TIN CƠ BẢN */}
                        {activeEditTab === 'basic' && (
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                                {/* Row 1: Tên cấu hình PC */}
                                <AdminInput
                                    containerClassName="md:col-span-12"
                                    label="Tên cấu hình PC"
                                    required
                                    placeholder="Ví dụ: PC Gaming MSI Intel Core i5 14400F / RTX 4060 8GB / 16GB DDR5"
                                    value={editForm.name}
                                    error={editValidation.errors.name}
                                    onBlur={() => editValidation.handleBlur('name', editForm)}
                                    onChange={(e) => {
                                        editValidation.clearFieldError('name');
                                        setEditForm({ ...editForm, name: e.target.value });
                                    }}
                                />

                                {/* Row 2: Đường dẫn tĩnh + Mã SKU */}
                                <AdminInput
                                    containerClassName="md:col-span-7"
                                    label="Đường dẫn tĩnh"
                                    required
                                    action={
                                        <AdminButton
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            icon={RefreshCw}
                                            onClick={() => {
                                                const nextSlug = generateSlug(editForm.name);
                                                if (nextSlug) editValidation.clearFieldError('slug');
                                                setEditForm((prev) => (prev ? { ...prev, slug: nextSlug } : null));
                                            }}
                                        >
                                            Tạo lại slug
                                        </AdminButton>
                                    }
                                    prefixText="/pc/"
                                    value={editForm.slug}
                                    error={editValidation.errors.slug}
                                    onBlur={() => editValidation.handleBlur('slug', editForm)}
                                    onChange={(e) => {
                                        editValidation.clearFieldError('slug');
                                        setEditForm({ ...editForm, slug: e.target.value });
                                    }}
                                    className="font-mono"
                                />

                                <AdminInput
                                    containerClassName="md:col-span-5"
                                    label="Mã SKU cấu hình"
                                    required
                                    placeholder="PC-GAMING-01"
                                    value={editForm.sku}
                                    error={editValidation.errors.sku}
                                    onBlur={() => editValidation.handleBlur('sku', editForm)}
                                    onChange={(e) => {
                                        editValidation.clearFieldError('sku');
                                        setEditForm({ ...editForm, sku: e.target.value.toUpperCase() });
                                    }}
                                    className="font-mono uppercase"
                                />

                                {/* Row 3: Danh mục PC + Thương hiệu */}
                                <div className="md:col-span-7">
                                    <CategoryMultiSelect
                                        label="Danh mục PC"
                                        required
                                        categories={pcCategories}
                                        selectedIds={editForm.categoryIds || []}
                                        primaryCategoryId={editForm.primaryCategoryId ?? null}
                                        error={editValidation.errors.categoryIds}
                                        onBlur={() => editValidation.handleBlur('categoryIds', editForm)}
                                        helperText="Có thể chọn nhiều danh mục cho 1 cấu hình PC. Nhấn biểu tượng ngôi sao (★) để chọn danh mục chính."
                                        onChange={(nextIds, nextPrimaryId) => {
                                            if (nextIds.length > 0) editValidation.clearFieldError('categoryIds');
                                            const primaryCat = categories.find((c) => c.id === nextPrimaryId);
                                            const catName = primaryCat?.name || '';
                                            const catNames = nextIds.map(
                                                (id) => categories.find((c) => c.id === id)?.name || `Danh mục #${id}`
                                            );

                                            setEditForm((prev) => {
                                                if (!prev) return null;
                                                return {
                                                    ...prev,
                                                    categoryIds: nextIds,
                                                    primaryCategoryId: nextPrimaryId,
                                                    category: catName || 'PC Đồng bộ',
                                                    categoryNames: catNames,
                                                };
                                            });
                                        }}
                                    />
                                </div>

                                <AdminSelect
                                    containerClassName="md:col-span-5"
                                    label="Thương hiệu"
                                    placeholder="Chọn thương hiệu..."
                                    value={editForm.brandId ?? ''}
                                    onChange={(e) => setEditForm({ ...editForm, brandId: e.target.value ? Number(e.target.value) : null })}
                                >
                                    {brands.map((b) => (
                                        <option key={b.id} value={b.id}>
                                            {b.name}
                                        </option>
                                    ))}
                                </AdminSelect>

                                {/* Row 4: Giá bán niêm yết + Trạng thái kinh doanh */}
                                <AdminInput
                                    containerClassName="md:col-span-7"
                                    label="Giá bán niêm yết (VNĐ)"
                                    required
                                    type="number"
                                    min="0"
                                    step="50000"
                                    suffixText="VNĐ"
                                    value={editForm.price}
                                    error={editValidation.errors.price}
                                    onBlur={() => editValidation.handleBlur('price', editForm)}
                                    onChange={(e) => {
                                        editValidation.clearFieldError('price');
                                        setEditForm({ ...editForm, price: Number(e.target.value) || 0 });
                                    }}
                                    helperText={`Hiển thị: ${formatVND(editForm.price)}`}
                                    inputClassName="font-semibold text-slate-900 tabular-nums"
                                />

                                <AdminSelect
                                    containerClassName="md:col-span-5"
                                    label="Trạng thái kinh doanh"
                                    required
                                    value={editForm.status}
                                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value as BackendProductStatus })}
                                >
                                    <option value="ACTIVE">Đang bán</option>
                                    <option value="OUT_OF_STOCK">Hết hàng</option>
                                    <option value="INACTIVE">Ngừng kinh doanh</option>
                                </AdminSelect>
                            </div>
                        )}

                        {/* TAB 2: HÌNH ẢNH */}
                        {activeEditTab === 'media' && (
                            <ProductMediaTab
                                avatarUrl={editForm.image}
                                avatarFile={editSelectedFile}
                                onAvatarUrlChange={(url) => {
                                    setEditSelectedFile(null);
                                    setEditForm((prev) => (prev ? { ...prev, image: url } : null));
                                }}
                                onAvatarFileSelect={(file) => handleAvatarFileSelect(file, true)}
                                onAvatarReset={() => {
                                    setEditSelectedFile(null);
                                    setEditForm((prev) => (prev ? { ...prev, image: DEFAULT_PRODUCT_IMAGE } : null));
                                }}
                                gallery={editGallery}
                                onAddGalleryFiles={(files) => handleAddGalleryFiles(files, true)}
                                onAddGalleryUrl={(url) => handleAddGalleryUrl(url, true)}
                                onRemoveGalleryItem={(id) => handleRemoveGalleryItem(id, true)}
                            />
                        )}

                        {/* TAB 3: MÔ TẢ CẤU HÌNH */}
                        {activeEditTab === 'description' && (
                            <SunEditorField
                                label="Mô tả chi tiết cấu hình PC"
                                placeholder="Nhập thông tin giới thiệu, hiệu năng chơi game, ứng dụng đồ họa, chế độ bảo hành..."
                                value={editForm.description}
                                onChange={(html) => setEditForm((prev) => (prev ? { ...prev, description: html } : null))}
                            />
                        )}

                        {/* TAB 4: LINH KIỆN CẤU HÌNH (PC BUILDER SPEC FORM) */}
                        {activeEditTab === 'specs' && (
                            <DynamicSpecForm
                                value={editForm.specification}
                                onChange={(newSpec) => setEditForm({ ...editForm, specification: newSpec })}
                                productType="PC"
                                categoryName="PC"
                                categories={categories}
                                availableProducts={availableComponentProducts}
                                onSelectComponentProduct={(slotKey, prod) => handleComponentSelectedInSpecs(slotKey, prod, true)}
                            />
                        )}
                    </div>
                </AdminModal>
            )}

            {/* ========================================================================= */}
            {/* DETAIL PC CONFIG MODAL                                                    */}
            {/* ========================================================================= */}
            {selectedProduct && (
                <AdminModal
                    isOpen={isDetailModalOpen}
                    onClose={() => setIsDetailModalOpen(false)}
                    title={selectedProduct.name}
                    subtitle={`SKU: ${selectedProduct.sku} · ${selectedProduct.category}`}
                    size="2xl"
                    tabs={detailTabs}
                    activeTab={activeDetailTab}
                    onTabChange={setActiveDetailTab}
                    footer={
                        <AdminModalFooter className="justify-between">
                            <span className="text-xs text-slate-500 font-mono tabular-nums">
                                ID: #{selectedProduct.numericId} · Tạo ngày: {selectedProduct.createdAt}
                            </span>
                            <div className="flex items-center gap-2.5">
                                <AdminButton
                                    type="button"
                                    variant="secondary"
                                    onClick={() => setIsDetailModalOpen(false)}
                                >
                                    Đóng
                                </AdminButton>
                                <AdminButton
                                    type="button"
                                    variant="primary"
                                    onClick={() => {
                                        setIsDetailModalOpen(false);
                                        handleOpenEditModal(selectedProduct);
                                    }}
                                    icon={Edit}
                                >
                                    Chỉnh sửa
                                </AdminButton>
                            </div>
                        </AdminModalFooter>
                    }
                >
                    <div className="space-y-4">
                        {/* SUMMARY HEADER */}
                        <div className="flex flex-col sm:flex-row items-center gap-4 pb-4 border-b border-slate-200">
                            <div className="w-20 h-20 aspect-square rounded-md bg-white border border-slate-200 p-1.5 overflow-hidden shrink-0">
                                <img
                                    src={selectedProduct.image}
                                    alt={selectedProduct.name}
                                    className="w-full h-full object-contain"
                                    onError={(e) => {
                                        (e.target as HTMLImageElement).src = DEFAULT_PRODUCT_IMAGE;
                                    }}
                                />
                            </div>
                            <div className="space-y-1.5 text-center sm:text-left min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
                                    <span className="font-mono tabular-nums text-xs font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                        {selectedProduct.sku}
                                    </span>
                                    <span className="text-xs text-slate-600 font-medium bg-white px-2 py-0.5 rounded-md border border-slate-200">
                                        {selectedProduct.brand}
                                    </span>
                                    {renderStatusIndicator(selectedProduct.status)}
                                </div>
                                <h3 className="text-base font-semibold text-slate-900 leading-snug">
                                    {selectedProduct.name}
                                </h3>
                                <div className="flex items-baseline gap-2.5 justify-center sm:justify-start">
                                    <span className="text-lg font-semibold text-slate-900 tabular-nums">
                                        {formatVND(selectedProduct.price)}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* TAB 1: TỔNG QUAN CẤU HÌNH */}
                        {activeDetailTab === 'overview' && (
                            <dl className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50/60 p-3.5 border border-slate-200 rounded-md text-xs">
                                <div className="min-w-0">
                                    <dt className="text-[11px] font-medium text-slate-500">Danh mục PC</dt>
                                    <dd className="font-medium text-slate-900 mt-1 truncate">{selectedProduct.category}</dd>
                                </div>
                                <div className="min-w-0">
                                    <dt className="text-[11px] font-medium text-slate-500">Hãng lắp ráp</dt>
                                    <dd className="font-medium text-slate-900 mt-1 truncate">{selectedProduct.brand}</dd>
                                </div>
                                <div className="min-w-0">
                                    <dt className="text-[11px] font-medium text-slate-500">Mã SKU</dt>
                                    <dd className="font-mono font-semibold text-slate-900 mt-1 tabular-nums">{selectedProduct.sku}</dd>
                                </div>
                                <div className="min-w-0">
                                    <dt className="text-[11px] font-medium text-slate-500">Trạng thái</dt>
                                    <dd className="mt-1">{renderStatusIndicator(selectedProduct.status)}</dd>
                                </div>
                                <div className="col-span-2 min-w-0">
                                    <dt className="text-[11px] font-medium text-slate-500">Đường dẫn slug</dt>
                                    <dd className="font-mono text-slate-700 mt-1 truncate">/{selectedProduct.slug}</dd>
                                </div>
                                <div className="col-span-2 min-w-0">
                                    <dt className="text-[11px] font-medium text-slate-500">Ngày tạo</dt>
                                    <dd className="font-medium text-slate-900 mt-1 tabular-nums">{selectedProduct.createdAt}</dd>
                                </div>
                            </dl>
                        )}

                        {/* TAB 2: DANH SÁCH LINH KIỆN CẤU HÌNH (READ-ONLY VIEW) */}
                        {activeDetailTab === 'components' && (
                            <div className="space-y-4">
                                <DynamicSpecForm
                                    value={selectedProduct.specification}
                                    onChange={() => { }}
                                    productType="PC"
                                    categoryName="PC"
                                    readOnly={true}
                                    availableProducts={availableComponentProducts}
                                />
                            </div>
                        )}

                        {/* TAB 3: THƯ VIỆN HÌNH ẢNH */}
                        {activeDetailTab === 'gallery' && (
                            <div>
                                {selectedProduct.gallery.length === 0 ? (
                                    <div className="p-6 text-center border border-dashed border-slate-200 rounded-md bg-slate-50/50">
                                        <ImageIcon className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                                        <p className="text-xs text-slate-500">Chưa có ảnh phụ nào cho cấu hình này</p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                        {selectedProduct.gallery.map((url, idx) => (
                                            <div
                                                key={idx}
                                                className="aspect-square rounded-md bg-white border border-slate-200 overflow-hidden p-1"
                                            >
                                                <img
                                                    src={url}
                                                    alt={`Gallery ${idx}`}
                                                    className="w-full h-full object-contain"
                                                    onError={(e) => {
                                                        (e.target as HTMLImageElement).src = DEFAULT_PRODUCT_IMAGE;
                                                    }}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* TAB 4: MÔ TẢ CHI TIẾT */}
                        {activeDetailTab === 'description' && (
                            <div>
                                {selectedProduct.description && selectedProduct.description.trim() ? (
                                    /<[a-z][\s\S]*>/i.test(selectedProduct.description) ? (
                                        <div
                                            className="sun-editor-editable text-sm text-slate-700 leading-relaxed bg-slate-50/70 p-4 rounded-md border border-slate-200"
                                            dangerouslySetInnerHTML={{ __html: sanitizeHtml(selectedProduct.description) }}
                                        />
                                    ) : (
                                        <p className="text-sm text-slate-700 leading-relaxed bg-slate-50/70 p-4 rounded-md border border-slate-200 whitespace-pre-wrap">
                                            {selectedProduct.description}
                                        </p>
                                    )
                                ) : (
                                    <p className="text-sm text-slate-400 italic bg-slate-50/70 p-4 rounded-md border border-slate-200">
                                        Chưa có thông tin mô tả chi tiết.
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                </AdminModal>
            )}

            <ConfirmModal {...confirmModalProps} />
        </div>
    );
}
