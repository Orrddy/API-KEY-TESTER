/**
 * resultCache.js
 * In-memory cache with TTL for API key test results.
 * Avoids hammering providers with the same key repeatedly.
 *
 * Cache key: hash(api_key + base_url + test_endpoint)
 * TTL: 60 seconds (configurable via CACHE_TTL_SECONDS env var)
 */

const crypto = require('crypto');

const TTL_MS = (parseInt(process.env.CACHE_TTL_SECONDS, 10) || 60) * 1000;
const MAX_ENTRIES = 500; // Prevent unbounded memory growth

const store = new Map(); // key → { result, expiresAt }

/**
 * Generate a stable cache key from request parameters.
 */
function cacheKey(apiKey, baseUrl, testEndpoint = '') {
  const raw = `${apiKey}|${(baseUrl || '').toLowerCase()}|${(testEndpoint || '').toLowerCase()}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

/**
 * Get a cached result. Returns null if missing or expired.
 */
function get(key) {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.result;
}

/**
 * Store a result in the cache.
 */
function set(key, result) {
  // Evict oldest entries if at capacity
  if (store.size >= MAX_ENTRIES) {
    const firstKey = store.keys().next().value;
    store.delete(firstKey);
  }
  store.set(key, { result, expiresAt: Date.now() + TTL_MS });
}

/**
 * Clear the entire cache (useful for testing).
 */
function clear() {
  store.clear();
}

/**
 * Cache stats (for monitoring endpoint).
 */
function stats() {
  return { size: store.size, maxEntries: MAX_ENTRIES, ttlMs: TTL_MS };
}

// Periodic cleanup of expired entries every 2 minutes
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of store.entries()) {
    if (now > v.expiresAt) store.delete(k);
  }
}, 2 * 60 * 1000);

module.exports = { cacheKey, get, set, clear, stats };
