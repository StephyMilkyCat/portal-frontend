import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../core/api/api-error';
import { FuelApi } from './fuel-api';
import { NearbyResult, NearbyStation, PostcodePlace } from './refuel.models';
import { StationMap } from './station-map';

const HERE = { latitude: 53.4808, longitude: -2.2426 }; // Manchester

/** Prices now: TESCO and ASDA sell unleaded, the trading name without a brand sells diesel only. */
const PRICES: Record<string, NearbyStation['prices']> = {
  far: [{ fuelType: 'E10', price: 137.9, effectiveAtUtc: '2026-12-29T07:00:00Z', reportedAtUtc: '2026-12-30T06:00:00Z' }],
  near: [
    { fuelType: 'E10', price: 139.7, effectiveAtUtc: '2026-12-20T07:00:00Z', reportedAtUtc: '2026-12-30T06:00:00Z' },
    { fuelType: 'B7_STANDARD', price: 151.9, effectiveAtUtc: '2026-12-25T00:00:00Z', reportedAtUtc: '2026-12-30T06:00:00Z' },
  ],
  mid: [{ fuelType: 'B7_STANDARD', price: 150, effectiveAtUtc: '2026-12-25T00:00:00Z', reportedAtUtc: '2026-12-30T06:00:00Z' }],
};

function station(id: string, brandName: string | null, latitude: number, longitude: number): NearbyStation {
  return {
    id,
    brandName,
    tradingName: `${id.toUpperCase()} FORECOURT`,
    addressLine1: `${id} Road`,
    addressLine2: null,
    city: 'Manchester',
    county: null,
    country: 'England',
    postcode: 'M1 1AA',
    latitude,
    longitude,
    distanceKm: 0,
    isMotorwayServiceStation: false,
    isSupermarketServiceStation: id === 'far',
    prices: PRICES[id] ?? [],
  };
}

const STATIONS = [station('far', 'TESCO', 53.488, -2.2426), station('near', 'ASDA', 53.4818, -2.2426), station('mid', null, 53.4848, -2.2426)];

@Component({
  imports: [StationMap],
  template: `<app-station-map [(selected)]="selected" [fuelType]="fuelType()" />`,
})
class Host {
  readonly selected = signal<NearbyStation | null>(null);
  readonly fuelType = signal<string | null>(null);
}

/** The browser's geolocation: answers with a fix, or with an error code. */
function fakeGeolocation(answer: 'fix' | 'denied') {
  const geolocation = {
    watchPosition: vi.fn((success: PositionCallback, failure: PositionErrorCallback) => {
      setTimeout(() =>
        answer === 'fix'
          ? success({ coords: { ...HERE, accuracy: 25 } } as GeolocationPosition)
          : failure({ code: 1, PERMISSION_DENIED: 1, TIMEOUT: 3 } as GeolocationPositionError),
      );
      return 7;
    }),
    clearWatch: vi.fn(),
  };
  Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true });
  return geolocation;
}

/** A postcode a little north of HERE: from it, MID is the nearest station. */
const M1: PostcodePlace = { postcode: 'M1 1AA', kind: 'postcode', latitude: 53.484, longitude: -2.2426, source: 'postcodes.io' };

