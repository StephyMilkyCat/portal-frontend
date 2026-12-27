import { TestBed } from '@angular/core/testing';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { describe, expect, it, vi } from 'vitest';

import { EditDescriptionModal } from './edit-description-modal';
import { SECRET } from './totp.fixtures';
import { TotpApi } from './totp-api';
import { TotpInput } from './totp.models';

describe('edit description dialog', () => {
  it('sends the stored components back unchanged with the new description', async () => {
    const update = vi.fn(async (_id: string, input: TotpInput) => ({ ...SECRET, description: input.description ?? null }));
    const active = { close: vi.fn(), dismiss: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: TotpApi, useValue: { update } },
        { provide: NgbActiveModal, useValue: active },
      ],
    });
    const fixture = TestBed.createComponent(EditDescriptionModal);
    fixture.componentInstance.init({ ...SECRET, description: 'Old note' });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const textarea = element.querySelector('textarea')!;
    expect(textarea.value).toBe('Old note');

    textarea.value = '  New note  ';
    textarea.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    // Exactly the field form: no id, counts or timestamps.
    expect(update).toHaveBeenCalledWith('s1', {
      type: 'totp',
      labelIssuer: null,
      accountName: 'me@example.test',
      secret: 'JBSWY3DPEHPK3PXP',
      issuer: 'Acme',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      counter: null,
      imageUrl: null,
      extraParameters: [],
      description: 'New note',
    });
    expect(active.close).toHaveBeenCalledWith({ ...SECRET, description: 'New note' });
  });
});
