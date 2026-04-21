/**
 * keyTester.js
 * Main orchestrator that ties together all modules:
 * provider detection → auth building → request → classify → score
 */

const { detectProvider } = require('./providerRegistry');
const { buildAuth, getAllAuthStrategies } = require('./authBuilder');
const { executeRequest } = require('./requestEngine');
const { classify, detectErrorInBody } = require('./responseClassifier');
const { computeConfidence } = require('./confidenceScorer');
const { findPlugin } = require('../plugins');
const { validateUrl } = require('../middleware/ssrfProtection');
const { maskApiKey } = require('../middleware/validator');

/**
 * Test a single API key.
 *
 * @param {object} params
 * @param {string} params.api_key
 * @param {string} params.base_url
 * @param {string} [params.provider_hint]
 * @param {string} [params.auth_type]       - 'bearer'|'x-api-key'|'query'|'auto'
 * @param {string} [params.test_endpoint]
 * @param {object} [params.custom_headers]
 * @returns {Promise<object>} Standardized result object
 */
async function testApiKey({ api_key, base_url, provider_hint, auth_type, test_endpoint, custom_headers }) {
  const maskedKey = maskApiKey(api_key);
  console.log(`[Tester] Testing key ${maskedKey} against ${base_url}`);

  // ── Step 1: SSRF protection ──────────────────────────────────────────────
  try {
    await validateUrl(base_url);
  } catch (err) {
    return buildResult({
      status: 'invalid',
      confidence: 100,
      httpStatus: null,
      providerDetected: 'unknown',
      authTypeUsed: 'none',
      message: `Security check failed: ${err.message}`,
    });
  }

  // ── Step 2: Provider detection ───────────────────────────────────────────
  const providerMatch = detectProvider(base_url, provider_hint);
  const providerName = providerMatch?.providerName || 'unknown';
  const providerConfig = providerMatch?.config || {};

  console.log(`[Tester] Provider: ${providerName}`);

  // ── Step 3: Check for custom plugin ─────────────────────────────────────
  const plugin = findPlugin(providerName, base_url);
  if (plugin) {
    console.log(`[Tester] Delegating to plugin: ${plugin.name}`);
    const pluginResult = await plugin.test(api_key, { baseUrl: base_url, providerConfig });
    return buildResult({
      ...pluginResult,
      providerDetected: providerName,
      authTypeUsed: auth_type || providerConfig.auth_type || 'plugin',
    });
  }

  // ── Step 4: Resolve test endpoint ────────────────────────────────────────
  const endpoint = test_endpoint || providerConfig.test_endpoint || '/';
  const method = providerConfig.method || 'GET';
  const errorKeys = providerConfig.error_keys || [];
  const providerExtraHeaders = providerConfig.extra_headers || {};

  // Merge provider-level extra headers with user custom headers
  const mergedCustomHeaders = { ...providerExtraHeaders, ...(custom_headers || {}) };

  const fullUrl = normalizeUrl(base_url, endpoint);

  // ── Step 5: Determine auth strategy ─────────────────────────────────────
  const resolvedAuthType = auth_type || providerConfig.auth_type || 'bearer';
  const configAuthMatch = resolvedAuthType === providerConfig.auth_type;

  if (resolvedAuthType === 'auto') {
    return await tryAutoAuth({
      api_key,
      fullUrl,
      method,
      mergedCustomHeaders,
      errorKeys,
      providerName,
      providerConfig,
      configAuthMatch: false,
    });
  }

  // ── Step 6: Build and execute request ───────────────────────────────────
  const { headers, queryParams } = buildAuth(api_key, resolvedAuthType, mergedCustomHeaders);

  const response = await executeRequest({ url: fullUrl, method, headers, queryParams });

  // ── Step 7: Classify response ────────────────────────────────────────────
  const { status, reason } = classify({
    httpStatus: response.httpStatus,
    body: response.body,
    isNetworkError: response.isNetworkError,
    errorKeys,
  });

  const { hasError: bodyHasError } = detectErrorInBody(response.body, errorKeys);

  // ── Step 8: Compute confidence ───────────────────────────────────────────
  const confidence = computeConfidence({
    status,
    httpStatus: response.httpStatus,
    providerMatched: !!providerMatch,
    bodyHasError,
    authWasGuessed: false,
    configAuthMatch,
  });

  return buildResult({
    status,
    confidence,
    httpStatus: response.httpStatus,
    providerDetected: providerName,
    authTypeUsed: resolvedAuthType,
    message: reason,
  });
}

