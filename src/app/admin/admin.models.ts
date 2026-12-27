import { UserIdentity, UserRole } from '../core/auth/auth.models';

/** A user as an administrator sees it (GET /users, GET /users/{id}). */
export interface AdminUser extends UserIdentity {
  isActive: boolean;
  isLockedOut: boolean;
  lockoutEndsAtUtc: string | null;
  failedLoginCount: number;
  loginCount: number;
  lastLoginAtUtc: string | null;
  lastLoginIp: string | null;
  lastLogoutAtUtc: string | null;
  passwordChangedAtUtc: string;
  liveSessions: number;
  totpSecrets: number;
  createdAtUtc: string;
  updatedAtUtc: string;
}

/** GET /users/roles: every role a user can have, in the API's order, and the one new users get. */
export interface RoleList {
  roles: UserRole[];
  defaultRole: UserRole;
}

/** GET /users/{id}/sessions */
export interface UserSessionInfo {
  id: string;
  issuedAtUtc: string;
  expiresAtUtc: string;
  lastRefreshedAtUtc: string | null;
  refreshCount: number;
  revokedAtUtc: string | null;
  revokedReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  isLive: boolean;
  isCurrent: boolean;
}

/** GET /users/{id}/activities */
export interface UserActivityInfo {
  id: number;
  type: string;
  occurredAtUtc: string;
  sessionId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  details: Record<string, unknown> | null;
}

/** The profile an administrator sets: names, avatar and time zone. Blank optional values are null. */
export interface ProfileInput {
  firstName: string;
  middleName: string | null;
  lastName: string;
  avatarUrl: string | null;
  timezone: string | null;
}

/** POST /users */
export interface NewUser extends ProfileInput {
  userName: string;
  password: string;
  role: UserRole;
  active: boolean;
}

/** PATCH /users/{id}: only the fields to change. null clears middleName, avatarUrl and timezone. */
export type UserChanges = Partial<ProfileInput & { active: boolean; role: UserRole }>;
