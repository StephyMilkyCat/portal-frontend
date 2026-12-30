import { roleLabel } from '../core/auth/auth.models';
import { fuelName } from '../refuel/fuel-labels';
import { UserActivityInfo } from './admin.models';

interface ActivityStyle {
  icon: string;
  tone: 'violet' | 'cyan' | 'teal' | 'amber' | 'rose' | 'slate';
  label: (details: Record<string, unknown>) => string;
}

const target = (details: Record<string, unknown>) => String(details['targetUserName'] ?? 'a user');

/** What a profile change touched, from UserUpdated's `changed` field names. */
const PROFILE_FIELDS: Record<string, string> = {
  firstName: 'name',
  middleName: 'name',
  lastName: 'name',
  avatarUrl: 'avatar',
  timezone: 'time zone',
};

const list = new Intl.ListFormat('en', { type: 'conjunction' });

/** Why a sign-in or password confirmation was refused, from the activity's `reason`. */
const REFUSAL_REASONS: Record<string, string> = {
  InvalidPassword: ': wrong password',
  LockedOut: ': locked out',
  Inactive: ': account inactive',
};

const refusal = (details: Record<string, unknown>) => REFUSAL_REASONS[String(details['reason'])] ?? '';

function profileChange(changed: unknown): string | null {
  if (!Array.isArray(changed)) return null;
  const parts = [...new Set(changed.map((field) => PROFILE_FIELDS[String(field)]).filter(Boolean))];
  return parts.length ? `changed ${list.format(parts)}` : null;
}

const STYLES: Record<string, ActivityStyle> = {
  Login: { icon: 'bi-box-arrow-in-right', tone: 'teal', label: () => 'Signed in' },
  LoginFailed: { icon: 'bi-x-octagon', tone: 'rose', label: (d) => `Sign-in failed${refusal(d)}` },
  PasswordConfirmFailed: { icon: 'bi-shield-x', tone: 'rose', label: (d) => `Password confirmation failed${refusal(d)}` },
  LockedOut: { icon: 'bi-lock-fill', tone: 'amber', label: () => 'Locked out after too many failed attempts' },
  Logout: { icon: 'bi-box-arrow-right', tone: 'slate', label: () => 'Signed out' },
  TokenRefreshed: { icon: 'bi-arrow-repeat', tone: 'cyan', label: () => 'Session refreshed' },
  RefreshTokenReused: { icon: 'bi-shield-exclamation', tone: 'rose', label: () => 'Refresh token reused: session revoked' },
  TotpSecretCreated: { icon: 'bi-plus-circle', tone: 'violet', label: () => 'Added a secret' },
  TotpSecretViewed: { icon: 'bi-eye', tone: 'cyan', label: () => 'Viewed a secret' },
  TotpSecretRevealed: { icon: 'bi-shield-lock', tone: 'amber', label: () => "Unlocked a secret's QR code and recovery codes" },
  TotpSecretUpdated: { icon: 'bi-pencil', tone: 'violet', label: () => 'Updated a secret' },
  TotpSecretDeleted: {
    icon: 'bi-trash3',
    tone: 'rose',
    label: (d) => `Deleted ${[d['issuer'], d['accountName']].filter(Boolean).join(' · ') || 'a secret'}`,
  },
  TotpRecoveryCodesReplaced: { icon: 'bi-life-preserver', tone: 'violet', label: (d) => `Replaced recovery codes (${d['count'] ?? 0})` },
  TotpRecoveryCodeUsed: { icon: 'bi-check-circle', tone: 'teal', label: () => 'Marked a recovery code as used' },
  TotpRecoveryCodeUnused: { icon: 'bi-arrow-counterclockwise', tone: 'slate', label: () => 'Marked a recovery code as unused' },
  UserCreated: { icon: 'bi-person-plus', tone: 'violet', label: (d) => `Created the user ${target(d)}` },
  UserUpdated: {
    icon: 'bi-person-gear',
    tone: 'violet',
    label: (d) => {
      const role = d['role'];
      const changes = [
        d['active'] === true ? 'activated' : d['active'] === false ? 'deactivated' : null,
        typeof role === 'string' ? `set role to ${roleLabel(role)}` : null,
        profileChange(d['changed']),
      ].filter(Boolean);
      return `Updated ${target(d)}${changes.length ? ` (${changes.join(', ')})` : ''}`;
    },
  },
  UserUnlocked: { icon: 'bi-unlock', tone: 'teal', label: (d) => `Unlocked ${target(d)}` },
  UserPasswordReset: { icon: 'bi-key', tone: 'amber', label: (d) => `Reset the password of ${target(d)}` },
  UserDeleted: { icon: 'bi-person-x', tone: 'rose', label: (d) => `Deleted the user ${target(d)}` },
  SessionRevoked: { icon: 'bi-slash-circle', tone: 'amber', label: (d) => `Revoked a session of ${target(d)}` },
  RefuelRecorded: { icon: 'bi-fuel-pump', tone: 'teal', label: (d) => `Logged a refuel of ${refuel(d)}` },
  RefuelDeleted: { icon: 'bi-trash3', tone: 'rose', label: (d) => `Deleted a refuel of ${refuel(d)}` },
  VehicleUpdated: { icon: 'bi-car-front', tone: 'cyan', label: (d) => preferredFuelChange(d) },
};

/** "Set the preferred fuel of AB12CDE to Unleaded (E10)", or "Cleared the preferred fuel of AB12CDE". */
function preferredFuelChange(details: Record<string, unknown>): string {
  const vehicle = details['vehicleRegistration'] ?? 'a vehicle';
  const fuel = details['preferredFuelType'];
  return typeof fuel === 'string' ? `Set the preferred fuel of ${vehicle} to ${fuelName(fuel)}` : `Cleared the preferred fuel of ${vehicle}`;
}

/** "AB12CDE at ASDA (40.12 L, £56.05)", from a refuel activity's details. */
function refuel(details: Record<string, unknown>): string {
  const paid = details['amountOverride'] ?? details['amount'];
  const facts = [
    typeof details['quantity'] === 'number' ? `${details['quantity']} L` : null,
    typeof paid === 'number' ? new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(paid) : null,
  ].filter(Boolean);
  const station = details['stationBrand'] ? ` at ${details['stationBrand']}` : '';
  return `${details['vehicleRegistration'] ?? 'a vehicle'}${station}${facts.length ? ` (${facts.join(', ')})` : ''}`;
}

const FALLBACK: ActivityStyle = { icon: 'bi-dot', tone: 'slate', label: () => '' };

export function describeActivity(activity: UserActivityInfo): { icon: string; tone: string; label: string } {
  const style = STYLES[activity.type] ?? FALLBACK;
  return { icon: style.icon, tone: style.tone, label: style.label(activity.details ?? {}) || activity.type };
}
