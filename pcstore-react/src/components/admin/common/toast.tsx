/* eslint-disable react-refresh/only-export-components */
import React, {
    createContext,
    useContext,
    useState,
    useCallback,
    useMemo,
    useEffect,
    useRef,
} from 'react';
import {
    CheckCircle2,
    XCircle,
    AlertTriangle,
    Info,
    Loader2,
    X,
} from 'lucide-react';
import { extractApiErrorMessage, formatErrorMessageText } from '../../../utils/error';

export type ToastType =
    | 'success'
    | 'error'
    | 'warning'
    | 'info'
    | 'wait'
    | 'loading'
    | 'ok'
    | 'err';

export interface ToastItem {
    id: string;
    type: ToastType;
    title?: string;
    message: React.ReactNode;
    duration?: number; // ms, default 4000. 0 means persistent
    action?: {
        label: string;
        onClick: () => void;
    };
    autoDone?: boolean;
    autoDoneDuration?: number;
    doneTitle?: string;
    doneMessage?: string;
}

export interface ToastContextType {
    toasts: ToastItem[];
    addToast: (toast: Omit<ToastItem, 'id'>) => string;
    removeToast: (id: string, dir?: number) => void;
    updateToast: (id: string, updates: Partial<ToastItem>) => void;
    clearAllToasts: () => void;
    showToast: (message: React.ReactNode, type?: ToastType) => string;
    toast: {
        success: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) => string;
        error: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) => string;
        warning: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) => string;
        info: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) => string;
        wait: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) => string;
        loading: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) => string;
        promise: <T>(
            promise: Promise<T>,
            msgs: {
                loading?: { title?: string; message: React.ReactNode };
                success?:
                    | { title?: string; message: React.ReactNode }
                    | ((data: T) => { title?: string; message: React.ReactNode });
                error?:
                    | { title?: string; message: React.ReactNode }
                    | ((err: unknown) => { title?: string; message: React.ReactNode });
            }
        ) => Promise<T>;
    };
}

export { extractApiErrorMessage };

const ToastContext = createContext<ToastContextType | undefined>(undefined);

// Standalone toast helper for quick triggers outside React component trees if needed
let globalAddToast: ((toast: Omit<ToastItem, 'id'>) => string) | null = null;

