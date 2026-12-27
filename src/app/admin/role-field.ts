import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ApiError } from '../core/api/api-error';
import { UserRole, roleLabel } from '../core/auth/auth.models';
import { RoleList } from './admin.models';
import { UsersApi } from './users-api';

/** The roles to offer: the API's, in its order, after the chosen one if the API no longer lists it. */
export function roleOptions(roles: readonly UserRole[], chosen: UserRole | null): UserRole[] {
  return chosen !== null && !roles.includes(chosen) ? [chosen, ...roles] : [...roles];
}

/**
 * A user's role, picked from the roles GET /users/roles lists, each shown with roleLabel(). While no
 * role is chosen (a new user), it chooses the API's default for new users once the list arrives.
 */
@Component({
  selector: 'app-role-field',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column' },
  template: `
    <div class="option-box glass flex-grow-1">
      <div class="min-w-0">
        <label class="fw-semibold d-block" [for]="inputId()">
          <i class="bi me-2" [class]="value() === 'administrator' ? 'bi-stars text-warning' : 'bi-person-badge text-info'"></i>Role
        </label>
        <span class="small text-body-secondary">{{ lockedReason() ?? 'Administrators can manage users, sessions and roles.' }}</span>
      </div>
      <select
        [id]="inputId()"
        class="form-select w-auto flex-shrink-0"
        [class.is-invalid]="message()"
        [disabled]="!list() || !!lockedReason()"
        [ngModel]="value()"
        [ngModelOptions]="{ standalone: true }"
        (ngModelChange)="choose($event)"
      >
        @if (value() === null) {
          <option [ngValue]="null" disabled>{{ loadError() ? 'Not loaded' : 'Loading…' }}</option>
        }
        @for (role of options(); track role) {
          <option [ngValue]="role">{{ roleLabel(role) }}</option>
        }
      </select>
    </div>
    @if (loadError(); as problem) {
      <div class="small text-danger mt-1">
        The roles could not be loaded: {{ problem }}
        <button type="button" class="btn btn-link btn-sm p-0 align-baseline" (click)="load()">Try again</button>
      </div>
    } @else if (message(); as problem) {
      <div class="small text-danger mt-1">{{ problem }}</div>
    }
  `,
})
export class RoleField {
  private readonly api = inject(UsersApi);

  /** The chosen role; null until one is chosen. */
  readonly value = model<UserRole | null>(null);
  readonly inputId = input.required<string>();
  /** The API's message for the role after a failed save; hidden once another role is picked. */
  readonly serverError = input<string | null>(null);
  /** Why the role cannot be changed here: shown instead of the help line, with the select disabled. */
  readonly lockedReason = input<string | null>(null);

  protected readonly list = signal<RoleList | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly options = computed(() => roleOptions(this.list()?.roles ?? [], this.value()));
  private readonly picked = linkedSignal({ source: this.serverError, computation: () => false });
  protected readonly message = computed(() => (this.picked() ? null : this.serverError()));
  protected readonly roleLabel = roleLabel;

  constructor() {
    void this.load();
    // As an effect, this reads the value after the owner's bindings are applied, so it never replaces
    // a role the owner has set.
    effect(() => {
      const list = this.list();
      if (list && this.value() === null) this.value.set(list.defaultRole);
    });
  }

  protected async load(): Promise<void> {
    this.loadError.set(null);
    try {
      this.list.set(await this.api.roles());
    } catch (error) {
      this.loadError.set(ApiError.from(error).message);
    }
  }

  protected choose(role: UserRole): void {
    this.value.set(role);
    this.picked.set(true);
  }
}
