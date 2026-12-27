import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../core/auth/auth.service';
import { TotpApi } from './totp-api';
import { VaultUnlockState } from './totp.models';
import { VaultLock, formatCountdown } from './vault-lock';

const LOCKED: VaultUnlockState = { unlockedUntilUtc: null, secondsLeft: 0, unlockSeconds: 120 };
const open = (secondsLeft: number): VaultUnlockState => ({ unlockedUntilUtc: '2026-12-29T12:02:00.000Z', secondsLeft, unlockSeconds: 120 });

/** The real VaultLock, with a fake API that starts locked (or with `initial`). */
async function setUp(initial = LOCKED) {
  const signedIn = signal(true);
  const api = {
    unlockState: vi.fn(async () => initial),
    unlock: vi.fn(async (password: string) => {
      if (password !== 'right') throw new Error('The password is incorrect.');
      return open(120);
    }),
    lock: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: TotpApi, useValue: api },
      { provide: AuthService, useValue: { isAuthenticated: signedIn } },
    ],
  });
  const vault = TestBed.inject(VaultLock);
  TestBed.tick(); // runs the effect that reads the window after signing in
  await vi.advanceTimersByTimeAsync(0);
  return { vault, api, signedIn };
}

describe('vault lock', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('counts an unlock down, then locks itself when the time runs out', async () => {
    const { vault, api } = await setUp();
    expect(api.unlockState).toHaveBeenCalled();
    expect(vault.unlocked()).toBe(false);
    expect(vault.windowSeconds()).toBe(120);

    await expect(vault.unlock('wrong')).rejects.toThrow();
    expect(vault.unlocked()).toBe(false);

    await vault.unlock('right');
    expect(vault.unlocked()).toBe(true);
    expect(vault.countdown()).toBe('2:00');

    await vi.advanceTimersByTimeAsync(61_000);
    expect(vault.countdown()).toBe('0:59');
    expect(vault.fractionLeft()).toBeCloseTo(59 / 120);

    await vi.advanceTimersByTimeAsync(59_000);
    expect(vault.unlocked()).toBe(false);
    expect(vault.countdown()).toBe('0:00');
  });

  it('locks at once when asked, and tells the API', async () => {
    const { vault, api } = await setUp();
    await vault.unlock('right');

    await vault.lock();

    expect(vault.unlocked()).toBe(false);
    expect(api.lock).toHaveBeenCalled();
  });

  it('picks up a window that is still open, for example after a reload', async () => {
    const { vault } = await setUp(open(75));

    expect(vault.unlocked()).toBe(true);
    expect(vault.countdown()).toBe('1:15');
  });

  it('ends the window on signing out', async () => {
    const { vault, signedIn } = await setUp(open(75));

    signedIn.set(false);
    TestBed.tick();

    expect(vault.unlocked()).toBe(false);
  });

  it('formats the countdown as m:ss', () => {
    expect([120, 61, 9, 0].map(formatCountdown)).toEqual(['2:00', '1:01', '0:09', '0:00']);
  });
});
