import { Injectable, inject } from '@angular/core';

import { ApiClient } from '../core/api/api-client';
import { RecoveryCode, TotpInput, TotpReveal, TotpSecret, TotpSummary, VaultUnlockState } from './totp.models';

/** The /totp resource of the Portal API (API spec §11.7). */
@Injectable({ providedIn: 'root' })
export class TotpApi {
  private readonly api = inject(ApiClient);

  list(): Promise<TotpSummary[]> {
    return this.api.get('/totp');
  }

  get(id: string): Promise<TotpSecret> {
    return this.api.get(`/totp/${encodeURIComponent(id)}`);
  }

  create(input: TotpInput): Promise<TotpSecret> {
    return this.api.post('/totp', input);
  }

  update(id: string, input: TotpInput): Promise<TotpSecret> {
    return this.api.put(`/totp/${encodeURIComponent(id)}`, input);
  }

  /** The URI and the recovery codes. A 403 (not a 401, so the token is not refreshed) while the vault is locked. */
  reveal(id: string): Promise<TotpReveal> {
    return this.api.get(`/totp/${encodeURIComponent(id)}/reveal`);
  }

  unlockState(): Promise<VaultUnlockState> {
    return this.api.get('/totp/unlock');
  }

  /** Unlocks the vault. A wrong password is a 403. */
  unlock(password: string): Promise<VaultUnlockState> {
    return this.api.post('/totp/unlock', { password });
  }

  lock(): Promise<void> {
    return this.api.delete('/totp/unlock');
  }

  delete(id: string): Promise<void> {
    return this.api.delete(`/totp/${encodeURIComponent(id)}`);
  }

  replaceRecoveryCodes(id: string, codes: string[]): Promise<RecoveryCode[]> {
    return this.api.put(`/totp/${encodeURIComponent(id)}/recovery-codes`, { codes });
  }

  setRecoveryCodeUsed(id: string, codeId: string, isUsed: boolean): Promise<Pick<RecoveryCode, 'id' | 'isUsed' | 'usedAtUtc'>> {
    return this.api.patch(`/totp/${encodeURIComponent(id)}/recovery-codes/${encodeURIComponent(codeId)}`, { isUsed });
  }
}
