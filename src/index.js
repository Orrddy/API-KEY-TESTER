/**
 * index.js
 * Server entry point. Starts the Express app.
 */

'use strict';

const app = require('./app');

const PORT = parseInt(process.env.PORT, 10) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const server = app.listen(PORT, HOST, () => {
  console.log(`
╔═══════════════════════════════════════════════╗
║        Smart API Key Tester — Running         ║
╠═══════════════════════════════════════════════╣
║  Listening : http://${HOST}:${PORT}              
║  Endpoints :                                  ║
║    POST /test-api-key                         ║
║    POST /test-multiple                        ║
║    GET  /providers                            ║
║    GET  /health                               ║
╚═══════════════════════════════════════════════╝
  `);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[Server] SIGTERM received — shutting down gracefully');
  server.close(() => process.exit(0));
});

process.on('SIGINT', () => {
  console.log('[Server] SIGINT received — shutting down');
  server.close(() => process.exit(0));
});

module.exports = server;
