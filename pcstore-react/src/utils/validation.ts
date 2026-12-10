/**
 * Shared validation helpers for forms, phone numbers, emails, URLs, serial numbers, and image uploads.
 */

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Returns true if value is null, undefined, or a whitespace-only string.
 */
export function isBlank(val: unknown): boolean {
  return (
    val === null ||
    val === undefined ||
    (typeof val === 'string' && val.trim().length === 0)
  );
}

/**
 * Validate standard email format.
 */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Validate Vietnamese phone numbers (10-11 digits starting with 0 or +84).
 */
export function isValidPhoneVN(phone: string): boolean {
  const cleaned = phone.replace(/[\s.-]/g, '');
  return /^(0|\+84)[0-9]{9,10}$/.test(cleaned);
}

/**
 * Validate HTTP/HTTPS URL strings.
 */
export function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validate a warranty serial number (S/N) input.
 * Returns an error message string if invalid, or null if valid.
 */
export function validateSerialInput(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) {
    return 'Vui lòng nhập mã Serial (S/N) để tra cứu.';
  }
  if (clean.length < 3) {
    return 'Mã Serial phải có ít nhất 3 ký tự.';
  }
  if (clean.length > 100) {
    return 'Mã Serial không được vượt quá 100 ký tự.';
  }
  return null;
}

/**
 * Validate an uploaded image file's MIME type and size limit.
 */
export function validateImageFile(
  file: File,
  maxSizeMB = 32
): ImageValidationResult {
  if (!file.type.startsWith('image/')) {
    return {
      valid: false,
      error: 'Tệp tải lên không phải là ảnh hợp lệ (PNG, JPG, WEBP, GIF,...)',
    };
  }
  const maxSizeInBytes = maxSizeMB * 1024 * 1024;
  if (file.size > maxSizeInBytes) {
    return {
      valid: false,
      error: `Dung lượng ảnh vượt quá giới hạn tối đa cho phép (${maxSizeMB}MB)`,
    };
  }
  return { valid: true };
}
