import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { UserRole } from '../core/auth/auth.models';
import { PasswordField } from './password-field';
import { passwordProblem } from './password-tools';
import { ProfileFormFields } from './profile-fields';
import { emptyDraft, profileInput, profileProblems } from './profile-rules';
import { RoleField } from './role-field';
import { UsersApi } from './users-api';

/** Fields that show their own API errors; any other error goes to the alert. */
const FIELDS = ['userName', 'password', 'firstName', 'middleName', 'lastName', 'avatarUrl', 'timezone', 'role'];

/** POST /users */
@Component({
  selector: 'app-create-user-modal',
  imports: [FormsModule, PasswordField, ProfileFormFields, RoleField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="save()">
      <div class="modal-header border-0 px-4 pt-4">
        <div>
          <div class="eyebrow mb-1">Administration</div>
          <h2 class="modal-title h4">Create a user</h2>
        </div>
        <button type="button" class="btn-close" aria-label="Close" (click)="modal.dismiss()"></button>
      </div>
      <div class="modal-body px-4">
        <div class="row g-3 mb-4">
          <div class="col-md-5">
            <label class="form-label" for="new-user-name">User name <span class="text-danger">*</span></label>
            <input
              id="new-user-name"
              name="userName"
              class="form-control"
              autocomplete="off"
              maxlength="64"
              required
              [class.is-invalid]="fieldError('userName')"
              [ngModel]="userName()"
              (ngModelChange)="userName.set($event)"
            />
            <div class="invalid-feedback">{{ fieldError('userName') }}</div>
          </div>
          <div class="col-md-7">
            <label class="form-label" for="new-user-password">Password <span class="text-danger">*</span></label>
            <app-password-field [(value)]="password" inputId="new-user-password" />
            @if (fieldError('password'); as message) {
              <div class="small text-danger mt-1">{{ message }}</div>
            }
          </div>
        </div>

        <app-profile-fields [(draft)]="profile" idPrefix="new-user" [serverErrors]="serverErrors()" />

        <div class="row g-3 mt-2">
          <div class="col-md-6">
            <app-role-field class="h-100" [(value)]="role" inputId="new-user-role" [serverError]="fieldError('role')" />
          </div>
          <div class="col-md-6">
            <label class="option-box glass h-100">
              <span>
                <span class="fw-semibold d-block"><i class="bi bi-person-check text-success me-2"></i>Active</span>
                <span class="small text-body-secondary">Inactive users cannot sign in.</span>
              </span>
              <span class="form-check form-switch m-0">
                <input class="form-check-input" type="checkbox" role="switch" name="active" [ngModel]="active()" (ngModelChange)="active.set($event)" />
              </span>
            </label>
          </div>
        </div>
        @if (error(); as message) {
          <div class="alert alert-danger small mt-4 mb-0">{{ message }}</div>
        }
      </div>
      <div class="modal-footer border-0 px-4 pb-4">
        <button type="button" class="btn btn-glass" (click)="modal.dismiss()">Cancel</button>
        <button type="submit" class="btn btn-gradient px-4" [disabled]="!canSave() || saving()">
          @if (saving()) {
            <span class="spinner-border spinner-border-sm me-2"></span>
          }
          <i class="bi bi-person-plus me-1"></i> Create user
        </button>
      </div>
    </form>
  `,
})
export class CreateUserModal {
  protected readonly modal = inject(NgbActiveModal);
  private readonly api = inject(UsersApi);

  protected readonly userName = signal('');
  protected readonly password = signal('');
  protected readonly profile = signal(emptyDraft());
  /** Null until the role field has the API's default for new users. */
  protected readonly role = signal<UserRole | null>(null);
  protected readonly active = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly serverErrors = signal<Record<string, string[]>>({});

  protected readonly canSave = computed(() => {
    const name = this.userName().trim();
    return (
      name.length > 0 &&
      name.length <= 64 &&
      !passwordProblem(this.password()) &&
      Object.keys(profileProblems(this.profile())).length === 0 &&
      this.role() !== null
    );
  });

  protected fieldError(field: string): string | null {
    return this.serverErrors()[field]?.join(' ') ?? null;
  }

  protected async save(): Promise<void> {
    const role = this.role();
    if (!this.canSave() || role === null) return;
    this.saving.set(true);
    this.error.set(null);
    this.serverErrors.set({});
    try {
      this.modal.close(
        await this.api.create({
          userName: this.userName().trim(),
          password: this.password(),
          ...profileInput(this.profile()),
          role,
          active: this.active(),
        }),
      );
    } catch (error) {
      const apiError = ApiError.from(error);
      this.serverErrors.set(apiError.fieldErrors);
      if (!Object.keys(apiError.fieldErrors).some((key) => FIELDS.includes(key))) {
        this.error.set(apiError.message);
      }
    } finally {
      this.saving.set(false);
    }
  }
}
