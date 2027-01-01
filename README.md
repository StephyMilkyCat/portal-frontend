# Milky Cat — Front end

An installable, offline-ready **progressive web app** for the Milky Cat API (`../api`), built with
**Angular 22**, **Bootstrap 5.3** (with ng-bootstrap 21) and a custom dark glass theme.

- **Sign in** against `POST /auth/login`. Tokens are refreshed automatically; a Web Lock makes sure only one
  tab refreshes at a time, because the API ends the whole session if a refresh token is presented twice.
  Signing in lands on the home page, or on the page that sent you to sign in.
- **Home** (`/`): a greeting in your time zone, a clock, shortcuts (Refuels, Vault, and Users for
  administrators) and placeholder cards for what is to come.
- **Vault** (`/vault`): every TOTP/HOTP secret with recovery-code counts, search and filters. A card shows
  the start of the description as plain words, without its Markdown.
- **Secret** (`/vault/:id`): the live one-time code (computed in the browser with Web Crypto, with a
  countdown ring), every parameter, and two locked panes: the **QR code**, **otpauth:// URI** and secret
  key, and the **recovery codes** (mark used/unused, copy, replace). **Unlock** asks for the password
  again (`POST /totp/unlock`) and unlocks the whole vault, every secret, for two minutes; the API sends
  the URI and codes only then (`GET /totp/{id}/reveal`). While it is unlocked an amber pill in the
  sidebar (on phones, the top bar) counts down and locks the vault when pressed, as do the panes' **Lock**
  buttons. When the time runs out every page locks again. The description, if any, comes last in the side
  column, below the recovery codes, so on a narrow screen it ends the page. It is written in **Markdown**
  (GitHub-flavoured, by `marked`): a single line break stays a line break, links open in a new tab, task
  lists show boxes, and HTML typed in it is shown as typed. Angular's sanitizer cleans the result too. Of a saved secret only the description can be
  edited (and, once unlocked, the recovery codes replaced); anything else means deleting it and adding it
  again.
- **Add a secret** (`/vault/new`, from the Vault page; it has no item in the sidebar): **scan a QR code** with the camera, or drop, paste or upload a screenshot;
  paste a URI; or type the fields. A live preview shows the code before saving.
- **User administration** (`/admin/users`, administrators only): create users, edit their names, avatar,
  time zone and role, activate/deactivate, unlock, reset passwords, see and revoke sessions, and browse
  each user's activity. The role is picked from a dropdown of the roles `GET /users/roles` lists, new
  users starting with the API's default. A role is shown as its value with underscores as spaces and each
  word capitalized (`administrator` → Administrator, `read_only` → Read Only), so a role added to the API
  shows up without a front-end change. Administrators cannot change their own role.
- **Email recipients** (`/admin/email-recipients`, administrators only, under Administration): the groups
  of addresses outgoing mail is sent to, with their To, Cc and Bcc counts; create, rename and delete
  them. A group's page (`/admin/email-recipients/:id`) lists its addresses (To, then Cc, then Bcc),
  filters and searches them, and adds, edits and removes them in a dialog: an address, an optional name
  shown with it, and its field. A new group opens straight away, to add its addresses.
