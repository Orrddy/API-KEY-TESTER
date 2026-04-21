/**
 * app.js
 * Express application setup: middleware, routes, error handling.
 */

const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cors = require('cors');

const testKeyRoute = require('./routes/testKey');
const testMultipleRoute = require('./routes/testMultiple');
const { listProviders } = require('./core/providerRegistry');
const { listPlugins } = require('./plugins');
const cache = require('./cache/resultCache');

const app = express();
app.use(express.static('public'));


// ── Security headers ────────────────────────────────────────────────────────
app.use(helmet());

// ── CORS ────────────────────────────────────────────────────────────────────
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
  methods: ['GET', 'POST'],
}));

// ── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '16kb' }));

// ── Rate limiting: 10 req/min per IP ─────────────────────────────────────────
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,      // 1 minute window
  max: 10,                   // 10 requests per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests',
    message: 'Rate limit exceeded — max 10 requests per minute per IP',
    retry_after_seconds: 60,
  },
  keyGenerator: (req) => req.ip || req.connection?.remoteAddress || 'unknown',
});

// ── Stricter rate limit for batch endpoint ────────────────────────────────────
const batchLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 3,
  message: { error: 'Batch rate limit exceeded — max 3 batch requests per minute' },
});

// ── Health & info endpoints ───────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() });
});

app.get('/providers', (req, res) => {
  res.json({ providers: listProviders(), count: listProviders().length });
});

app.get('/plugins', (req, res) => {
  res.json({ plugins: listPlugins() });
});

app.get('/cache/stats', (req, res) => {
  res.json(cache.stats());
});

// ── Main routes ───────────────────────────────────────────────────────────────
app.use('/test-api-key', apiLimiter, testKeyRoute);
app.use('/test-multiple', batchLimiter, testMultipleRoute);

// ── 404 handler ───────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    available_endpoints: [
      'POST /test-api-key',
      'POST /test-multiple',
      'GET  /providers',
      'GET  /plugins',
      'GET  /health',
      'GET  /cache/stats',
    ],
  });
});

// ── Global error handler ──────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[App] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error', message: err.message });
});

module.exports = app;
