import { describe, expect, it } from 'vitest';

import { avatarName, fullName, roleLabel } from '../core/auth/auth.models';
import { describeActivity } from './activity-format';
import {
  avatarSizeProblem,
  avatarUrlProblem,
  emptyDraft,
  nameProblem,
  profileChanges,
  profileInput,
  profileProblems,
} from './profile-rules';

describe('profile rules', () => {
  it('requires first and last names of at most 64 characters', () => {
    expect(nameProblem('  ', true)).toBe('This field is required.');
    expect(nameProblem('  ', false)).toBeNull();
    expect(nameProblem('a'.repeat(64), true)).toBeNull();
    expect(nameProblem('a'.repeat(65), true)).toBe('At most 64 characters.');
    expect(nameProblem('😀'.repeat(64), true)).toBeNull(); // characters, not UTF-16 units
    expect(nameProblem('A\u0000B', true)).toBe('Control characters are not allowed.');
  });

  it('accepts only https avatar URLs on the standard port', () => {
    expect(avatarUrlProblem('')).toBeNull();
    expect(avatarUrlProblem('https://images.example.com/me.png')).toBeNull();
    expect(avatarUrlProblem('https://images.example.com:443/me.png')).toBeNull();
    expect(avatarUrlProblem('http://images.example.com/me.png')).toBe('Enter an absolute https URL.');
    expect(avatarUrlProblem('/me.png')).toBe('Enter an absolute https URL.');
    expect(avatarUrlProblem('https://me:pw@example.com/a.png')).toBe('Remove the user name and password from the URL.');
    expect(avatarUrlProblem('https://example.com:8443/a.png')).toBe('Use the standard https port (443).');
    expect(avatarUrlProblem(`https://example.com/${'a'.repeat(2048)}`)).toBe('At most 2048 characters.');
  });

  it('checks avatar dimensions', () => {
    expect(avatarSizeProblem(64, 2048)).toBeNull();
    expect(avatarSizeProblem(63, 100)).toContain('63×100');
    expect(avatarSizeProblem(100, 2049)).toContain('64 to 2048 pixels');
  });

  it('turns a draft into the API body and its changes', () => {
    const draft = { ...emptyDraft(), firstName: '  Ada \t Augusta ', middleName: ' ', lastName: 'King', avatarUrl: ' https://x.example/a.png ' };
    const input = profileInput(draft);
    expect(input).toEqual({ firstName: 'Ada Augusta', middleName: null, lastName: 'King', avatarUrl: 'https://x.example/a.png', timezone: null });
    expect(profileProblems(draft)).toEqual({});
    expect(profileProblems(emptyDraft())).toEqual({ firstName: 'This field is required.', lastName: 'This field is required.' });

    const current = { ...input, middleName: 'B', timezone: 'Asia/Hong_Kong' };
    expect(profileChanges(current, input)).toEqual({ middleName: null, timezone: null });
    expect(profileChanges(input, input)).toEqual({});
  });

  it('builds full names and avatar names', () => {
    expect(fullName({ firstName: 'Ada', middleName: 'Augusta', lastName: 'King' })).toBe('Ada Augusta King');
    expect(fullName({ firstName: 'Ada', middleName: null, lastName: 'King' })).toBe('Ada King');
    expect(avatarName({ firstName: 'Ada', lastName: 'King', userName: 'ada' })).toBe('Ada King');
  });

  it('shows any role as its value, each word capitalized', () => {
    expect(roleLabel('administrator')).toBe('Administrator');
    expect(roleLabel('user')).toBe('User');
    // Roles the API does not have yet.
    expect(roleLabel('auditor')).toBe('Auditor');
    expect(roleLabel('read_only')).toBe('Read Only');
    expect(roleLabel('_read__only_')).toBe('Read Only');
  });

  it('describes profile changes in the activity timeline', () => {
    const activity = (details: Record<string, unknown>) =>
      describeActivity({ id: 1, type: 'UserUpdated', occurredAtUtc: '', sessionId: null, ipAddress: null, userAgent: null, details });

    expect(activity({ targetUserName: 'ada', changed: ['firstName', 'lastName', 'avatarUrl', 'timezone'] }).label).toBe(
      'Updated ada (changed name, avatar, and time zone)',
    );
    expect(activity({ targetUserName: 'ada', active: false, changed: ['active', 'timezone'] }).label).toBe(
      'Updated ada (deactivated, changed time zone)',
    );
    expect(activity({ targetUserName: 'ada', role: 'administrator', changed: ['role'] }).label).toBe('Updated ada (set role to Administrator)');
    expect(activity({ targetUserName: 'ada', role: 'read_only', changed: ['role'] }).label).toBe('Updated ada (set role to Read Only)');
  });

  it("describes a vehicle's preferred fuel set or cleared", () => {
    const activity = (details: Record<string, unknown>) =>
      describeActivity({ id: 1, type: 'VehicleUpdated', occurredAtUtc: '', sessionId: null, ipAddress: null, userAgent: null, details });

    expect(activity({ vehicleRegistration: 'AB12CDE', preferredFuelType: 'E10', previousPreferredFuelType: null }).label).toBe(
      'Set the preferred fuel of AB12CDE to Unleaded (E10)',
    );
    expect(activity({ vehicleRegistration: 'AB12CDE', preferredFuelType: null, previousPreferredFuelType: 'E10' }).label).toBe(
      'Cleared the preferred fuel of AB12CDE',
    );
  });
});
