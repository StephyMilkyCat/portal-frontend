export type OtpType = 'totp' | 'hotp';
export type OtpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512';

export interface ExtraParameter {
  name: string;
  value: string;
}

/** An item of GET /totp: no secret value, URI or recovery codes. */
export interface TotpSummary {
  id: string;
  type: OtpType;
  labelIssuer: string | null;
  accountName: string;
  issuer: string | null;
  description: string | null;
  algorithm: OtpAlgorithm;
  digits: number;
  period: number | null;
  counter: number | null;
  imageUrl: string | null;
  recoveryCodesTotal: number;
  recoveryCodesUnused: number;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface RecoveryCode {
  id: string;
  code: string;
  isUsed: boolean;
  usedAtUtc: string | null;
}

/**
 * GET /totp/{id}, POST /totp, PUT /totp/{id}: every component, including the secret (the live code is
 * computed from it), and the recovery-code counts. The URI and the codes come from GET /totp/{id}/reveal.
 */
export interface TotpSecret {
  id: string;
  type: OtpType;
  labelIssuer: string | null;
  accountName: string;
  secret: string;
  issuer: string | null;
  description: string | null;
  algorithm: OtpAlgorithm;
  digits: number;
  period: number | null;
  counter: number | null;
  imageUrl: string | null;
  extraParameters: ExtraParameter[];
  recoveryCodesTotal: number;
  recoveryCodesUnused: number;
  createdAtUtc: string;
  updatedAtUtc: string;
}

/** GET /totp/{id}/reveal: what is shown only while the vault is unlocked. */
export interface TotpReveal {
  /** The URI without the image parameter. */
  uri: string;
  /** The same URI with `&image=…`, or null when the secret has no image. */
  uriWithImage: string | null;
  recoveryCodes: RecoveryCode[];
}

/** The component fields of POST /totp and PUT /totp/{id} (field form). */
export interface TotpFields {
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

/**
 * POST /totp or PUT /totp/{id}: either a URI or the component fields. The description is not part of the
 * URI and goes with either form; PUT replaces it, so leaving it out clears it. The front end uses PUT
 * only to change the description: it sends the stored components back unchanged (secretFields).
 */
export type TotpInput = ({ uri: string } | TotpFields) & { description?: string | null; recoveryCodes?: string[] };

/** GET and POST /totp/unlock: the vault's unlock window. */
export interface VaultUnlockState {
  /** The end of the window, or null while locked. */
  unlockedUntilUtc: string | null;
  /** Seconds left, rounded up; 0 while locked. */
  secondsLeft: number;
  /** How long one unlock lasts. */
  unlockSeconds: number;
}

export const MAX_DESCRIPTION_LENGTH = 1024;

/** A stored secret's components in field form, as PUT /totp/{id} takes them. */
export function secretFields(secret: TotpSecret): TotpFields {
  const { type, labelIssuer, accountName, issuer, algorithm, digits, period, counter, imageUrl, extraParameters } = secret;
  return { type, labelIssuer, accountName, secret: secret.secret, issuer, algorithm, digits, period, counter, imageUrl, extraParameters };
}

/** The name shown for a secret: its issuer, falling back to the label issuer, then the account. */
export function displayIssuer(secret: Pick<TotpSummary, 'issuer' | 'labelIssuer' | 'accountName'>): string {
  return secret.issuer || secret.labelIssuer || secret.accountName;
}
