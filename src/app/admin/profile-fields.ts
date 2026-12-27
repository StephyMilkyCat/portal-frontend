import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { avatarName } from '../core/auth/auth.models';
import { TimeZoneService } from '../core/time/time-zone.service';
import { formatDateTime, isSupportedTimeZone, timeZoneGroups } from '../core/time/time-zones';
import { Avatar, ImageSize } from '../shared/avatar';
import { AVATAR_RULES, AVATAR_URL_MAX_LENGTH, NAME_MAX_LENGTH, ProfileDraft, avatarSizeProblem, avatarUrlProblem, profileProblems } from './profile-rules';

type Field = keyof ProfileDraft;

interface ImageState {
  url: string;
  size: ImageSize | null;
}

/**
 * The profile part of the create-user and edit-user forms: first, middle and last name, the
 * avatar URL with a preview, and the time zone. The owner keeps the draft and sends it.
 */
@Component({
  selector: 'app-profile-fields',
  imports: [FormsModule, Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let d = draft();
    <div class="row g-3">
      <div class="col-sm-4">
        <label class="form-label" [for]="id('first')">First name <span class="text-danger">*</span></label>
        <input
          [id]="id('first')"
          class="form-control"
          autocomplete="off"
          [attr.maxlength]="nameMax"
          [class.is-invalid]="message('firstName')"
          [ngModel]="d.firstName"
          [ngModelOptions]="{ standalone: true }"
          (ngModelChange)="set('firstName', $event)"
          (blur)="touch('firstName')"
        />
        <div class="invalid-feedback">{{ message('firstName') }}</div>
      </div>
      <div class="col-sm-4">
        <label class="form-label" [for]="id('middle')">Middle name <span class="text-body-tertiary">(optional)</span></label>
        <input
          [id]="id('middle')"
          class="form-control"
          autocomplete="off"
          [attr.maxlength]="nameMax"
          [class.is-invalid]="message('middleName')"
          [ngModel]="d.middleName"
          [ngModelOptions]="{ standalone: true }"
          (ngModelChange)="set('middleName', $event)"
          (blur)="touch('middleName')"
        />
        <div class="invalid-feedback">{{ message('middleName') }}</div>
      </div>
      <div class="col-sm-4">
        <label class="form-label" [for]="id('last')">Last name <span class="text-danger">*</span></label>
        <input
          [id]="id('last')"
          class="form-control"
          autocomplete="off"
          [attr.maxlength]="nameMax"
          [class.is-invalid]="message('lastName')"
          [ngModel]="d.lastName"
          [ngModelOptions]="{ standalone: true }"
          (ngModelChange)="set('lastName', $event)"
          (blur)="touch('lastName')"
        />
        <div class="invalid-feedback">{{ message('lastName') }}</div>
      </div>

      <div class="col-12">
        <label class="form-label" [for]="id('avatar')">Avatar URL <span class="text-body-tertiary">(optional)</span></label>
        <div class="d-flex align-items-start gap-3">
          <app-avatar
            [name]="previewName()"
            [imageUrl]="previewUrl()"
            [size]="44"
            [round]="true"
            (loaded)="image.set({ url: $event.url, size: $event })"
            (failed)="image.set({ url: $event, size: null })"
          />
          <div class="flex-grow-1 min-w-0">
            <input
              [id]="id('avatar')"
              type="url"
              inputmode="url"
              class="form-control font-mono"
              placeholder="https://…/avatar.png"
              autocomplete="off"
              spellcheck="false"
              [attr.maxlength]="urlMax"
              [class.is-invalid]="message('avatarUrl')"
              [ngModel]="d.avatarUrl"
              [ngModelOptions]="{ standalone: true }"
              (ngModelChange)="set('avatarUrl', $event)"
              (blur)="touch('avatarUrl')"
            />
            <div class="invalid-feedback">{{ message('avatarUrl') }}</div>
            @if (imageNote(); as note) {
              <div class="form-text" [class.text-warning]="note.tone === 'warning'" [class.text-danger]="note.tone === 'danger'">
                {{ note.text }}
              </div>
            }
            <div class="form-text">{{ avatarRules }} The API downloads the image to check it when you save.</div>
          </div>
        </div>
      </div>

      <div class="col-12">
        <label class="form-label" [for]="id('zone')">Time zone</label>
        <select
          [id]="id('zone')"
          class="form-select"
          [class.is-invalid]="message('timezone')"
          [ngModel]="d.timezone ?? ''"
          [ngModelOptions]="{ standalone: true }"
          (ngModelChange)="set('timezone', $event || null)"
        >
          <option value="">Not set: each device uses its own time zone</option>
          @if (unlistedZone(); as zone) {
            <option [value]="zone">{{ zone }}</option>
          }
          <option value="UTC">UTC · GMT+00:00</option>
          @for (group of groups; track group.region) {
            <optgroup [label]="group.region">
              @for (zone of group.zones; track zone.id) {
                <option [value]="zone.id">{{ zone.label }} · {{ zone.offset }}</option>
              }
            </optgroup>
          }
        </select>
        <div class="invalid-feedback">{{ message('timezone') }}</div>
        <div class="form-text">
          @if (d.timezone) {
            Dates and times are always shown in <span class="font-mono">{{ d.timezone }}</span> for this user, on every
            device{{ nowIn(d.timezone) ? '; it is ' + nowIn(d.timezone) + ' there now' : '' }}.
          } @else {
            Each device shows dates and times in its own zone (this one is in <span class="font-mono">{{ device() }}</span>).
          }
        </div>
      </div>
    </div>
  `,
})
export class ProfileFormFields {
  readonly draft = model.required<ProfileDraft>();
  /** Field errors from the API, keyed by JSON field name. Each is hidden once its field changes. */
  readonly serverErrors = input<Record<string, string[]>>({});
  /** Prefix of the element ids, so two forms never share one. */
  readonly idPrefix = input('profile');

  protected readonly device = inject(TimeZoneService).device;
  protected readonly groups = timeZoneGroups();
  protected readonly nameMax = NAME_MAX_LENGTH;
  protected readonly urlMax = AVATAR_URL_MAX_LENGTH;
  protected readonly avatarRules = AVATAR_RULES;

  private readonly touched = signal<ReadonlySet<Field>>(new Set());
  /** Fields edited since the API's errors arrived. */
  private readonly edited = linkedSignal<Record<string, string[]>, ReadonlySet<Field>>({
    source: this.serverErrors,
    computation: () => new Set(),
  });
  private readonly problems = computed(() => profileProblems(this.draft()));

  /** The avatar URL in the preview: the typed one, once it is a valid URL and typing has paused. */
  protected readonly previewUrl = signal<string | null>(null);
  protected readonly image = signal<ImageState | null>(null);
  private typing = false;

  protected readonly previewName = computed(() => avatarName({ ...this.draft(), userName: '?' }));
  protected readonly imageNote = computed<{ text: string; tone: 'muted' | 'warning' | 'danger' } | null>(() => {
    const url = this.previewUrl();
    const image = this.image();
    if (!url) return null;
    if (!image || image.url !== url) return { text: 'Loading the preview…', tone: 'muted' };
    if (!image.size) return { text: 'This browser could not load the image; check the URL.', tone: 'warning' };
    const problem = avatarSizeProblem(image.size.width, image.size.height);
    return problem ? { text: problem, tone: 'danger' } : { text: `${image.size.width} × ${image.size.height} pixels.`, tone: 'muted' };
  });

  /** The draft's zone, when the zone list of this browser does not have it. */
  protected readonly unlistedZone = computed(() => {
    const zone = this.draft().timezone;
    if (!zone || zone === 'UTC') return null;
    return this.groups.some((group) => group.zones.some((option) => option.id === zone)) ? null : zone;
  });

  constructor() {
    // The first URL (an existing avatar) is previewed at once; typed ones after a pause.
    effect((onCleanup) => {
      const url = this.draft().avatarUrl.trim();
      const next = url && !avatarUrlProblem(url) ? url : null;
      if (!this.typing) {
        this.previewUrl.set(next);
        return;
      }
      const timer = setTimeout(() => this.previewUrl.set(next), 600);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected id(field: string): string {
    return `${this.idPrefix()}-${field}`;
  }

  protected set(field: Field, value: string | null): void {
    if (field === 'avatarUrl') this.typing = true;
    this.edited.update((fields) => new Set(fields).add(field));
    this.draft.update((draft) => ({ ...draft, [field]: value }));
  }

  protected touch(field: Field): void {
    this.touched.update((fields) => new Set(fields).add(field));
  }

  /** The API's error for the field until it is edited, else the local check's once it was visited. */
  protected message(field: Field): string | null {
    const server = this.serverErrors()[field];
    if (server?.length && !this.edited().has(field)) return server.join(' ');
    return this.touched().has(field) ? (this.problems()[field] ?? null) : null;
  }

  /** The time now in the zone ("4:38 PM"), or '' if this browser does not know the zone. */
  protected nowIn(zone: string): string {
    return isSupportedTimeZone(zone) ? formatDateTime(Date.now(), 'shortTime', zone) : '';
  }
}
