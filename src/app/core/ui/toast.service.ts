import { Injectable, signal } from '@angular/core';

export type ToastKind = 'success' | 'danger' | 'info' | 'warning';

export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
  delay: number;
}

const ICONS: Record<ToastKind, string> = {
  success: 'bi-check-circle-fill',
  danger: 'bi-exclamation-octagon-fill',
  info: 'bi-info-circle-fill',
  warning: 'bi-exclamation-triangle-fill',
};

/** App-wide notifications, rendered by <app-toaster>. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  readonly toasts = signal<Toast[]>([]);

  success(title: string, message?: string): void {
    this.show('success', title, message);
  }

  error(title: string, message?: string): void {
    this.show('danger', title, message, 7000);
  }

  info(title: string, message?: string): void {
    this.show('info', title, message);
  }

  warning(title: string, message?: string): void {
    this.show('warning', title, message, 6000);
  }

  dismiss(id: number): void {
    this.toasts.update((toasts) => toasts.filter((toast) => toast.id !== id));
  }

  icon(kind: ToastKind): string {
    return ICONS[kind];
  }

  private show(kind: ToastKind, title: string, message?: string, delay = 4500): void {
    const toast: Toast = { id: this.nextId++, kind, title, message, delay };
    this.toasts.update((toasts) => [...toasts.slice(-4), toast]);
  }
}
