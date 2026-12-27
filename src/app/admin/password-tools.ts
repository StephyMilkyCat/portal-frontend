const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_!@#%*+=?';

/** A random password from an unambiguous alphabet (about 6 bits per character). */
export function generatePassword(length = 20): string {
  const values = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(values, (value) => ALPHABET[value % ALPHABET.length]).join('');
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  bits: number;
}

/** A rough strength estimate from length and character variety. */
export function passwordStrength(password: string): PasswordStrength {
  if (!password) return { score: 0, label: 'Empty', bits: 0 };
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^A-Za-z0-9]/.test(password)) pool += 32;
  const unique = new Set(password).size;
  const bits = Math.round(Math.min(password.length, unique * 2) * Math.log2(Math.max(pool, 2)));
  const score = bits < 36 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  return { score, label: ['Empty', 'Weak', 'Fair', 'Strong', 'Excellent'][score], bits };
}

/** bcrypt reads only the first 72 bytes of a password. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return 'Use at least 8 characters.';
  if (new TextEncoder().encode(password).length > 72) return 'Use at most 72 bytes (bcrypt’s limit).';
  return null;
}
