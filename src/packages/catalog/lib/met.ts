import { rethrowIfCallerAborted, throwIfAborted } from './abort';
import { ArchiveSearchResult, Artwork, FetchLike } from './types';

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

type MetObjectOutcome =
  | { kind: 'artwork'; artwork: Artwork }
  | { kind: 'skipped' }
  | { kind: 'error'; message: string };

async function fetchMetObject(
  objectId: number,
  fetchFn: FetchLike,
  signal?: AbortSignal
): Promise<MetObjectOutcome> {
  throwIfAborted(signal);

  try {
    const response = await fetchFn(`${MET_OBJECT_BASE}/${objectId}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    throwIfAborted(signal);

    if (!response.ok) {
      if (response.status === 404) {
        return { kind: 'skipped' };
      }
      return { kind: 'error', message: `Met object API error ${response.status}` };
    }

    const raw = (await response.json()) as MetObjectRaw;
    throwIfAborted(signal);

    const normalized = normalizeMetArtwork(raw);
    return normalized ? { kind: 'artwork', artwork: normalized } : { kind: 'skipped' };
  } catch (error) {
    rethrowIfCallerAborted(error, signal);
    return {
      kind: 'error',
      message: error instanceof Error ? error.message : 'Met object fetch failed',
    };
  }
}

export async function searchMetArchive(
  query: string,
  fetchFn: FetchLike,
  options: { limit?: number; page?: number; signal?: AbortSignal } = {}
): Promise<ArchiveSearchResult> {
  throwIfAborted(options.signal);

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
  throwIfAborted(options.signal);

  if (!searchRes.ok) {
    throw new Error(`Met API error ${searchRes.status}`);
  }

  const searchJson = (await searchRes.json()) as MetSearchResponse;
  throwIfAborted(options.signal);

  const ids = searchJson.objectIDs ?? [];
  const start = (page - 1) * limit;
  if (ids.length === 0 || start >= ids.length) {
    return { artworks: [], hasMore: false };
  }

  const slice = ids.slice(start, start + limit + 4);
  const outcomes = await Promise.all(
    slice.map((id) => fetchMetObject(id, fetchFn, options.signal))
  );
  throwIfAborted(options.signal);

  const errorOutcomes = outcomes.filter(
    (outcome): outcome is Extract<MetObjectOutcome, { kind: 'error' }> =>
      outcome.kind === 'error'
  );
  const validArtworks = outcomes
    .filter(
      (outcome): outcome is Extract<MetObjectOutcome, { kind: 'artwork' }> =>
        outcome.kind === 'artwork'
    )
    .map((outcome) => outcome.artwork);

  if (validArtworks.length === 0 && errorOutcomes.length > 0) {
    throw new Error(errorOutcomes[0].message);
  }

  const artworks = validArtworks.slice(0, limit);
  const exhaustedIds = start + slice.length >= ids.length;
  const hasMore =
    start + limit < ids.length && !(exhaustedIds && validArtworks.length <= limit);

  return {
    artworks,
    hasMore,
  };
}
