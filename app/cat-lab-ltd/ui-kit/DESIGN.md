# Phone Booth Cider Bar × Laris Labs Limited UI kit (Cat Lab kit v3, Tailwind CSS v4)

Made 2026-12-06 for Cat Lab Ltd's apps: pages in front of the ERP, a staff phone app,
dashboards, and the screens where a person approves what an AI agent drafted.

The kit is one Tailwind CSS v4 theme, `src/catlab.css`. Brand tokens become utilities
(`bg-primary`, `text-ink-2`, `border-line`, `rounded-card`), and a small set of `cl-` component
classes covers the parts every screen repeats. `guide.html` shows all of it, with three sample
screens.

v1 was one hand-written `kit.css` with no Tailwind. It is in git history (commit `dfaf74e`).
Nat asked for Tailwind on 2026-12-06: "use tailwind and cdn or bundle".

## Three ways to load it

| Way | How | Use it for |
|---|---|---|
| Bundle | `<link rel="stylesheet" href="dist/kit.css">` | Pages with no build step of their own. It has every `cl-` class and every brand colour utility. Other utilities are there only where `index.html` uses them. No Tailwind script runs in the page. |
| Your build | `@import "tailwindcss";` then `@import "./catlab.css";` | Apps that already build (Vite, Next.js, Bun, the Tailwind CLI). Every utility you write is generated. |
| CDN | `starter-cdn.html`: `@tailwindcss/browser@4.3.5` with its SRI hash, plus the theme inline in `<style type="text/tailwindcss">` | Trying a screen in one HTML file. The browser compiles on every load and needs the internet. Tailwind says this is for development only. |

The bundle is the default because these pages are served on the company network. A page then
depends on one static file, not on a third-party script compiling CSS in every browser.

`./build.sh` builds the bundle and refreshes the starter's inline theme from `src/catlab.css`.

## Where the look comes from

