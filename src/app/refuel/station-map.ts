import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';

import { ApiError } from '../core/api/api-error';
import { AppConfig } from '../core/config/app-config';
import { formatPence, formatPenceValue } from './amount';
import { FuelApi } from './fuel-api';
import { fuelName } from './fuel-labels';
import { Point, distanceKm, formatDistance, searchRadius } from './geo';
import { NearbyStation, PostcodePlace, addressLines, stationName } from './refuel.models';

const POSITION_KEY = 'portal.refuel-position';
const LONDON: Point = { latitude: 51.5074, longitude: -0.1278 };
/** Stations per nearby search (the API's largest limit). */
const LIMIT = 100;
/** Stations listed under the map, nearest first. */
const LISTED = 50;
/** Markers kept while panning; beyond it, those out of view are dropped. */
const KEPT = 600;
const DEBOUNCE_MS = 400;

type LocationStatus = 'locating' | 'located' | 'denied' | 'unavailable' | 'timeout' | 'unsupported';

interface Bounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

/**
 * The station picker of the add-refuel page: a Leaflet map that follows the device's GPS, or centres
 * on a postcode the user searches (GET /fuel/postcode), the open stations around the map's centre
 * (GET /fuel/nearby, again whenever the map moves), and the stations in view listed nearest first from
 * the postcode, else the user's position. Each station is a tag: the first word of its brand and, below
 * it given `fuelType`, its current price of that fuel; the cheapest in view carry a star, on the map and
 * in the list. Picking a tag or a row sets `selected`.
 *
 * Leaflet builds its own DOM inside the map element, out of Angular's reach, so this component's
 * styles are not encapsulated: every rule is scoped under .station-map instead.
 */
@Component({
  selector: 'app-station-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './station-map.html',
  styleUrl: './station-map.scss',
  host: { class: 'station-map' },
})
export class StationMap {
  private readonly fuel = inject(FuelApi);
  private readonly config = inject(AppConfig);

  /** The chosen station. */
  readonly selected = model<NearbyStation | null>(null);
  /** The fuel whose current price the tags and the list show (the vehicle's preferred fuel); null: none. */
  readonly fuelType = input<string | null>(null);

  private readonly mapElement = viewChild.required<ElementRef<HTMLElement>>('map');

  protected readonly status = signal<LocationStatus>('locating');
  protected readonly position = signal<Point | null>(null);
  private readonly centre = signal<Point>(LONDON);
  private readonly bounds = signal<Bounds | null>(null);
  private readonly stations = signal(new Map<string, NearbyStation>());
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly zoomHint = signal(false);
  protected readonly expanded = signal(new Set<string>());

  // The postcode search: what is typed, and the place found.
  protected readonly postcodeText = signal('');
  protected readonly place = signal<PostcodePlace | null>(null);
  protected readonly searching = signal(false);
  protected readonly searchError = signal<string | null>(null);

  protected readonly addressLines = addressLines;
  protected readonly stationName = stationName;
  protected readonly fuelName = fuelName;

  /** Distances are from the postcode searched, else the user's position, else the map's centre. */
  private readonly origin = computed<Point>(() => {
    const place = this.place();
    return place ? { latitude: place.latitude, longitude: place.longitude } : (this.position() ?? this.centre());
  });
  protected readonly originLabel = computed(() => this.place()?.postcode ?? (this.position() ? 'your location' : 'the map centre'));

  /** The stations inside the visible map, nearest first, without the selected one (it is pinned above). */
  protected readonly inView = computed(() => {
    const bounds = this.bounds();
    if (!bounds) return [];
    const origin = this.origin();
    const selectedId = this.selected()?.id;
    return [...this.stations().values()]
      .filter((station) => station.id !== selectedId && inside(bounds, station))
      .map((station) => ({ station, km: distanceKm(origin, station) }))
      .sort((a, b) => a.km - b.km);
  });
  protected readonly listed = computed(() => this.inView().slice(0, LISTED));

  /** The ids of the stations in view with the lowest current price of the fuel shown (all of them on a tie). */
  protected readonly cheapest = computed(() => {
    const fuelType = this.fuelType();
    const bounds = this.bounds();
    const ids = new Set<string>();
    if (!fuelType || !bounds) return ids;
    let lowest = Infinity;
    for (const station of this.stations().values()) {
      const price = inside(bounds, station) ? priceOf(station, fuelType) : null;
      if (price === null) continue;
      const hundredths = Math.round(price * 100);
      if (hundredths < lowest) {
        lowest = hundredths;
        ids.clear();
      }
      if (hundredths === lowest) ids.add(station.id);
    }
    return ids;
  });

  protected readonly selectedDistance = computed(() => {
    const station = this.selected();
    return station ? formatDistance(distanceKm(this.origin(), station)) : '';
  });

