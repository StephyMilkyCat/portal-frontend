import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { EmailRecipientsApi } from './email-recipients-api';
import {
  EmailRecipient,
  MAX_EMAIL,
  MAX_RECIPIENT_NAME,
  RECIPIENT_FIELDS,
  RecipientField,
  isEmailAddress,
  squish,
} from './email-recipients.models';

/** Fields that show their own API errors; any other error goes to the alert. */
const FIELDS = ['email', 'name', 'field'];

/**
 * POST or PATCH /email-recipient-groups/{id}/individuals: an address of a group, the field it goes in
 * and an optional name. Closes with the saved address.
 */
@Component({
  selector: 'app-email-recipient-modal',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="save()">
      <div class="modal-header border-0 px-4 pt-4">
        <div class="min-w-0">
          <div class="eyebrow mb-1 text-break">{{ groupName() }}</div>
          <h2 class="modal-title h4">{{ editing() ? 'Edit the address' : 'Add an address' }}</h2>
        </div>
        <button type="button" class="btn-close" aria-label="Close" (click)="modal.dismiss()"></button>
      </div>
      <div class="modal-body px-4">
        <div class="form-label" id="recipient-field-label">Field</div>
        <div class="btn-group w-100" role="radiogroup" aria-labelledby="recipient-field-label">
          @for (option of fields; track option.id) {
            <input
              type="radio"
              class="btn-check"
              name="field"
              [id]="'recipient-field-' + option.id"
              [value]="option.id"
              [checked]="field() === option.id"
              (change)="field.set(option.id)"
            />
            <label class="btn btn-glass" [for]="'recipient-field-' + option.id">{{ option.label }}</label>
          }
        </div>
        @if (fieldError('field'); as message) {
          <div class="small text-danger mt-1">{{ message }}</div>
        }

        <label class="form-label mt-3" for="recipient-email">Email address <span class="text-danger">*</span></label>
        <input
          id="recipient-email"
          name="email"
          type="email"
          class="form-control"
          autocomplete="off"
          spellcheck="false"
          required
          ngbAutofocus
          [attr.maxlength]="maxEmail"
          [class.is-invalid]="fieldError('email') || emailProblem()"
          [ngModel]="email()"
          (ngModelChange)="email.set($event)"
        />
        <div class="invalid-feedback">{{ fieldError('email') ?? emailProblem() }}</div>

        <label class="form-label mt-3" for="recipient-name">Name <span class="text-body-tertiary">(optional)</span></label>
        <input
          id="recipient-name"
          name="name"
          class="form-control"
          autocomplete="off"
          placeholder="Shown with the address, such as Stephy Wong"
          [attr.maxlength]="maxName"
          [class.is-invalid]="fieldError('name')"
          [ngModel]="name()"
          (ngModelChange)="name.set($event)"
        />
        <div class="invalid-feedback">{{ fieldError('name') }}</div>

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
          {{ editing() ? 'Save' : 'Add address' }}
        </button>
      </div>
    </form>
  `,
})
export class EmailRecipientModal {
  protected readonly modal = inject(NgbActiveModal);
  private readonly api = inject(EmailRecipientsApi);

  protected readonly fields = RECIPIENT_FIELDS;
  protected readonly maxEmail = MAX_EMAIL;
  protected readonly maxName = MAX_RECIPIENT_NAME;
  protected readonly groupName = signal('');
  protected readonly field = signal<RecipientField>('to');
  protected readonly email = signal('');
  protected readonly name = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly serverErrors = signal<Record<string, string[]>>({});
  private groupId = '';
  private readonly recipient = signal<EmailRecipient | null>(null);
  protected readonly editing = computed(() => this.recipient() !== null);

  /** Shown once something is typed that is not an address. */
  protected readonly emailProblem = computed(() => {
    const email = this.email().trim();
    return email && !isEmailAddress(email) ? 'Enter an address such as name@example.com, without a name or brackets.' : null;
  });

  protected readonly canSave = computed(() => isEmailAddress(this.email().trim()) && squish(this.name()).length <= MAX_RECIPIENT_NAME);

  /** The group the address belongs to, and the address when it is edited rather than added. */
  init(group: { id: string; name: string }, recipient?: EmailRecipient): void {
    this.groupId = group.id;
    this.groupName.set(group.name);
    if (recipient) {
      this.recipient.set(recipient);
      this.field.set(recipient.field);
      this.email.set(recipient.email);
      this.name.set(recipient.name ?? '');
    }
  }

  protected fieldError(field: string): string | null {
    return this.serverErrors()[field]?.join(' ') ?? null;
  }

  protected async save(): Promise<void> {
    if (!this.canSave() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.serverErrors.set({});
    const input = { email: this.email().trim(), name: squish(this.name()) || null, field: this.field() };
    const recipient = this.recipient();
    try {
      this.modal.close(
        recipient
          ? await this.api.updateRecipient(this.groupId, recipient.id, input)
          : await this.api.addRecipient(this.groupId, input),
      );
    } catch (error) {
      const apiError = ApiError.from(error);
      this.serverErrors.set(apiError.fieldErrors);
      if (!Object.keys(apiError.fieldErrors).some((key) => FIELDS.includes(key))) this.error.set(apiError.message);
    } finally {
      this.saving.set(false);
    }
  }
}
