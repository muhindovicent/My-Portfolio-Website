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

  // Independent 10-second timeout rejection that covers both fetch() and response.json().
  // Fires regardless of AbortController support, so a hanging request always rejects.
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      // Terminate the underlying request when AbortController is available.
      controller?.abort();
      reject(new DOMException('Aborted', 'AbortError'));
    }, REQUEST_TIMEOUT_MS);
  });

  try {
    // Race the full fetch + JSON parse against the timeout so a hang at either stage
    // still rejects after REQUEST_TIMEOUT_MS total elapsed time.
    const result = await Promise.race([
      (async () => {
        const res = await fetch(API_BASE + path, { signal: controller?.signal });
        if (!res.ok) throw new Error('API responded ' + res.status);
        return await res.json();
      })(),
      timeoutPromise
    ]);

    clearTimeout(timeoutId);
    if (cacheKey && result && result.data != null) cacheSet(cacheKey, result.data, effectiveTtl);
    return { data: result && result.data, fromCache: false, error: null };
  } catch (err) {
    // Clear the timer and abort any still-hanging request; never cache a timed-out response.
    clearTimeout(timeoutId);
    controller?.abort();
    return { data: null, fromCache: false, error: err };
  }
}
