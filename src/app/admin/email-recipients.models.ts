/** The header a recipient's address goes in. */
export type RecipientField = 'to' | 'cc' | 'bcc';

/** The fields in the order a mail has them, with their labels and badge styles. */
export const RECIPIENT_FIELDS: readonly { id: RecipientField; label: string; badge: string }[] = [
  { id: 'to', label: 'To', badge: 'badge-soft-info' },
  { id: 'cc', label: 'Cc', badge: 'badge-soft-primary' },
  { id: 'bcc', label: 'Bcc', badge: 'badge-soft-secondary' },
];

/** GET /email-recipient-groups: a group and how many addresses each field has. */
export interface EmailRecipientGroup {
  id: string;
  name: string;
  description: string | null;
  recipientCounts: Record<RecipientField, number>;
  createdAtUtc: string;
  updatedAtUtc: string;
}

/** One address of a group. */
export interface EmailRecipient {
  id: string;
  groupId: string;
  name: string | null;
  email: string;
  field: RecipientField;
  createdAtUtc: string;
  updatedAtUtc: string;
}

/** GET, POST and PATCH of one group: the group with its addresses, to first, then cc, then bcc. */
export interface EmailRecipientGroupDetail extends EmailRecipientGroup {
  individuals: EmailRecipient[];
}

/** POST /email-recipient-groups, and PATCH with any of its fields. A blank description is null. */
export interface EmailRecipientGroupInput {
  name: string;
  description: string | null;
}

/** POST …/individuals, and PATCH with any of its fields. A blank name is null. */
export interface EmailRecipientInput {
  email: string;
  name: string | null;
  field: RecipientField;
}

// The API's limits (SPEC-Rails.md §17).
export const MAX_GROUP_NAME = 100;
export const MAX_GROUP_DESCRIPTION = 1024;
export const MAX_RECIPIENT_NAME = 100;
export const MAX_EMAIL = 254;

/** A plain address as the API takes it: user@domain.tld, without a name, brackets or spaces. */
const ADDRESS = /^[^@\s<>()[\]\\,;:"]+@[^@\s<>()[\]\\,;:"]+\.[^@\s<>()[\]\\,;:"]+$/;

export function isEmailAddress(value: string): boolean {
  return value.length <= MAX_EMAIL && ADDRESS.test(value);
}

/** The total of a group's addresses. */
export function recipientTotal(group: EmailRecipientGroup): number {
  return group.recipientCounts.to + group.recipientCounts.cc + group.recipientCounts.bcc;
}

/** Text squished as the API does: trimmed, with runs of whitespace made one space. */
export function squish(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** A recipient as typed in an address field: an address, and the name shown with it. */
export interface Recipient {
  name: string | null;
  email: string;
}

const NAMED = /^(.*?)\s*<([^<>]*)>$/s;
const QUOTED = /^"((?:[^"\\]|\\.)*)"$/s;

/**
 * Reads `a@example.com`, `"First Last" <a@example.com>` or `First Last <a@example.com>` (as the API's
 * EmailRecipientIndividual.parse does), or null when the text is not one recipient with a plain address
 * and a name of at most MAX_RECIPIENT_NAME characters. An unquoted name cannot hold quotes or angle
 * brackets; the name is squished, and a blank one is none.
 */
export function parseRecipient(text: string): Recipient | null {
  const value = text.trim();
  if (!value || /[\r\n]/.test(value)) return null;
  const named = NAMED.exec(value);
  if (!named) return isEmailAddress(value) ? { name: null, email: value } : null;
  let name = named[1].trim();
  const email = named[2].trim();
  if (name.startsWith('"')) {
    const quoted = QUOTED.exec(name);
    if (!quoted) return null;
    name = quoted[1].replace(/\\(.)/g, '$1');
  } else if (/["<>]/.test(name)) {
    return null;
  }
  name = squish(name);
  if (!isEmailAddress(email) || name.length > MAX_RECIPIENT_NAME || /\p{Cc}/u.test(name)) return null;
  return { name: name || null, email };
}

/** A recipient as a mail header writes it: `"First Last" <a@example.com>`, or the address alone. */
export function formatRecipient({ name, email }: Recipient): string {
  return name ? `"${name.replace(/(["\\])/g, '\\$1')}" <${email}>` : email;
}
