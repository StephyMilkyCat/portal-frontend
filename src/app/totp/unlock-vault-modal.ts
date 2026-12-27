import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { AuthService } from '../core/auth/auth.service';
import { VaultLock } from './vault-lock';

/**
 * POST /totp/unlock: asks for the user's password again, then unlocks the whole vault for a short while
 * and closes. A wrong password keeps the dialog open with the API's message.
 */
@Component({
  selector: 'app-unlock-vault-modal',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="submit()">
      <div class="modal-body p-4 p-md-5 text-center">
        <div class="icon-tile mx-auto mb-4"><i class="bi bi-shield-lock"></i></div>
        <h4 class="mb-2">Unlock the vault</h4>
        <p class="text-body-secondary mb-4">
          Enter your password to show the QR codes, URIs and recovery codes of all your secrets for {{ duration() }}, or until you
          lock the vault again.
        </p>
        <div class="text-start">
          <!-- Tells password managers which account the password belongs to. -->
          <input type="text" class="visually-hidden" name="username" autocomplete="username" tabindex="-1" aria-hidden="true" readonly [value]="userName()" />
          <label class="form-label small text-body-secondary" for="unlock-password">Password</label>
          <div class="input-group has-validation">
            <input
              #passwordInput
              id="unlock-password"
              name="password"
              class="form-control"
              autocomplete="current-password"
              ngbAutofocus
              [type]="showPassword() ? 'text' : 'password'"
              [class.is-invalid]="error()"
              [attr.aria-describedby]="error() ? 'unlock-error' : null"
              [ngModel]="password()"
              (ngModelChange)="password.set($event)"
            />
            <button
              type="button"
              class="btn btn-glass px-3"
              [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
              (click)="showPassword.set(!showPassword())"
            >
              <i class="bi" [class.bi-eye]="!showPassword()" [class.bi-eye-slash]="showPassword()"></i>
            </button>
            @if (error(); as message) {
              <div id="unlock-error" class="invalid-feedback" role="alert">{{ message }}</div>
            }
          </div>
        </div>
      </div>
      <div class="modal-footer border-0 px-4 pb-4 pt-0 justify-content-center gap-2">
        <button type="button" class="btn btn-glass px-4" (click)="modal.dismiss()">Cancel</button>
        <button type="submit" class="btn btn-gradient px-4" [disabled]="busy() || !password()">
          @if (busy()) {
            <span class="spinner-border spinner-border-sm me-2"></span>
          }
          Unlock
        </button>
      </div>
    </form>
  `,
})
export class UnlockVaultModal {
  protected readonly modal = inject(NgbActiveModal);
  private readonly vault = inject(VaultLock);
  protected readonly userName = inject(AuthService).userName;

  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** How long the unlock lasts, in words: "2 minutes", "90 seconds". */
  protected readonly duration = computed(() => {
    const seconds = this.vault.windowSeconds();
    if (!seconds) return 'a short while';
    if (seconds % 60) return `${seconds} seconds`;
    const minutes = seconds / 60;
    return minutes === 1 ? '1 minute' : `${minutes} minutes`;
  });
  private readonly passwordInput = viewChild<ElementRef<HTMLInputElement>>('passwordInput');

  protected async submit(): Promise<void> {
    if (this.busy() || !this.password()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.vault.unlock(this.password());
      this.modal.close(true);
    } catch (error) {
      this.error.set(ApiError.from(error).message);
      this.password.set('');
      this.passwordInput()?.nativeElement.focus();
    } finally {
      this.busy.set(false);
    }
  }
}
