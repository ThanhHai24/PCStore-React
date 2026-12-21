/**
 * Shared API error extraction utilities (strict TypeScript, no `any`).
 */

interface ErrorPayload {
  detail?: unknown;
  message?: unknown;
  error?: unknown;
  title?: unknown;
  errors?: unknown;
}

interface HttpErrorShape {
  response?: {
    data?: unknown;
  };
  data?: unknown;
  detail?: unknown;
  message?: unknown;
  error?: unknown;
  errors?: unknown;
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

function extractMessageFromPayload(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  const p = payload as ErrorPayload;

  if (isRecord(p.errors)) {
    const fieldMessages = Object.values(p.errors)
      .map(asNonEmptyString)
      .filter((v): v is string => v !== null);
    if (fieldMessages.length > 0) {
      return fieldMessages.join('; ');
    }
  } else if (Array.isArray(p.errors)) {
    const listMessages = p.errors
      .map((item) =>
        isRecord(item)
          ? asNonEmptyString(item.defaultMessage) ?? asNonEmptyString(item.message) ?? asNonEmptyString(item.detail)
          : asNonEmptyString(item)
      )
      .filter((v): v is string => v !== null);
    if (listMessages.length > 0) {
      return listMessages.join('; ');
    }
  }

  return (
    asNonEmptyString(p.detail) ??
    asNonEmptyString(p.message) ??
    asNonEmptyString(p.error) ??
    asNonEmptyString(p.title)
  );
}

/**
 * If a raw error string is a serialized JSON ProblemDetail/API error payload
 * (e.g. `{"detail":"...","status":409,"title":"Conflict"}`), extract the human-readable message.
 */
export function formatErrorMessageText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const extracted = extractMessageFromPayload(parsed);
      if (extracted) return extracted;
    } catch {
      // Not valid JSON; keep original text
    }
  }

  return trimmed;
}

/**
 * Extract the most accurate Vietnamese error message from a Spring Boot / Axios / Fetch error.
 */
export function extractApiErrorMessage(
  err: unknown,
  fallback = 'Đã xảy ra lỗi không xác định. Vui lòng thử lại.'
): string {
  if (!err) return fallback;
  if (typeof err === 'string') {
    const formatted = formatErrorMessageText(err);
    return formatted || fallback;
  }

  if (isRecord(err)) {
    const shape = err as HttpErrorShape;
    const responseData = isRecord(shape.response) ? shape.response.data : undefined;

    const fromResponse =
      typeof responseData === 'string'
        ? formatErrorMessageText(responseData)
        : extractMessageFromPayload(responseData);

    const fromDirectData =
      typeof shape.data === 'string'
        ? formatErrorMessageText(shape.data)
        : extractMessageFromPayload(shape.data);

    const fromSelf = extractMessageFromPayload(shape);

    const candidate = fromResponse || fromDirectData || fromSelf;
    if (candidate) {
      return formatErrorMessageText(candidate);
    }
  }

  return fallback;
}
