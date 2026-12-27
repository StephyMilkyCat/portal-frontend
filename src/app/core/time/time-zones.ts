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

export type DateTimeFormat = 'mediumDate' | 'medium' | 'long' | 'shortTime' | 'dayDate';

const FORMATS: Record<DateTimeFormat, Intl.DateTimeFormatOptions> = {
  mediumDate: { dateStyle: 'medium' }, // Dec 20, 2026
  medium: { dateStyle: 'medium', timeStyle: 'medium' }, // Dec 20, 2026, 4:38:12 PM
  long: { dateStyle: 'medium', timeStyle: 'long' }, // Dec 20, 2026, 4:38:12 PM GMT+8
  shortTime: { timeStyle: 'short' }, // 4:38 PM
  dayDate: { weekday: 'long', month: 'long', day: 'numeric' }, // Sunday, December 20
};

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
