import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgbTooltip } from '@ng-bootstrap/ng-bootstrap';

import { VaultLock } from './vault-lock';

/**
 * Shown on every page while the vault is unlocked: the time left, counting down, and a button that
 * locks the vault at once. The bar along the bottom shrinks with the time left.
 */
@Component({
  selector: 'app-vault-lock-indicator',
  imports: [NgbTooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (vault.unlocked()) {
      <button
        type="button"
        class="unlock-pill"
        ngbTooltip="Lock the vault now"
        [attr.aria-label]="'Vault unlocked, ' + vault.countdown() + ' left. Lock it now'"
        [style.--left]="vault.fractionLeft()"
        (click)="vault.lock()"
      >
        <i class="bi bi-unlock-fill"></i>
        <span class="tabular-nums">{{ vault.countdown() }}</span>
        <span class="action"><i class="bi bi-lock me-1"></i>Lock</span>
      </button>
    }
  `,
  styleUrl: './vault-lock-indicator.scss',
})
export class VaultLockIndicator {
  protected readonly vault = inject(VaultLock);
}
