/**
 * validator.js
 * Strict input validation for /test-api-key and /test-multiple.
 * Returns 400 with descriptive errors on invalid input.
 */

const VALID_AUTH_TYPES = ['bearer', 'x-api-key', 'query', 'auto'];
const MAX_KEY_LENGTH = 512;
const MAX_URL_LENGTH = 2048;
const MAX_ENDPOINT_LENGTH = 256;
const MAX_BATCH_SIZE = 10;

/**
 * Mask an API key for safe logging (show first 4 + last 4 chars).
 */
function maskApiKey(key = '') {
  if (!key || key.length <= 8) return '****';
  return `${key.slice(0, 4)}${'*'.repeat(Math.min(key.length - 8, 16))}${key.slice(-4)}`;
}

/**
 * Validate a single test-key request body.
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateTestKeyBody(body) {
  const errors = [];

  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Request body must be a JSON object'] };
  }

  const { api_key, base_url, auth_type, test_endpoint, custom_headers, provider_hint } = body;

  // api_key — required
  if (!api_key || typeof api_key !== 'string') {
    errors.push('api_key is required and must be a string');
  } else if (api_key.trim().length < 4) {
    errors.push('api_key must be at least 4 characters');
  } else if (api_key.length > MAX_KEY_LENGTH) {
    errors.push(`api_key exceeds maximum length of ${MAX_KEY_LENGTH}`);
  }

  // base_url — required
  if (!base_url || typeof base_url !== 'string') {
    errors.push('base_url is required and must be a string');
  } else {
    if (base_url.length > MAX_URL_LENGTH) {
      errors.push(`base_url exceeds maximum length of ${MAX_URL_LENGTH}`);
    }
    try {
      const parsed = new URL(base_url);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        errors.push('base_url must use http or https');
      }
    } catch {
      errors.push('base_url must be a valid URL (include http:// or https://)');
    }
  }

  // auth_type — optional
  if (auth_type !== undefined) {
    if (typeof auth_type !== 'string' || !VALID_AUTH_TYPES.includes(auth_type.toLowerCase())) {
      errors.push(`auth_type must be one of: ${VALID_AUTH_TYPES.join(', ')}`);
    }
  }

  // test_endpoint — optional
  if (test_endpoint !== undefined) {
    if (typeof test_endpoint !== 'string') {
      errors.push('test_endpoint must be a string');
    } else if (test_endpoint.length > MAX_ENDPOINT_LENGTH) {
      errors.push(`test_endpoint exceeds maximum length of ${MAX_ENDPOINT_LENGTH}`);
    }
  }

  // custom_headers — optional
  if (custom_headers !== undefined) {
    if (typeof custom_headers !== 'object' || Array.isArray(custom_headers)) {
      errors.push('custom_headers must be a plain object');
    } else {
      // Validate all values are strings
      for (const [k, v] of Object.entries(custom_headers)) {
        if (typeof v !== 'string') {
          errors.push(`custom_headers.${k} must be a string value`);
        }
      }
    }
  }

  // provider_hint — optional
  if (provider_hint !== undefined && typeof provider_hint !== 'string') {
    errors.push('provider_hint must be a string');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Express middleware for POST /test-api-key
 */
function validateSingleRequest(req, res, next) {
  const { valid, errors } = validateTestKeyBody(req.body);
  if (!valid) {
    return res.status(400).json({
      error: 'Validation failed',
      details: errors,
    });
  }
  next();
}

/**
 * Express middleware for POST /test-multiple
 */
function validateBatchRequest(req, res, next) {
  const { keys } = req.body || {};

  if (!Array.isArray(keys)) {
    return res.status(400).json({ error: 'Request body must have a "keys" array' });
  }

  if (keys.length === 0) {
    return res.status(400).json({ error: '"keys" array must not be empty' });
  }

  if (keys.length > MAX_BATCH_SIZE) {
    return res.status(400).json({ error: `Maximum batch size is ${MAX_BATCH_SIZE}` });
  }

  const allErrors = [];
  for (let i = 0; i < keys.length; i++) {
    const { valid, errors } = validateTestKeyBody(keys[i]);
    if (!valid) {
      allErrors.push({ index: i, errors });
    }
  }

  if (allErrors.length > 0) {
    return res.status(400).json({ error: 'Validation failed for some keys', details: allErrors });
  }

  next();
}

module.exports = { validateSingleRequest, validateBatchRequest, maskApiKey, validateTestKeyBody };
