/**
 * routes/testMultiple.js
 * POST /test-multiple — Batch API key validation (up to 10 keys).
 * Keys are tested concurrently with a concurrency cap to avoid flooding.
 */

const express = require('express');
const router = express.Router();
const { testApiKey } = require('../core/keyTester');
const { validateBatchRequest, maskApiKey } = require('../middleware/validator');
const cache = require('../cache/resultCache');

const CONCURRENCY_LIMIT = 5; // Max parallel tests at once

router.post('/', validateBatchRequest, async (req, res) => {
  const { keys, skip_cache } = req.body;

  console.log(`[Batch] Testing ${keys.length} keys`);

  const results = await runWithConcurrency(
    keys,
    CONCURRENCY_LIMIT,
    async (keyConfig, index) => {
      const { api_key, base_url, provider_hint, auth_type, test_endpoint, custom_headers } = keyConfig;
      const maskedKey = maskApiKey(api_key);

      // Cache check
      const ck = cache.cacheKey(api_key, base_url, test_endpoint);
      if (!skip_cache) {
        const cached = cache.get(ck);
        if (cached) {
          return { index, key_masked: maskedKey, ...cached, cached: true };
        }
      }

      try {
        const result = await testApiKey({ api_key, base_url, provider_hint, auth_type, test_endpoint, custom_headers });

        if (!['server_error', 'unreachable'].includes(result.status)) {
          cache.set(ck, result);
        }

        return { index, key_masked: maskedKey, ...result, cached: false };
      } catch (err) {
        return {
          index,
          key_masked: maskedKey,
          status: 'unknown',
          confidence: 0,
          http_status: null,
          provider_detected: 'unknown',
          auth_type_used: 'unknown',
          message: `Error: ${err.message}`,
          cached: false,
        };
      }
    }
  );

  // Sort results by original index
  results.sort((a, b) => a.index - b.index);

  return res.json({
    total: keys.length,
    results,
    summary: summarizeBatch(results),
  });
});

/**
 * Run tasks with a concurrency limit.
 */
async function runWithConcurrency(items, limit, fn) {
  const results = [];
  let idx = 0;

  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current], current);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Summarize batch results.
 */
function summarizeBatch(results) {
  const summary = { active: 0, invalid: 0, forbidden: 0, rate_limited_but_valid: 0, unknown: 0, server_error: 0, unreachable: 0 };
  for (const r of results) {
    if (r.status in summary) summary[r.status]++;
    else summary.unknown++;
  }
  return summary;
}

module.exports = router;
