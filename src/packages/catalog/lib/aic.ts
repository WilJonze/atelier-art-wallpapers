import { throwIfAborted } from './abort';
import { ArchiveSearchResult, Artwork, FetchLike } from './types';

const AIC_BASE = 'https://api.artic.edu/api/v1/artworks';
const AIC_IIIF_DEFAULT = 'https://www.artic.edu/iiif/2';

interface AicArtworkRaw {
  id: number;
  title?: string;
  artist_title?: string | null;
  artist_display?: string | null;
  date_display?: string | null;
  medium_display?: string | null;
  dimensions?: string | null;
  department_title?: string | null;
  style_title?: string | null;
  description?: string | null;
  short_description?: string | null;
  image_id?: string | null;
  is_public_domain?: boolean;
  thumbnail?: { width?: number; height?: number } | null;
  color?: { h?: number; l?: number; s?: number } | null;
}

interface AicSearchResponse {
  data?: AicArtworkRaw[];
  config?: { iiif_url?: string };
  pagination?: {
    current_page?: number;
    total_pages?: number;
  };
}

function stripHtml(html?: string | null): string | undefined {
  if (!html) return undefined;
  const cleaned = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function hslToHex(h: number, s: number, l: number): string {
  const sNorm = Math.max(0, Math.min(100, s)) / 100;
  const lNorm = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lNorm - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (h >= 0 && h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function normalizeAicArtwork(
  item: AicArtworkRaw,
  iiifBase: string = AIC_IIIF_DEFAULT
): Artwork | null {
  if (!item.image_id || item.is_public_domain === false) {
    return null;
  }

  const width = item.thumbnail?.width;
  const height = item.thumbnail?.height;
  const aspectRatio =
    width && height && height > 0 ? Number((width / height).toFixed(2)) : undefined;
  const preferredWidth =
    typeof width === 'number' && Number.isFinite(width) && width > 0 && width < 1686
      ? 843
      : 1686;

  const dominantColor =
    item.color && typeof item.color.h === 'number'
      ? hslToHex(item.color.h, item.color.s ?? 30, Math.min(48, Math.max(18, item.color.l ?? 28)))
      : '#28262B';

  const artistName =
    item.artist_title?.trim() ||
    item.artist_display?.split('\n')[0]?.trim() ||
    'Unknown Artist';

  return {
    id: `aic-${item.id}`,
    source: 'aic',
    sourceName: 'Art Institute of Chicago',
    title: item.title?.trim() || 'Untitled',
    artist: artistName,
    date: item.date_display?.trim() || 'Date unknown',
    medium: item.medium_display?.trim() || 'Fine art',
    dimensions: item.dimensions?.trim() || undefined,
    department: item.department_title?.trim() || undefined,
    style: item.style_title?.trim() || undefined,
    description: stripHtml(item.short_description) || stripHtml(item.description),
    imageUrl: `${iiifBase}/${item.image_id}/full/${preferredWidth},/0/default.jpg`,
    thumbnailUrl: `${iiifBase}/${item.image_id}/full/843,/0/default.jpg`,
    museumUrl: `https://www.artic.edu/artworks/${item.id}`,
    dominantColor,
    aspectRatio,
  };
}

function isBrowserDomRuntime(): boolean {
  if (typeof globalThis === 'undefined') return false;
  const candidate = globalThis as { window?: unknown; document?: unknown };
  return (
    typeof candidate.window !== 'undefined' &&
    typeof candidate.document === 'object' &&
    candidate.document !== null
  );
}

export async function searchAicArchive(
  query: string,
  fetchFn: FetchLike,
  options: { limit?: number; page?: number; signal?: AbortSignal } = {}
): Promise<ArchiveSearchResult> {
  throwIfAborted(options.signal);

  const limit = options.limit ?? 16;
  const page = options.page ?? 1;
  const fields = [
    'id',
    'title',
    'artist_title',
    'artist_display',
    'date_display',
    'medium_display',
    'dimensions',
    'department_title',
    'style_title',
    'description',
    'short_description',
    'image_id',
    'is_public_domain',
    'thumbnail',
    'color',
  ].join(',');

  const params = new URLSearchParams({
    q: query,
    'query[term][is_public_domain]': 'true',
    fields,
    limit: String(limit),
    page: String(page),
  });

  const isBrowser = isBrowserDomRuntime();
  const headers: Record<string, string> = isBrowser
    ? { Accept: 'application/json' }
    : {
        Accept: 'application/json',
        'AIC-User-Agent': 'AtelierArtWallpapers/1.0 (mobile-app)',
      };

  const response = await fetchFn(`${AIC_BASE}/search?${params.toString()}`, {
    headers,
    ...(isBrowser ? { referrerPolicy: 'no-referrer' as const } : {}),
    signal: options.signal,
  });
  throwIfAborted(options.signal);

  if (!response.ok) {
    throw new Error(`AIC API error ${response.status}`);
  }

  const json = (await response.json()) as AicSearchResponse;
  throwIfAborted(options.signal);

  const iiifBase = json.config?.iiif_url || AIC_IIIF_DEFAULT;
  const rawRecords = json.data ?? [];
  const artworks = rawRecords
    .map((record) => normalizeAicArtwork(record, iiifBase))
    .filter((art): art is Artwork => art !== null);

  const currentPage = json.pagination?.current_page;
  const totalPages = json.pagination?.total_pages;
  const hasMore =
    typeof currentPage === 'number' &&
    typeof totalPages === 'number' &&
    Number.isFinite(currentPage) &&
    Number.isFinite(totalPages)
      ? rawRecords.length > 0 && currentPage < totalPages
      : rawRecords.length >= limit;

  return { artworks, hasMore };
}
