import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';

import { ToastService } from '../core/ui/toast.service';
import { OtpAlgorithm, OtpType } from './totp.models';
import { generateHotp, groupCode, secondsRemaining, totpCounter } from './otp/otp-generator';

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * The current one-time password, computed in the browser, with a countdown ring (TOTP) or the
 * counter it belongs to (HOTP). Click the code to copy it. Below it, each on a line of its own: the
 * next code (TOTP) or the counter and its buttons (HOTP), then the algorithm, digits and period.
 */
@Component({
  selector: 'app-live-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error(); as message) {
      <div class="text-danger small"><i class="bi bi-exclamation-triangle me-1"></i>{{ message }}</div>
    } @else {
      <div class="live" [class.compact]="compact()" [class.warn]="urgency() === 'warn'" [class.danger]="urgency() === 'danger'">
        @if (type() === 'totp') {
          <svg class="ring" viewBox="0 0 120 120" aria-hidden="true">
            <defs>
              <linearGradient [attr.id]="gradientId" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#a78bfa" />
                <stop offset="1" stop-color="#22d3ee" />
              </linearGradient>
            </defs>
            <circle class="track" cx="60" cy="60" [attr.r]="radius" />
            <circle
              class="progress"
              cx="60"
              cy="60"
              [attr.r]="radius"
              [attr.stroke]="urgency() === 'ok' ? 'url(#' + gradientId + ')' : null"
              [style.stroke-dasharray]="circumference"
              [style.stroke-dashoffset]="circumference * (1 - fraction())"
            />
            <text x="60" y="58" text-anchor="middle" class="seconds">{{ remaining() }}</text>
            <text x="60" y="76" text-anchor="middle" class="unit">sec</text>
          </svg>
        }

        <div class="min-w-0">
          <button type="button" class="code font-mono" [attr.aria-label]="'Copy code ' + code()" (click)="copy()">
            @for (char of chars(); track $index + ':' + char) {
              <span class="digit" [class.gap]="char === ' '" animate.enter="digit-in">{{ char }}</span>
            }
          </button>
          @if (type() === 'totp') {
            <div class="meta">Next <span class="font-mono">{{ next() }}</span></div>
            <div class="meta">{{ algorithm() }} · {{ digits() }} digits · {{ period() }}s</div>
          } @else {
            <div class="meta d-flex align-items-center gap-2 flex-wrap">
              <span>Counter <span class="font-mono text-body">{{ hotpCounter() }}</span></span>
              <button type="button" class="btn btn-glass btn-sm py-0 px-2" aria-label="Previous counter" (click)="step(-1)">
                <i class="bi bi-chevron-left"></i>
              </button>
              <button type="button" class="btn btn-glass btn-sm py-0 px-2" aria-label="Next counter" (click)="step(1)">
                <i class="bi bi-chevron-right"></i>
              </button>
            </div>
            <div class="meta">{{ algorithm() }} · {{ digits() }} digits</div>
          }
        </div>
      </div>
    }
  `,
  styleUrl: './live-code.scss',
})
export class LiveCode {
  private readonly toasts = inject(ToastService);

  readonly secret = input.required<string>();
  readonly type = input<OtpType>('totp');
  readonly algorithm = input<OtpAlgorithm>('SHA1');
  readonly digits = input(6);
  readonly period = input<number | null>(30);
  readonly counter = input<number | null>(0);
  readonly compact = input(false);

  protected readonly radius = RADIUS;
  protected readonly circumference = CIRCUMFERENCE;
  protected readonly gradientId = `ring${Math.random().toString(36).slice(2)}`;

  private readonly now = signal(Date.now());
  private readonly offset = signal(0);
  protected readonly code = signal('');
  protected readonly next = signal('');
  protected readonly error = signal<string | null>(null);

  private readonly effectivePeriod = computed(() => this.period() || 30);
  protected readonly remaining = computed(() => secondsRemaining(this.effectivePeriod(), this.now()));
  protected readonly fraction = computed(() => {
    const period = this.effectivePeriod();
    const elapsed = (this.now() / 1000) % period;
    return Math.max(0, 1 - elapsed / period);
  });
  protected readonly urgency = computed(() => {
    const left = this.remaining();
    return this.type() !== 'totp' || left > 10 ? 'ok' : left > 5 ? 'warn' : 'danger';
  });
  protected readonly hotpCounter = computed(() => Math.max(0, (this.counter() ?? 0) + this.offset()));
  private readonly step$ = computed(() =>
    this.type() === 'totp' ? totpCounter(this.effectivePeriod(), this.now()) : this.hotpCounter(),
  );
  protected readonly chars = computed(() => [...groupCode(this.code())]);

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 250);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));

    // Recompute whenever the time step, the counter or the secret changes.
    effect(() => {
      const step = this.step$();
      const secret = this.secret();
      const algorithm = this.algorithm();
      const digits = this.digits();
      void this.compute(secret, step, algorithm, digits);
    });
  }

  protected step(delta: number): void {
    this.offset.update((value) => value + delta);
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.code());
      this.toasts.success('Code copied', 'Paste it before it changes.');
    } catch {
      this.toasts.error('Copy failed', 'The browser did not allow access to the clipboard.');
    }
  }

  private async compute(secret: string, step: number, algorithm: OtpAlgorithm, digits: number): Promise<void> {
    try {
      const [current, upcoming] = await Promise.all([
        generateHotp(secret, step, algorithm, digits),
        generateHotp(secret, step + 1, algorithm, digits),
      ]);
      this.code.set(current);
      this.next.set(groupCode(upcoming));
      this.error.set(null);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Cannot compute the code.');
    }
  }
}
