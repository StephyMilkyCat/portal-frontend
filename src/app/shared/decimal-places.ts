import { Directive, input, numberAttribute } from '@angular/core';

/**
 * Lets a text input hold no more decimal places than `appDecimalPlaces`: an edit that would give it
 * more (a digit typed, a point typed before too many digits, a paste or a drop) is refused, and the
 * value stays as it was. Other text is left to the form's own checks.
 *
 * Edits are stopped before they happen (beforeinput). One that cannot be stopped there, such as an
 * input method's composition, is undone once it is complete, and ngModel is told.
 */
@Directive({
  selector: 'input[appDecimalPlaces]',
  host: {
    '(beforeinput)': 'beforeInput($event)',
    '(input)': 'afterInput($event)',
    '(compositionend)': 'afterInput($event)',
  },
})
export class DecimalPlaces {
  /** The most decimal places the value may have. */
  readonly appDecimalPlaces = input.required({ transform: numberAttribute });

  /** The value and its selection before the edit under way: what an edit that went too far goes back to. */
  private before = { value: '', start: 0, end: 0 };

  protected beforeInput(event: InputEvent): void {
    const field = event.target as HTMLInputElement;
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    this.before = { value: field.value, start, end };
    const text = event.data ?? event.dataTransfer?.getData('text/plain') ?? null;
    if (!event.cancelable || text === null) return; // a deletion, or an edit that cannot be stopped
    const next = field.value.slice(0, start) + text + field.value.slice(end);
    if (!this.fits(next)) event.preventDefault();
  }

  protected afterInput(event: Event): void {
    if ((event as InputEvent).isComposing) return; // checked when the composition ends
    const field = event.target as HTMLInputElement;
    if (this.fits(field.value)) {
      this.before = { value: field.value, start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0 };
      return;
    }
    if (!this.fits(this.before.value)) return;
    field.value = this.before.value;
    field.setSelectionRange(this.before.start, this.before.end);
    field.dispatchEvent(new Event('input', { bubbles: true })); // ngModel takes the value back
  }

  /** Whether no point in the text is followed by more digits than the places allowed (with none, no point). */
  private fits(text: string): boolean {
    const places = this.appDecimalPlaces();
    return !new RegExp(places > 0 ? `\\.\\d{${places + 1}}` : '\\.').test(text);
  }
}
