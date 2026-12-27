import { TotpReveal, TotpSecret } from './totp.models';

// Test data for the TOTP specs. Not imported by the app.

export const SECRET: TotpSecret = {
  id: 's1',
  type: 'totp',
  labelIssuer: null,
  accountName: 'me@example.test',
  secret: 'JBSWY3DPEHPK3PXP',
  issuer: 'Acme',
  description: null,
  algorithm: 'SHA1',
  digits: 6,
  period: 30,
  counter: null,
  imageUrl: null,
  extraParameters: [],
  recoveryCodesTotal: 2,
  recoveryCodesUnused: 1,
  createdAtUtc: '2026-12-01T00:00:00Z',
  updatedAtUtc: '2026-12-01T00:00:00Z',
};

export const REVEAL: TotpReveal = {
  uri: 'otpauth://totp/Acme:me%40example.test?secret=JBSWY3DPEHPK3PXP&issuer=Acme',
  uriWithImage: null,
  recoveryCodes: [
    { id: 'c1', code: 'alpha-111', isUsed: true, usedAtUtc: '2026-12-02T00:00:00Z' },
    { id: 'c2', code: 'bravo-222', isUsed: false, usedAtUtc: null },
  ],
};
