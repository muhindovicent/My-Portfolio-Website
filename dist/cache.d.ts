export const CACHE_TTL_MS: number;
export function cacheGet(key: string): unknown;
export function cacheSet(key: string, value: unknown, ttl?: number): void;
