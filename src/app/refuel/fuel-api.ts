import { Injectable, inject } from '@angular/core';

import { ApiClient } from '../core/api/api-client';
import { NearbyResult, PostcodePlace, StationDetail } from './refuel.models';

/** The /fuel routes the refuel log uses (api/README.md "Fuel prices" and "Refuel log"). */
@Injectable({ providedIn: 'root' })
export class FuelApi {
  private readonly api = inject(ApiClient);

  /** Open stations within radiusKm (at most 50) of a point, nearest first. */
  nearby(latitude: number, longitude: number, radiusKm: number, limit: number): Promise<NearbyResult> {
    return this.api.get('/fuel/nearby', {
      params: { latitude: latitude.toFixed(6), longitude: longitude.toFixed(6), radiusKm: radiusKm.toFixed(2), limit },
    });
  }

  /** Where a UK postcode ("M15 5AS", any case and spacing) or the first half of one ("M15") is: 404 when unknown. */
  postcode(postcode: string): Promise<PostcodePlace> {
    return this.api.get('/fuel/postcode', { params: { postcode } });
  }

  /** A station and, for each fuel, the price row in effect at `at` (now when absent). */
  station(id: string, at?: Date): Promise<StationDetail> {
    return this.api.get(`/fuel/stations/${encodeURIComponent(id)}`, { params: at ? { at: at.toISOString() } : {} });
  }
}
