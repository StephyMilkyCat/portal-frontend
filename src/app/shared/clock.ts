import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';

import { TimeZoneService } from '../core/time/time-zone.service';
import { formatDateTime } from '../core/time/time-zones';

const RADIUS = 20;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * The time now in the zone the app uses (TimeZoneService): the zone, the time and the date, beside a
 * ring that fills with the seconds of the minute. Add .glass for a card.
 */
@Component({
  selector: 'app-clock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg class="ring" viewBox="0 0 48 48" aria-hidden="true">
      <circle class="track" cx="24" cy="24" [attr.r]="radius" />
      <circle
        class="progress"
        cx="24"
        cy="24"
        [attr.r]="radius"
        [class.restart]="second() === 0"
        [style.stroke-dasharray]="circumference"
        [style.stroke-dashoffset]="circumference * (1 - second() / 60)"
      />
      <text x="24" y="28.5" text-anchor="middle">{{ second() }}</text>
    </svg>
    <div class="min-w-0">
      <div class="eyebrow text-truncate">{{ zoneName() }}</div>
      <time class="time tabular-nums" [attr.datetime]="iso()">{{ time() }}</time>
      <div class="small text-body-secondary text-truncate">{{ date() }}</div>
    </div>
  `,
  styleUrl: './clock.scss',
})
export class Clock {
  private readonly zones = inject(TimeZoneService);
  private readonly now = signal(Date.now());

  protected readonly radius = RADIUS;
  protected readonly circumference = CIRCUMFERENCE;
  protected readonly second = computed(() => new Date(this.now()).getSeconds());
  protected readonly time = computed(() => formatDateTime(this.now(), 'shortTime', this.zones.zone()));
  protected readonly date = computed(() => formatDateTime(this.now(), 'dayDate', this.zones.zone()));
  protected readonly iso = computed(() => new Date(this.now()).toISOString());
  /** "Asia/Hong_Kong" as "Asia/Hong Kong". */
  protected readonly zoneName = computed(() => this.zones.zone().replaceAll('_', ' '));

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
