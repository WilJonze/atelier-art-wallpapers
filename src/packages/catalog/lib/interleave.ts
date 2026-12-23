import { Artwork } from './types';

export function interleaveArtworks(lists: Artwork[][]): Artwork[] {
  const seen = new Set<string>();
  const result: Artwork[] = [];
  const maxLen = Math.max(0, ...lists.map((l) => l.length));

  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      const item = list[i];
      if (!item) continue;
      const key = `${item.title.toLowerCase()}::${item.artist.toLowerCase()}`;
      if (!seen.has(item.id) && !seen.has(key)) {
        seen.add(item.id);
        seen.add(key);
        result.push(item);
      }
    }
  }

  return result;
}

export function sortByOrientationPreference(
  artworks: Artwork[],
  preferPortrait: boolean
): Artwork[] {
  if (!preferPortrait) return artworks;
  return [...artworks].sort((a, b) => {
    const aPortrait = a.aspectRatio !== undefined && a.aspectRatio <= 1.05 ? 0 : 1;
    const bPortrait = b.aspectRatio !== undefined && b.aspectRatio <= 1.05 ? 0 : 1;
    return aPortrait - bPortrait;
  });
}
