import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { AdminUser } from './admin.models';
import { PasswordField } from './password-field';
import { passwordProblem } from './password-tools';
import { UsersApi } from './users-api';

/** PUT /users/{id}/password: sets a new password and signs the user out everywhere. */
@Component({
  selector: 'app-reset-password-modal',
  imports: [PasswordField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="modal-header border-0 px-4 pt-4">
      <div>
        <div class="eyebrow mb-1">Reset password</div>
        <h2 class="modal-title h4">{{ user()?.userName }}</h2>
      </div>
      <button type="button" class="btn-close" aria-label="Close" (click)="modal.dismiss()"></button>
    </div>
    <div class="modal-body px-4">
      <div class="alert alert-warning small d-flex gap-2">
        <i class="bi bi-exclamation-triangle"></i>
        <span>Their live sessions are revoked and any lockout is cleared. Share the new password over a safe channel.</span>
      </div>
      <label class="form-label" for="reset-password">New password</label>
      <app-password-field [(value)]="password" inputId="reset-password" />
      @if (error(); as message) {
        <div class="alert alert-danger small mt-3 mb-0">{{ message }}</div>
      }
    </div>
    <div class="modal-footer border-0 px-4 pb-4">
      <button type="button" class="btn btn-glass" (click)="modal.dismiss()">Cancel</button>
      <button type="button" class="btn btn-gradient px-4" [disabled]="!!problem() || saving()" (click)="save()">
        @if (saving()) {
          <span class="spinner-border spinner-border-sm me-2"></span>
        }
        <i class="bi bi-key me-1"></i> Set password
      </button>
    </div>
  `,
})
export class ResetPasswordModal {
  protected readonly modal = inject(NgbActiveModal);
  private readonly api = inject(UsersApi);

  readonly user = signal<AdminUser | null>(null);
  protected readonly password = signal('');
  protected readonly problem = computed(() => passwordProblem(this.password()));
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async save(): Promise<void> {
    const user = this.user();
    if (!user || this.problem()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      this.modal.close(await this.api.resetPassword(user.id, this.password()));
    } catch (error) {
      this.error.set(ApiError.from(error).message);
    } finally {
      this.saving.set(false);
    }
  }
}
