import { parseAppConfig } from './app-config';

const valid = {
  apiBaseUrl: '/api/v1/',
  scanBaseUrl: 'https://induction.pivot.ae/s',
  envName: 'production',
  logLevel: 'warn',
  sentryDsn: null,
  featureFlags: { qrScan: true },
  sessionIdleTimeoutMinutes: 30,
};

describe('parseAppConfig', () => {
  it('accepts a valid config and trims trailing slashes', () => {
    const config = parseAppConfig(valid);
    expect(config.apiBaseUrl).toBe('/api/v1');
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('rejects plain http outside development', () => {
    expect(() =>
      parseAppConfig({ ...valid, apiBaseUrl: 'http://induction.pivot.ae/api/v1' }),
    ).toThrow(/https/);
  });

  it('allows http in development', () => {
    expect(
      parseAppConfig({
        ...valid,
        envName: 'development',
        apiBaseUrl: 'http://localhost:8000/api/v1',
      }).apiBaseUrl,
    ).toBe('http://localhost:8000/api/v1');
  });

  it('rejects protocol-relative and javascript: URLs', () => {
    expect(() => parseAppConfig({ ...valid, apiBaseUrl: '//evil.example/api' })).toThrow();
    expect(() => parseAppConfig({ ...valid, apiBaseUrl: 'javascript:alert(1)' })).toThrow();
  });

  it('rejects unknown environments and bad flags', () => {
    expect(() => parseAppConfig({ ...valid, envName: 'prod' })).toThrow(/envName/);
    expect(() => parseAppConfig({ ...valid, featureFlags: { a: 'yes' } })).toThrow(/featureFlags/);
    expect(() => parseAppConfig({ ...valid, sessionIdleTimeoutMinutes: 0 })).toThrow(
      /sessionIdleTimeoutMinutes/,
    );
  });
});
