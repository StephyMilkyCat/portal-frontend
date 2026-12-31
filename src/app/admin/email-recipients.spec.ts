import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../core/api/api-error';
import { ConfirmService } from '../core/ui/confirm.service';
import { ToastService } from '../core/ui/toast.service';
import { EmailGroupModal } from './email-group-modal';
import { EmailGroupPage } from './email-group-page';
import { EmailGroupsPage } from './email-groups-page';
import { EmailRecipientModal } from './email-recipient-modal';
import { EmailRecipientsApi } from './email-recipients-api';
import { EmailRecipient, EmailRecipientGroup, EmailRecipientGroupDetail } from './email-recipients.models';

const TIME = '2026-12-31T00:00:00Z';

function group(id: string, name: string, counts = { to: 0, cc: 0, bcc: 0 }, description: string | null = null): EmailRecipientGroup {
  return { id, name, description, recipientCounts: counts, createdAtUtc: TIME, updatedAtUtc: TIME };
}

function recipient(id: string, email: string, field: EmailRecipient['field'], name: string | null = null): EmailRecipient {
  return { id, groupId: 'g1', name, email, field, createdAtUtc: TIME, updatedAtUtc: TIME };
}

const DETAIL: EmailRecipientGroupDetail = {
  ...group('g1', 'Fuel reports', { to: 2, cc: 1, bcc: 0 }, 'Monthly report'),
  individuals: [
    recipient('r1', 'alice@example.test', 'to', 'Alice'),
    recipient('r2', 'stephy@example.test', 'to', 'Stephy Wong'),
    recipient('r3', 'copy@example.test', 'cc'),
  ],
};

/** Lets effects, the mocked API calls and change detection all finish. */
async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

/** The API, the dialogs (each closes with `modalResult`), the confirmation and the toasts, mocked. */
function setUp(api: Partial<Record<keyof EmailRecipientsApi, unknown>>, modalResult?: unknown, confirmed = true) {
  const init = vi.fn();
  const modal = {
    open: vi.fn(() => ({
      componentInstance: { init },
      result: modalResult === undefined ? Promise.reject(new Error('dismissed')) : Promise.resolve(modalResult),
    })),
  };
  const confirm = { confirm: vi.fn(async () => confirmed) };
  const toasts = { success: vi.fn(), error: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: EmailRecipientsApi, useValue: api },
      { provide: NgbModal, useValue: modal },
      { provide: ConfirmService, useValue: confirm },
      { provide: ToastService, useValue: toasts },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  return { modal, init, confirm, toasts, navigate };
}

/** Each row's cells, as their pieces of text joined with spaces. */
function rows(page: HTMLElement): string[][] {
  return [...page.querySelectorAll('tbody tr')].map((row) => [...row.querySelectorAll('td')].map(words));
}

function words(element: Element): string {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const pieces: string[] = [];
  while (walker.nextNode()) pieces.push(walker.currentNode.textContent ?? '');
  return pieces.join(' ').replace(/\s+/g, ' ').trim();
}

describe('email recipient groups page', () => {
  it('lists the groups with their counts, and searches them', async () => {
    setUp({ list: vi.fn(async () => [group('g1', 'Fuel reports', { to: 2, cc: 1, bcc: 0 }, 'Monthly'), group('g2', 'Alerts')]) });
    const fixture = TestBed.createComponent(EmailGroupsPage);
    await settle(fixture);
    const page = fixture.nativeElement as HTMLElement;

    expect(rows(page).map((cells) => cells.slice(0, 4))).toEqual([
      ['Fuel reports Monthly', '2', '1', '0'],
      ['Alerts', '0', '0', '0'],
    ]);

    const search = page.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'month';
    search.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(rows(page).map((cells) => cells[0])).toEqual(['Fuel reports Monthly']);
  });

  it('opens a new group straight away, to add its addresses', async () => {
    const created = { ...group('g9', 'New'), individuals: [] };
    const { modal, navigate } = setUp({ list: vi.fn(async () => []) }, created);
    const fixture = TestBed.createComponent(EmailGroupsPage);
    await settle(fixture);
    const page = fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain('No recipient groups yet');
    page.querySelector<HTMLButtonElement>('.page-header button')!.click();
    await settle(fixture);

    expect(modal.open).toHaveBeenCalledWith(EmailGroupModal, expect.anything());
    expect(navigate).toHaveBeenCalledWith(['/admin/email-recipients', 'g9']);
  });

  it('deletes a group once confirmed, saying its addresses go with it', async () => {
    const api = { list: vi.fn(async () => [group('g1', 'Fuel reports', { to: 2, cc: 1, bcc: 0 })]), delete: vi.fn(async () => undefined) };
    const { confirm } = setUp(api);
    const fixture = TestBed.createComponent(EmailGroupsPage);
    await settle(fixture);
    const page = fixture.nativeElement as HTMLElement;

    [...page.querySelectorAll<HTMLButtonElement>('[ngbDropdownItem]')].find((item) => item.textContent?.includes('Delete'))!.click();
    await settle(fixture);

    expect(confirm.confirm).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('Its 3 addresses') }));
    expect(api.delete).toHaveBeenCalledWith('g1');
    expect(rows(page)).toEqual([]);
  });
});

