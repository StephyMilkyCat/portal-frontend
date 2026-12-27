import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ApiClient } from '../api/api-client';
import { ApiError } from '../api/api-error';
import { TimeZoneService } from '../time/time-zone.service';
import { Profile, avatarName, fullName } from './auth.models';
import { StoredSession, TokenPair, TokenStore } from './token-store';

/** Refresh the access token this long before it expires. */
const REFRESH_EARLY_MS = 20_000;
/** Name of the Web Lock that allows only one refresh at a time across all tabs (API spec §10.2). */
const REFRESH_LOCK = 'portal.token-refresh';

/**
 * Signs the user in and out and keeps the access token fresh.
 *
 * - Tokens live in localStorage, shared by every tab of the app.
 * - A refresh token works exactly once, and presenting it twice ends the whole session. Refreshes
 *   therefore run under a Web Lock, and re-read the stored session first: if another tab already
 *   refreshed, its new tokens are used instead of refreshing again.
 * - The access token is refreshed shortly before it expires while the app is visible, and on demand
 *   (lazily) otherwise.
 * - The profile (GET /users/me) is remembered with the session and loaded again once per app start,
 *   so the role, and with it the administrator menu, does not depend on the API answering every time.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly timeZones = inject(TimeZoneService);
  private readonly store = new TokenStore();

  private readonly sessionState = signal<StoredSession | null>(this.restore());
  private readonly profileState = signal<Profile | null>(this.restoreProfile(this.sessionState()));
  /** True once GET /users/me answered since the app started (the profile may come from storage). */
  private profileLoaded = false;
  private readonly noticeState = signal<string | null>(null);

  readonly isAuthenticated = computed(() => this.sessionState() !== null);
  readonly userName = computed(() => this.profileState()?.userName ?? this.sessionState()?.userName ?? '');
  /** The full name once the profile has loaded, the user name until then. */
  readonly displayName = computed(() => {
    const profile = this.profileState();
    return profile ? fullName(profile) || profile.userName : this.userName();
  });
  /** The name the avatar's monogram is made from. */
  readonly avatarName = computed(() => {
    const profile = this.profileState();
    return profile ? avatarName(profile) : this.userName();
  });
  readonly avatarUrl = computed(() => this.profileState()?.avatarUrl ?? null);
  readonly profile = this.profileState.asReadonly();
  readonly isAdmin = computed(() => this.profileState()?.role === 'administrator');
  /** A message for the login page, for example after the session expired. */
  readonly notice = this.noticeState.asReadonly();

  private refreshInFlight: Promise<StoredSession | null> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // A time zone remembered from a session that is gone no longer applies.
    if (!this.sessionState()) this.timeZones.setAccountZone(null);

    // Another tab signed in, refreshed or signed out.
    this.store.onExternalChange((session) => {
      const wasSignedIn = this.sessionState() !== null;
      this.sessionState.set(session);
      if (session && this.profileState()?.userName.toLowerCase() !== session.userName.toLowerCase()) {
        this.profileState.set(this.restoreProfile(session));
      }
      if (!session && wasSignedIn) {
        this.profileState.set(null);
        this.timeZones.setAccountZone(null);
        void this.router.navigate(['/login']);
      }
    });

    effect(() => this.scheduleRefresh(this.sessionState()));
  }

  async login(userName: string, password: string): Promise<void> {
    const pair = await this.api.post<TokenPair>('/auth/login', { userName, password }, { anonymous: true });
    this.noticeState.set(null);
    this.setSession(TokenStore.fromPair(userName, pair));
    await this.loadProfile();
  }

  async logout(): Promise<void> {
    if (this.sessionState()) {
      try {
        await this.api.post('/auth/logout');
      } catch {
        // The tokens are discarded either way; the server-side session expires on its own.
      }
    }
    this.clear();
    await this.router.navigate(['/login']);
  }

  /**
   * Loads GET /users/me, and with it the time zone dates are shown in, and remembers it. Returns null
   * (and keeps the session, and the profile and zone remembered from it) if it cannot be loaded now.
   */
  async loadProfile(): Promise<Profile | null> {
    if (!this.sessionState()) return null;
    try {
      const profile = await this.api.get<Profile>('/users/me');
      if (!this.sessionState()) return null; // signed out while it loaded
      this.profileLoaded = true;
      this.store.writeProfile(profile);
      this.profileState.set(profile);
      this.timeZones.setAccountZone(profile.timezone);
      return profile;
    } catch {
      return null;
    }
  }

  /** Loads the profile unless GET /users/me already answered since the app started. */
  loadProfileOnce(): void {
    if (!this.profileLoaded) void this.loadProfile();
  }

  /** A valid access token, refreshing it first if it is about to expire. Null when signed out. */
  async accessToken(): Promise<string | null> {
    const session = this.sessionState();
    if (!session) return null;
    if (session.accessTokenExpiresAt - Date.now() > REFRESH_EARLY_MS) return session.accessToken;
    return (await this.refresh())?.accessToken ?? null;
  }

  /**
   * Exchanges the refresh token for a new pair. `rejectedAccessToken` is the token the API just
   * answered with 401: if the stored token is still that one, a refresh is forced.
   */
  refresh(rejectedAccessToken?: string): Promise<StoredSession | null> {
    this.refreshInFlight ??= this.refreshUnderLock(rejectedAccessToken).finally(() => {
      this.refreshInFlight = null;
    });
    return this.refreshInFlight;
  }

  /** Ends the local session because the server no longer accepts it. */
  expire(message = 'Your session has ended. Please sign in again.'): void {
    if (!this.sessionState()) return;
    this.clear();
    this.noticeState.set(message);
    void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
  }

  clearNotice(): void {
    this.noticeState.set(null);
  }

  private async refreshUnderLock(rejectedAccessToken?: string): Promise<StoredSession | null> {
    const run = () => this.performRefresh(rejectedAccessToken);
    return 'locks' in navigator ? navigator.locks.request(REFRESH_LOCK, run) : run();
  }

  private async performRefresh(rejectedAccessToken?: string): Promise<StoredSession | null> {
    // Re-read: another tab may have refreshed (or signed out) while this one waited for the lock.
    const current = this.store.read();
    if (!current || current.refreshTokenExpiresAt <= Date.now()) {
      this.expire();
      return null;
    }

    const stillFresh = current.accessTokenExpiresAt - Date.now() > REFRESH_EARLY_MS;
    if (stillFresh && current.accessToken !== rejectedAccessToken) {
      this.sessionState.set(current);
      return current;
    }

    try {
      const pair = await this.api.post<TokenPair>(
        '/auth/refresh',
        { refreshToken: current.refreshToken },
        { anonymous: true },
      );
      const next = TokenStore.fromPair(current.userName, pair);
      this.setSession(next);
      return next;
    } catch (error) {
      const apiError = ApiError.from(error);
      if (apiError.status === 401 || apiError.status === 400) {
        this.expire();
        return null;
      }
      throw apiError; // offline or 503: keep the session and let the caller retry later
    }
  }

  private scheduleRefresh(session: StoredSession | null): void {
    clearTimeout(this.refreshTimer);
    if (!session) return;

    const delay = Math.max(session.accessTokenExpiresAt - Date.now() - REFRESH_EARLY_MS, 1_000);
    this.refreshTimer = setTimeout(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) void this.refresh().catch(() => undefined);
    }, delay);
  }

  private setSession(session: StoredSession): void {
    this.store.write(session);
    this.sessionState.set(session);
  }

  private clear(): void {
    this.store.clear();
    this.profileLoaded = false;
    this.sessionState.set(null);
    this.profileState.set(null);
    this.timeZones.setAccountZone(null);
  }

  private restoreProfile(session: StoredSession | null): Profile | null {
    return session ? this.store.readProfile(session.userName) : null;
  }

  private restore(): StoredSession | null {
    const session = this.store.read();
    if (session && session.refreshTokenExpiresAt > Date.now()) return session;
    this.store.clear();
    return null;
  }
}
