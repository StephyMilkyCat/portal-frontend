import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../core/auth/auth.service';
import { TimeZoneService } from '../core/time/time-zone.service';
import { hourIn } from '../core/time/time-zones';
import { Clock } from '../shared/clock';

/** "Good morning" from 5 to 11, "Good afternoon" from 12 to 17, "Good evening" otherwise. */
export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  return 'Good evening';
}

interface Shortcut {
  url: string;
  icon: string;
  tone: string;
  title: string;
  text: string;
}

/**
 * The page after signing in ("/"): a greeting, shortcuts into the app and placeholders for what is
 * to come. For now it calls no API of its own.
 */
@Component({
  selector: 'app-home-page',
  imports: [RouterLink, Clock],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  private readonly auth = inject(AuthService);
  private readonly zones = inject(TimeZoneService);

  // The greeting follows the clock: checked every minute.
  private readonly now = signal(Date.now());
  protected readonly greeting = computed(() => greeting(hourIn(this.zones.zone(), new Date(this.now()))));
  /** The first name once the profile has loaded, the user name until then. */
  protected readonly name = computed(() => this.auth.profile()?.firstName?.trim() || this.auth.displayName());

  protected readonly shortcuts = computed<Shortcut[]>(() => [
    { url: '/vault', icon: 'bi-safe2', tone: 'violet', title: 'Vault', text: 'Your authenticator secrets, live codes and recovery codes.' },
    { url: '/vault/new', icon: 'bi-qr-code-scan', tone: 'cyan', title: 'Add a secret', text: 'Scan a QR code, paste an otpauth:// URI or type it in.' },
    { url: '/refuels', icon: 'bi-fuel-pump', tone: 'teal', title: 'Refuels', text: 'Your refuels: log one at the pump, browse by vehicle or month.' },
    ...(this.auth.isAdmin()
      ? [{ url: '/admin/users', icon: 'bi-people', tone: 'amber', title: 'Users', text: 'Accounts, roles, sessions and activity.' }]
      : []),
  ]);

  /** Placeholders, until the home page has real content. */
  protected readonly upcoming = [
    { icon: 'bi-speedometer2', title: 'At a glance', text: 'Summaries from each tool will be shown here.' },
    { icon: 'bi-activity', title: 'Recent activity', text: 'Your latest sign-ins and changes will be listed here.' },
    { icon: 'bi-puzzle', title: 'More tools', text: 'New tools will join the vault here as Milky Cat grows.' },
  ];

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
