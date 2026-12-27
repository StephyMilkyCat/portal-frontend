import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import { AuthService } from '../core/auth/auth.service';
import { TotpApi } from './totp-api';
import { VaultUnlockState } from './totp.models';

/** Seconds as m:ss, for the countdown. */
export function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * The vault's unlock window (API spec §11.7), shared by every page. One password unlocks the QR codes,
 * URIs and recovery codes of every secret for a short while (two minutes by default), until the time
 * runs out or the user locks the vault again. The API keeps the window and enforces it; this counts it
 * down for the pages.
 */
@Injectable({ providedIn: 'root' })
export class VaultLock {
  private readonly api = inject(TotpApi);
  private readonly auth = inject(AuthService);

  /** When the window ends, on this device's clock (from the API's secondsLeft). */
  private readonly endsAt = signal<number | null>(null);
  private readonly now = signal(Date.now());
  private timer: ReturnType<typeof setInterval> | undefined;

  /** How long one unlock lasts, in seconds, once the API has said. */
  readonly windowSeconds = signal<number | null>(null);
  readonly secondsLeft = computed(() => {
    const end = this.endsAt();
    return end === null ? 0 : Math.max(0, Math.ceil((end - this.now()) / 1000));
  });
  readonly unlocked = computed(() => this.secondsLeft() > 0);
  /** The time left as m:ss. */
  readonly countdown = computed(() => formatCountdown(this.secondsLeft()));
  /** The share of the window that is left, from 1 down to 0. */
  readonly fractionLeft = computed(() => {
    const total = this.windowSeconds();
    return total ? Math.min(1, this.secondsLeft() / total) : 0;
  });

  constructor() {
    // Read the window after signing in (it may still be open after a reload); signing out ends it.
    effect(() => {
      const signedIn = this.auth.isAuthenticated();
      untracked(() => (signedIn ? void this.sync() : this.stop()));
    });
  }

  /** Confirms the password and unlocks the vault. A wrong password rejects with the API's 403. */
  async unlock(password: string): Promise<void> {
    this.apply(await this.api.unlock(password));
  }

  /** Locks the vault at once. The API is told too; if it cannot be reached, its window still runs out. */
  async lock(): Promise<void> {
    this.stop();
    try {
      await this.api.lock();
    } catch {
      // offline: the window on the server ends by itself
    }
  }

  /** Reads the window from the API, for example after a reload or a change in another tab. */
  async sync(): Promise<void> {
    try {
      this.apply(await this.api.unlockState());
    } catch {
      // offline or signed out: keep what is known
    }
  }

  /** The API answered that the vault is locked (its window ended, or another tab locked it). */
  forget(): void {
    this.stop();
  }

  private apply(state: VaultUnlockState): void {
    this.windowSeconds.set(state.unlockSeconds);
    if (state.secondsLeft <= 0) {
      this.stop();
      return;
    }
    this.now.set(Date.now());
    this.endsAt.set(Date.now() + state.secondsLeft * 1000);
    this.timer ??= setInterval(() => {
      this.now.set(Date.now());
      if (!this.unlocked()) this.stop();
    }, 250);
  }

  private stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.endsAt.set(null);
  }
}
