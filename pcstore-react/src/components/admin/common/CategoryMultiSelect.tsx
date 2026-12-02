import React, { useState, useRef, useMemo, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, Star, X } from 'lucide-react';
import { FormField, getFieldBorderClass } from '../../common/FormField';

export interface CategoryOptionItem {
    id: number;
    name: string;
}

export interface CategoryMultiSelectProps {
    id?: string;
    label?: React.ReactNode;
    required?: boolean;
    categories: CategoryOptionItem[];
    selectedIds: number[];
    primaryCategoryId: number | null;
    onChange: (nextCategoryIds: number[], nextPrimaryCategoryId: number | null) => void;
    onBlur?: () => void;
    placeholder?: string;
    hint?: string;
    helperText?: string;
    error?: string;
    disabled?: boolean;
    className?: string;
}

export const CategoryMultiSelect: React.FC<CategoryMultiSelectProps> = ({
    id,
    label,
    required = false,
    categories,
    selectedIds,
    primaryCategoryId,
    onChange,
    onBlur,
    placeholder = 'Chọn một hoặc nhiều danh mục',
    hint,
    helperText,
    error,
    disabled = false,
    className = '',
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [position, setPosition] = useState<{
        top?: number;
        bottom?: number;
        left: number;
        width: number;
        maxHeight: number;
    } | null>(null);

    const triggerRef = useRef<HTMLDivElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const wasOpenRef = useRef(false);

    const normalizedSelectedIds = useMemo(
        () => Array.from(new Set(selectedIds.map(Number).filter((catId) => !Number.isNaN(catId) && catId > 0))),
        [selectedIds]
    );

    const effectivePrimaryId = useMemo(() => {
        if (primaryCategoryId && normalizedSelectedIds.includes(Number(primaryCategoryId))) {
            return Number(primaryCategoryId);
        }
        return normalizedSelectedIds[0] ?? null;
    }, [primaryCategoryId, normalizedSelectedIds]);

    const filteredCategories = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return categories;
        return categories.filter((c) => c.name.toLowerCase().includes(q));
    }, [categories, searchQuery]);

    const updatePosition = useCallback(() => {
        const triggerEl = triggerRef.current;
        if (!triggerEl) return;

        const rect = triggerEl.getBoundingClientRect();
        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;
        const spaceBelow = viewportHeight - rect.bottom;
        const spaceAbove = rect.top;
        const estimatedHeight = 280;
        const placement = spaceBelow < estimatedHeight && spaceAbove > spaceBelow ? 'top' : 'bottom';
        const width = Math.max(rect.width, 240);
        const left = Math.min(Math.max(8, rect.left), Math.max(8, viewportWidth - width - 8));

        if (placement === 'bottom') {
            setPosition({
                top: rect.bottom + 6,
                left,
                width,
                maxHeight: Math.min(280, Math.max(150, spaceBelow - 16)),
            });
        } else {
            setPosition({
                bottom: viewportHeight - rect.top + 6,
                left,
                width,
                maxHeight: Math.min(280, Math.max(150, spaceAbove - 16)),
            });
        }
    }, []);

    useEffect(() => {
        if (isOpen) {
            wasOpenRef.current = true;
            setSearchQuery('');
            updatePosition();
            requestAnimationFrame(() => {
                searchInputRef.current?.focus();
            });
        } else {
            setPosition(null);
            if (wasOpenRef.current) {
                wasOpenRef.current = false;
                onBlur?.();
            }
        }
    }, [isOpen, updatePosition, onBlur]);

    useEffect(() => {
        if (!isOpen) return;
        const handleScrollOrResize = () => updatePosition();
        window.addEventListener('resize', handleScrollOrResize);
        window.addEventListener('scroll', handleScrollOrResize, true);
        return () => {
            window.removeEventListener('resize', handleScrollOrResize);
            window.removeEventListener('scroll', handleScrollOrResize, true);
        };
    }, [isOpen, updatePosition]);

    useEffect(() => {
        if (!isOpen) return;
        const handleMouseDown = (event: MouseEvent) => {
            const target = event.target as Node;
            if (
                triggerRef.current &&
                !triggerRef.current.contains(target) &&
                menuRef.current &&
                !menuRef.current.contains(target)
            ) {
                setIsOpen(false);
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                event.stopImmediatePropagation();
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleMouseDown);
        window.addEventListener('keydown', handleKeyDown, true);
        return () => {
            document.removeEventListener('mousedown', handleMouseDown);
            window.removeEventListener('keydown', handleKeyDown, true);
        };
    }, [isOpen]);

    const handleToggleCategory = (catId: number) => {
        if (normalizedSelectedIds.includes(catId)) {
            const nextIds = normalizedSelectedIds.filter((existingId) => existingId !== catId);
            const nextPrimary = effectivePrimaryId === catId ? (nextIds[0] ?? null) : effectivePrimaryId;
            onChange(nextIds, nextPrimary);
        } else {
            const nextIds = [...normalizedSelectedIds, catId];
            const nextPrimary = effectivePrimaryId ?? catId;
            onChange(nextIds, nextPrimary);
        }
    };

    const handleSetPrimary = (catId: number, e: React.MouseEvent) => {
        e.stopPropagation();
        const nextIds = normalizedSelectedIds.includes(catId)
            ? normalizedSelectedIds
            : [...normalizedSelectedIds, catId];
        onChange(nextIds, catId);
    };

    const handleRemoveChip = (catId: number, e: React.MouseEvent) => {
        e.stopPropagation();
        const nextIds = normalizedSelectedIds.filter((existingId) => existingId !== catId);
        const nextPrimary = effectivePrimaryId === catId ? (nextIds[0] ?? null) : effectivePrimaryId;
        onChange(nextIds, nextPrimary);
    };

    const handleClearAll = (e: React.MouseEvent) => {
        e.stopPropagation();
        onChange([], null);
    };

    const hasError = Boolean(error);
    const controlId = id || (typeof label === 'string' ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

    return (
        <FormField
            label={label}
            required={required}
            htmlFor={controlId}
            error={error}
            hint={hint ?? helperText}
            className={className}
            action={
                normalizedSelectedIds.length > 0 ? (
                    <span className="text-xs font-medium text-blue-600 tabular-nums">
                        Đã chọn {normalizedSelectedIds.length} danh mục
                    </span>
                ) : undefined
            }
        >
            <div
                ref={triggerRef}
                id={controlId}
                role="button"
                tabIndex={disabled ? -1 : 0}
                aria-expanded={isOpen}
                aria-invalid={hasError}
                onClick={() => !disabled && setIsOpen((prev) => !prev)}
                onBlur={(e) => {
                    if (!isOpen && !triggerRef.current?.contains(e.relatedTarget as Node)) {
                        onBlur?.();
                    }
                }}
                onKeyDown={(e) => {
                    if (disabled) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setIsOpen((prev) => !prev);
                    }
                }}
                className={`min-h-[38px] w-full px-3 py-1 rounded-md border bg-white font-sans flex items-center justify-between gap-2 transition-colors focus:outline-none select-none ${
                    disabled
                        ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                        : `cursor-pointer ${getFieldBorderClass(hasError, { isOpen })} ${
                              !hasError && !isOpen ? 'hover:border-slate-400' : ''
                          }`
                }`}
            >
                <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0 py-0.5">
                    {normalizedSelectedIds.length === 0 ? (
                        <span className="text-sm text-slate-400">{placeholder}</span>
                    ) : (
                        normalizedSelectedIds.map((catId) => {
                            const cat = categories.find((c) => c.id === catId);
                            const catName = cat?.name || `Danh mục #${catId}`;
                            const isPrimary = catId === effectivePrimaryId;

                            return (
                                <span
                                    key={catId}
                                    className="inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-800 border border-slate-200 transition-colors"
                                >
                                    <button
                                        type="button"
                                        onClick={(e) => handleSetPrimary(catId, e)}
                                        title={isPrimary ? 'Danh mục chính' : 'Đặt làm danh mục chính'}
                                        className={`p-0.5 rounded-md transition-colors cursor-pointer ${
                                            isPrimary
                                                ? 'text-amber-500'
                                                : 'text-slate-400 hover:text-amber-500'
                                        }`}
                                    >
                                        <Star className={`w-3 h-3 ${isPrimary ? 'fill-amber-500' : ''}`} />
                                    </button>
                                    <span className="max-w-[180px] truncate">{catName}</span>
                                    {!disabled && (
                                        <button
                                            type="button"
                                            onClick={(e) => handleRemoveChip(catId, e)}
                                            title="Bỏ chọn danh mục này"
                                            className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                                        >
                                            <X className="w-3 h-3" />
                                        </button>
                                    )}
                                </span>
                            );
                        })
                    )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                    {normalizedSelectedIds.length > 0 && !disabled && (
                        <button
                            type="button"
                            onClick={handleClearAll}
                            title="Bỏ chọn tất cả"
                            className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    )}
                    <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                            isOpen ? 'rotate-180 text-blue-600' : ''
                        }`}
                    />
                </div>
            </div>

            {isOpen &&
                position &&
                typeof document !== 'undefined' &&
                createPortal(
                    <div
                        ref={menuRef}
                        data-admin-select-portal="true"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            position: 'fixed',
                            top: position.top,
                            bottom: position.bottom,
                            left: position.left,
                            width: position.width,
                            zIndex: 9999,
                        }}
                        className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden flex flex-col font-sans"
                    >
                        {/* Search bar */}
                        <div className="p-2 border-b border-slate-100 bg-slate-50/60 shrink-0">
                            <div className="relative flex items-center">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                                <input
                                    ref={searchInputRef}
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Tìm kiếm danh mục..."
                                    className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600/20"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearchQuery('');
                                            searchInputRef.current?.focus();
                                        }}
                                        className="absolute right-2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Options list */}
                        <div
                            style={{ maxHeight: Math.max(110, position.maxHeight - 88) }}
                            className="overflow-y-auto p-1.5 space-y-0.5"
                        >
                            {filteredCategories.length === 0 ? (
                                <div className="py-6 text-center text-xs text-slate-400">
                                    Không tìm thấy danh mục phù hợp
                                </div>
                            ) : (
                                filteredCategories.map((cat) => {
                                    const isSelected = normalizedSelectedIds.includes(cat.id);
                                    const isPrimary = cat.id === effectivePrimaryId;

                                    return (
                                        <div
                                            key={cat.id}
                                            onClick={() => handleToggleCategory(cat.id)}
                                            className={`w-full px-2.5 py-2 rounded-md flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                                                isSelected
                                                    ? 'bg-blue-50/90 text-blue-700 font-semibold'
                                                    : 'text-slate-700 font-medium hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                <span
                                                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                                        isSelected
                                                            ? 'bg-blue-600 border-blue-600 text-white'
                                                            : 'border-slate-300 bg-white'
                                                    }`}
                                                >
                                                    {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
                                                </span>
                                                <span className="truncate">{cat.name}</span>
                                            </div>

                                            {isSelected && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => handleSetPrimary(cat.id, e)}
                                                    title={
                                                        isPrimary
                                                            ? 'Đang là danh mục chính'
                                                            : 'Đặt làm danh mục chính'
                                                    }
                                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 transition-colors cursor-pointer ${
                                                        isPrimary
                                                            ? 'bg-amber-100 text-amber-700 border border-amber-200'
                                                            : 'bg-white text-slate-500 border border-slate-200 hover:border-amber-300 hover:text-amber-600'
                                                    }`}
                                                >
                                                    <Star
                                                        className={`w-2.5 h-2.5 ${
                                                            isPrimary ? 'fill-amber-500 text-amber-500' : ''
                                                        }`}
                                                    />
                                                    {isPrimary ? 'Chính' : 'Đặt chính'}
                                                </button>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Footer */}
                        <div className="px-2.5 py-2 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] shrink-0">
                            <span className="text-slate-500">
                                {normalizedSelectedIds.length > 0
                                    ? `Đã chọn ${normalizedSelectedIds.length} danh mục`
                                    : 'Chưa chọn danh mục'}
                            </span>
                            <div className="flex items-center gap-2">
                                {normalizedSelectedIds.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={handleClearAll}
                                        className="text-red-600 hover:text-red-700 font-medium cursor-pointer"
                                    >
                                        Bỏ chọn hết
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setIsOpen(false)}
                                    className="px-2.5 py-1 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
                                >
                                    Xong
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}
        </FormField>
    );
};

export default CategoryMultiSelect;
