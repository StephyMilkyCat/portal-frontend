/**
 * IANA time zones (users.timezone) and dates shown in them.
 *
 * The API accepts exactly the names IANA_TIME_ZONE matches, if its tz database knows them: the
 * Area/Location form (Asia/Hong_Kong, America/Argentina/Buenos_Aires, Etc/GMT-8) or UTC.
 */

/** The form of the names the API accepts (User::TIME_ZONE_FORMAT). Case-sensitive. */
export const IANA_TIME_ZONE =
  /^(?:(?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific|Etc)(?:\/[A-Za-z0-9_+-]+)+|UTC)$/;

/** Dates are written in English, like the rest of the interface. */
const LOCALE = 'en-US';

/** The device's own zone, as the browser reports it. */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

const supported = new Map<string, boolean>();

/** True if this browser can show times in the zone. */
export function isSupportedTimeZone(zone: string): boolean {
  let ok = supported.get(zone);
  if (ok === undefined) {
    try {
      new Intl.DateTimeFormat(LOCALE, { timeZone: zone });
      ok = true;
    } catch {
      ok = false;
    }
    supported.set(zone, ok);
  }
  return ok;
}

export type DateTimeFormat = 'mediumDate' | 'medium' | 'mediumShortTime' | 'long' | 'shortTime' | 'dayDate';

/** Times are on the 24-hour clock everywhere, 00:00 to 23:59, whatever the device's own setting. */
const H23: Intl.DateTimeFormatOptions = { hourCycle: 'h23' };

const FORMATS: Record<DateTimeFormat, Intl.DateTimeFormatOptions> = {
  mediumDate: { dateStyle: 'medium' }, // Dec 20, 2026
  medium: { dateStyle: 'medium', timeStyle: 'medium', ...H23 }, // Dec 20, 2026, 16:38:12
  mediumShortTime: { dateStyle: 'medium', timeStyle: 'short', ...H23 }, // Dec 20, 2026, 16:38
  long: { dateStyle: 'medium', timeStyle: 'long', ...H23 }, // Dec 20, 2026, 16:38:12 GMT+8
  shortTime: { timeStyle: 'short', ...H23 }, // 16:38
  dayDate: { weekday: 'long', month: 'long', day: 'numeric' }, // Sunday, December 20
};

/** The wall time in the zone at a moment, as a datetime-local value: "2026-12-29T17:30". */
export function zonedInputValue(at: Date, zone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

const LOCAL_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * The moment a wall time in the zone ("2026-12-29T17:30", a datetime-local value) stands for. In the
 * hour that repeats when the clocks go back, the earlier moment; null for a time in the hour skipped
 * when they go forward, and for anything that is not such a value.
 */
export function zonedTimeToUtc(local: string, zone: string): Date | null {
  const match = LOCAL_INPUT.exec(local);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  // Date.UTC rolls 2026-02-30 over to March: refuse anything that does not come back as written.
  if (Number.isNaN(wall) || new Date(wall).toISOString().slice(0, 16) !== local) return null;
  // The zone's offsets a day either side cover any one clock change; keep the moments that show this wall time.
  const offsets = [wall - 86_400_000, wall + 86_400_000].map((at) => Date.parse(`${zonedInputValue(new Date(at), zone)}Z`) - at);
  const moments = [...new Set(offsets.map((offset) => wall - offset))]
    .filter((at) => zonedInputValue(new Date(at), zone) === local)
    .sort((a, b) => a - b);
  return moments.length ? new Date(moments[0]) : null;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The value (an ISO 8601 time from the API, epoch milliseconds or a Date) in the zone; '—' when empty or invalid. */
export function formatDateTime(value: string | number | Date | null | undefined, format: DateTimeFormat, zone: string): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  const key = `${zone}|${format}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(LOCALE, { ...FORMATS[format], timeZone: zone });
    formatters.set(key, formatter);
  }
  return formatter.format(date);
}

/** The hour of the day (0–23) in the zone at the given moment. */
export function hourIn(zone: string, at: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(at)
    .find((part) => part.type === 'hour')?.value;
  return Number(hour ?? at.getHours()) % 24;
}

/** The zone's offset from UTC at the given moment: "GMT+08:00", "GMT-03:30", "GMT+00:00". */
export function utcOffset(zone: string, at = new Date()): string {
  const name = new Intl.DateTimeFormat(LOCALE, { timeZone: zone, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((part) => part.type === 'timeZoneName')?.value;
  return !name || name === 'GMT' ? 'GMT+00:00' : name;
}

export interface TimeZoneOption {
  /** The IANA name, which is what the API stores. */
  id: string;
  /** The place, readable: "Argentina / Buenos Aires". */
  label: string;
  offset: string;
}

export interface TimeZoneGroup {
  region: string;
  zones: TimeZoneOption[];
}

const REGIONS: Record<string, string> = {
  Africa: 'Africa',
  America: 'Americas',
  Antarctica: 'Antarctica',
  Arctic: 'Arctic',
  Asia: 'Asia',
  Atlantic: 'Atlantic Ocean',
  Australia: 'Australia',
  Europe: 'Europe',
  Indian: 'Indian Ocean',
  Pacific: 'Pacific Ocean',
  Etc: 'Fixed offsets',
};

let groups: TimeZoneGroup[] | undefined;

/**
 * Every zone this browser knows that the API accepts, except UTC, grouped by region and sorted by
 * place, each with its current offset from UTC. Built once, on first use.
 */
export function timeZoneGroups(): TimeZoneGroup[] {
  if (groups) return groups;
  const ids = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [deviceTimeZone()];
  const now = new Date();
  const byRegion = new Map<string, TimeZoneOption[]>();
  for (const id of new Set(ids)) {
    if (id === 'UTC' || !IANA_TIME_ZONE.test(id)) continue;
    const [area, ...place] = id.split('/');
    const option = { id, label: place.join(' / ').replaceAll('_', ' '), offset: utcOffset(id, now) };
    byRegion.set(area, [...(byRegion.get(area) ?? []), option]);
  }
  groups = [...byRegion]
    .map(([area, zones]) => ({ region: REGIONS[area] ?? area, zones: zones.sort((a, b) => a.label.localeCompare(b.label)) }))
    .sort((a, b) => a.region.localeCompare(b.region));
  return groups;
}