async function render(answer: 'fix' | 'denied', stations: NearbyStation[] = STATIONS) {
  const geolocation = fakeGeolocation(answer);
  const nearby = vi.fn(async (): Promise<NearbyResult> => ({ latitude: 0, longitude: 0, radiusKm: 1, stations, source: '' }));
  const postcode = vi.fn(async (text: string): Promise<PostcodePlace> => {
    if (text.toUpperCase().replace(/\s+/g, '') === 'M11AA') return M1;
    throw new ApiError(404, { title: 'No location is known for this postcode.', status: 404 });
  });
  TestBed.configureTestingModule({ providers: [{ provide: FuelApi, useValue: { nearby, postcode } }] });
  const fixture = TestBed.createComponent(Host);
  // jsdom lays nothing out: give the map a size, as the stylesheet would.
  const element = (fixture.nativeElement as HTMLElement).querySelector('.map')!;
  Object.defineProperty(element, 'clientWidth', { value: 800 });
  Object.defineProperty(element, 'clientHeight', { value: 400 });
  const settle = async (ms = 0) => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, ms));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await settle(650); // the fix, then the debounced search
  const page = fixture.nativeElement as HTMLElement;
  const text = () => page.textContent?.replace(/\s+/g, ' ') ?? '';
  const names = () => [...page.querySelectorAll('.station-list .station-row .fw-semibold')].map((name) => name.textContent?.trim());
  /** Each tag on the map, by the name it shows: its lines in order, its tooltip, whether it is the chosen one and has the star. */
  const tags = () =>
    Object.fromEntries(
      [...page.querySelectorAll<HTMLElement>('.station-marker')].map((marker) => [
        marker.querySelector('.station-tag-brand')!.textContent,
        {
          lines: [...marker.querySelectorAll('.station-tag-brand, .station-tag-price')].map((line) => line.textContent),
          title: marker.getAttribute('title'),
          selected: marker.classList.contains('is-selected'),
          cheapest: marker.classList.contains('is-cheapest'),
        },
      ]),
    );
  /** The names in the list whose icon has the star of the cheapest in view, the pinned station's included. */
  const starred = () =>
    [...page.querySelectorAll('.station-row')]
      .filter((row) => row.querySelector('.station-icon .cheapest-star'))
      .map((row) => row.querySelector('.fw-semibold')!.textContent?.trim());
  const searchPostcode = async (value: string) => {
    const input = page.querySelector<HTMLInputElement>('.postcode-search input')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    page.querySelector<HTMLFormElement>('.postcode-search')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(650); // the lookup, then the debounced search around it
  };
  return { fixture, geolocation, nearby, postcode, page, settle, text, names, tags, starred, searchPostcode };
}

