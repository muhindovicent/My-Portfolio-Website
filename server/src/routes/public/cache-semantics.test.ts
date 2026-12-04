import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Import the REAL fetchJson and cache implementation from dist/
import { fetchJson } from '../../../../dist/fetchJson.js';
import { cacheGet, cacheSet, CACHE_TTL_MS } from '../../../../dist/cache.js';

describe('cache semantics — real fetchJson cache behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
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

  describe('expired cache', () => {
    it('treats expired cache as empty and re-fetches', async () => {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ ok: true, data: { value: 'fresh' } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ ok: true, data: { value: 'refreshed' } }),
        });
      global.fetch = fetchMock;

      // Populate cache with very short TTL (1ms) using REAL cacheSet
      const first = await fetchJson('/api/test', { cacheKey: 'test:expire', ttl: 1 });
      expect(first.fromCache).toBe(false);
      expect(first.data).toEqual({ value: 'fresh' });

      // Wait for cache to expire
      await new Promise((r) => setTimeout(r, 10));

      // Should re-fetch because cache expired
      const second = await fetchJson('/api/test', { cacheKey: 'test:expire', ttl: 1 });
      expect(second.fromCache).toBe(false);
      expect(second.data).toEqual({ value: 'refreshed' });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('failed live request', () => {
    it('returns error when live request fails and no cache exists', async () => {
      const fetchMock = vi.fn().mockRejectedValue(new Error('Network error'));
      global.fetch = fetchMock;

      const result = await fetchJson('/api/test', { cacheKey: 'test:fail' });

      expect(result.error).toBeDefined();
      expect(result.error.message).toBe('Network error');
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

      // Second call hits cache - fetch is NOT called even though fetchMock would fail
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

      // Second call hits cache - fetch is NOT called even though it would fail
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

  describe('request timeout', () => {
    it('returns timeout error when fetch hangs beyond TTL', async () => {
      // Create a fetch that never resolves, but responds to abort signal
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

      const start = Date.now();
      const result = await fetchJson('/api/test', { cacheKey: 'test:timeout', ttl: 50 });
      const elapsed = Date.now() - start;

      expect(result.error).toBeDefined();
      expect(result.data).toBeNull();
      expect(result.fromCache).toBe(false);
      // Should timeout at ~50ms, not wait forever
      expect(elapsed).toBeLessThan(5000);
    });
  });
});
