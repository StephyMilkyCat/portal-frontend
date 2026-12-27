import { IANA_TIME_ZONE } from '../core/time/time-zones';
import { ProfileInput } from './admin.models';

/*
 * The API's rules for names, avatars and time zones (api/README.md, "Names, avatar and time zone"),
 * checked here for quick feedback. The API checks them again, and only it downloads the avatar to
 * check its format, file size and dimensions.
 */

export const NAME_MAX_LENGTH = 64;
export const AVATAR_URL_MAX_LENGTH = 2048;
export const AVATAR_MIN_PIXELS = 64;
export const AVATAR_MAX_PIXELS = 2048;
export const AVATAR_RULES = `An https link to a JPEG, PNG, GIF or WebP image of ${AVATAR_MIN_PIXELS}–${AVATAR_MAX_PIXELS} pixels a side, at most 1 MB.`;

/** Trims and collapses runs of whitespace, as the API stores names. */
export function squish(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function nameProblem(value: string, required: boolean): string | null {
  const name = squish(value);
  if (!name) return required ? 'This field is required.' : null;
  if ([...name].length > NAME_MAX_LENGTH) return `At most ${NAME_MAX_LENGTH} characters.`;
  if (/\p{Cc}/u.test(name)) return 'Control characters are not allowed.';
  return null;
}

/** What is wrong with the avatar URL itself; null for a blank one. */
export function avatarUrlProblem(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (text.length > AVATAR_URL_MAX_LENGTH) return `At most ${AVATAR_URL_MAX_LENGTH} characters.`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return 'Enter an absolute https URL.';
  }
  if (url.protocol !== 'https:' || !url.hostname) return 'Enter an absolute https URL.';
  if (url.username || url.password) return 'Remove the user name and password from the URL.';
  if (url.port && url.port !== '443') return 'Use the standard https port (443).';
  return null;
}

/** What is wrong with an image of this size as an avatar; null if nothing. */
export function avatarSizeProblem(width: number, height: number): string | null {
  const fits = (side: number) => side >= AVATAR_MIN_PIXELS && side <= AVATAR_MAX_PIXELS;
  return fits(width) && fits(height)
    ? null
    : `This image is ${width}×${height} pixels; avatars must be ${AVATAR_MIN_PIXELS} to ${AVATAR_MAX_PIXELS} pixels a side.`;
}

export function timeZoneProblem(value: string | null): string | null {
  return value === null || IANA_TIME_ZONE.test(value) ? null : 'Choose an IANA time zone such as Asia/Hong_Kong.';
}

/** The profile as typed into the form. */
export interface ProfileDraft {
  firstName: string;
  middleName: string;
  lastName: string;
  avatarUrl: string;
  timezone: string | null;
}

export function emptyDraft(): ProfileDraft {
  return { firstName: '', middleName: '', lastName: '', avatarUrl: '', timezone: null };
}

/** Problems keyed by the API's field names; empty when the draft can be sent. */
export function profileProblems(draft: ProfileDraft): Record<string, string> {
  const problems: Record<string, string | null> = {
    firstName: nameProblem(draft.firstName, true),
    middleName: nameProblem(draft.middleName, false),
    lastName: nameProblem(draft.lastName, true),
    avatarUrl: avatarUrlProblem(draft.avatarUrl),
    timezone: timeZoneProblem(draft.timezone),
  };
  return Object.fromEntries(Object.entries(problems).filter((entry): entry is [string, string] => entry[1] !== null));
}

/** The draft as the API takes it: names squished, blank optional values as null. */
export function profileInput(draft: ProfileDraft): ProfileInput {
  return {
    firstName: squish(draft.firstName),
    middleName: squish(draft.middleName) || null,
    lastName: squish(draft.lastName),
    avatarUrl: draft.avatarUrl.trim() || null,
    timezone: draft.timezone,
  };
}

/** The fields of `next` that differ from `current`, for PATCH /users/{id}. */
export function profileChanges(current: ProfileInput, next: ProfileInput): Partial<ProfileInput> {
  const changes: Partial<Record<keyof ProfileInput, string | null>> = {};
  for (const key of Object.keys(next) as (keyof ProfileInput)[]) {
    if (next[key] !== current[key]) changes[key] = next[key];
  }
  return changes as Partial<ProfileInput>;
}