describe('station map', () => {
  afterEach(() => localStorage.clear());

  it('searches around a postcode, and measures the distances from it', async () => {
    const { nearby, postcode, page, text, names, searchPostcode } = await render('denied');

    await searchPostcode('m1 1aa');

    expect(postcode).toHaveBeenCalledWith('m1 1aa');
    const [latitude, longitude] = nearby.mock.lastCall as unknown as [number, number];
    expect([latitude, longitude]).toEqual([expect.closeTo(M1.latitude, 3), expect.closeTo(M1.longitude, 3)]);
    expect(names()).toEqual(['MID FORECOURT', 'ASDA', 'TESCO']);
    expect(text()).toContain('nearest first from M1 1AA');
    expect(text()).toContain('Around M1 1AA');
    expect(text()).not.toContain('Location is off');
    expect(page.querySelector<HTMLInputElement>('.postcode-search input')!.value).toBe('M1 1AA');
    expect(page.querySelector('.postcode-marker')).not.toBeNull();
  });

  it('says when a postcode is unknown, and goes back to the GPS position when the postcode is left', async () => {
    const { page, text, names, settle, searchPostcode } = await render('fix');

    await searchPostcode('ZZ99 9ZZ');
    expect(page.querySelector('.postcode-search .invalid-feedback')!.textContent).toContain('No location is known for this postcode.');
    expect(text()).toContain('nearest first from your location');

    await searchPostcode('M1 1AA');
    expect(text()).toContain('nearest first from M1 1AA');

    page.querySelector<HTMLButtonElement>('.postcode-search button.clear')!.click();
    await settle(650);
    expect(text()).toContain('nearest first from your location');
    expect(names()).toEqual(['ASDA', 'MID FORECOURT', 'TESCO']);
    expect(page.querySelector('.postcode-marker')).toBeNull();
  });

  it('names the search button, which is no search box', async () => {
    const { page } = await render('denied');

    const button = page.querySelector<HTMLButtonElement>('.postcode-search button[type=submit]')!;
    expect(button.getAttribute('aria-label')).toBe('Search'); // phones show the magnifier alone
    expect(button.querySelector('.bi-search')).not.toBeNull();
    // .search is the app's search box: at least 14rem wide, its icon pinned to the left.
    expect(button.classList.contains('search')).toBe(false);
  });

  it('centres on the GPS fix, searches around it and lists the stations in view nearest first', async () => {
    const { nearby, page } = await render('fix');

    expect(nearby).toHaveBeenCalled();
    const [latitude, longitude, radiusKm, limit] = nearby.mock.lastCall as unknown as [number, number, number, number];
    expect([latitude, longitude]).toEqual([expect.closeTo(HERE.latitude, 3), expect.closeTo(HERE.longitude, 3)]);
    expect(radiusKm).toBeGreaterThan(0);
    expect(radiusKm).toBeLessThanOrEqual(50);
    expect(limit).toBe(100);
    const names = [...page.querySelectorAll('.station-list .station-row .fw-semibold')].map((name) => name.textContent?.trim());
    expect(names, 'the brand, or the trading name without one').toEqual(['ASDA', 'MID FORECOURT', 'TESCO']);
    expect(page.querySelector('.station-list .station-row')!.textContent).toContain('0.1 km · 0.1 mi');
    expect(page.querySelectorAll('.station-marker')).toHaveLength(3);
    const tile = page.querySelector<HTMLImageElement>('img.leaflet-tile')!;
    expect(tile.src).toMatch(/^https:\/\/tile\.openstreetmap\.org\/14\/\d+\/\d+\.png$/);
    expect(tile.referrerPolicy).toBe('strict-origin-when-cross-origin');
    expect(page.querySelector('.map')!.classList).toContain('inverted');
    expect(localStorage.getItem('portal.refuel-position')).toContain('53.4808');
  });

  it('expands a station to its address, and picks it', async () => {
    const { fixture, page, settle } = await render('fix');

    page.querySelector<HTMLButtonElement>('.station-list .station-row button[aria-expanded]')!.click();
    await settle();
    expect(page.querySelector('.station-list .station-address')!.textContent).toContain('near Road');

    page.querySelector<HTMLButtonElement>('.station-list .station-row-main')!.click();
    await settle();
    expect((fixture.componentInstance as Host).selected()?.id).toBe('near');
    expect(page.querySelector('.station-pinned')!.textContent).toContain('ASDA');
    expect(page.querySelector('.station-pinned')!.textContent).toContain('M1 1AA');
    expect(page.querySelector('.station-marker.is-selected')).not.toBeNull();
    expect([...page.querySelectorAll('.station-list .station-row')]).toHaveLength(2);
  });

  it('tags each station with the first word of its brand and, below it given a fuel, its current price without the unit', async () => {
    const { fixture, page, settle, text, tags, starred } = await render('fix');
    const host = fixture.componentInstance as Host;

    expect(tags()).toEqual({
      ASDA: { lines: ['ASDA'], title: 'ASDA', selected: false, cheapest: false },
      MID: { lines: ['MID'], title: 'MID FORECOURT', selected: false, cheapest: false },
      TESCO: { lines: ['TESCO'], title: 'TESCO', selected: false, cheapest: false },
    });
    expect(page.querySelector('.station-list .station-price')).toBeNull();
    expect(text()).toContain("Each station's brand. Choose a preferred fuel to see its prices.");

    page.querySelector<HTMLButtonElement>('.station-list .station-row-main')!.click(); // ASDA, the nearest
    host.fuelType.set('E10');
    await settle();

    expect(tags()).toEqual({
      ASDA: { lines: ['ASDA', '139.7'], title: 'ASDA, Unleaded (E10) 139.7p', selected: true, cheapest: false },
      MID: { lines: ['MID', '—'], title: 'MID FORECOURT, Unleaded (E10) not sold', selected: false, cheapest: false },
      TESCO: { lines: ['TESCO', '137.9'], title: 'TESCO, Unleaded (E10) 137.9p, the cheapest in view', selected: false, cheapest: true },
    });
    expect(starred()).toEqual(['TESCO']);
    expect(page.querySelector('.station-marker:not(.is-selected) .station-tag.no-price')).not.toBeNull();
    expect(page.querySelector('.station-pinned .station-price')!.textContent).toBe('139.7p');
    expect([...page.querySelectorAll('.station-list .station-price')].map((price) => price.textContent)).toEqual(['—', '137.9p']);
    expect(text()).toContain(
      "Each station's brand and its current Unleaded (E10) price, in pence per litre (— where it is not sold); marks the cheapest in view.",
    );

    host.fuelType.set('B7_STANDARD');
    await settle();
    expect(tags()['MID'].lines).toEqual(['MID', '150.0']); // a whole number of pence keeps its .0
    expect([...page.querySelectorAll('.station-list .station-price')].map((price) => price.textContent)).toEqual(['150.0p', '—']);
    expect(tags()['ASDA']).toEqual({ lines: ['ASDA', '151.9'], title: 'ASDA, Diesel (B7) 151.9p', selected: true, cheapest: false });
    expect(tags()['MID'].cheapest).toBe(true);
    expect(starred()).toEqual(['MID FORECOURT']);

    host.fuelType.set(null);
    await settle();
    expect(page.querySelectorAll('.station-marker.is-cheapest, .cheapest-star')).toHaveLength(0);
  });

  it('stars every station that shares the lowest price, the chosen one included', async () => {
    const twin = { ...station('twin', 'JET', 53.4828, -2.2426), prices: PRICES['far'] };
    const { fixture, page, settle, tags, starred } = await render('fix', [...STATIONS, twin]);
    (fixture.componentInstance as Host).fuelType.set('E10');
    await settle();
    page.querySelector<HTMLButtonElement>('.station-list .station-row-main')!.click(); // ASDA, the nearest
    await settle();

    expect(Object.entries(tags()).filter(([, tag]) => tag.cheapest).map(([name]) => name).sort()).toEqual(['JET', 'TESCO']);
    expect(starred().sort()).toEqual(['JET', 'TESCO']);

    page.querySelectorAll<HTMLButtonElement>('.station-list .station-row-main')[0].click(); // JET, now the nearest listed
    await settle();
    expect(page.querySelector('.station-pinned .cheapest-star')).not.toBeNull();
    expect(tags()['JET']).toMatchObject({ selected: true, cheapest: true });
  });

  it("shows only the first word of a brand on its tag, and the whole name in the tooltip and the list", async () => {
    const { page, tags, names } = await render('fix', [station('local', '  SAINSBURYS   LOCAL ', 53.4818, -2.2426)]);

    expect(tags()).toEqual({ SAINSBURYS: { lines: ['SAINSBURYS'], title: 'SAINSBURYS   LOCAL', selected: false, cheapest: false } });
    expect(names()).toEqual(['SAINSBURYS   LOCAL']);
    expect(page.querySelector('.station-tag .station-tag-price')).toBeNull();
  });

  it("keeps a station's name text in its tag, whatever the feed sends", async () => {
    const { page, tags } = await render('fix', [station('odd', '<img/src=x/onerror=alert(1)>', 53.4818, -2.2426)]);

    expect(Object.keys(tags())).toEqual(['<img/src=x/onerror=alert(1)>']);
    expect(page.querySelector('.station-marker img')).toBeNull();
  });

  it('without location, says so and searches where the map is: the last known position', async () => {
    localStorage.setItem('portal.refuel-position', JSON.stringify(HERE));
    const { nearby, text } = await render('denied');

    expect(text()).toContain('Location is off: search a postcode or move the map');
    expect(nearby).toHaveBeenCalled();
    expect(text()).toContain('nearest first from the map centre');
  });
});
