import { Artwork, FetchLike } from './types';

const MET_SEARCH_URL = 'https://collectionapi.metmuseum.org/public/collection/v1.1/search';
const MET_OBJECT_BASE = 'https://collectionapi.metmuseum.org/public/collection/v1/objects';

interface MetSearchResponse {
  total: number;
  objectIDs: number[] | null;
}

interface MetObjectRaw {
  objectID: number;
  isPublicDomain?: boolean;
  primaryImage?: string;
  primaryImageSmall?: string;
  title?: string;
  artistDisplayName?: string;
  culture?: string;
  objectDate?: string;
  medium?: string;
  dimensions?: string;
  department?: string;
  classification?: string;
  creditLine?: string;
  objectURL?: string;
}

function normalizeMetArtwork(item: MetObjectRaw): Artwork | null {
  if (!item.isPublicDomain || !item.primaryImage) {
    return null;
  }

  return {
    id: `met-${item.objectID}`,
    source: 'met',
    sourceName: 'The Metropolitan Museum of Art',
    title: item.title?.trim() || 'Untitled',
    artist: item.artistDisplayName?.trim() || item.culture?.trim() || 'Unknown Artist',
    date: item.objectDate?.trim() || 'Date unknown',
    medium: item.medium?.trim() || 'Fine art',
    dimensions: item.dimensions?.trim() || undefined,
    department: item.department?.trim() || undefined,
    style: item.classification?.trim() || undefined,
    description: item.creditLine?.trim()
      ? `${item.department ? `${item.department}. ` : ''}${item.creditLine.trim()}`
      : undefined,
    imageUrl: item.primaryImage,
    thumbnailUrl: item.primaryImageSmall || item.primaryImage,
    museumUrl: item.objectURL || `https://www.metmuseum.org/art/collection/search/${item.objectID}`,
    dominantColor: '#2D2722',
  };
}

async function fetchMetObject(
  objectId: number,
  fetchFn: FetchLike,
  signal?: AbortSignal
): Promise<Artwork | null> {
  try {
    const response = await fetchFn(`${MET_OBJECT_BASE}/${objectId}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok) return null;
    const raw = (await response.json()) as MetObjectRaw;
    return normalizeMetArtwork(raw);
  } catch {
    return null;
  }
}

export async function searchMetArchive(
  query: string,
  fetchFn: FetchLike,
  options: { limit?: number; page?: number; signal?: AbortSignal } = {}
): Promise<Artwork[]> {
  const limit = Math.min(options.limit ?? 8, 12);
  const page = options.page ?? 1;

  const params = new URLSearchParams({
    hasImages: 'true',
    isHighlight: 'true',
    q: query,
  });

  const searchRes = await fetchFn(`${MET_SEARCH_URL}?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    signal: options.signal,
  });

  if (!searchRes.ok) {
    throw new Error(`Met API error ${searchRes.status}`);
  }

  const searchJson = (await searchRes.json()) as MetSearchResponse;
  const ids = searchJson.objectIDs ?? [];
  if (ids.length === 0) return [];

  const start = (page - 1) * limit;
  const slice = ids.slice(start, start + limit + 4);

  const results = await Promise.all(
    slice.map((id) => fetchMetObject(id, fetchFn, options.signal))
  );

  return results
    .filter((art): art is Artwork => art !== null)
    .slice(0, limit);
}
