const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Removes whitespace and "=" padding and upper-cases, as the API does before storing a secret. */
export function normalizeBase32(value: string): string {
  return value.replace(/\s+/g, '').replace(/=+$/, '').toUpperCase();
}

/** Null if the normalised value is valid RFC 4648 Base32, otherwise the reason it is not. */
export function base32Problem(normalized: string): string | null {
  if (!normalized) return 'The secret is required.';
  if (!/^[A-Z2-7]+$/.test(normalized)) return 'The secret may contain only the letters A–Z and the digits 2–7.';
  if ([1, 3, 6].includes(normalized.length % 8)) return 'The secret has a length no Base32 string can have.';
  return null;
}

/** Decodes RFC 4648 Base32 (padding and whitespace ignored, case-insensitive). */
export function decodeBase32(value: string): Uint8Array<ArrayBuffer> {
  const normalized = normalizeBase32(value);
  const problem = base32Problem(normalized);
  if (problem) throw new Error(problem);

  const bytes = new Uint8Array(new ArrayBuffer(Math.floor((normalized.length * 5) / 8)));
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (const char of normalized) {
    buffer = (buffer << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[index++] = (buffer >>> bits) & 0xff;
    }
  }
  return bytes;
}

/** Encodes bytes as unpadded Base32 (used by the tests). */
export function encodeBase32(bytes: Uint8Array): string {
  let output = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += ALPHABET[(buffer >>> bits) & 31];
    }
  }
  if (bits > 0) output += ALPHABET[(buffer << (5 - bits)) & 31];
  return output;
}
