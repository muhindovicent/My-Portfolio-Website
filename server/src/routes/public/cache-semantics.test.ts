import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Import the REAL fetchJson and cache implementation from dist/
import { fetchJson } from '../../../../dist/fetchJson.js';
import { cacheGet, cacheSet, CACHE_TTL_MS } from '../../../../dist/cache.js';

const REQUEST_TIMEOUT_MS = 10000;

describe('cache semantics — real fetchJson cache behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
    vi.useRealTimers();
  });

  describe('fresh cache hit', () => {
    it('returns cached data without calling fetch', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, data: { items: ['a', 'b'] } }),
      });
      global.fetch = fetchMock;

      // First call populates cache using REAL cacheSet
      const first = await fetchJson('/api/test', { cacheKey: 'test:key' });
      expect(first.fromCache).toBe(false);
      expect(first.data).toEqual({ items: ['a', 'b'] });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Second call returns from cache using REAL cacheGet
      const second = await fetchJson('/api/test', { cacheKey: 'test:key' });
      expect(second.fromCache).toBe(true);
      expect(second.data).toEqual({ items: ['a', 'b'] });
      // fetch should NOT be called again
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('cacheGet returns null for nonexistent key', () => {
      expect(cacheGet('nonexistent')).toBeNull();
    });

    it('CACHE_TTL_MS is 5 minutes', () => {
      expect(CACHE_TTL_MS).toBe(5 * 60 * 1000);
    });
  });

  describe('request timeout', () => {
    it('returns timeout error when fetch hangs beyond REQUEST_TIMEOUT_MS (10s)', async () => {
      vi.useFakeTimers();

      // Create a fetch that never resolves, but responds to abort signal
      const fetchMock = vi.fn().mockImplementation(
        (_url: string, options?: { signal?: AbortSignal }) => {
          return new Promise((resolve, reject) => {
            options?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            );
          });
        }
      );
      global.fetch = fetchMock;

      // Start the fetch in the background (don't await yet)
      const promise = fetchJson('/api/test', { cacheKey: 'test:timeout' });

      // Advance time past REQUEST_TIMEOUT_MS (10 seconds)
      vi.advanceTimersByTime(REQUEST_TIMEOUT_MS);

      // Now the abort should have fired and fetchJson should have returned
      const result = await promise;

      expect(result.error).toBeDefined();
      expect(result.data).toBeNull();
      expect(result.fromCache).toBe(false);

      vi.useRealTimers();
    });

    it('does not populate cache when request times out', async () => {
      vi.useFakeTimers();

      const fetchMock = vi.fn().mockImplementation(
        (_url: string, options?: { signal?: AbortSignal }) => {
          return new Promise((_, reject) => {
            options?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            );
          });
        }
      );
      global.fetch = fetchMock;

      const promise = fetchJson('/api/test', { cacheKey: 'test:timeout-nocache' });

      // Advance past request timeout
      vi.advanceTimersByTime(REQUEST_TIMEOUT_MS);

      const result = await promise;

      expect(result.error).toBeDefined();
      expect(result.fromCache).toBe(false);

      // After abort, the cache should NOT have been populated
      expect(cacheGet('test:timeout-nocache')).toBeNull();

      vi.useRealTimers();
    });

    it('custom cache TTL does not modify request timeout', async () => {
      vi.useFakeTimers();

      const fetchMock = vi.fn().mockImplementation(
        (_url: string, options?: { signal?: AbortSignal }) => {
          return new Promise((_, reject) => {
            options?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            );
          });
        }
      );
      global.fetch = fetchMock;

      // Use a very short cache TTL but the request timeout should still be REQUEST_TIMEOUT_MS
      const promise = fetchJson('/api/test', { cacheKey: 'test:short-ttl', ttl: 100 });

      // Advance past cache TTL (100ms) but NOT past request timeout (10s)
      vi.advanceTimersByTime(100);

      // Fetch should still be pending (not timed out yet)

      // Now advance past request timeout
      vi.advanceTimersByTime(REQUEST_TIMEOUT_MS - 100);

      const result = await promise;

      expect(result.error).toBeDefined();
      expect(result.data).toBeNull();

      vi.useRealTimers();
    });

    it('successful fetch with valid response returns data without error', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, data: { value: 'success' } }),
      });
      global.fetch = fetchMock;

      const result = await fetchJson('/api/test', { cacheKey: 'test:success' });

      expect(result.error).toBeNull();
      expect(result.data).toEqual({ value: 'success' });
      expect(result.fromCache).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('HTTP error response returns error without populating cache', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ ok: false, message: 'Not found' }),
      });
      global.fetch = fetchMock;

      const result = await fetchJson('/api/test', { cacheKey: 'test:http-error' });

      expect(result.error).toBeDefined();
      expect(result.error!.message).toBe('API responded 404');
      expect(result.data).toBeNull();
      expect(result.fromCache).toBe(false);

      // Cache should NOT have been populated
      expect(cacheGet('test:http-error')).toBeNull();
    });

    it('response headers arrive but json() never resolves - times out', async () => {
      // Create a fetch that resolves with headers but json() never resolves,
      // and responds to abort signal
      const fetchMock = vi.fn().mockImplementation(
        (_url: string, options?: { signal?: AbortSignal }) => {
          return new Promise((resolve, reject) => {
            options?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            );
            resolve({
              ok: true,
              json: async () => {
                return new Promise(() => {}); // json() never resolves
              },
            });
          });
        }
      );
      global.fetch = fetchMock;

      const start = Date.now();
      const result = await fetchJson('/api/test', { cacheKey: 'test:json-hang' });
      const elapsed = Date.now() - start;

      expect(result.error).toBeDefined();
      expect(result.data).toBeNull();
      expect(result.fromCache).toBe(false);
      // Should time out after REQUEST_TIMEOUT_MS (10s), allow some variance
      expect(elapsed).toBeGreaterThanOrEqual(REQUEST_TIMEOUT_MS - 500);
      expect(elapsed).toBeLessThan(15000);
    });

    it('fetch hangs without AbortController - still times out', async () => {
      vi.useFakeTimers();

      // Delete AbortController to simulate environment without it
      const originalAbortController = global.AbortController;
      delete (global as any).AbortController;

      try {
        const fetchMock = vi.fn().mockImplementation(
          () => new Promise(() => {}) // never resolves
        );
        global.fetch = fetchMock;

        const promise = fetchJson('/api/test', { cacheKey: 'test:no-abortcontroller' });

        // Advance past request timeout
        vi.advanceTimersByTime(REQUEST_TIMEOUT_MS);

        const result = await promise;

        expect(result.error).toBeDefined();
        expect(result.data).toBeNull();
        expect(result.fromCache).toBe(false);

        // Restore AbortController
        global.AbortController = originalAbortController;
      } finally {
        global.AbortController = originalAbortController;
        vi.useRealTimers();
      }
    });
  });

  describe('failed live request', () => {
    it('returns error when live request fails and no cache exists', async () => {
      const fetchMock = vi.fn().mockRejectedValue(new Error('Network error'));
      global.fetch = fetchMock;

      const result = await fetchJson('/api/test', { cacheKey: 'test:fail' });

      expect(result.error).toBeDefined();
      expect(result.error!.message).toBe('Network error');
      expect(result.data).toBeNull();
      expect(result.fromCache).toBe(false);
    });

    it('never claims a live request failed when no live request was made', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, data: { value: 'cached' } }),
      });
      global.fetch = fetchMock;

      // First call populates cache using REAL cacheSet
      await fetchJson('/api/test', { cacheKey: 'test:nocall' });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Second call hits cache - fetch is NOT called even though it would fail
      fetchMock.mockRejectedValueOnce(new Error('Should not be called'));
      const result = await fetchJson('/api/test', { cacheKey: 'test:nocall' });
      expect(result.fromCache).toBe(true);
      expect(result.data).toEqual({ value: 'cached' });
      expect(result.error).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('cache expiry behavior', () => {
    it('returns error when cache is expired and live request fails (no stale data served)', async () => {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ ok: true, data: { value: 'fresh data' } }),
        })
        .mockRejectedValueOnce(new Error('Live request failed'));
      global.fetch = fetchMock;

      // Populate cache with short TTL
      const first = await fetchJson('/api/test', { cacheKey: 'test:stale', ttl: 1 });
      expect(first.fromCache).toBe(false);
      expect(first.data).toEqual({ value: 'fresh data' });

      // Wait for cache to expire
      await new Promise((r) => setTimeout(r, 10));

      // Expired cache + failed fetch = error (no stale data served)
      const second = await fetchJson('/api/test', { cacheKey: 'test:stale', ttl: 1 });
      expect(second.fromCache).toBe(false);
      expect(second.data).toBeNull();
      expect(second.error).toBeDefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('returns cached data when cache is still valid and fetch would fail', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, data: { value: 'cached' } }),
      });
      global.fetch = fetchMock;

      // First call populates cache using REAL cacheSet
      await fetchJson('/api/test', { cacheKey: 'test:validcache' });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Second call hits cache - fetch is NOT called even though its would fail
      fetchMock.mockRejectedValueOnce(new Error('Should not be called'));
      const result = await fetchJson('/api/test', { cacheKey: 'test:validcache' });
      expect(result.fromCache).toBe(true);
      expect(result.data).toEqual({ value: 'cached' });
      expect(result.error).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('no available data', () => {
    it('returns null data with no error when API returns empty data', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, data: null }),
      });
      global.fetch = fetchMock;

      const result = await fetchJson('/api/test', { cacheKey: 'test:nodata' });

      expect(result.error).toBeNull();
      expect(result.data).toBeNull();
      expect(result.fromCache).toBe(false);
    });
  });

  describe('cache key isolation', () => {
    it('different cache keys are independent', async () => {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ ok: true, data: { value: 'first' } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ ok: true, data: { value: 'second' } }),
        });
      global.fetch = fetchMock;

      const first = await fetchJson('/api/test', { cacheKey: 'key:one' });
      const second = await fetchJson('/api/test', { cacheKey: 'key:two' });

      expect(first.data).toEqual({ value: 'first' });
      expect(second.data).toEqual({ value: 'second' });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('custom TTL', () => {
    it('respects custom TTL for cache expiry', async () => {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ ok: true, data: { value: 'short' } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ ok: true, data: { value: 'long-1' } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ ok: true, data: { value: 'long-2' } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ ok: true, data: { value: 'long-3' } }),
        });
      global.fetch = fetchMock;

      // Short TTL - expires quickly
      const first = await fetchJson('/api/test', { cacheKey: 'test:short', ttl: 1 });
      await new Promise((r) => setTimeout(r, 10));
      const second = await fetchJson('/api/test', { cacheKey: 'test:short', ttl: 1 });
      expect(second.fromCache).toBe(false); // expired, re-fetched

      // Long TTL - still valid
      const third = await fetchJson('/api/test', { cacheKey: 'test:long', ttl: 60000 });
      const fourth = await fetchJson('/api/test', { cacheKey: 'test:long', ttl: 60000 });
      expect(fourth.fromCache).toBe(true); // not expired
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });
});
