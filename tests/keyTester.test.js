/**
 * tests/keyTester.test.js
 * Unit tests for core logic: classifier, scorer, auth builder, validator.
 */

const { classify } = require('../src/core/responseClassifier');
const { computeConfidence } = require('../src/core/confidenceScorer');
const { buildAuth, appendQueryParams } = require('../src/core/authBuilder');
const { detectProvider } = require('../src/core/providerRegistry');
const { validateTestKeyBody } = require('../src/middleware/validator');
const { isPrivateIP } = require('../src/middleware/ssrfProtection');

// ── Response Classifier ───────────────────────────────────────────────────────
describe('responseClassifier', () => {
  test('200 with no error keys → active', () => {
    const r = classify({ httpStatus: 200, body: { data: [] }, isNetworkError: false, errorKeys: ['error'] });
    expect(r.status).toBe('active');
  });

  test('200 with error key → invalid', () => {
    const r = classify({ httpStatus: 200, body: { error: 'Invalid API key' }, isNetworkError: false, errorKeys: ['error'] });
    expect(r.status).toBe('invalid');
  });

  test('200 with auth failure phrase → invalid', () => {
    const r = classify({ httpStatus: 200, body: { message: 'invalid api key provided' }, isNetworkError: false, errorKeys: [] });
    expect(r.status).toBe('invalid');
  });

  test('401 → invalid', () => {
    const r = classify({ httpStatus: 401, body: null, isNetworkError: false, errorKeys: [] });
    expect(r.status).toBe('invalid');
  });

  test('403 without auth phrase → forbidden', () => {
    const r = classify({ httpStatus: 403, body: { detail: 'not enough permissions' }, isNetworkError: false, errorKeys: [] });
    expect(r.status).toBe('forbidden');
  });

  test('403 with auth phrase → invalid', () => {
    const r = classify({ httpStatus: 403, body: { message: 'access denied - invalid credentials' }, isNetworkError: false, errorKeys: [] });
    expect(r.status).toBe('invalid');
  });

  test('429 → rate_limited_but_valid', () => {
    const r = classify({ httpStatus: 429, body: null, isNetworkError: false, errorKeys: [] });
    expect(r.status).toBe('rate_limited_but_valid');
  });

  test('500 → server_error', () => {
    const r = classify({ httpStatus: 500, body: null, isNetworkError: false, errorKeys: [] });
    expect(r.status).toBe('server_error');
  });

  test('network error → unreachable', () => {
    const r = classify({ httpStatus: null, body: null, isNetworkError: true, errorKeys: [] });
    expect(r.status).toBe('unreachable');
  });
});

// ── Confidence Scorer ─────────────────────────────────────────────────────────
describe('confidenceScorer', () => {
  test('active + known provider + clean 200 → high confidence', () => {
    const score = computeConfidence({
      status: 'active', httpStatus: 200, providerMatched: true,
      bodyHasError: false, authWasGuessed: false, configAuthMatch: true,
    });
    expect(score).toBeGreaterThanOrEqual(90);
  });

  test('unreachable → low confidence', () => {
    const score = computeConfidence({
      status: 'unreachable', httpStatus: null, providerMatched: false,
      bodyHasError: false, authWasGuessed: true, configAuthMatch: false,
    });
    expect(score).toBeLessThanOrEqual(20);
  });

  test('score is always 0–100', () => {
    const score = computeConfidence({
      status: 'unknown', httpStatus: 404, providerMatched: false,
      bodyHasError: true, authWasGuessed: true, configAuthMatch: false,
    });
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });
});

// ── Auth Builder ──────────────────────────────────────────────────────────────
describe('authBuilder', () => {
  test('bearer sets Authorization header', () => {
    const { headers } = buildAuth('mykey', 'bearer');
    expect(headers['Authorization']).toBe('Bearer mykey');
  });

  test('x-api-key sets x-api-key header', () => {
    const { headers } = buildAuth('mykey', 'x-api-key');
    expect(headers['x-api-key']).toBe('mykey');
  });

  test('query sets queryParams', () => {
    const { queryParams } = buildAuth('mykey', 'query');
    expect(queryParams['api_key']).toBe('mykey');
  });

  test('custom headers are merged', () => {
    const { headers } = buildAuth('mykey', 'bearer', { 'X-Custom': 'value' });
    expect(headers['Authorization']).toBe('Bearer mykey');
    expect(headers['X-Custom']).toBe('value');
  });

  test('appendQueryParams adds params to URL', () => {
    const url = appendQueryParams('https://api.example.com/v1', { api_key: 'abc' });
    expect(url).toBe('https://api.example.com/v1?api_key=abc');
  });

  test('appendQueryParams handles existing query string', () => {
    const url = appendQueryParams('https://api.example.com/v1?foo=bar', { api_key: 'abc' });
    expect(url).toContain('foo=bar');
    expect(url).toContain('api_key=abc');
  });
});

// ── Provider Registry ─────────────────────────────────────────────────────────
describe('providerRegistry', () => {
  test('detects openai from URL', () => {
    const match = detectProvider('https://api.openai.com', '');
    expect(match?.providerName).toBe('openai');
  });

  test('detects github from hint', () => {
    const match = detectProvider('https://api.github.com', 'github');
    expect(match?.providerName).toBe('github');
  });

  test('returns null for unknown provider', () => {
    const match = detectProvider('https://totally-unknown-api.xyz', '');
    expect(match).toBeNull();
  });

  test('detects stripe from URL pattern', () => {
    const match = detectProvider('https://api.stripe.com', '');
    expect(match?.providerName).toBe('stripe');
  });
});

// ── Validator ─────────────────────────────────────────────────────────────────
describe('validator', () => {
  test('valid body passes', () => {
    const { valid } = validateTestKeyBody({ api_key: 'sk-test', base_url: 'https://api.openai.com' });
    expect(valid).toBe(true);
  });

  test('missing api_key fails', () => {
    const { valid, errors } = validateTestKeyBody({ base_url: 'https://api.openai.com' });
    expect(valid).toBe(false);
    expect(errors.some(e => e.includes('api_key'))).toBe(true);
  });

  test('missing base_url fails', () => {
    const { valid, errors } = validateTestKeyBody({ api_key: 'sk-test' });
    expect(valid).toBe(false);
    expect(errors.some(e => e.includes('base_url'))).toBe(true);
  });

  test('invalid URL fails', () => {
    const { valid, errors } = validateTestKeyBody({ api_key: 'sk-test', base_url: 'not-a-url' });
    expect(valid).toBe(false);
    expect(errors.some(e => e.includes('valid URL'))).toBe(true);
  });

  test('invalid auth_type fails', () => {
    const { valid, errors } = validateTestKeyBody({
      api_key: 'sk-test', base_url: 'https://api.openai.com', auth_type: 'basic',
    });
    expect(valid).toBe(false);
    expect(errors.some(e => e.includes('auth_type'))).toBe(true);
  });
});

// ── SSRF Protection ───────────────────────────────────────────────────────────
describe('ssrfProtection', () => {
  test('blocks loopback', () => expect(isPrivateIP('127.0.0.1')).toBe(true));
  test('blocks RFC1918 10.x', () => expect(isPrivateIP('10.0.0.1')).toBe(true));
  test('blocks RFC1918 192.168.x', () => expect(isPrivateIP('192.168.1.1')).toBe(true));
  test('blocks link-local', () => expect(isPrivateIP('169.254.169.254')).toBe(true));
  test('allows public IP', () => expect(isPrivateIP('8.8.8.8')).toBe(false));
  test('allows public IP 2', () => expect(isPrivateIP('104.21.56.8')).toBe(false));
});
