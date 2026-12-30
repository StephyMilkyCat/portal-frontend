import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgbPagination, NgbTooltip } from '@ng-bootstrap/ng-bootstrap';

import { ApiError } from '../core/api/api-error';
import { formatDateTime } from '../core/time/time-zones';
import { ConfirmService } from '../core/ui/confirm.service';
import { ToastService } from '../core/ui/toast.service';
import { formatMileage, formatNumber, formatPence, formatPounds } from './amount';
import { ECONOMY_HELP, MISSING_HELP, PENDING_HELP, economyParts, economyState } from './fuel-economy';
import { fuelLabel, fuelName } from './fuel-labels';
import { RefuelApi } from './refuel-api';
import {
  PAGE_SIZES,
  PageSize,
  Refuel,
  RefuelMonth,
  RefuelPage,
  RefuelQuery,
  UK_ZONE,
  Vehicle,
  addressLines,
  stationName,
} from './refuel.models';

const PAGE_SIZE_KEY = 'portal.refuels-page-size';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** A refuel saved this long after its time was logged later (with "Earlier"). */
const LOGGED_LATER_MS = 5 * 60_000;

/**
 * GET /refuels: every refuel, newest first, a page at a time; or, filtered by vehicle, by UK month or
 * both, every match with totals. The filters, page and page size live in the URL, so reloading and
 * Back keep them. The latest refuel of each vehicle can be deleted.
 */
