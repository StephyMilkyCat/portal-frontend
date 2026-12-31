import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgbModal, NgbTooltip } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { ConfirmService } from '../core/ui/confirm.service';
import { ToastService } from '../core/ui/toast.service';
import { DateTimePipe } from '../shared/date-time.pipe';
import { RelativeTimePipe } from '../shared/relative-time.pipe';
import { EmailGroupModal } from './email-group-modal';
import { EmailRecipientModal } from './email-recipient-modal';
import { EmailRecipientsApi } from './email-recipients-api';
import {
  EmailRecipient,
  EmailRecipientGroupDetail,
  RECIPIENT_FIELDS,
  RecipientField,
} from './email-recipients.models';

const FIELD_ORDER: Record<RecipientField, number> = { to: 0, cc: 1, bcc: 2 };

/** One email recipient group (administrators only): its name and description, and its To, Cc and Bcc addresses. */
@Component({
  selector: 'app-email-group-page',
  imports: [FormsModule, RouterLink, NgbTooltip, DateTimePipe, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './email-group-page.html',
  styleUrl: './email-recipients.scss',
})
export class EmailGroupPage {
  private readonly api = inject(EmailRecipientsApi);
  private readonly router = inject(Router);
  private readonly modal = inject(NgbModal);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);

  /** The route's :id. */
  readonly id = input.required<string>();

  protected readonly fields = RECIPIENT_FIELDS;
  protected readonly group = signal<EmailRecipientGroupDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly query = signal('');
  protected readonly filter = signal<RecipientField | 'all'>('all');
  protected readonly busy = signal<ReadonlySet<string>>(new Set());

  protected readonly visible = computed(() => {
    const query = this.query().trim().toLowerCase();
    const filter = this.filter();
    return (this.group()?.individuals ?? []).filter(
      (recipient) =>
        (filter === 'all' || recipient.field === filter) &&
        (!query || recipient.email.toLowerCase().includes(query) || (recipient.name ?? '').toLowerCase().includes(query)),
    );
  });

  constructor() {
    effect(() => {
      this.id();
      untracked(() => void this.load());
    });
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.group.set(await this.api.get(this.id()));
    } catch (error) {
      this.error.set(ApiError.from(error));
    } finally {
      this.loading.set(false);
    }
  }

  protected label(recipient: EmailRecipient): string {
    return RECIPIENT_FIELDS.find((field) => field.id === recipient.field)?.label ?? recipient.field;
  }

  protected badge(recipient: EmailRecipient): string {
    return RECIPIENT_FIELDS.find((field) => field.id === recipient.field)?.badge ?? 'badge-soft-secondary';
  }

  protected async edit(): Promise<void> {
    const group = this.group();
    if (!group) return;
    const ref = this.modal.open(EmailGroupModal, { centered: true });
    (ref.componentInstance as EmailGroupModal).init(group);
    try {
      this.group.set((await ref.result) as EmailRecipientGroupDetail);
      this.toasts.success('Group saved', `${this.group()?.name} was updated.`);
    } catch {
      // dismissed
    }
  }

  protected async remove(): Promise<void> {
    const group = this.group();
    if (!group) return;
    const total = group.individuals.length;
    const ok = await this.confirm.confirm({
      title: `Delete ${group.name}?`,
      message: total
        ? `Its ${total} address${total === 1 ? '' : 'es'} ${total === 1 ? 'is' : 'are'} deleted with it, for good.`
        : 'The group has no addresses. It is deleted for good.',
      confirmLabel: 'Delete group',
      icon: 'bi-trash3',
      danger: true,
    });
    if (!ok) return;
    try {
      await this.api.delete(group.id);
      this.toasts.success('Group deleted', `${group.name} was removed.`);
      await this.router.navigate(['/admin/email-recipients'], { replaceUrl: true });
    } catch (error) {
      this.toasts.error('Delete failed', ApiError.from(error).message);
    }
  }

  protected async add(): Promise<void> {
    const group = this.group();
    if (!group) return;
    const ref = this.modal.open(EmailRecipientModal, { centered: true });
    (ref.componentInstance as EmailRecipientModal).init(group);
    try {
      const recipient = (await ref.result) as EmailRecipient;
      this.setRecipients((recipients) => [...recipients, recipient]);
      this.toasts.success('Address added', `${recipient.email} receives the group's mail as ${this.label(recipient)}.`);
    } catch {
      // dismissed
    }
  }

  protected async editRecipient(recipient: EmailRecipient): Promise<void> {
    const group = this.group();
    if (!group) return;
    const ref = this.modal.open(EmailRecipientModal, { centered: true });
    (ref.componentInstance as EmailRecipientModal).init(group, recipient);
    try {
      const saved = (await ref.result) as EmailRecipient;
      this.setRecipients((recipients) => recipients.map((item) => (item.id === saved.id ? saved : item)));
      this.toasts.success('Address saved', `${saved.email} was updated.`);
    } catch {
      // dismissed
    }
  }

  protected async removeRecipient(recipient: EmailRecipient): Promise<void> {
    const group = this.group();
    if (!group) return;
    const ok = await this.confirm.confirm({
      title: `Remove ${recipient.email}?`,
      message: `It no longer receives the mail of ${group.name}.`,
      confirmLabel: 'Remove',
      icon: 'bi-person-dash',
      danger: true,
    });
    if (!ok) return;
    this.markBusy(recipient.id, true);
    try {
      await this.api.removeRecipient(group.id, recipient.id);
      this.setRecipients((recipients) => recipients.filter((item) => item.id !== recipient.id));
      this.toasts.success('Address removed', `${recipient.email} was removed from ${group.name}.`);
    } catch (error) {
      this.toasts.error('Remove failed', ApiError.from(error).message);
    } finally {
      this.markBusy(recipient.id, false);
    }
  }

  /** Changes the addresses here as the API did, keeping its order (to, cc, bcc; by address) and the counts. */
  private setRecipients(change: (recipients: EmailRecipient[]) => EmailRecipient[]): void {
    this.group.update((group) => {
      if (!group) return group;
      const individuals = change(group.individuals).sort(
        (a, b) => FIELD_ORDER[a.field] - FIELD_ORDER[b.field] || a.email.toLowerCase().localeCompare(b.email.toLowerCase()),
      );
      const counts = { to: 0, cc: 0, bcc: 0 };
      for (const recipient of individuals) counts[recipient.field]++;
      return { ...group, individuals, recipientCounts: counts };
    });
  }

  private markBusy(id: string, busy: boolean): void {
    this.busy.update((set) => {
      const next = new Set(set);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }
}
