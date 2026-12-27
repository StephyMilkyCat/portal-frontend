import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { PwaService } from './core/pwa/pwa.service';
import { Toaster } from './shared/toaster';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Toaster],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="aurora" aria-hidden="true">
      <div class="aurora-blob"></div>
      <div class="aurora-grid"></div>
      <div class="aurora-noise"></div>
    </div>

    @if (pwa.updateReady()) {
      <div class="update-banner glass-strong rise-in" role="status">
        <i class="bi bi-stars text-gradient fs-5"></i>
        <span>A new version of Portal is ready.</span>
        <button type="button" class="btn btn-sm btn-gradient" (click)="pwa.applyUpdate()">Reload</button>
      </div>
    }

    <router-outlet />
    <app-toaster />
  `,
  styleUrl: './app.scss',
})
export class App {
  protected readonly pwa = inject(PwaService);
}
