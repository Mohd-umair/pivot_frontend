import { enableProdMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';

import { App } from './app/app';
import { appConfig } from './app/app.config';
import { loadAppConfig } from './app/core/config/app-config.loader';
import { environment } from './environments/environment';

if (environment.production) {
  enableProdMode();
}

/**
 * Runtime config is loaded BEFORE bootstrap so every service can inject
 * APP_CONFIG synchronously, and a bad deploy fails here with a clear message.
 */
loadAppConfig()
  .then((config) => bootstrapApplication(App, appConfig(config)))
  .catch((error: unknown) => {
    console.error(error);
    const box = document.createElement('p');
    box.setAttribute('role', 'alert');
    box.style.cssText =
      'font: 15px system-ui, sans-serif; margin: 15vh auto; max-width: 520px; text-align: center;';
    // textContent, never innerHTML: the message may contain config values.
    box.textContent = 'The application could not start (configuration error). Please contact IT.';
    document.body.replaceChildren(box);
  });
