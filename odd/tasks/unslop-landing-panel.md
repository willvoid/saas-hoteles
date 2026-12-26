# Feature: unslop-landing-panel

Branch: `feat/unslop-landing-panel`, from `main`. Delivery strategy: `ask-on-risk`.

## Objective
Replace the generic AI look of the system landing (`/`) and the panel.

## Scope
- Landing `/`: `unslop` only, over the original dark centered design (changed by the user, see T3).
- Panel (and the sign-in screens that share its styles): `unslop` only. Same layout, colors and behavior.
- Out: `/h/:slug` (user chose `/`), plan texts stored in the database, panel copy.

## Decisions
- "Más elegido" removed: it was assigned to the middle plan by position, not by sales.
- Landing copy moves from voseo to neutral Spanish.
- `unslop.py` is not copied: it runs dozens of paid generations. Only its profiles are used.

## Tasks
- [x] T1 Landing. Route: inline, the visual result needs browser iteration.
- [x] T2 Panel. Route: inline, mostly one file (`src/index.css`).
- [x] T3 Landing again. The user rejected the T1 redesign as too busy and asked for the previous design with only `unslop`.
  T1 sheet, font and tokens removed; previous structure restored without orbs, blur, gradients, glows and stock phrases. Route: inline.
- [x] T4 More professional landing, after the reference the user gave (sifende.com.py): light ground, two-column hero with one static
  sample folio, Figtree font, banded sections, action right under each price, sales plan in dark. Same sections and order. Route: inline.
  Look approved by the user.
- [x] T5 Dark mode for the landing, asked by the user: button in the bar, follows the device until the visitor chooses. Route: inline.
- [x] T6 Electronic invoicing removed from the landing: it is out of the MVP (user decision). Plan texts still come with it from the
  `planes` table, so `mvpModules` filters them; no migration. RED then GREEN in `src/utils/plans.test.ts`. Route: inline.
- [x] T7 Light and dark themes for sign-in, sign-up and password recovery, asked by the user. `AuthLayout` points the app tokens at the
  landing ones; hook renamed to `usePublicTheme`. Panel untouched. Route: inline.

## Evidence (T7)
- No RED: visual change; the theme rule already has tests. `npx vitest run`: 771 passed. `vite build`, `tsc` and `eslint` on touched files: ok.
- Browser: sign-in, sign-up first step (with errors) and recovery, at 1366 and 320px. Lowest contrast in light: 6.57:1.
- Not checked: Turnstile widget (last sign-up step), success messages, `/reset-password` from a real email link.

## Evidence (T5)
- RED then GREEN: `resolveTheme` in `src/utils/theme.test.ts`. `npx vitest run`: 770 passed. `vite build`, `tsc` and `eslint` on touched files: ok.
- Browser: device preference, button, choice kept after reload; both themes at 1366px, dark at 320px without overflow.
- Lowest text contrast: 5.17:1 dark, 5.48:1 light.

## Evidence (T4)
- `npx vitest run`: 767 passed. `vite build`, `tsc` and `eslint` on the landing: ok.
- Browser: 375, 820, 1024 and 1366px reviewed; no horizontal overflow at 320 and 820px.

## Evidence (T3)
- `npx vitest run`: 767 passed (the two `folioTotal` tests left with the sheet). `npx vite build`, `tsc` and `eslint` on the landing: ok.
- Browser: 1366 and 375px reviewed, 320px without horizontal overflow, mobile menu opens and closes.

## Evidence (T1, T2)
- RED then GREEN: `folioTotal` in `src/utils/landing.test.ts`. No RED for the visual changes.
- `npx vitest run`: 769 passed. `npx vite build`: ok.
- `tsc` and `eslint` on touched files: only errors that were already there (`FileText`, unused `React`, an effect in `CleanStatus`).
- Landing in the browser: 320, 375, 700, 820, 1024, 1366 and 1920px, no horizontal overflow; stay selection and annual prices.
- Panel in the browser: a temporary page with a demo user and no data, at 1366 and 375px; home, clients, room cards, modal, sign-in and sign-up.
- Not checked: the panel with a real session and data, `/hoteles`, `/superadmin`, a real phone.
- Commits: `18e24ef` (skills), `78fa459` (landing), and the panel commit that carries this note.
- The user approved `--no-verify` for landing and panel: the GGA pre-commit hook fails with a 401 (revoked Claude token).
- Native review: assessed medium, declined by the user for this candidate.
