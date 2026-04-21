/**
 * authBuilder.js
 * Builds HTTP request headers and URL params based on auth_type.
 * Supports: bearer, x-api-key, query, and auto (tries multiple).
 */

const SUPPORTED_AUTH_TYPES = ['bearer', 'x-api-key', 'query', 'auto'];

/**
 * Build headers/params for a given auth strategy.
 * @param {string} apiKey
 * @param {string} authType - 'bearer' | 'x-api-key' | 'query' | 'auto'
 * @param {object} customHeaders - Optional override headers
 * @returns {{ headers: object, queryParams: object }}
 */
function buildAuth(apiKey, authType, customHeaders = {}) {
  const headers = { ...customHeaders };
  const queryParams = {};

  switch (authType) {
    case 'bearer':
      headers['Authorization'] = `Bearer ${apiKey}`;
      break;

    case 'x-api-key':
      headers['x-api-key'] = apiKey;
      break;

    case 'query':
      queryParams['api_key'] = apiKey;
      break;

    // 'auto' is handled externally via tryAllAuthStrategies()
    default:
      // Fallback: try Bearer
      headers['Authorization'] = `Bearer ${apiKey}`;
      break;
  }

  return { headers, queryParams };
}

/**
 * Returns all auth strategies to try sequentially in auto mode.
 * Each entry includes { authType, headers, queryParams }.
 */
function getAllAuthStrategies(apiKey, customHeaders = {}) {
  return SUPPORTED_AUTH_TYPES.filter((t) => t !== 'auto').map((authType) => ({
    authType,
    ...buildAuth(apiKey, authType, customHeaders),
  }));
}

/**
 * Append query params to a URL string.
 */
function appendQueryParams(url, params = {}) {
  if (!Object.keys(params).length) return url;
  const separator = url.includes('?') ? '&' : '?';
  const qs = new URLSearchParams(params).toString();
  return `${url}${separator}${qs}`;
}

module.exports = { buildAuth, getAllAuthStrategies, appendQueryParams };
