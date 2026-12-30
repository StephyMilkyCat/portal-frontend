import { Injectable, inject } from '@angular/core';

import { ApiClient } from '../core/api/api-client';
import { CreatedRefuel, RefuelInput, RefuelMonth, RefuelPage, RefuelQuery, Vehicle } from './refuel.models';

/** /vehicles and /refuels of the Portal API (api/README.md "Refuel log"). */
@Injectable({ providedIn: 'root' })
export class RefuelApi {
  private readonly api = inject(ApiClient);

  /** Every vehicle, the default first. */
  vehicles(): Promise<Vehicle[]> {
    return this.api.get('/vehicles');
  }

  /** Sets (or, with null, clears) a vehicle's preferred fuel type, for everyone; the vehicle as now stored. */
  setPreferredFuel(registration: string, fuelType: string | null): Promise<Vehicle> {
    return this.api.patch(`/vehicles/${encodeURIComponent(registration)}`, { preferredFuelType: fuelType });
  }

  list(query: RefuelQuery = {}): Promise<RefuelPage> {
    const params: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') params[key] = value;
    }
    return this.api.get('/refuels', { params });
  }

  /** The UK months that have refuels, newest first. */
  months(vehicle?: string): Promise<RefuelMonth[]> {
    return this.api.get('/refuels/months', { params: vehicle ? { vehicle } : {} });
  }

  /** A 409 when the price is not the one in effect at the refuel time (ApiError.problem.currentPrice). */
  create(input: RefuelInput): Promise<CreatedRefuel> {
    return this.api.post('/refuels', input);
  }

  /** Only the latest refuel of a vehicle: a 409 for any other. */
  delete(id: string): Promise<void> {
    return this.api.delete(`/refuels/${encodeURIComponent(id)}`);
  }
}
