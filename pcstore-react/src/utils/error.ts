/**
 * Shared API error extraction utilities (strict TypeScript, no `any`).
 */

interface ErrorPayload {
  message?: unknown;
  error?: unknown;
}

interface HttpErrorShape {
  response?: {
    data?: ErrorPayload;
  };
  data?: ErrorPayload;
  message?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return null;
}

/**
 * Extract the most accurate Vietnamese error message from a Spring Boot / Axios / Fetch error.
 */
export function extractApiErrorMessage(
  err: unknown,
  fallback = 'Đã xảy ra lỗi không xác định. Vui lòng thử lại.'
): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err.trim() || fallback;

  if (isRecord(err)) {
    const shape = err as HttpErrorShape;
    const responseData = isRecord(shape.response) && isRecord(shape.response.data)
      ? shape.response.data
      : undefined;
    const directData = isRecord(shape.data) ? shape.data : undefined;

    const candidate =
      asNonEmptyString(responseData?.message) ??
      asNonEmptyString(responseData?.error) ??
      asNonEmptyString(directData?.message) ??
      asNonEmptyString(shape.message);

    if (candidate) {
      return candidate;
    }
  }

  return fallback;
}
