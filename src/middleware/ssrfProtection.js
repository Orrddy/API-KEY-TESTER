/**
 * ssrfProtection.js
 * Blocks requests to internal/private IP ranges to prevent SSRF attacks.
 * Validates that base_url points to a real external host.
 */

const dns = require('dns').promises;

// Private and reserved IP CIDR ranges to block
const BLOCKED_PATTERNS = [
  /^127\./,                         // Loopback
  /^10\./,                          // RFC1918
  /^172\.(1[6-9]|2\d|3[01])\./,    // RFC1918
  /^192\.168\./,                    // RFC1918
  /^169\.254\./,                    // Link-local (AWS metadata etc.)
  /^::1$/,                          // IPv6 loopback
  /^fc00:/,                         // IPv6 private
  /^fd[0-9a-f]{2}:/i,              // IPv6 ULA
  /^0\./,                           // This network
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // CGNAT
  /^192\.0\.2\./,                   // Documentation
  /^198\.(18|19)\./,                // Benchmark
  /^203\.0\.113\./,                 // Documentation
  /^240\./,                         // Reserved
];

// Blocked hostnames
const BLOCKED_HOSTNAMES = [
  'localhost',
  'metadata.google.internal',
  'instance-data',
  '169.254.169.254',
];

/**
 * Check if an IP address is in a private/reserved range.
 */
function isPrivateIP(ip) {
  return BLOCKED_PATTERNS.some((pattern) => pattern.test(ip));
}

/**
 * Validate a URL and ensure it doesn't resolve to an internal address.
 * @param {string} url - The base URL to validate
 * @throws {Error} if the URL is invalid or resolves to an internal IP
 */
async function validateUrl(url) {
  let parsed;

  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid URL format: ${url}`);
  }

  // Must use HTTP or HTTPS
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`Unsupported protocol: ${parsed.protocol}. Only http/https allowed.`);
  }

  const hostname = parsed.hostname.toLowerCase();

  // Block known dangerous hostnames
  if (BLOCKED_HOSTNAMES.includes(hostname)) {
    throw new Error(`Blocked hostname: ${hostname}`);
  }

  // Block direct IP access to private ranges
  if (isPrivateIP(hostname)) {
    throw new Error(`Blocked private IP address: ${hostname}`);
  }

  // DNS resolution check — resolve and verify the IP isn't internal
  try {
    const addresses = await dns.lookup(hostname, { all: true });
    for (const { address } of addresses) {
      if (isPrivateIP(address)) {
        throw new Error(`Hostname ${hostname} resolves to private IP: ${address}`);
      }
    }
  } catch (err) {
    // If it's our own SSRF error, rethrow
    if (err.message.startsWith('Hostname') || err.message.startsWith('Blocked')) {
      throw err;
    }
    // DNS failure (NXDOMAIN etc.) — let the request fail naturally
    // We don't block on DNS failure to avoid false positives
    console.warn(`[SSRF] DNS lookup failed for ${hostname}: ${err.message}`);
  }
}

module.exports = { validateUrl, isPrivateIP };
