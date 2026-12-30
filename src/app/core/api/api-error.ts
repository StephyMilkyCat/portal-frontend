import { HttpErrorResponse } from '@angular/common/http';

/** An RFC 9457 Problem Details object, as the API puts it in the envelope's `data` on errors. */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  errors?: Record<string, string[]>;
  traceId?: string;
  /** POST /refuels' 409: the price row in effect at the refuel time, instead of the one sent. */
  currentPrice?: { fuelPricingId: string; price: number; effectiveAtUtc: string };
}

/** An API failure, with the Problem Details the server sent (if any). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: ProblemDetails = {},
  ) {
    super(ApiError.describe(status, problem));
    this.name = 'ApiError';
  }

  /** Field errors keyed by JSON field name ("$" for the body as a whole). */
  get fieldErrors(): Record<string, string[]> {
    return this.problem.errors ?? {};
  }

  /** Every field error message, flattened. */
  get messages(): string[] {
    return Object.values(this.fieldErrors).flat();
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }

  static from(error: unknown): ApiError {
    if (error instanceof ApiError) return error;
    if (error instanceof HttpErrorResponse) {
      const body = error.error as { data?: ProblemDetails } | null;
      const problem = body && typeof body === 'object' && body.data ? body.data : {};
      return new ApiError(error.status, problem);
    }
    return new ApiError(0, { title: error instanceof Error ? error.message : 'Unexpected error' });
  }

  private static describe(status: number, problem: ProblemDetails): string {
    if (status === 0) return 'Cannot reach the Portal API. Check your connection.';
    if (status === 429) return 'Too many attempts. Please wait a minute and try again.';
    if (status === 503) return 'The service is temporarily unavailable. Please try again shortly.';
    const details = Object.values(problem.errors ?? {}).flat();
    if (details.length) return details.join(' ');
    return problem.title ?? `Request failed (${status}).`;
  }
}
