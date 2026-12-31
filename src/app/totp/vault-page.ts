import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { ApiError } from '../core/api/api-error';
import { Avatar } from '../shared/avatar';
import { DateTimePipe } from '../shared/date-time.pipe';
import { MarkdownTextPipe } from '../shared/markdown';
import { RelativeTimePipe } from '../shared/relative-time.pipe';
import { TotpApi } from './totp-api';
import { TotpSummary, displayIssuer } from './totp.models';

type Filter = 'all' | 'totp' | 'hotp' | 'codes';
type Sort = 'name' | 'recent';

/** GET /totp: the caller's secrets, without secret values. */
@Component({
  selector: 'app-vault-page',
  imports: [FormsModule, RouterLink, Avatar, DateTimePipe, MarkdownTextPipe, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vault-page.html',
  styleUrl: './vault-page.scss',
})
export class VaultPage {
  private readonly api = inject(TotpApi);
  private readonly router = inject(Router);

  protected readonly secrets = signal<TotpSummary[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly filter = signal<Filter>('all');
  protected readonly sort = signal<Sort>('name');

  protected readonly displayIssuer = displayIssuer;
  protected readonly skeletons = [0, 1, 2, 3, 4, 5];

  protected readonly stats = computed(() => {
    const secrets = this.secrets();
    return {
      total: secrets.length,
      totp: secrets.filter((secret) => secret.type === 'totp').length,
      hotp: secrets.filter((secret) => secret.type === 'hotp').length,
      codesUnused: secrets.reduce((sum, secret) => sum + secret.recoveryCodesUnused, 0),
      codesTotal: secrets.reduce((sum, secret) => sum + secret.recoveryCodesTotal, 0),
    };
  });

  protected readonly visible = computed(() => {
    const query = this.query().trim().toLowerCase();
    const filter = this.filter();
    const list = this.secrets().filter((secret) => {
      if (filter === 'totp' || filter === 'hotp') {
        if (secret.type !== filter) return false;
      } else if (filter === 'codes' && secret.recoveryCodesTotal === 0) {
        return false;
      }
      if (!query) return true;
      return [secret.issuer, secret.labelIssuer, secret.accountName, secret.description].some((value) => value?.toLowerCase().includes(query));
    });
    // The API sorts by issuer, then account name; "recent" sorts by last change.
    return this.sort() === 'recent'
      ? [...list].sort((a, b) => b.updatedAtUtc.localeCompare(a.updatedAtUtc))
      : list;
  });

  protected readonly filters: { id: Filter; label: string; icon: string }[] = [
    { id: 'all', label: 'All', icon: 'bi-grid' },
    { id: 'totp', label: 'TOTP', icon: 'bi-clock-history' },
    { id: 'hotp', label: 'HOTP', icon: 'bi-123' },
    { id: 'codes', label: 'With recovery codes', icon: 'bi-life-preserver' },
  ];

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.secrets.set(await this.api.list());
    } catch (error) {
      this.error.set(ApiError.from(error).message);
    } finally {
      this.loading.set(false);
    }
  }

  protected open(secret: TotpSummary): void {
    void this.router.navigate(['/vault', secret.id]);
  }

  protected codesPercent(secret: TotpSummary): number {
    return secret.recoveryCodesTotal ? (secret.recoveryCodesUnused / secret.recoveryCodesTotal) * 100 : 0;
  }
}
