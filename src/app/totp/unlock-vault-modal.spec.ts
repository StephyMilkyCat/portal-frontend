import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../core/api/api-error';
import { AuthService } from '../core/auth/auth.service';
import { UnlockVaultModal } from './unlock-vault-modal';
import { VaultLock } from './vault-lock';

describe('unlock vault dialog', () => {
  it('stays open on a wrong password and closes once the vault is unlocked', async () => {
    const unlock = vi.fn(async (password: string) => {
      if (password !== 'right') throw new ApiError(403, { title: 'The password is incorrect.' });
    });
    const active = { close: vi.fn(), dismiss: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: VaultLock, useValue: { unlock, windowSeconds: signal(120) } },
        { provide: NgbActiveModal, useValue: active },
        { provide: AuthService, useValue: { userName: signal('cat') } },
      ],
    });
    const fixture = TestBed.createComponent(UnlockVaultModal);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const password = element.querySelector<HTMLInputElement>('#unlock-password')!;
    const submit = async (value: string) => {
      password.value = value;
      password.dispatchEvent(new Event('input'));
      await fixture.whenStable(); // as after a real keystroke
      element.querySelector('form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
    };

    expect(element.textContent).toContain('of all your secrets for 2 minutes');

    await submit('wrong');
    expect(unlock).toHaveBeenLastCalledWith('wrong');
    expect(active.close).not.toHaveBeenCalled();
    expect(element.querySelector('.invalid-feedback')?.textContent).toContain('The password is incorrect.');
    expect(password.value).toBe('');

    await submit('right');
    expect(active.close).toHaveBeenCalledWith(true);
  });
});
