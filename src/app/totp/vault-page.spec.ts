import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { TotpApi } from './totp-api';
import { TotpSummary } from './totp.models';
import { VaultPage } from './vault-page';

function summary(id: string, issuer: string, imageUrl: string | null): TotpSummary {
  return {
    id,
    type: 'totp',
    labelIssuer: null,
    accountName: `${id}@example.test`,
    issuer,
    description: null,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    counter: null,
    imageUrl,
    recoveryCodesTotal: 0,
    recoveryCodesUnused: 0,
    createdAtUtc: '2026-12-01T00:00:00Z',
    updatedAtUtc: '2026-12-01T00:00:00Z',
  };
}

describe('vault page', () => {
  it("shows each secret's image, and the monogram when it has none", async () => {
    const secrets = [summary('a', 'Acme', 'https://acme.example.test/logo.png'), summary('b', 'Bravo', null)];
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: TotpApi, useValue: { list: async () => secrets } }],
    });
    const fixture = TestBed.createComponent(VaultPage);
    await fixture.whenStable();

    const avatars = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.secret-card app-avatar')];
    expect(avatars.map((avatar) => avatar.querySelector('img')?.getAttribute('src') ?? avatar.textContent?.trim())).toEqual([
      'https://acme.example.test/logo.png',
      'BR',
    ]);
  });
});
