import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NgbDropdownModule, NgbModal, NgbTooltip } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { ConfirmService } from '../core/ui/confirm.service';
import { ToastService } from '../core/ui/toast.service';
import { DateTimePipe } from '../shared/date-time.pipe';
import { RelativeTimePipe } from '../shared/relative-time.pipe';
import { EmailGroupModal } from './email-group-modal';
import { EmailRecipientsApi } from './email-recipients-api';
import { EmailRecipientGroup, RECIPIENT_FIELDS, recipientTotal } from './email-recipients.models';

/** The email recipient groups (administrators only): create, rename and delete them; open one for its addresses. */
@Component({
  selector: 'app-email-groups-page',
  imports: [FormsModule, NgbDropdownModule, NgbTooltip, DateTimePipe, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './email-groups-page.html',
  styleUrl: './email-recipients.scss',
})
export class EmailGroupsPage {
  private readonly api = inject(EmailRecipientsApi);
  private readonly router = inject(Router);
  private readonly modal = inject(NgbModal);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);

  protected readonly fields = RECIPIENT_FIELDS;
  protected readonly groups = signal<EmailRecipientGroup[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly busy = signal<ReadonlySet<string>>(new Set());

  protected readonly visible = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.groups().filter(
      (group) => !query || group.name.toLowerCase().includes(query) || (group.description ?? '').toLowerCase().includes(query),
    );
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.groups.set(await this.api.list());
    } catch (error) {
      this.error.set(ApiError.from(error).message);
    } finally {
      this.loading.set(false);
    }
  }

  protected open(group: EmailRecipientGroup): void {
    void this.router.navigate(['/admin/email-recipients', group.id]);
  }

  /** A new group opens straight away, to add its addresses. */
  protected async create(): Promise<void> {
    const ref = this.modal.open(EmailGroupModal, { centered: true });
    try {
      const group = (await ref.result) as EmailRecipientGroup;
      this.toasts.success('Group created', `Add the addresses of ${group.name}.`);
      this.open(group);
    } catch {
      // dismissed
    }
  }

  protected async edit(group: EmailRecipientGroup): Promise<void> {
    const ref = this.modal.open(EmailGroupModal, { centered: true });
    (ref.componentInstance as EmailGroupModal).init(group);
    try {
      const saved = (await ref.result) as EmailRecipientGroup;
      this.groups.update((groups) =>
        groups.map((item) => (item.id === saved.id ? { ...item, ...pick(saved) } : item)).sort((a, b) => a.name.localeCompare(b.name)),
      );
      this.toasts.success('Group saved', `${saved.name} was updated.`);
    } catch {
      // dismissed
    }
  }

  protected async remove(group: EmailRecipientGroup): Promise<void> {
    const total = recipientTotal(group);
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
    this.markBusy(group.id, true);
    try {
      await this.api.delete(group.id);
      this.groups.update((groups) => groups.filter((item) => item.id !== group.id));
      this.toasts.success('Group deleted', `${group.name} was removed.`);
    } catch (error) {
      this.toasts.error('Delete failed', ApiError.from(error).message);
    } finally {
      this.markBusy(group.id, false);
    }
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

/** The list fields of a group the API sent with its addresses. */
function pick(group: EmailRecipientGroup): EmailRecipientGroup {
  const { id, name, description, recipientCounts, createdAtUtc, updatedAtUtc } = group;
  return { id, name, description, recipientCounts, createdAtUtc, updatedAtUtc };
}