describe('email recipient group page', () => {
  async function open(api: Partial<Record<keyof EmailRecipientsApi, unknown>>, modalResult?: unknown, confirmed = true) {
    const mocks = setUp({ get: vi.fn(async () => structuredClone(DETAIL)), ...api }, modalResult, confirmed);
    const fixture = TestBed.createComponent(EmailGroupPage);
    fixture.componentRef.setInput('id', 'g1');
    await settle(fixture);
    return { ...mocks, fixture, page: fixture.nativeElement as HTMLElement };
  }

  const recipients = (page: HTMLElement) => rows(page).map((cells) => cells.slice(0, 2).join(' | '));

  it('shows the addresses by field, and filters them', async () => {
    const { fixture, page } = await open({});

    expect(page.querySelector('h1')?.textContent).toBe('Fuel reports');
    expect(recipients(page)).toEqual([
      'To | Alice alice@example.test',
      'To | Stephy Wong stephy@example.test',
      'Cc | copy@example.test',
    ]);

    [...page.querySelectorAll<HTMLButtonElement>('.nav-link')].find((button) => button.textContent?.trim().startsWith('Cc'))!.click();
    await settle(fixture);
    expect(recipients(page)).toEqual(['Cc | copy@example.test']);
  });

  it('adds an address in its place, and counts it', async () => {
    const added = recipient('r4', 'boss@example.test', 'to');
    const { fixture, page, modal, init } = await open({}, added);

    button(page, 'Add address').click();
    await settle(fixture);

    expect(modal.open).toHaveBeenCalledWith(EmailRecipientModal, expect.anything());
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ id: 'g1', name: 'Fuel reports' }));
    expect(recipients(page)).toEqual([
      'To | Alice alice@example.test',
      'To | boss@example.test',
      'To | Stephy Wong stephy@example.test',
      'Cc | copy@example.test',
    ]);
    expect(button(page, 'To').textContent).toContain('3');
  });

  it('removes an address once confirmed', async () => {
    const removeRecipient = vi.fn(async () => undefined);
    const { fixture, page, confirm } = await open({ removeRecipient });

    page.querySelector<HTMLButtonElement>('button[aria-label="Remove copy@example.test"]')!.click();
    await settle(fixture);

    expect(confirm.confirm).toHaveBeenCalled();
    expect(removeRecipient).toHaveBeenCalledWith('g1', 'r3');
    expect(recipients(page)).not.toContain('Cc | copy@example.test');
    expect(button(page, 'Cc').textContent).toContain('0');
  });

  it('deletes the group and goes back to the list', async () => {
    const remove = vi.fn(async () => undefined);
    const { fixture, page, navigate } = await open({ delete: remove });

    button(page, 'Delete').click();
    await settle(fixture);

    expect(remove).toHaveBeenCalledWith('g1');
    expect(navigate).toHaveBeenCalledWith(['/admin/email-recipients'], { replaceUrl: true });
  });

  it('says when the group does not exist', async () => {
    const { page } = await open({ get: vi.fn(async () => Promise.reject(new ApiError(404, { title: 'Not Found' }))) });

    expect(page.textContent).toContain('This group does not exist');
    expect(page.querySelector('table')).toBeNull();
  });
});

describe('email recipient dialog', () => {
  async function dialog(addRecipient: (...args: unknown[]) => Promise<unknown>) {
    const active = { close: vi.fn(), dismiss: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: NgbActiveModal, useValue: active },
        { provide: EmailRecipientsApi, useValue: { addRecipient } },
      ],
    });
    const fixture = TestBed.createComponent(EmailRecipientModal);
    fixture.componentInstance.init({ id: 'g1', name: 'Fuel reports' });
    await settle(fixture);
    const element = fixture.nativeElement as HTMLElement;
    const type = async (selector: string, value: string) => {
      const field = element.querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await settle(fixture);
    };
    const submit = element.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    return { fixture, element, active, type, submit };
  }

  it('takes a plain address only, then sends it squished, with its field', async () => {
    const saved = recipient('r9', 'stephy@example.test', 'cc', 'Stephy Wong');
    const addRecipient = vi.fn(async () => saved);
    const { fixture, element, active, type, submit } = await dialog(addRecipient);

    await type('#recipient-email', 'Stephy <stephy@example.test>');
    expect(submit.disabled).toBe(true);
    expect(element.querySelector('.invalid-feedback')?.textContent).toContain('without a name or brackets');

    await type('#recipient-email', ' stephy@example.test ');
    await type('#recipient-name', '  Stephy   Wong ');
    element.querySelector<HTMLInputElement>('#recipient-field-cc')!.click();
    await settle(fixture);
    expect(submit.disabled).toBe(false);
    submit.click();
    await settle(fixture);

    expect(addRecipient).toHaveBeenCalledWith('g1', { email: 'stephy@example.test', name: 'Stephy Wong', field: 'cc' });
    expect(active.close).toHaveBeenCalledWith(saved);
  });

  it("shows the API's answer under the address", async () => {
    const taken = new ApiError(400, { errors: { email: ['This address is already in the group.'] } });
    const { fixture, element, active, type, submit } = await dialog(vi.fn(async () => Promise.reject(taken)));

    await type('#recipient-email', 'copy@example.test');
    submit.click();
    await settle(fixture);

    expect(active.close).not.toHaveBeenCalled();
    expect(element.querySelector('#recipient-email')?.classList).toContain('is-invalid');
    expect(element.textContent).toContain('This address is already in the group.');
    expect(element.querySelector('.alert')).toBeNull();
  });
});

/** The first button whose text starts with `label`. */
function button(page: HTMLElement, label: string): HTMLButtonElement {
  return [...page.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent?.trim().startsWith(label))!;
}
