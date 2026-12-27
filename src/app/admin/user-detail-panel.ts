import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NgbActiveOffcanvas, NgbModal, NgbNavModule, NgbTooltip } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { avatarName, fullName, roleLabel } from '../core/auth/auth.models';
import { isSupportedTimeZone, utcOffset } from '../core/time/time-zones';
import { ConfirmService } from '../core/ui/confirm.service';
import { ToastService } from '../core/ui/toast.service';
import { Avatar } from '../shared/avatar';
import { DateTimePipe } from '../shared/date-time.pipe';
import { RelativeTimePipe } from '../shared/relative-time.pipe';
import { describeUserAgent } from '../shared/user-agent';
import { AdminUser, UserActivityInfo, UserSessionInfo } from './admin.models';
import { describeActivity } from './activity-format';
import { EditUserModal } from './edit-user-modal';
import { UsersApi } from './users-api';

/** A user's profile, sessions and activity timeline, in an off-canvas panel. */
@Component({
  selector: 'app-user-detail-panel',
  imports: [NgbNavModule, NgbTooltip, Avatar, DateTimePipe, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-detail-panel.html',
  styleUrl: './user-detail-panel.scss',
})
export class UserDetailPanel {
  protected readonly panel = inject(NgbActiveOffcanvas);
  private readonly api = inject(UsersApi);
  private readonly modal = inject(NgbModal);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);

  readonly user = signal<AdminUser | null>(null);
  private onChange: (user: AdminUser) => void = () => undefined;
  protected tab: 'sessions' | 'activity' = 'sessions';

  protected readonly sessions = signal<UserSessionInfo[]>([]);
  protected readonly activities = signal<UserActivityInfo[]>([]);
  protected readonly loadingSessions = signal(true);
  protected readonly loadingActivities = signal(true);
  protected readonly moreActivities = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly describeUserAgent = describeUserAgent;
  protected readonly describeActivity = describeActivity;
  protected readonly fullName = fullName;
  protected readonly avatarName = avatarName;
  protected readonly roleLabel = roleLabel;

  private static readonly PAGE = 30;

  /** Called by the opener with the user to show, and what to call when the panel changes the user. */
  init(user: AdminUser, onChange?: (user: AdminUser) => void): void {
    this.user.set(user);
    if (onChange) this.onChange = onChange;
    void this.loadSessions();
    void this.loadActivities();
  }

  protected async edit(): Promise<void> {
    const user = this.user();
    if (!user) return;
    const ref = this.modal.open(EditUserModal, { centered: true, scrollable: true, size: 'lg' });
    (ref.componentInstance as EditUserModal).init(user);
    try {
      const updated = (await ref.result) as AdminUser;
      this.user.set(updated);
      this.onChange(updated);
      this.toasts.success('User saved', `${fullName(updated)} (${updated.userName}) was updated.`);
      void this.loadActivities();
    } catch {
      // dismissed
    }
  }

  /** "Asia/Hong_Kong · GMT+08:00", or how dates are shown when the user has no time zone. */
  protected timeZoneLabel(zone: string | null): string {
    if (!zone) return 'Not set: each device uses its own';
    return isSupportedTimeZone(zone) ? `${zone} · ${utcOffset(zone)}` : zone;
  }

  protected async loadSessions(): Promise<void> {
    const user = this.user();
    if (!user) return;
    this.loadingSessions.set(true);
    try {
      this.sessions.set(await this.api.sessions(user.id));
    } catch (error) {
      this.error.set(ApiError.from(error).message);
    } finally {
      this.loadingSessions.set(false);
    }
  }

  protected async loadActivities(more = false): Promise<void> {
    const user = this.user();
    if (!user) return;
    this.loadingActivities.set(true);
    try {
      const before = more ? this.activities().at(-1)?.id : undefined;
      const page = await this.api.activities(user.id, UserDetailPanel.PAGE, before);
      this.activities.update((list) => (more ? [...list, ...page] : page));
      this.moreActivities.set(page.length === UserDetailPanel.PAGE);
    } catch (error) {
      this.error.set(ApiError.from(error).message);
    } finally {
      this.loadingActivities.set(false);
    }
  }

  protected async revoke(session: UserSessionInfo): Promise<void> {
    const user = this.user();
    if (!user) return;
    const ok = await this.confirm.confirm({
      title: 'Revoke this session?',
      message: session.isCurrent
        ? 'This is your current session: you will be signed out when your access token next refreshes.'
        : 'Its refresh token stops working at once; its access token expires within a few minutes.',
      confirmLabel: 'Revoke session',
      icon: 'bi-slash-circle',
      danger: true,
    });
    if (!ok) return;
    try {
      await this.api.revokeSession(user.id, session.id);
      this.toasts.success('Session revoked');
      await this.loadSessions();
      this.user.update((current) => (current ? { ...current, liveSessions: Math.max(0, current.liveSessions - 1) } : current));
    } catch (error) {
      this.toasts.error('Could not revoke the session', ApiError.from(error).message);
    }
  }

  protected sessionStatus(session: UserSessionInfo): { label: string; css: string } {
    if (session.isLive) return { label: 'Live', css: 'badge-soft-success' };
    if (session.revokedReason === 'Logout') return { label: 'Signed out', css: 'badge-soft-secondary' };
    if (session.revokedReason === 'RefreshTokenReuse') return { label: 'Token reuse', css: 'badge-soft-danger' };
    if (session.revokedReason === 'AdminRevoke') return { label: 'Revoked', css: 'badge-soft-warning' };
    if (session.revokedReason === 'PasswordReset') return { label: 'Password reset', css: 'badge-soft-warning' };
    return { label: 'Expired', css: 'badge-soft-secondary' };
  }
}