  private map: L.Map | null = null;
  private readonly markers = new Map<string, L.Marker>();
  private userMarker: L.Marker | null = null;
  private placeMarker: L.Marker | null = null;
  private accuracyCircle: L.Circle | null = null;
  private watchId: number | null = null;
  private loadTimer: ReturnType<typeof setTimeout> | undefined;
  private requestId = 0;

  constructor() {
    linkLeafletStyles();
    afterNextRender(() => this.createMap());
    // The chosen station's tag stands out, whoever chose it, and the cheapest in view carry a star.
    effect(() => {
      const stations = this.stations();
      for (const [id, marker] of this.markers) {
        const station = stations.get(id);
        if (station) this.mark(marker, station);
      }
    });
    // Another fuel: every tag shows its price instead.
    effect(() => {
      this.fuelType();
      untracked(() => {
        const stations = this.stations();
        for (const [id, marker] of this.markers) {
          const station = stations.get(id);
          if (station) this.updateMarker(marker, station);
        }
      });
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.loadTimer);
      if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
      // A pan still animating would fire moveend after removal: drop the listeners and stop it first.
      const map = this.map;
      this.map = null;
      map?.off().stop().remove();
    });
  }

  protected distance(km: number): string {
    return formatDistance(km);
  }

  /** The station's current price of the fuel shown, as the list shows it: "139.9p", "—" where it is not sold; null without a fuel. */
  protected priceText(station: NearbyStation): string | null {
    const fuelType = this.fuelType();
    if (!fuelType) return null;
    const price = priceOf(station, fuelType);
    return price === null ? '—' : formatPence(price);
  }

  protected select(station: NearbyStation): void {
    this.selected.set(station);
    this.expanded.update((ids) => new Set(ids).add(station.id));
    this.map?.panTo([station.latitude, station.longitude]);
  }

  protected toggle(id: string): void {
    this.expanded.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** Back to the user's position, leaving any postcode searched. */
  protected recentre(): void {
    this.dropPlace();
    const position = this.position();
    if (position && this.map) this.map.setView([position.latitude, position.longitude], Math.max(this.map.getZoom(), 14));
  }

  protected setPostcodeText(text: string): void {
    this.postcodeText.set(text);
    this.searchError.set(null);
  }

  /** Centres the map on the postcode typed and measures distances from it. */
  protected async searchPostcode(): Promise<void> {
    const text = this.postcodeText().trim();
    if (!text) {
      this.searchError.set('Enter a postcode, such as M15 5AS, or the first half of one, such as M15.');
      return;
    }
    this.searching.set(true);
    this.searchError.set(null);
    try {
      const place = await this.fuel.postcode(text);
      this.place.set(place);
      this.postcodeText.set(place.postcode);
      this.showPlace(place);
    } catch (error) {
      const apiError = ApiError.from(error);
      this.searchError.set(apiError.fieldErrors['postcode']?.join(' ') ?? apiError.message);
    } finally {
      this.searching.set(false);
    }
  }

  /** Leaves the postcode: back to the user's position, if there is one. */
  protected clearPostcode(): void {
    this.postcodeText.set('');
    this.recentre();
  }

  private showPlace(place: PostcodePlace): void {
    const map = this.map;
    if (!map) return;
    const at: L.LatLngExpression = [place.latitude, place.longitude];
    if (this.placeMarker) {
      this.placeMarker.setLatLng(at);
    } else {
      this.placeMarker = L.marker(at, {
        icon: L.divIcon({ className: 'postcode-marker', html: '<span><i class="bi bi-geo-alt-fill"></i></span>', iconSize: [28, 34], iconAnchor: [14, 32] }),
        interactive: false,
        keyboard: false,
        zIndexOffset: 1500,
      }).addTo(map);
    }
    // The zoom of a GPS fix, and wider for an outward code, which covers a whole district.
    map.setView(at, place.kind === 'outcode' ? 13 : 14);
  }

  private dropPlace(): void {
    this.place.set(null);
    this.searchError.set(null);
    this.placeMarker?.remove();
    this.placeMarker = null;
  }

  private createMap(): void {
    const start = rememberedPosition() ?? LONDON;
    const element = this.mapElement().nativeElement;
    element.classList.toggle('inverted', this.config.mapInvertTiles);
    // The wheel zooms the map only once it has been clicked, so scrolling the page past it does not.
    const map = L.map(element, { zoomControl: true, scrollWheelZoom: false }).setView([start.latitude, start.longitude], 13);
    map.on('click focus', () => map.scrollWheelZoom.enable());
    map.on('mouseout blur', () => map.scrollWheelZoom.disable());
    L.tileLayer(this.config.mapTileUrl, {
      attribution: this.config.mapAttribution,
      maxZoom: 19,
      // The origin only, and only to the tile server: index.html's no-referrer still covers everything else.
      referrerPolicy: this.config.mapReferrerPolicy || false,
    }).addTo(map);
    map.on('moveend', () => {
      this.trackView();
      this.scheduleLoad(DEBOUNCE_MS);
    });
    this.map = map;
    this.trackView();
    this.locate();
  }

  private locate(): void {
    if (!('geolocation' in navigator)) {
      this.status.set('unsupported');
      this.scheduleLoad(0);
      return;
    }
    this.watchId = navigator.geolocation.watchPosition(
      (fix) => this.onFix(fix),
      (error) => this.onFixError(error),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
  }

  private onFix(fix: GeolocationPosition): void {
    const point = { latitude: fix.coords.latitude, longitude: fix.coords.longitude };
    const first = !this.position();
    this.position.set(point);
    this.status.set('located');
    rememberPosition(point);
    const map = this.map;
    if (!map) return;
    const at: L.LatLngExpression = [point.latitude, point.longitude];
    if (this.userMarker && this.accuracyCircle) {
      this.userMarker.setLatLng(at);
      this.accuracyCircle.setLatLng(at).setRadius(fix.coords.accuracy);
    } else {
      this.accuracyCircle = L.circle(at, { radius: fix.coords.accuracy, className: 'user-accuracy', interactive: false }).addTo(map);
      this.userMarker = L.marker(at, {
        icon: L.divIcon({ className: 'user-location', html: '<span></span>', iconSize: [18, 18] }),
        interactive: false,
        keyboard: false,
        zIndexOffset: 2000,
      }).addTo(map);
    }
    // The first fix centres the map, which loads the stations around it (moveend), unless the user
    // has already searched a postcode.
    if (first && !this.place()) map.setView(at, 14);
  }

  private onFixError(error: GeolocationPositionError): void {
    if (this.position()) return; // a later hiccup: keep the last fix
    this.status.set(error.code === error.PERMISSION_DENIED ? 'denied' : error.code === error.TIMEOUT ? 'timeout' : 'unavailable');
    this.scheduleLoad(0);
  }

  private trackView(): void {
    const map = this.map;
    if (!map) return;
    const centre = map.getCenter();
    const bounds = map.getBounds();
    this.centre.set({ latitude: centre.lat, longitude: centre.lng });
    this.bounds.set({ south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast() });
  }

  private scheduleLoad(delay: number): void {
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => void this.load(), delay);
  }

  private async load(): Promise<void> {
    const map = this.map;
    if (!map) return;
    const centre = this.centre();
    const bounds = map.getBounds();
    const corners = [bounds.getNorthEast(), bounds.getSouthWest()].map((corner) => ({ latitude: corner.lat, longitude: corner.lng }));
    const farthest = corners.reduce((a, b) => (distanceKm(centre, a) >= distanceKm(centre, b) ? a : b));
    const { radiusKm, capped } = searchRadius(centre, farthest);
    const request = ++this.requestId;
    this.loading.set(true);
    try {
      const result = await this.fuel.nearby(centre.latitude, centre.longitude, radiusKm, LIMIT);
      if (request !== this.requestId) return; // the map moved on: a newer search is coming
      this.addStations(result.stations);
      this.zoomHint.set(capped || result.stations.length >= LIMIT);
      this.loadError.set(null);
    } catch (error) {
      if (request === this.requestId) this.loadError.set(ApiError.from(error).message);
    } finally {
      if (request === this.requestId) this.loading.set(false);
    }
  }

  private addStations(found: NearbyStation[]): void {
    const map = this.map;
    if (!map) return;
    const stations = new Map(this.stations());
    for (const station of found) {
      stations.set(station.id, station);
      // A station found again may have new prices: its tag is rebuilt.
      const marker = this.markers.get(station.id);
      if (marker) this.updateMarker(marker, station);
      else this.markers.set(station.id, this.createMarker(station).addTo(map));
    }
    // Panning far and wide would keep thousands of markers: keep those in view, and the chosen one.
    const bounds = this.bounds();
    if (stations.size > KEPT && bounds) {
      for (const [id, station] of stations) {
        if (id === this.selected()?.id || inside(bounds, station)) continue;
        stations.delete(id);
        this.markers.get(id)?.remove();
        this.markers.delete(id);
      }
    }
    this.stations.set(stations);
  }

  private createMarker(station: NearbyStation): L.Marker {
    const marker = L.marker([station.latitude, station.longitude], {
      icon: this.icon(station),
      title: this.title(station),
      riseOnHover: true,
    });
    marker.on('click', () => this.select(this.stations().get(station.id) ?? station));
    marker.on('add', () => this.mark(marker, this.stations().get(station.id) ?? station));
    return marker;
  }

  /** Rebuilds a marker's tag from the station's latest data and the fuel shown. */
  private updateMarker(marker: L.Marker, station: NearbyStation): void {
    marker.setIcon(this.icon(station));
    this.mark(marker, station);
  }

  /**
   * The marker's state, which setIcon wipes: the chosen station stands out, the cheapest in view carry a
   * star (`is-cheapest`), and both rise above the rest. The tooltip says so, and the element gets it
   * itself: Leaflet sets the title only on an element it creates.
   */
  private mark(marker: L.Marker, station: NearbyStation): void {
    const selected = station.id === this.selected()?.id;
    const cheapest = this.cheapest().has(station.id);
    const title = cheapest ? `${this.title(station)}, the cheapest in view` : this.title(station);
    marker.options.title = title;
    const element = marker.getElement();
    element?.setAttribute('title', title);
    element?.classList.toggle('is-selected', selected);
    element?.classList.toggle('is-cheapest', cheapest);
    const offset = selected ? 1000 : cheapest ? 500 : 0;
    if (marker.options.zIndexOffset !== offset) marker.setZIndexOffset(offset);
  }

  /** A zero-size icon on the station, from which the tag hangs (station-map.scss). */
  private icon(station: NearbyStation): L.DivIcon {
    return L.divIcon({ className: 'station-marker', html: stationTag(station, this.fuelType()), iconSize: [0, 0] });
  }

  /** The tag's tooltip and accessible name: "ASDA, Unleaded (E10) 139.9p". */
  private title(station: NearbyStation): string {
    const fuelType = this.fuelType();
    if (!fuelType) return stationName(station);
    const price = priceOf(station, fuelType);
    return `${stationName(station)}, ${fuelName(fuelType)} ${price === null ? 'not sold' : formatPence(price)}`;
  }
}

