import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '../../../components/storePage/builder/modal';
import ItemDrive from '../../../components/storePage/builder/itemDrive';
import BuilderRecommendations from '../../../components/storePage/builder/builderRecommendations';
import {
    AlertTriangle,
    CheckCircle2,
    Cpu,
    Image,
    Loader2,
    Printer,
    RefreshCw,
    RotateCcw,
    Sheet,
    ShoppingCart,
    Zap,
} from 'lucide-react';
import type { BuilderProduct } from '../../../types/builder';
import {
    fetchApiBuilderProducts,
    fetchBuilderProductsBySlot,
} from '../../../utils/pcBuilderApiAdapter';
import { useCart } from '../../../context/CartContext';
import type { Product } from '../../../types/product';
import {
    calculateRecommendedPsu,
    calculateTotalTdp,
    validatePcBuild,
    getMaxProductQuantity,
    getMaxRamQuantity,
} from '../../../utils/pcBuilderValidator';
import { exportBuildConfigurationPng } from '../../../utils/pcBuilderExportImage';
import builderBanner1 from '../../../assets/images/builderbanner/1.jpg';
import builderBanner2 from '../../../assets/images/builderbanner/2.jpg';

const driveItems: Array<{
    index: number;
    title: string;
    description: string;
    specialOffer?: string;
}> = [
    { index: 1, title: 'CPU - Bộ Vi Xử Lý', description: 'Chọn CPU - Bộ Vi Xử Lý' },
    { index: 2, title: 'Main - Bo Mạch Chủ', description: 'Chọn Main - Bo Mạch Chủ' },
    { index: 3, title: 'RAM - Bộ Nhớ Trong', description: 'Chọn RAM - Bộ Nhớ Trong' },
    { index: 4, title: 'VGA - Card Màn Hình', description: 'Chọn VGA - Card Màn Hình' },
    { index: 5, title: 'SSD - Ổ Cứng SSD', description: 'Chọn SSD - Ổ Cứng SSD' },
    { index: 6, title: 'HDD - Ổ Cứng HDD', description: 'Chọn HDD - Ổ Cứng HDD' },
    { index: 7, title: 'PSU - Nguồn Máy Tính', description: 'Chọn PSU - Nguồn Máy Tính' },
    { index: 8, title: 'Tản Nhiệt CPU', description: 'Chọn Tản Nhiệt CPU' },
    { index: 9, title: 'Case - Vỏ Máy Tính', description: 'Chọn Case - Vỏ Máy Tính' },
    { index: 10, title: 'Fan Tản nhiệt', description: 'Chọn Fan Tản nhiệt' },
];

type SelectedSlotMap = Record<number, { product: BuilderProduct; quantity: number }>;
type ConfigsMap = Record<number, SelectedSlotMap>;

const STORAGE_CONFIGS_KEY = 'pcstore_builder_configs_v1';
const STORAGE_ACTIVE_CONFIG_KEY = 'pcstore_builder_active_config_v1';
const CONFIG_IDS = [1, 2, 3, 4, 5] as const;

function createEmptyConfigs(): ConfigsMap {
    return { 1: {}, 2: {}, 3: {}, 4: {}, 5: {} };
}

function loadStoredConfigs(): ConfigsMap {
    const fallback = createEmptyConfigs();
    try {
        const raw = localStorage.getItem(STORAGE_CONFIGS_KEY);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object') return fallback;

        const record = parsed as Record<string, unknown>;
        const hydrated: ConfigsMap = createEmptyConfigs();

        for (const id of CONFIG_IDS) {
            const slotGroup = record[String(id)];
            if (slotGroup && typeof slotGroup === 'object') {
                const validSlots: SelectedSlotMap = {};
                for (const [slotKey, entry] of Object.entries(slotGroup as Record<string, unknown>)) {
                    const slotNum = Number(slotKey);
                    if (
                        Number.isInteger(slotNum) &&
                        slotNum >= 1 &&
                        slotNum <= 10 &&
                        entry &&
                        typeof entry === 'object'
                    ) {
                        const typedEntry = entry as { product?: BuilderProduct; quantity?: number };
                        if (
                            typedEntry.product &&
                            typeof typedEntry.product.id === 'string' &&
                            /^\d+$/.test(typedEntry.product.id) &&
                            typeof typedEntry.product.price === 'number'
                        ) {
                            const qty =
                                typeof typedEntry.quantity === 'number' && typedEntry.quantity >= 1
                                    ? Math.floor(typedEntry.quantity)
                                    : 1;
                            validSlots[slotNum] = {
                                product: typedEntry.product,
                                quantity: qty,
                            };
                        }
                    }
                }
                hydrated[id] = validSlots;
            }
        }

        return hydrated;
    } catch {
        return fallback;
    }
}

