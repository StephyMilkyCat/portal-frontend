/**
 * Numbers of the refuel form: decimals with at most two places, and the amount, computed the way the
 * API does. The API's figures are the ones stored; these are previews.
 */

/** A typed decimal ("40.12", " 455 ") with at most `scale` places, or null when it is not one. */
export function parseDecimal(text: string | null | undefined, scale = 2): number | null {
  const value = (text ?? '').trim();
  if (!new RegExp(`^\\d+(\\.\\d{1,${scale}})?$`).test(value)) return null;
  return Number(value);
}

/** The number in hundredths, as an integer (40.12 → 4012), immune to binary floating point. */
export function toHundredths(value: number): number {
  return Math.round(value * 100);
}

/**
 * Pounds: quantity (litres) × price (pence per litre) ÷ 100, rounded half-up to the penny, in integer
 * arithmetic like the API's BigDecimal: 40.12 L at 139.7p is £56.05. The largest product, about 10¹²,
 * is well inside a double's exact range.
 */
export function computeAmount(quantity: number, pricePence: number): number {
  const product = toHundredths(quantity) * toHundredths(pricePence); // ten-thousandths of a penny
  return Math.floor((product + 5000) / 10000) / 100;
}

const pounds = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

/** "£56.05" */
export function formatPounds(value: number): string {
  return pounds.format(value);
}

const penceValue = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 2, useGrouping: false });

/** "139.7p", "155.0p": a price in pence, to at least one decimal. */
export function formatPence(value: number): string {
  return `${formatPenceValue(value)}p`;
}

/** "139.7", "155.0": the same without the unit, where it goes without saying (the map's tags). */
export function formatPenceValue(value: number): string {
  return penceValue.format(value);
}

/** "45,522.4" */
export function formatNumber(value: number, maxDecimals = 2): string {
  return value.toLocaleString('en-GB', { maximumFractionDigits: maxDecimals });
}

const mileage = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 2 });

/** "45,210.0", "45,522.4": an odometer reading, to at least one decimal (the refuels page's mileage). */
export function formatMileage(value: number): string {
  return mileage.format(value);
}
