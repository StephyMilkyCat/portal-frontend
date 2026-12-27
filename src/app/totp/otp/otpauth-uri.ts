import { ExtraParameter, OtpAlgorithm, OtpType } from '../totp.models';
import { base32Problem, normalizeBase32 } from './base32';

/** The components of an otpauth:// URI, with the API's defaults applied. */
export interface OtpAuthParams {
  type: OtpType;
  labelIssuer: string | null;
  accountName: string;
  secret: string;
  issuer: string | null;
  algorithm: OtpAlgorithm;
  digits: number;
  period: number | null;
  counter: number | null;
  imageUrl: string | null;
  extraParameters: ExtraParameter[];
}

export type ParseResult = { ok: true; value: OtpAuthParams } | { ok: false; error: string };

const KNOWN = ['secret', 'issuer', 'algorithm', 'digits', 'period', 'counter', 'image'];

const fail = (error: string): ParseResult => ({ ok: false, error });

/**
 * Parses an otpauth:// URI for previews (after a scan, while typing). It follows the API's rules
 * (API spec §11.3) closely, but the API remains the authority: it validates again on save.
 */
export function parseOtpAuthUri(input: string): ParseResult {
  const uri = input.trim();
  if (!uri) return fail('Paste or scan an otpauth:// URI.');
  if (uri.length > 4096) return fail('The URI is longer than 4096 characters.');

  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(uri)?.[1]?.toLowerCase();
  if (scheme === 'otpauth-migration') {
    return fail('This is a Google Authenticator export (otpauth-migration://). Export each account as its own QR code instead.');
  }
  if (scheme !== 'otpauth' || !/^otpauth:\/\//i.test(uri)) return fail('This is not an otpauth:// URI.');

  const rest = uri.slice('otpauth://'.length);
  const slash = rest.indexOf('/');
  if (slash < 0) return fail('The URI has no label.');
  const type = rest.slice(0, slash).toLowerCase();
  if (type !== 'totp' && type !== 'hotp') return fail(`The OTP type "${rest.slice(0, slash)}" is not supported (only totp and hotp).`);

  const afterType = rest.slice(slash + 1);
  const question = afterType.indexOf('?');
  const rawLabel = question < 0 ? afterType : afterType.slice(0, question);
  const query = question < 0 ? '' : afterType.slice(question + 1);

  let label: string;
  try {
    label = decodeURIComponent(rawLabel);
  } catch {
    return fail('The label contains an invalid percent-encoding.');
  }
  const colon = label.indexOf(':');
  const labelIssuer = colon < 0 ? null : label.slice(0, colon).trim() || null;
  const accountName = (colon < 0 ? label : label.slice(colon + 1)).trim();
  if (!accountName) return fail('The account name is missing.');
  if (accountName.includes(':')) return fail("The account name must not contain ':'.");

  const known = new Map<string, string>();
  const extraParameters: ExtraParameter[] = [];
  for (const pair of query.split('&')) {
    if (!pair) continue;
    const equals = pair.indexOf('=');
    let name: string;
    let value: string;
    try {
      name = decodeURIComponent((equals < 0 ? pair : pair.slice(0, equals)).replace(/\+/g, ' '));
      value = decodeURIComponent((equals < 0 ? '' : pair.slice(equals + 1)).replace(/\+/g, ' '));
    } catch {
      return fail('A parameter contains an invalid percent-encoding.');
    }
    const key = name.toLowerCase();
    if (KNOWN.includes(key)) {
      if (known.has(key)) return fail(`The ${key} parameter appears more than once.`);
      known.set(key, value);
    } else if (name) {
      extraParameters.push({ name, value });
    }
  }

  const secret = normalizeBase32(known.get('secret') ?? '');
  const secretProblem = base32Problem(secret);
  if (secretProblem) return fail(secretProblem);

  const algorithm = (known.get('algorithm') || 'SHA1').toUpperCase();
  if (algorithm !== 'SHA1' && algorithm !== 'SHA256' && algorithm !== 'SHA512') {
    return fail(`The algorithm ${algorithm} is not supported (SHA1, SHA256 or SHA512).`);
  }

  const integer = (name: string, min: number, max: number): number | null | string => {
    const raw = known.get(name);
    if (!raw) return null;
    if (!/^[0-9]+$/.test(raw)) return `The ${name} parameter must be a whole number.`;
    const number = Number(raw);
    return number >= min && number <= max ? number : `The ${name} parameter must be from ${min} to ${max}.`;
  };

  const digits = integer('digits', 6, 10);
  const period = integer('period', 1, 86_400);
  const counter = integer('counter', 0, Number.MAX_SAFE_INTEGER);
  for (const value of [digits, period, counter]) if (typeof value === 'string') return fail(value);

  if (type === 'totp' && counter !== null) return fail('A totp URI must not have a counter.');
  if (type === 'hotp' && period !== null) return fail('An hotp URI must not have a period.');
  if (type === 'hotp' && counter === null) return fail('An hotp URI needs a counter.');

  return {
    ok: true,
    value: {
      type,
      labelIssuer,
      accountName,
      secret,
      issuer: known.get('issuer') || null,
      algorithm,
      digits: (digits as number | null) ?? 6,
      period: type === 'totp' ? ((period as number | null) ?? 30) : null,
      counter: type === 'hotp' ? (counter as number) : null,
      imageUrl: known.get('image') || null,
      extraParameters,
    },
  };
}

/** Splits pasted recovery codes: one per line, or separated by commas or semicolons. */
export function splitRecoveryCodes(text: string): string[] {
  return text
    .split(/[\n,;]+/)
    .map((code) => code.trim())
    .filter(Boolean);
}
