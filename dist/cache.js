// Short-lived cache for public content API responses.
// Refreshed after publishing changes; never presents stale data as live.
export const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

const cache = new Map();

export function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

export function cacheSet(key, value, ttl) {
  cache.set(key, { value, expiry: Date.now() + (ttl || CACHE_TTL_MS) });
}
