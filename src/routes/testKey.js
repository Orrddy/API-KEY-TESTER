/**
 * routes/testKey.js
 * POST /test-api-key — Single API key validation endpoint.
 */

const express = require('express');
const router = express.Router();
const { testApiKey } = require('../core/keyTester');
const { validateSingleRequest, maskApiKey } = require('../middleware/validator');
const cache = require('../cache/resultCache');

router.post('/', validateSingleRequest, async (req, res) => {
  const {
    api_key,
    base_url,
    provider_hint,
    auth_type,
    test_endpoint,
    custom_headers,
    skip_cache,
  } = req.body;

  const maskedKey = maskApiKey(api_key);

  // ── Cache lookup ──────────────────────────────────────────────────────────
  const ck = cache.cacheKey(api_key, base_url, test_endpoint);
  if (!skip_cache) {
    const cached = cache.get(ck);
    if (cached) {
      console.log(`[Route] Cache hit for key ${maskedKey}`);
      return res.json({ ...cached, cached: true });
    }
  }

  // ── Execute test ──────────────────────────────────────────────────────────
  try {
    const result = await testApiKey({
      api_key,
      base_url,
      provider_hint,
      auth_type,
      test_endpoint,
      custom_headers,
    });

    // Cache successful (non-error) results
    if (!['server_error', 'unreachable'].includes(result.status)) {
      cache.set(ck, result);
    }

    return res.json({ ...result, cached: false });
  } catch (err) {
    console.error(`[Route] Unexpected error for key ${maskedKey}:`, err);
    return res.status(500).json({
      status: 'unknown',
      confidence: 0,
      http_status: null,
      provider_detected: 'unknown',
      auth_type_used: 'unknown',
      message: `Internal error: ${err.message}`,
      cached: false,
    });
  }
});

module.exports = router;
