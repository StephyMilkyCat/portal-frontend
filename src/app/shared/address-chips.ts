import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';

import { Recipient, formatRecipient, isEmailAddress, parseRecipient } from '../admin/email-recipients.models';

/**
 * Splits typed text into the recipients it finishes and the rest, still being typed. A comma or a
 * semicolon ends a recipient, and so does the `>` after `Name <address>` or a space after a plain
 * address; inside quotes or angle brackets none of them does, so `"Wong, Stephy" <a@example.com>` and
 * `First Last <a@example.com>` stay whole. With `final`, the rest is a recipient too.
 */
export function splitRecipients(text: string, final = false): { entries: string[]; rest: string } {
  const entries: string[] = [];
  let current = '';
  let quoted = false;
  let angled = false;
  const finish = () => {
    if (current.trim()) entries.push(current.trim());
    current = '';
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      current += char;
      if (char === '\\' && i + 1 < text.length) current += text[++i];
      else if (char === '"') quoted = false;
    } else if (char === '"' && !angled) {
      quoted = true;
      current += char;
    } else if (char === '<') {
      angled = true;
      current += char;
    } else if (char === '>' && angled) {
      angled = false;
      current += char;
      finish();
    } else if ((char === ',' || char === ';') && !angled) {
      finish();
    } else if (/\s/.test(char) && !angled && isEmailAddress(current.trim())) {
      finish();
    } else {
      current += char;
    }
  }
  if (final) {
    finish();
    return { entries, rest: '' };
  }
  return { entries, rest: current.replace(/^\s+/, '') };
}

/**
 * Email recipients as chips: an address (a@example.com) or an address with a name ("First Last"
 * <a@example.com>, or First Last <a@example.com>). A recipient becomes a chip when it is finished (a
 * comma, a semicolon, the closing `>`, a space after a plain address), on Enter or on leaving the field;
 * several can be pasted at once; Backspace in the empty field removes the last chip. An address appears
 * once (case ignored, whatever its name). Text that is not a recipient stays in the field, marked, so it
 * can be corrected; `draft` holds it, for a form that sends what is still being typed. Chips hold the
 * recipients as a mail header writes them (formatRecipient).
 *
 * The field is text with the email keyboard, not type="email": that one trims a trailing space as it is
 * typed, so a space could never end an address.
 */
@Component({
  selector: 'app-address-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="chips form-control" [class.is-invalid]="rejected()" (click)="field.focus()">
      @for (address of addresses(); track address) {
        @let recipient = parse(address);
        <span class="chip-address" [title]="address">
          <span class="text-truncate">
            @if (recipient?.name; as name) {
              <span class="fw-semibold">{{ name }}</span><span class="email"> &lt;{{ recipient!.email }}&gt;</span>
            } @else {
              {{ address }}
            }
          </span>
          <button type="button" class="remove" [attr.aria-label]="'Remove ' + address" (click)="remove(address); $event.stopPropagation()">
            <i class="bi bi-x"></i>
          </button>
        </span>
      }
      <input
        #field
        type="text"
        inputmode="email"
        autocapitalize="off"
        autocomplete="off"
        spellcheck="false"
        [id]="inputId()"
        [attr.aria-label]="label()"
        [attr.placeholder]="addresses().length ? null : placeholder()"
        [value]="draft()"
        (input)="typed($any($event.target).value)"
        (keydown)="key($event)"
        (blur)="commit()"
      />
    </div>
    @if (rejected()) {
      <div class="invalid-feedback d-block">
        “{{ draft().trim() }}” is not an email address such as name&#64;example.com, or "First Last" &lt;name&#64;example.com&gt;.
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem;
      min-height: calc(1.5em + 1.2rem + 2px);
      padding: 0.3rem 0.5rem;
      cursor: text;
    }
    .chip-address {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
      max-width: 100%;
      padding: 0.1rem 0.25rem 0.1rem 0.6rem;
      border-radius: 999px;
      background: rgba(139, 92, 246, 0.18);
      border: 1px solid rgba(139, 92, 246, 0.35);
      font-size: 0.85rem;
    }
    .email {
      opacity: 0.75;
    }
    .remove {
      border: 0;
      padding: 0;
      background: none;
      color: inherit;
      line-height: 1;
      opacity: 0.75;
    }
    .remove:hover {
      opacity: 1;
    }
    input {
      flex: 1 1 10rem;
      min-width: 6rem;
      border: 0;
      outline: 0;
      background: transparent;
      color: inherit;
      padding: 0.2rem 0;
    }
  `,
})
export class AddressChips {
  readonly addresses = model<string[]>([]);
  /** Text typed but not yet a chip. */
  readonly draft = model('');
  readonly inputId = input.required<string>();
  readonly label = input.required<string>();
  readonly placeholder = input('');

  /** The draft was offered as a recipient and is not one. */
  private readonly refused = signal(false);
  protected readonly rejected = computed(() => this.refused() && this.draft().trim() !== '');
  protected readonly parse = parseRecipient;

  /** Typed or pasted: the recipients finished become chips; the rest stays in the field. */
  protected typed(value: string): void {
    this.refused.set(false);
    const { entries, rest } = splitRecipients(value);
    const refused = this.add(entries);
    this.draft.set([...refused, rest].filter(Boolean).join(', '));
    if (refused.length) this.refused.set(true);
  }

  protected key(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commit();
    } else if (event.key === 'Backspace' && !this.draft() && this.addresses().length) {
      this.addresses.set(this.addresses().slice(0, -1));
    }
  }

  /** Adds the draft as recipients, or marks what is not one. */
  commit(): void {
    const refused = this.add(splitRecipients(this.draft(), true).entries);
    this.draft.set(refused.join(', '));
    this.refused.set(refused.length > 0);
  }

  protected remove(address: string): void {
    this.addresses.set(this.addresses().filter((item) => item !== address));
  }

  /** Adds the recipients among `entries` as chips, each address once; returns those that are not recipients. */
  private add(entries: string[]): string[] {
    const known = new Set(this.addresses().map((address) => parseRecipient(address)?.email.toLowerCase() ?? address.toLowerCase()));
    const added: string[] = [];
    const refused: string[] = [];
    for (const entry of entries) {
      const recipient: Recipient | null = parseRecipient(entry);
      if (!recipient) refused.push(entry);
      else if (!known.has(recipient.email.toLowerCase())) {
        known.add(recipient.email.toLowerCase());
        added.push(formatRecipient(recipient));
      }
    }
    if (added.length) this.addresses.set([...this.addresses(), ...added]);
    return refused;
  }
}
