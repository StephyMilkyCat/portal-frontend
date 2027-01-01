import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';

import { EmailRecipientsApi } from '../admin/email-recipients-api';
import {
  EmailRecipient,
  EmailRecipientGroup,
  EmailRecipientGroupDetail,
  RECIPIENT_FIELDS,
  RecipientField,
  formatRecipient,
  parseRecipient,
} from '../admin/email-recipients.models';
import { ApiError } from '../core/api/api-error';
import { AddressChips } from '../shared/address-chips';
import { RecipientGroupPicker } from './recipient-group-picker';
import { RefuelEmailRequest } from './refuel.models';

/** The sender of every refuel mail (RefuelMailer::FROM in the API). */
export const REFUEL_MAIL_FROM = '"Stephy Wong (Fuel)" <fuel@stephy.cat>';

type Addresses = Record<RecipientField, string[]>;

/** An ad-hoc group: its address chips, and what is still being typed in each field. */
interface AdhocGroup {
  key: number;
  addresses: Addresses;
  drafts: Record<RecipientField, string>;
}

/**
 * The add-refuel page's Email section (administrators only): whether to mail the refuel's report once it
 * is saved, to which saved recipient groups (picked in a dialog, however many there are, and each
 * previewed here with its addresses) and to which ad-hoc groups typed for this refuel (not stored).
 * Every group gets its own mail. The page reads `request` and `problem`, and sends the request once the
 * refuel is saved.
 */
@Component({
  selector: 'app-refuel-email',
  imports: [AddressChips],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './refuel-email.html',
  styleUrl: './refuel-email.scss',
})
export class RefuelEmail {
  private readonly api = inject(EmailRecipientsApi);
  private readonly modal = inject(NgbModal);

  /** Show the problem: once Save was pressed. */
  readonly showProblem = input(false);

  protected readonly fields = RECIPIENT_FIELDS;
  protected readonly from = REFUEL_MAIL_FROM;
  protected readonly enabled = signal(false);
  /** The saved groups picked, in the dialog's order. */
  protected readonly groups = signal<readonly EmailRecipientGroup[]>([]);
  private readonly selected = computed(() => this.groups().map((group) => group.id));
  /** The selected groups' addresses, by group id, once loaded; an error message when they could not be. */
  protected readonly details = signal<ReadonlyMap<string, EmailRecipientGroupDetail | string>>(new Map());
  protected readonly adhoc = signal<readonly AdhocGroup[]>([]);
  private nextKey = 1;

  /**
   * Every ad-hoc group's recipients, as a mail header writes them ("First Last" <a@example.com>), with a
   * valid draft counted in (Save sends what is typed) unless its address is a chip already.
   */
  private readonly adhocAddresses = computed(() =>
    this.adhoc().map((group) => {
      const addresses = {} as Addresses;
      for (const { id } of RECIPIENT_FIELDS) {
        const draft = parseRecipient(group.drafts[id]);
        const chips = new Set(group.addresses[id].map((chip) => parseRecipient(chip)?.email.toLowerCase()));
        addresses[id] = draft && !chips.has(draft.email.toLowerCase()) ? [...group.addresses[id], formatRecipient(draft)] : group.addresses[id];
      }
      return addresses;
    }),
  );

  /** How many mails Save sends: one per group. */
  readonly mailCount = computed(() => (this.enabled() ? this.selected().length + this.adhoc().length : 0));

  /** Null when the report is not to be mailed. */
  readonly request = computed<RefuelEmailRequest | null>(() =>
    this.enabled() ? { groupIds: [...this.selected()], adhocGroups: this.adhocAddresses() } : null,
  );

  /** Why Save cannot mail the report as set; null when it can, or when it is not to be mailed. */
  readonly problem = computed(() => {
    if (!this.enabled()) return null;
    if (!this.mailCount()) return 'Choose a recipient group, or add an ad-hoc group.';
    for (const [index, group] of this.adhoc().entries()) {
      for (const { id, label } of RECIPIENT_FIELDS) {
        const draft = group.drafts[id].trim();
        if (draft && !parseRecipient(draft)) {
          return `Ad-hoc group ${index + 1}, ${label}: “${draft}” is not an email address, or "First Last" <address>.`;
        }
      }
      const addresses = this.adhocAddresses()[index];
      if (!addresses.to.length && !addresses.cc.length && !addresses.bcc.length) return `Ad-hoc group ${index + 1} needs at least one address.`;
    }
    return null;
  });

  protected setEnabled(enabled: boolean): void {
    this.enabled.set(enabled);
  }

  /** Opens the dialog of every group; the groups picked there replace the ones here. */
  protected async choose(): Promise<void> {
    const ref = this.modal.open(RecipientGroupPicker, { centered: true, scrollable: true });
    (ref.componentInstance as RecipientGroupPicker).init(this.selected());
    try {
      const groups = (await ref.result) as EmailRecipientGroup[];
      this.groups.set(groups);
      for (const group of groups) if (!this.detail(group.id)) void this.loadDetail(group.id);
    } catch {
      // dismissed: the choice stays as it was
    }
  }

  protected removeGroup(id: string): void {
    this.groups.update((groups) => groups.filter((group) => group.id !== id));
  }

  protected async loadDetail(id: string): Promise<void> {
    this.setDetail(id, undefined);
    try {
      this.setDetail(id, await this.api.get(id));
    } catch (error) {
      this.setDetail(id, ApiError.from(error).message);
    }
  }

  protected detail(id: string): EmailRecipientGroupDetail | null {
    const detail = this.details().get(id);
    return typeof detail === 'object' ? detail : null;
  }

  protected detailError(id: string): string | null {
    const detail = this.details().get(id);
    return typeof detail === 'string' ? detail : null;
  }

  protected members(detail: EmailRecipientGroupDetail, field: RecipientField): EmailRecipient[] {
    return detail.individuals.filter((individual) => individual.field === field);
  }

  protected addAdhoc(): void {
    const empty = (): Record<RecipientField, never[]> => ({ to: [], cc: [], bcc: [] });
    this.adhoc.update((groups) => [...groups, { key: this.nextKey++, addresses: empty(), drafts: { to: '', cc: '', bcc: '' } }]);
  }

  protected removeAdhoc(key: number): void {
    this.adhoc.update((groups) => groups.filter((group) => group.key !== key));
  }

  protected setAddresses(key: number, field: RecipientField, addresses: string[]): void {
    this.updateAdhoc(key, (group) => ({ ...group, addresses: { ...group.addresses, [field]: addresses } }));
  }

  protected setDraft(key: number, field: RecipientField, draft: string): void {
    this.updateAdhoc(key, (group) => ({ ...group, drafts: { ...group.drafts, [field]: draft } }));
  }

  private updateAdhoc(key: number, change: (group: AdhocGroup) => AdhocGroup): void {
    this.adhoc.update((groups) => groups.map((group) => (group.key === key ? change(group) : group)));
  }

  private setDetail(id: string, detail: EmailRecipientGroupDetail | string | undefined): void {
    this.details.update((details) => {
      const next = new Map(details);
      if (detail === undefined) next.delete(id);
      else next.set(id, detail);
      return next;
    });
  }
}
