import type { BuildEnvironment } from './build-environment';

/**
 * BUILD-TIME settings only (development, the default).
 * Anything that differs between servers (URLs, flags, Sentry DSN) lives in
 * the RUNTIME file public/config/app-config.json instead, so one build can
 * be promoted from staging to production unchanged.
 */
export const environment: BuildEnvironment = {
  envName: 'development',
  production: false,
  devTools: true,
};
