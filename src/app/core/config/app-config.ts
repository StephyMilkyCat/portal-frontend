import { Injectable } from '@angular/core';

/** Settings read at startup from /config.json, so a deployment can change them without a rebuild. */
export interface PortalConfig {
  /** Base URL of the Portal API, without a trailing slash (for example https://portal-api.stephy.cat). */
  apiBaseUrl: string;
}

const DEFAULTS: PortalConfig = { apiBaseUrl: 'http://localhost:3000' };

@Injectable({ providedIn: 'root' })
export class AppConfig {
  private config: PortalConfig = DEFAULTS;

  get apiBaseUrl(): string {
    return this.config.apiBaseUrl;
  }

  /** Loads /config.json. Falls back to the defaults when it is missing (for example offline on first run). */
  async load(): Promise<void> {
    try {
      const response = await fetch('config.json', { cache: 'no-cache' });
      if (!response.ok) return;
      const loaded = (await response.json()) as Partial<PortalConfig>;
      this.config = {
        ...DEFAULTS,
        ...loaded,
        apiBaseUrl: (loaded.apiBaseUrl ?? DEFAULTS.apiBaseUrl).replace(/\/+$/, ''),
      };
    } catch {
      // Keep the defaults: the app still starts and reports API errors where they happen.
    }
  }
}
