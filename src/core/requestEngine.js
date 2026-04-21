/**
 * requestEngine.js
 * Smart HTTP request engine with:
 * - 8-second timeout
 * - Automatic retry on network failure (once)
 * - Structured response wrapping
 */

const axios = require('axios');
const { appendQueryParams } = require('./authBuilder');

const REQUEST_TIMEOUT_MS = 8000;
const MAX_RETRIES = 1;

/**
 * Execute an HTTP request with timeout and retry.
 *
 * @param {object} opts
 * @param {string} opts.url          - Full URL
 * @param {string} opts.method       - HTTP method (GET, POST, etc.)
 * @param {object} opts.headers      - Request headers
 * @param {object} opts.queryParams  - Query parameters to append
 * @param {object} opts.body         - Request body (for POST/PUT)
 * @returns {Promise<{httpStatus, body, isNetworkError, rawError}>}
 */
async function executeRequest({ url, method = 'GET', headers = {}, queryParams = {}, body = null }) {
  const finalUrl = appendQueryParams(url, queryParams);

  let attempt = 0;

  while (attempt <= MAX_RETRIES) {
    try {
      const response = await axios({
        method: method.toUpperCase(),
        url: finalUrl,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'SmartAPIKeyTester/1.0',
          ...headers,
        },
        data: body || undefined,
        timeout: REQUEST_TIMEOUT_MS,
        // Don't throw on non-2xx so we can inspect the response ourselves
        validateStatus: () => true,
        // Limit response size to prevent memory abuse
        maxContentLength: 1024 * 512, // 512 KB
        maxBodyLength: 1024 * 16,     // 16 KB body
      });

      return {
        httpStatus: response.status,
        body: response.data,
        headers: response.headers,
        isNetworkError: false,
        rawError: null,
      };
    } catch (err) {
      const isNetworkErr =
        err.code === 'ECONNREFUSED' ||
        err.code === 'ENOTFOUND' ||
        err.code === 'ETIMEDOUT' ||
        err.code === 'ECONNRESET' ||
        err.message?.includes('timeout');

      if (isNetworkErr && attempt < MAX_RETRIES) {
        attempt++;
        console.warn(`[Engine] Network error, retrying (attempt ${attempt})...`);
        await sleep(800); // Brief pause before retry
        continue;
      }

      return {
        httpStatus: null,
        body: null,
        headers: null,
        isNetworkError: true,
        rawError: err.message || String(err),
      };
    }
  }
}

function sleep(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

module.exports = { executeRequest };
