import type { Artwork } from '../../catalog';

export function pickDailyArtwork(
  pool: Artwork[],
  recentIds: string[],
  date: Date = new Date()
): Artwork | null {
  if (pool.length === 0) return null;

  const recentSet = new Set(recentIds);
  const freshPool = pool.filter((item) => !recentSet.has(item.id));
  const candidates = freshPool.length > 0 ? freshPool : pool;

  const dayKey =
    date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
  const index = dayKey % candidates.length;
  return candidates[index];
}
