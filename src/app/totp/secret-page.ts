import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgbModal, NgbTooltip } from '@ng-bootstrap/ng-bootstrap';
import { QRCodeComponent } from 'angularx-qrcode';

import { ApiError } from '../core/api/api-error';
import { ConfirmService } from '../core/ui/confirm.service';
import { ToastService } from '../core/ui/toast.service';
import { Avatar } from '../shared/avatar';
import { CopyButton } from '../shared/copy-button';
import { DateTimePipe } from '../shared/date-time.pipe';
import { Markdown } from '../shared/markdown';
import { RelativeTimePipe } from '../shared/relative-time.pipe';
import { EditDescriptionModal } from './edit-description-modal';
import { LiveCode } from './live-code';
import { RecoveryCodesModal } from './recovery-codes-modal';
import { TotpApi } from './totp-api';
import { RecoveryCode, TotpReveal, TotpSecret, displayIssuer } from './totp.models';
import { UnlockVaultModal } from './unlock-vault-modal';
import { VaultLock } from './vault-lock';

/**
 * GET /totp/{id}: one secret with its live code and parameters. The QR code, URI, secret key and recovery
 * codes are shown only while the vault is unlocked (VaultLock): one password unlocks every secret for a
 * short while, counting down, until the time runs out or the user locks it. Marking, copying and
 * replacing recovery codes also need the unlock.
 */
