import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  icon?: string;
  danger?: boolean;
  /** When set, the user must type this text before the action is enabled. */
  typeToConfirm?: string;
}

@Component({
  selector: 'app-confirm-dialog',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let o = options();
    <div class="modal-body p-4 p-md-5 text-center">
      <div class="icon-tile mx-auto mb-4" [class.tone-rose]="o.danger">
        <i class="bi" [class]="o.icon ?? (o.danger ? 'bi-exclamation-triangle' : 'bi-question-lg')"></i>
      </div>
      <h4 class="mb-2">{{ o.title }}</h4>
      <p class="text-body-secondary mb-0">{{ o.message }}</p>
      @if (o.typeToConfirm) {
        <div class="mt-4 text-start">
          <label class="form-label small text-body-secondary" for="confirm-text">
            Type <strong class="font-mono text-body">{{ o.typeToConfirm }}</strong> to confirm
          </label>
          <input id="confirm-text" class="form-control font-mono" autocomplete="off" [(ngModel)]="typed" />
        </div>
      }
    </div>
    <div class="modal-footer border-0 px-4 pb-4 pt-0 justify-content-center gap-2">
      <button type="button" class="btn btn-glass px-4" (click)="modal.dismiss()">Cancel</button>
      <button
        type="button"
        class="btn px-4"
        [class.btn-danger]="o.danger"
        [class.btn-gradient]="!o.danger"
        [disabled]="!canConfirm()"
        (click)="modal.close(true)"
      >
        {{ o.confirmLabel ?? 'Confirm' }}
      </button>
    </div>
  `,
})
export class ConfirmDialog {
  protected readonly modal = inject(NgbActiveModal);
  readonly options = signal<ConfirmOptions>({ title: '', message: '' });
  protected readonly typedText = signal('');
  protected readonly canConfirm = computed(() => {
    const expected = this.options().typeToConfirm;
    return !expected || this.typedText().trim() === expected;
  });

  protected get typed(): string {
    return this.typedText();
  }

  protected set typed(value: string) {
    this.typedText.set(value);
  }
}
