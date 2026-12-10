/**
 * Shared formatting utilities for Vietnamese currency, numbers, percentages, and file sizes.
 * All functions use strict TypeScript types and preserve existing UI formatting behavior.
 */

export type CurrencySuffixMode = 'symbol' | 'đ' | '₫';

export interface FormatVNDOptions {
  /** Fallback text when amount is null, undefined, or NaN (default: '0 ₫') */
  fallback?: string;
  /**
   * Formatting mode:
   * - 'symbol' (default): Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 })
   * - 'đ': `${n.toLocaleString('vi-VN')} đ`
   * - '₫': `${n.toLocaleString('vi-VN')} ₫`
   */
  suffix?: CurrencySuffixMode;
}

const vndCurrencyFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const viNumberFormatter = new Intl.NumberFormat('vi-VN');

/**
 * Format a numeric amount as Vietnamese Dong (VNĐ).
 */
export function formatVND(
  amount?: number | null,
  options?: FormatVNDOptions
): string {
  const fallback = options?.fallback ?? '0 ₫';
  if (amount === undefined || amount === null || Number.isNaN(amount)) {
    return fallback;
  }
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  if (options?.suffix === 'đ') {
    return `${numeric.toLocaleString('vi-VN')} đ`;
  }
  if (options?.suffix === '₫') {
    return `${numeric.toLocaleString('vi-VN')} ₫`;
  }
  return vndCurrencyFormatter.format(numeric);
}

/**
 * Format large VNĐ amounts into compact Vietnamese units (tỷ, tr, k) for charts and KPIs.
 */
export function formatCompactVND(value?: number | null): string {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) return '0';

  if (Math.abs(numeric) >= 1_000_000_000) {
    return `${(numeric / 1_000_000_000).toFixed(2).replace(/\.00$/, '')} tỷ`;
  }
  if (Math.abs(numeric) >= 1_000_000) {
    return `${(numeric / 1_000_000).toFixed(1).replace(/\.0$/, '')} tr`;
  }
  if (Math.abs(numeric) >= 1_000) {
    return `${(numeric / 1_000).toFixed(0)}k`;
  }
  return String(numeric || 0);
}

/**
 * Format filter/slider prices in short Vietnamese form (e.g. "15 triệu", "500.000đ").
 */
export function formatPriceShort(value?: number): string {
  if (value === undefined) return '';
  if (value >= 1_000_000) {
    const m = value / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)} triệu`;
  }
  return `${value.toLocaleString('vi-VN')}đ`;
}

/**
 * Format an integer or decimal using Vietnamese locale grouping.
 */
export function formatNumber(num?: number | null): string {
  return viNumberFormatter.format(num || 0);
}

/**
 * Format a ratio (0..1) as a percentage string (e.g. 0.125 -> "12.5%").
 */
export function formatPercent(
  ratio?: number | null,
  fractionDigits = 1
): string {
  return `${(Number(ratio || 0) * 100).toFixed(fractionDigits)}%`;
}

/**
 * Format a byte count into KB or MB for upload previews.
 */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1_048_576) {
    return `${(bytes / 1_048_576).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
