import {
  createCatalog,
  type Artwork,
  type CollectionDefinition,
  type CuratedCollectionId,
  type FetchArtworksParams,
  type FetchLike,
  type MuseumSource,
} from './catalog';

export type {
  Artwork,
  CollectionDefinition,
  CuratedCollectionId,
  FetchArtworksParams,
  FetchLike,
  MuseumSource,
};

const defaultCatalog = createCatalog();

export const fetchArtworks = defaultCatalog.fetchArtworks;
export const getArtworkById = defaultCatalog.getArtworkById;
export const getCuratedHighlights = defaultCatalog.getCuratedHighlights;
export const getCollections = defaultCatalog.getCollections;
export const getCollectionById = defaultCatalog.getCollectionById;
