import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { TotpApi } from './totp-api';
import { MAX_DESCRIPTION_LENGTH, TotpSecret, displayIssuer, secretFields } from './totp.models';

/**
 * Changes a secret's description, the only part of a saved secret that can be edited. PUT /totp/{id}
 * replaces every component, so the stored ones are sent back unchanged with the new description.
 */
@Component({
  selector: 'app-edit-description-modal',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="save()">
      <div class="modal-header border-0 px-4 pt-4">
        <div class="min-w-0">
          <div class="eyebrow mb-1">Description</div>
          <h2 class="modal-title h4 text-break">{{ title() }}</h2>
        </div>
        <button type="button" class="btn-close" aria-label="Close" (click)="modal.dismiss()"></button>
      </div>
      <div class="modal-body px-4">
        <label class="form-label" for="edit-description">Description <span class="text-body-tertiary">(optional)</span></label>
        <textarea
          id="edit-description"
          name="description"
          class="form-control"
          rows="6"
          ngbAutofocus
          [attr.maxlength]="maxDescription"
          [ngModel]="description()"
          (ngModelChange)="description.set($event)"
        ></textarea>
        <div class="form-text d-flex justify-content-between gap-3">
          <span>A note for yourself, in Markdown. It is not part of the URI.</span>
          <span class="tabular-nums">{{ description().length }} / {{ maxDescription }}</span>
        </div>
        @if (error(); as message) {
          <div class="alert alert-danger mt-3 mb-0 small"><i class="bi bi-exclamation-octagon me-2"></i>{{ message }}</div>
        }
      </div>
      <div class="modal-footer border-0 px-4 pb-4">
        <button type="button" class="btn btn-glass" (click)="modal.dismiss()">Cancel</button>
        <button type="submit" class="btn btn-gradient px-4" [disabled]="saving()">
          @if (saving()) {
            <span class="spinner-border spinner-border-sm me-2"></span>
          }
          Save
        </button>
      </div>
    </form>
  `,
})
export class EditDescriptionModal {
  protected readonly modal = inject(NgbActiveModal);
  private readonly api = inject(TotpApi);

  protected readonly maxDescription = MAX_DESCRIPTION_LENGTH;
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  private secret: TotpSecret | null = null;

  init(secret: TotpSecret): void {
    this.secret = secret;
    this.title.set(displayIssuer(secret));
    this.description.set(secret.description ?? '');
  }

  protected async save(): Promise<void> {
    const secret = this.secret;
    if (!secret || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const description = this.description().trim() || null;
      this.modal.close(await this.api.update(secret.id, { ...secretFields(secret), description }));
    } catch (error) {
      this.error.set(ApiError.from(error).message);
    } finally {
      this.saving.set(false);
    }
  }
}
