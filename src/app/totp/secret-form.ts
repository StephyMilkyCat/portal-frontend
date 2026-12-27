import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';

import { OtpAuthParams } from './otp/otpauth-uri';
import { base32Problem, normalizeBase32 } from './otp/base32';
import { OtpAlgorithm, OtpType, TotpFields } from './totp.models';

const noColon: ValidatorFn = (control) =>
  typeof control.value === 'string' && control.value.includes(':') ? { colon: true } : null;

const base32: ValidatorFn = (control) => {
  const problem = base32Problem(normalizeBase32(String(control.value ?? '')));
  return problem ? { base32: problem } : null;
};

const httpUrl: ValidatorFn = (control) => {
  const value = String(control.value ?? '').trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? null : { url: true };
  } catch {
    return { url: true };
  }
};

/** period belongs to totp, counter to hotp (API spec §11.2). */
const typeFields: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const value = group.value as { type: OtpType; period: number | null; counter: number | null };
  if (value.type === 'totp' && (value.period === null || (value.period as unknown) === '')) return { periodRequired: true };
  if (value.type === 'hotp' && (value.counter === null || (value.counter as unknown) === '')) return { counterRequired: true };
  return null;
};

/** The manual-entry form for a secret's components, owned by the page or modal that uses it. */
export function createSecretForm(fb: NonNullableFormBuilder) {
  return fb.group(
    {
      type: fb.control<OtpType>('totp'),
      issuer: ['', [Validators.maxLength(256)]],
      labelIssuer: ['', [Validators.maxLength(256), noColon]],
      accountName: ['', [Validators.required, Validators.maxLength(256), noColon]],
      secret: ['', [base32]],
      algorithm: fb.control<OtpAlgorithm>('SHA1'),
      digits: fb.control<number>(6, [Validators.required, Validators.min(6), Validators.max(10)]),
      period: fb.control<number | null>(30, [Validators.min(1), Validators.max(86_400)]),
      counter: fb.control<number | null>(0, [Validators.min(0)]),
      imageUrl: ['', [Validators.maxLength(2048), httpUrl]],
      extraParameters: fb.array<FormGroup>([]),
    },
    { validators: typeFields },
  );
}

export type SecretForm = ReturnType<typeof createSecretForm>;

export function addExtraParameter(fb: NonNullableFormBuilder, form: SecretForm, name = '', value = ''): void {
  form.controls.extraParameters.push(
    fb.group({ name: [name, [Validators.required, Validators.maxLength(64)]], value: [value, [Validators.maxLength(1024)]] }),
  );
}

/** Fills the form from a parsed URI, so the details can be reviewed before saving. */
export function fillSecretForm(fb: NonNullableFormBuilder, form: SecretForm, source: OtpAuthParams | TotpFields): void {
  form.controls.extraParameters.clear();
  for (const param of source.extraParameters) addExtraParameter(fb, form, param.name, param.value);
  form.patchValue({
    type: source.type,
    issuer: source.issuer ?? '',
    labelIssuer: source.labelIssuer ?? '',
    accountName: source.accountName,
    secret: source.secret,
    algorithm: source.algorithm,
    digits: source.digits,
    period: source.period ?? 30,
    counter: source.counter ?? 0,
    imageUrl: source.imageUrl ?? '',
  });
}

/** The API's field form (POST /totp) from the form's value. */
export function secretFormFields(form: SecretForm): TotpFields {
  const value = form.getRawValue();
  const extras = (form.controls.extraParameters as FormArray<FormGroup>).getRawValue() as { name: string; value: string }[];
  return {
    type: value.type,
    issuer: value.issuer.trim() || null,
    labelIssuer: value.labelIssuer.trim() || null,
    accountName: value.accountName.trim(),
    secret: normalizeBase32(value.secret),
    algorithm: value.algorithm,
    digits: Number(value.digits),
    period: value.type === 'totp' ? Number(value.period) : null,
    counter: value.type === 'hotp' ? Number(value.counter) : null,
    imageUrl: value.imageUrl.trim() || null,
    extraParameters: extras.map((param) => ({ name: param.name.trim(), value: param.value })),
  };
}

/** Field errors from the API, keyed by JSON field name, applied to the matching controls. */
export function applyServerErrors(form: SecretForm, errors: Record<string, string[]>): void {
  for (const [field, messages] of Object.entries(errors)) {
    const control = form.get(field === 'type' ? 'type' : field);
    control?.setErrors({ ...(control.errors ?? {}), server: messages.join(' ') });
    control?.markAsTouched();
  }
}

/** The fields of a secret, for manual entry and editing. */
@Component({
  selector: 'app-secret-form',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './secret-form.html',
  styleUrl: './secret-form.scss',
})
export class SecretFormFields {
  readonly form = input.required<SecretForm>();
  readonly fb = input.required<NonNullableFormBuilder>();

  protected readonly showSecret = signal(false);
  protected readonly advanced = signal(false);
  protected readonly digitChoices = [6, 7, 8, 9, 10];

  protected invalid(name: string): boolean {
    const control = this.form().get(name);
    return !!control && control.invalid && control.touched;
  }

  protected message(name: string): string {
    const errors = this.form().get(name)?.errors ?? {};
    if (errors['server']) return errors['server'] as string;
    if (errors['required']) return 'This field is required.';
    if (errors['colon']) return "A ':' is not allowed here.";
    if (errors['base32']) return errors['base32'] as string;
    if (errors['url']) return 'Enter an absolute http or https URL.';
    if (errors['maxlength']) return `At most ${(errors['maxlength'] as { requiredLength: number }).requiredLength} characters.`;
    if (errors['min'] || errors['max']) return 'The value is out of range.';
    return 'This value is not valid.';
  }

  protected addExtra(): void {
    addExtraParameter(this.fb(), this.form());
    this.advanced.set(true);
  }

  protected removeExtra(index: number): void {
    this.form().controls.extraParameters.removeAt(index);
  }

  protected get extras() {
    return this.form().controls.extraParameters.controls;
  }
}
