import React from 'react';

/**
 * Returns standardized border and focus-ring classes for form controls and composite wrappers.
 * Never tints background red on error (design-taste-frontend --app rule).
 */
export function getFieldBorderClass(
    hasError?: boolean,
    options?: { focusWithin?: boolean; isOpen?: boolean }
): string {
    const focusWithin = options?.focusWithin ?? false;
    const isOpen = options?.isOpen ?? false;

    if (hasError) {
        return focusWithin
            ? 'border-red-500 focus-within:border-red-500 focus-within:ring-1 focus-within:ring-red-500/20'
            : 'border-red-500 focus:border-red-500 focus:ring-1 focus:ring-red-500/20';
    }

    if (isOpen) {
        return 'border-blue-600 ring-1 ring-blue-600/20';
    }

    return focusWithin
        ? 'border-slate-300 focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600/20'
        : 'border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600/20';
}

/**
 * Returns the full standardized class string for text inputs, textareas, and native selects.
 */
export function getFieldControlClass(hasError?: boolean, extraClassName = ''): string {
    const base =
        'w-full px-3 py-2 rounded-md border bg-white font-sans text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed';
    const state = getFieldBorderClass(hasError);
    return `${base} ${state}${extraClassName ? ` ${extraClassName}` : ''}`;
}

export interface FormFieldProps {
    label?: React.ReactNode;
    required?: boolean;
    error?: string;
    hint?: string;
    /** Alias for hint (kept for compatibility with existing Admin* props) */
    helperText?: string;
    htmlFor?: string;
    action?: React.ReactNode;
    className?: string;
    labelClassName?: string;
    children: React.ReactNode;
}

/**
 * Shared FormField wrapper for all inputs, selects, textareas, and custom controls.
 * Centralizes label (+ required asterisk), inline error text, and hint text.
 */
export const FormField: React.FC<FormFieldProps> = ({
    label,
    required = false,
    error,
    hint,
    helperText,
    htmlFor,
    action,
    className = '',
    labelClassName = '',
    children,
}) => {
    const effectiveHint = hint ?? helperText;
    const hasError = Boolean(error);

    return (
        <div
            className={className}
            data-field-error={hasError ? 'true' : undefined}
        >
            {(label || action) && (
                action ? (
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                        {label ? (
                            <label
                                htmlFor={htmlFor}
                                className={`block text-sm font-medium text-slate-700 ${labelClassName}`}
                            >
                                {label}
                                {required && (
                                    <span className="text-red-500 ml-1" aria-hidden="true">
                                        *
                                    </span>
                                )}
                            </label>
                        ) : (
                            <span />
                        )}
                        <div className="shrink-0">{action}</div>
                    </div>
                ) : (
                    <label
                        htmlFor={htmlFor}
                        className={`block text-sm font-medium text-slate-700 mb-1.5 ${labelClassName}`}
                    >
                        {label}
                        {required && (
                            <span className="text-red-500 ml-1" aria-hidden="true">
                                *
                            </span>
                        )}
                    </label>
                )
            )}

            {children}

            {hasError ? (
                <p role="alert" className="text-xs text-red-600 mt-1 leading-tight">
                    {error}
                </p>
            ) : effectiveHint ? (
                <p className="text-xs text-slate-500 mt-1 leading-tight">
                    {effectiveHint}
                </p>
            ) : null}
        </div>
    );
};

export default FormField;