/** "ASDA" for "ASDA EXPRESS". */
export function firstWord(name: string): string {
  return name.trim().split(/\s+/)[0];
}

/** The station's current price of the fuel, in pence per litre; null when it does not sell it. */
export function priceOf(station: NearbyStation, fuelType: string): number | null {
  return station.prices.find((price) => price.fuelType === fuelType)?.price ?? null;
}

/**
 * A station's tag, in two lines: the first word of its brand (else of its trading name), "SAINSBURYS"
 * for "SAINSBURYS LOCAL", and below it, with a fuel, its current price of it in pence, without the unit
 * and to at least one decimal ("139.7", "155.0"), or "—" where it does not sell it. The tooltip has the whole name and the price with its
 * unit. Built as elements, so a name from the feed is only ever text.
 */
function stationTag(station: NearbyStation, fuelType: string | null): HTMLElement {
  const tag = document.createElement('span');
  tag.className = 'station-tag';
  const brand = document.createElement('span');
  brand.className = 'station-tag-brand';
  brand.textContent = firstWord(stationName(station));
  tag.append(brand);
  if (fuelType) {
    const price = priceOf(station, fuelType);
    const amount = document.createElement('span');
    amount.className = 'station-tag-price';
    amount.textContent = price === null ? '—' : formatPenceValue(price);
    tag.classList.toggle('no-price', price === null);
    tag.append(amount);
  }
  // Shown on the cheapest in view (.is-cheapest on the marker, station-map.scss).
  const star = document.createElement('i');
  star.className = 'station-tag-star bi bi-star-fill';
  star.setAttribute('aria-hidden', 'true');
  tag.append(star);
  return tag;
}

/**
 * Leaflet's stylesheet: the "leaflet" bundle of angular.json, built but not injected into index.html,
 * so only the pages with a map load it. Linked once; the service worker caches it with the app.
 */
function linkLeafletStyles(): void {
  if (document.querySelector('link[data-leaflet-styles]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'leaflet.css';
  link.dataset['leafletStyles'] = '';
  document.head.appendChild(link);
}

function inside(bounds: Bounds, point: Point): boolean {
  return (
    point.latitude >= bounds.south && point.latitude <= bounds.north && point.longitude >= bounds.west && point.longitude <= bounds.east
  );
}

function rememberedPosition(): Point | null {
  try {
    const value = JSON.parse(localStorage.getItem(POSITION_KEY) ?? 'null') as Point | null;
    return value && Number.isFinite(value.latitude) && Number.isFinite(value.longitude) ? value : null;
  } catch {
    return null;
  }
}

function rememberPosition(point: Point): void {
  try {
    localStorage.setItem(POSITION_KEY, JSON.stringify({ latitude: point.latitude, longitude: point.longitude }));
  } catch {
    // Storage full or blocked: the map just starts in London next time.
  }
}