function loadStoredActiveConfigId(): number {
    try {
        const raw = localStorage.getItem(STORAGE_ACTIVE_CONFIG_KEY);
        if (!raw) return 1;
        const parsed = Number(JSON.parse(raw));
        if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 5) {
            return parsed;
        }
        return 1;
    } catch {
        return 1;
    }
}

export const BuildPc: React.FC = () => {
    const navigate = useNavigate();
    const { addToCart } = useCart();

    // Toast state
    const [toast, setToast] = useState<{
        show: boolean;
        message: string;
        type: 'success' | 'warning' | 'error';
        loading?: boolean;
    }>({
        show: false,
        message: '',
        type: 'success',
        loading: false,
    });
    const toastTimerRef = useRef<number | null>(null);

    const showToast = useCallback(
        (message: string, type: 'success' | 'warning' | 'error' = 'success', loading = false) => {
            if (toastTimerRef.current !== null) {
                window.clearTimeout(toastTimerRef.current);
            }
            setToast({ show: true, message, type, loading });
            toastTimerRef.current = window.setTimeout(() => {
                setToast((prev) => ({ ...prev, show: false }));
                toastTimerRef.current = null;
            }, 3200);
        },
        []
    );

    useEffect(() => {
        return () => {
            if (toastTimerRef.current !== null) {
                window.clearTimeout(toastTimerRef.current);
            }
        };
    }, []);

    // Multi-configuration slots (Configs 1 to 5) persisted in localStorage
    const [configs, setConfigs] = useState<ConfigsMap>(() => loadStoredConfigs());
    const [activeConfigId, setActiveConfigId] = useState<number>(() => loadStoredActiveConfigId());

    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_CONFIGS_KEY, JSON.stringify(configs));
        } catch {
            // Ignore storage quota / private mode errors
        }
    }, [configs]);

    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_ACTIVE_CONFIG_KEY, JSON.stringify(activeConfigId));
        } catch {
            // Ignore storage quota / private mode errors
        }
    }, [activeConfigId]);

    const selectedItems = configs[activeConfigId] || {};
    const selectedCount = Object.keys(selectedItems).length;

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);

    // API builder products state
    const [builderProducts, setBuilderProducts] = useState<BuilderProduct[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [isSlotLoading, setIsSlotLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [isExportingImage, setIsExportingImage] = useState<boolean>(false);

    const syncConfigsWithFreshProducts = useCallback((freshProducts: BuilderProduct[]) => {
        if (freshProducts.length === 0) return;
        const freshMap = new Map(freshProducts.map((p) => [p.id, p]));
        setConfigs((prev) => {
            let changed = false;
            const next: ConfigsMap = { ...prev };
            for (const configId of CONFIG_IDS) {
                const slotMap = prev[configId];
                if (!slotMap) continue;
                const updatedSlotMap: SelectedSlotMap = { ...slotMap };
                let slotChanged = false;
                for (const [slotKey, entry] of Object.entries(slotMap)) {
                    const fresh = freshMap.get(entry.product.id);
                    if (fresh) {
                        updatedSlotMap[Number(slotKey)] = {
                            ...entry,
                            product: fresh,
                        };
                        slotChanged = true;
                        changed = true;
                    }
                }
                if (slotChanged) {
                    next[configId] = updatedSlotMap;
                }
            }
            return changed ? next : prev;
        });
    }, []);

    const loadBuilderProducts = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const products = await fetchApiBuilderProducts();
            setBuilderProducts(products);
            syncConfigsWithFreshProducts(products);
        } catch (err) {
            const message =
                err instanceof Error && err.message
                    ? err.message
                    : 'Không thể tải danh sách linh kiện từ máy chủ. Vui lòng thử lại.';
            setError(message);
        } finally {
            setIsLoading(false);
        }
    }, [syncConfigsWithFreshProducts]);

    useEffect(() => {
        void loadBuilderProducts();
    }, [loadBuilderProducts]);

    const handleSwitchConfig = (configId: number) => {
        setActiveConfigId(configId);
    };

    const handleOpenModal = (slotIndex: number) => {
        setActiveSlotIndex(slotIndex);
        setIsModalOpen(true);

        const hasCachedSlotProducts = builderProducts.some((p) => p.slotIndex === slotIndex);
        if (!hasCachedSlotProducts && !isLoading) {
            setIsSlotLoading(true);
            fetchBuilderProductsBySlot(slotIndex)
                .then((slotProducts) => {
                    if (slotProducts.length > 0) {
                        setBuilderProducts((prev) => {
                            const existingIds = new Set(prev.map((p) => p.id));
                            const additions = slotProducts.filter((p) => !existingIds.has(p.id));
                            return additions.length > 0 ? [...prev, ...additions] : prev;
                        });
                        syncConfigsWithFreshProducts(slotProducts);
                    }
                })
                .catch(() => {
                    showToast('Không thể tải thêm danh sách linh kiện cho hạng mục này.', 'error');
                })
                .finally(() => {
                    setIsSlotLoading(false);
                });
        }
    };

    const handleCloseModal = () => {
        setIsModalOpen(false);
        setActiveSlotIndex(null);
    };

    const handleSelectProduct = (product: BuilderProduct) => {
        if (activeSlotIndex !== null) {
            const maxInfo = getMaxProductQuantity(product, activeSlotIndex, selectedItems);
            if (maxInfo.maxQty <= 0) {
                if (maxInfo.ramLimit !== undefined && maxInfo.ramLimit <= 0) {
                    showToast(`Không thể chọn bộ RAM này vì vượt quá số khe cắm trên Bo mạch chủ!`, 'warning');
                } else {
                    showToast(`Sản phẩm này hiện đã hết hàng!`, 'warning');
                }
                return;
            }

            setConfigs((prev) => {
                const currentConfig = { ...(prev[activeConfigId] || {}) };
                const existingQty = currentConfig[activeSlotIndex]?.quantity || 1;
                const finalQty = Math.min(existingQty, maxInfo.maxQty);

                currentConfig[activeSlotIndex] = {
                    product,
                    quantity: finalQty,
                };

                // If Mainboard changed (slotIndex === 2), auto-adjust existing RAM (slotIndex === 3)
                if (activeSlotIndex === 2 && currentConfig[3]) {
                    const ramItem = currentConfig[3];
                    const newMaxRamQty = getMaxRamQuantity(ramItem.product, product);
                    if (newMaxRamQty <= 0) {
                        delete currentConfig[3];
                        showToast(`Đã bỏ RAM khỏi cấu hình do Bo mạch chủ mới không phù hợp khe RAM!`, 'warning');
                    } else if (ramItem.quantity > newMaxRamQty) {
                        currentConfig[3] = {
                            ...ramItem,
                            quantity: newMaxRamQty,
                        };
                        showToast(
                            `Đã tự động chỉnh số lượng RAM xuống ${newMaxRamQty} bộ cho khớp khe cắm trên Bo mạch chủ!`,
                            'warning'
                        );
                    }
                }

                return {
                    ...prev,
                    [activeConfigId]: currentConfig,
                };
            });
        }
    };

    const handleUpdateQuantity = (slotIndex: number, quantity: number) => {
        setConfigs((prev) => {
            const currentConfig = prev[activeConfigId] || {};
            const targetItem = currentConfig[slotIndex];
            if (!targetItem) return prev;

            const maxInfo = getMaxProductQuantity(targetItem.product, slotIndex, currentConfig);
            let validQty = quantity;

            if (quantity > maxInfo.maxQty) {
                validQty = maxInfo.maxQty;
                if (maxInfo.ramLimit !== undefined && quantity > maxInfo.ramLimit) {
                    showToast(
                        `Số lượng RAM không được vượt quá số khe cắm trên Bo mạch chủ (Tối đa ${maxInfo.ramLimit} bộ)!`,
                        'warning'
                    );
                } else if (quantity > maxInfo.stockLimit) {
                    showToast(
                        `Số lượng không được vượt quá số lượng tồn kho (Tối đa ${maxInfo.stockLimit} sản phẩm)!`,
                        'warning'
                    );
                }
            }

            return {
                ...prev,
                [activeConfigId]: {
                    ...currentConfig,
                    [slotIndex]: {
                        ...targetItem,
                        quantity: Math.max(1, validQty),
                    },
                },
            };
        });
    };

    const handleRemoveItem = (slotIndex: number) => {
        setConfigs((prev) => {
            const currentConfig = { ...(prev[activeConfigId] || {}) };
            delete currentConfig[slotIndex];
            return {
                ...prev,
                [activeConfigId]: currentConfig,
            };
        });
    };

    const handleReset = () => {
        if (selectedCount === 0) return;
        setConfigs((prev) => ({
            ...prev,
            [activeConfigId]: {},
        }));
        showToast(`Đã làm mới Cấu hình ${activeConfigId}.`, 'success');
    };

    const totalCost = Object.values(selectedItems).reduce(
        (sum, item) => sum + item.product.price * item.quantity,
        0
    );
    const selectedProductIds = Object.values(selectedItems)
        .map((item) => Number(item.product.id))
        .filter((id) => Number.isInteger(id) && id > 0);

    // Validate hardware compatibility
    const compatibilityIssues = validatePcBuild(selectedItems);
    const totalTdp = calculateTotalTdp(selectedItems);
    const recommendedPsu = calculateRecommendedPsu(selectedItems);

    // Add active configuration items to Cart & redirect
    const handleAddToCart = () => {
        const itemsList = Object.values(selectedItems);
        if (itemsList.length === 0) {
            showToast(
                `Vui lòng chọn ít nhất 1 linh kiện trong Cấu hình ${activeConfigId} trước khi thêm vào giỏ hàng!`,
                'warning'
            );
            return;
        }

        itemsList.forEach(({ product, quantity }) => {
            const cartProduct: Product = {
                id: String(product.id),
                slug: product.slug,
                title: product.title,
                images: product.image ? [product.image] : [],
                price: `${product.price.toLocaleString('vi-VN')}đ`,
                numericPrice: product.price,
                marketPrice: product.marketPrice ? `${product.marketPrice.toLocaleString('vi-VN')}đ` : undefined,
                discountPercent: product.discountPercent,
                inStock: product.stockStatus === 'Còn hàng',
                warrantyInfo: product.warranty || '36 tháng',
                rating: 5,
                reviewCount: 0,
                viewCount: 0,
                commentCount: 0,
                purchaseCount: 0,
                promotions: [],
                specsTable: [],
            };
            addToCart(cartProduct, quantity);
        });

        showToast(
            `Đã thêm ${itemsList.length} linh kiện của Cấu hình ${activeConfigId} vào giỏ hàng! Đang chuyển hướng...`,
            'success',
            true
        );

        setTimeout(() => {
            navigate('/cart');
            window.scrollTo({ top: 0, behavior: 'instant' });
        }, 1000);
    };

    // Export Excel CSV with UTF-8 BOM
    const handleExportExcel = () => {
        const itemsList = Object.values(selectedItems);
        if (itemsList.length === 0) {
            showToast(`Chưa có linh kiện nào trong Cấu hình ${activeConfigId} để xuất Excel!`, 'warning');
            return;
        }
        let csvContent = 'data:text/csv;charset=utf-8,\uFEFF';
        csvContent += 'STT,Tên linh kiện,Mã sản phẩm,Bảo hành,Số lượng,Đơn giá (VNĐ),Thành tiền (VNĐ)\n';
        itemsList.forEach(({ product, quantity }, idx) => {
            const line = `${idx + 1},"${product.title.replace(/"/g, '""')}","${product.productCode}","${product.warranty || ''}",${quantity},${product.price},${product.price * quantity}`;
            csvContent += line + '\n';
        });
        csvContent += `,,,,,,TỔNG CỘNG: ${totalCost.toLocaleString('vi-VN')} VNĐ\n`;

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement('a');
        link.setAttribute('href', encodedUri);
        link.setAttribute('download', `PC_Builder_CauHinh_${activeConfigId}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast(`Đã tải xuống file Excel Cấu hình ${activeConfigId}.`, 'success');
    };

    // Export PNG image of active configuration table
    const handleExportImage = async () => {
        if (selectedCount === 0) {
            showToast(`Chưa có linh kiện nào trong Cấu hình ${activeConfigId} để xuất ảnh!`, 'warning');
            return;
        }

        setIsExportingImage(true);
        try {
            await exportBuildConfigurationPng({
                configId: activeConfigId,
                slots: driveItems.map((d) => ({ index: d.index, title: d.title })),
                selectedItems,
                totalCost,
                totalTdp,
                recommendedPsu,
                compatibilityIssues,
            });
            showToast(`Đã tải ảnh PNG Cấu hình ${activeConfigId} thành công.`, 'success');
        } catch {
            showToast('Không thể xuất ảnh cấu hình. Vui lòng thử lại.', 'error');
        } finally {
            setIsExportingImage(false);
        }
    };

    // Print view
    const handlePrint = () => {
        window.print();
    };

    // Group issues by slotIndex for ItemDrive mapping
    const slotIssuesMap: Record<number, string[]> = {};
    compatibilityIssues.forEach((issue) => {
        issue.affectedSlots.forEach((slot) => {
            if (!slotIssuesMap[slot]) slotIssuesMap[slot] = [];
            if (!slotIssuesMap[slot].includes(issue.message)) {
                slotIssuesMap[slot].push(issue.message);
            }
        });
    });

    const activeSlot = driveItems.find((item) => item.index === activeSlotIndex);
    const filteredProducts = activeSlotIndex
        ? builderProducts.filter((p) => p.slotIndex === activeSlotIndex)
        : [];

    return (
        <div className="builder-print-root max-w-[1250px] mx-auto px-4 py-5 space-y-4 font-sans text-slate-900">
            {/* Compact Banner Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 print:hidden">
                <div className="rounded-md border border-slate-200 bg-slate-50 overflow-hidden aspect-[4/1] sm:aspect-[4.5/1]">
                    <img
                        src={builderBanner1}
                        alt="Ưu đãi xây dựng cấu hình PC"
                        className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                    />
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 overflow-hidden aspect-[4/1] sm:aspect-[4.5/1]">
                    <img
                        src={builderBanner2}
                        alt="Linh kiện máy tính chính hãng"
                        className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                    />
                </div>
            </div>

            {/* Compact Header + Config Selector + Total Cost */}
            <section className="rounded-md border border-slate-200 bg-white p-4 space-y-3.5">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
                    <div>
                        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
                            Xây dựng cấu hình PC
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                            Chọn linh kiện theo từng hạng mục, tự động kiểm tra tương thích phần cứng và công suất nguồn.
                        </p>
                    </div>

                    <div className="flex items-baseline md:flex-col md:items-end justify-between gap-1 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                        <span className="text-xs font-medium text-slate-500">
                            Chi phí dự tính (Cấu hình {activeConfigId})
                        </span>
                        <span className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
                            {totalCost.toLocaleString('vi-VN')} đ
                        </span>
                    </div>
                </div>

                {/* Config Tabs (1–5) & Reset Action */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 print:hidden">
                    <div
                        className="flex flex-wrap items-center gap-1.5"
                        role="group"
                        aria-label="Chọn cấu hình PC"
                    >
                        {CONFIG_IDS.map((configNum) => {
                            const count = Object.keys(configs[configNum] || {}).length;
                            const isActive = activeConfigId === configNum;
                            return (
                                <button
                                    key={configNum}
                                    type="button"
                                    aria-pressed={isActive}
                                    onClick={() => handleSwitchConfig(configNum)}
                                    className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-md text-[13px] font-medium border transition-colors cursor-pointer tabular-nums ${
                                        isActive
                                            ? 'bg-slate-900 text-white border-slate-900'
                                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300'
                                    }`}
                                >
                                    <span>Cấu hình {configNum}</span>
                                    {count > 0 && (
                                        <span
                                            className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded text-[11px] font-semibold tabular-nums ${
                                                isActive
                                                    ? 'bg-white/15 text-white'
                                                    : 'bg-slate-100 text-slate-700'
                                            }`}
                                        >
                                            {count}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    <button
                        type="button"
                        onClick={handleReset}
                        disabled={selectedCount === 0}
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-slate-200 bg-white text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                        <RotateCcw size={14} />
                        <span>Làm mới</span>
                    </button>
                </div>

                {/* Power Metrics & Compatibility Status Strip */}
                {selectedCount > 0 && (
                    <div className="space-y-2 pt-1">
                        <div className="rounded-md bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs text-slate-600">
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                                <span className="inline-flex items-center gap-1.5 tabular-nums">
                                    <Cpu size={14} className="text-slate-500 shrink-0" />
                                    <span>Đã chọn:</span>
                                    <strong className="font-semibold text-slate-900">
                                        {selectedCount}/10 linh kiện
                                    </strong>
                                </span>
                                <span className="hidden sm:inline text-slate-300">|</span>
                                <span className="inline-flex items-center gap-1.5 tabular-nums">
                                    <Zap size={14} className="text-amber-600 shrink-0" />
                                    <span>Tổng TDP ước tính:</span>
                                    <strong className="font-semibold text-slate-900">{totalTdp}W</strong>
                                </span>
                                <span className="hidden sm:inline text-slate-300">|</span>
                                <span className="inline-flex items-center gap-1.5 tabular-nums">
                                    <span>Nguồn đề xuất:</span>
                                    <strong className="font-semibold text-slate-900">
                                        ≥ {recommendedPsu}W
                                    </strong>
                                </span>
                            </div>

                            {compatibilityIssues.length === 0 ? (
                                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                                    <span>Tương thích hoàn toàn</span>
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1.5 text-red-700 font-medium tabular-nums">
                                    <AlertTriangle size={15} className="text-red-600 shrink-0" />
                                    <span>{compatibilityIssues.length} lỗi tương thích</span>
                                </span>
                            )}
                        </div>

                        {compatibilityIssues.length > 0 && (
                            <div className="rounded-md bg-red-50/70 border border-red-200 px-3.5 py-2.5 text-xs text-red-800 space-y-1">
                                <ul className="space-y-1">
                                    {compatibilityIssues.map((issue) => (
                                        <li key={issue.id} className="flex items-start gap-2 leading-relaxed">
                                            <AlertTriangle
                                                size={13}
                                                className="text-red-600 shrink-0 mt-0.5"
                                            />
                                            <span>
                                                <strong className="font-semibold text-red-900">
                                                    {issue.ruleName}:
                                                </strong>{' '}
                                                {issue.message}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                )}
            </section>

            {/* API Error State */}
            {error && (
                <div
                    role="alert"
                    className="rounded-md border border-red-200 bg-red-50/70 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div className="flex items-start gap-2.5 text-sm text-red-800">
                        <AlertTriangle size={18} className="text-red-600 shrink-0 mt-0.5" />
                        <div>
                            <p className="font-semibold text-red-900">Không thể tải dữ liệu linh kiện</p>
                            <p className="text-xs text-red-700 mt-0.5">{error}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => void loadBuilderProducts()}
                        className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-md border border-red-300 bg-white hover:bg-red-50 text-xs font-semibold text-red-700 transition-colors cursor-pointer shrink-0"
                    >
                        <RefreshCw size={14} />
                        <span>Thử lại</span>
                    </button>
                </div>
            )}

            {/* 10-Slot Component List or Loading Skeleton */}
            <section
                aria-label="Danh sách 10 hạng mục linh kiện"
                className="rounded-md border border-slate-200 bg-white overflow-hidden"
            >
                {isLoading ? (
                    <div className="divide-y divide-slate-200" aria-busy="true" aria-label="Đang tải danh sách linh kiện">
                        {driveItems.map((item) => (
                            <div
                                key={item.index}
                                className="flex flex-col md:flex-row animate-pulse"
                            >
                                <div className="w-full md:w-[232px] px-4 py-3.5 md:border-r border-slate-200/80 flex items-center gap-2.5">
                                    <div className="w-6 h-6 rounded-md bg-slate-200 shrink-0" />
                                    <div className="h-4 w-36 rounded bg-slate-200" />
                                </div>
                                <div className="flex-1 px-4 py-3.5 flex items-center">
                                    <div className="h-8 w-44 rounded-md bg-slate-100 border border-slate-200/80" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div>
                        {driveItems.map((item) => {
                            const selectedProd = selectedItems[item.index]?.product;
                            const maxQty = selectedProd
                                ? getMaxProductQuantity(selectedProd, item.index, selectedItems).maxQty
                                : 99;

                            return (
                                <ItemDrive
                                    key={item.index}
                                    index={item.index}
                                    title={item.title}
                                    description={item.description}
                                    specialOffer={item.specialOffer}
                                    selectedProduct={selectedProd}
                                    quantity={selectedItems[item.index]?.quantity}
                                    maxQuantity={maxQty}
                                    issues={slotIssuesMap[item.index] || []}
                                    onOpenModal={() => handleOpenModal(item.index)}
                                    onUpdateQuantity={(qty) => handleUpdateQuantity(item.index, qty)}
                                    onRemoveItem={() => handleRemoveItem(item.index)}
                                />
                            );
                        })}
                    </div>
                )}
            </section>

            {/* Gợi ý linh kiện tương thích theo cấu hình đang chọn */}
            <BuilderRecommendations selectedProductIds={selectedProductIds} />

            {/* Bottom Summary & Action Bar */}
            <section className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-baseline justify-between lg:justify-start gap-3">
                    <span className="text-sm font-medium text-slate-600">
                        Tổng chi phí dự tính:
                    </span>
                    <span className="text-xl font-bold text-slate-900 tabular-nums tracking-tight">
                        {totalCost.toLocaleString('vi-VN')} đ
                    </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden">
                    <button
                        type="button"
                        onClick={() => void handleExportImage()}
                        disabled={isExportingImage || selectedCount === 0}
                        className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 active:translate-y-px text-slate-800 text-[13px] font-medium transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed flex-1 sm:flex-initial"
                    >
                        {isExportingImage ? (
                            <Loader2 size={15} className="animate-spin text-slate-600" />
                        ) : (
                            <Image size={15} className="text-slate-600" />
                        )}
                        <span>{isExportingImage ? 'Đang tạo ảnh...' : 'Tải ảnh cấu hình'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleExportExcel}
                        disabled={selectedCount === 0}
                        className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 active:translate-y-px text-slate-800 text-[13px] font-medium transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed flex-1 sm:flex-initial"
                    >
                        <Sheet size={15} className="text-slate-600" />
                        <span>Tải file Excel cấu hình</span>
                    </button>

                    <button
                        type="button"
                        onClick={handlePrint}
                        disabled={selectedCount === 0}
                        className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 active:translate-y-px text-slate-800 text-[13px] font-medium transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed flex-1 sm:flex-initial"
                    >
                        <Printer size={15} className="text-slate-600" />
                        <span>Xem & In</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleAddToCart}
                        disabled={selectedCount === 0}
                        className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-md bg-slate-900 hover:bg-slate-800 active:translate-y-px text-white text-[13px] font-medium transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed w-full sm:w-auto"
                    >
                        <ShoppingCart size={15} />
                        <span>Thêm vào giỏ hàng</span>
                    </button>
                </div>
            </section>

            <Modal
                isOpen={isModalOpen}
                onClose={handleCloseModal}
                categoryTitle={activeSlot ? activeSlot.description : 'Chọn linh kiện'}
                products={filteredProducts}
                isLoading={isSlotLoading}
                activeSlotIndex={activeSlotIndex}
                selectedItems={selectedItems}
                onSelectProduct={handleSelectProduct}
            />

            {/* Toast Notification Popup */}
            {toast.show && (
                <div
                    role={toast.type === 'error' ? 'alert' : 'status'}
                    className={`fixed top-4 right-4 z-[9999] w-[calc(100vw-2rem)] max-w-sm rounded-md bg-white border border-slate-200 border-l-[3px] shadow-md px-3.5 py-3 flex items-start gap-2.5 font-sans print:hidden ${
                        toast.type === 'success'
                            ? 'border-l-emerald-600'
                            : toast.type === 'warning'
                              ? 'border-l-amber-600'
                              : 'border-l-red-600'
                    }`}
                >
                    {toast.type === 'success' && (
                        <CheckCircle2 className="w-[18px] h-[18px] text-emerald-600 shrink-0 mt-0.5" />
                    )}
                    {toast.type === 'warning' && (
                        <AlertTriangle className="w-[18px] h-[18px] text-amber-600 shrink-0 mt-0.5" />
                    )}
                    {toast.type === 'error' && (
                        <AlertTriangle className="w-[18px] h-[18px] text-red-600 shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0 text-sm font-medium text-slate-900 leading-snug line-clamp-3">
                        {toast.message}
                    </div>
                    {toast.loading && (
                        <Loader2 className="w-4 h-4 text-slate-600 animate-spin shrink-0 mt-0.5" />
                    )}
                </div>
            )}
        </div>
    );
};

export default BuildPc;
