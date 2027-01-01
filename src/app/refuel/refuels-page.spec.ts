import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ConfirmService } from '../core/ui/confirm.service';
import { ToastService } from '../core/ui/toast.service';
import { RefuelApi } from './refuel-api';
import { Refuel, RefuelPage, RefuelQuery } from './refuel.models';
import { RefuelsPage } from './refuels-page';

function refuel(id: string, overrides: Partial<Refuel> = {}): Refuel {
  return {
    id,
    refuelledAtUtc: '2026-12-29T17:30:00Z',
    createdAtUtc: '2026-12-29T17:30:00Z',
    vehicle: { registration: 'AB12CDE', make: 'Toyota', model: 'Corolla' },
    station: {
      id: 'st-1',
      brandName: 'ASDA',
      tradingName: 'ASDA HULME SUPERSTORE',
      addressLine1: 'Princess Road',
      addressLine2: null,
      city: 'Manchester',
      county: null,
      country: 'England',
      postcode: 'M15 5AS',
    },
    fuelType: 'E10',
    fuelPricingId: 'p-e10',
    unitPrice: 139.7,
    priceEffectiveAtUtc: '2026-12-20T07:00:00Z',
    quantity: 40.12,
    amount: 56.05,
    amountOverride: null,
    finalAmount: 56.05,
    openingMileage: 45_210,
    travelledMileage: 312.4,
    closingMileage: 45_522.4,
    rangeBeforeRefuel: 38,
    rangeAfterRefuel: 455,
    milesPerGallon: null,
    kmPerLitre: null,
    pricePerKm: null,
    isLatestForVehicle: false,
    ...overrides,
  };
}

const ITEMS = [
  refuel('r3', { refuelledAtUtc: '2026-06-30T23:30:00Z', createdAtUtc: '2026-07-01T09:00:00Z', isLatestForVehicle: true, amountOverride: 56.1, finalAmount: 56.1 }),
  refuel('r2', { milesPerGallon: 36.888, kmPerLitre: 13.059, pricePerKm: 10.698 }),
  refuel('r1'),
];

async function open(url: string, items: Refuel[] = ITEMS) {
  const list = vi.fn(async (query: RefuelQuery): Promise<RefuelPage> => {
    const filtered = !!(query.vehicle || query.month);
    return {
      vehicle: query.vehicle ?? null,
      month: query.month ?? null,
      items,
      pagination: filtered ? null : { page: query.page ?? 1, perPage: query.perPage ?? 20, totalCount: items.length ? 57 : 0, totalPages: items.length ? 3 : 0 },
      summary: filtered ? { count: 3, totalQuantity: 120.36, totalAmount: 168.2, totalTravelled: 937.2 } : null,
    };
  });
  const api = {
    list,
    vehicles: vi.fn(async () => [{ registration: 'AB12CDE', make: 'Toyota', model: 'Corolla', isDefault: true }]),
    months: vi.fn(async () => [{ month: '2026-12', count: 7 }]),
    delete: vi.fn(async () => undefined),
  };
  const confirm = { confirm: vi.fn(async () => true) };
  const toasts = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'refuels', component: RefuelsPage }]),
      { provide: RefuelApi, useValue: api },
      { provide: ConfirmService, useValue: confirm },
      { provide: ToastService, useValue: toasts },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, RefuelsPage);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      harness.detectChanges();
      await harness.fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  await settle();
  const page = harness.routeNativeElement as HTMLElement;
  return {
    api,
    confirm,
    harness,
    page,
    settle,
    rows: () => [...page.querySelectorAll('table tbody tr')],
    text: (element: Element | null = page) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  };
}

