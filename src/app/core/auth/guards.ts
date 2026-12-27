import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from './auth.service';

/**
 * Signed-in users only; everyone else goes to /login and comes back afterwards. The home page needs
 * no returnUrl: signing in lands there anyway.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  return auth.isAuthenticated()
    ? true
    : inject(Router).createUrlTree(['/login'], { queryParams: state.url === '/' ? {} : { returnUrl: state.url } });
};

/** The login page is only for signed-out users; signed-in users go to the home page. */
export const guestGuard: CanActivateFn = () =>
  inject(AuthService).isAuthenticated() ? inject(Router).createUrlTree(['/']) : true;

/** Administrators only (the API checks again on every request); everyone else goes to the home page. */
export const adminGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const profile = auth.profile() ?? (await auth.loadProfile());
  return profile?.role === 'administrator' ? true : router.createUrlTree(['/']);
};
