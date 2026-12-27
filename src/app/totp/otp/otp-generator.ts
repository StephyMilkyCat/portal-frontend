import { OtpAlgorithm } from '../totp.models';
import { decodeBase32 } from './base32';

const HASHES: Record<OtpAlgorithm, string> = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };

/**
 * One-time passwords computed in the browser with Web Crypto: HOTP (RFC 4226) and TOTP (RFC 6238).
 * The secret never leaves the page; the API only stores it.
 */
export async function generateHotp(secret: string, counter: bigint | number, algorithm: OtpAlgorithm = 'SHA1', digits = 6): Promise<string> {
  const key = await crypto.subtle.importKey('raw', decodeBase32(secret), { name: 'HMAC', hash: HASHES[algorithm] }, false, ['sign']);

  const message = new DataView(new ArrayBuffer(8));
  message.setBigUint64(0, BigInt(counter));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, message.buffer));

  // Dynamic truncation (RFC 4226 §5.3).
  const offset = mac[mac.length - 1] & 0x0f;
  const binary =
    ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return (binary % 10 ** digits).toString().padStart(digits, '0');
}

/** The TOTP time step for a time (milliseconds since the epoch). */
export function totpCounter(period: number, timeMs = Date.now()): number {
  return Math.floor(timeMs / 1000 / period);
}

/** Seconds left in the current time step. */
export function secondsRemaining(period: number, timeMs = Date.now()): number {
  return period - (Math.floor(timeMs / 1000) % period);
}

export function generateTotp(secret: string, period = 30, algorithm: OtpAlgorithm = 'SHA1', digits = 6, timeMs = Date.now()): Promise<string> {
  return generateHotp(secret, totpCounter(period, timeMs), algorithm, digits);
}

/** "123 456", "1234 5678": groups that are easy to read aloud. */
export function groupCode(code: string): string {
  const size = code.length % 3 === 0 ? 3 : 4;
  return code.replace(new RegExp(`(.{${size}})(?=.)`, 'g'), '$1 ');
}
