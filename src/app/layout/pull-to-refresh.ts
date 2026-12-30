import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, InjectionToken, computed, inject, signal } from '@angular/core';

/** What letting go of a long enough pull does: reload the page. A token, so that tests can stand in. */
export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.location.reload();
  },
});

/** The phone layout, with the top bar (the sidebar takes over from lg). */
const PHONE_LAYOUT = '(max-width: 991.98px)';
/** Touches that start here are another gesture's: the map pans; dialogs, menus and their backdrops are their own. */
const OTHER_GESTURES = '.leaflet-container, .modal, .modal-backdrop, .offcanvas, .offcanvas-backdrop, .dropdown-menu';
/** The icon comes down half as far as the finger, and at most this far (px). */
const RESISTANCE = 0.5;
const MAX_PULL = 96;
/** How far it must come for letting go to reload (px). */
const THRESHOLD = 64;

/**
 * Pull to reload, in the phone layout. With the page scrolled to the top, pulling it down brings a reload
 * icon out from under the top bar, turning as it comes; letting go once it has come far enough reloads the
 * page, and before that puts it back. The page holds still meanwhile, so a browser's own pull to refresh
 * (a tab has one; the installed app has none) gives way to this one.
 */
@Component({
  selector: 'app-pull-to-refresh',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pull"
      [class.dragging]="dragging()"
      [class.ready]="ready()"
      [class.reloading]="reloading()"
      [style.--pull]="distance() + 'px'"
      [style.opacity]="opacity()"
      aria-hidden="true"
    >
      <i class="bi bi-arrow-clockwise" [style.rotate]="rotation() + 'deg'"></i>
    </div>
  `,
  styleUrl: './pull-to-refresh.scss',
})
export class PullToRefresh {
  private readonly document = inject(DOCUMENT);
  private readonly reload = inject(RELOAD_PAGE);

  /** How far the icon has come down (px). */
  protected readonly distance = signal(0);
  /** A finger is on it: it follows without easing. */
  protected readonly dragging = signal(false);
  protected readonly reloading = signal(false);
  protected readonly ready = computed(() => this.distance() >= THRESHOLD);
  protected readonly opacity = computed(() => Math.min(1, this.distance() / THRESHOLD));
  protected readonly rotation = computed(() => Math.min(1, this.distance() / THRESHOLD) * 270);

  /** The touch that may be a pull: where it started, and whether it has become one. */
  private gesture: { x: number; y: number; pulling: boolean } | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    const listen = <K extends keyof DocumentEventMap>(
      type: K,
      listener: (event: DocumentEventMap[K]) => void,
      options: AddEventListenerOptions,
    ) => {
      this.document.addEventListener(type, listener, options);
      destroyRef.onDestroy(() => this.document.removeEventListener(type, listener, options));
    };
    listen('touchstart', (event) => this.start(event), { passive: true });
    // Not passive: a pull holds the page still, rather than letting it scroll, bounce or refresh itself.
    listen('touchmove', (event) => this.move(event), { passive: false });
    listen('touchend', () => this.end(), { passive: true });
    listen('touchcancel', () => this.cancel(), { passive: true });
  }

  private start(event: TouchEvent): void {
    this.gesture = null;
    if (this.reloading() || event.touches.length !== 1 || !this.phoneLayout() || this.scrolled()) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(OTHER_GESTURES) || this.inScrolledArea(target)) return;
    const touch = event.touches[0];
    this.gesture = { x: touch.clientX, y: touch.clientY, pulling: false };
  }

  private move(event: TouchEvent): void {
    const gesture = this.gesture;
    const touch = event.touches[0];
    if (!gesture || !touch) return;
    const dx = touch.clientX - gesture.x;
    const dy = touch.clientY - gesture.y;
    if (!gesture.pulling) {
      if (!dx && !dy) return;
      // Decided by the first move: down more than sideways is a pull; anything else, a scroll or a swipe.
      if (dy <= 0 || Math.abs(dx) > dy || this.scrolled()) {
        this.gesture = null;
        return;
      }
      gesture.pulling = true;
      this.dragging.set(true);
    }
    if (dy <= 0) {
      this.distance.set(0); // back above where it started: the page may scroll again
      return;
    }
    if (event.cancelable) event.preventDefault();
    this.distance.set(Math.min(MAX_PULL, dy * RESISTANCE));
  }

  private end(): void {
    const pulled = this.gesture?.pulling;
    this.gesture = null;
    this.dragging.set(false);
    if (!pulled) return;
    if (this.ready()) {
      this.reloading.set(true);
      this.distance.set(THRESHOLD);
      setTimeout(() => this.reload(), 150); // a moment for the icon to start turning
    } else {
      this.distance.set(0);
    }
  }

  private cancel(): void {
    this.gesture = null;
    this.dragging.set(false);
    if (!this.reloading()) this.distance.set(0);
  }

  private phoneLayout(): boolean {
    return this.document.defaultView?.matchMedia?.(PHONE_LAYOUT).matches ?? false;
  }

  private scrolled(): boolean {
    return (this.document.defaultView?.scrollY ?? 0) > 0;
  }

  /** Whether the touch is in an area of its own that has been scrolled down: that area scrolls back up first. */
  private inScrolledArea(target: Element | null): boolean {
    for (let element = target; element && element !== this.document.body; element = element.parentElement) {
      if (element.scrollTop > 0) return true;
    }
    return false;
  }
}
