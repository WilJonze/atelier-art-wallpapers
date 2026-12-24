export function createAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) {
    return signal.reason;
  }

  const message =
    typeof signal?.reason === 'string' && signal.reason.length > 0
      ? signal.reason
      : 'The operation was aborted.';
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: unknown; code?: unknown };
  return candidate.name === 'AbortError' || candidate.code === 'ABORT_ERR';
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError(signal);
  }
}

export function rethrowIfCallerAborted(error: unknown, signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw isAbortError(error) ? error : createAbortError(signal);
  }
}
