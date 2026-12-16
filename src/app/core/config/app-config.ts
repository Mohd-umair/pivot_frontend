import { InjectionToken } from '@angular/core';

export type EnvName = 'development' | 'staging' | 'production';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/**
 * Runtime configuration, read from /config/app-config.json before the app
 * starts. Nothing here is secret: the browser can read all of it.
 */
export interface AppConfig {
  readonly apiBaseUrl: string;
  readonly scanBaseUrl: string;
  readonly envName: EnvName;
  readonly logLevel: LogLevel;
  readonly sentryDsn: string | null;
  readonly featureFlags: Readonly<Record<string, boolean>>;
  readonly sessionIdleTimeoutMinutes: number;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');

const ENV_NAMES: readonly EnvName[] = ['development', 'staging', 'production'];
const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];

/**
 * Validates untrusted JSON into an AppConfig. Throws with a clear message,
 * so a broken deploy fails loudly at start-up instead of misbehaving later.
 */
export function parseAppConfig(raw: unknown): AppConfig {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('app-config.json must be a JSON object');
  }
  const c = raw as Record<string, unknown>;

  const str = (key: string): string => {
    const v = c[key];
    if (typeof v !== 'string' || v.trim() === '')
      throw new Error(`app-config.json: "${key}" must be a non-empty string`);
    return v;
  };

  const apiBaseUrl = str('apiBaseUrl').replace(/\/+$/, '');
  const scanBaseUrl = str('scanBaseUrl').replace(/\/+$/, '');
  const envName = str('envName') as EnvName;
  const logLevel = str('logLevel') as LogLevel;

  if (!ENV_NAMES.includes(envName))
    throw new Error(`app-config.json: unknown envName "${envName}"`);
  if (!LOG_LEVELS.includes(logLevel))
    throw new Error(`app-config.json: unknown logLevel "${logLevel}"`);
  if (!isSafeUrl(apiBaseUrl, envName))
    throw new Error(
      'app-config.json: apiBaseUrl must be relative or https (http only in development)',
    );
  if (!isSafeUrl(scanBaseUrl, envName))
    throw new Error('app-config.json: scanBaseUrl must be https (http only in development)');

  const sentryDsn = c['sentryDsn'];
  if (sentryDsn !== null && sentryDsn !== undefined && typeof sentryDsn !== 'string') {
    throw new Error('app-config.json: "sentryDsn" must be a string or null');
  }

  const flags = c['featureFlags'] ?? {};
  if (
    typeof flags !== 'object' ||
    flags === null ||
    Object.values(flags).some((v) => typeof v !== 'boolean')
  ) {
    throw new Error('app-config.json: "featureFlags" must map names to true/false');
  }

  const timeout = c['sessionIdleTimeoutMinutes'];
  if (typeof timeout !== 'number' || !Number.isFinite(timeout) || timeout < 1) {
    throw new Error('app-config.json: "sessionIdleTimeoutMinutes" must be a positive number');
  }

  return Object.freeze({
    apiBaseUrl,
    scanBaseUrl,
    envName,
    logLevel,
    sentryDsn: (sentryDsn as string | null | undefined) ?? null,
    featureFlags: Object.freeze({ ...(flags as Record<string, boolean>) }),
    sessionIdleTimeoutMinutes: timeout,
  });
}

function isSafeUrl(url: string, env: EnvName): boolean {
  if (url.startsWith('/') && !url.startsWith('//')) return true; // same-origin relative path
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || (env === 'development' && u.protocol === 'http:');
  } catch {
    return false;
  }
}
