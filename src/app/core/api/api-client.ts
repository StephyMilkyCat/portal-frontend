import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AppConfig } from '../config/app-config';
import { ApiError } from './api-error';

/** Every JSON response of the API is wrapped as {"success", "data"} (API spec §10.4). */
interface Envelope<T> {
  success: boolean;
  data: T;
}

/** Requests that must not carry the access token (login and refresh use their own credentials). */
export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  params?: Record<string, string | number>;
  anonymous?: boolean;
}

/**
 * Thin, promise-based client for the Portal API. It unwraps the response envelope and turns every
 * failure into an ApiError carrying the Problem Details.
 */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly config = inject(AppConfig);

  get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('GET', path, undefined, options);
  }

  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('POST', path, body, options);
  }

  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('PUT', path, body, options);
  }

  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('PATCH', path, body, options);
  }

  delete<T = void>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('DELETE', path, undefined, options);
  }

  /** True for URLs of the Portal API (used by the auth interceptor). */
  isApiUrl(url: string): boolean {
    return url.startsWith(`${this.config.apiBaseUrl}/`);
  }

  private async request<T>(method: Method, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
    try {
      const envelope = await firstValueFrom(
        this.http.request<Envelope<T> | null>(method, `${this.config.apiBaseUrl}${path}`, {
          body,
          params: options.params,
          context: new HttpContext().set(SKIP_AUTH, options.anonymous ?? false),
        }),
      );
      // 204 No Content has no envelope.
      return (envelope?.data ?? undefined) as T;
    } catch (error) {
      throw ApiError.from(error);
    }
  }
}
