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
- [ ] T1 Landing. Route: inline, the visual result needs browser iteration.
- [ ] T2 Panel. Route: inline, mostly one file (`src/index.css`).
