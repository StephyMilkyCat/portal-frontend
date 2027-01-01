import { Component, input, model, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../core/api/api-error';
import { PwaService } from '../core/pwa/pwa.service';
import { TimeZoneService } from '../core/time/time-zone.service';
import { ConfirmService } from '../core/ui/confirm.service';
import { ToastService } from '../core/ui/toast.service';
import { EmailRecipientsApi } from '../admin/email-recipients-api';
import { EmailRecipientGroup } from '../admin/email-recipients.models';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { AuthService } from '../core/auth/auth.service';
import { AddRefuelPage } from './add-refuel-page';
import { FuelApi } from './fuel-api';
import { RefuelApi } from './refuel-api';
import { CreatedRefuel, NearbyStation, StationDetail, Vehicle } from './refuel.models';
import { StationMap } from './station-map';

/** The map without Leaflet: the test picks the station, and reads the fuel the map is priced in. */
@Component({ selector: 'app-station-map', template: '' })
class StationMapStub {
  readonly selected = model<NearbyStation | null>(null);
  readonly fuelType = input<string | null>(null);
}

const COROLLA: Vehicle = {
  registration: 'AB12CDE',
  make: 'Toyota',
  model: 'Corolla',
  isDefault: true,
  preferredFuelType: null,
  lastClosingMileage: 45_210,
  lastRefuelledAtUtc: '2026-12-28T08:00:00Z',
  lastFuelType: 'E10',
  refuelCount: 3,
};
const FIESTA: Vehicle = { ...COROLLA, registration: 'XY34ZZZ', make: 'Ford', model: 'Fiesta', isDefault: false, lastClosingMileage: null, lastRefuelledAtUtc: null, lastFuelType: null, refuelCount: 0 };

const STATION: NearbyStation = {
  id: 'st-1',
  brandName: 'ASDA',
  tradingName: 'ASDA HULME SUPERSTORE',
  addressLine1: 'Princess Road',
  addressLine2: null,
  city: 'Manchester',
  county: null,
  country: 'England',
  postcode: 'M15 5AS',
  latitude: 53.46,
  longitude: -2.25,
  distanceKm: 1.2,
  isMotorwayServiceStation: false,
  isSupermarketServiceStation: true,
  prices: [{ fuelType: 'E10', price: 139.7, effectiveAtUtc: '2026-12-20T07:00:00Z', reportedAtUtc: '2026-12-30T06:00:00Z' }],
};

function detail(prices: StationDetail['prices']): StationDetail {
  return { ...STATION, isTemporarilyClosed: false, isPermanentlyClosed: false, at: '2026-12-30T09:00:00Z', prices, source: 'Fuel Finder, GOV.UK' };
}

const NOW_PRICES = detail([
  { fuelType: 'E10', fuelPricingId: 'p-e10', price: 139.7, effectiveAtUtc: '2026-12-20T07:00:00Z', reportedAtUtc: '2026-12-30T06:00:00Z' },
  { fuelType: 'B7_STANDARD', fuelPricingId: 'p-b7', price: 152, effectiveAtUtc: '2026-12-25T00:00:00Z', reportedAtUtc: '2026-12-30T06:00:00Z' },
]);

/** An earlier time: the rows in effect then, which no station confirms any more. */
const EARLIER_PRICES = detail([
  { fuelType: 'E10', fuelPricingId: 'p-e10', price: 139.7, effectiveAtUtc: '2026-12-20T07:00:00Z', reportedAtUtc: null },
]);

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 4; i++) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

/** Recipient groups for the Email section, which administrators see. */
const GROUPS: EmailRecipientGroup[] = [
  { id: 'g1', name: 'Fuel reports', description: null, recipientCounts: { to: 1, cc: 1, bcc: 0 }, createdAtUtc: '', updatedAtUtc: '' },
];

