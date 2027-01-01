import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormsModule, NgModel } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { ApiError, ProblemDetails } from '../core/api/api-error';
import { AuthService } from '../core/auth/auth.service';
import { PwaService } from '../core/pwa/pwa.service';
import { TimeZoneService } from '../core/time/time-zone.service';
import { formatDateTime, zonedInputValue, zonedTimeToUtc } from '../core/time/time-zones';
import { ConfirmService } from '../core/ui/confirm.service';
import { ToastService } from '../core/ui/toast.service';
import { DecimalPlaces } from '../shared/decimal-places';
import { computeAmount, formatNumber, formatPence, formatPounds, parseDecimal, toHundredths } from './amount';
import { FuelApi } from './fuel-api';
import { formatEconomy } from './fuel-economy';
import { FUEL_TYPES, fuelCode, fuelLabel, fuelName } from './fuel-labels';
import { RefuelApi } from './refuel-api';
import { RefuelEmail } from './refuel-email';
import {
  CreatedRefuel,
  NearbyStation,
  RefuelEmailRequest,
  RefuelInput,
  StationDetail,
  StationPrice,
  UK_ZONE,
  Vehicle,
  stationName,
} from './refuel.models';
import { StationMap } from './station-map';

const MAX_MILEAGE = 999_999.99;
const MAX_SMALL = 9_999.99;
/** How far ahead of the API's clock a refuel time may be. */
const FUTURE_TOLERANCE_MS = 5 * 60_000;

type When = 'now' | 'earlier';
type Field = 'odometer' | 'travelled' | 'quantity' | 'rangeBefore' | 'rangeAfter' | 'amountPaid';

/** Which field of the form shows each field error of a 400. */
const SERVER_FIELDS: Record<string, string> = {
  vehicleRegistration: 'vehicle',
  refuelledAt: 'when',
  fuelPricingId: 'fuel',
  openingMileage: 'odometer',
  travelledMileage: 'travelled',
  quantity: 'quantity',
  rangeBeforeRefuel: 'rangeBefore',
  rangeAfterRefuel: 'rangeAfter',
  amountOverride: 'amountPaid',
};

interface Rule {
  min: number;
  max: number;
  /** Above min rather than from it. */
  above?: boolean;
  /** Decimal places: the scale of the column it is stored in, which the API checks too. The input takes no more. */
  places: number;
}

const RULES: Record<Field, Rule> = {
  odometer: { min: 0, max: MAX_MILEAGE, places: 2 }, // opening_mileage decimal(8,2)
  travelled: { min: 0, max: MAX_MILEAGE, places: 2 }, // travelled_mileage decimal(8,2)
  quantity: { min: 0, max: MAX_SMALL, above: true, places: 2 }, // quantity decimal(6,2)
  rangeBefore: { min: 0, max: MAX_SMALL, places: 2 }, // range_before_refuel decimal(6,2)
  rangeAfter: { min: 0, max: MAX_SMALL, places: 2 }, // range_after_refuel decimal(6,2)
  amountPaid: { min: 0, max: MAX_SMALL, above: true, places: 2 }, // amount_override decimal(6,2)
};

/** A typed number's problem, or null. */
function check(text: string, rule: Rule): string | null {
  if (!text.trim()) return 'Required.';
  const value = parseDecimal(text, rule.places);
  if (value === null) return `Enter a number with at most ${rule.places} decimals.`;
  if (rule.above ? value <= rule.min : value < rule.min) return `Enter a number above ${rule.min}.`;
  if (value > rule.max) return `Enter at most ${formatNumber(rule.max)}.`;
  return null;
}

/**
 * POST /refuels: log a refuel. Choose the vehicle (the default first), its preferred fuel (saved with the
 * vehicle: the map shows that fuel's prices) and the time (now, or earlier in UK time), pick the station
 * on the map and its fuel, and type the miles travelled since the last refuel, the litres and the range.
 * The opening mileage is the vehicle's last closing mileage (on its first refuel the odometer reading less
 * the miles travelled), the unit price is the station's price in effect at that time, and the amount
 * follows; the API computes the figures it stores the same way.
 */