- **Refuels** (`/refuels`, the sidebar's Fuel section): every refuel of the shared vehicles, newest first, 20, 50
  or 100 a page; or filtered by vehicle, by UK month or both, every match with totals (litres, £ paid, miles).
  Each row has the station (its address on demand), the fuel and price, the amount paid (and the computed
  one when the receipt differed), the mileage, the range and the fuel economy of the fuel bought there
  (mpg, km/L, p/km, known once the vehicle's next refuel is logged). The latest refuel of each vehicle can be
  deleted. Filters, page and page size live in the URL. See [Refuels](#refuels).
- **Log a refuel** (`/refuels/new`, from the Refuels page): the vehicle (the default first) and its preferred
  fuel, the time (now, or earlier in UK time), the station on a live GPS map or around a postcode (each
  station tagged with its brand and its price of the preferred fuel, the cheapest in view starred), its
  fuel at the price in effect then, the miles travelled, litres and range; the amount follows, and the
  receipt's amount can replace it. Administrators can also **email the report** (its Refuel Report) once it is saved: to
  recipient groups picked in a dialog (searchable, with a Selected filter, however many there are),
  each previewed with its addresses, and to ad-hoc To/Cc/Bcc groups typed for this refuel only (an
  address, or `"First Last" <address>`). Every
  group gets its own mail, with the report as HTML and a one-page PDF (`POST /refuels/{id}/emails`).
- **Time zones**: every date and time is shown in the signed-in user's time zone (`users.timezone`, an
  IANA name such as `Asia/Hong_Kong`) on every device, or in the device's own zone when the account has
  none, on the 24-hour clock. See [Time zones](#time-zones).
- **Phones with a notch**: the layout keeps clear of the notch or Dynamic Island, the status bar and the
  home indicator, in the browser and installed. See [The safe area](#the-safe-area).
- **Phones**: breadcrumbs above every page, a back chevron in the top bar (but on Home), and pull to
  reload. See [On phones](#on-phones).

## Requirements

- Node.js 22 or later and **pnpm** 10 (`corepack enable` or `npm i -g pnpm`).
- The API running on `http://localhost:3000` (see `../api/README.md`). Its development CORS settings
  (`api/config/portal.yml`) allow `http://localhost:4200` and `http://localhost:8080`.

## Commands

```bash
pnpm install          # dependencies
pnpm start            # dev server on http://localhost:4200 (no service worker)
pnpm test             # unit tests (Vitest): OTP generation (RFC 4226/6238 vectors), URI parsing, time zones (and UK wall times), profile rules, refuel amounts, distances and fuel economy, and the role field, home page, vault page, secret page (locked panes), vault lock and its countdown, unlock and description dialogs, live code, station map (Leaflet, GPS mocked), log-a-refuel and refuels pages, the decimal places of number inputs, Markdown descriptions, email recipient groups and their addresses, and on phones the breadcrumbs, back and pull to reload
pnpm build            # production build in dist/portal/browser, using the production API
pnpm preview          # production build served on http://localhost:8080, with the service worker, using the local API
```

Sign in with the seeded `stephycat` user (its password is `SEED_USER_PASSWORD` in `api/.env`); it is an
administrator.

## Configuration

`/config.json` is read at startup, so a deployment can point the app at another API without a rebuild.
Each build configuration in `angular.json` copies its own file to the output:

| File | Used by | `apiBaseUrl` |
| --- | --- | --- |
| `config/development/config.json` | `pnpm start`, `ng build -c development`, `pnpm preview` | `http://localhost:3000` |
| `config/production/config.json` | `pnpm build` (the default production build) | `https://api.portal.stephy.cat` |

`pnpm preview` layers the `preview` configuration on top of `production`, so it is the production build
with the development `config.json`. To change the API of a deployed build, edit `config.json` in the
deployed files.

When either API host changes, also update `connect-src` in the Content-Security-Policy in `src/index.html`.

`config.json` may also set the refuel map's tiles: `mapTileUrl` (a Leaflet URL template),
`mapAttribution` (HTML), `mapReferrerPolicy` (the `Referer` policy of the tile requests only) and
`mapInvertTiles` (inverts the tiles' colours). Without them the map uses OpenStreetMap's standard tiles
(`https://tile.openstreetmap.org/{z}/{x}/{y}.png`, © OpenStreetMap contributors), inverted so the light
map looks dark. OpenStreetMap's [tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
allows light use like this app's, but refuses requests without a `Referer` (it answers an "Access
blocked" tile); the app sends none anywhere else (`referrer: no-referrer` in `index.html`), so the tile
layer sends the origin alone (`strict-origin-when-cross-origin`). Tiles load as images, which the
Content-Security-Policy allows from any `https:` origin. For a dark tile set, set `mapInvertTiles` to
`false`. (CARTO's free basemaps now answer every tile with "API KEY REQUIRED".)

## Refuels

The pages call `/vehicles`, `/refuels` and `/fuel/stations/{id}` (`../api/README.md`, "Refuel log";
`../SPEC-Refuel.md`). Vehicles are added with SQL; the app only sets their preferred fuel.

- **The map** (`src/app/refuel/station-map.ts`) is Leaflet 1.9, in the log-a-refuel page's lazy chunk. Its
  stylesheet is the `leaflet` bundle of `angular.json` (built, not injected into `index.html`), linked when
  a map is first shown. It follows the device's GPS (`watchPosition`), remembers the last position
  (`portal.refuel-position` in `localStorage`, the start when location is off), and searches
  `GET /fuel/nearby` around the map's centre whenever it stops moving (as far as its farthest corner, at
  most 50 km and 100 stations). The stations in view are listed nearest first from the user's position.
- **The preferred fuel** is chosen beside the vehicle and saved with it at once (`PATCH /vehicles/{registration}`),
  for everyone, since vehicles are shared; it is preselected at the station chosen, before the fuel of
  the vehicle's latest refuel. With one, each station's tag on the map shows the first word of its brand
  above its current price of that fuel, in pence without the unit ("139.7", "155.0"; "—" where it is not
  sold), the list shows the price too, and the cheapest in view have a yellow star on the corner of their
  tag and of their list icon. The tags are built as elements, so a name from the feed is only ever text.
- **Searching around a postcode** (above the map): a full postcode (`M15 5AS`, any case and spacing) or the
  first half of one (`M15`) is looked up with `GET /fuel/postcode` (the API asks postcodes.io, so the app
  itself still talks only to the API). The map centres there with a pin, and distances are measured from
  the postcode until it is left (× in the field, or the "Centre on my location" button). It is the way in
  when location is off, and when logging a refuel later, away from the station.
- **Times and months are UK times** (Europe/London), whatever the user's time zone: refuels happen in the
  UK, and the API groups them by UK month. "Earlier" is typed as a UK wall time (`zonedTimeToUtc`); in the
  hour the clocks go back it means the first of the two, and the hour they go forward is refused.
- **Mileage:** the opening mileage is the vehicle's last closing mileage; the user types the miles travelled,
  and the closing mileage follows. On a vehicle's first refuel the page asks for the odometer reading and
  sends the reading less the miles travelled as the opening mileage.
- **Numbers** (the odometer reading, miles, litres, range and the amount paid) take at most two decimal
  places, the scale of the columns they are stored in: the inputs refuse a third, typed, pasted or dropped
  (`appDecimalPlaces`, `src/app/shared/decimal-places.ts`), and the API checks it too.
- **The price** is the station's price row in effect at the refuel time. If another one was in effect by
  the time the refuel is saved (`409`), the page shows it and offers to save with it.
- **Amounts** are previewed as the API computes them (`amount.ts`: quantity × price ÷ 100, half-up to the
  penny, in integer arithmetic); the API's figures are the ones stored. Fuel economy is never computed
  here: the API sets it when the vehicle's next refuel is logged.

## Time zones

`TimeZoneService` (`src/app/core/time/`) decides the zone every date is shown in:

- When the signed-in user's profile has a `timezone`, that zone is always used, whatever zone the
  device is in. It is remembered in `localStorage`, so it applies from the first render and offline, and
  it is cleared on sign-out.
- When `timezone` is `null`, the device's zone is used (read again whenever the app becomes visible).

Absolute times go through the `dateTime` pipe (`src/app/shared/date-time.pipe.ts`), never Angular's
`DatePipe`, which cannot take an IANA zone name: `{{ value | dateTime: 'mediumDate' }}`, or `'medium'`,
`'long'` (with the zone, used in tooltips) and `'shortTime'`. Every time is on the **24-hour clock**
("Dec 20, 2026, 16:38:12 GMT+8", "16:38"), whatever the device's own setting; only the browser's own
date and time inputs follow the device. Relative times ("3 minutes ago") do not depend on the zone. The
account menu in the sidebar shows the zone in use and where it comes from.

Administrators set a user's time zone from a list of the zones the browser knows, limited to the
names the API accepts (Area/Location, or `UTC`); "Not set" stores `null`.

## The safe area

`index.html` asks for `viewport-fit=cover`, and the installed app's status bar is `black-translucent`, so on
an iPhone with a notch or Dynamic Island the page runs under the status bar and the notch (and, at the
bottom, the home indicator). `src/styles/_base.scss` sets `--portal-safe-top`, `-right`, `-bottom` and
`-left` from `env(safe-area-inset-*)` (0 on other screens), and every fixed or sticky part keeps clear
with them: the top bar's glass runs up behind the status bar while its buttons sit below it, and the
sidebar, the page's padding, off-canvas menus, modals, toasts, the update banner, the floating add button,
the sticky summary and the sign-in page allow for it too. A new fixed or sticky part needs the same.

## On phones

Below `lg` the shell has a top bar instead of the sidebar, and with it:

- **Breadcrumbs** above the page: Home, the pages above this one, then this page
  (`src/app/layout/page-trail.ts`). A route names its parent with `data.parent`, a sibling route's path
  (`refuels/new` → `refuels`); without one, its parent is Home. A new sub-page needs its `data.parent`.
- **Back**: a chevron at the left of the top bar, on every page but Home. It goes back to the previous
  page in the tab's history (by the Navigation API; a list's filters and pages, and the sign-in page, are
  not pages to go back to), and up to the parent when there is none or the browser cannot tell. The pages'
  own "← Vault" links are hidden on phones. Forms that save, and deleting a secret, replace their entry
  in the history, so going back does not return to them.
- **Pull to reload** (`src/app/layout/pull-to-refresh.ts`): with the page scrolled to the top, pulling it
  down brings a reload icon out from under the top bar; let go once it has come far enough and the page
  reloads. The page holds still meanwhile, so the browser's own pull to refresh (a tab's; the installed
  app has none) gives way to it. Touches on the map, in dialogs and menus, or in an area scrolled down are
  left alone.

## Avatars

An avatar is an `https` URL. The API downloads it when it is set and accepts only a JPEG, PNG, GIF or
WebP image of 64–2048 pixels a side and at most 1 MB (see `../api/README.md`). The forms check the
URL, then preview the image with its size once typing pauses; the API's verdict is shown under the field.
Avatars are loaded without a referrer, cropped to a fixed-size circle, and fall back to the initials
when the image cannot be loaded. The Content-Security-Policy allows images from any `https:` origin.

## How it is put together

| Path | Contents |
|---|---|
| `src/app/core/` | Runtime config, API client (unwraps the `{success, data}` envelope, Problem Details errors), auth service, interceptor and guards, time zone service and date formatting, PWA service (install prompt, updates, offline), toasts, confirm dialog |
| `src/app/auth/` | The login page |
| `src/app/home/` | The home page (`/`) |
| `src/app/layout/` | The signed-in shell (sidebar; on phones a top bar with back, the off-canvas menu and pull to reload, and breadcrumbs), its page trail and the 404 page |
| `src/app/totp/` | Vault, secret detail, add-secret page, QR scanner, live code, manual-entry form, modals |
| `src/app/totp/otp/` | Base32, HOTP/TOTP generation and the `otpauth://` parser used for previews |
| `src/app/admin/` | User administration page, detail panel, create-user, edit-user and reset-password modals, the shared profile and role fields and their rules; the email recipient groups page, a group's page, and the group and address dialogs (`email-*`) |
| `src/app/refuel/` | Refuels page, log-a-refuel page, the station map (Leaflet), the `/vehicles`, `/refuels` and `/fuel` clients, and amounts, distances, fuel labels and fuel economy formatting |
| `src/app/shared/` | Logo, avatars, clock, copy button, `dateTime` and relative-time pipes, toaster, `appDecimalPlaces` (number inputs that refuse more decimal places than allowed), and `app-markdown` with the `markdownText` pipe (Markdown as HTML, or as one line of plain words) |
| `src/styles/` | Every style used by more than one component. See [Styles](#styles). |
| `public/` | Web manifest, `favicon.ico`, the app icons in `icons/` and the in-app logo `images/brand-logo.webp` (all made from one cat photo; the logo is square and rounded by CSS to match the icons; the favicon and the `icon-*` files are rounded rectangles with transparent corners; `maskable-*` and `apple-touch-icon.png` stay square, because Android and iOS round them themselves) |
| `config/` | The runtime `config.json` for each build configuration (see Configuration) |

### Styles

Every style is in a `.scss` file: the global ones in `src/styles/`, one partial per concern, and each
component's own beside it (`styleUrl`, never inline `styles`). Templates use classes, not `style="…"`; the
one exception is `--i`, the position of a `.stagger` child, which sets its entrance delay.

- `src/styles.scss` loads, in order: `variables` (the palette, its light tints, the tones, Bootstrap
  overrides), `mixins`, Bootstrap, `base` (custom properties, aurora, typography), `surfaces` (glass,
  glow cards, modal / off-canvas / dropdown / toast skins), `components` (Bootstrap refinements), `tones`,
  `widgets` (tiles, icon boxes and tiles, search box, chips, option boxes, skeletons), `page` (`.page-header`,
  `.page-title`, `.back-link`, `.section`, `.empty-state`), `animations` (`.rise-in` with `.delay-1`…`4`,
  `.stagger`, `.floating`) and `utilities` (`.sticky-aside`, `.text-gradient`, …).
- A component stylesheet keeps only what is unique to it and starts with `@use "theme" as *;`, which
  gives it the palette (`$portal-violet`, `$portal-cyan-light`, …) and the mixins: `caps-label`,
  `display-title`, `gradient-text`, `gradient-border`, `icon-square`, `countdown-ring` and `tone`. Use
  the palette instead of colour literals.
- **Tones** colour a widget by meaning: `.tone-violet`, `-cyan`, `-pink`, `-teal`, `-amber`, `-rose` and
  `-slate` set `--tone` (a light tint) and `--tone-rgb`, which `.icon-box`, `.icon-tile`, the activity
  timeline and the toasts read through `tone-color()` and `tone-alpha()`. Without one they are violet.

### Security notes

- Tokens are kept in `localStorage` so every tab shares one session. The signed-in user's last profile
  (`GET /users/me`) is kept with them, so the name, role and administrator menu show at once and while
  the API is unreachable; it is loaded again on every start and removed on sign-out. It only shapes the
  menus: the API checks the role on every request. A strict Content-Security-Policy
  (`src/index.html`) limits scripts to the app's own files and network access to the API.
- QR scanning uses the browser's `BarcodeDetector` when it reads QR codes, and otherwise the ZXing
  WebAssembly decoder, which is served by the app itself (`/zxing/zxing_reader.wasm`), not from a CDN.
- Secrets, URIs and QR codes stay hidden until the user reveals them; responses that contain them are
  never cached by the service worker (it caches only the app shell, assets and `config.json`).
- The camera needs a secure context: HTTPS, or `localhost` during development.
