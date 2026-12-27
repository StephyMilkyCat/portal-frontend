# Milky Cat — Front end

An installable, offline-ready **progressive web app** for the Milky Cat API (`../api`), built with
**Angular 22**, **Bootstrap 5.3** (with ng-bootstrap 21) and a custom dark glass theme.

- **Sign in** against `POST /auth/login`. Tokens are refreshed automatically; a Web Lock makes sure only one
  tab refreshes at a time, because the API ends the whole session if a refresh token is presented twice.
  Signing in lands on the home page, or on the page that sent you to sign in.
- **Home** (`/`): a greeting in your time zone, a clock, shortcuts (Vault, Add a secret, and Users for
  administrators) and placeholder cards for what is to come.
- **Vault** (`/vault`): every TOTP/HOTP secret with recovery-code counts, search and filters.
- **Secret** (`/vault/:id`): the live one-time code (computed in the browser with Web Crypto, with a
  countdown ring), every parameter, and two locked panes: the **QR code**, **otpauth:// URI** and secret
  key, and the **recovery codes** (mark used/unused, copy, replace). **Unlock** asks for the password
  again (`POST /totp/unlock`) and unlocks the whole vault, every secret, for two minutes; the API sends
  the URI and codes only then (`GET /totp/{id}/reveal`). While it is unlocked an amber pill in the
  sidebar (on phones, the top bar) counts down and locks the vault when pressed, as do the panes' **Lock**
  buttons. When the time runs out every page locks again. Of a saved secret only the description can be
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
- **Time zones**: every date and time is shown in the signed-in user's time zone (`users.timezone`, an
  IANA name such as `Asia/Hong_Kong`) on every device, or in the device's own zone when the account has
  none. See [Time zones](#time-zones).

## Requirements

- Node.js 22 or later and **pnpm** 10 (`corepack enable` or `npm i -g pnpm`).
- The API running on `http://localhost:3000` (see `../api/README.md`). Its development CORS settings
  (`api/config/portal.yml`) allow `http://localhost:4200` and `http://localhost:8080`.

## Commands

```bash
pnpm install          # dependencies
pnpm start            # dev server on http://localhost:4200 (no service worker)
pnpm test             # unit tests (Vitest): OTP generation (RFC 4226/6238 vectors), URI parsing, time zones, profile rules, and the role field, home page, vault page, secret page (locked panes), vault lock and its countdown, unlock and description dialogs, and live code components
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

## Time zones

`TimeZoneService` (`src/app/core/time/`) decides the zone every date is shown in:

- When the signed-in user's profile has a `timezone`, that zone is always used, whatever zone the
  device is in. It is remembered in `localStorage`, so it applies from the first render and offline, and
  it is cleared on sign-out.
- When `timezone` is `null`, the device's zone is used (read again whenever the app becomes visible).

Absolute times go through the `dateTime` pipe (`src/app/shared/date-time.pipe.ts`), never Angular's
`DatePipe`, which cannot take an IANA zone name: `{{ value | dateTime: 'mediumDate' }}`, or `'medium'`,
`'long'` (with the zone, used in tooltips) and `'shortTime'`. Relative times ("3 minutes ago") do not
depend on the zone. The account menu in the sidebar shows the zone in use and where it comes from.

Administrators set a user's time zone from a list of the zones the browser knows, limited to the
names the API accepts (Area/Location, or `UTC`); "Not set" stores `null`.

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
| `src/app/layout/` | The signed-in shell (sidebar, mobile off-canvas menu) and the 404 page |
| `src/app/totp/` | Vault, secret detail, add-secret page, QR scanner, live code, manual-entry form, modals |
| `src/app/totp/otp/` | Base32, HOTP/TOTP generation and the `otpauth://` parser used for previews |
| `src/app/admin/` | User administration page, detail panel, create-user, edit-user and reset-password modals, the shared profile and role fields and their rules |
| `src/app/shared/` | Logo, avatars, clock, copy button, `dateTime` and relative-time pipes, toaster |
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
