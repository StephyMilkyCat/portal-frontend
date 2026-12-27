import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { splitRecoveryCodes } from './otp/otpauth-uri';
import { TotpApi } from './totp-api';

/** Checks recovery codes the way the API does (API spec §11.7). */
export function recoveryCodeProblems(codes: string[]): string[] {
  const problems: string[] = [];
  if (codes.length > 100) problems.push('At most 100 codes are allowed.');
  if (codes.some((code) => code.length > 128)) problems.push('Each code must be at most 128 characters long.');
  if (codes.some((code) => !/^[\x20-\x7E]+$/.test(code))) problems.push('Codes may contain only printable ASCII characters.');
  if (new Set(codes).size !== codes.length) problems.push('Some codes appear twice.');
  return problems;
}

/** PUT /totp/{id}/recovery-codes: replaces the whole set; the new codes start unused. */
@Component({
  selector: 'app-recovery-codes-modal',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="modal-header border-0 px-4 pt-4">
      <div>
        <div class="eyebrow mb-1">Recovery codes</div>
        <h2 class="modal-title h4">Replace the codes</h2>
      </div>
      <button type="button" class="btn-close" aria-label="Close" (click)="modal.dismiss()"></button>
    </div>
    <div class="modal-body px-4">
      <p class="text-body-secondary small">
        Paste the new backup codes the service generated: one per line, or separated by commas. The current codes are removed.
      </p>
      <textarea
        class="form-control font-mono"
        rows="8"
        spellcheck="false"
        placeholder="7f3k-2m9q&#10;p4xw-8r1n"
        aria-label="Recovery codes"
        [class.is-invalid]="problems().length"
        [ngModel]="text()"
        (ngModelChange)="text.set($event)"
      ></textarea>
      <div class="d-flex justify-content-between mt-2 small">
        <span class="text-danger">{{ problems().join(' ') }}</span>
        <span class="text-body-secondary tabular-nums">{{ codes().length }} code{{ codes().length === 1 ? '' : 's' }}</span>
      </div>
      @if (error(); as message) {
        <div class="alert alert-danger mt-3 mb-0 small">{{ message }}</div>
      }
    </div>
    <div class="modal-footer border-0 px-4 pb-4">
      <button type="button" class="btn btn-glass" (click)="modal.dismiss()">Cancel</button>
      <button type="button" class="btn btn-gradient px-4" [disabled]="saving() || problems().length" (click)="save()">
        @if (saving()) {
          <span class="spinner-border spinner-border-sm me-2"></span>
        }
        {{ codes().length ? 'Replace codes' : 'Remove all codes' }}
      </button>
    </div>
  `,
})
export class RecoveryCodesModal {
  protected readonly modal = inject(NgbActiveModal);
  private readonly api = inject(TotpApi);

  readonly secretId = signal('');
  protected readonly text = signal('');
  protected readonly codes = computed(() => splitRecoveryCodes(this.text()));
  protected readonly problems = computed(() => recoveryCodeProblems(this.codes()));
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async save(): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    try {
      this.modal.close(await this.api.replaceRecoveryCodes(this.secretId(), this.codes()));
    } catch (error) {
      this.error.set(ApiError.from(error).message);
    } finally {
      this.saving.set(false);
    }
  }
}
