import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';

import { ApiClient, SKIP_AUTH } from '../api/api-client';
import { AuthService } from './auth.service';

const withToken = (request: HttpRequest<unknown>, token: string | null) =>
  token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;

/**
 * Adds the access token to every API request (except login and refresh). On a 401 it refreshes the
 * token once and retries; if the refresh fails too, AuthService ends the session.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const api = inject(ApiClient);
  const auth = inject(AuthService);
  if (request.context.get(SKIP_AUTH) || !api.isApiUrl(request.url)) return next(request);

  let sentToken: string | null = null;
  return from(auth.accessToken()).pipe(
    switchMap((token) => {
      sentToken = token;
      return next(withToken(request, token));
    }),
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || !sentToken) {
        return throwError(() => error);
      }
      return from(auth.refresh(sentToken)).pipe(
        switchMap((session) => (session ? next(withToken(request, session.accessToken)) : throwError(() => error))),
      );
    }),
  );
};
