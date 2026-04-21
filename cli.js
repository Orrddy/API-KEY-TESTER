#!/usr/bin/env node
/**
 * cli.js
 * CLI tool for testing API keys without running the server.
 *
 * Usage:
 *   node cli.js --key sk-... --url https://api.openai.com --provider openai
 *   node cli.js --key sk-... --url https://api.openai.com --auth bearer
 *   node cli.js --help
 */

'use strict';

const { testApiKey } = require('./src/core/keyTester');

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      args[key] = val;
    }
  }
  return args;
}

function printHelp() {
  console.log(`
Smart API Key Tester — CLI

Usage:
  node cli.js [options]

Required:
  --key       <api_key>        The API key to test
  --url       <base_url>       Base URL of the API (e.g. https://api.openai.com)

Optional:
  --provider  <hint>           Provider hint (e.g. openai, stripe, github)
  --auth      <type>           Auth type: bearer | x-api-key | query | auto (default: auto)
  --endpoint  <path>           Test endpoint path (e.g. /v1/models)
  --json                       Output raw JSON

Examples:
  node cli.js --key sk-abc123 --url https://api.openai.com --provider openai
  node cli.js --key ghp_xxx --url https://api.github.com --auth bearer
  node cli.js --key pk_live_xxx --url https://api.stripe.com --json
  `);
}

function colorize(status) {
  const colors = {
    active: '\x1b[32m',              // green
    invalid: '\x1b[31m',             // red
    forbidden: '\x1b[33m',           // yellow
    rate_limited_but_valid: '\x1b[36m', // cyan
    server_error: '\x1b[35m',        // magenta
    unreachable: '\x1b[90m',         // gray
    unknown: '\x1b[90m',             // gray
  };
  const reset = '\x1b[0m';
  return `${colors[status] || ''}${status.toUpperCase()}${reset}`;
}

function printResult(result, jsonMode) {
  if (jsonMode) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log('\n' + '─'.repeat(50));
  console.log(`  Status     : ${colorize(result.status)}`);
  console.log(`  Confidence : ${result.confidence}/100`);
  console.log(`  HTTP       : ${result.http_status ?? 'N/A'}`);
  console.log(`  Provider   : ${result.provider_detected}`);
  console.log(`  Auth used  : ${result.auth_type_used}`);
  console.log(`  Message    : ${result.message}`);
  console.log(`  Tested at  : ${result.tested_at}`);
  console.log('─'.repeat(50) + '\n');
}

async function main() {
  const args = parseArgs(process.argv);

  if (args.help || args.h) {
    printHelp();
    process.exit(0);
  }

  if (!args.key || !args.url) {
    console.error('Error: --key and --url are required\n');
    printHelp();
    process.exit(1);
  }

  console.log(`Testing API key against: ${args.url}`);
  if (!args.json) process.stdout.write('Please wait...');

  try {
    const result = await testApiKey({
      api_key: args.key,
      base_url: args.url,
      provider_hint: args.provider,
      auth_type: args.auth || 'auto',
      test_endpoint: args.endpoint,
    });

    if (!args.json) process.stdout.write('\r' + ' '.repeat(20) + '\r');
    printResult(result, !!args.json);

    // Exit with code 0 for active/valid, 1 for invalid/unknown
    process.exit(['active', 'rate_limited_but_valid', 'forbidden'].includes(result.status) ? 0 : 1);
  } catch (err) {
    console.error('\nError:', err.message);
    process.exit(2);
  }
}

main();
