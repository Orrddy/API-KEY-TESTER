/**
 * responseClassifier.js
 * Intelligently classifies API key validity from HTTP status + response body.
 *
 * Status values:
 *   active               — Key is valid and working
 *   invalid              — Key is rejected / authentication failed
 *   forbidden            — Key is valid but lacks permission
 *   rate_limited_but_valid — Rate limit hit; key itself is valid
 *   server_error         — Remote server error (not key-related)
 *   unreachable          — Network-level failure
 *   unknown              — Can't determine from available signals
 */

// Generic error field names that providers use to signal failures
const COMMON_ERROR_KEYS = [
  'error',
  'errors',
  'message',
  'detail',
  'details',
  'err',
  'err_msg',
  'err_code',
  'status',
  'fault',
  'reason',
];

// Phrases that strongly indicate authentication failure in response bodies
const AUTH_FAILURE_PHRASES = [
  'invalid api key',
  'invalid_api_key',
  'authentication failed',
  'unauthorized',
  'unauthenticated',
  'invalid token',
  'token is invalid',
  'api key not found',
  'access denied',
  'invalid credentials',
  'authentication error',
  'authentication required',
  'could not authenticate',
  'not authenticated',
  'bad credentials',
  'permission denied',
  'invalid key',
];

/**
 * Check if a response body contains error-indicating keys from provider config
 * or common fallback keys.
 *
 * @param {*} body        - Parsed response body
 * @param {string[]} configErrorKeys - Provider-specific error keys
 * @returns {{ hasError: boolean, errorValue: any }}
 */
function detectErrorInBody(body, configErrorKeys = []) {
  if (!body || typeof body !== 'object') return { hasError: false, errorValue: null };

  const keysToCheck = [...new Set([...configErrorKeys, ...COMMON_ERROR_KEYS])];

  for (const key of keysToCheck) {
    if (key in body && body[key] !== null && body[key] !== undefined) {
      const val = body[key];
      // Ignore empty arrays and empty strings
      if (Array.isArray(val) && val.length === 0) continue;
      if (val === '' || val === false) continue;
      // "success: false" pattern
      if (key === 'success' && val === false) return { hasError: true, errorValue: val };
      // For "status" key: only flag if value is an error-like number or string
      if (key === 'status') {
        if (typeof val === 'number' && val >= 400) return { hasError: true, errorValue: val };
        if (typeof val === 'string' && val.toLowerCase().includes('error')) return { hasError: true, errorValue: val };
        continue; // Don't treat "status: 'OK'" as an error
      }
      return { hasError: true, errorValue: val };
    }
  }

  return { hasError: false, errorValue: null };
}

/**
 * Check if body text contains auth-failure phrases.
 */
function detectAuthFailurePhrase(body) {
  const bodyStr = JSON.stringify(body || '').toLowerCase();
  return AUTH_FAILURE_PHRASES.some((phrase) => bodyStr.includes(phrase));
}

/**
 * Main classifier function.
 *
 * @param {object} params
 * @param {number|null} params.httpStatus
 * @param {*} params.body
 * @param {boolean} params.isNetworkError
 * @param {string[]} params.errorKeys   - From provider config
 * @returns {{ status: string, reason: string }}
 */
function classify({ httpStatus, body, isNetworkError, errorKeys = [] }) {
  // Network-level failure
  if (isNetworkError || httpStatus === null) {
    return { status: 'unreachable', reason: 'Network error or host unreachable' };
  }

  // Rate limited — key works but quota exceeded
  if (httpStatus === 429) {
    return { status: 'rate_limited_but_valid', reason: 'Rate limit hit; key is likely valid' };
  }

  // Explicit authentication failure
  if (httpStatus === 401) {
    return { status: 'invalid', reason: 'HTTP 401: Authentication failed' };
  }

  // Forbidden — key valid but insufficient permissions
  if (httpStatus === 403) {
    const hasAuthPhrase = detectAuthFailurePhrase(body);
    if (hasAuthPhrase) {
      return { status: 'invalid', reason: 'HTTP 403 with auth failure message in body' };
    }
    return { status: 'forbidden', reason: 'HTTP 403: Valid key but insufficient permissions' };
  }

  // Server-side errors (not key-related)
  if (httpStatus >= 500) {
    return { status: 'server_error', reason: `HTTP ${httpStatus}: Remote server error` };
  }

  // Redirect without following — unusual, classify as unknown
  if (httpStatus >= 300 && httpStatus < 400) {
    return { status: 'unknown', reason: `Unexpected redirect (HTTP ${httpStatus})` };
  }

  // 404 — may indicate wrong endpoint, not necessarily bad key
  if (httpStatus === 404) {
    return { status: 'unknown', reason: 'HTTP 404: Endpoint not found (check test_endpoint config)' };
  }

  // Other 4xx errors
  if (httpStatus >= 400 && httpStatus < 500) {
    const authPhrase = detectAuthFailurePhrase(body);
    if (authPhrase) return { status: 'invalid', reason: `HTTP ${httpStatus} with auth failure message` };
    return { status: 'unknown', reason: `HTTP ${httpStatus}: Unexpected client error` };
  }

  // Success range (200–299)
  if (httpStatus >= 200 && httpStatus < 300) {
    // Even on 200, check body for error signals (some APIs return 200 + error body)
    const { hasError, errorValue } = detectErrorInBody(body, errorKeys);
    const hasAuthPhrase = detectAuthFailurePhrase(body);

    if (hasAuthPhrase) {
      return { status: 'invalid', reason: 'HTTP 200 but body contains auth failure message' };
    }

    if (hasError) {
      return {
        status: 'invalid',
        reason: `HTTP 200 but body contains error indicator: ${JSON.stringify(errorValue).slice(0, 80)}`,
      };
    }

    return { status: 'active', reason: `HTTP ${httpStatus}: Clean success response` };
  }

  return { status: 'unknown', reason: `Unexpected HTTP status: ${httpStatus}` };
}

module.exports = { classify, detectErrorInBody, detectAuthFailurePhrase };
