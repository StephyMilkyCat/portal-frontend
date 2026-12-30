import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { Profile } from '../core/auth/auth.models';
import { AuthService } from '../core/auth/auth.service';
import { HomePage, greeting } from './home-page';

async function render(profile: Partial<Profile> | null) {
  const state = signal(profile as Profile | null);
  const auth = {
    profile: state.asReadonly(),
    displayName: computed(() => state()?.userName ?? 'ada'),
    isAdmin: computed(() => state()?.role === 'administrator'),
  };
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: auth }] });
  const fixture = TestBed.createComponent(HomePage);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  return {
    title: () => element.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim(),
    shortcuts: () => [...element.querySelectorAll('a.tile')].map((link) => link.getAttribute('href')),
  };
}

describe('home page', () => {
  it('greets by the time of day', () => {
    expect([0, 4, 5, 11, 12, 17, 18, 23].map(greeting)).toEqual([
      'Good evening',
      'Good evening',
      'Good morning',
      'Good morning',
      'Good afternoon',
      'Good afternoon',
      'Good evening',
      'Good evening',
    ]);
  });

  it('greets by first name and links to the vault and the refuels', async () => {
    const view = await render({ userName: 'ada', firstName: 'Ada', role: 'user' });
    expect(view.title()).toMatch(/^Good (morning|afternoon|evening), Ada$/);
    expect(view.shortcuts()).toEqual(['/vault', '/vault/new', '/refuels']);
  });

  it('adds the users page for administrators, and uses the user name until the profile loads', async () => {
    expect((await render({ userName: 'root', firstName: 'Root', role: 'administrator' })).shortcuts()).toEqual([
      '/vault',
      '/vault/new',
      '/refuels',
      '/admin/users',
    ]);
    TestBed.resetTestingModule();
    expect((await render(null)).title()).toMatch(/, ada$/);
  });
});
