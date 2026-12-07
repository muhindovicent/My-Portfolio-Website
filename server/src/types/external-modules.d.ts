declare module '../../../../dist/fetchJson.js' {
  export function fetchJson(
    path: string,
    options?: { cacheKey?: string; ttl?: number }
  ): Promise<{ data: unknown; fromCache: boolean; error: Error | null }>;
  export const REQUEST_TIMEOUT_MS: number;
}

declare module '../../../../dist/cache.js' {
  export const CACHE_TTL_MS: number;
  export function cacheGet(key: string): unknown;
  export function cacheSet(key: string, value: unknown, ttl?: number): void;
}

declare module 'supertest' {
  function request(app: unknown): any;
  export default request;
  export { request };
}