@Component({
  selector: 'app-add-refuel-page',
  imports: [FormsModule, RouterLink, StationMap, DecimalPlaces, RefuelEmail],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './add-refuel-page.html',
  styleUrl: './add-refuel-page.scss',
})
export class AddRefuelPage {
  private readonly refuels = inject(RefuelApi);
  private readonly fuel = inject(FuelApi);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly zones = inject(TimeZoneService);
  protected readonly pwa = inject(PwaService);
  private readonly auth = inject(AuthService);

  protected readonly fuelLabel = fuelLabel;
  protected readonly fuelCode = fuelCode;
  protected readonly fuelName = fuelName;
  protected readonly fuelTypes = FUEL_TYPES;
  protected readonly formatPence = formatPence;
  protected readonly formatPounds = formatPounds;
  protected readonly formatNumber = formatNumber;
  protected readonly stationName = stationName;

  // The vehicle.
  protected readonly vehicles = signal<Vehicle[]>([]);
  protected readonly vehiclesLoading = signal(true);
  protected readonly vehiclesError = signal<string | null>(null);
  protected readonly registration = signal('');
  protected readonly vehicle = computed(() => this.vehicles().find((vehicle) => vehicle.registration === this.registration()) ?? null);
  protected readonly firstRefuel = computed(() => this.vehicle()?.lastClosingMileage === null);

  // The vehicle's preferred fuel: the map shows its prices, and it is preselected. Saved with the
  // vehicle as soon as it is chosen, so it applies for everyone (vehicles are shared).
  protected readonly preferredFuel = computed(() => this.vehicle()?.preferredFuelType ?? null);
  protected readonly preferenceSaving = signal(false);
  protected readonly preferenceError = signal<string | null>(null);
  private readonly preferenceModel = viewChild('preferenceModel', { read: NgModel });
  private preferenceRequest = 0;

  // The time: now, or a UK wall time.
  protected readonly when = signal<When>('now');
  protected readonly earlierLocal = signal('');
  private readonly now = signal(Date.now());
  protected readonly earlierAt = computed(() => (this.when() === 'earlier' ? zonedTimeToUtc(this.earlierLocal(), UK_ZONE) : null));
  /** The datetime-local input's limits: after the vehicle's latest refuel, and not after now. */
  protected readonly minLocal = computed(() => {
    const last = this.vehicle()?.lastRefuelledAtUtc;
    return last ? zonedInputValue(new Date(Math.floor(Date.parse(last) / 60_000) * 60_000 + 60_000), UK_ZONE) : null;
  });
  protected readonly maxLocal = computed(() => zonedInputValue(new Date(this.now()), UK_ZONE));
  protected readonly whenProblem = computed(() => {
    if (this.when() === 'now') return null;
    if (!this.earlierLocal()) return 'Choose the date and time.';
    const at = this.earlierAt();
    if (!at) return 'That time does not exist in the UK: the clocks went forward.';
    if (at.getTime() > this.now() + FUTURE_TOLERANCE_MS) return 'The refuel time cannot be in the future.';
    const last = this.vehicle()?.lastRefuelledAtUtc;
    if (last && at.getTime() <= Date.parse(last)) {
      return `This vehicle's latest refuel was at ${ukTime(last)} UK. Choose a later time.`;
    }
    return null;
  });

  // The station and its fuel.
  protected readonly station = signal<NearbyStation | null>(null);
  protected readonly detail = signal<StationDetail | null>(null);
  protected readonly pricesLoading = signal(false);
  protected readonly pricesError = signal<string | null>(null);
  protected readonly fuelType = signal<string | null>(null);
  protected readonly price = computed(() => this.detail()?.prices.find((price) => price.fuelType === this.fuelType()) ?? null);
  private priceRequest = 0;

