export function fetchJson(
  path: string,
  options?: { cacheKey?: string; ttl?: number }
): Promise<{ data: unknown; fromCache: boolean; error: Error | null }>;
export const REQUEST_TIMEOUT_MS: number;
