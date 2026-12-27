import { afterEach, describe, expect, it } from 'vitest';

import { Profile } from './auth.models';
import { TokenStore } from './token-store';

const PROFILE = { id: '1', userName: 'Ada', firstName: 'Ada', role: 'administrator' } as Profile;

describe('token store', () => {
  const store = new TokenStore();
  afterEach(() => localStorage.clear());

  it('remembers the profile for the same user, whatever the case of the user name', () => {
    store.writeProfile(PROFILE);
    expect(store.readProfile('ada')).toEqual(PROFILE);
    expect(store.readProfile('ADA')?.role).toBe('administrator');
  });

  it("never hands one user another user's profile", () => {
    store.writeProfile(PROFILE);
    expect(store.readProfile('grace')).toBeNull();
  });

  it('forgets the profile with the session, and ignores what it cannot read', () => {
    store.writeProfile(PROFILE);
    store.clear();
    expect(store.readProfile('ada')).toBeNull();
    localStorage.setItem('portal.profile', '{not json');
    expect(store.readProfile('ada')).toBeNull();
    localStorage.setItem('portal.profile', JSON.stringify({ userName: 'ada' }));
    expect(store.readProfile('ada')).toBeNull();
  });
});
