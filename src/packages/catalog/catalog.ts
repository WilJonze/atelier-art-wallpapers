import { isAbortError, throwIfAborted } from './lib/abort';
import { searchAicArchive } from './lib/aic';
import { searchClevelandArchive } from './lib/cleveland';
import { COLLECTIONS, findCollectionById } from './lib/collections';
import { CURATED_HIGHLIGHTS } from './lib/curated';
import { interleaveArtworks, sortByOrientationPreference } from './lib/interleave';
import { searchMetArchive } from './lib/met';
import type {
  ArchiveSearchResult,
  Artwork,
  CollectionDefinition,
  CuratedCollectionId,
  FetchLike,
  MuseumSource,
} from './lib/types';

export type {
  Artwork,
  CollectionDefinition,
  CuratedCollectionId,
  FetchLike,
  MuseumSource,
};

export interface FetchArtworksParams {
  query?: string;
  collection?: CuratedCollectionId;
  source?: MuseumSource | 'all';
  page?: number;
  preferPortrait?: boolean;
  signal?: AbortSignal;
}

export interface ArchiveHealth {
  source: MuseumSource;
  sourceName: string;
  status: 'ok' | 'error';
  error?: string;
}

export interface GalleryPageResult {
  artworks: Artwork[];
  page: number;
  hasMore: boolean;
  usedHighlightsFallback: boolean;
  archives: ArchiveHealth[];
}

export interface Catalog {
  fetchGalleryPage(params: FetchArtworksParams): Promise<GalleryPageResult>;
  fetchArtworks(params: FetchArtworksParams): Promise<Artwork[]>;
  getArtworkById(artworkId: string): Artwork | undefined;
  getCuratedHighlights(): Artwork[];
  getCollections(): CollectionDefinition[];
  getCollectionById(id: CuratedCollectionId): CollectionDefinition;
}

export interface CreateCatalogDeps {
  fetch?: FetchLike;
  maxRememberedArtworks?: number;
}

const DEFAULT_MAX_REMEMBERED_ARTWORKS = 500;
const defaultFetch: FetchLike = (input, init) => fetch(input, init);
const curatedById = new Map<string, Artwork>(
  CURATED_HIGHLIGHTS.map((artwork) => [artwork.id, artwork])
);

const MUSEUM_ARCHIVE_NAMES: Record<MuseumSource, string> = {
  aic: 'Art Institute of Chicago',
  cleveland: 'Cleveland Museum of Art',
  met: 'The Metropolitan Museum of Art',
};

type ArchiveQueryOutcome =
  | {
      source: MuseumSource;
      sourceName: string;
      status: 'ok';
      artworks: Artwork[];
      hasMore: boolean;
    }
  | {
      source: MuseumSource;
      sourceName: string;
      status: 'error';
      error: string;
    };

async function runArchiveQuery(
  source: MuseumSource,
  queryFn: () => Promise<ArchiveSearchResult>,
  signal?: AbortSignal
): Promise<ArchiveQueryOutcome> {
  const sourceName = MUSEUM_ARCHIVE_NAMES[source];
  try {
    const result = await queryFn();
    throwIfAborted(signal);
    return {
      source,
      sourceName,
      status: 'ok',
      artworks: result.artworks,
      hasMore: result.hasMore,
    };
  } catch (error) {
    if (isAbortError(error, signal)) {
      throw error;
    }
    return {
      source,
      sourceName,
      status: 'error',
      error: error instanceof Error ? error.message : `${sourceName} request failed`,
    };
  }
}

