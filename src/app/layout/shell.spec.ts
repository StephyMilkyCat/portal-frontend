import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, Routes, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../app.routes';
import { AuthService } from '../core/auth/auth.service';
import { PwaService } from '../core/pwa/pwa.service';
import { TimeZoneService } from '../core/time/time-zone.service';
import { VaultLock } from '../totp/vault-lock';
import { VaultLockIndicator } from '../totp/vault-lock-indicator';
import { Shell } from './shell';

@Component({ template: '' })
class Blank {}

@Component({ selector: 'app-vault-lock-indicator', template: '' })
class VaultLockIndicatorStub {}

/** The app's shape: sign-in outside the shell, Home, a page with a sub-page, and a page of its own. */
const ROUTES: Routes = [
  { path: 'login', title: 'Sign in', component: Blank },
  {
    path: '',
    component: Shell,
    children: [
      { path: '', pathMatch: 'full', title: 'Home', component: Blank },
      { path: 'refuels', title: 'Refuels', component: Blank },
      { path: 'refuels/new', title: 'Log a refuel', data: { parent: 'refuels' }, component: Blank },
      { path: 'admin/users', title: 'Users', component: Blank },
    ],
  },
];

async function open(url: string) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(ROUTES),
      provideLocationMocks(),
      {
        provide: AuthService,
        useValue: {
          loadProfileOnce: vi.fn(),
          isAdmin: signal(false),
          avatarName: signal('ada'),
          avatarUrl: signal(null),
          displayName: signal('Ada'),
          profile: signal(null),
          userName: signal('ada'),
        },
      },
      { provide: PwaService, useValue: { online: signal(true), canInstall: signal(false) } },
      { provide: TimeZoneService, useValue: { zone: signal('Europe/London'), followsAccount: signal(true) } },
      { provide: VaultLock, useValue: { unlocked: signal(false) } },
    ],
  });
  TestBed.overrideComponent(Shell, { remove: { imports: [VaultLockIndicator] }, add: { imports: [VaultLockIndicatorStub] } });
  const harness = await RouterTestingHarness.create(url);
  const element = harness.fixture.nativeElement as HTMLElement;
  return {
    harness,
    router: TestBed.inject(Router),
    location: TestBed.inject(Location),
    crumbs: () =>
      [...element.querySelectorAll('.crumbs li')].map((item) => ({
        text: item.textContent!.replace(/\s+/g, ' ').trim(),
        link: item.querySelector('a')?.getAttribute('href') ?? null,
        current: item.getAttribute('aria-current'),
      })),
    backButton: () => element.querySelector<HTMLButtonElement>('.topbar button[aria-label="Back"]'),
    settle: async () => {
      harness.detectChanges();
      await harness.fixture.whenStable();
    },
  };
}

/** A browser with the Navigation API, whose tab has these entries on the app's origin, the last one open. */
function navigationApi(paths: string[]): void {
  const urls = paths.map((path) => `http://localhost${path}`);
  Object.defineProperty(window, 'navigation', {
    configurable: true,
    value: { currentEntry: { index: urls.length - 1, url: urls.at(-1) }, entries: () => urls.map((url) => ({ url })) },
  });
}

describe('shell, on phones', () => {
  afterEach(() => {
    delete (window as { navigation?: unknown }).navigation;
  });

  it("shows the page's place in the hierarchy above it, and a back button on every page but Home", async () => {
    const view = await open('/');
    expect(view.crumbs()).toEqual([{ text: 'Home', link: null, current: 'page' }]);
    expect(view.backButton()).toBeNull();

    await view.harness.navigateByUrl('/refuels/new');
    await view.settle();
    expect(view.crumbs()).toEqual([
      { text: 'Home', link: '/', current: null },
      { text: 'Refuels', link: '/refuels', current: null },
      { text: 'Log a refuel', link: null, current: 'page' },
    ]);
    expect(view.backButton()).not.toBeNull();

    await view.harness.navigateByUrl('/admin/users');
    await view.settle();
    expect(view.crumbs().map((crumb) => crumb.text)).toEqual(['Home', 'Users']);
  });

  it("goes back to the previous page by the tab's history, past the same page's other entries and signing in", async () => {
    const view = await open('/refuels?page=2');
    const go = vi.spyOn(view.location, 'historyGo').mockImplementation(() => undefined);
    navigationApi(['/', '/login', '/refuels', '/refuels?page=2']);

    view.backButton()!.click();

    expect(go).toHaveBeenCalledWith(-3);
  });

  it('goes up to the parent page when there is no previous one, or no Navigation API to tell', async () => {
    const view = await open('/refuels/new');
    navigationApi(['/login', '/refuels/new']);

    view.backButton()!.click();
    await view.settle();
    expect(view.router.url).toBe('/refuels');

    delete (window as { navigation?: unknown }).navigation;
    view.backButton()!.click();
    await view.settle();
    expect(view.router.url).toBe('/');
  });

  it("names a sibling page, with a title, as each page's parent", () => {
    const pages = routes.find((route) => route.component === Shell)!.children!;
    const parents = pages.filter((page) => page.data?.['parent']).map((page) => [page.path, page.data!['parent']]);

    expect(parents).toEqual([
      ['vault/new', 'vault'],
      ['vault/:id', 'vault'],
      ['refuels/new', 'refuels'],
      ['admin/email-recipients/:id', 'admin/email-recipients'],
    ]);
    for (const [, parent] of parents) {
      expect(typeof pages.find((page) => page.path === parent)?.title, parent).toBe('string');
    }
  });
});
