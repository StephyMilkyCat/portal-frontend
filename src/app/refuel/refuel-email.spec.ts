import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { describe, expect, it, vi } from 'vitest';

import { EmailRecipientsApi } from '../admin/email-recipients-api';
import { EmailRecipientGroup, EmailRecipientGroupDetail, formatRecipient, parseRecipient } from '../admin/email-recipients.models';
import { splitRecipients } from '../shared/address-chips';
import { RecipientGroupPicker } from './recipient-group-picker';
import { RefuelEmail } from './refuel-email';

const TIME = '2026-12-31T00:00:00Z';

function group(id: string, name: string, counts: EmailRecipientGroup['recipientCounts']): EmailRecipientGroup {
  return { id, name, description: null, recipientCounts: counts, createdAtUtc: TIME, updatedAtUtc: TIME };
}

const FUEL: EmailRecipientGroupDetail = {
  ...group('g1', 'Fuel reports', { to: 1, cc: 1, bcc: 0 }),
  individuals: [
    { id: 'r1', groupId: 'g1', name: 'The Boss', email: 'boss@example.test', field: 'to', createdAtUtc: TIME, updatedAtUtc: TIME },
    { id: 'r2', groupId: 'g1', name: null, email: 'copy@example.test', field: 'cc', createdAtUtc: TIME, updatedAtUtc: TIME },
  ],
};

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const NOBODY = group('g2', 'Nobody yet', { to: 0, cc: 0, bcc: 0 });

/** The section, with the group dialog closing with `picked`. */
async function setUp(picked: EmailRecipientGroup[] = [FUEL]) {
  const api = {
    list: vi.fn(async () => [FUEL, NOBODY]),
    get: vi.fn(async () => FUEL),
  };
  const init = vi.fn();
  const modal = { open: vi.fn(() => ({ componentInstance: { init }, result: Promise.resolve(picked) })) };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: EmailRecipientsApi, useValue: api }, { provide: NgbModal, useValue: modal }],
  });
  const fixture = TestBed.createComponent(RefuelEmail);
  fixture.componentRef.setInput('showProblem', true);
  await settle(fixture);
  const element = fixture.nativeElement as HTMLElement;
  const email = fixture.componentInstance;
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await settle(fixture);
  };
  /** Types into an address field, as a person does: the input event, then leaving the field when `leave`. */
  const type = async (selector: string, value: string, leave = false) => {
    const input = element.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    if (leave) input.dispatchEvent(new Event('blur'));
    await settle(fixture);
  };
  const text = () => element.textContent?.replace(/\s+/g, ' ') ?? '';
  return { api, modal, init, element, email, click, type, text };
}