export const globalToast = {
    success: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
        globalAddToast?.({ type: 'success', message, title, ...options }),
    error: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
        globalAddToast?.({ type: 'error', message, title, ...options }),
    warning: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
        globalAddToast?.({ type: 'warning', message, title, ...options }),
    info: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
        globalAddToast?.({ type: 'info', message, title, ...options }),
    wait: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
        globalAddToast?.({ type: 'wait', message, title, ...options }),
    loading: (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
        globalAddToast?.({ type: 'loading', message, title, ...options }),
};

export const useToast = (): ToastContextType => {
    const context = useContext(ToastContext);
    if (!context) {
        throw new Error('useToast must be used within a <ToastProvider>');
    }
    return context;
};

interface InternalToastItem extends ToastItem {
    isLeaving?: boolean;
}

const getToastVariant = (type: ToastType) => {
    switch (type) {
        case 'success':
        case 'ok':
            return {
                accentBorder: 'border-l-emerald-600',
                icon: <CheckCircle2 className="w-[18px] h-[18px] text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />,
                role: 'status' as const,
            };
        case 'error':
        case 'err':
            return {
                accentBorder: 'border-l-red-600',
                icon: <XCircle className="w-[18px] h-[18px] text-red-600 shrink-0 mt-0.5" aria-hidden="true" />,
                role: 'alert' as const,
            };
        case 'warning':
            return {
                accentBorder: 'border-l-amber-600',
                icon: <AlertTriangle className="w-[18px] h-[18px] text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />,
                role: 'status' as const,
            };
        case 'wait':
        case 'loading':
            return {
                accentBorder: 'border-l-blue-600',
                icon: <Loader2 className="w-[18px] h-[18px] text-blue-600 animate-spin shrink-0 mt-0.5" aria-hidden="true" />,
                role: 'status' as const,
            };
        case 'info':
        default:
            return {
                accentBorder: 'border-l-blue-600',
                icon: <Info className="w-[18px] h-[18px] text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />,
                role: 'status' as const,
            };
    }
};

interface ToastCardProps {
    toast: InternalToastItem;
    onClose: (id: string, dir?: number) => void;
    onMouseEnter?: () => void;
    onMouseLeave?: () => void;
}

export const AdminToastCard: React.FC<ToastCardProps> = ({
    toast,
    onClose,
    onMouseEnter,
    onMouseLeave,
}) => {
    const variant = getToastVariant(toast.type);
    const hasTitle = Boolean(toast.title);

    return (
        <div
            id={toast.id}
            role={variant.role}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
            className={`pointer-events-auto relative w-full max-w-md rounded-md bg-white border border-slate-200 border-l-[3px] ${variant.accentBorder} shadow-md px-3.5 py-3 flex items-start gap-2.5 font-sans transition-all duration-200 ${
                toast.isLeaving
                    ? 'opacity-0 translate-x-3 scale-[0.98]'
                    : 'opacity-100 translate-x-0 scale-100 animate-in fade-in slide-in-from-right-3 duration-200'
            }`}
        >
            {variant.icon}

            <div className="flex-1 min-w-0">
                {hasTitle ? (
                    <>
                        <p className="text-sm font-semibold text-slate-900 leading-snug">
                            {toast.title}
                        </p>
                        {toast.message && (
                            <div className="mt-0.5 text-xs text-slate-600 leading-relaxed whitespace-pre-line break-words tabular-nums">
                                {toast.message}
                            </div>
                        )}
                    </>
                ) : (
                    <div className="text-sm font-medium text-slate-900 leading-snug whitespace-pre-line break-words tabular-nums">
                        {toast.message}
                    </div>
                )}

                {toast.action && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            toast.action?.onClick();
                            onClose(toast.id);
                        }}
                        className="mt-1.5 inline-flex items-center text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline transition-colors cursor-pointer"
                    >
                        {toast.action.label}
                    </button>
                )}
            </div>

            <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={(e) => {
                    e.stopPropagation();
                    onClose(toast.id);
                }}
                className="p-0.5 -mt-0.5 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-600"
            >
                <X className="w-4 h-4" />
            </button>
        </div>
    );
};

export interface ToastContainerProps {
    toasts: InternalToastItem[];
    onClose: (id: string, dir?: number) => void;
    position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'bottom-center';
    onPauseToast?: (id: string) => void;
    onResumeToast?: (id: string) => void;
}

const POSITION_CLASSES: Record<NonNullable<ToastContainerProps['position']>, string> = {
    'top-right': 'top-4 right-4 items-end',
    'top-left': 'top-4 left-4 items-start',
    'bottom-right': 'bottom-4 right-4 items-end',
    'bottom-left': 'bottom-4 left-4 items-start',
    'bottom-center': 'bottom-4 left-1/2 -translate-x-1/2 items-center',
};

export const AdminToastContainer: React.FC<ToastContainerProps> = ({
    toasts,
    onClose,
    position = 'top-right',
    onPauseToast,
    onResumeToast,
}) => {
    if (toasts.length === 0) return null;

    return (
        <div
            aria-live="polite"
            aria-relevant="additions text"
            className={`fixed z-[9999] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-md pointer-events-none ${POSITION_CLASSES[position]}`}
        >
            {toasts.map((item) => (
                <AdminToastCard
                    key={item.id}
                    toast={item}
                    onClose={onClose}
                    onMouseEnter={() => onPauseToast?.(item.id)}
                    onMouseLeave={() => onResumeToast?.(item.id)}
                />
            ))}
        </div>
    );
};

export interface ToastProviderProps {
    children: React.ReactNode;
    position?: ToastContainerProps['position'];
    defaultDuration?: number;
}

