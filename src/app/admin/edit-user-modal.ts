import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { UserRole } from '../core/auth/auth.models';
import { AuthService } from '../core/auth/auth.service';
import { AdminUser, ProfileInput, UserChanges } from './admin.models';
import { ProfileFormFields } from './profile-fields';
import { ProfileDraft, emptyDraft, profileChanges, profileInput, profileProblems } from './profile-rules';
import { RoleField } from './role-field';
import { UsersApi } from './users-api';

/** Fields that show their own API errors; any other error goes to the alert. */
const FIELDS = ['firstName', 'middleName', 'lastName', 'avatarUrl', 'timezone', 'role'];

/** PATCH /users/{id} with the names, avatar URL, time zone and role that changed. Closes with the saved user. */
@Component({
  selector: 'app-edit-user-modal',
  imports: [ProfileFormFields, RoleField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="modal-header border-0 px-4 pt-4">
      <div>
        <div class="eyebrow mb-1">Edit user</div>
        <h2 class="modal-title h4 font-mono">{{ user()?.userName }}</h2>
      </div>
      <button type="button" class="btn-close" aria-label="Close" (click)="modal.dismiss()"></button>
    </div>
    <div class="modal-body px-4">
      <app-profile-fields [(draft)]="draft" idPrefix="edit-user" [serverErrors]="serverErrors()" />
      <app-role-field
        class="mt-4"
        [(value)]="role"
        inputId="edit-user-role"
        [serverError]="fieldError('role')"
        [lockedReason]="isMe() ? 'You cannot change your own role.' : null"
      />
      @if (error(); as message) {
        <div class="alert alert-danger small mt-4 mb-0">{{ message }}</div>
      }
    </div>
    <div class="modal-footer border-0 px-4 pb-4">
      <button type="button" class="btn btn-glass" (click)="modal.dismiss()">Cancel</button>
      <button type="button" class="btn btn-gradient px-4" [disabled]="!canSave() || saving()" (click)="save()">
        @if (saving()) {
          <span class="spinner-border spinner-border-sm me-2"></span>
        }
        Save changes
      </button>
    </div>
  `,
})
export class EditUserModal {
  protected readonly modal = inject(NgbActiveModal);
  private readonly api = inject(UsersApi);
  private readonly auth = inject(AuthService);

  readonly user = signal<AdminUser | null>(null);
  protected readonly draft = signal<ProfileDraft>(emptyDraft());
  protected readonly role = signal<UserRole | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly serverErrors = signal<Record<string, string[]>>({});

  /** Any other role would demote the administrator who is acting, which the API refuses. */
  protected readonly isMe = computed(() => {
    const user = this.user();
    const me = this.auth.profile();
    return !!user && !!me && user.id === me.id;
  });

  private readonly changes = computed((): UserChanges => {
    const user = this.user();
    if (!user) return {};
    const changes: UserChanges = { ...profileChanges(current(user), profileInput(this.draft())) };
    const role = this.role();
    if (role !== null && role !== user.role) changes.role = role;
    return changes;
  });
  protected readonly canSave = computed(
    () => Object.keys(this.changes()).length > 0 && Object.keys(profileProblems(this.draft())).length === 0,
  );

  /** Called by the opener with the user to edit. */
  init(user: AdminUser): void {
    this.user.set(user);
    this.role.set(user.role);
    this.draft.set({
      firstName: user.firstName,
      middleName: user.middleName ?? '',
      lastName: user.lastName,
      avatarUrl: user.avatarUrl ?? '',
      timezone: user.timezone,
    });
  }

  protected fieldError(field: string): string | null {
    return this.serverErrors()[field]?.join(' ') ?? null;
  }

  protected async save(): Promise<void> {
    const user = this.user();
    if (!user || !this.canSave()) return;
    this.saving.set(true);
    this.error.set(null);
    this.serverErrors.set({});
    try {
      this.modal.close(await this.api.update(user.id, this.changes()));
    } catch (error) {
      const apiError = ApiError.from(error);
      this.serverErrors.set(apiError.fieldErrors);
      if (!Object.keys(apiError.fieldErrors).some((key) => FIELDS.includes(key))) this.error.set(apiError.message);
    } finally {
      this.saving.set(false);
    }
  }
}

function current(user: AdminUser): ProfileInput {
  return {
    firstName: user.firstName,
    middleName: user.middleName,
    lastName: user.lastName,
    avatarUrl: user.avatarUrl,
    timezone: user.timezone,
  };
}
