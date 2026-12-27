/**
 * users.role: one of the API's User::ROLES, today `administrator` and `user`. Roles added there later
 * arrive as other strings: code checks only for the roles it acts on, and shows any role with roleLabel().
 */
export type UserRole = string;

/** Who a user is, as both GET /users/me and the administration endpoints send it. */
export interface UserIdentity {
  id: string;
  userName: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  /** An https image URL, checked by the API when it was set (format, size, dimensions); null for none. */
  avatarUrl: string | null;
  role: UserRole;
  /** An IANA time zone name such as Asia/Hong_Kong; null: show times in the device's own zone. */
  timezone: string | null;
}

/** GET /users/me */
export interface Profile extends UserIdentity {
  loginCount: number;
  lastLoginAtUtc: string | null;
  lastLoginIp: string | null;
  passwordChangedAtUtc: string;
  createdAtUtc: string;
}

/** "Ada Augusta King": the name parts that are set, in order. */
export function fullName(person: Pick<UserIdentity, 'firstName' | 'middleName' | 'lastName'>): string {
  return [person.firstName, person.middleName, person.lastName].filter((part) => part?.trim()).join(' ');
}

/** "Read Only": a role as it is shown, the words of its value (read_only) apart and each capitalized. */
export function roleLabel(role: UserRole): string {
  return role
    .split('_')
    .filter((word) => word)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** "Ada King": the name for an avatar's monogram, so its initials are the first and last name's. */
export function avatarName(person: Pick<UserIdentity, 'firstName' | 'lastName' | 'userName'>): string {
  return `${person.firstName} ${person.lastName}`.trim() || person.userName;
}
