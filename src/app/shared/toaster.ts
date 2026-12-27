import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgbToast } from '@ng-bootstrap/ng-bootstrap';

import { ToastService } from '../core/ui/toast.service';

@Component({
  selector: 'app-toaster',
  imports: [NgbToast],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'toast-container position-fixed bottom-0 end-0 p-3', 'aria-live': 'polite' },
  template: `
    @for (toast of toasts.toasts(); track toast.id) {
      <ngb-toast
        class="portal-toast mb-2"
        [class]="'toast-' + toast.kind"
        [autohide]="true"
        [delay]="toast.delay"
        (hidden)="toasts.dismiss(toast.id)"
      >
        <div class="d-flex gap-3 align-items-start">
          <i class="bi fs-5" [class]="toasts.icon(toast.kind)"></i>
          <div class="flex-grow-1 min-w-0">
            <div class="fw-semibold">{{ toast.title }}</div>
            @if (toast.message) {
              <div class="small text-body-secondary">{{ toast.message }}</div>
            }
          </div>
          <button type="button" class="btn-close btn-close-white small" aria-label="Close" (click)="toasts.dismiss(toast.id)"></button>
        </div>
      </ngb-toast>
    }
  `,
  styleUrl: './toaster.scss',
})
export class Toaster {
  protected readonly toasts = inject(ToastService);
}
