/**
 * The refuel log's API shapes (api/README.md "Refuel log", ../SPEC-Refuel.md). Mileages and ranges
 * are miles, quantities litres, prices pence per litre, amounts pounds; times are ISO 8601 in UTC.
 */

/** Refuel times are typed and shown in UK time, and months are UK months, whatever the user's zone. */
export const UK_ZONE = 'Europe/London';

/** GET /vehicles item. Vehicles are managed with SQL; the app only sets their preferred fuel type. */
export interface Vehicle {
  registration: string;
  make: string;
  model: string;
  isDefault: boolean;
  /** The fuel the map is priced in and preselected (one of FUEL_TYPES), shared by everyone; null: none. */
  preferredFuelType: string | null;
  /** The latest refuel's closing mileage: the next refuel's opening mileage. Null before the first refuel. */
  lastClosingMileage: number | null;
  /** A new refuel must be later than this. */
  lastRefuelledAtUtc: string | null;
  lastFuelType: string | null;
  refuelCount: number;
}

/** A station's address, as refuels carry it. */
export interface StationAddress {
  id: string;
  brandName: string | null;
  tradingName: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  county: string | null;
  country: string | null;
  postcode: string | null;
}

/** A current price of GET /fuel/nearby: what the station charges now. */
export interface CurrentPrice {
  fuelType: string;
  price: number;
  effectiveAtUtc: string;
  reportedAtUtc: string;
}

/** GET /fuel/nearby station (the fields the map uses). */
export interface NearbyStation extends StationAddress {
  latitude: number;
  longitude: number;
  distanceKm: number;
  isMotorwayServiceStation: boolean;
  isSupermarketServiceStation: boolean;
  /** Every fuel the station sells now, at its current price. */
  prices: CurrentPrice[];
}

export interface NearbyResult {
  latitude: number;
  longitude: number;
  radiusKm: number;
  stations: NearbyStation[];
  source: string;
}

/** GET /fuel/postcode: where a UK postcode is, or the centre of the area of the first half of one ("M15"). */
export interface PostcodePlace {
  postcode: string;
  kind: 'postcode' | 'outcode';
  latitude: number;
  longitude: number;
  source: string;
}

/** A fuel of GET /fuel/stations/{id}: the price row a refuel at that time points at. */
export interface StationPrice {
  fuelType: string;
  fuelPricingId: string;
  price: number;
  effectiveAtUtc: string;
  /** When the station last confirmed the price: only for now, null for an earlier time. */
  reportedAtUtc: string | null;
}

/** GET /fuel/stations/{id}?at= */
export interface StationDetail extends StationAddress {
  latitude: number;
  longitude: number;
  isTemporarilyClosed: boolean;
  isPermanentlyClosed: boolean;
  at: string;
  prices: StationPrice[];
  source: string;
}

/** The fuel economy of the fuel bought at a refuel: null until the vehicle's next refuel, or when it cannot be computed. */
export interface FuelEconomy {
  milesPerGallon: number | null;
  kmPerLitre: number | null;
  pricePerKm: number | null;
}

/** GET /refuels item. */
export interface Refuel extends FuelEconomy {
  id: string;
  refuelledAtUtc: string;
  createdAtUtc: string;
  vehicle: { registration: string; make: string; model: string };
  station: StationAddress;
  fuelType: string;
  fuelPricingId: string;
  unitPrice: number;
  priceEffectiveAtUtc: string;
  quantity: number;
  /** Computed: quantity × unit price ÷ 100, half-up to the penny. */
  amount: number;
  /** The receipt's amount, when typed. */
  amountOverride: number | null;
  /** What was paid: the override when there is one, else the computed amount. */
  finalAmount: number;
  openingMileage: number;
  travelledMileage: number;
  closingMileage: number;
  rangeBeforeRefuel: number;
  rangeAfterRefuel: number;
  /** The one refuel per vehicle that can be deleted, and whose fuel economy is still to come. */
  isLatestForVehicle: boolean;
}

/** POST /refuels response: the new refuel, and the vehicle's previous refuel with the fuel economy it was just given. */
export interface CreatedRefuel extends Refuel {
  completedRefuel: CompletedRefuel | null;
}

export interface CompletedRefuel extends FuelEconomy {
  id: string;
  refuelledAtUtc: string;
}

export interface RefuelPage {
  vehicle: string | null;
  month: string | null;
  items: Refuel[];
  /** Unfiltered lists only. */
  pagination: { page: number; perPage: number; totalCount: number; totalPages: number } | null;
  /** Lists filtered by vehicle or month only. */
  summary: { count: number; totalQuantity: number; totalAmount: number; totalTravelled: number } | null;
}

export interface RefuelMonth {
  month: string;
  count: number;
}

export const PAGE_SIZES = [20, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

/** GET /refuels: either a page of every refuel, or every refuel of a vehicle, a month or both. */
export interface RefuelQuery {
  page?: number;
  perPage?: PageSize;
  vehicle?: string;
  month?: string;
}

/** POST /refuels body. Closing mileage, unit price and amount are the API's to compute. */
export interface RefuelInput {
  vehicleRegistration: string;
  fuelPricingId: string;
  /** Absent: now, by the API's clock. */
  refuelledAt?: string;
  /** Only on a vehicle's first refuel. */
  openingMileage?: number;
  travelledMileage: number;
  quantity: number;
  amountOverride?: number;
  rangeBeforeRefuel: number;
  rangeAfterRefuel: number;
}

/** The brand, or the trading name when the feed has no brand. */
export function stationName(station: Pick<StationAddress, 'brandName' | 'tradingName'>): string {
  return station.brandName?.trim() || station.tradingName;
}

/** The address lines that are present, in order: line 1, line 2, city, county, country, postcode. */
export function addressLines(station: StationAddress): string[] {
  return [
    station.addressLine1,
    station.addressLine2,
    station.city,
    station.county,
    // station.country,
    station.postcode,
  ]
    .map((line) => line?.trim())
    .filter((line): line is string => !!line);
}

/** POST /refuels/{id}/emails: the saved groups and the ad-hoc ones the report is mailed to, one mail per group. */
export interface RefuelEmailRequest {
  groupIds: string[];
  /** Not stored: this refuel's mail only. */
  adhocGroups: { to: string[]; cc: string[]; bcc: string[] }[];
}

/** The answer: what every mail was, and each group's result (a group that failed did not stop the others). */
export interface RefuelEmailResult {
  subject: string;
  attachment: string;
  results: { name: string; groupId: string | null; recipientCount: number; sent: boolean; error: string | null }[];
}