describe('refuels page', () => {
  afterEach(() => localStorage.clear());

  it('lists every refuel a page at a time, 20 by default', async () => {
    const view = await open('/refuels');

    expect(view.api.list).toHaveBeenCalledWith({ page: 1, perPage: 20 });
    expect(view.rows()).toHaveLength(3);
    expect(view.page.querySelector('ngb-pagination')).not.toBeNull();
    expect(view.page.querySelector('.summary-strip')).toBeNull();
    expect(view.text(view.page.querySelector('.pager'))).toContain('57 refuels');
  });

  it('takes the page and page size from the URL, and remembers a chosen size', async () => {
    const view = await open('/refuels?page=2&perPage=50');
    expect(view.api.list).toHaveBeenLastCalledWith({ page: 2, perPage: 50 });

    const select = view.page.querySelector<HTMLSelectElement>('#page-size')!;
    select.value = '100';
    select.dispatchEvent(new Event('change'));
    await view.settle();
    expect(view.api.list).toHaveBeenLastCalledWith({ page: 1, perPage: 100 });
    expect(localStorage.getItem('portal.refuels-page-size')).toBe('100');
  });

  it("lists a vehicle's refuels without pages, with totals", async () => {
    const view = await open('/refuels?vehicle=ab12%20cde');

    expect(view.api.list).toHaveBeenCalledWith({ vehicle: 'AB12CDE', month: undefined });
    expect(view.api.months).toHaveBeenCalledWith('AB12CDE');
    expect(view.page.querySelector('ngb-pagination')).toBeNull();
    const tiles = [...view.page.querySelectorAll('.summary-strip .tile')];
    expect(tiles.map((tile) => [view.text(tile.querySelector('.stat-value')), view.text(tile.querySelector('.stat-label'))])).toEqual([
      ['3', 'Refuels'],
      ['120.36 L', 'Fuel'],
      ['£168.20', 'Paid'],
      ['937.2 mi', 'Travelled'],
    ]);
  });

  it('shows times in UK time, the amount paid, and the fuel economy or why there is none', async () => {
    const view = await open('/refuels?month=2026-06');
    const [latest, completed, missing] = view.rows();

    expect(view.text(latest)).toContain('Jul 1, 2026, 00:30 logged later');
    const paid = latest.querySelectorAll('td')[5];
    expect([...paid.querySelectorAll('div')].map((line) => view.text(line))).toEqual(['£56.10', '£56.05 computed']);
    expect(view.text(latest.querySelector('.economy'))).toBe('After next refuel');
    expect([...completed.querySelectorAll('.economy div')].map((line) => view.text(line))).toEqual(['36.888 mpg', '13.059 km/L · 10.698 p/km']);
    expect(view.text(missing.querySelector('.economy'))).toBe('—');
  });

  it("lists a card's facts alike, without chips: what was bought, the distances, then the economy", async () => {
    const view = await open('/refuels');

    const card = view.page.querySelectorAll('.refuel-card')[1]; // r2, with fuel economy figures
    const facts = [...card.querySelectorAll('.card-facts dt')].map((term) => [view.text(term), view.text(term.nextElementSibling)]);
    expect(facts).toEqual([
      ['Fuel', 'Unleaded (E10)'],
      ['Unit price', '139.7p/L'],
      ['Quantity', '40.12 L'],
      ['Travelled', '312.4 mi'],
      ['Mileage', '45,210.0 → 45,522.4'],
      ['Range', '38 → 455 mi'],
      ['Economy', '36.888 mpg · 13.059 km/L · 10.698 p/km'],
    ]);
    expect(view.page.querySelector('.refuel-card .chip')).toBeNull();
  });

  it("deletes only a vehicle's latest refuel, after asking", async () => {
    const view = await open('/refuels');
    expect(view.rows().map((row) => !!row.querySelector('button.delete'))).toEqual([true, false, false]);

    view.rows()[0].querySelector<HTMLButtonElement>('button.delete')!.click();
    await view.settle();

    expect(view.confirm.confirm).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(view.api.delete).toHaveBeenCalledWith('r3');
    expect(view.api.list).toHaveBeenCalledTimes(2);
  });

  it('says so when there are no refuels yet', async () => {
    const view = await open('/refuels', []);
    expect(view.text()).toContain('No refuels yet');
    expect(view.page.querySelector('table')).toBeNull();
  });
});
