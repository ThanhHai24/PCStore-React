import { useState, useCallback, useRef } from 'react';
import type React from 'react';

export type FieldValidator<T, K extends keyof T = keyof T> = (
    value: T[K],
    values: T
) => string | undefined | null;

export type ValidationRules<T> = {
    [K in keyof T]?: FieldValidator<T, K>;
};

export type FormErrors<T> = Partial<Record<keyof T, string>>;
export type FormTouched<T> = Partial<Record<keyof T, boolean>>;

export interface UseFormValidationOptions<T> {
    rules: ValidationRules<T>;
    /** Optional mapping from field key to tab ID (for multi-tab modals) */
    fieldTabMap?: Partial<Record<keyof T, string>>;
    /** Callback to switch to the tab containing the first invalid field */
    onSwitchTab?: (tabId: string) => void;
    /** Optional ref scoping the DOM query for auto-focus & smooth scroll */
    containerRef?: React.RefObject<HTMLElement | null>;
}

const FOCUSABLE_SELECTOR =
    'input:not([type="hidden"]):not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

function isElementVisible(el: HTMLElement): boolean {
    if (el.offsetParent !== null) return true;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
}

/**
 * Finds the first invalid control ([aria-invalid="true"] or [data-field-error="true"])
 * inside the given container (or document), scrolls smoothly to it, and focuses it.
 */
export function focusFirstInvalidField(container?: HTMLElement | null): void {
    if (typeof document === 'undefined') return;
    const root: ParentNode = container || document;
    const candidates = Array.from(
        root.querySelectorAll<HTMLElement>('[aria-invalid="true"], [data-field-error="true"]')
    );

    const target = candidates.find(isElementVisible) ?? candidates[0];
    if (!target) return;

    target.scrollIntoView({ behavior: 'smooth', block: 'center' });

    const focusable = target.matches(FOCUSABLE_SELECTOR)
        ? target
        : target.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);

    if (focusable && typeof focusable.focus === 'function') {
        try {
            focusable.focus({ preventScroll: true });
        } catch {
            focusable.focus();
        }
    }
}

/**
 * Shared validation helpers (concise, Vietnamese-friendly checks).
 */
export const isBlank = (val: unknown): boolean =>
    val === null || val === undefined || (typeof val === 'string' && val.trim().length === 0);

export const isValidEmail = (email: string): boolean =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

export const isValidPhoneVN = (phone: string): boolean => {
    const cleaned = phone.replace(/[\s.-]/g, '');
    return /^(0|\+84)[0-9]{9,10}$/.test(cleaned);
};

export const isValidUrl = (url: string): boolean => {
    try {
        const parsed = new URL(url.trim());
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
};

/**
 * Centralized form validation hook with:
 * - field-level validation on blur (after interaction)
 * - instant error clearing on change
 * - full validation on submit with auto-scroll, auto-focus, and multi-tab switching
 */
export function useFormValidation<T extends Record<string, any>>(
    options: UseFormValidationOptions<T>
) {
    const [errors, setErrorsState] = useState<FormErrors<T>>({});
    const [touched, setTouched] = useState<FormTouched<T>>({});

    // Keep latest options in ref so callbacks remain referentially stable
    const optionsRef = useRef(options);
    optionsRef.current = options;

    const validateField = useCallback(
        <K extends keyof T>(field: K, value: T[K], allValues: T): string | undefined => {
            const validator = optionsRef.current.rules[field];
            const message = validator ? validator(value, allValues) || undefined : undefined;

            setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
            setErrorsState((prev) => {
                if (!message) {
                    if (!(field in prev)) return prev;
                    const next = { ...prev };
                    delete next[field];
                    return next;
                }
                if (prev[field] === message) return prev;
                return { ...prev, [field]: message };
            });

            return message;
        },
        []
    );

    const handleBlur = useCallback(
        <K extends keyof T>(field: K, values: T): string | undefined => {
            return validateField(field, values[field], values);
        },
        [validateField]
    );

    const clearFieldError = useCallback(<K extends keyof T>(field: K) => {
        setErrorsState((prev) => {
            if (!(field in prev)) return prev;
            const next = { ...prev };
            delete next[field];
            return next;
        });
    }, []);

    const setFieldError = useCallback(<K extends keyof T>(field: K, message?: string) => {
        setErrorsState((prev) => {
            if (!message) {
                if (!(field in prev)) return prev;
                const next = { ...prev };
                delete next[field];
                return next;
            }
            return { ...prev, [field]: message };
        });
    }, []);

    const setErrors = useCallback((nextErrors: FormErrors<T>) => {
        setErrorsState(nextErrors);
    }, []);

    const resetErrors = useCallback(() => {
        setErrorsState({});
        setTouched({});
    }, []);

    const validateAll = useCallback(
        (values: T, overrideRules?: ValidationRules<T>): boolean => {
            const activeRules = overrideRules ?? optionsRef.current.rules;
            const nextErrors: FormErrors<T> = {};
            const nextTouched: FormTouched<T> = {};
            let firstInvalidField: keyof T | null = null;

            for (const key of Object.keys(activeRules) as Array<keyof T>) {
                const validator = activeRules[key];
                if (!validator) continue;
                nextTouched[key] = true;
                const errMsg = validator(values[key], values);
                if (errMsg) {
                    nextErrors[key] = errMsg;
                    if (firstInvalidField === null) {
                        firstInvalidField = key;
                    }
                }
            }

            setTouched((prev) => ({ ...prev, ...nextTouched }));
            setErrorsState(nextErrors);

            if (firstInvalidField !== null) {
                const { fieldTabMap, onSwitchTab, containerRef } = optionsRef.current;
                const targetTab = fieldTabMap?.[firstInvalidField];

                if (targetTab && onSwitchTab) {
                    onSwitchTab(targetTab);
                    // Wait for tab panel to mount before scrolling & focusing
                    window.setTimeout(() => {
                        requestAnimationFrame(() => {
                            focusFirstInvalidField(containerRef?.current);
                        });
                    }, 50);
                } else {
                    requestAnimationFrame(() => {
                        focusFirstInvalidField(containerRef?.current);
                    });
                }

                return false;
            }

            return true;
        },
        []
    );

    const hasErrors = Object.keys(errors).length > 0;

    return {
        errors,
        touched,
        hasErrors,
        validateField,
        handleBlur,
        validateAll,
        clearFieldError,
        setFieldError,
        setErrors,
        resetErrors,
    };
}

export default useFormValidation;
