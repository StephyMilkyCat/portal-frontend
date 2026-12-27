import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

/** A deterministic hue pair for a name, so each issuer or user keeps its colours. */
export function nameHues(name: string): [number, number] {
  let hash = 0;
  for (const char of name.toLowerCase()) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  const first = hash % 360;
  return [first, (first + 40 + (hash >> 9) % 80) % 360];
}

export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const letters = words.length === 1 ? [...words[0]].slice(0, 2) : [[...words[0]][0], [...words[1]][0]];
  return letters.join('').toUpperCase();
}

/** The natural size of an image that loaded. */
export interface ImageSize {
  url: string;
  width: number;
  height: number;
}

/**
 * A rounded monogram with a gradient derived from the name, or the given image, cropped to fill the
 * box whatever its own size. An image that fails to load falls back to the monogram until the URL
 * changes. Images are requested without a referrer.
 */
@Component({
  selector: 'app-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'avatar',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.font-size.px]': 'size() * 0.38',
    '[style.border-radius.px]': 'size() * (round() ? 0.5 : 0.3)',
    '[style.background]': 'background()',
  },
  template: `
    @if (showImage()) {
      <img
        [src]="imageUrl()"
        alt=""
        referrerpolicy="no-referrer"
        loading="lazy"
        decoding="async"
        draggable="false"
        (load)="onLoad($event)"
        (error)="onError()"
      />
    } @else {
      <span>{{ letters() }}</span>
    }
  `,
  styleUrl: './avatar.scss',
})
export class Avatar {
  readonly name = input.required<string>();
  readonly imageUrl = input<string | null>(null);
  readonly size = input(44);
  readonly round = input(false);

  /** The image loaded, with its natural size. */
  readonly loaded = output<ImageSize>();
  /** The image could not be loaded; the monogram is shown instead. */
  readonly failed = output<string>();

  private readonly failedUrl = signal<string | null>(null);
  protected readonly showImage = computed(() => {
    const url = this.imageUrl();
    return !!url && url !== this.failedUrl();
  });
  protected readonly letters = computed(() => initials(this.name()));
  protected readonly background = computed(() => {
    const [a, b] = nameHues(this.name());
    return `linear-gradient(135deg, hsl(${a} 80% 62%), hsl(${b} 75% 45%))`;
  });

  protected onLoad(event: Event): void {
    const image = event.target as HTMLImageElement;
    this.loaded.emit({ url: this.imageUrl() ?? '', width: image.naturalWidth, height: image.naturalHeight });
  }

  protected onError(): void {
    const url = this.imageUrl();
    this.failedUrl.set(url);
    if (url) this.failed.emit(url);
  }
}
