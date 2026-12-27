import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { UserRole } from '../core/auth/auth.models';
import { RoleList } from './admin.models';
import { RoleField, roleOptions } from './role-field';
import { UsersApi } from './users-api';

@Component({
  imports: [RoleField],
  template: `<app-role-field [(value)]="role" inputId="role" [lockedReason]="locked" />`,
})
class Host {
  readonly role = signal<UserRole | null>(null);
  locked: string | null = null;
}

const LIST: RoleList = { roles: ['administrator', 'read_only', 'user'], defaultRole: 'user' };

/** Waits for the role list (a promise) and the change detection after it. */
async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

async function render(roles: () => Promise<RoleList>, setup: (host: Host) => void = () => undefined) {
  TestBed.configureTestingModule({ providers: [{ provide: UsersApi, useValue: { roles } }] });
  const fixture = TestBed.createComponent(Host);
  setup(fixture.componentInstance);
  await settle(fixture);
  const element = fixture.nativeElement as HTMLElement;
  const select = element.querySelector('select') as HTMLSelectElement;
  return {
    fixture,
    host: fixture.componentInstance,
    element,
    select,
    labels: () => [...select.options].map((option) => option.textContent?.trim()),
    selected: () => select.selectedOptions[0]?.textContent?.trim(),
  };
}

describe('role field', () => {
  it('offers the API roles, after a chosen role the API no longer lists', () => {
    expect(roleOptions(['administrator', 'user'], 'user')).toEqual(['administrator', 'user']);
    expect(roleOptions(['administrator', 'user'], null)).toEqual(['administrator', 'user']);
    expect(roleOptions(['administrator', 'user'], 'legacy')).toEqual(['legacy', 'administrator', 'user']);
  });

  it('gives a new user the API default and lists every role by its label', async () => {
    const view = await render(async () => LIST);

    expect(view.host.role()).toBe('user');
    expect(view.labels()).toEqual(['Administrator', 'Read Only', 'User']);
    expect(view.selected()).toBe('User');
    expect(view.select.disabled).toBe(false);
  });

  it('keeps the role it is given, also one the API no longer lists', async () => {
    const admin = await render(async () => LIST, (host) => host.role.set('administrator'));
    expect(admin.host.role()).toBe('administrator');
    expect(admin.selected()).toBe('Administrator');
    expect(admin.element.querySelector('label .bi-stars')).not.toBeNull();

    TestBed.resetTestingModule();
    const legacy = await render(async () => LIST, (host) => host.role.set('legacy'));
    expect(legacy.host.role()).toBe('legacy');
    expect(legacy.labels()).toEqual(['Legacy', 'Administrator', 'Read Only', 'User']);
    expect(legacy.selected()).toBe('Legacy');
  });

  it('is disabled, with the reason, when the role cannot be changed', async () => {
    const view = await render(async () => LIST, (host) => {
      host.role.set('administrator');
      host.locked = 'You cannot change your own role.';
    });

    expect(view.select.disabled).toBe(true);
    expect(view.element.textContent).toContain('You cannot change your own role.');
  });

  it('says when the roles could not be loaded, and tries again', async () => {
    let calls = 0;
    const view = await render(() => (calls++ === 0 ? Promise.reject(new Error('offline')) : Promise.resolve(LIST)));

    expect(view.host.role()).toBeNull();
    expect(view.select.disabled).toBe(true);
    expect(view.element.textContent).toContain('The roles could not be loaded: Cannot reach the Portal API.');

    (view.element.querySelector('button') as HTMLButtonElement).click();
    await settle(view.fixture);
    expect(view.host.role()).toBe('user');
    expect(view.select.disabled).toBe(false);
    expect(view.element.textContent).not.toContain('could not be loaded');
  });
});
