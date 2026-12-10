/**
 * Shared Vietnamese date and date-time formatting utilities.
 */

/**
 * Format an ISO date string as `dd/MM/yyyy` in Vietnamese locale.
 */
export function formatDate(
  isoString?: string | null,
  fallback = '—'
): string {
  if (!isoString) return fallback;
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return isoString;
  }
}

/**
 * Format an ISO date-time string as `dd/MM/yyyy, HH:mm` (or locale equivalent) in Vietnamese locale.
 */
export function formatDateTime(
  isoString?: string | null,
  fallback = 'Chưa cập nhật'
): string {
  if (!isoString) return fallback;
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

/**
 * Format a date string using `toLocaleDateString('vi-VN', ...)` with hour and minute
 * (preserves exact output format used by warranty lookup and admin date-time cells).
 */
export function formatDateTimeVN(
  isoString?: string | null,
  fallback = '—'
): string {
  if (!isoString) return fallback;
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

/**
 * Alias for formatting date-only fields in admin pages (defaults to 'Chưa cập nhật').
 */
export function formatDateOnly(
  isoString?: string | null,
  fallback = 'Chưa cập nhật'
): string {
  return formatDate(isoString, fallback);
}

/**
 * Format a `YYYY-MM-DD` or ISO date string to `dd/MM/yyyy`.
 */
export function formatDateVN(
  isoDate?: string | null,
  fallback = '—'
): string {
  if (!isoDate) return fallback;
  const parts = isoDate.split('-');
  if (parts.length === 3 && parts[2].length === 2) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return formatDate(isoDate, fallback);
}

/**
 * Format review/comment timestamps (falls back to today's date when missing).
 */
export function formatReviewDate(isoStr?: string | null): string {
  if (!isoStr) return new Date().toLocaleDateString('vi-VN');
  return formatDateTime(isoStr, new Date().toLocaleDateString('vi-VN'));
}
