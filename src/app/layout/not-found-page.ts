import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { BrandLogo } from '../shared/brand-logo';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink, BrandLogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="min-vh-100 d-grid place-items-center p-4 text-center">
      <div class="rise-in">
        <app-brand-logo [size]="72" />
        <div class="display-1 display-title text-gradient mt-4">404</div>
        <p class="lead text-body-secondary mb-4">This page drifted out of reach.</p>
        <a routerLink="/" class="btn btn-gradient px-4"><i class="bi bi-house me-2"></i>Back home</a>
      </div>
    </main>
  `,
})
export class NotFoundPage {}
