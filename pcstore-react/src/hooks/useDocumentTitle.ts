import { useEffect } from 'react';

export const DEFAULT_STORE_TITLE = 'PCStore - Linh kiện & Xây dựng cấu hình PC';
export const STORE_TITLE_SUFFIX = 'PCStore';
export const ADMIN_TITLE_SUFFIX = 'Quản trị PCStore';

export interface UseDocumentTitleOptions {
  /** Tiền tố thêm trước tiêu đề (tùy chọn) */
  prefix?: string;
  /** Hậu tố thêm sau tiêu đề (mặc định: "PCStore"). Truyền false hoặc "" để không thêm hậu tố. */
  suffix?: string | false;
  /** Ký tự phân cách giữa tiêu đề và hậu tố (mặc định: " | ") */
  separator?: string;
  /** Khôi phục về tiêu đề mặc định khi component unmount (mặc định: false) */
  restoreOnUnmount?: boolean;
}

export function formatDocumentTitle(
  title: string,
  options: Omit<UseDocumentTitleOptions, 'restoreOnUnmount'> = {}
): string {
  const { prefix, suffix = STORE_TITLE_SUFFIX, separator = ' | ' } = options;
  const trimmedTitle = title.trim();

  if (!trimmedTitle) {
    return DEFAULT_STORE_TITLE;
  }

  let formatted = prefix && prefix.trim() ? `${prefix.trim()} ${trimmedTitle}` : trimmedTitle;

  if (suffix && typeof suffix === 'string' && suffix.trim()) {
    const trimmedSuffix = suffix.trim();
    if (!formatted.endsWith(trimmedSuffix)) {
      formatted = `${formatted}${separator}${trimmedSuffix}`;
    }
  }

  return formatted;
}

/**
 * Hook gọn nhẹ để cập nhật `document.title` cho từng trang.
 * Truyền `null` hoặc `undefined` nếu chưa muốn cập nhật ở lần render hiện tại.
 */
export function useDocumentTitle(
  title: string | null | undefined,
  options: UseDocumentTitleOptions = {}
): void {
  const {
    prefix,
    suffix = STORE_TITLE_SUFFIX,
    separator = ' | ',
    restoreOnUnmount = false,
  } = options;

  useEffect(() => {
    if (title == null) return;
    document.title = formatDocumentTitle(title, { prefix, suffix, separator });
  }, [title, prefix, suffix, separator]);

  useEffect(() => {
    if (!restoreOnUnmount) return;
    return () => {
      document.title = DEFAULT_STORE_TITLE;
    };
  }, [restoreOnUnmount]);
}

export default useDocumentTitle;
