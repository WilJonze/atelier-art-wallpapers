import { isBrowserDomRuntime } from './runtime';

/**
 * Standard mobile browser User-Agent for native image fetches.
 * Cloudflare on museum IIIF CDNs (e.g. www.artic.edu) rejects Android's default
 * Dalvik/* and custom app User-Agent strings with HTTP 403.
 */
const NATIVE_ARTWORK_IMAGE_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

/**
 * Image Accept header omitting image/avif so Android BitmapFactory (API 24-30)
 * and .jpg Photo exports never receive undecodable AVIF responses.
 */
const NATIVE_ARTWORK_IMAGE_ACCEPT =
  'image/jpeg,image/png,image/webp,image/*,*/*;q=0.8';

const NATIVE_ARTWORK_IMAGE_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'User-Agent': NATIVE_ARTWORK_IMAGE_USER_AGENT,
  Accept: NATIVE_ARTWORK_IMAGE_ACCEPT,
});

interface ArtworkImageSource {
  uri: string;
  headers?: Readonly<Record<string, string>>;
}

export function getNativeArtworkImageHeaders(): Readonly<Record<string, string>> {
  return NATIVE_ARTWORK_IMAGE_HEADERS;
}

/**
 * Builds an expo-image compatible source object.
 * Attaches browser-compatible headers on native runtimes only; Web keeps plain
 * `{ uri }` so `<img>` loads never trigger CORS preflights.
 */
export function buildArtworkImageSource(
  uri: string,
  isWeb: boolean = isBrowserDomRuntime()
): ArtworkImageSource {
  if (isWeb) {
    return { uri };
  }
  return {
    uri,
    headers: NATIVE_ARTWORK_IMAGE_HEADERS,
  };
}