  // The readings, as typed.
  protected readonly odometer = signal('');
  protected readonly travelled = signal('');
  protected readonly quantity = signal('');
  protected readonly rangeBefore = signal('');
  protected readonly rangeAfter = signal('');
  protected readonly receiptDiffers = signal(false);
  protected readonly amountPaid = signal('');

  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  /** The refuel is saved and its report is being mailed. */
  protected readonly emailing = signal(false);
  /** Only administrators can read the recipient groups, so only they can mail the report. */
  protected readonly isAdmin = computed(() => this.auth.profile()?.role === 'administrator');
  private readonly email = viewChild(RefuelEmail);
  protected readonly mailCount = computed(() => this.email()?.mailCount() ?? 0);
  protected readonly saveError = signal<string | null>(null);
  protected readonly serverErrors = signal<Record<string, string[]>>({});

  private readonly values = computed(() => ({
    odometer: this.number('odometer'),
    travelled: this.number('travelled'),
    quantity: this.number('quantity'),
    rangeBefore: this.number('rangeBefore'),
    rangeAfter: this.number('rangeAfter'),
    amountPaid: this.number('amountPaid'),
  }));

  /** The vehicle's last closing mileage; on its first refuel, the odometer reading less the miles travelled. */
  protected readonly opening = computed(() => {
    const vehicle = this.vehicle();
    if (!vehicle) return null;
    if (vehicle.lastClosingMileage !== null) return vehicle.lastClosingMileage;
    const { odometer, travelled } = this.values();
    return odometer === null || travelled === null ? null : (toHundredths(odometer) - toHundredths(travelled)) / 100;
  });
  protected readonly closing = computed(() => {
    const opening = this.opening();
    const travelled = this.values().travelled;
    return opening === null || travelled === null ? null : (toHundredths(opening) + toHundredths(travelled)) / 100;
  });
  protected readonly amount = computed(() => {
    const quantity = this.values().quantity;
    const price = this.price();
    return quantity === null || quantity <= 0 || !price ? null : computeAmount(quantity, price.price);
  });
  protected readonly difference = computed(() => {
    const paid = this.values().amountPaid;
    const amount = this.amount();
    return !this.receiptDiffers() || paid === null || amount === null ? null : (toHundredths(paid) - toHundredths(amount)) / 100;
  });
  protected readonly rangeWarning = computed(() => {
    const { rangeBefore, rangeAfter } = this.values();
    return rangeBefore !== null && rangeAfter !== null && rangeAfter <= rangeBefore;
  });

  /** Each field's problem, before the API sees it. */
  private readonly problems = computed(() => {
    const problems: Partial<Record<Field, string>> = {};
    const fields: Field[] = ['travelled', 'quantity', 'rangeBefore', 'rangeAfter'];
    if (this.firstRefuel()) fields.push('odometer');
    if (this.receiptDiffers()) fields.push('amountPaid');
    for (const field of fields) {
      const problem = check(this[field](), RULES[field]);
      if (problem) problems[field] = problem;
    }
    const opening = this.opening();
    if (!problems.odometer && !problems.travelled && opening !== null && opening < 0) {
      problems.odometer = 'The odometer reading must be at least the miles travelled.';
    }
    const closing = this.closing();
    if (!problems.travelled && closing !== null && closing > MAX_MILEAGE) {
      problems.travelled = 'The closing mileage would be over 999,999.99.';
    }
    const amount = this.amount();
    if (!problems.quantity && amount !== null && amount > MAX_SMALL) problems.quantity = 'The amount would be over £9,999.99.';
    return problems;
  });

  protected readonly ready = computed(
    () =>
      !!this.vehicle() &&
      !!this.price() &&
      !this.whenProblem() &&
      Object.keys(this.problems()).length === 0 &&
      !this.email()?.problem(),
  );

  constructor() {
    void this.loadVehicles();
    // The chosen station's prices, at the chosen time: again whenever either changes.
    effect(() => {
      const station = this.station();
      const when = this.when();
      const at = this.earlierAt();
      untracked(() => void this.loadPrices(station, when, at));
    });
  }

  /** A field's problem, once it has been typed in or Save was pressed; or the API's word on it. */
  protected problem(field: Field): string | null {
    const server = this.serverErrors()[Object.keys(SERVER_FIELDS).find((key) => SERVER_FIELDS[key] === field) ?? ''];
    if (server?.length) return server.join(' ');
    const problem = this.problems()[field] ?? null;
    return problem && (this.submitted() || this[field]().trim()) ? problem : null;
  }

