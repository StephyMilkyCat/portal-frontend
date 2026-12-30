/** Distances for the refuel map: great-circle (haversine), like the API's nearby search. */

const EARTH_RADIUS_KM = 6371.0088;
export const KM_PER_MILE = 1.609344;

export interface Point {
  latitude: number;
  longitude: number;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** The great-circle distance between two points, in km. */
export function distanceKm(a: Point, b: Point): number {
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, h)));
}

export const kmToMiles = (km: number) => km / KM_PER_MILE;

/** "0.8 km · 0.5 mi", "12 km · 7.5 mi" */
export function formatDistance(km: number): string {
  const short = (value: number) => (value < 10 ? value.toFixed(1) : Math.round(value).toString());
  return `${short(km)} km · ${short(kmToMiles(km))} mi`;
}

/** The largest radius the API's nearby search takes. */
export const MAX_RADIUS_KM = 50;

/**
 * The radius to search around the centre of the visible map: the distance to its farthest corner,
 * at least 0.5 km and at most MAX_RADIUS_KM. capped says the view is wider than the search.
 */
export function searchRadius(centre: Point, corner: Point): { radiusKm: number; capped: boolean } {
  const distance = distanceKm(centre, corner);
  return { radiusKm: Math.min(MAX_RADIUS_KM, Math.max(0.5, distance)), capped: distance > MAX_RADIUS_KM };
}