async function setUp(vehicles: Vehicle[] = [COROLLA, FIESTA], { admin = false, emailResults = [{ name: 'Fuel reports', groupId: 'g1', recipientCount: 2, sent: true, error: null as string | null }] } = {}) {
  const refuels = {
    vehicles: vi.fn(async () => vehicles),
    setPreferredFuel: vi.fn(
      async (registration: string, preferredFuelType: string | null): Promise<Vehicle> => ({
        ...vehicles.find((vehicle) => vehicle.registration === registration)!,
        preferredFuelType,
      }),
    ),
    create: vi.fn(async (): Promise<CreatedRefuel> => ({ id: 'r-new', completedRefuel: null, vehicle: COROLLA, station: STATION, finalAmount: 56.05 }) as unknown as CreatedRefuel),
    email: vi.fn(async () => ({ subject: 'Refuel report', attachment: 'report.pdf', results: emailResults })),
  };
  const recipients = {
    list: vi.fn(async () => GROUPS),
    get: vi.fn(async () => ({ ...GROUPS[0], individuals: [] })),
  };
  const fuel = { station: vi.fn(async () => NOW_PRICES) };
  const confirm = { confirm: vi.fn(async () => true) };
  const toasts = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: RefuelApi, useValue: refuels },
      { provide: FuelApi, useValue: fuel },
      { provide: ConfirmService, useValue: confirm },
      { provide: ToastService, useValue: toasts },
      { provide: PwaService, useValue: { online: signal(true) } },
      { provide: EmailRecipientsApi, useValue: recipients },
      { provide: NgbModal, useValue: { open: vi.fn(() => ({ componentInstance: { init: vi.fn() }, result: Promise.resolve(GROUPS) })) } },
      ...(admin ? [{ provide: AuthService, useValue: { profile: signal({ role: 'administrator' }) } }] : []),
    ],
  });
  TestBed.overrideComponent(AddRefuelPage, { remove: { imports: [StationMap] }, add: { imports: [StationMapStub] } });
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(AddRefuelPage);
  await settle(fixture);
  const page = fixture.nativeElement as HTMLElement;

  const type = async (selector: string, value: string) => {
    const input = page.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input'));
    await settle(fixture);
  };
  return {
    refuels,
    fuel,
    confirm,
    toasts,
    navigate,
    page,
    type,
    settle: () => settle(fixture),
    text: () => page.textContent?.replace(/\s+/g, ' ') ?? '',
    map: () => fixture.debugElement.query(By.directive(StationMapStub)).componentInstance as StationMapStub,
    activeFuel: () => page.querySelector('.fuel-option.active .fw-semibold')?.textContent?.trim() ?? null,
    chooseStation: async (station: NearbyStation) => {
      fixture.debugElement.query(By.directive(StationMapStub)).componentInstance.selected.set(station);
      await settle(fixture);
    },
    click: async (selector: string) => {
      page.querySelector<HTMLElement>(selector)!.click();
      await settle(fixture);
    },
    fillReadings: async () => {
      await type('#travelled', '312.4');
      await type('#quantity', '40.12');
      await type('#range-before', '38');
      await type('#range-after', '455');
    },
  };
}

