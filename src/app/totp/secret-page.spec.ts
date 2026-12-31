import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../core/api/api-error';
import { SecretPage } from './secret-page';
import { TotpApi } from './totp-api';
import { REVEAL, SECRET } from './totp.fixtures';
import { TotpReveal, TotpSecret } from './totp.models';
import { UnlockVaultModal } from './unlock-vault-modal';
import { VaultLock } from './vault-lock';

/** A stand-in for the vault-wide lock: unlocked or not, with a fixed countdown. */
function fakeVault(unlocked: boolean) {
  const state = signal(unlocked);
  return {
    unlocked: state.asReadonly(),
    countdown: signal('1:42').asReadonly(),
    windowSeconds: signal(120).asReadonly(),
    sync: vi.fn(async () => undefined),
    lock: vi.fn(async () => state.set(false)),
    forget: vi.fn(() => state.set(false)),
    /** What a successful unlock (in the dialog, or on another page) does. */
    open: () => state.set(true),
  };
}

/** Lets effects, the mocked API calls and change detection all finish. */
async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

/** The secret page for `secret`. The unlock dialog, when opened, unlocks the vault. */
async function setUp(secret: TotpSecret, reveal: TotpReveal | ApiError, unlocked = false) {
  const vault = fakeVault(unlocked);
  const modal = { open: vi.fn(() => ({ result: Promise.resolve(true).then(() => vault.open()) })) };
  const api = {
    get: async () => secret,
    reveal: vi.fn(async () => {
      if (reveal instanceof ApiError) throw reveal;
      return reveal;
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: TotpApi, useValue: api },
      { provide: NgbModal, useValue: modal },
      { provide: VaultLock, useValue: vault },
    ],
  });
  const fixture = TestBed.createComponent(SecretPage);
  fixture.componentRef.setInput('id', secret.id);
  await settle(fixture);
  const page = fixture.nativeElement as HTMLElement;
  return {
    vault,
    modal,
    api,
    page,
    settle: () => settle(fixture),
    buttons: (label: string) => [...page.querySelectorAll('button')].filter((button) => button.textContent?.trim() === label),
    replace: () => page.querySelector('button[aria-label="Replace codes"]'),
    codes: () => [...page.querySelectorAll('.code-item .value')].map((code) => code.textContent),
  };
}

describe('secret page', () => {
  it('keeps the QR code, URI and recovery codes locked until the vault is unlocked', async () => {
    const { vault, modal, api, page, settle, buttons, replace, codes } = await setUp(SECRET, REVEAL);

    expect(page.querySelector('qrcode')).toBeNull();
    expect(page.textContent).not.toContain('otpauth://');
    expect(codes()).toEqual([]);
    expect(page.textContent).toContain('1 of 2 left');
    expect(buttons('Unlock')).toHaveLength(2); // one in each pane
    expect(replace()).toBeNull(); // replacing the codes needs the unlock too
    expect(api.reveal).not.toHaveBeenCalled();

    buttons('Unlock')[1].click();
    await settle();

    expect(modal.open).toHaveBeenCalledWith(UnlockVaultModal, expect.anything());
    expect(api.reveal).toHaveBeenCalledWith('s1');
    expect(page.querySelector('qrcode')).not.toBeNull();
    expect(codes()).toEqual(['alpha-111', 'bravo-222']);
    expect(replace()).not.toBeNull();
    expect(page.textContent).toContain('1:42'); // the vault's countdown
    expect(page.querySelector('#include-image')).toBeNull(); // no image, no switch

    buttons('Lock')[0].click();
    await settle();

    expect(vault.lock).toHaveBeenCalled();
    expect(page.querySelector('qrcode')).toBeNull();
    expect(codes()).toEqual([]);
    expect(replace()).toBeNull();
  });

  it('shows everything at once while the vault is unlocked, and hides it when the time runs out', async () => {
    const { vault, modal, page, settle, codes } = await setUp(SECRET, REVEAL, true);

    expect(modal.open).not.toHaveBeenCalled(); // unlocked on another secret's page: no password
    expect(page.querySelector('qrcode')).not.toBeNull();
    expect(codes()).toEqual(['alpha-111', 'bravo-222']);

    vault.forget(); // what the countdown does when it reaches zero
    await settle();

    expect(page.querySelector('qrcode')).toBeNull();
    expect(codes()).toEqual([]);
  });

  it('treats a 403 from the API as locked', async () => {
    const { vault, page } = await setUp(SECRET, new ApiError(403, { title: 'The vault is locked.' }), true);

    expect(vault.forget).toHaveBeenCalled();
    expect(page.querySelector('qrcode')).toBeNull();
  });

  it('adds the image to the URI only when the switch is on', async () => {
    const withImage = `${REVEAL.uri}&image=https%3A%2F%2Facme.example.test%2Flogo.png`;
    const { vault, page, settle } = await setUp(
      { ...SECRET, imageUrl: 'https://acme.example.test/logo.png' },
      { ...REVEAL, uriWithImage: withImage },
      true,
    );
    page.querySelector<HTMLButtonElement>('button[aria-label="Reveal URI"]')!.click();
    await settle();
    const uri = () => page.querySelector('#uri')?.textContent;
    const toggle = () => page.querySelector<HTMLInputElement>('#include-image')!;

    expect(toggle().checked).toBe(false);
    expect(uri()).toBe(REVEAL.uri);

    toggle().click();
    await settle();
    expect(uri()).toBe(withImage);

    // Locking turns it off again.
    vault.forget();
    await settle();
    vault.open();
    await settle();
    expect(toggle().checked).toBe(false);
  });

  it('asks for the password before codes can be added to a secret that has none', async () => {
    const { page, settle, buttons, replace } = await setUp(
      { ...SECRET, recoveryCodesTotal: 0, recoveryCodesUnused: 0 },
      { ...REVEAL, recoveryCodes: [] },
    );

    expect(page.textContent).toContain('No recovery codes stored. Enter your password');
    expect(replace()).toBeNull();

    buttons('Unlock')[1].click();
    await settle();

    expect(replace()).not.toBeNull();
    expect(page.querySelector('.code-list')).toBeNull();
    expect(page.textContent).toContain('No recovery codes stored. Use Replace');
  });

  it('shows the description last in the side column, below the recovery codes, and none when there is none', async () => {
    const { page } = await setUp({ ...SECRET, description: '**Work** account.\nThe backup phone has it too.' }, REVEAL);
    const sections = [...page.querySelectorAll('.col-xl-5 section')];
    const eyebrows = sections.map((section) => section.querySelector('.eyebrow')?.textContent?.trim());

    expect(eyebrows).toEqual(['Recovery codes', 'Description']);
    expect(sections[1].querySelector('.description strong')?.textContent).toBe('Work'); // Markdown
    expect(sections[1].querySelector('.description br')).not.toBeNull(); // the line break kept
    expect(page.querySelector('header .description')).toBeNull(); // no longer under the issuer

    TestBed.resetTestingModule();
    const without = await setUp(SECRET, REVEAL);
    expect(without.page.querySelector('.description')).toBeNull();
    expect(without.page.textContent).not.toContain('Description');
  });
});
