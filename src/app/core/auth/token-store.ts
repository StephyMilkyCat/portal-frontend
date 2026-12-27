import { Profile } from './auth.models';

/** A signed-in session as stored in the browser. Times are epoch milliseconds. */
export interface StoredSession {
  userName: string;
  accessToken: string;
  accessTokenExpiresAt: number;
  refreshToken: string;
  refreshTokenExpiresAt: number;
}

/** The token pair returned by POST /auth/login and POST /auth/refresh. */
export interface TokenPair {
  tokenType: 'Bearer';
  accessToken: string;
  accessTokenExpiresAtUtc: string;
  refreshToken: string;
  refreshTokenExpiresAtUtc: string;
}

const KEY = 'portal.session';
const PROFILE_KEY = 'portal.profile';

/**
 * Persists the session in localStorage, so every tab shares one session and one refresh token
 * (the API ends the whole session if a refresh token is ever presented twice). The signed-in user's
 * last loaded profile (GET /users/me) is kept with it, so the name, role and administrator menu show
 * from the first render, and still show when the API cannot be reached.
 */
export class TokenStore {
  read(): StoredSession | null {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const session = JSON.parse(raw) as StoredSession;
      return typeof session.refreshToken === 'string' ? session : null;
    } catch {
      return null;
    }
  }

  write(session: StoredSession): void {
    localStorage.setItem(KEY, JSON.stringify(session));
  }

  clear(): void {
    localStorage.removeItem(KEY);
    localStorage.removeItem(PROFILE_KEY);
  }

  /** The remembered profile, if it is the given user's (user names compare case-insensitively). */
  readProfile(userName: string): Profile | null {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (!raw) return null;
      const profile = JSON.parse(raw) as Profile;
      const valid = typeof profile?.userName === 'string' && typeof profile.role === 'string';
      return valid && profile.userName.toLowerCase() === userName.toLowerCase() ? profile : null;
    } catch {
      return null;
    }
  }

  writeProfile(profile: Profile): void {
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // Storage can be full or unavailable; the profile is still used in this tab.
    }
  }

  /** Calls back when another tab changes or removes the session. */
  onExternalChange(callback: (session: StoredSession | null) => void): () => void {
    const listener = (event: StorageEvent) => {
      if (event.key === KEY || event.key === null) callback(this.read());
    };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }

  static fromPair(userName: string, pair: TokenPair): StoredSession {
    return {
      userName,
      accessToken: pair.accessToken,
      accessTokenExpiresAt: Date.parse(pair.accessTokenExpiresAtUtc),
      refreshToken: pair.refreshToken,
      refreshTokenExpiresAt: Date.parse(pair.refreshTokenExpiresAtUtc),
    };
  }
}
