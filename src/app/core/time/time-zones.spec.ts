import { describe, expect, it } from 'vitest';

import { IANA_TIME_ZONE, formatDateTime, hourIn, isSupportedTimeZone, timeZoneGroups, utcOffset } from './time-zones';

const INSTANT = '2026-12-20T08:38:12Z';

describe('formatDateTime', () => {
  it('shows the same instant in the zone it is given', () => {
    expect(formatDateTime(INSTANT, 'long', 'Asia/Hong_Kong')).toBe('Dec 20, 2026, 4:38:12 PM GMT+8');
    expect(formatDateTime(INSTANT, 'long', 'America/New_York')).toBe('Dec 20, 2026, 3:38:12 AM EST');
    expect(formatDateTime(INSTANT, 'medium', 'UTC')).toBe('Dec 20, 2026, 8:38:12 AM');
    expect(formatDateTime(INSTANT, 'shortTime', 'Asia/Kolkata')).toBe('2:08 PM');
  });

  it('changes the calendar date where the zone is past midnight', () => {
    expect(formatDateTime('2026-12-20T20:00:00Z', 'mediumDate', 'Asia/Tokyo')).toBe('Dec 21, 2026');
    expect(formatDateTime('2026-12-20T20:00:00Z', 'mediumDate', 'Europe/London')).toBe('Dec 20, 2026');
  });

  it('names the weekday and date in the zone', () => {
    expect(formatDateTime(INSTANT, 'dayDate', 'Asia/Hong_Kong')).toBe('Sunday, December 20');
    expect(formatDateTime('2026-12-20T20:00:00Z', 'dayDate', 'Asia/Tokyo')).toBe('Monday, December 21');
  });

  it('tells the hour of the day in the zone', () => {
    expect(hourIn('Asia/Hong_Kong', new Date(INSTANT))).toBe(16);
    expect(hourIn('America/New_York', new Date(INSTANT))).toBe(3);
    expect(hourIn('UTC', new Date('2026-12-20T00:05:00Z'))).toBe(0);
  });

  it('accepts epoch milliseconds and dates, and shows a dash for nothing', () => {
    expect(formatDateTime(Date.parse(INSTANT), 'mediumDate', 'UTC')).toBe('Dec 20, 2026');
    expect(formatDateTime(new Date(INSTANT), 'mediumDate', 'UTC')).toBe('Dec 20, 2026');
    expect(formatDateTime(null, 'medium', 'UTC')).toBe('—');
    expect(formatDateTime('', 'medium', 'UTC')).toBe('—');
    expect(formatDateTime('not a date', 'medium', 'UTC')).toBe('—');
  });
});

describe('time zone names', () => {
  it('matches the names the API accepts', () => {
    for (const name of ['Asia/Hong_Kong', 'America/Argentina/Buenos_Aires', 'America/Port-au-Prince', 'Etc/GMT-8', 'UTC']) {
      expect(IANA_TIME_ZONE.test(name), name).toBe(true);
    }
    for (const name of ['asia/hong_kong', 'Hongkong', 'US/Pacific', 'GMT', '+08:00', 'HKT', ' UTC', '']) {
      expect(IANA_TIME_ZONE.test(name), name).toBe(false);
    }
  });

  it('knows which zones this runtime supports', () => {
    expect(isSupportedTimeZone('Asia/Hong_Kong')).toBe(true);
    expect(isSupportedTimeZone('Mars/Olympus_Mons')).toBe(false);
  });

  it('writes offsets with hours and minutes', () => {
    const winter = new Date('2026-01-15T12:00:00Z');
    expect(utcOffset('Asia/Hong_Kong', winter)).toBe('GMT+08:00');
    expect(utcOffset('America/St_Johns', winter)).toBe('GMT-03:30');
    expect(utcOffset('UTC', winter)).toBe('GMT+00:00');
  });

  it('groups the zones by region, without UTC or legacy aliases', () => {
    const groups = timeZoneGroups();
    const asia = groups.find((group) => group.region === 'Asia');
    expect(asia?.zones.find((zone) => zone.id === 'Asia/Hong_Kong')).toMatchObject({ label: 'Hong Kong' });
    const ids = groups.flatMap((group) => group.zones.map((zone) => zone.id));
    expect(ids).not.toContain('UTC');
    expect(ids.every((id) => IANA_TIME_ZONE.test(id))).toBe(true);
    expect(groups.map((group) => group.region)).toEqual([...groups.map((group) => group.region)].sort((a, b) => a.localeCompare(b)));
  });
});
