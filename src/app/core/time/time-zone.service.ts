import { Injectable, computed, signal } from '@angular/core';

import { deviceTimeZone, isSupportedTimeZone } from './time-zones';

const KEY = 'portal.time-zone';

/**
 * The time zone every date of the app is shown in.
 *
 * - The signed-in user's time zone (users.timezone), when the account has one: it is followed on
 *   every device, whatever the device's own zone is.
 * - Otherwise (null) the device's zone. It is read again whenever the app becomes visible, so a
 *   device that moved to another zone is followed too.
 *
 * AuthService sets the account's zone when the profile loads and clears it on sign-out. It is also
 * kept in localStorage, so it applies from the first render, before GET /users/me answers, and
 * offline; other tabs pick up a change at once.
 */
@Injectable({ providedIn: 'root' })
export class TimeZoneService {
  private readonly deviceState = signal(deviceTimeZone());
  private readonly accountState = signal<string | null>(read());

  /** The device's own zone. */
  readonly device = this.deviceState.asReadonly();
  /** The signed-in user's zone (users.timezone); null to follow the device. */
  readonly account = this.accountState.asReadonly();
  /** The zone dates are shown in. An account zone this browser does not know falls back to the device's. */
  readonly zone = computed(() => {
    const account = this.accountState();
    return account && isSupportedTimeZone(account) ? account : this.deviceState();
  });
  /** True while the account's zone is the one in use. */
  readonly followsAccount = computed(() => this.zone() === this.accountState());

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.deviceState.set(deviceTimeZone());
    });
    window.addEventListener('storage', (event) => {
      if (event.key === KEY || event.key === null) this.accountState.set(read());
    });
  }

  /** Called by AuthService with the profile's zone, and with null on sign-out. */
  setAccountZone(zone: string | null): void {
    this.accountState.set(zone);
    try {
      if (zone) localStorage.setItem(KEY, zone);
      else localStorage.removeItem(KEY);
    } catch {
      // Storage can be unavailable (private browsing); the zone still applies to this tab.
    }
  }
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