  /** The API's errors for a part of the form that has no field of its own (vehicle, when, fuel). */
  protected serverProblem(part: 'vehicle' | 'when' | 'fuel' | '$'): string | null {
    const errors = this.serverErrors();
    const messages = Object.keys(errors)
      .filter((key) => (SERVER_FIELDS[key] ?? '$') === part)
      .flatMap((key) => errors[key]);
    return messages.length ? messages.join(' ') : null;
  }

  protected setField(field: Field, value: string): void {
    this[field].set(value);
    this.forget(field);
  }

  /** The decimal places a field takes (its input refuses more). */
  protected places(field: Field): number {
    return RULES[field].places;
  }

  /** A field's number, or null when its text is not one. */
  private number(field: Field): number | null {
    return parseDecimal(this[field](), RULES[field].places);
  }

  protected chooseVehicle(registration: string): void {
    this.registration.set(registration);
    this.preferenceError.set(null);
    this.forget('vehicle');
    this.forget('odometer');
    const vehicle = this.vehicle();
    this.preselectFuel(vehicle?.preferredFuelType, vehicle?.lastFuelType, this.fuelType());
  }

  /**
   * Saves the vehicle's preferred fuel ('' for none) at once, and chooses it at the station if sold
   * there. Shown before the API answers; put back, with the API's message, if it refuses.
   */
  protected async choosePreferredFuel(value: string): Promise<void> {
    const vehicle = this.vehicle();
    const fuelType = value || null;
    if (!vehicle || fuelType === vehicle.preferredFuelType) return;
    const previous = vehicle.preferredFuelType;
    const request = ++this.preferenceRequest;
    this.updateVehicle(vehicle.registration, { preferredFuelType: fuelType });
    this.preselectFuel(fuelType, this.fuelType(), vehicle.lastFuelType);
    this.preferenceError.set(null);
    this.preferenceSaving.set(true);
    try {
      const saved = await this.refuels.setPreferredFuel(vehicle.registration, fuelType);
      if (request === this.preferenceRequest) this.updateVehicle(saved.registration, saved);
    } catch (error) {
      if (request !== this.preferenceRequest) return; // a later choice is on its way
      this.updateVehicle(vehicle.registration, { preferredFuelType: previous });
      this.showPreference(previous);
      this.preferenceError.set(ApiError.from(error).message);
    } finally {
      if (request === this.preferenceRequest) this.preferenceSaving.set(false);
    }
  }

  protected chooseWhen(when: When): void {
    this.now.set(Date.now());
    if (when === 'earlier' && !this.earlierLocal()) this.earlierLocal.set(zonedInputValue(new Date(), UK_ZONE));
    this.when.set(when);
    this.forget('when');
  }

  protected setEarlier(value: string): void {
    this.now.set(Date.now());
    this.earlierLocal.set(value);
    this.forget('when');
  }

  protected chooseStation(station: NearbyStation | null): void {
    this.station.set(station);
    this.forget('fuel');
  }

  protected chooseFuel(fuelType: string): void {
    this.fuelType.set(fuelType);
    this.forget('fuel');
  }

  protected setReceiptDiffers(on: boolean): void {
    this.receiptDiffers.set(on);
    if (!on) this.amountPaid.set('');
    this.forget('amountPaid');
  }

  /**
   * Now: when the station last confirmed the price; an earlier time: when the price took effect. In full,
   * on the 24-hour clock, in the zone the app shows dates in (the account's, else the device's):
   * "confirmed Dec 30, 2026, 14:00:00 GMT+8", "price since Dec 28, 2026, 15:00:00 GMT+8".
   */
  protected freshness(price: StationPrice): string {
    const zone = this.zones.zone();
    return price.reportedAtUtc
      ? `confirmed ${formatDateTime(price.reportedAtUtc, 'long', zone)}`
      : `price since ${formatDateTime(price.effectiveAtUtc, 'long', zone)}`;
  }

  /** "+£0.05 against the computed amount" */
  protected differenceText(): string {
    const difference = this.difference();
    if (difference === null) return '';
    return `${difference >= 0 ? '+' : '−'}${formatPounds(Math.abs(difference))} against the computed amount`;
  }

