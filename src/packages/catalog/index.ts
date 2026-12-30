import {
  createCatalog,
  type ArchiveHealth,
  type Artwork,
  type CollectionDefinition,
  type CuratedCollectionId,
  type FetchArtworksParams,
  type FetchLike,
  type GalleryPageResult,
  type MuseumSource,
} from './catalog';

import {
  buildArtworkImageSource,
  getNativeArtworkImageHeaders,
} from './lib/imageRequest';

export type {
  ArchiveHealth,
  Artwork,
  CollectionDefinition,
  CuratedCollectionId,
  FetchArtworksParams,
  FetchLike,
  GalleryPageResult,
  MuseumSource,
};

const defaultCatalog = createCatalog();

export const fetchGalleryPage = defaultCatalog.fetchGalleryPage;
export const fetchArtworks = defaultCatalog.fetchArtworks;
export const getArtworkById = defaultCatalog.getArtworkById;
export const getCuratedHighlights = defaultCatalog.getCuratedHighlights;
export const getCollections = defaultCatalog.getCollections;
export const getCollectionById = defaultCatalog.getCollectionById;
export { buildArtworkImageSource, getNativeArtworkImageHeaders };
