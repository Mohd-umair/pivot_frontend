import { AppConfig, parseAppConfig } from './app-config';

const CONFIG_URL = '/config/app-config.json';

/**
 * Loads the runtime config BEFORE Angular bootstraps, so every service can
 * inject APP_CONFIG synchronously. Plain fetch (not HttpClient) because the
 * HTTP interceptors themselves depend on this config.
 */
export async function loadAppConfig(fetchFn: typeof fetch = fetch): Promise<AppConfig> {
  const response = await fetchFn(CONFIG_URL, { cache: 'no-store', credentials: 'same-origin' });
  if (!response.ok) {
    throw new Error(`Could not load ${CONFIG_URL} (HTTP ${response.status})`);
  }
  return parseAppConfig(await response.json());
}
