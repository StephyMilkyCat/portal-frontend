import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NgbTooltip } from '@ng-bootstrap/ng-bootstrap';

import { ToastService } from '../core/ui/toast.service';

/** Copies a value to the clipboard and confirms with a check mark. */
@Component({
  selector: 'app-copy-button',
  imports: [NgbTooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="btn btn-glass btn-icon"
      [class.btn-sm]="small()"
      [class.copied]="copied()"
      [ngbTooltip]="copied() ? 'Copied!' : label()"
      [attr.aria-label]="label()"
      (click)="copy($event)"
    >
      <i class="bi" [class.bi-clipboard]="!copied()" [class.bi-check2]="copied()"></i>
    </button>
  `,
  styleUrl: './copy-button.scss',
})
export class CopyButton {
  private readonly toasts = inject(ToastService);

  readonly value = input.required<string>();
  readonly label = input('Copy');
  readonly small = input(false);
  protected readonly copied = signal(false);

  protected async copy(event: Event): Promise<void> {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(this.value());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1600);
    } catch {
      this.toasts.error('Copy failed', 'The browser did not allow access to the clipboard.');
    }
  }
}