/**
 * Auto-mode: try all auth strategies sequentially, pick the most meaningful.
 */
async function tryAutoAuth({
  api_key, fullUrl, method, mergedCustomHeaders, errorKeys,
  providerName, providerConfig,
}) {
  const strategies = getAllAuthStrategies(api_key, mergedCustomHeaders);
  let bestResult = null;

  for (const strategy of strategies) {
    console.log(`[Tester] Auto-mode trying: ${strategy.authType}`);

    const response = await executeRequest({
      url: fullUrl,
      method,
      headers: strategy.headers,
      queryParams: strategy.queryParams,
    });

    const { status, reason } = classify({
      httpStatus: response.httpStatus,
      body: response.body,
      isNetworkError: response.isNetworkError,
      errorKeys,
    });

    const { hasError: bodyHasError } = detectErrorInBody(response.body, errorKeys);

    // A definitive "active" result — stop trying
    if (status === 'active') {
      const confidence = computeConfidence({
        status,
        httpStatus: response.httpStatus,
        providerMatched: !!providerConfig.auth_type,
        bodyHasError,
        authWasGuessed: true,
        configAuthMatch: false,
      });

      return buildResult({
        status,
        confidence,
        httpStatus: response.httpStatus,
        providerDetected: providerName,
        authTypeUsed: `auto:${strategy.authType}`,
        message: `[Auto-detected auth: ${strategy.authType}] ${reason}`,
      });
    }

    // Store as best if it's better than what we have
    if (!bestResult || rankStatus(status) > rankStatus(bestResult.status)) {
      bestResult = {
        status,
        httpStatus: response.httpStatus,
        bodyHasError,
        authType: strategy.authType,
        reason,
      };
    }

    // Don't retry if unreachable
    if (status === 'unreachable') break;
  }

  // Return best found result
  const confidence = computeConfidence({
    status: bestResult.status,
    httpStatus: bestResult.httpStatus,
    providerMatched: !!providerConfig.auth_type,
    bodyHasError: bestResult.bodyHasError,
    authWasGuessed: true,
    configAuthMatch: false,
  });

  return buildResult({
    status: bestResult.status,
    confidence,
    httpStatus: bestResult.httpStatus,
    providerDetected: providerName,
    authTypeUsed: `auto:${bestResult.authType || 'unknown'}`,
    message: `[Auto mode, best result] ${bestResult.reason}`,
  });
}

/** Rank statuses for auto-mode selection (higher = more informative) */
function rankStatus(status) {
  const ranks = { active: 5, rate_limited_but_valid: 4, forbidden: 3, invalid: 2, server_error: 1, unknown: 0, unreachable: -1 };
  return ranks[status] ?? -1;
}

/** Normalize base_url + endpoint, avoiding double slashes */
function normalizeUrl(baseUrl, endpoint) {
  const base = baseUrl.replace(/\/+$/, '');
  const ep = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${base}${ep}`;
}

/** Build standardized result object */
function buildResult({ status, confidence, httpStatus, providerDetected, authTypeUsed, message }) {
  return {
    status,
    confidence: Math.max(0, Math.min(100, Math.round(confidence || 0))),
    http_status: httpStatus,
    provider_detected: providerDetected || 'unknown',
    auth_type_used: authTypeUsed || 'unknown',
    message,
    tested_at: new Date().toISOString(),
  };
}

module.exports = { testApiKey };