export function createCatalog(deps: CreateCatalogDeps = {}): Catalog {
  const fetchFn = deps.fetch ?? defaultFetch;
  const rawMaxRemembered = deps.maxRememberedArtworks ?? DEFAULT_MAX_REMEMBERED_ARTWORKS;
  const maxRememberedArtworks = Number.isFinite(rawMaxRemembered)
    ? Math.max(0, Math.floor(rawMaxRemembered))
    : DEFAULT_MAX_REMEMBERED_ARTWORKS;
  const rememberedArtworks = new Map<string, Artwork>();

  function rememberArtworks(artworks: Artwork[]): void {
    if (maxRememberedArtworks === 0) return;

    for (const artwork of artworks) {
      if (curatedById.has(artwork.id)) continue;
      if (rememberedArtworks.has(artwork.id)) {
        rememberedArtworks.delete(artwork.id);
      }
      rememberedArtworks.set(artwork.id, artwork);
      while (rememberedArtworks.size > maxRememberedArtworks) {
        const oldestKey = rememberedArtworks.keys().next().value;
        if (oldestKey === undefined) break;
        rememberedArtworks.delete(oldestKey);
      }
    }
  }

  async function fetchGalleryPage(params: FetchArtworksParams): Promise<GalleryPageResult> {
    throwIfAborted(params.signal);

    const page =
      params.page !== undefined && Number.isFinite(params.page)
        ? Math.max(1, Math.floor(params.page))
        : 1;
    const source = params.source ?? 'all';
    const trimmedQuery = params.query?.trim() ?? '';
    const collection = params.collection ?? 'masterpieces';
    const collectionDef = findCollectionById(collection);

    const aicQuery = trimmedQuery || collectionDef.aicQuery;
    const clevelandQuery = trimmedQuery || collectionDef.clevelandQuery;
    const metQuery = trimmedQuery || collectionDef.metQuery;

    const tasks: Array<Promise<ArchiveQueryOutcome>> = [];

    if (source === 'all' || source === 'aic') {
      tasks.push(
        runArchiveQuery(
          'aic',
          () =>
            searchAicArchive(aicQuery, fetchFn, {
              limit: source === 'aic' ? 18 : 10,
              page,
              signal: params.signal,
            }),
          params.signal
        )
      );
    }

    if (source === 'all' || source === 'cleveland') {
      tasks.push(
        runArchiveQuery(
          'cleveland',
          () =>
            searchClevelandArchive(clevelandQuery, fetchFn, {
              limit: source === 'cleveland' ? 18 : 8,
              page,
              signal: params.signal,
            }),
          params.signal
        )
      );
    }

    if (source === 'all' || source === 'met') {
      tasks.push(
        runArchiveQuery(
          'met',
          () =>
            searchMetArchive(metQuery, fetchFn, {
              limit: source === 'met' ? 10 : 6,
              page,
              signal: params.signal,
            }),
          params.signal
        )
      );
    }

    const outcomes = await Promise.all(tasks);
    throwIfAborted(params.signal);

    const archives: ArchiveHealth[] = outcomes.map((outcome) =>
      outcome.status === 'ok'
        ? {
            source: outcome.source,
            sourceName: outcome.sourceName,
            status: 'ok',
          }
        : {
            source: outcome.source,
            sourceName: outcome.sourceName,
            status: 'error',
            error: outcome.error,
          }
    );

    const succeededArchives = outcomes.filter(
      (outcome): outcome is Extract<ArchiveQueryOutcome, { status: 'ok' }> =>
        outcome.status === 'ok'
    );
    const allFailed = succeededArchives.length === 0;

    const matchingHighlights =
      source === 'all'
        ? CURATED_HIGHLIGHTS
        : CURATED_HIGHLIGHTS.filter((artwork) => artwork.source === source);

    let merged = interleaveArtworks(succeededArchives.map((archive) => archive.artworks));
    let usedHighlightsFallback = false;

    if (
      !allFailed &&
      page === 1 &&
      !trimmedQuery &&
      collection === 'masterpieces' &&
      matchingHighlights.length > 0
    ) {
      merged = interleaveArtworks([matchingHighlights, merged]);
    }

    if (allFailed && page === 1 && !trimmedQuery && matchingHighlights.length > 0) {
      merged = [...matchingHighlights];
      usedHighlightsFallback = true;
    }

    const sorted = sortByOrientationPreference(merged, Boolean(params.preferPortrait));
    const hasMore =
      !usedHighlightsFallback &&
      succeededArchives.some((archive) => archive.hasMore);

    rememberArtworks(sorted);

    return {
      artworks: sorted,
      page,
      hasMore,
      usedHighlightsFallback,
      archives,
    };
  }

  return {
    fetchGalleryPage,

    async fetchArtworks(params: FetchArtworksParams): Promise<Artwork[]> {
      const result = await fetchGalleryPage(params);
      return result.artworks;
    },

    getArtworkById(artworkId: string): Artwork | undefined {
      const trimmedId = artworkId.trim();
      if (!trimmedId) return undefined;

      const remembered = rememberedArtworks.get(trimmedId);
      if (remembered) {
        rememberedArtworks.delete(trimmedId);
        rememberedArtworks.set(trimmedId, remembered);
        return remembered;
      }

      return curatedById.get(trimmedId);
    },

    getCuratedHighlights(): Artwork[] {
      return [...CURATED_HIGHLIGHTS];
    },

    getCollections(): CollectionDefinition[] {
      return [...COLLECTIONS];
    },

    getCollectionById(id: CuratedCollectionId): CollectionDefinition {
      return findCollectionById(id);
    },
  };
}
