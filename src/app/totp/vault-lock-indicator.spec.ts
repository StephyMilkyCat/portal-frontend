import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { VaultLock } from './vault-lock';
import { VaultLockIndicator } from './vault-lock-indicator';

describe('vault lock indicator', () => {
  it('shows the time left while unlocked, and locks the vault when pressed', async () => {
    const unlocked = signal(true);
    const vault = {
      unlocked,
      countdown: signal('1:42'),
      fractionLeft: signal(0.85),
      lock: vi.fn(() => unlocked.set(false)),
    };
    TestBed.configureTestingModule({ providers: [{ provide: VaultLock, useValue: vault }] });
    const fixture = TestBed.createComponent(VaultLockIndicator);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const button = () => element.querySelector('button');

    expect(button()?.textContent).toContain('1:42');
    expect(button()?.getAttribute('aria-label')).toBe('Vault unlocked, 1:42 left. Lock it now');

    button()!.click();
    await fixture.whenStable();

    expect(vault.lock).toHaveBeenCalled();
    expect(button()).toBeNull();
  });
});
