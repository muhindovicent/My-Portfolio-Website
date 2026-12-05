// Production fetch layer for public content API.
// Extracted from dist/public-content.js so it can be unit-tested independently.
import { cacheGet, cacheSet, CACHE_TTL_MS } from './cache.js';

const API_BASE = '/api/public';
const REQUEST_TIMEOUT_MS = 10000;

/**
 * Fetch JSON from the public API with short-lived caching.
 *
 * @param {string} path - API path (e.g. '/projects')
 * @param {Object} options
 * @param {string} [options.cacheKey] - cache key; if set, cached results are returned
 * @param {number} [options.ttl] - cache TTL in ms (defaults to CACHE_TTL_MS)
 * @returns {Promise<{data: unknown, fromCache: boolean, error: Error|null}>}
 */
export async function fetchJson(path, options = {}) {
  const { cacheKey, ttl } = options;
  const effectiveTtl = ttl || CACHE_TTL_MS;

  if (cacheKey) {
    const cached = cacheGet(cacheKey);
    if (cached != null) return { data: cached, fromCache: true, error: null };
  }

  let controller;
  try {
    controller = new AbortController();
  } catch {
    controller = null;
  }

  // Timeout promise that rejects after REQUEST_TIMEOUT_MS regardless of AbortController support
  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => reject(new DOMException('Aborted', 'AbortError')), REQUEST_TIMEOUT_MS);
  });

  try {
    const res = await Promise.race([
      fetch(API_BASE + path, { signal: controller?.signal }),
      timeoutPromise
    ]);
    
    if (!res.ok) throw new Error('API responded ' + res.status);
    
    const json = await Promise.race([
      res.json(),
      new Promise((_, reject) => {
        controller?.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError'))
        );
      })
    ]);
    
    if (cacheKey && json && json.data != null) cacheSet(cacheKey, json.data, effectiveTtl);
    return { data: json && json.data, fromCache: false, error: null };
  } catch (err) {
    return { data: null, fromCache: false, error: err };
  }
}
