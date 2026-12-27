import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** The Milky Cat mark: the peeking-cat photo in a rounded square, matching the app icon. */
@Component({
  selector: 'app-brand-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'd-inline-block',
    '[class.glow]': 'glow()',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
  },
  template: `<img src="images/brand-logo.webp" alt="Milky Cat" [width]="size()" [height]="size()" decoding="async" />`,
  styleUrl: './brand-logo.scss',
})
export class BrandLogo {
  readonly size = input(40);
  readonly glow = input(true);
}
