import { DOCUMENT, Location } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

/** A page in the trail: its title, and the URL that opens it. */
export interface Crumb {
  label: string;
  url: string;
}

/** The Navigation API, where the browser has it: this tab's history entries on the app's origin. */
interface NavigationHistory {
  readonly currentEntry: { readonly index: number; readonly url: string | null } | null;
  entries(): readonly { readonly url: string | null }[];
}

/** History entries that are no page to go back to. */
const NOT_PAGES = ['/login'];

/**
 * Where the signed-in page sits, for the phone layout: its trail from Home (the breadcrumbs) and the way
 * back. A route names its parent with `data.parent`, a sibling route's path; Home starts every trail.
 */
@Injectable({ providedIn: 'root' })
export class PageTrail {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);

  /** Home first and the current page last; Home alone on Home. */
  readonly crumbs = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.trail()),
    ),
    { initialValue: this.trail() },
  );

  /**
   * Back to the previous page: the latest entry of this tab's history that is another page of the app
   * (a list's filters and pages are the same page). Without one, or in a browser without the Navigation
   * API, up to the page's parent.
   */
  back(): void {
    const steps = this.stepsBack();
    if (steps) {
      this.location.historyGo(-steps);
    } else {
      void this.router.navigateByUrl(this.crumbs().at(-2)?.url ?? '/');
    }
  }

  private trail(): Crumb[] {
    let route = this.router.routerState.snapshot.root;
    while (route.firstChild) route = route.firstChild;
    const home: Crumb = { label: 'Home', url: '/' };
    if (!route.routeConfig?.path) return [home]; // Home (path ''), or before the first navigation
    const trail: Crumb[] = [{ label: route.title ?? route.routeConfig.path, url: this.router.url }];
    const siblings = route.parent?.routeConfig?.children ?? [];
    let parent: unknown = route.data['parent'];
    while (typeof parent === 'string') {
      const config = siblings.find((sibling) => sibling.path === parent);
      if (!config) break;
      trail.unshift({ label: typeof config.title === 'string' ? config.title : parent, url: `/${parent}` });
      parent = config.data?.['parent'];
    }
    return [home, ...trail];
  }

  /** How many entries back the previous page is, by the Navigation API; null when it cannot tell. */
  private stepsBack(): number | null {
    const navigation = (this.document.defaultView as unknown as { navigation?: NavigationHistory } | null)?.navigation;
    const current = navigation?.currentEntry;
    if (!navigation || !current?.url) return null;
    const here = new URL(current.url).pathname; // the page, whatever its query
    const notPages = NOT_PAGES.map((path) => this.location.prepareExternalUrl(path));
    const entries = navigation.entries();
    for (let index = current.index - 1; index >= 0; index--) {
      const url = entries[index]?.url;
      if (!url) return null;
      const path = new URL(url).pathname;
      if (path !== here && !notPages.includes(path)) return current.index - index;
    }
    return null;
  }
}