@Component({
  selector: 'app-secret-page',
  imports: [RouterLink, DateTimePipe, NgbTooltip, QRCodeComponent, Avatar, CopyButton, LiveCode, Markdown, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './secret-page.html',
  styleUrl: './secret-page.scss',
})
export class SecretPage {
  private readonly api = inject(TotpApi);
  private readonly router = inject(Router);
  private readonly modal = inject(NgbModal);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);
  protected readonly vault = inject(VaultLock);

  /** The :id route parameter. */
  readonly id = input.required<string>();

  protected readonly secret = signal<TotpSecret | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<ApiError | null>(null);
  /** The URI and recovery codes (GET /totp/{id}/reveal) while the vault is unlocked; null otherwise. */
  protected readonly revealed = signal<TotpReveal | null>(null);
  /** True while they are being fetched. */
  protected readonly revealing = signal(false);
  /** Whether the URI and QR code include the image parameter (uriWithImage). Off by default. */
  protected readonly includeImage = signal(false);
  protected readonly revealUri = signal(false);
  protected readonly revealSecret = signal(false);
  protected readonly busyCodes = signal<ReadonlySet<string>>(new Set());

  protected readonly issuer = computed(() => {
    const secret = this.secret();
    return secret ? displayIssuer(secret) : '';
  });
  protected readonly unusedCodes = computed(() => this.revealed()?.recoveryCodes.filter((code) => !code.isUsed) ?? []);
  protected readonly codesPercent = computed(() => {
    const secret = this.secret();
    return secret?.recoveryCodesTotal ? (secret.recoveryCodesUnused / secret.recoveryCodesTotal) * 100 : 0;
  });
  /** The URI shown, copied and drawn as the QR code. */
  protected readonly uri = computed(() => {
    const revealed = this.revealed();
    if (!revealed) return '';
    return (this.includeImage() && revealed.uriWithImage) || revealed.uri;
  });
  protected readonly maskedUri = computed(() => this.uri().replace(/secret=[^&]*/i, 'secret=••••••••••••••••'));
  protected readonly groupedSecret = computed(() => (this.secret()?.secret ?? '').replace(/(.{4})(?=.)/g, '$1 '));

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
    // Fetch the URI and codes once the vault is unlocked (here or on another page), and hide them as
    // soon as it locks: the time ran out, or the user locked it.
    effect(() => {
      const unlocked = this.vault.unlocked();
      const secret = this.secret();
      untracked(() => {
        if (!unlocked) this.hide();
        else if (secret && !this.revealed() && !this.revealing()) void this.reveal(secret.id);
      });
    });
  }

  protected async load(id = this.id()): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.hide();
    // The vault may have been unlocked or locked in another tab, or before a reload.
    void this.vault.sync();
    try {
      this.secret.set(await this.api.get(id));
    } catch (error) {
      this.error.set(ApiError.from(error));
    } finally {
      this.loading.set(false);
    }
  }

  /** Asks for the password to unlock the vault; the effect above then shows this secret's URI and codes. */
  protected async unlock(): Promise<void> {
    const secret = this.secret();
    if (!secret || this.revealed()) return;
    if (this.vault.unlocked()) {
      // Already unlocked, but fetching failed: try again.
      void this.reveal(secret.id);
      return;
    }
    try {
      await this.modal.open(UnlockVaultModal, { centered: true }).result;
    } catch {
      // dismissed
    }
  }

  /** Locks the whole vault at once, on every page. */
  protected lock(): void {
    void this.vault.lock();
  }

  private async reveal(id: string): Promise<void> {
    this.revealing.set(true);
    try {
      const revealed = await this.api.reveal(id);
      // The page may have moved on to another secret, or the vault locked, in the meantime.
      if (this.secret()?.id === id && this.vault.unlocked()) this.revealed.set(revealed);
    } catch (error) {
      this.failedWhileUnlocked(error, 'Could not show the codes');
    } finally {
      this.revealing.set(false);
    }
  }

  /** A 403 means the API's window has closed (it ran out, or another tab locked it). */
  private failedWhileUnlocked(error: unknown, title: string): void {
    const apiError = ApiError.from(error);
    if (apiError.status === 403) this.vault.forget();
    this.toasts.error(title, apiError.message);
  }

  /** Hides the QR code, URI, secret key and recovery codes. */
  private hide(): void {
    this.revealed.set(null);
    this.includeImage.set(false);
    this.revealUri.set(false);
    this.revealSecret.set(false);
  }

  protected async editDescription(): Promise<void> {
    const secret = this.secret();
    if (!secret) return;
    const ref = this.modal.open(EditDescriptionModal, { centered: true });
    (ref.componentInstance as EditDescriptionModal).init(secret);
    try {
      const updated = (await ref.result) as TotpSecret;
      if (this.secret()?.id === updated.id) this.secret.set(updated);
      this.toasts.success('Description saved', `${displayIssuer(updated)} was updated.`);
    } catch {
      // dismissed
    }
  }

  protected async toggleCode(code: RecoveryCode): Promise<void> {
    const secret = this.secret();
    if (!secret || !this.revealed() || this.busyCodes().has(code.id)) return;
    const used = !code.isUsed;
    this.patchCode(code.id, { isUsed: used, usedAtUtc: used ? new Date().toISOString() : null });
    this.busyCodes.update((set) => new Set(set).add(code.id));
    try {
      const result = await this.api.setRecoveryCodeUsed(secret.id, code.id, used);
      this.patchCode(code.id, { isUsed: result.isUsed, usedAtUtc: result.usedAtUtc });
    } catch (error) {
      this.patchCode(code.id, { isUsed: code.isUsed, usedAtUtc: code.usedAtUtc });
      this.failedWhileUnlocked(error, 'Could not update the code');
    } finally {
      this.busyCodes.update((set) => {
        const next = new Set(set);
        next.delete(code.id);
        return next;
      });
    }
  }

  protected async replaceCodes(): Promise<void> {
    const secret = this.secret();
    if (!secret || !this.revealed()) return;
    const ref = this.modal.open(RecoveryCodesModal, { centered: true });
    (ref.componentInstance as RecoveryCodesModal).secretId.set(secret.id);
    try {
      const codes = (await ref.result) as RecoveryCode[];
      this.setCodes(codes);
      this.toasts.success('Recovery codes replaced', `${codes.length} new code${codes.length === 1 ? '' : 's'} stored.`);
    } catch {
      // dismissed
    }
  }

  protected async remove(): Promise<void> {
    const secret = this.secret();
    if (!secret) return;
    const confirmed = await this.confirm.confirm({
      title: `Delete ${displayIssuer(secret)}?`,
      message: 'The secret and its recovery codes are removed for good. Make sure two-factor sign-in still works for this account first.',
      confirmLabel: 'Delete secret',
      icon: 'bi-trash3',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.api.delete(secret.id);
      this.toasts.success('Secret deleted', `${displayIssuer(secret)} was removed from your vault.`);
      // In place of the deleted secret's page, so going back does not return to it.
      await this.router.navigate(['/vault'], { replaceUrl: true });
    } catch (error) {
      this.toasts.error('Delete failed', ApiError.from(error).message);
    }
  }

  protected unusedText(): string {
    return this.unusedCodes()
      .map((code) => code.code)
      .join('\n');
  }

  private patchCode(id: string, changes: Partial<RecoveryCode>): void {
    const codes = this.revealed()?.recoveryCodes;
    if (codes) this.setCodes(codes.map((code) => (code.id === id ? { ...code, ...changes } : code)));
  }

  /** Stores changed codes (while unlocked) and keeps the secret's counts, shown while locked, in step. */
  private setCodes(codes: RecoveryCode[]): void {
    this.revealed.update((revealed) => (revealed ? { ...revealed, recoveryCodes: codes } : revealed));
    this.secret.update((secret) =>
      secret ? { ...secret, recoveryCodesTotal: codes.length, recoveryCodesUnused: codes.filter((code) => !code.isUsed).length } : secret,
    );
  }
}
