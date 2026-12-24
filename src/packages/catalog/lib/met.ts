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

async function fetchMetSearchIds(
  query: string,
  fetchFn: FetchLike,
  isHighlight: boolean,
  signal?: AbortSignal
): Promise<number[]> {
  throwIfAborted(signal);

  const params = new URLSearchParams({
    hasImages: 'true',
    ...(isHighlight ? { isHighlight: 'true' } : {}),
    q: query,
  });

  const searchRes = await fetchFn(`${MET_SEARCH_URL}?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  throwIfAborted(signal);

  if (!searchRes.ok) {
    throw new Error(`Met API error ${searchRes.status}`);
  }

  const searchJson = (await searchRes.json()) as MetSearchResponse;
  throwIfAborted(signal);

  return searchJson.objectIDs ?? [];
}

export async function searchMetArchive(
  query: string,
  fetchFn: FetchLike,
  options: { limit?: number; page?: number; signal?: AbortSignal } = {}
): Promise<ArchiveSearchResult> {
  throwIfAborted(options.signal);

  const limit = Math.min(options.limit ?? 8, 12);
  const page = options.page ?? 1;
  const start = (page - 1) * limit;
  const windowSize = limit + 4;
  const desiredCount = start + windowSize;

  const highlightIds = await fetchMetSearchIds(query, fetchFn, true, options.signal);
  let ids = highlightIds;
  let didFetchBroader = false;

  const mergeBroaderIds = async (throwWhenNoHighlightRowsForPage: boolean): Promise<number[]> => {
    didFetchBroader = true;
    try {
      const broaderIds = await fetchMetSearchIds(query, fetchFn, false, options.signal);
      if (broaderIds.length === 0) return [];
      const seenIds = new Set(ids);
      const added: number[] = [];
      for (const id of broaderIds) {
        if (!seenIds.has(id)) {
          seenIds.add(id);
          added.push(id);
        }
      }
      if (added.length > 0) {
        ids = [...ids, ...added];
      }
      return added;
    } catch (error) {
      rethrowIfCallerAborted(error, options.signal);
      if (throwWhenNoHighlightRowsForPage && highlightIds.length <= start) {
        throw error;
      }
      return [];
    }
  };

  if (highlightIds.length < desiredCount) {
    await mergeBroaderIds(true);
  }

  if (ids.length === 0 || start >= ids.length) {
    return { artworks: [], hasMore: false };
  }

  const firstSlice = ids.slice(start, start + windowSize);
  let consumedCount = firstSlice.length;
  const allOutcomes: MetObjectOutcome[] = await Promise.all(
    firstSlice.map((id) => fetchMetObject(id, fetchFn, options.signal))
  );
  throwIfAborted(options.signal);

  const countValid = (outcomes: MetObjectOutcome[]) =>
    outcomes.filter((outcome) => outcome.kind === 'artwork').length;
  const countErrors = (outcomes: MetObjectOutcome[]) =>
    outcomes.filter((outcome) => outcome.kind === 'error').length;

  // If hydrated public-domain yield is still below `limit` (e.g., many highlight objects
  // are restricted or missing images), pull one bounded follow-up batch from broader IDs.
  if (countValid(allOutcomes) < limit && countErrors(allOutcomes) === 0) {
    let extraIds: number[] = [];
    const needed = limit - countValid(allOutcomes) + 4;
    if (!didFetchBroader) {
      const addedBroader = await mergeBroaderIds(false);
      extraIds = addedBroader.slice(0, needed);
    } else if (start + consumedCount < ids.length) {
      extraIds = ids.slice(start + consumedCount, start + consumedCount + needed);
      consumedCount += extraIds.length;
    }

    if (extraIds.length > 0) {
      const extraOutcomes = await Promise.all(
        extraIds.map((id) => fetchMetObject(id, fetchFn, options.signal))
      );
      throwIfAborted(options.signal);
      allOutcomes.push(...extraOutcomes);
    }
  }

  const errorOutcomes = allOutcomes.filter(
    (outcome): outcome is Extract<MetObjectOutcome, { kind: 'error' }> =>
      outcome.kind === 'error'
  );
  const validArtworks = allOutcomes
    .filter(
      (outcome): outcome is Extract<MetObjectOutcome, { kind: 'artwork' }> =>
        outcome.kind === 'artwork'
    )
    .map((outcome) => outcome.artwork);

  if (validArtworks.length === 0 && errorOutcomes.length > 0) {
    throw new Error(errorOutcomes[0].message);
  }

  const artworks = validArtworks.slice(0, limit);
  const exhaustedIds = start + consumedCount >= ids.length;
  const hasMore =
    start + limit < ids.length && !(exhaustedIds && validArtworks.length <= limit);

  return {
    artworks,
    hasMore,
  };
}
