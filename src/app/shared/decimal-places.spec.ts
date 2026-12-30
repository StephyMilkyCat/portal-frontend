import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { describe, expect, it } from 'vitest';

import { DecimalPlaces } from './decimal-places';

@Component({
  imports: [FormsModule, DecimalPlaces],
  template: `<input [appDecimalPlaces]="places()" [ngModel]="value()" (ngModelChange)="value.set($event)" />`,
})
class Host {
  readonly places = signal(2);
  readonly value = signal('');
}

async function render(places = 2) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.places.set(places);
  fixture.detectChanges();
  await fixture.whenStable();
  const field = fixture.nativeElement.querySelector('input') as HTMLInputElement;

  /** Puts text in place of the characters from `at` to `to`, as the browser does unless beforeinput is cancelled: whether it went in. */
  const edit = (text: string, at = field.value.length, to = at, inputType = 'insertText') => {
    field.setSelectionRange(at, to);
    const done = field.dispatchEvent(new InputEvent('beforeinput', { inputType, data: text, cancelable: true, bubbles: true }));
    if (done) {
      field.value = field.value.slice(0, at) + text + field.value.slice(to);
      field.setSelectionRange(at + text.length, at + text.length);
      field.dispatchEvent(new InputEvent('input', { inputType, data: text, bubbles: true }));
    }
    return done;
  };
  /** Types the keys one by one at the end: whether each went in. */
  const type = (keys: string) => [...keys].map((key) => edit(key));
  return { field, edit, type, value: () => fixture.componentInstance.value() };
}

describe('DecimalPlaces', () => {
  it('takes digits up to the places allowed, and refuses the next', async () => {
    const { field, type, value } = await render();

    expect(type('12.345')).toEqual([true, true, true, true, true, false]);
    expect(field.value).toBe('12.34');
    expect(value()).toBe('12.34');
  });

  it('refuses a point typed before too many digits, and takes one that leaves few enough', async () => {
    const { field, type, edit, value } = await render();
    type('1234');

    expect(edit('.', 1)).toBe(false); // 1.234
    expect(edit('.', 2)).toBe(true); // 12.34
    expect(field.value).toBe('12.34');
    expect(value()).toBe('12.34');
  });

  it('limits only the places: digits go in before the point, and in place of decimals selected', async () => {
    const { field, type, edit } = await render();
    type('12.34');

    expect(edit('9', 0)).toBe(true); // 912.34
    expect(edit('5', 4, 6)).toBe(true); // 912.5
    expect(field.value).toBe('912.5');
  });

  it('refuses a paste or a drop that would leave too many places, and takes one that fits', async () => {
    const { field, edit, value } = await render();

    expect(edit('40.125', 0, 0, 'insertFromPaste')).toBe(false);
    expect(field.value).toBe('');
    expect(edit('40.12', 0, 0, 'insertFromPaste')).toBe(true);
    expect(edit('999', 3, 5, 'insertFromPaste')).toBe(false); // 40.999
    expect(edit('99', 3, 5, 'insertFromDrop')).toBe(true); // 40.99
    expect(field.value).toBe('40.99');
    expect(value()).toBe('40.99');
  });

  it('undoes an edit it could not stop, once complete, and tells ngModel', async () => {
    const { field, type, value } = await render();
    type('12.34');

    // An input method's composition: its beforeinput cannot be cancelled.
    field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertCompositionText', data: '5', bubbles: true }));
    field.value = '12.345';
    field.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', data: '5', isComposing: true, bubbles: true }));
    expect(field.value).toBe('12.345'); // left alone while composing

    field.dispatchEvent(new CompositionEvent('compositionend', { data: '5', bubbles: true }));
    expect(field.value).toBe('12.34');
    expect(value()).toBe('12.34');
  });

  it('with no places, takes whole numbers only', async () => {
    const { field, type } = await render(0);

    expect(type('45.6')).toEqual([true, true, false, true]);
    expect(field.value).toBe('456');
  });
});
