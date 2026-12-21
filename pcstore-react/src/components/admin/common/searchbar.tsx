import React, { useState, useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';

export interface SearchBarProps {
    value?: string;
    onChange?: (value: string) => void;
    onSearch?: (value: string) => void;
    onClear?: () => void;
    placeholder?: string;
    className?: string;
    size?: 'sm' | 'md' | 'lg';
    disabled?: boolean;
    autoFocus?: boolean;
    debounceMs?: number;
}

export const SearchBar: React.FC<SearchBarProps> = ({
    value: externalValue,
    onChange,
    onSearch,
    onClear,
    placeholder = 'Tìm kiếm...',
    className = '',
    size = 'md',
    disabled = false,
    autoFocus = false,
    debounceMs = 400,
}) => {
    const [internalValue, setInternalValue] = useState(externalValue || '');
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastEmittedValueRef = useRef<string>(externalValue || '');
    const onChangeRef = useRef(onChange);

    useEffect(() => {
        onChangeRef.current = onChange;
    }, [onChange]);

    useEffect(() => {
        if (externalValue !== undefined && externalValue !== lastEmittedValueRef.current) {
            if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
                debounceTimerRef.current = null;
            }
            lastEmittedValueRef.current = externalValue;
            setInternalValue(externalValue);
        }
    }, [externalValue]);

    useEffect(() => {
        return () => {
            if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
            }
        };
    }, []);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setInternalValue(val);

        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }

        if (debounceMs <= 0) {
            lastEmittedValueRef.current = val;
            onChangeRef.current?.(val);
            return;
        }

        debounceTimerRef.current = setTimeout(() => {
            debounceTimerRef.current = null;
            lastEmittedValueRef.current = val;
            onChangeRef.current?.(val);
        }, debounceMs);
    };

    const handleClear = () => {
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }
        setInternalValue('');
        lastEmittedValueRef.current = '';
        onChangeRef.current?.('');
        onClear?.();
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
                debounceTimerRef.current = null;
            }
            if (internalValue !== lastEmittedValueRef.current) {
                lastEmittedValueRef.current = internalValue;
                onChangeRef.current?.(internalValue);
            }
            if (onSearch && onSearch !== onChange) {
                onSearch(internalValue);
            }
        }
    };

    const sizeStyles = {
        sm: 'py-1.5 pl-8 pr-7 text-xs rounded-md',
        md: 'py-2 pl-9 pr-8 text-sm rounded-md',
        lg: 'py-2.5 pl-10 pr-9 text-base rounded-md',
    };

    const iconSizes = {
        sm: 'w-3.5 h-3.5 left-2.5',
        md: 'w-4 h-4 left-3',
        lg: 'w-5 h-5 left-3.5',
    };

    const clearSizes = {
        sm: 'right-2 p-0.5',
        md: 'right-2.5 p-0.5',
        lg: 'right-3 p-1',
    };

    return (
        <div className={`relative flex items-center ${className}`}>
            <Search
                className={`absolute top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none transition-colors group-focus-within:text-blue-500 ${iconSizes[size]}`}
            />
            <input
                type="text"
                value={internalValue}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                disabled={disabled}
                autoFocus={autoFocus}
                className={`w-full bg-white border border-slate-200 text-slate-800 placeholder-slate-400 font-normal transition-colors focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 hover:border-slate-300 disabled:bg-slate-50 disabled:cursor-not-allowed ${sizeStyles[size]}`}
            />
            {internalValue && (
                <button
                    type="button"
                    onClick={handleClear}
                    className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-100 transition-colors cursor-pointer ${clearSizes[size]}`}
                    title="Xóa tìm kiếm"
                >
                    <X className="w-3.5 h-3.5" />
                </button>
            )}
        </div>
    );
};

export default SearchBar;