describe('log a refuel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-30T09:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear(); // the account time zone a test set
  });

  it('starts from the default vehicle, whose last closing mileage is the opening mileage', async () => {
    const view = await setUp();

    expect(view.page.querySelector<HTMLSelectElement>('#vehicle')!.value).toBe('AB12CDE');
    expect(view.page.querySelector('#odometer')).toBeNull();
    await view.type('#travelled', '312.4');
    expect(view.page.querySelector('.mileage')!.textContent!.replace(/\s+/g, ' ')).toContain('45,210 45,522.4 mi');
  });

  it("loads the chosen station's prices, picks the vehicle's last fuel, and computes the amount", async () => {
    const view = await setUp();
    expect(view.text()).toContain('Choose a station first.');

    await view.chooseStation(STATION);
    expect(view.fuel.station).toHaveBeenCalledWith('st-1', undefined);
    expect(view.text()).toContain('Unleaded');
    expect(view.text()).toContain('139.7p');
    expect(view.page.querySelector<HTMLInputElement>('.fuel-option.active input')!.checked).toBe(true);
    expect(view.page.querySelector('.fuel-option.active')!.textContent).toContain('Unleaded');

    await view.type('#quantity', '40.12');
    expect(view.page.querySelector('.amount')!.textContent!.trim()).toBe('£56.05');
  });

  it("shows when each price was confirmed as a full date and time, in the user's time zone", async () => {
    const view = await setUp();
    const zones = TestBed.inject(TimeZoneService);
    zones.setAccountZone('Asia/Hong_Kong');
    await view.chooseStation(STATION);
    const unleaded = () => view.page.querySelector('.fuel-option')!.textContent!.replace(/\s+/g, ' ');

    expect(unleaded()).toContain('confirmed Dec 30, 2026, 14:00:00 GMT+8');

    zones.setAccountZone('America/New_York');
    await view.settle();
    expect(unleaded()).toContain('confirmed Dec 30, 2026, 01:00:00 EST');
  });

  it("shows when the price took effect at an earlier time in the user's time zone too", async () => {
    const view = await setUp();
    TestBed.inject(TimeZoneService).setAccountZone('Asia/Hong_Kong');
    view.fuel.station.mockResolvedValue(EARLIER_PRICES);
    await view.chooseStation(STATION);
    await view.click('#when-earlier');
    await view.type('input[type="datetime-local"]', '2026-12-29T17:30');

    expect(view.page.querySelector('.fuel-option')!.textContent!.replace(/\s+/g, ' ')).toContain(
      'price since Dec 20, 2026, 15:00:00 GMT+8',
    );
    expect(view.text()).toContain('Dec 29, 2026, 17:30 UK'); // the refuel time itself stays UK time
  });

  it("prices the map in the vehicle's preferred fuel, saves a new one at once and picks it at the station", async () => {
    const view = await setUp();
    const preferred = () => view.page.querySelector<HTMLSelectElement>('#preferred-fuel')!;
    expect(preferred().value).toBe('');
    expect(view.map().fuelType()).toBeNull();
    await view.chooseStation(STATION);
    expect(view.activeFuel()).toBe('Unleaded'); // the last fuel, without a preferred one

    await view.type('#preferred-fuel', 'B7_STANDARD');

    expect(view.refuels.setPreferredFuel).toHaveBeenCalledWith('AB12CDE', 'B7_STANDARD');
    expect(preferred().value).toBe('B7_STANDARD');
    expect(view.map().fuelType()).toBe('B7_STANDARD');
    expect(view.activeFuel()).toBe('Diesel');
    expect(view.page.querySelector('.fuel-option.active')!.textContent).toContain('152.0p'); // a whole number keeps its .0
    expect(view.page.querySelector('.summary')!.textContent).toContain('Diesel · 152.0p/L');

    await view.type('#vehicle', 'XY34ZZZ');
    expect(preferred().value).toBe('');
    expect(view.map().fuelType()).toBeNull();

    await view.type('#vehicle', 'AB12CDE');
    expect(preferred().value).toBe('B7_STANDARD');
    expect(view.activeFuel()).toBe('Diesel');

    await view.type('#preferred-fuel', '');
    expect(view.refuels.setPreferredFuel).toHaveBeenLastCalledWith('AB12CDE', null);
    expect(view.map().fuelType()).toBeNull();
    expect(view.activeFuel()).toBe('Diesel'); // no preference: the fuel chosen stays
  });

  it('preselects the preferred fuel over the last one', async () => {
    const view = await setUp([{ ...COROLLA, preferredFuelType: 'B7_STANDARD' }, FIESTA]);
    expect(view.page.querySelector<HTMLSelectElement>('#preferred-fuel')!.value).toBe('B7_STANDARD');
    expect(view.map().fuelType()).toBe('B7_STANDARD');

    await view.chooseStation(STATION);
    expect(view.activeFuel()).toBe('Diesel');
  });

  it('puts the preferred fuel back, and says why, when the API refuses it', async () => {
    const view = await setUp();
    view.refuels.setPreferredFuel.mockRejectedValueOnce(new ApiError(404, { title: 'Not Found', status: 404 }));
    const select = view.page.querySelector<HTMLSelectElement>('#preferred-fuel')!;

    // The refusal lands before the view next updates, so the view never sees E5 as the stored fuel.
    select.value = 'E5';
    select.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve));
    await view.settle();

    expect(view.refuels.setPreferredFuel).toHaveBeenCalledWith('AB12CDE', 'E5');
    expect(select.value).toBe('');
    expect(view.page.querySelector('#preferred-fuel')!.classList).toContain('is-invalid');
    expect(view.page.querySelector('#preferred-fuel ~ .invalid-feedback')!.textContent).toContain('Not Found');
    expect(view.map().fuelType()).toBeNull();
  });

  it('saves the readings; the API works out the opening and closing mileage and the amount', async () => {
    const view = await setUp();
    await view.chooseStation(STATION);
    await view.fillReadings();

    await view.click('button.save');

    expect(view.refuels.create).toHaveBeenCalledWith({
      vehicleRegistration: 'AB12CDE',
      fuelPricingId: 'p-e10',
      travelledMileage: 312.4,
      quantity: 40.12,
      rangeBeforeRefuel: 38,
      rangeAfterRefuel: 455,
    });
    expect(view.toasts.success).toHaveBeenCalled();
    expect(view.navigate).toHaveBeenCalledWith(['/refuels'], { replaceUrl: true });
  });

  it('does not save until every reading is valid, and says what is wrong', async () => {
    const view = await setUp();
    await view.chooseStation(STATION);
    await view.type('#quantity', '0');

    await view.click('button.save');

    expect(view.refuels.create).not.toHaveBeenCalled();
    expect(view.page.querySelector('#quantity')!.classList).toContain('is-invalid');
    expect(view.page.querySelector('#travelled')!.classList).toContain('is-invalid');
    expect(view.text()).toContain('Enter a number above 0.');
  });

  it("asks for the odometer reading on a vehicle's first refuel, and sends the opening mileage from it", async () => {
    const view = await setUp();
    await view.type('#vehicle', 'XY34ZZZ');
    await view.chooseStation(STATION);
    expect(view.page.querySelector('.fuel-option.active')).toBeNull(); // no last fuel to go by
    await view.click('.fuel-option input');
    await view.type('#odometer', '45000');
    await view.fillReadings();

    await view.click('button.save');

    expect(view.refuels.create).toHaveBeenCalledWith(
      expect.objectContaining({ vehicleRegistration: 'XY34ZZZ', openingMileage: 44_687.6, travelledMileage: 312.4 }),
    );
  });

  it('takes at most two decimal places in every number, refusing a third as it is typed', async () => {
    const view = await setUp();
    await view.type('#vehicle', 'XY34ZZZ'); // a first refuel: the odometer reading too
    await view.click('#receipt-differs'); // and the amount paid

    const inputs = [...view.page.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]')];
    expect(inputs.map((input) => input.id)).toEqual(['odometer', 'travelled', 'quantity', 'range-before', 'range-after', 'amount-paid']);
    for (const input of inputs) {
      await view.type(`#${input.id}`, '12.34');
      input.setSelectionRange(5, 5);
      const third = new InputEvent('beforeinput', { inputType: 'insertText', data: '5', cancelable: true, bubbles: true });
      expect(input.dispatchEvent(third), input.id).toBe(false);
      expect(input.value, input.id).toBe('12.34');
    }
  });

  it('logs a refuel later, in UK time, at the price in effect then', async () => {
    const view = await setUp();
    await view.chooseStation(STATION);
    await view.click('#when-earlier');
    await view.type('input[type="datetime-local"]', '2026-06-30T23:30');
    expect(view.text()).toContain("This vehicle's latest refuel was at Dec 28, 2026, 08:00 UK. Choose a later time.");

    await view.type('input[type="datetime-local"]', '2026-12-29T17:30');
    expect(view.fuel.station).toHaveBeenLastCalledWith('st-1', new Date('2026-12-29T17:30:00Z'));
    await view.fillReadings();
    await view.click('button.save');

    expect(view.refuels.create).toHaveBeenCalledWith(expect.objectContaining({ refuelledAt: '2026-12-29T17:30:00.000Z' }));
  });

  it('offers the price in effect at the refuel time when the API says another one was', async () => {
    const view = await setUp();
    view.refuels.create.mockRejectedValueOnce(
      new ApiError(409, {
        title: 'The price has changed.',
        status: 409,
        currentPrice: { fuelPricingId: 'p-e10-new', price: 141.9, effectiveAtUtc: '2026-12-30T08:00:00Z' },
      }),
    );
    await view.chooseStation(STATION);
    await view.fillReadings();

    await view.click('button.save');

    expect(view.confirm.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'The price at ASDA at that time is 141.9p, not 139.7p. Save with 141.9p?' }),
    );
    expect(view.refuels.create).toHaveBeenLastCalledWith(expect.objectContaining({ fuelPricingId: 'p-e10-new' }));
    expect(view.text()).toContain('141.9p');
  });

  it('warns when the range after the refuel is not above the range before', async () => {
    const view = await setUp();
    await view.type('#range-before', '300');
    await view.type('#range-after', '250');
    expect(view.page.querySelector('.range-warning')).not.toBeNull();
  });

  it('lets an administrator mail the report to recipient groups once the refuel is saved', async () => {
    const view = await setUp(undefined, { admin: true });
    await view.chooseStation(STATION);
    await view.fillReadings();
    await view.click('#send-email');

    await view.click('button.save');
    expect(view.refuels.create).not.toHaveBeenCalled(); // no group chosen yet
    expect(view.text()).toContain('Choose a recipient group, or add an ad-hoc group.');

    await view.click('.choose-groups');
    expect(view.text()).toContain('Fuel reports');
    expect(view.page.querySelector('.summary-list')?.textContent).toContain('1 mail, one per group');
    await view.click('button.save');

    expect(view.refuels.create).toHaveBeenCalledTimes(1);
    expect(view.refuels.email).toHaveBeenCalledWith('r-new', { groupIds: ['g1'], adhocGroups: [] });
    expect(view.toasts.success).toHaveBeenCalledWith('Report emailed', 'Fuel reports');
    expect(view.navigate).toHaveBeenCalledWith(['/refuels'], { replaceUrl: true });
  });

  it('keeps the refuel, and names the group, when a mail is not sent', async () => {
    const failed = [{ name: 'Fuel reports', groupId: 'g1', recipientCount: 2, sent: false, error: 'The mail server refused it: 553' }];
    const view = await setUp(undefined, { admin: true, emailResults: failed });
    await view.chooseStation(STATION);
    await view.fillReadings();
    await view.click('#send-email');
    await view.click('.choose-groups');

    await view.click('button.save');

    expect(view.toasts.warning).toHaveBeenCalledWith('1 of 1 mails not sent', 'Fuel reports: The mail server refused it: 553');
    expect(view.navigate).toHaveBeenCalledWith(['/refuels'], { replaceUrl: true });
  });

  it('offers no Email section to a user who is not an administrator', async () => {
    const view = await setUp();
    expect(view.page.querySelector('#send-email')).toBeNull();
  });

  it('says how to add a vehicle when there is none', async () => {
    const view = await setUp([]);
    expect(view.page.querySelector('.no-vehicles')!.textContent).toContain('Vehicles are added with SQL');
    expect(view.page.querySelector('button.save')).toBeNull();
  });
});
