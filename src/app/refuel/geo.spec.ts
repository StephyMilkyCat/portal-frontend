import { describe, expect, it } from 'vitest';

import { distanceKm, formatDistance, searchRadius } from './geo';

const LONDON = { latitude: 51.5074, longitude: -0.1278 };
const BIRMINGHAM = { latitude: 52.4862, longitude: -1.8904 };

describe('distances', () => {
  it('measures great-circle distances like the API', () => {
    expect(distanceKm(LONDON, BIRMINGHAM)).toBeCloseTo(162.496, 2);
    expect(distanceKm(LONDON, LONDON)).toBe(0);
  });

  it('shows km and miles', () => {
    expect(formatDistance(0.8)).toBe('0.8 km · 0.5 mi');
    expect(formatDistance(12)).toBe('12 km · 7.5 mi');
  });

  it('searches as far as the farthest corner of the map, from 0.5 to 50 km', () => {
    expect(searchRadius(LONDON, { latitude: 51.5174, longitude: -0.1278 })).toEqual({ radiusKm: expect.closeTo(1.112, 3), capped: false });
    expect(searchRadius(LONDON, LONDON)).toEqual({ radiusKm: 0.5, capped: false });
    expect(searchRadius(LONDON, BIRMINGHAM)).toEqual({ radiusKm: 50, capped: true });
  });
});
