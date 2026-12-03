import { useState, useEffect } from "react";
import { CheckCircle2, Search, SlidersHorizontal, X } from "lucide-react";
import GroupFilter, { getBrandFromTitle } from "./groupFilter";
import ModalCard from "./modalCard";
import type { BuilderProduct } from "../../../types/builder";
import { getIncompatibilityReason, getProductSpecs } from "../../../utils/pcBuilderValidator";

interface ModalProps {
    isOpen: boolean;
    onClose: () => void;
    categoryTitle?: string;
    products?: BuilderProduct[];
    isLoading?: boolean;
    activeSlotIndex?: number | null;
    selectedItems?: Record<number, { product: BuilderProduct; quantity: number }>;
    onSelectProduct: (product: BuilderProduct) => void;
}

function Modal({
    isOpen,
    onClose,
    categoryTitle = "Chọn linh kiện",
    products = [],
    isLoading = false,
    activeSlotIndex = null,
    selectedItems = {},
    onSelectProduct,
}: ModalProps) {
    const [searchTerm, setSearchTerm] = useState("");
    const [sortOption, setSortOption] = useState("");
    const [onlyCompatible, setOnlyCompatible] = useState(true);

    // Filter states
    const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
    const [selectedPriceRanges, setSelectedPriceRanges] = useState<string[]>([]);
    const [selectedSpecs, setSelectedSpecs] = useState<Record<string, string[]>>({});

    // Reset filters when slot or modal opens
    useEffect(() => {
        setSelectedBrands([]);
        setSelectedPriceRanges([]);
        setSelectedSpecs({});
        setSearchTerm("");
    }, [activeSlotIndex, isOpen]);

    // Close modal on Escape key
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const handleToggleBrand = (brand: string) => {
        setSelectedBrands((prev) =>
            prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
        );
    };

    const handleTogglePriceRange = (rangeKey: string) => {
        setSelectedPriceRanges((prev) =>
            prev.includes(rangeKey) ? prev.filter((r) => r !== rangeKey) : [...prev, rangeKey]
        );
    };

    const handleToggleSpec = (specKey: string, value: string) => {
        setSelectedSpecs((prev) => {
            const current = prev[specKey] || [];
            const updated = current.includes(value)
                ? current.filter((v) => v !== value)
                : [...current, value];
            return { ...prev, [specKey]: updated };
        });
    };

    const handleResetAllFilters = () => {
        setSelectedBrands([]);
        setSelectedPriceRanges([]);
        setSelectedSpecs({});
        setSearchTerm("");
    };

    // Pre-evaluate compatibility for each product in candidate list
    const evaluatedProducts = products.map((p) => {
        const incompatibilityReason =
            activeSlotIndex !== null
                ? getIncompatibilityReason(p, activeSlotIndex, selectedItems)
                : null;
        return {
            product: p,
            incompatibilityReason,
            isCompatible: incompatibilityReason === null,
        };
    });

    // Count compatible vs total
    const compatibleCount = evaluatedProducts.filter((item) => item.isCompatible).length;
    const totalCount = products.length;

    // Filter products by search term, compatibility toggle, brands, price ranges, and specs
    const filteredProducts = evaluatedProducts.filter(({ product, isCompatible }) => {
        const matchesSearch =
            product.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
            product.productCode.toLowerCase().includes(searchTerm.toLowerCase());

        if (!matchesSearch) return false;
        if (onlyCompatible && !isCompatible) return false;

        // Brand filter
        if (selectedBrands.length > 0) {
            const productBrand = getBrandFromTitle(product.title);
            if (!selectedBrands.includes(productBrand)) return false;
        }

        // Price range filter
        if (selectedPriceRanges.length > 0) {
            const price = product.price;
            const matchesPrice = selectedPriceRanges.some((rangeKey) => {
                if (rangeKey === "under-1m") return price < 1000000;
                if (rangeKey === "1m-3m") return price >= 1000000 && price <= 3000000;
                if (rangeKey === "3m-5m") return price >= 3000000 && price <= 5000000;
                if (rangeKey === "5m-10m") return price >= 5000000 && price <= 10000000;
                if (rangeKey === "over-10m") return price > 10000000;
                return true;
            });
            if (!matchesPrice) return false;
        }

        // Spec filters (using normalized getProductSpecs so BE specs + fallbacks work consistently)
        const resolvedSpecs = getProductSpecs(product);
        for (const [specKey, selectedVals] of Object.entries(selectedSpecs)) {
            if (!selectedVals || selectedVals.length === 0) continue;

            if (specKey === "socket") {
                if (!resolvedSpecs.socket || !selectedVals.includes(resolvedSpecs.socket)) return false;
            }
            if (specKey === "ramType") {
                if (!resolvedSpecs.ramType || !selectedVals.includes(resolvedSpecs.ramType)) return false;
            }
            if (specKey === "formFactor") {
                const matchesForm =
                    (resolvedSpecs.formFactor && selectedVals.includes(resolvedSpecs.formFactor)) ||
                    Boolean(resolvedSpecs.supportedForms?.some((f) => selectedVals.includes(f)));
                if (!matchesForm) return false;
            }
            if (specKey === "coolerType") {
                if (!resolvedSpecs.coolerType || !selectedVals.includes(resolvedSpecs.coolerType)) return false;
            }
            if (specKey === "wattage") {
                const w = resolvedSpecs.wattage;
                if (!w) return false;
                const matchesW = selectedVals.some((v) => {
                    if (v === "under-550w") return w < 550;
                    if (v === "550w-750w") return w >= 550 && w <= 750;
                    if (v === "over-750w") return w > 750;
                    return true;
                });
                if (!matchesW) return false;
            }
        }

        return true;
    });

    // Sort products
    const sortedProducts = [...filteredProducts].sort((a, b) => {
        if (sortOption === "price-asc") {
            return a.product.price - b.product.price;
        } else if (sortOption === "price-desc") {
            return b.product.price - a.product.price;
        } else if (sortOption === "name-asc") {
            return a.product.title.localeCompare(b.product.title);
        }
        return 0;
    });

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={categoryTitle}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4 overflow-y-auto print:hidden"
        >
            {/* Backdrop click to close */}
            <div className="fixed inset-0" onClick={onClose} />

            {/* Modal Dialog Container */}
            <div className="relative z-10 w-full max-w-[1100px] bg-white rounded-md border border-slate-200 shadow-lg overflow-hidden max-h-[90vh] flex flex-col font-sans">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border-b border-slate-200 px-4 py-3 shrink-0">
                    <div className="flex items-center justify-between gap-3 min-w-0">
                        <h4 className="text-slate-900 font-semibold text-base sm:text-lg truncate">
                            {categoryTitle}
                        </h4>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Đóng hộp thoại"
                            className="sm:hidden inline-flex items-center justify-center w-8 h-8 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    <div className="flex items-center gap-2.5 flex-1 sm:max-w-[520px]">
                        <div className="flex-1 bg-slate-50 border border-slate-300 focus-within:border-slate-900 focus-within:bg-white rounded-md h-9 flex items-center px-3 transition-colors">
                            <Search className="text-slate-400 shrink-0 mr-2" size={16} />
                            <input
                                type="text"
                                placeholder="Tìm kiếm tên hoặc mã sản phẩm..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full text-sm text-slate-900 placeholder:text-slate-400 outline-none bg-transparent"
                            />
                            {searchTerm && (
                                <button
                                    type="button"
                                    onClick={() => setSearchTerm("")}
                                    aria-label="Xóa từ khóa"
                                    className="text-slate-400 hover:text-slate-600 ml-1 cursor-pointer"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>

                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Đóng hộp thoại"
                            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Main Content Area */}
                <div className="flex flex-1 min-h-0 overflow-hidden">
                    {/* Left Sidebar Filter */}
                    <aside className="w-[260px] bg-slate-50 border-r border-slate-200 p-3 overflow-y-auto hidden md:block shrink-0">
                        <div className="text-xs font-semibold text-slate-500 tracking-wide mb-2.5 px-0.5">
                            Bộ lọc linh kiện
                        </div>

                        {/* Smart Compatibility Filter Switch */}
                        <div className="bg-white p-3 border border-slate-200 rounded-md mb-3">
                            <label className="flex items-center justify-between gap-2 cursor-pointer">
                                <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                                    Chỉ hiện tương thích
                                </span>
                                <input
                                    type="checkbox"
                                    checked={onlyCompatible}
                                    onChange={(e) => setOnlyCompatible(e.target.checked)}
                                    className="w-4 h-4 accent-slate-900 cursor-pointer rounded"
                                />
                            </label>
                            <div className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                                Phù hợp {compatibleCount}/{totalCount} sản phẩm
                            </div>
                        </div>

                        <GroupFilter
                            products={products}
                            activeSlotIndex={activeSlotIndex}
                            selectedBrands={selectedBrands}
                            onToggleBrand={handleToggleBrand}
                            selectedPriceRanges={selectedPriceRanges}
                            onTogglePriceRange={handleTogglePriceRange}
                            selectedSpecs={selectedSpecs}
                            onToggleSpec={handleToggleSpec}
                            onResetAll={handleResetAllFilters}
                        />
                    </aside>

                    {/* Right Product List Area */}
                    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-white">
                        {/* Sort & Count Bar */}
                        <div className="flex flex-wrap items-center justify-between px-4 bg-slate-50/70 py-2.5 border-b border-slate-200 shrink-0 gap-2">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <div className="flex items-center gap-2">
                                    <label
                                        htmlFor="builder-modal-sort"
                                        className="text-xs font-medium text-slate-600"
                                    >
                                        Sắp xếp:
                                    </label>
                                    <select
                                        name="select-sort"
                                        id="builder-modal-sort"
                                        value={sortOption}
                                        onChange={(e) => setSortOption(e.target.value)}
                                        className="h-8 px-2.5 border border-slate-300 rounded-md text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-slate-900 cursor-pointer"
                                    >
                                        <option value="">Mặc định</option>
                                        <option value="price-asc">Giá tăng dần</option>
                                        <option value="price-desc">Giá giảm dần</option>
                                        <option value="name-asc">Tên A–Z</option>
                                    </select>
                                </div>

                                <button
                                    type="button"
                                    aria-pressed={onlyCompatible}
                                    onClick={() => setOnlyCompatible(!onlyCompatible)}
                                    className={`md:hidden text-xs font-medium px-2.5 h-8 rounded-md border flex items-center gap-1.5 cursor-pointer transition-colors tabular-nums ${
                                        onlyCompatible
                                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                            : "bg-white text-slate-700 border-slate-300"
                                    }`}
                                >
                                    <SlidersHorizontal size={13} />
                                    Tương thích ({compatibleCount})
                                </button>
                            </div>
                            <div className="text-xs text-slate-500 font-medium tabular-nums">
                                Hiển thị {sortedProducts.length} sản phẩm
                            </div>
                        </div>

                        {/* Product List Scrollable */}
                        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
                            {isLoading ? (
                                <div className="divide-y divide-slate-200" aria-busy="true">
                                    {[1, 2, 3, 4].map((n) => (
                                        <div key={n} className="flex items-center gap-4 p-4 animate-pulse">
                                            <div className="w-20 h-20 rounded-md bg-slate-200 shrink-0" />
                                            <div className="flex-1 space-y-2">
                                                <div className="h-4 w-3/4 rounded bg-slate-200" />
                                                <div className="h-3 w-1/2 rounded bg-slate-100" />
                                                <div className="h-4 w-28 rounded bg-slate-200" />
                                            </div>
                                            <div className="h-9 w-28 rounded-md bg-slate-200 shrink-0" />
                                        </div>
                                    ))}
                                </div>
                            ) : sortedProducts.length > 0 ? (
                                sortedProducts.map(({ product, incompatibilityReason }) => (
                                    <ModalCard
                                        key={product.id}
                                        product={product}
                                        incompatibilityReason={incompatibilityReason}
                                        onSelect={() => {
                                            onSelectProduct(product);
                                            onClose();
                                        }}
                                    />
                                ))
                            ) : (
                                <div className="p-10 text-center text-slate-500 text-sm space-y-2.5">
                                    <p>
                                        {totalCount === 0
                                            ? "Chưa có sản phẩm nào trong hạng mục này từ hệ thống."
                                            : "Không tìm thấy sản phẩm phù hợp với bộ lọc hiện tại."}
                                    </p>
                                    {onlyCompatible && totalCount > 0 && compatibleCount === 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setOnlyCompatible(false)}
                                            className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 px-3 py-1.5 cursor-pointer transition-colors tabular-nums"
                                        >
                                            Hiển thị tất cả ({totalCount} sản phẩm)
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default Modal;