describe('refuel email section', () => {
  it('sends nothing until switched on, then previews the groups picked in the dialog', async () => {
    const view = await setUp();
    expect(view.email.request()).toBeNull();

    await view.click('#send-email');
    expect(view.email.problem()).toBe('Choose a recipient group, or add an ad-hoc group.');
    expect(view.element.querySelector('.group-row')).toBeNull(); // the groups are listed in the dialog, not here

    await view.click('.choose-groups');
    expect(view.modal.open).toHaveBeenCalledWith(RecipientGroupPicker, expect.anything());
    expect(view.init).toHaveBeenCalledWith([]);
    expect(view.api.get).toHaveBeenCalledWith('g1');
    const rows = [...view.element.querySelectorAll('.preview .member-row')].map((row) => [
      row.querySelector('.badge')!.textContent!.trim(),
      ...[...row.querySelectorAll('.member')].map((member) => member.textContent!.replace(/\s+/g, ' ').trim()),
    ]);
    expect(rows).toEqual([
      ['To', 'The Boss <boss@example.test>'],
      ['Cc', 'copy@example.test'],
    ]);
    expect(view.email.request()).toEqual({ groupIds: ['g1'], adhocGroups: [] });
    expect(view.email.problem()).toBeNull();
    expect(view.email.mailCount()).toBe(1);

    // The dialog opens with the groups already chosen.
    await view.click('.choose-groups');
    expect(view.init).toHaveBeenLastCalledWith(['g1']);

    await view.click('button[aria-label="Remove Fuel reports"]');
    expect(view.email.request()).toEqual({ groupIds: [], adhocGroups: [] });
  });

  it('takes ad-hoc groups of to, cc and bcc addresses, each its own mail, without storing them', async () => {
    const view = await setUp();
    await view.click('#send-email');
    await view.click('.refuel-email > button');
    await view.click('.refuel-email > button');
    expect(view.email.mailCount()).toBe(2);
    expect(view.email.problem()).toBe('Ad-hoc group 1 needs at least one address.');

    // Separated by commas or spaces, an address counts once (case ignored).
    await view.type('#adhoc-1-to', 'a@example.test, b@example.test A@example.test ');
    const first = view.element.querySelectorAll('.adhoc')[0];
    expect([...first.querySelectorAll('.chip-address .text-truncate')].map((chip) => chip.textContent?.trim())).toEqual([
      'a@example.test',
      'b@example.test',
    ]);

    // Not an address: it stays in the field, marked, and Save cannot mail.
    await view.type('#adhoc-1-cc', 'not-an-address', true);
    expect(first.querySelector('.invalid-feedback')?.textContent).toContain('“not-an-address” is not an email address');
    expect(view.email.problem()).toBe('Ad-hoc group 1, Cc: “not-an-address” is not an email address, or "First Last" <address>.');
    await view.type('#adhoc-1-cc', '');

    // An address typed but not yet a chip is sent too.
    await view.type('#adhoc-2-bcc', 'hidden@example.test');
    expect(view.email.problem()).toBeNull();
    expect(view.email.request()).toEqual({
      groupIds: [],
      adhocGroups: [
        { to: ['a@example.test', 'b@example.test'], cc: [], bcc: [] },
        { to: [], cc: [], bcc: ['hidden@example.test'] },
      ],
    });

    await view.click('button[aria-label="Remove ad-hoc group 1"]');
    expect(view.email.request()?.adhocGroups).toEqual([{ to: [], cc: [], bcc: ['hidden@example.test'] }]);
  });

  it('takes a recipient with a name, "First Last" <address>, keeping the name whole', async () => {
    const view = await setUp();
    await view.click('#send-email');
    await view.click('.refuel-email > button');

    // The space inside a name, and the comma inside a quoted one, do not end the recipient; the ">" does.
    await view.type('#adhoc-1-to', '"Wong, Stephy (Fuel)" <stephy@example.test>Bob Lee <bob@example.test>, plain@example.test ');
    const chips = [...view.element.querySelectorAll('.adhoc .chip-address')];
    expect(chips.map((chip) => chip.getAttribute('title'))).toEqual([
      '"Wong, Stephy (Fuel)" <stephy@example.test>',
      '"Bob Lee" <bob@example.test>',
      'plain@example.test',
    ]);
    expect(chips[0].textContent?.replace(/\s+/g, ' ').trim()).toBe('Wong, Stephy (Fuel) <stephy@example.test>');

    // The same address again, with another name, is not added; a name still being typed is sent too.
    await view.type('#adhoc-1-to', 'Someone Else <BOB@example.test>');
    expect(view.element.querySelectorAll('.adhoc .chip-address')).toHaveLength(3);
    await view.type('#adhoc-1-cc', 'Copy Person <copy@example.test');
    expect(view.email.problem()).toBe('Ad-hoc group 1, Cc: “Copy Person <copy@example.test” is not an email address, or "First Last" <address>.');
    // Quotes inside a quoted name are escaped.
    await view.type('#adhoc-1-cc', '"Copy \\"CP\\" Person" <copy@example.test>');
    expect(view.email.problem()).toBeNull();
    expect(view.email.request()?.adhocGroups).toEqual([
      {
        to: ['"Wong, Stephy (Fuel)" <stephy@example.test>', '"Bob Lee" <bob@example.test>', 'plain@example.test'],
        cc: ['"Copy \\"CP\\" Person" <copy@example.test>'],
        bcc: [],
      },
    ]);
  });
});

