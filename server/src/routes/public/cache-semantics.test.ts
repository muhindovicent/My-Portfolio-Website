import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Replicate the cache logic from dist/public-content.js for unit testing
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const REQUEST_TIMEOUT_MS = 10000;

const cache = new Map();

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(key, value, ttl) {
  cache.set(key, { value, expiry: Date.now() + (ttl || CACHE_TTL_MS) });
}

async function fetchJson(path, options = {}) {
  const cacheKey = options.cacheKey;
  const ttl = options.ttl || CACHE_TTL_MS;

  if (cacheKey) {
    const cached = cacheGet(cacheKey);
    if (cached != null) return { data: cached, fromCache: true, error: null };
  }

  let controller;
  try {
    controller = new AbortController();
  } catch (e) {
    controller = null;
  }
  const timer = setTimeout(() => { if (controller) controller.abort(); }, REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(path, { signal: controller ? controller.signal : undefined });
    clearTimeout(timer);
    if (!res.ok) throw new Error('API responded ' + res.status);
    const json = await res.json();
    if (cacheKey && json && json.data != null) cacheSet(cacheKey, json.data, ttl);
    return { data: json && json.data, fromCache: false, error: null };
  } catch (err) {
    clearTimeout(timer);
    return { data: null, fromCache: false, error: err };
  }
}

describe('cache semantics — fetchJson cache behavior', () => {
  beforeEach(() => {
    cache.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
    cache.clear();
  });

  describe('fresh cache hit', () => {
    it('returns cached data without calling fetch', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, data: { items: ['a', 'b'] } }),
      });
      global.fetch = fetchMock;

      // First call populates cache
      const first = await fetchJson('/api/test', { cacheKey: 'test:key' });
      expect(first.fromCache).toBe(false);
      expect(first.data).toEqual({ items: ['a', 'b'] });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Second call returns from cache
      const second = await fetchJson('/api/test', { cacheKey: 'test:key' });
      expect(second.fromCache).toBe(true);
      expect(second.data).toEqual({ items: ['a', 'b'] });
      // fetch should NOT be called again
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('returns null from cacheGet when key does not exist', () => {
      expect(cacheGet('nonexistent')).toBeNull();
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

      // Populate cache with very short TTL (1ms)
      const first = await fetchJson('/api/test', { cacheKey: 'test:expire', ttl: 1 });
      expect(first.fromCache).toBe(false);
      expect(first.data).toEqual({ value: 'fresh' });

      // Wait for cache to expire
      await new Promise(r => setTimeout(r, 10));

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

      // First call populates cache
      await fetchJson('/api/test', { cacheKey: 'test:nocall' });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Make fetch throw on second call - should NOT be called because cache hit
      fetchMock.mockRejectedValueOnce(new Error('Should not be called'));

      const result = await fetchJson('/api/test', { cacheKey: 'test:nocall' });
      expect(result.fromCache).toBe(true);
      expect(result.data).toEqual({ value: 'cached' });
      expect(result.error).toBeNull();
      // fetchMock should still only have been called once
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('stale fallback after failed live request', () => {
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
      await new Promise(r => setTimeout(r, 10));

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

      // First call populates cache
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
      await new Promise(r => setTimeout(r, 10));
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
