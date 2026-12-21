import React, { useState, useEffect } from 'react';
import { Save } from 'lucide-react';
import {
    AdminButton,
    AdminModalHeader,
    AdminModalFooter,
    AdminLabel,
    AdminInput,
    AdminSelect,
    AdminTextarea,
    SelectDropdown,
    SelectDropdownMenu,
    FormField,
    getFieldControlClass,
    getFieldBorderClass,
    CategoryMultiSelect,
    renderIconNode,
} from './formElements';

// Re-export form & button components for convenience
export {
    AdminButton,
    AdminModalHeader,
    AdminModalFooter,
    AdminLabel,
    AdminInput,
    AdminSelect,
    AdminTextarea,
    SelectDropdown,
    SelectDropdownMenu,
    FormField,
    getFieldControlClass,
    getFieldBorderClass,
    CategoryMultiSelect,
    renderIconNode,
};
export type {
    AdminButtonProps,
    AdminButtonVariant,
    AdminButtonSize,
    AdminModalHeaderProps,
    AdminModalFooterProps,
    AdminLabelProps,
    AdminInputProps,
    AdminSelectProps,
    AdminSelectOption,
    SelectDropdownProps,
    SelectDropdownMenuProps,
    AdminTextareaProps,
    FormFieldProps,
    CategoryMultiSelectProps,
    CategoryOptionItem,
} from './formElements';

export interface ModalTab {
    id: string;
    label: string;
    icon?: React.ReactNode | React.ElementType;
    badge?: string | number;
    description?: string;
    content?: React.ReactNode;
    disabled?: boolean;
}

export interface AdminModalProps {
    isOpen: boolean;
    onClose: () => void;
    title: React.ReactNode;
    subtitle?: string;
    description?: string;
    icon?: React.ReactNode | React.ElementType;

    // Tabs configuration
    tabs?: ModalTab[];
    activeTab?: string;
    onTabChange?: (tabId: string) => void;
    defaultTab?: string;

    // Content & Body
    children?: React.ReactNode | ((activeTabId: string) => React.ReactNode);
    className?: string;
    bodyClassName?: string;
    size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';

    // Form & Footer
    onSubmit?: (e: React.FormEvent) => void;
    formRef?: React.RefObject<HTMLFormElement | null>;
    footer?: React.ReactNode;
    showFooter?: boolean;
    submitText?: string;
    cancelText?: string;
    isSubmitting?: boolean;
    isSubmitDisabled?: boolean;
    submitIcon?: React.ReactNode | React.ElementType;

    // Navigation between tabs helper
    showTabNavigation?: boolean;

