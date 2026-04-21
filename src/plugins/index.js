/**
 * plugins/index.js
 * Plugin system for custom API key testers.
 *
 * A plugin can override the entire test logic for a specific provider,
 * useful for APIs with unusual auth flows (OAuth, HMAC, etc.)
 *
 * Plugin interface:
 * {
 *   name: string,                          // Provider name to override
 *   canHandle: (providerName, baseUrl) => boolean,
 *   test: async (apiKey, config) => { status, confidence, httpStatus, message }
 * }
 *
 * Usage:
 *   const { registerPlugin } = require('./plugins');
 *   registerPlugin({ name: 'myProvider', canHandle: ..., test: ... });
 */

const plugins = [];

/**
 * Register a custom plugin.
 */
function registerPlugin(plugin) {
  if (!plugin.name || typeof plugin.canHandle !== 'function' || typeof plugin.test !== 'function') {
    throw new Error('Plugin must have: name, canHandle(fn), test(fn)');
  }
  // Remove existing plugin with same name to allow override
  const idx = plugins.findIndex((p) => p.name === plugin.name);
  if (idx >= 0) plugins.splice(idx, 1);
  plugins.push(plugin);
  console.log(`[Plugins] Registered plugin: ${plugin.name}`);
}

/**
 * Find a plugin that can handle this provider/URL.
 * Returns null if no plugin matches.
 */
function findPlugin(providerName, baseUrl) {
  return plugins.find((p) => p.canHandle(providerName, baseUrl)) || null;
}

/**
 * List all registered plugin names.
 */
function listPlugins() {
  return plugins.map((p) => p.name);
}

// ─── Example Built-in Plugin ─────────────────────────────────────────────────
// Slack has a quirky API where auth.test returns {ok: true/false} on HTTP 200.
// This plugin handles that correctly.

registerPlugin({
  name: 'slack-custom',
  canHandle: (providerName) => providerName === 'slack',
  async test(apiKey, { baseUrl }) {
    const axios = require('axios');
    try {
      const res = await axios.get(`${baseUrl}/api/auth.test`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        timeout: 8000,
        validateStatus: () => true,
      });

      const body = res.data || {};

      if (res.status === 200 && body.ok === true) {
        return {
          status: 'active',
          confidence: 95,
          httpStatus: 200,
          message: `Slack key valid — authenticated as @${body.user || 'unknown'} in team "${body.team || 'unknown'}"`,
        };
      }

      if (res.status === 200 && body.ok === false) {
        return {
          status: 'invalid',
          confidence: 90,
          httpStatus: 200,
          message: `Slack key invalid: ${body.error || 'unknown error'}`,
        };
      }

      return {
        status: 'unknown',
        confidence: 20,
        httpStatus: res.status,
        message: 'Unexpected Slack response',
      };
    } catch (err) {
      return {
        status: 'unreachable',
        confidence: 5,
        httpStatus: null,
        message: `Network error: ${err.message}`,
      };
    }
  },
});

module.exports = { registerPlugin, findPlugin, listPlugins };
