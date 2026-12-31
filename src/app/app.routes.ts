import { Routes } from '@angular/router';

import { adminGuard, authGuard, guestGuard } from './core/auth/guards';
import { Shell } from './layout/shell';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Sign in',
    canActivate: [guestGuard],
    loadComponent: () => import('./auth/login-page').then((m) => m.LoginPage),
  },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    // A page's parent in the hierarchy (the breadcrumbs on phones) is data.parent, a sibling's path; Home is
    // every page's root.
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Home',
        loadComponent: () => import('./home/home-page').then((m) => m.HomePage),
      },
      {
        path: 'vault',
        title: 'Vault',
        loadComponent: () => import('./totp/vault-page').then((m) => m.VaultPage),
      },
      {
        path: 'vault/new',
        title: 'Add a secret',
        data: { parent: 'vault' },
        loadComponent: () => import('./totp/add-secret-page').then((m) => m.AddSecretPage),
      },
      {
        path: 'vault/:id',
        title: 'Secret',
        data: { parent: 'vault' },
        loadComponent: () => import('./totp/secret-page').then((m) => m.SecretPage),
      },
      {
        path: 'refuels',
        title: 'Refuels',
        loadComponent: () => import('./refuel/refuels-page').then((m) => m.RefuelsPage),
      },
      {
        path: 'refuels/new',
        title: 'Log a refuel',
        data: { parent: 'refuels' },
        loadComponent: () => import('./refuel/add-refuel-page').then((m) => m.AddRefuelPage),
      },
      {
        path: 'admin/users',
        title: 'Users',
        canActivate: [adminGuard],
        loadComponent: () => import('./admin/users-page').then((m) => m.UsersPage),
      },
      {
        path: 'admin/email-recipients',
        title: 'Email recipients',
        canActivate: [adminGuard],
        loadComponent: () => import('./admin/email-groups-page').then((m) => m.EmailGroupsPage),
      },
      {
        path: 'admin/email-recipients/:id',
        title: 'Recipient group',
        canActivate: [adminGuard],
        data: { parent: 'admin/email-recipients' },
        loadComponent: () => import('./admin/email-group-page').then((m) => m.EmailGroupPage),
      },
    ],
  },
  {
    path: '**',
    title: 'Not found',
    loadComponent: () => import('./layout/not-found-page').then((m) => m.NotFoundPage),
  },
];
