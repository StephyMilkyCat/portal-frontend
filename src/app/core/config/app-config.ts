import { Injectable } from '@angular/core';

/** Settings read at startup from /config.json, so a deployment can change them without a rebuild. */
export interface PortalConfig {
  /** Base URL of the Portal API, without a trailing slash (for example https://portal-api.stephy.cat). */
  apiBaseUrl: string;
  /**
   * The refuel map's raster tiles, as a Leaflet URL template ({s} subdomain, {z}/{x}/{y}, {r} for
   * "@2x" on high-density screens), and their attribution (HTML). The tiles load as <img>, which the
   * Content-Security-Policy allows from any https: origin.
   */
  mapTileUrl: string;
  mapAttribution: string;
  /**
   * The Referer policy of the tile requests alone ('' for none). index.html sends no Referer anywhere
   * else; OpenStreetMap's tile servers refuse requests without one.
   */
  mapReferrerPolicy: ReferrerPolicy;
  /** Inverts the tiles' colours, which turns a light map dark to match the app. Off for a dark tile set. */
  mapInvertTiles: boolean;
}

const DEFAULTS: PortalConfig = {
  apiBaseUrl: 'http://localhost:3000',
  // OpenStreetMap's standard tiles: no key, a published usage policy that light use like this meets,
  // the app's origin as Referer (which the policy requires), and inverted to look dark.
  mapTileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  mapAttribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  mapReferrerPolicy: 'strict-origin-when-cross-origin',
  mapInvertTiles: true,
};

@Injectable({ providedIn: 'root' })
export class AppConfig {
  private config: PortalConfig = DEFAULTS;

  get apiBaseUrl(): string {
    return this.config.apiBaseUrl;
  }

  get mapTileUrl(): string {
    return this.config.mapTileUrl;
  }

  get mapAttribution(): string {
    return this.config.mapAttribution;
  }

  get mapReferrerPolicy(): ReferrerPolicy {
    return this.config.mapReferrerPolicy;
  }

  get mapInvertTiles(): boolean {
    return this.config.mapInvertTiles;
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
