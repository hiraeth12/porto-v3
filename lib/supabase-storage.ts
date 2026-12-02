/**
 * Lightweight, zero-dependency Supabase Storage public URL utilities.
 *
 * Uses NEXT_PUBLIC_SUPABASE_URL only (safe for both Server and Client Components,
 * adds 0 KB of SDK code to the browser bundle, and never touches secret keys).
 */

export const PORTFOLIO_STORAGE_BUCKET = "portfolio-assets";

const RAW_SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
const NORMALIZED_SUPABASE_URL = RAW_SUPABASE_URL.replace(/\/+$/, "");

/**
 * Resolves the canonical public URL for an object stored in `portfolio-assets`.
 * Falls back cleanly to `localFallbackPath` if `NEXT_PUBLIC_SUPABASE_URL` is unset.
 */
export function getPortfolioAssetUrl(
  storagePath: string,
  localFallbackPath?: string,
): string {
  const cleanStoragePath = storagePath.replace(/^\/+/, "");
  if (!NORMALIZED_SUPABASE_URL) {
    return localFallbackPath ?? `/${cleanStoragePath}`;
  }
  return `${NORMALIZED_SUPABASE_URL}/storage/v1/object/public/${PORTFOLIO_STORAGE_BUCKET}/${cleanStoragePath}`;
}

/**
 * Appends Supabase Storage's `?download=<filename>` query parameter for remote
 * storage objects so cross-origin `<a href download>` links receive
 * `Content-Disposition: attachment` instead of navigating away.
 */
export function getAssetDownloadUrl(src: string, downloadName?: string): string {
  if (!src) return src;
  const isSupabasePublicObject = src.includes(
    `/storage/v1/object/public/${PORTFOLIO_STORAGE_BUCKET}/`,
  );
  if (!isSupabasePublicObject) {
    return src;
  }

  try {
    const url = new URL(src);
    if (downloadName && downloadName.trim().length > 0) {
      url.searchParams.set("download", downloadName.trim());
    } else {
      url.searchParams.set("download", "");
    }
    return url.toString();
  } catch {
    const sep = src.includes("?") ? "&" : "?";
    return downloadName
      ? `${src}${sep}download=${encodeURIComponent(downloadName)}`
      : `${src}${sep}download=`;
  }
}
