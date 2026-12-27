import { describe, expect, it } from 'vitest';

import { parseOtpAuthUri, splitRecoveryCodes } from './otpauth-uri';

describe('parseOtpAuthUri', () => {
  it("parses Google's sample URI", () => {
    const result = parseOtpAuthUri(
      'otpauth://totp/ACME%20Co:john.doe@email.com?secret=HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ&issuer=ACME%20Co&algorithm=SHA1&digits=6&period=30',
    );
    expect(result).toEqual({
      ok: true,
      value: {
        type: 'totp',
        labelIssuer: 'ACME Co',
        accountName: 'john.doe@email.com',
        secret: 'HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ',
        issuer: 'ACME Co',
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        counter: null,
        imageUrl: null,
        extraParameters: [],
      },
    });
  });

  it('applies defaults and keeps unknown parameters', () => {
    const result = parseOtpAuthUri('otpauth://totp/alice?secret=jbsw+y3dp+ehpk3pxp&foo=bar');
    expect(result.ok && result.value).toMatchObject({
      accountName: 'alice',
      labelIssuer: null,
      secret: 'JBSWY3DPEHPK3PXP',
      digits: 6,
      period: 30,
      extraParameters: [{ name: 'foo', value: 'bar' }],
    });
  });

  it('handles hotp counters', () => {
    const result = parseOtpAuthUri('otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP&counter=5');
    expect(result.ok && result.value).toMatchObject({ type: 'hotp', counter: 5, period: null });
    expect(parseOtpAuthUri('otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP').ok).toBe(false);
  });

  it('rejects what the API rejects', () => {
    for (const uri of [
      'https://example.com',
      'otpauth-migration://offline?data=abc',
      'otpauth://steam/x?secret=JBSWY3DPEHPK3PXP',
      'otpauth://totp/x?secret=not-base32',
      'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&algorithm=MD5',
      'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&digits=5',
      'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&counter=1',
      'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&issuer=a&issuer=b',
    ]) {
      expect(parseOtpAuthUri(uri).ok, uri).toBe(false);
    }
  });
});

describe('splitRecoveryCodes', () => {
  it('splits lines, commas and semicolons and trims', () => {
    expect(splitRecoveryCodes(' a-1 \nb-2, c-3;;\n')).toEqual(['a-1', 'b-2', 'c-3']);
  });
});
