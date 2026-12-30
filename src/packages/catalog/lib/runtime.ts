export function isBrowserDomRuntime(): boolean {
  if (typeof globalThis === 'undefined') return false;
  const candidate = globalThis as { window?: unknown; document?: unknown };
  return (
    typeof candidate.window !== 'undefined' &&
    typeof candidate.document === 'object' &&
    candidate.document !== null
  );
}
