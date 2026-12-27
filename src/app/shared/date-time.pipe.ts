import { Pipe, PipeTransform, inject } from '@angular/core';

import { TimeZoneService } from '../core/time/time-zone.service';
import { DateTimeFormat, formatDateTime } from '../core/time/time-zones';

/**
 * A date or time in the zone the app uses (TimeZoneService): the account's zone when it has one,
 * otherwise the device's. Use it for every absolute time instead of Angular's DatePipe, which
 * cannot take an IANA zone name. '—' when empty.
 *
 *   {{ user.createdAtUtc | dateTime: 'mediumDate' }}   Dec 20, 2026
 *   [title]="event.occurredAtUtc | dateTime: 'long'"   Dec 20, 2026, 4:38:12 PM GMT+8
 *
 * Impure so that it reads the zone on every check: the read is tracked, so OnPush views refresh
 * when the zone changes. The last result is reused while value, format and zone stay the same.
 */
@Pipe({ name: 'dateTime', pure: false })
export class DateTimePipe implements PipeTransform {
  private readonly zones = inject(TimeZoneService);
  private last: { value: unknown; format: DateTimeFormat; zone: string; text: string } | null = null;

  transform(value: string | number | Date | null | undefined, format: DateTimeFormat = 'medium'): string {
    const zone = this.zones.zone();
    const last = this.last;
    if (last && last.value === value && last.format === format && last.zone === zone) return last.text;
    const text = formatDateTime(value, format, zone);
    this.last = { value, format, zone, text };
    return text;
  }
}
