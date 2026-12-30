import { describe, expect, it } from 'vitest';

import { computeAmount, formatMileage, formatPence, formatPenceValue, formatPounds, parseDecimal } from './amount';

describe('refuel numbers', () => {
  it('reads decimals with at most two places', () => {
    expect(['40.12', ' 455 ', '0', '312.4'].map((text) => parseDecimal(text))).toEqual([40.12, 455, 0, 312.4]);
    expect(['', 'abc', '1.234', '-1', '1e3', '4,5', '.5'].map((text) => parseDecimal(text))).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it('computes the amount as the API does: quantity × price ÷ 100, half-up to the penny', () => {
    expect(computeAmount(40.12, 139.7)).toBe(56.05); // 5,604.764p
    expect(computeAmount(10, 139.65)).toBe(13.97); // 1,396.5p rounds up, not to even
    expect(computeAmount(38.5, 141.9)).toBe(54.63); // 5,463.15p
    expect(computeAmount(0.01, 0.01)).toBe(0);
    expect(computeAmount(9999.99, 9999.99)).toBe(999998);
  });

  it('formats pounds and pence', () => {
    expect(formatPounds(56.05)).toBe('£56.05');
    expect(formatPounds(1234.5)).toBe('£1,234.50');
    expect([139.7, 140, 141.95].map(formatPence)).toEqual(['139.7p', '140.0p', '141.95p']);
    expect([139.7, 155, 141.95, 1234.5].map(formatPenceValue)).toEqual(['139.7', '155.0', '141.95', '1234.5']);
  });

  it('formats a mileage to at least one decimal', () => {
    expect([45_210, 45_522.4, 45_522.45, 0].map(formatMileage)).toEqual(['45,210.0', '45,522.4', '45,522.45', '0.0']);
  });
});