describe('recipient group picker', () => {
  async function picker(selected: string[] = []) {
    const active = { close: vi.fn(), dismiss: vi.fn() };
    const groups = [FUEL, NOBODY, { ...group('g3', 'Family', { to: 2, cc: 0, bcc: 1 }), description: 'Home and the in-laws' }];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NgbActiveModal, useValue: active },
        { provide: EmailRecipientsApi, useValue: { list: vi.fn(async () => groups) } },
      ],
    });
    const fixture = TestBed.createComponent(RecipientGroupPicker);
    fixture.componentInstance.init(selected);
    await settle(fixture);
    const element = fixture.nativeElement as HTMLElement;
    // Each row's pieces of text, joined with spaces.
    const rows = () =>
      [...element.querySelectorAll('.group-row')].map((row) => {
        const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        const pieces: string[] = [];
        while (walker.nextNode()) pieces.push(walker.currentNode.textContent ?? '');
        return pieces.join(' ').replace(/\s+/g, ' ').trim();
      });
    return { fixture, element, active, rows };
  }

  it('lists every group with its counts, searches them, and closes with the ones ticked', async () => {
    const { fixture, element, active, rows } = await picker(['g3']);

    expect(rows()).toEqual(['Fuel reports 1 To · 1 Cc', 'Nobody yet No addresses', 'Family Home and the in-laws 2 To · 1 Bcc']);
    const boxes = [...element.querySelectorAll<HTMLInputElement>('.group-row input')];
    expect(boxes.map((box) => [box.checked, box.disabled])).toEqual([
      [false, false],
      [false, true], // no addresses: nothing to mail
      [true, false],
    ]);

    const search = element.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'in-laws';
    search.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(rows()).toEqual(['Family Home and the in-laws 2 To · 1 Bcc']);
    search.value = '';
    search.dispatchEvent(new Event('input'));
    await settle(fixture);

    element.querySelectorAll<HTMLInputElement>('.group-row input')[0].click();
    await settle(fixture);
    expect(element.querySelector('.modal-footer')?.textContent).toContain('2 selected');

    // However many groups there are: only those ticked, and how many are shown.
    const show = (label: string) => [...element.querySelectorAll<HTMLButtonElement>('.nav-link')].find((button) => button.textContent?.trim().startsWith(label))!;
    show('Selected').click();
    await settle(fixture);
    expect(rows().map((row) => row.split(' ')[0])).toEqual(['Fuel', 'Family']);
    expect(element.querySelector('.shown')?.textContent?.trim()).toBe('2 of 3 groups');
    show('All').click();
    await settle(fixture);
    expect(element.querySelector('.shown')?.textContent?.trim()).toBe('3 groups');
    [...element.querySelectorAll<HTMLButtonElement>('.modal-footer button')].find((button) => button.textContent?.trim() === 'Done')!.click();

    expect(active.close).toHaveBeenCalledWith([FUEL, expect.objectContaining({ id: 'g3' })]);
  });

  it('clears every tick at once', async () => {
    const { fixture, element, active } = await picker(['g1', 'g3']);

    [...element.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === 'Clear')!.click();
    await settle(fixture);
    expect(element.querySelector('.modal-footer')?.textContent).toContain('0 selected');
    [...element.querySelectorAll<HTMLButtonElement>('.modal-footer button')].find((button) => button.textContent?.trim() === 'Done')!.click();
    expect(active.close).toHaveBeenCalledWith([]);
  });
});

describe('recipient text', () => {
  it('reads an address, or an address with a name, as the API does', () => {
    expect(parseRecipient('a@example.test')).toEqual({ name: null, email: 'a@example.test' });
    expect(parseRecipient('"First  Last" <a@example.test>')).toEqual({ name: 'First Last', email: 'a@example.test' });
    expect(parseRecipient('First Last <a@example.test>')).toEqual({ name: 'First Last', email: 'a@example.test' });
    expect(parseRecipient('"Say \\"Hi\\"" <a@example.test>')).toEqual({ name: 'Say "Hi"', email: 'a@example.test' });
    expect(parseRecipient('"" <a@example.test>')).toEqual({ name: null, email: 'a@example.test' });
    for (const text of ['First Last', 'Bob <not-an-address>', 'Bob <a@example.test', 'Bo"b <a@example.test>', `"${'x'.repeat(101)}" <a@example.test>`]) {
      expect(parseRecipient(text), text).toBeNull();
    }
  });

  it('writes a recipient as a mail header does, the name quoted', () => {
    expect(formatRecipient({ name: 'Wong, Stephy', email: 'a@example.test' })).toBe('"Wong, Stephy" <a@example.test>');
    expect(formatRecipient({ name: 'Say "Hi"', email: 'a@example.test' })).toBe('"Say \\"Hi\\"" <a@example.test>');
    expect(formatRecipient({ name: null, email: 'a@example.test' })).toBe('a@example.test');
  });

  it('splits typed text where a recipient ends, never inside quotes or angle brackets', () => {
    expect(splitRecipients('a@x.test b@x.test;c@x.test, First Last <d@x.test> "E, F" <e@x.test> part')).toEqual({
      entries: ['a@x.test', 'b@x.test', 'c@x.test', 'First Last <d@x.test>', '"E, F" <e@x.test>'],
      rest: 'part',
    });
    expect(splitRecipients('First Last <d@x.te')).toEqual({ entries: [], rest: 'First Last <d@x.te' });
    expect(splitRecipients('typed@x.test', true)).toEqual({ entries: ['typed@x.test'], rest: '' });
  });
});
