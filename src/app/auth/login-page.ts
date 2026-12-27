import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { ApiError } from '../core/api/api-error';
import { AuthService } from '../core/auth/auth.service';
import { PwaService } from '../core/pwa/pwa.service';
import { BrandLogo } from '../shared/brand-logo';
import { Clock } from '../shared/clock';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, BrandLogo, Clock],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly pwa = inject(PwaService);

  /** Where to go after signing in (set by the auth guard); the home page when there is none. */
  readonly returnUrl = input<string>();

  protected readonly form = inject(FormBuilder).nonNullable.group({
    userName: ['', [Validators.required, Validators.maxLength(64)]],
    password: ['', [Validators.required, Validators.maxLength(256)]],
  });

  protected readonly submitting = signal(false);
  /** Field errors show only after the first submit, not while the user is still typing. */
  protected readonly attempted = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly shake = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly capsLock = signal(false);
  protected readonly notice = this.auth.notice;

  // What the portal is, as a whole: it is not only the vault.
  protected readonly features = [
    { icon: 'bi-shield-lock', title: 'Private by design', text: 'Sensitive data is encrypted at rest and kept to your own account.' },
    { icon: 'bi-grid-1x2', title: 'Everything in one place', text: 'Your tools live together behind a single sign-in.' },
    { icon: 'bi-lightning-charge', title: 'Installable & offline-ready', text: 'A progressive web app that starts instantly on any device.' },
  ];

  protected async submit(): Promise<void> {
    this.attempted.set(true);
    if (this.form.invalid || this.submitting()) {
      this.bounce();
      return;
    }

    this.submitting.set(true);
    this.error.set(null);
    const { userName, password } = this.form.getRawValue();
    try {
      await this.auth.login(userName.trim(), password);
      await this.router.navigateByUrl(this.safeReturnUrl());
    } catch (error) {
      const apiError = ApiError.from(error);
      this.error.set(
        apiError.status === 401
          ? 'That user name and password do not match. Please try again.'
          : apiError.message,
      );
      this.form.controls.password.reset();
      this.bounce();
    } finally {
      this.submitting.set(false);
    }
  }

  protected trackCapsLock(event: KeyboardEvent): void {
    if (typeof event.getModifierState === 'function') this.capsLock.set(event.getModifierState('CapsLock'));
  }

  protected dismissNotice(): void {
    this.auth.clearNotice();
  }

  private bounce(): void {
    this.shake.set(false);
    requestAnimationFrame(() => this.shake.set(true));
  }

  /** Only same-app paths, never an absolute URL. */
  private safeReturnUrl(): string {
    const url = this.returnUrl();
    return url && url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/login') ? url : '/';
  }
}
