import React, { useEffect, useState, useCallback, useRef } from 'react';
import { AlertTriangle, Trash2, AlertCircle, CheckCircle2, X, Loader2 } from 'lucide-react';
import { renderIconNode } from './formElements';

export type ConfirmVariant = 'danger' | 'warning' | 'info' | 'primary' | 'success';

export interface AdminConfirmModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void | Promise<void>;
    title: React.ReactNode;
    message?: React.ReactNode;
    description?: React.ReactNode;
    confirmText?: string;
    cancelText?: string;
    variant?: ConfirmVariant;
    icon?: React.ElementType;
    isLoading?: boolean;
    isSubmitting?: boolean;
    itemPreview?: {
        title: string;
        subtitle?: string;
        badge?: string;
        avatar?: string;
    };
}

export type ConfirmModalProps = AdminConfirmModalProps;

export const AdminConfirmModal: React.FC<AdminConfirmModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    title,
    message,
    description,
    confirmText = 'Xác nhận',
    cancelText = 'Hủy bỏ',
    variant = 'danger',
    icon: CustomIcon,
    isLoading = false,
    isSubmitting = false,
    itemPreview,
}) => {
    const busy = isLoading || isSubmitting;

    // Close on Escape key
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !busy) {
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, busy, onClose]);

    if (!isOpen) return null;

    const variantConfig = {
        danger: {
            icon: CustomIcon || Trash2,
            iconBg: 'bg-red-50 text-red-600 border border-red-100',
            confirmBtn: 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-600',
        },
        warning: {
            icon: CustomIcon || AlertTriangle,
            iconBg: 'bg-amber-50 text-amber-600 border border-amber-100',
            confirmBtn: 'bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-600',
        },
        info: {
            icon: CustomIcon || AlertCircle,
            iconBg: 'bg-blue-50 text-blue-600 border border-blue-100',
            confirmBtn: 'bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-600',
        },
        primary: {
            icon: CustomIcon || AlertCircle,
            iconBg: 'bg-blue-50 text-blue-600 border border-blue-100',
            confirmBtn: 'bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-600',
        },
        success: {
            icon: CustomIcon || CheckCircle2,
            iconBg: 'bg-emerald-50 text-emerald-600 border border-emerald-100',
            confirmBtn: 'bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-600',
        },
    }[variant];

    const IconComponent = variantConfig.icon;

    return (
        <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-150"
            onClick={(e) => {
                if (e.target === e.currentTarget && !busy) {
                    onClose();
                }
            }}
            role="dialog"
            aria-modal="true"
        >
            <div className="relative w-full max-w-md bg-white rounded-md shadow-lg border border-slate-200 overflow-hidden font-sans text-left transform transition-all animate-in zoom-in-95 duration-150">
                {/* Close Button */}
                <button
                    type="button"
                    onClick={onClose}
                    disabled={busy}
                    className="absolute top-3.5 right-3.5 p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-md transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-600"
                    title="Đóng (Esc)"
                >
                    <X className="w-4 h-4" />
                </button>

                {/* Left-Aligned Horizontal Header + Body */}
                <div className="p-5">
                    <div className="flex items-start gap-3.5">
                        <div
                            className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${variantConfig.iconBg}`}
                        >
                            {renderIconNode(IconComponent, 'w-4 h-4')}
                        </div>
                        <div className="flex-1 min-w-0 pr-6 text-left">
                            <h3 className="text-base font-semibold text-slate-900 leading-snug tracking-tight">
                                {title}
                            </h3>
                            {message && (
                                <div className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                                    {message}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Optional Item Preview */}
                    {itemPreview && (
                        <div className="mt-3.5 p-3 bg-slate-50 rounded-md border border-slate-200 flex items-center gap-3">
                            {itemPreview.avatar && (
                                <img
                                    src={itemPreview.avatar}
                                    alt={itemPreview.title}
                                    className="w-9 h-9 rounded-md object-cover border border-slate-200 shrink-0"
                                />
                            )}
                            <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-slate-900 truncate">
                                    {itemPreview.title}
                                </p>
                                {itemPreview.subtitle && (
                                    <p className="text-[11px] text-slate-500 font-medium truncate">
                                        {itemPreview.subtitle}
                                    </p>
                                )}
                            </div>
                            {itemPreview.badge && (
                                <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-slate-700 border border-slate-200 shrink-0 tabular-nums">
                                    {itemPreview.badge}
                                </span>
                            )}
                        </div>
                    )}

                    {/* Optional Consequence / Metadata Box */}
                    {description && (
                        <div className="mt-3 rounded-md bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600 leading-relaxed">
                            {description}
                        </div>
                    )}
                </div>

                {/* Compact Footer */}
                <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 rounded-b-md">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busy}
                        className="border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 rounded-md px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-600"
                    >
                        {cancelText}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={busy}
                        className={`rounded-md px-3.5 py-2 text-sm font-medium text-white transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-1 ${variantConfig.confirmBtn}`}
                    >
                        {busy && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                        <span>{busy ? 'Đang xử lý...' : confirmText}</span>
                    </button>
                </div>
            </div>
        </div>
    );
};

export const ConfirmModal = AdminConfirmModal;

/* =========================================================================
   REUSABLE HOOK: useConfirmModal
   ========================================================================= */
export interface ConfirmModalOptions {
    title: React.ReactNode;
    message?: React.ReactNode;
    description?: React.ReactNode;
    confirmText?: string;
    cancelText?: string;
    variant?: ConfirmVariant;
    icon?: React.ElementType;
    itemPreview?: AdminConfirmModalProps['itemPreview'];
}

export function useConfirmModal() {
    const [state, setState] = useState<{
        isOpen: boolean;
        options: ConfirmModalOptions;
        isLoading: boolean;
    }>({
        isOpen: false,
        options: { title: '' },
        isLoading: false,
    });

    const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);
    const asyncActionRef = useRef<(() => void | Promise<void>) | null>(null);

    const confirm = useCallback(
        (options: ConfirmModalOptions, onConfirmAction?: () => void | Promise<void>): Promise<boolean> => {
            asyncActionRef.current = onConfirmAction || null;
            setState({
                isOpen: true,
                options,
                isLoading: false,
            });
            return new Promise<boolean>((resolve) => {
                resolverRef.current = resolve;
            });
        },
        []
    );

    const handleClose = useCallback(() => {
        setState((prev) => ({ ...prev, isOpen: false, isLoading: false }));
        asyncActionRef.current = null;
        if (resolverRef.current) {
            resolverRef.current(false);
            resolverRef.current = null;
        }
    }, []);

    const handleConfirm = useCallback(async () => {
        if (asyncActionRef.current) {
            try {
                setState((prev) => ({ ...prev, isLoading: true }));
                await asyncActionRef.current();
                setState((prev) => ({ ...prev, isOpen: false, isLoading: false }));
                asyncActionRef.current = null;
                if (resolverRef.current) {
                    resolverRef.current(true);
                    resolverRef.current = null;
                }
            } catch {
                setState((prev) => ({ ...prev, isLoading: false }));
            }
        } else {
            setState((prev) => ({ ...prev, isOpen: false, isLoading: false }));
            if (resolverRef.current) {
                resolverRef.current(true);
                resolverRef.current = null;
            }
        }
    }, []);

    const confirmModalProps: AdminConfirmModalProps = {
        isOpen: state.isOpen,
        onClose: handleClose,
        onConfirm: handleConfirm,
        isLoading: state.isLoading,
        ...state.options,
    };

    return { confirm, confirmModalProps };
}

export default AdminConfirmModal;
