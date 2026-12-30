import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgbNavModule } from '@ng-bootstrap/ng-bootstrap';
import { map, startWith } from 'rxjs';

import { ApiError } from '../core/api/api-error';
import { ToastService } from '../core/ui/toast.service';
import { Avatar } from '../shared/avatar';
import { LiveCode } from './live-code';
import { OtpAuthParams, parseOtpAuthUri, splitRecoveryCodes } from './otp/otpauth-uri';
import { QrScanner } from './qr-scanner';
import { recoveryCodeProblems } from './recovery-codes-modal';
import { SecretFormFields, applyServerErrors, createSecretForm, fillSecretForm, secretFormFields } from './secret-form';
import { TotpApi } from './totp-api';
import { MAX_DESCRIPTION_LENGTH, TotpFields, TotpInput } from './totp.models';

type Source = 'scan' | 'paste' | 'manual';

/** POST /totp: add a secret by scanning its QR code, pasting its URI or typing its fields. */
@Component({
  selector: 'app-add-secret-page',
  imports: [FormsModule, ReactiveFormsModule, RouterLink, NgbNavModule, Avatar, LiveCode, QrScanner, SecretFormFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './add-secret-page.html',
  styleUrl: './add-secret-page.scss',
})
export class AddSecretPage {
  private readonly api = inject(TotpApi);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  protected readonly fb = inject(NonNullableFormBuilder);

  protected readonly source = signal<Source>('scan');
  protected readonly uri = signal('');
  protected readonly scanned = signal(false);
  protected readonly description = signal('');
  protected readonly maxDescription = MAX_DESCRIPTION_LENGTH;
  protected readonly codesText = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = createSecretForm(this.fb);
  private readonly formState = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => (this.form.valid ? secretFormFields(this.form) : null)),
    ),
    { initialValue: null },
  );

  protected readonly parsed = computed(() => parseOtpAuthUri(this.uri()));

  /** What will be saved, for the preview: null while the input is incomplete or invalid. */
  protected readonly preview = computed<OtpAuthParams | TotpFields | null>(() => {
    if (this.source() === 'manual') return this.formState();
    const parsed = this.parsed();
    return parsed.ok ? parsed.value : null;
  });

  protected readonly previewName = computed(() => {
    const preview = this.preview();
    return preview ? preview.issuer || preview.labelIssuer || preview.accountName : '';
  });

  protected readonly codes = computed(() => splitRecoveryCodes(this.codesText()));
  protected readonly codeProblems = computed(() => recoveryCodeProblems(this.codes()));

  protected onScanned(uri: string): void {
    this.uri.set(uri);
    this.scanned.set(true);
    this.error.set(null);
    const parsed = parseOtpAuthUri(uri);
    if (parsed.ok) {
      this.toasts.success('QR code scanned', `${parsed.value.issuer || parsed.value.labelIssuer || parsed.value.accountName} is ready to save.`);
    }
  }

  /** Moves a scanned or pasted URI into the form, to review or adjust it before saving. */
  protected editInForm(): void {
    const parsed = this.parsed();
    if (!parsed.ok) return;
    fillSecretForm(this.fb, this.form, parsed.value);
    this.source.set('manual');
  }

  protected async save(): Promise<void> {
    if (this.source() === 'manual') {
      this.form.markAllAsTouched();
      if (this.form.invalid) return;
    }
    if (!this.preview() || this.codeProblems().length || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);
    const recoveryCodes = this.codes();
    const description = this.description().trim() || null;
    const input: TotpInput =
      this.source() === 'manual'
        ? { ...secretFormFields(this.form), description, recoveryCodes }
        : { uri: this.uri().trim(), description, recoveryCodes };
    try {
      const created = await this.api.create(input);
      this.toasts.success('Secret added', `${created.issuer || created.labelIssuer || created.accountName} is now in your vault.`);
      // In place of the form, so going back does not return to it.
      await this.router.navigate(['/vault', created.id], { replaceUrl: true });
    } catch (error) {
      const apiError = ApiError.from(error);
      if (this.source() === 'manual') applyServerErrors(this.form, apiError.fieldErrors);
      this.error.set(apiError.message);
    } finally {
      this.saving.set(false);
    }
  }
}
