import { describe, expect, it } from 'vitest';

import { decodeBase32, encodeBase32, normalizeBase32 } from './base32';
import { generateHotp, generateTotp, groupCode, secondsRemaining } from './otp-generator';

const ascii = (text: string) => new TextEncoder().encode(text);

describe('base32', () => {
  it('round-trips bytes', () => {
    const bytes = ascii('12345678901234567890');
    expect(Array.from(decodeBase32(encodeBase32(bytes)))).toEqual(Array.from(bytes));
  });

  it('normalises whitespace, padding and case', () => {
    expect(normalizeBase32(' jbsw y3dp ehpk3pxp== ')).toBe('JBSWY3DPEHPK3PXP');
  });

  it('rejects invalid input', () => {
    expect(() => decodeBase32('JBSWY3DPEHPK3PX1')).toThrow();
    expect(() => decodeBase32('A')).toThrow();
  });
});

describe('HOTP (RFC 4226 appendix D)', () => {
  const secret = encodeBase32(ascii('12345678901234567890'));
  const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];

  it('produces the published values', async () => {
    for (const [counter, code] of expected.entries()) {
      expect(await generateHotp(secret, counter)).toBe(code);
    }
  });
});

describe('TOTP (RFC 6238 appendix B)', () => {
  const sha1 = encodeBase32(ascii('12345678901234567890'));
  const sha256 = encodeBase32(ascii('12345678901234567890123456789012'));
  const sha512 = encodeBase32(ascii('1234567890123456789012345678901234567890123456789012345678901234'));

  const vectors: [number, string, string, string][] = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1234567890, '89005924', '91819424', '93441116'],
    [20000000000, '65353130', '77737706', '47863826'],
  ];

  it('produces the published 8-digit values for SHA1, SHA256 and SHA512', async () => {
    for (const [time, one, two, five] of vectors) {
      expect(await generateTotp(sha1, 30, 'SHA1', 8, time * 1000)).toBe(one);
      expect(await generateTotp(sha256, 30, 'SHA256', 8, time * 1000)).toBe(two);
      expect(await generateTotp(sha512, 30, 'SHA512', 8, time * 1000)).toBe(five);
    }
  });

  it('counts down within the period', () => {
    expect(secondsRemaining(30, 59_000)).toBe(1);
    expect(secondsRemaining(30, 60_000)).toBe(30);
  });
});

describe('groupCode', () => {
  it('groups digits for reading', () => {
    expect(groupCode('123456')).toBe('123 456');
    expect(groupCode('12345678')).toBe('1234 5678');
    expect(groupCode('1234567')).toBe('1234 567');
  });
});
