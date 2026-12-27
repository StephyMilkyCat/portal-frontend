import { Injectable, inject } from '@angular/core';

import { ApiClient } from '../core/api/api-client';
import { AdminUser, NewUser, RoleList, UserActivityInfo, UserChanges, UserSessionInfo } from './admin.models';

/** User administration endpoints (/users). Every call except /users/me needs an administrator. */
@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly api = inject(ApiClient);
  private rolesRequest: Promise<RoleList> | null = null;

  list(): Promise<AdminUser[]> {
    return this.api.get('/users');
  }

  /**
   * GET /users/roles. The answer is kept, so the user forms open with their roles ready; `fresh` asks
   * again (the users page does each time it loads). A request that fails is not kept.
   */
  roles(fresh = false): Promise<RoleList> {
    if (fresh || !this.rolesRequest) {
      const request = this.api.get<RoleList>('/users/roles');
      this.rolesRequest = request;
      request.catch(() => {
        if (this.rolesRequest === request) this.rolesRequest = null;
      });
    }
    return this.rolesRequest;
  }

  create(user: NewUser): Promise<AdminUser> {
    return this.api.post('/users', user);
  }

  /** A new avatar URL is downloaded and checked by the API before it is saved. */
  update(id: string, changes: UserChanges): Promise<AdminUser> {
    return this.api.patch(`/users/${id}`, changes);
  }

  delete(id: string): Promise<void> {
    return this.api.delete(`/users/${id}`);
  }

  unlock(id: string): Promise<AdminUser> {
    return this.api.post(`/users/${id}/unlock`);
  }

  resetPassword(id: string, password: string): Promise<AdminUser> {
    return this.api.put(`/users/${id}/password`, { password });
  }

  sessions(id: string): Promise<UserSessionInfo[]> {
    return this.api.get(`/users/${id}/sessions`);
  }

  revokeSession(id: string, sessionId: string): Promise<void> {
    return this.api.delete(`/users/${id}/sessions/${sessionId}`);
  }

  activities(id: string, limit = 30, before?: number): Promise<UserActivityInfo[]> {
    const params: Record<string, number> = { limit };
    if (before) params['before'] = before;
    return this.api.get(`/users/${id}/activities`, { params });
  }
}
