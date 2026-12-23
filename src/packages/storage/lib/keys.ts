export const STORAGE_KEYS = {
  FAVORITES: 'atelier:favorites:v1',
  HISTORY: 'atelier:history:v1',
  SCHEDULE: 'atelier:schedule:v1',
  TODAY_ARTWORK: 'atelier:today:v1',
} as const;

export const MAX_HISTORY_ENTRIES = 60;

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
