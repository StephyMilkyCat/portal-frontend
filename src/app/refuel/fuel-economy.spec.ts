import { describe, expect, it } from 'vitest';

import { economyState, formatEconomy } from './fuel-economy';

const FIGURES = { milesPerGallon: 36.888, kmPerLitre: 13.059, pricePerKm: 10.698 };
const NONE = { milesPerGallon: null, kmPerLitre: null, pricePerKm: null };

describe('fuel economy', () => {
  it("formats the API's figures: mpg and p/km to 1 decimal, km/L to 2", () => {
    expect(formatEconomy(FIGURES)).toBe('36.9 mpg · 13.06 km/L · 10.7 p/km');
    expect(formatEconomy(NONE)).toBeNull();
  });

  it("is still to come on a vehicle's latest refuel, and missing on any other without figures", () => {
    expect(economyState({ ...FIGURES, isLatestForVehicle: false })).toBe('figures');
    expect(economyState({ ...NONE, isLatestForVehicle: true })).toBe('pending');
    expect(economyState({ ...NONE, isLatestForVehicle: false })).toBe('missing');
  });
});
