/**
 * confidenceScorer.js
 * Computes a 0–100 confidence score for a key validity result.
 *
 * Scoring breakdown:
 *   +40  Known provider matched
 *   +30  Clean HTTP 200 response
 *   +20  No error fields in body
 *   +10  Auth type matched known provider config
 *   -20  Used fallback/auto auth (guessed)
 *   -15  Unknown provider
 *   -10  Got a redirect or 404
 *   -30  Network unreachable (can't determine anything)
 */

/**
 * Compute confidence score.
 *
 * @param {object} ctx
 * @param {string} ctx.status            - Classified status
 * @param {number|null} ctx.httpStatus   - Raw HTTP status code
 * @param {boolean} ctx.providerMatched  - Did we match a known provider?
 * @param {boolean} ctx.bodyHasError     - Did the body contain error keys?
 * @param {boolean} ctx.authWasGuessed   - Was auth_type guessed (auto mode)?
 * @param {boolean} ctx.configAuthMatch  - Did auth_type match provider config?
 * @returns {number} Confidence 0–100
 */
function computeConfidence({
  status,
  httpStatus,
  providerMatched,
  bodyHasError,
  authWasGuessed,
  configAuthMatch,
}) {
  let score = 0;

  // Provider match bonus
  if (providerMatched) {
    score += 40;
  } else {
    score -= 15; // Unknown provider — less reliable
  }

  // HTTP status scoring
  if (httpStatus === 200) {
    score += 30;
  } else if (httpStatus === 429) {
    score += 25; // Rate limit = key is valid, high confidence
  } else if (httpStatus === 401) {
    score += 20; // Clear 401 = definitively invalid
  } else if (httpStatus === 403) {
    score += 15; // Forbidden but key reached the server
  } else if (httpStatus >= 500) {
    score -= 10; // Server error = low confidence in result
  } else if (httpStatus === 404 || (httpStatus >= 300 && httpStatus < 400)) {
    score -= 10;
  } else if (httpStatus === null) {
    score -= 30; // Network failure = very low confidence
  }

  // Body quality
  if (!bodyHasError && httpStatus === 200) {
    score += 20;
  }

  // Auth type quality
  if (configAuthMatch) {
    score += 10;
  }
  if (authWasGuessed) {
    score -= 20;
  }

  // Status-specific adjustments
  if (status === 'active') score += 5;
  if (status === 'unknown') score -= 10;
  if (status === 'unreachable') score = Math.min(score, 15);

  return Math.max(0, Math.min(100, Math.round(score)));
}

module.exports = { computeConfidence };
