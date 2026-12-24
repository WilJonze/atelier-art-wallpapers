import { CollectionDefinition, CuratedCollectionId } from './types';

export const COLLECTIONS: CollectionDefinition[] = [
  {
    id: 'masterpieces',
    label: 'Iconic Masterpieces',
    subtitle: 'Van Gogh, Monet, Hokusai, Rembrandt & celebrated highlights',
    query: 'masterpiece painting',
    aicQuery: 'Van Gogh Monet Seurat Hokusai Hopper Cassatt Renoir',
    clevelandQuery: 'Monet',
    metQuery: 'Monet',
  },
  {
    id: 'impressionism',
    label: 'Impressionism',
    subtitle: 'Luminous brushwork, gardens & Parisian light',
    query: 'impressionism painting',
    aicQuery: 'Impressionism Monet Renoir Degas Pissarro Sisley',
    clevelandQuery: 'Impressionist',
    metQuery: 'Impressionism',
  },
  {
    id: 'ukiyoe',
    label: 'Japanese Ukiyo-e',
    subtitle: 'Woodblock prints by Hokusai, Hiroshige & Utamaro',
    query: 'ukiyo-e woodblock print',
    aicQuery: 'Hokusai Hiroshige woodblock print Japan',
    clevelandQuery: 'Hokusai',
    metQuery: 'Hokusai',
  },
  {
    id: 'renaissance',
    label: 'Old Masters',
    subtitle: 'Renaissance, Baroque & Dutch Golden Age canvases',
    query: 'renaissance baroque painting',
    aicQuery: 'Renaissance Baroque Rembrandt El Greco Botticelli',
    clevelandQuery: 'Rembrandt',
    metQuery: 'Rembrandt',
  },
  {
    id: 'landscapes',
    label: 'Landscapes',
    subtitle: 'Alpine peaks, coastal storms & pastoral horizons',
    query: 'landscape painting',
    aicQuery: 'landscape painting seascape mountains sky',
    clevelandQuery: 'landscape',
    metQuery: 'landscape',
  },
  {
    id: 'portraits',
    label: 'Portraits',
    subtitle: 'Expressive studies in portrait & figure painting',
    query: 'portrait painting',
    aicQuery: 'portrait painting oil on canvas',
    clevelandQuery: 'portrait',
    metQuery: 'portrait',
  },
  {
    id: 'modern',
    label: 'Modern & Abstract',
    subtitle: 'Bold color fields, Cubism, Bauhaus & early 20th century',
    query: 'modern abstract painting',
    aicQuery: 'Kandinsky Modigliani Cezanne Gauguin Klimt abstract',
    clevelandQuery: 'Cezanne',
    metQuery: 'Cezanne',
  },
];

export function findCollectionById(id: CuratedCollectionId): CollectionDefinition {
  return COLLECTIONS.find((c) => c.id === id) ?? COLLECTIONS[0];
}
