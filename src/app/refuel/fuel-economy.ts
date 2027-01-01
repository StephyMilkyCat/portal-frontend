import { FuelEconomy } from './refuel.models';

/**
 * The fuel economy the API stores on a refuel, formatted. The page never computes it: it describes the
 * fuel bought at a refuel, and the API sets it when the vehicle's next refuel is recorded.
 */

export const ECONOMY_HELP =
  'The fuel economy of the fuel bought at this refuel, known once the vehicle’s next refuel is logged. ' +
  'It assumes every refuel fills the tank.';

export const PENDING_HELP = 'Known once the vehicle’s next refuel is logged.';

export const MISSING_HELP =
  'No figures: the next refuel travelled 0 miles, or the figures do not fit, as after a partial fill or a refuel missing from the log.';

/** "36.9 mpg · 13.06 km/L · 10.7 p/km", or null when the refuel has no figures. */
export function formatEconomy(economy: FuelEconomy): string | null {
  const parts = economyParts(economy);
  return parts && `${parts.mpg} · ${parts.kmPerLitre} · ${parts.pricePerKm}`;
}

/** The three figures formatted (mpg to 3 decimal, km/L to 3, p/km to 3), or null when there are none. */
export function economyParts(economy: FuelEconomy): { mpg: string; kmPerLitre: string; pricePerKm: string } | null {
  const { milesPerGallon, kmPerLitre, pricePerKm } = economy;
  if (milesPerGallon === null || kmPerLitre === null || pricePerKm === null) return null;
  return {
    // mpg: `${milesPerGallon.toFixed(1)} mpg`,
    // kmPerLitre: `${kmPerLitre.toFixed(2)} km/L`,
    // pricePerKm: `${pricePerKm.toFixed(1)} p/km`,
    mpg: `${milesPerGallon.toFixed(3)} mpg`,
    kmPerLitre: `${kmPerLitre.toFixed(3)} km/L`,
    pricePerKm: `${pricePerKm.toFixed(3)} p/km`,
  };
}

/** What a refuel's fuel economy cell shows: its figures, "After next refuel" on a vehicle's latest refuel, or "—". */
export function economyState(refuel: FuelEconomy & { isLatestForVehicle: boolean }): 'figures' | 'pending' | 'missing' {
  if (economyParts(refuel)) return 'figures';
  return refuel.isLatestForVehicle ? 'pending' : 'missing';
}
