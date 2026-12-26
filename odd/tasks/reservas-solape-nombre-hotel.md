# Reservation overlap guard and real hotel name

## Objective
Fix the two defects the user approved after the MVP readiness audit.

## Problem and why
- Staff can double-book a room: availability is checked only in the room picker and in the public booking RPC. Editing reservation dates never rechecks it.
- Every tenant sees "Hotel San Martín" in the panel footer and in the report PDFs.

Both block a first real customer.

## Scope
In: database overlap guard (new migration), a readable UI error, the current hotel name in the footer and the three report PDFs.
Out: maintenance blocks (`bloqueos_habitacion`), invoices, legal pages, any remote database change.

## Constraints
- Overlap rule, same as `fn_registrar_reserva_landing` (0009): half-open `[fecha_entrada, fecha_salida)`, active detail rows, reservation states `pendiente`, `confirmada`, `check-in`.
- Existing overlapping rows must not block unrelated updates such as a check-in.
- Branch `fix/reservas-solape-nombre-hotel`, stacked on `feat/unslop-landing-panel`.
- No `--no-verify`, no push, no remote Supabase.

## Tasks
- [x] T1. Show the current hotel name in the footer and report PDFs. Route: delegated (6+ files). Commit `6e0c5ae` (not checked in a browser).
- [x] T2. Reject overlapping reservations in the database and explain it in the UI. Route: delegated (migration, SQL test, UI). Commit `f585722` (verified on a local database and by tests; UI not checked in a browser; migration not applied remotely).

## Acceptance
- No "San Mart" literal is rendered for a tenant; input placeholder examples may stay.
- Creating a reservation, adding a room or moving dates onto a taken room fails with a clear Spanish message.
- A departure and an arrival on the same day are allowed.

## Checks
`npm test`, `npm run build`, SQL test `saas-db/tests/reservas_solape.sql` if a local PostgreSQL is available.

## Delivery
Strategy `ask-on-risk`. Forecast: under 400 authored lines.

## Progress and evidence
Baseline before changes: 771 tests pass, build OK, lint already reports 640 errors.

The GGA pre-commit hook first failed with `401 OAuth access token has been revoked`; nothing was bypassed. After the user signed in again it reviewed T1, rejected the `doc.save()` side effect in `utils/reporteFinanzasPdf.ts` (callers now save the document), and then passed.

Added to the authorized surfaces afterwards: `Finanzas.tsx`, the five finance report files, `cargos_extra.sql` and `vite.config.ts`.

T1 (commit `6e0c5ae`):
- Name comes from `user.tenant.nombre`. Footer and the income and shift PDFs show it; the footer year is the current one.
- The finance PDFs show it too, passed from `Dashboard` through `Finanzas`, `ReportesPanel` and the four report components.
- RED then GREEN: `reporteNombreHotelPdf.test.ts` (12), `Footer.test.tsx` (2), `Finanzas.test.tsx` (5).
- `vite.config.ts` now includes `src/**/*.test.tsx`, so the component tests run under `npm test`.

T2 (commit `f585722`, verified locally):
- Migration 0034, `saas-db/tests/reservas_solape.sql`, error mapping in `reservationService`, and the room modal now shows the save error.
- Local PostgreSQL 17 with a Supabase stub: suite RED without 0034, 53/53 with it; 7 two-session concurrency checks pass and fail when the locks are removed.
- Save flows are single-statement or header first, so a rejection leaves no partial reservation data.
- `cargos_extra.sql`: its `t.reserva` helper now creates one room per reservation (same type and floor); assertions unchanged, 130/130 with 0034.
- `registro_publico.sql` fails with and without 0034 (line 100, "sifen").

Checks on the working tree: `npm test` 798 pass, `npm run build` OK, no new lint or type errors. Not verified: browser UI, a real Supabase/PostgREST.

Observed, out of scope: the staff room picker and the new guard ignore `bloqueos_habitacion`.

## Delivery result
Both pre-commit reviews passed. Native review of `6c86cfd..9e3aa07`: assessed medium risk, declined by the user for this candidate. The two work units exceed the 400-line forecast, mostly the migration and SQL suite: choose the pull request strategy before opening one.

## Remote database
With the user's authorization, on the dev project `ws_hotel`: the overlap query returned 0 rows, then 0034 was applied with `supabase db query --linked -f` inside a transaction. Read-only check: both triggers enabled, three functions present. Not recorded in the migration history (same as 0032 and 0033). This supersedes the earlier "not applied remotely" notes for `ws_hotel` only.

## Next step
Check both flows in a browser and push when the user decides.
