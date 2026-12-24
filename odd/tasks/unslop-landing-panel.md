# Feature: unslop-landing-panel

Branch: `feat/unslop-landing-panel`, from `main`. Delivery strategy: `ask-on-risk`.

## Objective
Replace the generic AI look of the system landing (`/`) and the panel.

## Scope
- Landing `/`: `unslop` profile plus `professional-web-design`. Layout, type, color and copy.
- Panel (and the sign-in screens that share its styles): `unslop` only. Same layout, colors and behavior.
- Out: `/h/:slug` (user chose `/`), plan texts stored in the database, panel copy.

## Idea of the landing
The occupancy sheet every front desk knows shows what the system does: pick a stay, see its folio.

## Decisions
- "Más elegido" removed: it was assigned to the middle plan by position, not by sales.
- Landing copy moves from voseo to neutral Spanish.
- `unslop.py` is not copied: it runs dozens of paid generations. Only its profiles are used.

## Tasks
- [x] T1 Landing. Route: inline, the visual result needs browser iteration.
- [x] T2 Panel. Route: inline, mostly one file (`src/index.css`).

## Evidence
- RED then GREEN: `folioTotal` in `src/utils/landing.test.ts`. No RED for the visual changes.
- `npx vitest run`: 769 passed. `npx vite build`: ok.
- `tsc` and `eslint` on touched files: only errors that were already there (`FileText`, unused `React`, an effect in `CleanStatus`).
- Landing in the browser: 320, 375, 700, 820, 1024, 1366 and 1920px, no horizontal overflow; stay selection and annual prices.
- Panel in the browser: a temporary page with a demo user and no data, at 1366 and 375px; home, clients, room cards, modal, sign-in and sign-up.
- Not checked: the panel with a real session and data, `/hoteles`, `/superadmin`, a real phone.
- Commits: `18e24ef` (skills), `78fa459` (landing), and the panel commit that carries this note.
- The user approved `--no-verify` for landing and panel: the GGA pre-commit hook fails with a 401 (revoked Claude token).
- Native review: assessed medium, declined by the user for this candidate.