  protected whenLabel(): string {
    const at = this.earlierAt();
    return this.when() === 'now' || !at ? 'Now' : `${ukTime(at.toISOString())} UK`;
  }

  protected async loadVehicles(): Promise<void> {
    this.vehiclesLoading.set(true);
    this.vehiclesError.set(null);
    try {
      const vehicles = await this.refuels.vehicles();
      this.vehicles.set(vehicles);
      if (!vehicles.some((vehicle) => vehicle.registration === this.registration())) {
        this.registration.set((vehicles.find((vehicle) => vehicle.isDefault) ?? vehicles[0])?.registration ?? '');
      }
      this.keepFuel();
    } catch (error) {
      this.vehiclesError.set(ApiError.from(error).message);
    } finally {
      this.vehiclesLoading.set(false);
    }
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    this.now.set(Date.now());
    if (!this.ready() || this.saving() || !this.pwa.online()) return;
    await this.send(this.input());
  }

  private input(): RefuelInput {
    const vehicle = this.vehicle()!;
    const price = this.price()!;
    const values = this.values();
    const input: RefuelInput = {
      vehicleRegistration: vehicle.registration,
      fuelPricingId: price.fuelPricingId,
      travelledMileage: values.travelled!,
      quantity: values.quantity!,
      rangeBeforeRefuel: values.rangeBefore!,
      rangeAfterRefuel: values.rangeAfter!,
    };
    const at = this.earlierAt();
    if (at) input.refuelledAt = at.toISOString();
    if (this.firstRefuel()) input.openingMileage = this.opening()!;
    if (this.receiptDiffers()) input.amountOverride = values.amountPaid!;
    return input;
  }