The colours match Phone Booth Cider Bar's own Odoo app (Paper file "NSM + PhoneBooth App",
tokens page: graphite + crimson): crimson mark `#B7162D`, crimson `#F66B71` on dark, graphite
`#0E0F12`. Nat, 2026-12-06: "Phone booth มันแดงกว่านี้นะ เอาสีขาวเป็น default ครับ". So the
page is white by default and dark only when the user picks it. (The first try used the CI
board's maroon `#672018` on cream; it read too brown next to the app.)

The kit was made with Laris Labs Limited and advertises Phone Booth. The mascot stays the Cat Lab
Siamese drawn by Codex's image tool (`../icon/`). Its sapphire eyes are the accent, focus and
link colour. The wordmark "PHONE BOOTH" uses Phone Booth's CI lettering
(`fonts/phone-booth-ci.ttf`, Latin only); Thai stays IBM Plex Sans Thai.

Three rules follow from what the apps are for:

1. **Numbers first.** Figures use tabular digits and sit right-aligned in tables. Document
   numbers and product codes use the mono face.
2. **A state is a word, never only a colour.** Every ERP state has a chip with its name in it.
3. **An AI agent is always marked as one.** It gets its own chip and avatar with a robot icon.
   A person confirms a sale, posts an entry or validates stock; the AI only drafts.

## Colour

**White by default.** The page and cards are white, table heads and hovers a light graphite
grey. Crimson is kept for the one primary button, the active tab and the wordmark. Danger is
an orange-red (`#B23A00`), not crimson, so a destructive button never looks like the main
action.

Tailwind's default palette is switched off (`--color-*: initial`), so only brand colours exist
and `bg-blue-500` produces nothing.

The theme block is `@theme static`. That keeps every token as a CSS variable even when no
utility uses it, so plain CSS and scripts can read `var(--color-primary)` too.

| Token (utility root) | Light | Dark | Use |
|---|---|---|---|
| `page` | `#FFFFFF` | `#0E0F12` | page background |
| `surface` | `#FFFFFF` | `#181A1D` | cards, inputs |
| `surface-2` | `#F5F5F6` | `#202328` | table heads, hover |
| `surface-3` | `#ECECEE` | `#2A2D33` | switch track, meter track |
| `line` | `#E2E2E5` | `#33363D` | borders (a bare `border` uses it) |
| `line-strong` | `#8A8A92` | `#7D818B` | input borders |
| `ink` | `#0E0F12` | `#F4F4F5` | body text |
| `ink-2` | `#44464D` | `#C9CBD1` | secondary text |
| `ink-3` | `#5E6068` | `#A2A5AE` | help text, captions |
| `link` | `#0B5A9C` | `#6CC2FA` | links |
| `primary` | `#B7162D` | `#F66B71` | the one main action per screen, with `on-primary` |
| `accent` | `#1070C0` | `#6CC2FA` | second action, with `on-accent` |
| `focus` | `#1070C0` | `#6CC2FA` | focus outline |
| `success` | `#17703A` | `#7CD591` | done, in stock |
| `warning` | `#8A5300` | `#F2B657` | low stock, needs a person |
| `danger` | `#B23A00` | `#FF9A5C` | delete, out of stock, errors, with `on-danger` |

**Soft pairs for chips and alerts.** Use `bg-X-soft` with `text-X-ink`, where X is one of
`neutral`, `primary`, `accent`, `success`, `warning` or `danger`.

**Palette:**

- `crimson-900` to `crimson-100` (Phone Booth)
- `graphite-950` to `graphite-100` (Phone Booth)
- `seal-950` to `seal-400` (the cat's mask)
- `sapphire-300`, `-400`, `-600`, `-700`
- `teal-300`, `-500`, `-700`
- `white` and `black`

### Contrast

Measured on 2026-12-06 (WCAG 2.x, against `bg-page`). Every text token also clears 4.5:1 on
`surface`, `surface-2` and `surface-3`, in both themes (Pigment's rule: measure every pair).

| Token | Light | Dark |
|---|---|---|
| `ink` | 19.17 | 17.44 |
| `ink-2` | 9.42 | 11.82 |
| `ink-3` | 6.27 | 7.78 |
| `link` | 7.10 | 9.80 |
| `primary` | 6.63 | 6.63 |
| `success` | 6.15 | 10.75 |
| `warning` | 6.33 | 10.59 |
| `danger` | 6.00 | 9.15 |
| The six chip pairs | 6.18 to 11.59 | 8.83 to 11.05 |

`#1070C0` reads at 4.7:1 on `surface-2`. Use it for buttons and the focus ring; links use
`link`.

## Dark theme

Put `<html data-theme="dark">` on the page. The same token names get new values, so
`bg-surface text-ink` needs no `dark:` twin.

The `dark:` variant follows the attribute (`@custom-variant dark`). Use it only where a screen
should look different. Example: the CDN starter's sales box uses `dark:ring-primary/40`, because
the light ring is too faint on the dark page.

In the dark, depth comes from lighter surfaces and borders. The brown shadows fade into the
page.

## Type

- **Fonts:** `font-sans` is IBM Plex Sans Thai, with Sukhumvit Set, Thonburi, Noto Sans Thai
  and the system font as fallbacks. `font-mono` is IBM Plex Mono.
- **Sizes:** Tailwind's own scale, so `text-2xl` means the same here as anywhere: `text-xs`
  12 px up to `text-5xl` 48 px.
- **Line heights:** taller than Tailwind's, because Thai stacks tone marks and vowels above and
  below the line.

  | Size | Line height |
  |---|---|
  | up to `text-lg` | 1.65 |
  | `text-xl` | 1.45 |
  | `text-2xl` | 1.35 |
  | `text-3xl` | 1.3 |
  | `text-4xl` | 1.25 |
  | `text-5xl` | 1.2 |

- **Figures and codes:** `tabular-nums` (or `cl-num`) for figures; `font-mono` (or `cl-mono`)
  for codes.
- **No letter-spacing on Thai text.**
- **Thai compounds:** keep one that reads wrong when split in `whitespace-nowrap`, for example
  ไฟล์เดียว or ชุดเดียว. Thai has no spaces between words, so the browser may break inside one.

## Space, shape, elevation

- **Spacing:** Tailwind's 4 px scale (`p-4` is 16 px).
- **Corners:**
  - `rounded-control`, 10 px: buttons and inputs
  - `rounded-card`, 16 px: cards; the same curve as the app icon
  - Tailwind's `rounded-md` (6 px) and `rounded-3xl` (24 px) for the rest
- **Shadows:** `shadow-xs`, `shadow-sm`, `shadow-md` and `shadow-lg`, tinted graphite rather
  than grey.
- **Touch targets:** 40 px with a mouse. On a touch screen (`pointer: coarse`) buttons, inputs
  and selects grow to 44 px.

## Components

Component classes live in `@layer components`, so a utility on the same element wins:
`cl-btn cl-btn--primary w-full`.

| Class | Notes |
|---|---|
| `cl-btn` + `--primary`, `--accent`, `--secondary`, `--ghost`, `--danger`, `--sm`, `--lg`, `--icon`, `--block` | One primary button per screen. Busy state: `aria-busy="true"` plus `cl-spinner`. |
| `cl-field`, `cl-label`, `cl-input`, `cl-select`, `cl-textarea`, `cl-help`, `cl-error` | Errors set `aria-invalid="true"` and say what is wrong and what is expected. Focus is a 2 px outline that appears at once (no fade) and still shows in forced-colors mode. |
| `cl-search`, `cl-check`, `cl-switch` | The switch is a checkbox with `role="switch"`. |
| `cl-chip` + `--confirmed`, `--done`, `--cancel`, `--person`, `--ai`, `--icon` | ERP states: draft, confirmed, delivered, cancelled, needs a person, drafted by AI. |
| `cl-badge` | Count on an icon button. |
| `cl-avatar`, `cl-avatar--ai` | An AI agent gets the robot icon, never a person's initial. |
| `cl-card`, `cl-kpi` (`__label`, `__value`, `__delta--up/--down`) | The change is in words ("+8% จากเมื่อวาน"). |
| `cl-table-wrap`, `cl-table`, `cl-num`, `cl-mono` | Cells stay on one line and the frame scrolls sideways on a phone. Add `whitespace-normal` to a cell that should wrap. |
| `cl-tabs`, `cl-tab` | `role="tablist"` / `tab` / `tabpanel`. Arrow keys move between tabs. |
| `cl-alert` + `--success`, `--warning`, `--danger` | Icon, a bold first line, then the detail. |
| `cl-toast`, `cl-appbar` (`__brand`), `cl-bottomnav` | The toast shows with `data-show="true"`. |
| `cl-meter` + `--low`, `--out` | Stock level: `[--value:40%]` or `style="--value: 40%"`. |
| `cl-icon`, `cl-icon--sm`, `cl-spinner` | 24-grid stroke icons from the sprite in `guide.html`: copy the `<symbol>` you need. |

**Layout pieces are plain utilities, not classes.** This covers list rows, the empty state and
page grids. Copy them from `guide.html`.

**Sample screens are shown as they are.** `guide.html` puts each one in a `<figure>` with a
hairline border and a caption. It draws no fake browser bar and no phone bezel: the reader's
browser and phone are the real frame. Every icon inside a labelled control has
`aria-hidden="true"`.

## Building

- **What `./build.sh` does:**
  1. Downloads the Tailwind CLI v4.3.5 standalone binary for the machine. No Node needed.
  2. Checks it against the sha256 pinned in the script, the one published in the release's
     `sha256sums.txt`.
  3. Caches it in `~/.cache/catlab-ui-kit/`.
  4. Writes `dist/kit.css`, minified, about 41 KB.
  5. Refreshes the theme block in `starter-cdn.html`.
- **Commit both outputs.** The box that serves the kit then needs no build. Running the script
  twice gives the same files.
- **The bundle entry is `src/kit.css`.** It holds:
  - Tailwind with automatic source detection off
  - the theme
  - `@source "../index.html"`
  - `@source inline(...)` lines that keep every brand colour utility in the bundle
- **The CDN script** is pinned to 4.3.5 with `integrity="sha384-…"`. Its file was compared byte
  for byte with the npm tarball, whose sha512 matched the registry.
- **Never write `@import` or `@source` in `src/catlab.css`, not even in a comment.**
  `@tailwindcss/browser` adds Tailwind itself only when its CSS text has no `@import` anywhere.
  On 2026-12-06 one mention in a comment was enough: the starter rendered with the theme and the
  components, but with no utilities and no preflight. `build.sh` now refuses a theme like that.

## App icons

`icons/` holds:

- `favicon.ico` (16, 32 and 48 px) and `favicon-32.png`
- `apple-touch-icon.png`: 180 px, flattened on paper so iOS shows no black corners
- `icon-192.png` and `icon-512.png`
- `maskable-512.png`: the art at 80% on paper, safe for a round mask
- `logo-96.png` and `mascot-lab-320.png`

`manifest.webmanifest` lists them, with theme colour `#583228` and background `#FBF6F0`.

## Where it runs

`index.html` is served by the `ui` service of the Cat Lab Ltd compose project (nginx, read-only
mount). The stack's Kong also serves it under `/kit/`. See `../README.md`.
