import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { EmailRecipientsApi } from './email-recipients-api';
import { EmailRecipientGroup, MAX_GROUP_DESCRIPTION, MAX_GROUP_NAME, squish } from './email-recipients.models';

/** Fields that show their own API errors; any other error goes to the alert. */
const FIELDS = ['name', 'description'];

/** POST /email-recipient-groups, or PATCH one: a group's name and description. Closes with the saved group. */
@Component({
  selector: 'app-email-group-modal',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="save()">
      <div class="modal-header border-0 px-4 pt-4">
        <div class="min-w-0">
          <div class="eyebrow mb-1">Email recipients</div>
          <h2 class="modal-title h4 text-break">{{ editing() ? 'Edit the group' : 'Create a group' }}</h2>
        </div>
        <button type="button" class="btn-close" aria-label="Close" (click)="modal.dismiss()"></button>
      </div>
      <div class="modal-body px-4">
        <label class="form-label" for="group-name">Name <span class="text-danger">*</span></label>
        <input
          id="group-name"
          name="name"
          class="form-control"
          autocomplete="off"
          required
          ngbAutofocus
          [attr.maxlength]="maxName"
          [class.is-invalid]="fieldError('name')"
          [ngModel]="name()"
          (ngModelChange)="name.set($event)"
        />
        <div class="invalid-feedback">{{ fieldError('name') }}</div>

        <label class="form-label mt-3" for="group-description">Description <span class="text-body-tertiary">(optional)</span></label>
        <textarea
          id="group-description"
          name="description"
          class="form-control"
          rows="3"
          [attr.maxlength]="maxDescription"
          [class.is-invalid]="fieldError('description')"
          [ngModel]="description()"
          (ngModelChange)="description.set($event)"
        ></textarea>
        <div class="invalid-feedback">{{ fieldError('description') }}</div>
        <div class="form-text d-flex justify-content-between gap-3">
          <span>What the group is for, such as the mail it receives.</span>
          <span class="tabular-nums">{{ description().length }} / {{ maxDescription }}</span>
        </div>

        @if (error(); as message) {
          <div class="alert alert-danger small mt-3 mb-0"><i class="bi bi-exclamation-octagon me-2"></i>{{ message }}</div>
        }
      </div>
      <div class="modal-footer border-0 px-4 pb-4">
        <button type="button" class="btn btn-glass" (click)="modal.dismiss()">Cancel</button>
        <button type="submit" class="btn btn-gradient px-4" [disabled]="!canSave() || saving()">
          @if (saving()) {
            <span class="spinner-border spinner-border-sm me-2"></span>
          }
          {{ editing() ? 'Save' : 'Create group' }}
        </button>
      </div>
    </form>
  `,
})
export class EmailGroupModal {
  protected readonly modal = inject(NgbActiveModal);
  private readonly api = inject(EmailRecipientsApi);

  protected readonly maxName = MAX_GROUP_NAME;
  protected readonly maxDescription = MAX_GROUP_DESCRIPTION;
  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly serverErrors = signal<Record<string, string[]>>({});
  private readonly group = signal<EmailRecipientGroup | null>(null);
  protected readonly editing = computed(() => this.group() !== null);

  protected readonly canSave = computed(() => {
    const name = squish(this.name());
    return name.length > 0 && name.length <= MAX_GROUP_NAME && this.description().trim().length <= MAX_GROUP_DESCRIPTION;
  });

  /** Opens the dialog on an existing group; without it, the dialog creates one. */
  init(group: EmailRecipientGroup): void {
    this.group.set(group);
    this.name.set(group.name);
    this.description.set(group.description ?? '');
  }

  protected fieldError(field: string): string | null {
    return this.serverErrors()[field]?.join(' ') ?? null;
  }

  protected async save(): Promise<void> {
    if (!this.canSave() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.serverErrors.set({});
    const input = { name: squish(this.name()), description: this.description().trim() || null };
    const group = this.group();
    try {
      this.modal.close(group ? await this.api.update(group.id, input) : await this.api.create(input));
    } catch (error) {
      const apiError = ApiError.from(error);
      this.serverErrors.set(apiError.fieldErrors);
      if (!Object.keys(apiError.fieldErrors).some((key) => FIELDS.includes(key))) this.error.set(apiError.message);
    } finally {
      this.saving.set(false);
    }
  }
}
