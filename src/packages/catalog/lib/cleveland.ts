import { throwIfAborted } from './abort';
import { ArchiveSearchResult, Artwork, FetchLike } from './types';

const CLEVELAND_BASE = 'https://openaccess-api.clevelandart.org/api/artworks/';

interface ClevelandImageVariant {
  url?: string;
  width?: string | number;
  height?: string | number;
}

interface ClevelandArtworkRaw {
  id: number;
  title?: string;
  creation_date?: string | null;
  technique?: string | null;
  measurements?: string | null;
  department?: string | null;
  culture?: string[];
  wall_description?: string | null;
  tombstone?: string | null;
  url?: string | null;
  creators?: Array<{ description?: string | null }>;
  images?: {
    web?: ClevelandImageVariant;
    print?: ClevelandImageVariant;
    full?: ClevelandImageVariant;
  } | null;
}

interface ClevelandResponse {
  data?: ClevelandArtworkRaw[];
  info?: {
    total?: number;
  };
}

function normalizeClevelandArtwork(item: ClevelandArtworkRaw): Artwork | null {
  const highResUrl = item.images?.print?.url || item.images?.web?.url;
  const thumbUrl = item.images?.web?.url || highResUrl;

  if (!highResUrl || !thumbUrl) {
    return null;
  }

  const w = Number(item.images?.web?.width ?? item.images?.print?.width ?? 0);
  const h = Number(item.images?.web?.height ?? item.images?.print?.height ?? 0);
  const aspectRatio = w > 0 && h > 0 ? Number((w / h).toFixed(2)) : undefined;

  const rawArtist = item.creators?.[0]?.description?.trim();
  const artist = rawArtist
    ? rawArtist.replace(/\s*\([^)]*\)\s*$/, '').trim() || rawArtist
    : item.culture?.[0] || 'Unknown Artist';

  return {
    id: `cma-${item.id}`,
    source: 'cleveland',
    sourceName: 'Cleveland Museum of Art',
    title: item.title?.trim() || 'Untitled',
    artist,
    date: item.creation_date?.trim() || 'Date unknown',
    medium: item.technique?.trim() || 'Fine art',
    dimensions: item.measurements?.trim() || undefined,
    department: item.department?.trim() || undefined,
    style: item.culture?.[0] || undefined,
    description: item.wall_description?.trim() || item.tombstone?.trim() || undefined,
    imageUrl: highResUrl,
    thumbnailUrl: thumbUrl,
    museumUrl: item.url || `https://www.clevelandart.org/art/${item.id}`,
    dominantColor: '#2B2825',
    aspectRatio,
  };
}

export async function searchClevelandArchive(
  query: string,
  fetchFn: FetchLike,
  options: { limit?: number; page?: number; signal?: AbortSignal } = {}
): Promise<ArchiveSearchResult> {
  throwIfAborted(options.signal);

  const limit = options.limit ?? 14;
  const page = options.page ?? 1;
  const skip = (page - 1) * limit;

  const params = new URLSearchParams({
    cc0: '1',
    has_image: '1',
    limit: String(limit),
    skip: String(skip),
    q: query,
  });

  const response = await fetchFn(`${CLEVELAND_BASE}?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    signal: options.signal,
  });
  throwIfAborted(options.signal);

  if (!response.ok) {
    throw new Error(`Cleveland API error ${response.status}`);
  }

  const json = (await response.json()) as ClevelandResponse;
  throwIfAborted(options.signal);

  const rawRecords = json.data ?? [];
  const artworks = rawRecords
    .map(normalizeClevelandArtwork)
    .filter((art): art is Artwork => art !== null);

  const total = json.info?.total;
  const hasMore =
    typeof total === 'number' && Number.isFinite(total)
      ? rawRecords.length > 0 && skip + rawRecords.length < total
      : rawRecords.length >= limit;

  return { artworks, hasMore };
}
