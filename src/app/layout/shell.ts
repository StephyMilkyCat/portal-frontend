import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, TemplateRef, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NgbDropdownModule, NgbOffcanvas } from '@ng-bootstrap/ng-bootstrap';

import { roleLabel } from '../core/auth/auth.models';
import { AuthService } from '../core/auth/auth.service';
import { PwaService } from '../core/pwa/pwa.service';
import { TimeZoneService } from '../core/time/time-zone.service';
import { Avatar } from '../shared/avatar';
import { BrandLogo } from '../shared/brand-logo';
import { VaultLock } from '../totp/vault-lock';
import { VaultLockIndicator } from '../totp/vault-lock-indicator';
import { PageTrail } from './page-trail';
import { PullToRefresh } from './pull-to-refresh';

/**
 * The signed-in layout: sidebar navigation and the page. On phones, a top bar instead (back, the menu as an
 * off-canvas panel, pull to reload) and the page's breadcrumbs above it.
 */
@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    NgTemplateOutlet,
    NgbDropdownModule,
    Avatar,
    BrandLogo,
    VaultLockIndicator,
    PullToRefresh,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly pwa = inject(PwaService);
  protected readonly zones = inject(TimeZoneService);
  protected readonly vault = inject(VaultLock);
  protected readonly trail = inject(PageTrail);
  private readonly offcanvas = inject(NgbOffcanvas);
  protected readonly roleLabel = roleLabel;

  constructor() {
    // The remembered profile shows at once; this brings it up to date (role, names, time zone).
    this.auth.loadProfileOnce();
  }

  protected openMenu(content: TemplateRef<unknown>): void {
    this.offcanvas.open(content, { position: 'start', panelClass: 'shell-offcanvas' });
  }

  protected closeMenu(): void {
    this.offcanvas.dismiss();
  }

  protected logout(): void {
    this.closeMenu();
    void this.auth.logout();
  }
}
