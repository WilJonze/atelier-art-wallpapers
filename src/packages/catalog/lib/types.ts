export type MuseumSource = 'aic' | 'cleveland' | 'met';

export type CuratedCollectionId =
  | 'masterpieces'
  | 'impressionism'
  | 'ukiyoe'
  | 'renaissance'
  | 'landscapes'
  | 'portraits'
  | 'modern';

export interface Artwork {
  id: string;
  source: MuseumSource;
  sourceName: string;
  title: string;
  artist: string;
  date: string;
  medium: string;
  dimensions?: string;
  department?: string;
  style?: string;
  description?: string;
  imageUrl: string;
  thumbnailUrl: string;
  museumUrl?: string;
  dominantColor: string;
  aspectRatio?: number; // width / height
}

export interface CollectionDefinition {
  id: CuratedCollectionId;
  label: string;
  subtitle: string;
  query: string;
  aicQuery: string;
  clevelandQuery: string;
  metQuery: string;
}

export interface ArchiveSearchResult {
  artworks: Artwork[];
  hasMore: boolean;
}

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
