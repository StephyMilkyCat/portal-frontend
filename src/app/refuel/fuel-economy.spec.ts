import { describe, expect, it } from 'vitest';

import { economyState, formatEconomy } from './fuel-economy';

const FIGURES = { milesPerGallon: 36.888, kmPerLitre: 13.059, pricePerKm: 10.698 };
const NONE = { milesPerGallon: null, kmPerLitre: null, pricePerKm: null };

describe('fuel economy', () => {
  it("formats the API's figures to three decimals each", () => {
    expect(formatEconomy(FIGURES)).toBe('36.888 mpg · 13.059 km/L · 10.698 p/km');
    // Rounded, and padded with zeros, to three decimals.
    expect(formatEconomy({ milesPerGallon: 40, kmPerLitre: 14.1236, pricePerKm: 9.5 })).toBe('40.000 mpg · 14.124 km/L · 9.500 p/km');
    expect(formatEconomy(NONE)).toBeNull();
  });

  it("is still to come on a vehicle's latest refuel, and missing on any other without figures", () => {
    expect(economyState({ ...FIGURES, isLatestForVehicle: false })).toBe('figures');
    expect(economyState({ ...NONE, isLatestForVehicle: true })).toBe('pending');
    expect(economyState({ ...NONE, isLatestForVehicle: false })).toBe('missing');
  });
});
