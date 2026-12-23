import { searchAicArchive } from './lib/aic';
import { searchClevelandArchive } from './lib/cleveland';
import { COLLECTIONS, findCollectionById } from './lib/collections';
import { CURATED_HIGHLIGHTS } from './lib/curated';
import { interleaveArtworks, sortByOrientationPreference } from './lib/interleave';
import { searchMetArchive } from './lib/met';
import type {
  Artwork,
  CollectionDefinition,
  CollectionId,
  FetchLike,
  MuseumSource,
} from './lib/types';

export type {
  Artwork,
  CollectionDefinition,
  CollectionId,
  FetchLike,
  MuseumSource,
};

export interface FetchArtworksParams {
  query?: string;
  collection?: CollectionId;
  source?: MuseumSource | 'all';
  page?: number;
  preferPortrait?: boolean;
  signal?: AbortSignal;
}

export interface Catalog {
  fetchArtworks(params: FetchArtworksParams): Promise<Artwork[]>;
  getCuratedHighlights(): Artwork[];
  getCollections(): CollectionDefinition[];
  getCollectionById(id: CollectionId): CollectionDefinition;
}

const defaultFetch: FetchLike = (input, init) => fetch(input, init);

export function createCatalog(deps: { fetch?: FetchLike } = {}): Catalog {
  const fetchFn = deps.fetch ?? defaultFetch;

  return {
    async fetchArtworks(params: FetchArtworksParams): Promise<Artwork[]> {
      const page = params.page ?? 1;
      const source = params.source ?? 'all';
      const trimmedQuery = params.query?.trim();
      const collectionDef = findCollectionById(params.collection ?? 'masterpieces');

      const aicQuery = trimmedQuery || collectionDef.aicQuery;
      const clevelandQuery = trimmedQuery || collectionDef.clevelandQuery;
      const metQuery = trimmedQuery || collectionDef.metQuery;

      const tasks: Array<Promise<Artwork[]>> = [];

      if (source === 'all' || source === 'aic') {
        tasks.push(
          searchAicArchive(aicQuery, fetchFn, {
            limit: source === 'aic' ? 18 : 10,
            page,
            signal: params.signal,
          }).catch(() => [])
        );
      }

      if (source === 'all' || source === 'cleveland') {
        tasks.push(
          searchClevelandArchive(clevelandQuery, fetchFn, {
            limit: source === 'cleveland' ? 18 : 8,
            page,
            signal: params.signal,
          }).catch(() => [])
        );
      }

      if (source === 'all' || source === 'met') {
        tasks.push(
          searchMetArchive(metQuery, fetchFn, {
            limit: source === 'met' ? 10 : 6,
            page,
            signal: params.signal,
          }).catch(() => [])
        );
      }

      const settled = await Promise.all(tasks);
      let merged = interleaveArtworks(settled);

      if (
        page === 1 &&
        !trimmedQuery &&
        (params.collection === 'masterpieces' || !params.collection) &&
        (source === 'all' || source === 'aic')
      ) {
        merged = interleaveArtworks([CURATED_HIGHLIGHTS, merged]);
      }

      if (merged.length === 0 && page === 1 && !trimmedQuery) {
        merged = [...CURATED_HIGHLIGHTS];
      }

      return sortByOrientationPreference(merged, Boolean(params.preferPortrait));
    },

    getCuratedHighlights(): Artwork[] {
      return [...CURATED_HIGHLIGHTS];
    },

    getCollections(): CollectionDefinition[] {
      return [...COLLECTIONS];
    },

    getCollectionById(id: CollectionId): CollectionDefinition {
      return findCollectionById(id);
    },
  };
}

const defaultCatalog = createCatalog();

export const fetchArtworks = defaultCatalog.fetchArtworks;
export const getCuratedHighlights = defaultCatalog.getCuratedHighlights;
export const getCollections = defaultCatalog.getCollections;
export const getCollectionById = defaultCatalog.getCollectionById;
