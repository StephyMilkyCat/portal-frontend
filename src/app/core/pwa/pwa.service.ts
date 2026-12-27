import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter, interval } from 'rxjs';

/** Chromium's install prompt event (not yet in TypeScript's DOM library). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Progressive web app state: connectivity, installability and service worker updates. */
@Injectable({ providedIn: 'root' })
export class PwaService {
  private readonly updates = inject(SwUpdate);
  private installPrompt: BeforeInstallPromptEvent | null = null;

  readonly online = signal(navigator.onLine);
  readonly canInstall = signal(false);
  readonly updateReady = signal(false);
  readonly standalone = signal(matchMedia('(display-mode: standalone)').matches);

  constructor() {
    const destroyRef = inject(DestroyRef);
    const onOnline = () => this.online.set(true);
    const onOffline = () => this.online.set(false);
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      this.installPrompt = event as BeforeInstallPromptEvent;
      this.canInstall.set(true);
    };
    const onInstalled = () => {
      this.installPrompt = null;
      this.canInstall.set(false);
      this.standalone.set(true);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);
    destroyRef.onDestroy(() => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    });

    if (this.updates.isEnabled) {
      this.updates.versionUpdates
        .pipe(filter((event): event is VersionReadyEvent => event.type === 'VERSION_READY'))
        .subscribe(() => this.updateReady.set(true));
      this.updates.unrecoverable.subscribe(() => document.location.reload());
      // Look for a new version every 30 minutes while the app stays open.
      interval(30 * 60 * 1000).subscribe(() => void this.updates.checkForUpdate().catch(() => false));
    }
  }

  async install(): Promise<void> {
    if (!this.installPrompt) return;
    await this.installPrompt.prompt();
    await this.installPrompt.userChoice;
    this.installPrompt = null;
    this.canInstall.set(false);
  }

  /** Activates the downloaded version by reloading the page. */
  applyUpdate(): void {
    document.location.reload();
  }
}
