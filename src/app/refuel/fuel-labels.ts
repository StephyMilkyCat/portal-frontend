/**
 * The fuel types the Fuel Finder feed sends, in its order (FuelCurrentPrice::KNOWN_FUEL_TYPES): the
 * choices of a vehicle's preferred fuel type (Vehicle::FUEL_TYPES, ck_vehicles_preferred_fuel_type).
 */
export const FUEL_TYPES = ['E10', 'E5', 'B7_STANDARD', 'B7_PREMIUM', 'B10', 'HVO'] as const;

/** Fuel types as the Fuel Finder feed names them. */
const LABELS: Record<string, string> = {
  E10: 'Unleaded',
  E5: 'Super unleaded',
  B7_STANDARD: 'Diesel',
  B7_PREMIUM: 'Premium diesel',
  B10: 'Diesel B10',
  HVO: 'HVO',
};

/** "Unleaded" for E10; a fuel the feed adds later shows as its code. */
export function fuelLabel(fuelType: string): string {
  return LABELS[fuelType] ?? fuelType;
}

/** The pump's code: E10, E5, B7, B10, HVO. */
export function fuelCode(fuelType: string): string {
  return fuelType.replace(/_(STANDARD|PREMIUM)$/, '');
}

/** The label with the pump's code unless the label says it: "Unleaded (E10)", "Premium diesel (B7)", "HVO". */
export function fuelName(fuelType: string): string {
  const label = fuelLabel(fuelType);
  const code = fuelCode(fuelType);
  return label.includes(code) ? label : `${label} (${code})`;
}