  private async send(input: RefuelInput): Promise<void> {
    this.saving.set(true);
    this.saveError.set(null);
    this.serverErrors.set({});
    try {
      const created = await this.refuels.create(input);
      const completed = created.completedRefuel;
      const economy = completed && formatEconomy(completed);
      this.toasts.success(
        'Refuel saved',
        economy
          ? `Last tank (${formatDateTime(completed.refuelledAtUtc, 'mediumDate', UK_ZONE)}): ${economy}`
          : `${created.vehicle.registration} · ${stationName(created.station)} · ${formatPounds(created.finalAmount)}`,
      );
      const email = this.email()?.request();
      if (email) await this.mailReport(created, email);
      // In place of the form, so going back does not return to it.
      await this.router.navigate(['/refuels'], { replaceUrl: true });
    } catch (error) {
      const apiError = ApiError.from(error);
      if (apiError.status === 409 && apiError.problem.currentPrice) {
        this.saving.set(false);
        await this.priceChanged(input, apiError.problem.currentPrice);
      } else if (apiError.status === 400 && Object.keys(apiError.fieldErrors).length) {
        this.serverErrors.set(apiError.fieldErrors);
        // The vehicle's latest refuel changed meanwhile (logged elsewhere): its mileage and time limits too.
        if (apiError.fieldErrors['refuelledAt'] || apiError.fieldErrors['openingMileage']) void this.loadVehicles();
      } else {
        this.saveError.set(apiError.message);
      }
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * Mails the saved refuel's Refuel Report, one mail per group, and says how it went. The refuel stays saved
   * whatever happens here: a group whose mail failed is named with the reason.
   */
  private async mailReport(created: CreatedRefuel, request: RefuelEmailRequest): Promise<void> {
    this.emailing.set(true);
    try {
      const { results } = await this.refuels.email(created.id, request);
      const failed = results.filter((result) => !result.sent);
      if (!failed.length) {
        this.toasts.success('Report emailed', results.map((result) => result.name).join(', '));
      } else {
        const sent = results.length - failed.length;
        this.toasts.warning(
          `${failed.length} of ${results.length} mails not sent`,
          [...failed.map((result) => `${result.name}: ${result.error}`), sent ? `Sent to the other ${sent}.` : ''].filter(Boolean).join(' '),
        );
      }
    } catch (error) {
      this.toasts.error('Report not emailed', `${ApiError.from(error).message} The refuel is saved.`);
    } finally {
      this.emailing.set(false);
    }
  }

  /** The 409: another price was in effect at the refuel time. Show it, and offer to save with it. */
  private async priceChanged(input: RefuelInput, current: NonNullable<ProblemDetails['currentPrice']>): Promise<void> {
    const sent = this.price();
    const fuelType = this.fuelType();
    this.detail.update(
      (detail) =>
        detail && {
          ...detail,
          prices: detail.prices.map((price) =>
            price.fuelType === fuelType
              ? { ...price, fuelPricingId: current.fuelPricingId, price: current.price, effectiveAtUtc: current.effectiveAtUtc }
              : price,
          ),
        },
    );
    const name = stationName(this.detail() ?? this.station() ?? { brandName: null, tradingName: 'the station' });
    const accepted = await this.confirm.confirm({
      title: 'The price has changed',
      message: `The price at ${name} at that time is ${formatPence(current.price)}, not ${formatPence(sent?.price ?? 0)}. Save with ${formatPence(current.price)}?`,
      confirmLabel: `Save with ${formatPence(current.price)}`,
      icon: 'bi-tag',
    });
    if (accepted) await this.send({ ...input, fuelPricingId: current.fuelPricingId });
  }

  private async loadPrices(station: NearbyStation | null, when: When, at: Date | null): Promise<void> {
    const request = ++this.priceRequest;
    if (!station || (when === 'earlier' && !at)) {
      this.detail.set(null);
      this.pricesError.set(null);
      this.pricesLoading.set(false);
      return;
    }
    this.pricesLoading.set(true);
    this.pricesError.set(null);
    try {
      const detail = await this.fuel.station(station.id, when === 'earlier' ? (at ?? undefined) : undefined);
      if (request !== this.priceRequest) return; // the station or the time changed meanwhile
      this.detail.set(detail);
      this.keepFuel();
    } catch (error) {
      if (request !== this.priceRequest) return;
      this.detail.set(null);
      this.pricesError.set(ApiError.from(error).message);
    } finally {
      if (request === this.priceRequest) this.pricesLoading.set(false);
    }
  }

  /** Keeps the chosen fuel while the station sells it; otherwise the vehicle's preferred fuel, else that of its latest refuel. */
  private keepFuel(): void {
    const vehicle = this.vehicle();
    this.preselectFuel(this.fuelType(), vehicle?.preferredFuelType, vehicle?.lastFuelType);
  }

  /** Chooses the first of the fuels the station sells; none if it sells none of them. */
  private preselectFuel(...candidates: (string | null | undefined)[]): void {
    const fuels = this.detail()?.prices.map((price) => price.fuelType) ?? [];
    this.fuelType.set(candidates.find((fuel): fuel is string => !!fuel && fuels.includes(fuel)) ?? null);
  }

  /**
   * Puts the select back to the stored fuel. ngModel writes to the select only when its value changes,
   * and a refusal can come back before the view ever showed the refused fuel: then it sees no change.
   */
  private showPreference(fuelType: string | null): void {
    const model = this.preferenceModel();
    if (!model) return;
    model.viewModel = fuelType ?? '';
    model.control.setValue(fuelType ?? '', { emitViewToModelChange: false });
  }

  private updateVehicle(registration: string, changes: Partial<Vehicle>): void {
    this.vehicles.update((vehicles) =>
      vehicles.map((vehicle) => (vehicle.registration === registration ? { ...vehicle, ...changes } : vehicle)),
    );
  }

  /** Drops the API's error on a part of the form once the user changes it. */
  private forget(part: string): void {
    const keys = Object.keys(this.serverErrors()).filter((key) => (SERVER_FIELDS[key] ?? '$') === part);
    if (!keys.length) return;
    this.serverErrors.update((errors) => {
      const next = { ...errors };
      for (const key of keys) delete next[key];
      return next;
    });
  }
}

/** "Dec 29, 2026, 17:30": a refuel time, in UK time. */
function ukTime(value: string): string {
  return formatDateTime(value, 'mediumShortTime', UK_ZONE);
}
