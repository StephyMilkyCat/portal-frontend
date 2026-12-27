import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { CopyButton } from '../shared/copy-button';
import { generatePassword, passwordProblem, passwordStrength } from './password-tools';

/** A password input with show/hide, a generator, copy and a strength meter. */
@Component({
  selector: 'app-password-field',
  imports: [FormsModule, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="input-group">
      <input
        [id]="inputId()"
        class="form-control font-mono"
        autocomplete="new-password"
        spellcheck="false"
        [type]="visible() ? 'text' : 'password'"
        [class.is-invalid]="touched() && problem()"
        [ngModel]="value()"
        [ngModelOptions]="{ standalone: true }"
        (ngModelChange)="value.set($event)"
        (blur)="touched.set(true)"
      />
      <button type="button" class="btn btn-glass" [attr.aria-label]="visible() ? 'Hide password' : 'Show password'" (click)="visible.set(!visible())">
        <i class="bi" [class.bi-eye]="!visible()" [class.bi-eye-slash]="visible()"></i>
      </button>
      <button type="button" class="btn btn-glass" (click)="generate()"><i class="bi bi-magic me-1"></i> Generate</button>
    </div>
    <div class="d-flex align-items-center gap-2 mt-2">
      <div class="meter flex-grow-1" [attr.data-score]="strength().score">
        <span></span><span></span><span></span><span></span>
      </div>
      <span class="small text-body-secondary meter-label">{{ strength().label }}</span>
      @if (value()) {
        <app-copy-button [value]="value()" label="Copy password" [small]="true" />
      }
    </div>
    @if (touched() && problem(); as message) {
      <div class="small text-danger mt-1">{{ message }}</div>
    }
  `,
  styleUrl: './password-field.scss',
})
export class PasswordField {
  readonly value = model('');
  readonly inputId = input('password');

  protected readonly visible = signal(false);
  protected readonly touched = signal(false);
  protected readonly strength = computed(() => passwordStrength(this.value()));
  protected readonly problem = computed(() => passwordProblem(this.value()));

  protected generate(): void {
    this.value.set(generatePassword());
    this.visible.set(true);
    this.touched.set(true);
  }
}