@Component({
  selector: 'app-refuels-page',
  imports: [FormsModule, RouterLink, NgbPagination, NgbTooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './refuels-page.html',
  styleUrl: './refuels-page.scss',
})
export class RefuelsPage {
  private readonly api = inject(RefuelApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);

  protected readonly pageSizes = PAGE_SIZES;
  protected readonly economyHelp = ECONOMY_HELP;
  protected readonly pendingHelp = PENDING_HELP;
  protected readonly missingHelp = MISSING_HELP;
  protected readonly economyState = economyState;
  protected readonly economyParts = economyParts;
  protected readonly fuelLabel = fuelLabel;
  protected readonly fuelName = fuelName;
  protected readonly formatPence = formatPence;
  protected readonly formatPounds = formatPounds;
  protected readonly formatNumber = formatNumber;
  protected readonly formatMileage = formatMileage;
  protected readonly stationName = stationName;
  protected readonly addressLines = addressLines;
  protected readonly skeletons = [0, 1, 2, 3, 4];

  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  protected readonly vehicle = computed(() => this.params().get('vehicle')?.replace(/\s+/g, '').toUpperCase() || null);
  protected readonly month = computed(() => {
    const month = this.params().get('month');
    return month && MONTH.test(month) ? month : null;
  });
  protected readonly filtered = computed(() => !!(this.vehicle() || this.month()));
  protected readonly page = computed(() => Math.max(1, Number.parseInt(this.params().get('page') ?? '1', 10) || 1));
  protected readonly perPage = computed<PageSize>(() => pageSize(this.params().get('perPage')) ?? rememberedPageSize());
  private readonly query = computed<RefuelQuery>(() =>
    this.filtered()
      ? { vehicle: this.vehicle() ?? undefined, month: this.month() ?? undefined }
      : { page: this.page(), perPage: this.perPage() },
  );

  protected readonly vehicles = signal<Vehicle[]>([]);
  protected readonly months = signal<RefuelMonth[]>([]);
  protected readonly result = signal<RefuelPage | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly expanded = signal(new Set<string>());
  protected readonly deleting = signal<string | null>(null);
  private request = 0;

  /** The vehicle in the URL when it is not one of the vehicles (deleted with SQL, or mistyped), so the filter still shows it. */
  protected readonly unlistedVehicle = computed(() => {
    const vehicle = this.vehicle();
    return vehicle && !this.vehicles().some((option) => option.registration === vehicle) ? vehicle : null;
  });

  /** The months to pick from: those with refuels, and the one in the URL even when it has none. */
  protected readonly monthOptions = computed(() => {
    const months = this.months();
    const chosen = this.month();
    return chosen && !months.some((month) => month.month === chosen) ? [{ month: chosen, count: 0 }, ...months] : months;
  });

  constructor() {
    void this.loadVehicles();
    effect(() => {
      const query = this.query();
      untracked(() => void this.load(query));
    });
    effect(() => {
      const vehicle = this.vehicle();
      untracked(() => void this.loadMonths(vehicle));
    });
  }

  protected async load(query: RefuelQuery = this.query()): Promise<void> {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set(null);
    try {
      const result = await this.api.list(query);
      if (request !== this.request) return;
      this.result.set(result);
    } catch (error) {
      if (request !== this.request) return;
      this.result.set(null);
      this.error.set(ApiError.from(error).message);
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }

  protected setVehicle(vehicle: string): void {
    this.navigate({ vehicle: vehicle || null, page: null, perPage: null });
  }

  protected setMonth(month: string): void {
    this.navigate({ month: month || null, page: null, perPage: null });
  }

  protected clearFilters(): void {
    this.navigate({ vehicle: null, month: null, page: null, perPage: null });
  }

  protected setPage(page: number): void {
    if (page !== this.page()) this.navigate({ page: page > 1 ? page : null });
  }

  protected setPerPage(value: string): void {
    const size = pageSize(value);
    if (!size) return;
    try {
      localStorage.setItem(PAGE_SIZE_KEY, String(size));
    } catch {
      // Storage blocked: the URL still carries it.
    }
    this.navigate({ perPage: size, page: null });
  }

  protected toggle(id: string): void {
    this.expanded.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** "Dec 29, 2026, 17:30": refuel times are UK times. */
  protected ukTime(value: string): string {
    return formatDateTime(value, 'mediumShortTime', UK_ZONE);
  }

  protected monthLabel(month: string): string {
    const [year, number] = month.split('-').map(Number);
    return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  protected loggedLater(refuel: Refuel): boolean {
    return Date.parse(refuel.createdAtUtc) - Date.parse(refuel.refuelledAtUtc) > LOGGED_LATER_MS;
  }

  protected async remove(refuel: Refuel): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Delete this refuel?',
      message:
        `Delete this refuel of ${refuel.vehicle.registration} on ${formatDateTime(refuel.refuelledAtUtc, 'mediumDate', UK_ZONE)}? ` +
        'The fuel economy of the refuel before it is cleared until the next refuel.',
      confirmLabel: 'Delete',
      icon: 'bi-trash3',
      danger: true,
    });
    if (!confirmed) return;
    this.deleting.set(refuel.id);
    try {
      await this.api.delete(refuel.id);
      this.toasts.success('Refuel deleted', `${refuel.vehicle.registration} · ${stationName(refuel.station)} · ${formatPounds(refuel.finalAmount)}`);
    } catch (error) {
      const apiError = ApiError.from(error);
      // 409: another refuel of the vehicle was logged meanwhile; 404: it was deleted meanwhile.
      if (apiError.status === 409 || apiError.status === 404) {
        this.toasts.warning('The refuel was not deleted', apiError.message);
      } else {
        this.toasts.error('The refuel could not be deleted', apiError.message);
      }
    } finally {
      this.deleting.set(null);
      void this.load();
      void this.loadMonths(this.vehicle());
    }
  }

  private navigate(queryParams: Record<string, string | number | null>): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge' });
  }

  private async loadVehicles(): Promise<void> {
    try {
      this.vehicles.set(await this.api.vehicles());
    } catch {
      this.vehicles.set([]); // the list still works; only the vehicle filter is empty
    }
  }

  private async loadMonths(vehicle: string | null): Promise<void> {
    try {
      this.months.set(await this.api.months(vehicle ?? undefined));
    } catch {
      this.months.set([]);
    }
  }
}

function pageSize(value: string | null | undefined): PageSize | null {
  const size = Number(value);
  return (PAGE_SIZES as readonly number[]).includes(size) ? (size as PageSize) : null;
}

function rememberedPageSize(): PageSize {
  try {
    return pageSize(localStorage.getItem(PAGE_SIZE_KEY)) ?? 20;
  } catch {
    return 20;
  }
}