export const ToastProvider: React.FC<ToastProviderProps> = ({
    children,
    position = 'top-right',
    defaultDuration = 4000,
}) => {
    const [toasts, setToasts] = useState<InternalToastItem[]>([]);
    const timersRef = useRef<Map<string, { timerId: ReturnType<typeof setTimeout>; remaining: number; startedAt: number }>>(
        new Map()
    );
    const recentToastRef = useRef<{ signature: string; at: number } | null>(null);

    const clearTimer = useCallback((id: string) => {
        const entry = timersRef.current.get(id);
        if (entry) {
            clearTimeout(entry.timerId);
            timersRef.current.delete(id);
        }
    }, []);

    const removeToast = useCallback(
        (id: string) => {
            clearTimer(id);
            setToasts((prev) =>
                prev.map((item) => (item.id === id ? { ...item, isLeaving: true } : item))
            );
            setTimeout(() => {
                setToasts((prev) => prev.filter((item) => item.id !== id));
            }, 200);
        },
        [clearTimer]
    );

    const scheduleDismiss = useCallback(
        (id: string, duration: number) => {
            clearTimer(id);
            if (!duration || duration <= 0 || !Number.isFinite(duration)) return;
            const startedAt = Date.now();
            const timerId = setTimeout(() => {
                timersRef.current.delete(id);
                removeToast(id);
            }, duration);
            timersRef.current.set(id, { timerId, remaining: duration, startedAt });
        },
        [clearTimer, removeToast]
    );

    const pauseToast = useCallback((id: string) => {
        const entry = timersRef.current.get(id);
        if (!entry) return;
        clearTimeout(entry.timerId);
        const elapsed = Date.now() - entry.startedAt;
        entry.remaining = Math.max(400, entry.remaining - elapsed);
    }, []);

    const resumeToast = useCallback(
        (id: string) => {
            const entry = timersRef.current.get(id);
            if (!entry) return;
            scheduleDismiss(id, entry.remaining);
        },
        [scheduleDismiss]
    );

    // Cleanup all timers on unmount
    useEffect(() => {
        const timers = timersRef.current;
        return () => {
            timers.forEach((entry) => clearTimeout(entry.timerId));
            timers.clear();
        };
    }, []);

    const updateToast = useCallback(
        (id: string, updates: Partial<ToastItem>) => {
            setToasts((prev) =>
                prev.map((item) => {
                    if (item.id !== id) return item;
                    const nextType = updates.type ?? item.type;
                    const isWaitType = nextType === 'wait' || nextType === 'loading';
                    const nextDuration =
                        updates.duration !== undefined
                            ? updates.duration
                            : isWaitType
                            ? 0
                            : defaultDuration;

                    if (isWaitType) {
                        clearTimer(id);
                    } else if (nextDuration > 0) {
                        scheduleDismiss(id, nextDuration);
                    }

                    return {
                        ...item,
                        ...updates,
                        duration: nextDuration,
                    };
                })
            );
        },
        [defaultDuration, clearTimer, scheduleDismiss]
    );

    const clearAllToasts = useCallback(() => {
        timersRef.current.forEach((entry) => clearTimeout(entry.timerId));
        timersRef.current.clear();
        setToasts((prev) => prev.map((item) => ({ ...item, isLeaving: true })));
        setTimeout(() => {
            setToasts([]);
        }, 200);
    }, []);

    const addToast = useCallback(
        (toast: Omit<ToastItem, 'id'>): string => {
            const isErrorLike =
                toast.type === 'error' || toast.type === 'err' || toast.type === 'warning';
            const normalizedMessage =
                typeof toast.message === 'string' && isErrorLike
                    ? formatErrorMessageText(toast.message)
                    : toast.message;

            // Deduplicate identical consecutive toasts within 800ms to prevent spam
            if (typeof normalizedMessage === 'string') {
                const sig = `${toast.type}|${toast.title ?? ''}|${normalizedMessage}`;
                const now = Date.now();
                if (
                    recentToastRef.current &&
                    recentToastRef.current.signature === sig &&
                    now - recentToastRef.current.at < 800
                ) {
                    return '';
                }
                recentToastRef.current = { signature: sig, at: now };
            }

            const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            const isWaitType = toast.type === 'wait' || toast.type === 'loading';
            const isErrorType = toast.type === 'error' || toast.type === 'err';
            const duration =
                toast.duration !== undefined
                    ? toast.duration
                    : isWaitType
                    ? 0
                    : isErrorType
                    ? Math.max(defaultDuration, 6000)
                    : defaultDuration;

            const newToast: InternalToastItem = {
                id,
                duration,
                ...toast,
                message: normalizedMessage,
            };

            setToasts((prev) => [newToast, ...prev].slice(0, 5));

            if (!isWaitType && duration > 0) {
                scheduleDismiss(id, duration);
            }

            if (isWaitType && toast.autoDone) {
                const autoDoneTimeout = toast.autoDoneDuration || 1800;
                setTimeout(() => {
                    updateToast(id, {
                        type: 'success',
                        title: toast.doneTitle || 'Hoàn tất',
                        message: toast.doneMessage || 'Đã hoàn thành thao tác',
                        duration: defaultDuration,
                    });
                }, autoDoneTimeout);
            }

            return id;
        },
        [defaultDuration, scheduleDismiss, updateToast]
    );

    useEffect(() => {
        globalAddToast = addToast;
        return () => {
            globalAddToast = null;
        };
    }, [addToast]);

    const successToast = useCallback(
        (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
            addToast({ type: 'success', message, title, ...options }),
        [addToast]
    );

    const errorToast = useCallback(
        (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
            addToast({ type: 'error', message, title, ...options }),
        [addToast]
    );

    const warningToast = useCallback(
        (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
            addToast({ type: 'warning', message, title, ...options }),
        [addToast]
    );

    const infoToast = useCallback(
        (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
            addToast({ type: 'info', message, title, ...options }),
        [addToast]
    );

    const waitToast = useCallback(
        (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
            addToast({ type: 'wait', message, title, ...options }),
        [addToast]
    );

    const loadingToast = useCallback(
        (message: React.ReactNode, title?: string, options?: Partial<ToastItem>) =>
            addToast({ type: 'loading', message, title, ...options }),
        [addToast]
    );

    const promiseToast = useCallback(
        <T,>(
            promise: Promise<T>,
            msgs: {
                loading?: { title?: string; message: React.ReactNode };
                success?:
                    | { title?: string; message: React.ReactNode }
                    | ((data: T) => { title?: string; message: React.ReactNode });
                error?:
                    | { title?: string; message: React.ReactNode }
                    | ((err: unknown) => { title?: string; message: React.ReactNode });
            }
        ): Promise<T> => {
            const id = addToast({
                type: 'loading',
                title: msgs.loading?.title ?? 'Đang xử lý...',
                message: msgs.loading?.message ?? 'Vui lòng chờ trong giây lát',
                duration: 0,
            });

            return promise
                .then((data) => {
                    const succ = typeof msgs.success === 'function' ? msgs.success(data) : msgs.success;
                    updateToast(id, {
                        type: 'success',
                        title: succ?.title ?? 'Thao tác hoàn tất',
                        message: succ?.message ?? 'Dữ liệu đã được cập nhật.',
                        duration: defaultDuration,
                    });
                    return data;
                })
                .catch((err) => {
                    const errConf = typeof msgs.error === 'function' ? msgs.error(err) : msgs.error;
                    const errMsg = extractApiErrorMessage(err, 'Có lỗi xảy ra khi xử lý dữ liệu.');
                    updateToast(id, {
                        type: 'error',
                        title: errConf?.title ?? 'Lỗi xử lý',
                        message: errConf?.message ?? errMsg,
                        duration: defaultDuration,
                    });
                    throw err;
                });
        },
        [addToast, updateToast, defaultDuration]
    );

    const toast = useMemo(
        () => ({
            success: successToast,
            error: errorToast,
            warning: warningToast,
            info: infoToast,
            wait: waitToast,
            loading: loadingToast,
            promise: promiseToast,
        }),
        [successToast, errorToast, warningToast, infoToast, waitToast, loadingToast, promiseToast]
    );

    const showToast = useCallback(
        (message: React.ReactNode, type: ToastType = 'info'): string => {
            return addToast({ type, message });
        },
        [addToast]
    );

    const contextValue = useMemo(
        () => ({
            toasts,
            addToast,
            removeToast,
            updateToast,
            clearAllToasts,
            showToast,
            toast,
        }),
        [toasts, addToast, removeToast, updateToast, clearAllToasts, showToast, toast]
    );

    return (
        <ToastContext.Provider value={contextValue}>
            {children}
            <AdminToastContainer
                toasts={toasts}
                onClose={removeToast}
                position={position}
                onPauseToast={pauseToast}
                onResumeToast={resumeToast}
            />
        </ToastContext.Provider>
    );
};

export default ToastProvider;
