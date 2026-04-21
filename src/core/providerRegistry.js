/**
 * providerRegistry.js
 * Loads and manages provider configurations.
 * Supports runtime registration of custom providers (plugin system).
 */

const fs = require('fs');
const path = require('path');

// Load base configs from JSON file — edit providers.json to add new providers
const PROVIDERS_CONFIG_PATH = path.resolve(__dirname, '../../config/providers.json');

let providerRegistry = {};

function loadProviders() {
  try {
    const raw = fs.readFileSync(PROVIDERS_CONFIG_PATH, 'utf-8');
    providerRegistry = JSON.parse(raw);
    console.log(`[Registry] Loaded ${Object.keys(providerRegistry).length} providers`);
  } catch (err) {
    console.error('[Registry] Failed to load providers.json:', err.message);
    providerRegistry = {};
  }
}

// Initial load
loadProviders();

/**
 * Detect provider from base_url or provider_hint string.
 * Returns { providerName, config } or null if unknown.
 */
function detectProvider(baseUrl = '', providerHint = '') {
  const hint = (providerHint || '').toLowerCase().trim();
  const url = (baseUrl || '').toLowerCase();

  // 1. Exact match on provider hint
  if (hint && providerRegistry[hint]) {
    return { providerName: hint, config: providerRegistry[hint] };
  }

  // 2. Partial match on provider hint (e.g. "open-ai" → "openai")
  if (hint) {
    for (const [name, cfg] of Object.entries(providerRegistry)) {
      if (name.includes(hint) || hint.includes(name)) {
        return { providerName: name, config: cfg };
      }
    }
  }

  // 3. URL pattern matching
  for (const [name, cfg] of Object.entries(providerRegistry)) {
    const patterns = cfg.url_patterns || [];
    if (patterns.some((p) => url.includes(p.toLowerCase()))) {
      return { providerName: name, config: cfg };
    }
  }

  return null; // Unknown provider
}

/**
 * Register a custom provider at runtime (plugin hook).
 * @param {string} name - Unique provider name
 * @param {object} config - Provider config object
 */
function registerProvider(name, config) {
  if (!name || typeof config !== 'object') {
    throw new Error('registerProvider: name and config are required');
  }
  providerRegistry[name] = config;
  console.log(`[Registry] Registered custom provider: ${name}`);
}

/**
 * Return all registered provider names.
 */
function listProviders() {
  return Object.keys(providerRegistry);
}

/**
 * Get a specific provider config by name.
 */
function getProvider(name) {
  return providerRegistry[(name || '').toLowerCase()] || null;
}

// Watch providers.json for hot-reload in development
if (process.env.NODE_ENV !== 'production') {
  fs.watchFile(PROVIDERS_CONFIG_PATH, { interval: 2000 }, () => {
    console.log('[Registry] providers.json changed — reloading...');
    loadProviders();
  });
}

module.exports = { detectProvider, registerProvider, listProviders, getProvider };
