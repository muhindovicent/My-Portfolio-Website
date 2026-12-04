// Short-lived cache for public content API responses.
// The cache is in-memory (per browser tab) and expires after CACHE_TTL_MS.
//
// IMPORTANT: There is NO automatic cache invalidation when an administrator
// publishes, unpublishes, or edits content via the admin/Studio UI. Updated
// content becomes visible on the public site only after:
//
//   1. The 5-minute (300,000 ms) cache TTL expires, OR
//   2. The visitor clears their browser cache / hard-refreshes the page.
//
// Do NOT claim instant updates. Content changes take up to 5 minutes to
// appear publicly unless the visitor manually refreshes.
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
