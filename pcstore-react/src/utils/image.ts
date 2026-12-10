/**
 * Product image URL parsing utilities.
 * Backend stores multiple product image URLs in a single semicolon-delimited string (`;`).
 */

/**
 * Split a semicolon-delimited `imageUrl` string (or array of strings) into a clean array of URLs.
 */
export function parseImageUrls(
  imageUrl?: string | null,
  images?: readonly string[]
): string[] {
  if (typeof imageUrl === 'string') {
    return imageUrl
      .split(';')
      .map((url) => url.trim())
      .filter(Boolean);
  }

  if (Array.isArray(images)) {
    return images
      .flatMap((entry) => (typeof entry === 'string' ? entry.split(';') : []))
      .map((url) => url.trim())
      .filter(Boolean);
  }

  return [];
}

/**
 * Extract the first non-empty image URL from a semicolon-delimited `imageUrl` string.
 */
export function getFirstImageUrl(imageUrl?: string | null): string | undefined {
  if (typeof imageUrl !== 'string' || !imageUrl) return undefined;
  const first = imageUrl
    .split(';')
    .map((u) => u.trim())
    .find(Boolean);
  return first || undefined;
}

/**
 * Extract the first valid product image URL (ignoring placeholder `example.com` URLs),
 * returning `fallback` when none is available.
 */
export function getValidFirstImageUrl(
  imageUrl?: string | null,
  fallback = ''
): string {
  const first = getFirstImageUrl(imageUrl);
  if (first && !first.includes('example.com')) {
    return first;
  }
  return fallback;
}
