#!/usr/bin/env node
/**
 * Writes the runtime app-config.json from environment variables, at deploy
 * time or container start. The same production build then runs on staging
 * or production; only this file differs.
 *
 * Usage (PowerShell):
 *   $env:API_BASE_URL='https://induction-staging.pivot.ae/api/v1'; $env:SCAN_BASE_URL='https://induction-staging.pivot.ae/s'
 *   $env:ENV_NAME='staging'; node scripts/generate-app-config.mjs dist/frontend/browser/config/app-config.json
 *
 * The frontend never holds secrets: only public settings belong here.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const templatePath = resolve(here, '../config-templates/app-config.template.json');
const outPath = resolve(process.argv[2] ?? resolve(here, '../public/config/app-config.json'));

const env = process.env;
const required = ['API_BASE_URL', 'SCAN_BASE_URL', 'ENV_NAME'];
const missing = required.filter((k) => !env[k]);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.join(', ')}`);
  process.exit(1);
}
if (!['development', 'staging', 'production'].includes(env.ENV_NAME)) {
  console.error('ENV_NAME must be development, staging or production');
  process.exit(1);
}

const values = {
  API_BASE_URL: env.API_BASE_URL,
  SCAN_BASE_URL: env.SCAN_BASE_URL,
  ENV_NAME: env.ENV_NAME,
  LOG_LEVEL: env.LOG_LEVEL ?? (env.ENV_NAME === 'production' ? 'warn' : 'info'),
  SENTRY_DSN_JSON: JSON.stringify(env.SENTRY_DSN || null),
  FEATURE_FLAGS_JSON: env.FEATURE_FLAGS_JSON ?? '{}',
  SESSION_IDLE_TIMEOUT_MINUTES: String(Number(env.SESSION_IDLE_TIMEOUT_MINUTES ?? 30)),
};

// Escape string values so a stray quote cannot break (or inject into) the JSON.
const jsonEscaped = new Set(['API_BASE_URL', 'SCAN_BASE_URL', 'ENV_NAME', 'LOG_LEVEL']);
const output = readFileSync(templatePath, 'utf8').replace(/\$\{([A-Z_]+)\}/g, (_, key) => {
  if (!(key in values)) throw new Error(`Unknown placeholder ${key}`);
  return jsonEscaped.has(key) ? JSON.stringify(values[key]).slice(1, -1) : values[key];
});

JSON.parse(output); // fail the deploy on invalid JSON
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, output);
console.log(`Wrote ${outPath}`);
