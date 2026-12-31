import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

import { EmailRecipientsApi } from '../admin/email-recipients-api';
import { EmailRecipientGroup, RECIPIENT_FIELDS, recipientTotal } from '../admin/email-recipients.models';
import { ApiError } from '../core/api/api-error';

/**
 * Picks the recipient groups a refuel's report is mailed to: every group, by name, with its To, Cc and
 * Bcc counts, in a list that scrolls within the dialog (about nine rows show at once). However many
 * there are, the search (name or description), "Selected" (only the groups ticked) and the count of
 * those shown keep it manageable. A group without addresses cannot be picked. Closes with the groups
 * picked, in the list's order; the list is read again each time the dialog opens, so a group just
 * created shows up.
 */
@Component({
  selector: 'app-recipient-group-picker',
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="modal-header border-0 px-4 pt-4">
      <div>
        <div class="eyebrow mb-1">Email the report</div>
        <h2 class="modal-title h4">Choose recipient groups</h2>
      </div>
      <button type="button" class="btn-close" aria-label="Close" (click)="modal.dismiss()"></button>
    </div>
    <div class="modal-body px-4 pt-0">
      <div class="search mb-3">
        <i class="bi bi-search"></i>
        <input
          type="search"
          class="form-control"
          placeholder="Search by name or description…"
          aria-label="Search groups"
          ngbAutofocus
          [ngModel]="query()"
          (ngModelChange)="query.set($event)"
        />
      </div>

      @if (loading()) {
        @for (i of [0, 1, 2]; track i) {
          <div class="skeleton skeleton-row mb-2"></div>
        }
      } @else if (error(); as message) {
        <div class="text-center py-4">
          <p class="text-danger small">{{ message }}</p>
          <button type="button" class="btn btn-glass btn-sm" (click)="load()">Try again</button>
        </div>
      } @else if (!groups().length) {
        <p class="text-body-secondary text-center py-4 mb-0">
          No recipient groups yet. Create them in
          <a routerLink="/admin/email-recipients" (click)="modal.dismiss()">Email recipients</a>.
        </p>
      } @else {
        <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
          <span class="small text-body-secondary me-auto shown" aria-live="polite">
            {{ visible().length === groups().length ? groups().length + ' groups' : visible().length + ' of ' + groups().length + ' groups' }}
          </span>
          <div class="nav nav-pills nav-pills-glass flex-nowrap" role="group" aria-label="Show">
            <button type="button" class="nav-link py-1" [class.active]="!onlySelected()" (click)="onlySelected.set(false)">All</button>
            <button type="button" class="nav-link py-1" [class.active]="onlySelected()" (click)="onlySelected.set(true)">
              Selected <span class="ms-1 tabular-nums">{{ picked().size }}</span>
            </button>
          </div>
          @if (picked().size) {
            <button type="button" class="btn btn-link btn-sm p-0 ms-1" (click)="clear()">Clear</button>
          }
        </div>
        <div class="group-list" role="group" aria-label="Recipient groups">
          @for (group of visible(); track group.id) {
            <label class="group-row" [class.selected]="picked().has(group.id)" [class.empty]="!total(group)">
              <input
                type="checkbox"
                class="form-check-input mt-0"
                [checked]="picked().has(group.id)"
                [disabled]="!total(group)"
                (change)="toggle(group.id, $any($event.target).checked)"
              />
              <span class="min-w-0 flex-grow-1">
                <span class="fw-semibold d-block text-break">{{ group.name }}</span>
                @if (group.description) {
                  <span class="small text-body-secondary d-block text-truncate">{{ group.description }}</span>
                }
              </span>
              <span class="small text-body-secondary text-nowrap">{{ countsText(group) }}</span>
            </label>
          } @empty {
            <p class="text-body-secondary text-center py-4 mb-0">{{ onlySelected() && !picked().size ? 'No group selected yet.' : 'No groups match.' }}</p>
          }
        </div>
      }
    </div>
    <div class="modal-footer border-0 px-4 pb-4">
      <span class="small text-body-secondary me-auto">{{ picked().size }} selected</span>
      <button type="button" class="btn btn-glass" (click)="modal.dismiss()">Cancel</button>
      <button type="button" class="btn btn-gradient px-4" [disabled]="loading() || !!error()" (click)="done()">Done</button>
    </div>
  `,
  styles: `
    .group-list {
      max-height: min(55vh, 28rem);
      overflow: auto;
      margin-right: -0.5rem;
      padding-right: 0.5rem;
    }
    .group-row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.6rem 0.75rem;
      border-radius: 0.8rem;
      cursor: pointer;
    }
    .group-row + .group-row {
      margin-top: 0.25rem;
    }
    .group-row:hover {
      background: rgba(255, 255, 255, 0.04);
    }
    .group-row.selected {
      background: rgba(139, 92, 246, 0.14);
    }
    .group-row.empty {
      cursor: not-allowed;
      opacity: 0.55;
    }
    .skeleton-row {
      height: 3rem;
    }
  `,
})
export class RecipientGroupPicker {
  protected readonly modal = inject(NgbActiveModal);
  private readonly api = inject(EmailRecipientsApi);

  protected readonly groups = signal<EmailRecipientGroup[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  /** Show only the groups ticked. */
  protected readonly onlySelected = signal(false);

  protected readonly visible = computed(() => {
    const query = this.query().trim().toLowerCase();
    const picked = this.picked();
    const onlySelected = this.onlySelected();
    return this.groups().filter(
      (group) =>
        (!onlySelected || picked.has(group.id)) &&
        (!query || group.name.toLowerCase().includes(query) || (group.description ?? '').toLowerCase().includes(query)),
    );
  });

  constructor() {
    void this.load();
  }

  /** The groups already chosen, ticked when the dialog opens. */
  init(selected: readonly string[]): void {
    this.picked.set(new Set(selected));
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

  protected total(group: EmailRecipientGroup): number {
    return recipientTotal(group);
  }

  /** "2 To · 1 Cc", or "No addresses". */
  protected countsText(group: EmailRecipientGroup): string {
    const parts = RECIPIENT_FIELDS.filter(({ id }) => group.recipientCounts[id]).map(({ id, label }) => `${group.recipientCounts[id]} ${label}`);
    return parts.length ? parts.join(' · ') : 'No addresses';
  }

  protected toggle(id: string, on: boolean): void {
    this.picked.update((picked) => {
      const next = new Set(picked);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected clear(): void {
    this.picked.set(new Set());
  }

  /** The groups picked that still exist and have addresses, in the list's order. */
  protected done(): void {
    this.modal.close(this.groups().filter((group) => this.picked().has(group.id) && recipientTotal(group) > 0));
  }
}