    // Behavior
    closeOnBackdropClick?: boolean;
    closeOnEsc?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AdminModalProps['size']>, string> = {
    sm: 'w-[94vw] max-w-lg',
    md: 'w-[94vw] max-w-2xl',
    lg: 'w-[94vw] max-w-4xl',
    xl: 'w-[94vw] max-w-5xl',
    '2xl': 'w-[94vw] max-w-6xl',
};

export const AdminModal: React.FC<AdminModalProps> = ({
    isOpen,
    onClose,
    title,
    subtitle,
    description,
    icon: HeaderIcon,
    tabs = [],
    activeTab: controlledActiveTab,
    onTabChange,
    defaultTab,
    children,
    className = '',
    bodyClassName = '',
    size = 'lg',
    onSubmit,
    formRef,
    footer,
    showFooter = true,
    submitText = 'Lưu',
    cancelText = 'Hủy',
    isSubmitting = false,
    isSubmitDisabled = false,
    submitIcon: SubmitIcon = Save,
    closeOnBackdropClick = true,
    closeOnEsc = true,
}) => {
    // Internal active tab state if not controlled
    const firstTabId = tabs[0]?.id || '';
    const [internalActiveTab, setInternalActiveTab] = useState<string>(
        defaultTab || firstTabId
    );

    const currentTabId = controlledActiveTab !== undefined ? controlledActiveTab : internalActiveTab;

    // Sync tab when opened or tabs change
    useEffect(() => {
        if (isOpen) {
            if (defaultTab) {
                setInternalActiveTab(defaultTab);
            } else if (firstTabId && (!currentTabId || !tabs.some((t) => t.id === currentTabId))) {
                setInternalActiveTab(firstTabId);
            }
        }
    }, [isOpen, defaultTab, firstTabId]);

    // Handle ESC key press
    useEffect(() => {
        if (!isOpen || !closeOnEsc) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, closeOnEsc, onClose]);

    // Lock body scroll when modal is open
    useEffect(() => {
        if (isOpen) {
            const originalOverflow = document.body.style.overflow;
            document.body.style.overflow = 'hidden';
            return () => {
                document.body.style.overflow = originalOverflow;
            };
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const handleTabClick = (tabId: string) => {
        if (onTabChange) {
            onTabChange(tabId);
        } else {
            setInternalActiveTab(tabId);
        }
    };

    // Determine current tab content if defined inside tab object
    const activeTabObj = tabs.find((t) => t.id === currentTabId);

    const renderBodyContent = () => {
        if (activeTabObj?.content) {
            return activeTabObj.content;
        }
        if (typeof children === 'function') {
            return children(currentTabId);
        }
        return children;
    };

    const heightClass = tabs.length > 0 ? 'h-[86vh] md:h-[80vh]' : 'max-h-[88vh]';

    const modalContent = (
        <div
            className={`relative bg-white rounded-md border border-slate-200 shadow-sm ${SIZE_CLASSES[size]} ${heightClass} flex flex-col overflow-hidden font-sans animate-in fade-in zoom-in-95 duration-150 ${className}`}
            onClick={(e) => e.stopPropagation()}
        >
            {/* Modal Header */}
            <AdminModalHeader
                title={title}
                subtitle={subtitle}
                description={description}
                icon={HeaderIcon}
                onClose={onClose}
            />

            {/* Horizontal Tabs Row (if tabs provided) */}
            {tabs.length > 0 && (
                <div className="px-6 bg-slate-50/50 border-b border-slate-200 shrink-0">
                    <nav className="flex items-center gap-1 overflow-x-auto overflow-y-hidden no-scrollbar -mb-px" aria-label="Tabs">
                        {tabs.map((tab) => {
                            const isActive = tab.id === currentTabId;

                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => !tab.disabled && handleTabClick(tab.id)}
                                    disabled={tab.disabled}
                                    className={`relative inline-flex items-center gap-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-600 ${isActive
                                            ? 'text-blue-600 border-blue-600'
                                            : tab.disabled
                                                ? 'text-slate-300 border-transparent cursor-not-allowed'
                                                : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                                        }`}
                                >
                                    {tab.icon && renderIconNode(tab.icon, `w-4 h-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`)}
                                    <span>{tab.label}</span>
                                    {tab.badge !== undefined && (
                                        <span
                                            className={`px-1.5 py-0.5 rounded-md text-[11px] font-medium tabular-nums ${isActive
                                                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                                }`}
                                        >
                                            {tab.badge}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </nav>
                </div>
            )}

            {/* Modal Body */}
            <div className={`px-6 py-5 overflow-y-auto flex-1 ${bodyClassName}`}>
                {renderBodyContent()}
            </div>

            {/* Modal Footer */}
            {showFooter && (
                <div className="sticky bottom-0 px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
                    <div className="flex items-center justify-end gap-2.5 w-full">
                        {footer ? (
                            footer
                        ) : (
                            <>
                                <AdminButton
                                    type="button"
                                    variant="secondary"
                                    onClick={onClose}
                                    disabled={isSubmitting}
                                >
                                    {cancelText}
                                </AdminButton>

                                {onSubmit && (
                                    <AdminButton
                                        type="submit"
                                        variant="primary"
                                        disabled={isSubmitting || isSubmitDisabled}
                                        isLoading={isSubmitting}
                                        icon={SubmitIcon}
                                    >
                                        {submitText}
                                    </AdminButton>
                                )}
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );

    return (
        <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-hidden"
            onClick={closeOnBackdropClick ? onClose : undefined}
            role="dialog"
            aria-modal="true"
        >
            {onSubmit ? (
                <form ref={formRef} onSubmit={onSubmit} noValidate className="contents">
                    {modalContent}
                </form>
            ) : (
                modalContent
            )}
        </div>
    );
};

export default AdminModal;
