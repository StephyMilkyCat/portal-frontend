import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbDropdownModule, NgbModal, NgbOffcanvas, NgbTooltip } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { avatarName, fullName, roleLabel } from '../core/auth/auth.models';
import { AuthService } from '../core/auth/auth.service';
import { ConfirmService } from '../core/ui/confirm.service';
import { ToastService } from '../core/ui/toast.service';
import { Avatar } from '../shared/avatar';
import { DateTimePipe } from '../shared/date-time.pipe';
import { RelativeTimePipe } from '../shared/relative-time.pipe';
import { AdminUser } from './admin.models';
import { CreateUserModal } from './create-user-modal';
import { EditUserModal } from './edit-user-modal';
import { ResetPasswordModal } from './reset-password-modal';
import { UserDetailPanel } from './user-detail-panel';
import { UsersApi } from './users-api';

type Filter = 'all' | 'admins' | 'locked' | 'inactive';

/** User administration: create, edit (profile and role), activate, unlock, reset and delete users. */
@Component({
  selector: 'app-users-page',
  imports: [FormsModule, NgbDropdownModule, NgbTooltip, Avatar, DateTimePipe, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './users-page.html',
  styleUrl: './users-page.scss',
})
export class UsersPage {
  private readonly api = inject(UsersApi);
  private readonly auth = inject(AuthService);
  private readonly modal = inject(NgbModal);
  private readonly offcanvas = inject(NgbOffcanvas);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);

  protected readonly users = signal<AdminUser[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly filter = signal<Filter>('all');
  protected readonly busy = signal<ReadonlySet<string>>(new Set());
  protected readonly myId = computed(() => this.auth.profile()?.id ?? null);
  protected readonly fullName = fullName;
  protected readonly avatarName = avatarName;
  protected readonly roleLabel = roleLabel;

  protected readonly stats = computed(() => {
    const users = this.users();
    return {
      total: users.length,
      admins: users.filter((user) => user.role === 'administrator').length,
      sessions: users.reduce((sum, user) => sum + user.liveSessions, 0),
      attention: users.filter((user) => user.isLockedOut || !user.isActive).length,
    };
  });

  protected readonly visible = computed(() => {
    const query = this.query().trim().toLowerCase();
    const filter = this.filter();
    return this.users().filter((user) => {
      if (filter === 'admins' && user.role !== 'administrator') return false;
      if (filter === 'locked' && !user.isLockedOut) return false;
      if (filter === 'inactive' && user.isActive) return false;
      return (
        !query ||
        user.userName.toLowerCase().includes(query) ||
        fullName(user).toLowerCase().includes(query) ||
        (user.lastLoginIp ?? '').includes(query)
      );
    });
  });

  protected readonly filters: { id: Filter; label: string; icon: string }[] = [
    { id: 'all', label: 'All', icon: 'bi-people' },
    { id: 'admins', label: 'Admins', icon: 'bi-stars' },
    { id: 'locked', label: 'Locked', icon: 'bi-lock' },
    { id: 'inactive', label: 'Inactive', icon: 'bi-person-slash' },
  ];

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    void this.api.roles(true); // fresh for the create and edit forms
    try {
      this.users.set(await this.api.list());
    } catch (error) {
      this.error.set(ApiError.from(error).message);
    } finally {
      this.loading.set(false);
    }
  }

  protected isMe(user: AdminUser): boolean {
    return user.id === this.myId();
  }

  protected open(user: AdminUser): void {
    const ref = this.offcanvas.open(UserDetailPanel, { position: 'end', panelClass: 'user-panel' });
    (ref.componentInstance as UserDetailPanel).init(user, (updated) => this.saved(updated));
  }

  protected async create(): Promise<void> {
    const ref = this.modal.open(CreateUserModal, { centered: true, scrollable: true, size: 'lg' });
    try {
      const user = (await ref.result) as AdminUser;
      this.users.update((users) => [...users, user].sort((a, b) => a.userName.localeCompare(b.userName)));
      this.toasts.success('User created', `${user.userName} can now sign in.`);
    } catch {
      // dismissed
    }
  }

  protected async edit(user: AdminUser): Promise<void> {
    const ref = this.modal.open(EditUserModal, { centered: true, scrollable: true, size: 'lg' });
    (ref.componentInstance as EditUserModal).init(user);
    try {
      const updated = (await ref.result) as AdminUser;
      this.saved(updated);
      this.toasts.success('User saved', `${fullName(updated)} (${updated.userName}) was updated.`);
    } catch {
      // dismissed
    }
  }

  protected async resetPassword(user: AdminUser): Promise<void> {
    const ref = this.modal.open(ResetPasswordModal, { centered: true });
    (ref.componentInstance as ResetPasswordModal).user.set(user);
    try {
      this.replace((await ref.result) as AdminUser);
      this.toasts.success('Password reset', `${user.userName} was signed out everywhere.`);
    } catch {
      // dismissed
    }
  }

  protected setActive(user: AdminUser, active: boolean): Promise<void> {
    return this.run(user, () => this.api.update(user.id, { active }), active ? `${user.userName} can sign in again.` : `${user.userName} can no longer sign in.`);
  }

  protected unlock(user: AdminUser): Promise<void> {
    return this.run(user, () => this.api.unlock(user.id), `${user.userName} can try signing in again.`);
  }

  protected async remove(user: AdminUser): Promise<void> {
    const ok = await this.confirm.confirm({
      title: `Delete ${user.userName}?`,
      message: `Their sessions, activity history and ${user.totpSecrets} stored secret${user.totpSecrets === 1 ? '' : 's'} are deleted for good.`,
      confirmLabel: 'Delete user',
      icon: 'bi-person-x',
      danger: true,
      typeToConfirm: user.userName,
    });
    if (!ok) return;
    this.markBusy(user.id, true);
    try {
      await this.api.delete(user.id);
      this.users.update((users) => users.filter((item) => item.id !== user.id));
      this.toasts.success('User deleted', `${user.userName} was removed.`);
    } catch (error) {
      this.toasts.error('Delete failed', ApiError.from(error).message);
    } finally {
      this.markBusy(user.id, false);
    }
  }

  private async run(user: AdminUser, action: () => Promise<AdminUser>, success: string): Promise<void> {
    this.markBusy(user.id, true);
    try {
      this.replace(await action());
      this.toasts.success('Saved', success);
    } catch (error) {
      this.toasts.error('Action failed', ApiError.from(error).message);
    } finally {
      this.markBusy(user.id, false);
    }
  }

  private replace(updated: AdminUser): void {
    this.users.update((users) => users.map((user) => (user.id === updated.id ? updated : user)));
  }

  /** A user's profile was edited here or in the detail panel. Editing your own also changes your time zone. */
  private saved(updated: AdminUser): void {
    this.replace(updated);
    if (this.isMe(updated)) void this.auth.loadProfile();
  }

  private markBusy(id: string, busy: boolean): void {
    this.busy.update((set) => {
      const next = new Set(set);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }
}
