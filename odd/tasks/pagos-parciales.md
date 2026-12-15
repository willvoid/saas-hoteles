# pagos-parciales

Branch: `feat/pagos-parciales` (from `main` at f7319b1).
Approved plan (full design): `C:\Users\Windows 11\.claude\plans\quiero-una-funci-n-para-encapsulated-koala-of-5f8df0fd-3670-43c0-92ab-13cbeb9bc42a.md`

## Objective
Guests can pay part of the total before check-out. Each payment gets an internal receipt; one final invoice for the full total applies the advances and charges only the balance.

## Problem / why
Money can only be recorded when the final invoice is issued, always for the full total.

## Decisions
- User: internal receipt per payment, single final invoice. On cancellation with advances, admin/gerente chooses refund or retain.
- Approved defaults: from reservation creation until invoicing; all plans; any operational role with its own open shift registers; only admin/gerente annul, refund, retain; excess stays refundable; no reversal of refunds/retentions in v1.
- Advances link to the reservation (not the folio) and cover every charge of its folios.

## Constraints
- Supabase calls only in `services/`; UI text in Spanish; amounts are whole guaranies.
- No remote migration, push or PR without separate authorization.
- Tasks 2-7 must be released together.
- Before release: accountant must confirm VAT treatment of advances and of retained penalties.

## Authorized scope
`saas-db/supabase/migrations/0032*`-`0034*`, `saas-db/tests/anticipos.sql`, `saas-db/README.md`, `src/**`.

## Tasks
- [x] T1 Fix `closeFolio` failing when check-out already closed the folio (vitest, RED first). RED 2 failed, GREEN 4/4; npm test 728/728; tsc 17 errors (baseline). Route: inline.
- [x] T2 0032: tables, RLS, account, ledger origins, register/annul RPCs, SQL tests. Commit 29ea8a7; also updated account counts in `finanzas.sql`. Route: delegated writer.
- [x] T3 0033: invoice triggers, refund, guard, cancellation RPC, SQL tests. Route: delegated writer.
- [x] T4 Types, utils, service, invoice form, invoice detail, ticket. Commit 1694a4d. Route: delegated writer.
- [x] T5 Reports and PDF. Commit b7f9036. Route: delegated writer.
- [x] T6 Panel, form and receipt in reservation and folio; balance in folio list and selector.
- [x] T7 Refund and cancellation dialogs, README.

## Checks
`npm test`, `npm run build`, `npm run lint`, `tsc` against baseline; SQL suites on a throwaway PostgreSQL 17.

## Delivery
Forecast: well over 400 authored lines. Strategy: ask-on-risk; chain strategy `feature-branch-chain` (user choice).

## Progress / evidence
T1 done.

T2: `anticipos.sql` RED (`relation "public.anticipos" does not exist`), then GREEN 88 ok. On base, finanzas 712, cargos_extra 130, aislamiento 226, cajas 20, planes 24 all passed. With 0032 (also re-applied once, idempotent): cargos_extra 130, aislamiento 226, cajas 20, planes 24 pass; finanzas fails because it hard-codes the template chart size. A scratch copy with the expected counts updated (accounts 35 to 36, system keys 11 to 12, postable 24 to 25) passes 712.

T2 committed as 29ea8a7.
- T2 verified by parent: anticipos 88, finanzas 712 (account counts +1), cargos_extra 130, aislamiento 226, cajas 20, planes 24 ok on throwaway PG17. Concurrency and real Supabase not tested. T1 native review: declined by user. For T3: annulled receipts keep saldo = 0. Next: T3.

T3: `anticipos.sql` RED (`function "public.devolver_anticipo(...)" does not exist`, after the 88 T2 checks), then GREEN 164 ok. With 0033 re-applied once: anticipos 164, finanzas 712, cargos_extra 130, aislamiento 226, cajas 20, planes 24 ok (throwaway PG17). Two real sessions: invoice vs invoice, refund vs invoice and invoice vs refund each block and the second is rejected. Receipts taken before the hotel had a chart debit their fund (not ANTICIPOS_CLIENTES) when consumed. Not tested: real Supabase/PostgREST, browser. Next: T4.

T4: vitest RED (missing `anticipos`/`anticipoService` modules, 5 new `facturaService` cases failing), then GREEN; npm test 745/745; build ok; tsc 17 errors (baseline); eslint on changed files leaves only 2 pre-existing `set-state-in-effect` errors (FacturaDetail, FacturaForm); GGA passed. Not tested: browser, real Supabase. Found by reading, not changed: when reception annuls an invoice, RLS `folios_reapertura_admin_gerente` makes the folio reopen in `anularFactura` match no row without error, so the folio stays closed (still billable from "Facturar folio existente"). Next: T5.

T5: vitest RED (5 failed, 3 passed), then GREEN 8/8; npm test 750/750; build ok; tsc 17 errors (baseline); eslint on changed files clean; GGA passed. Income is total_general - anticipo_aplicado of contado invoices plus non-annulled receipts minus DEVOLUCION movements; shifts add "Anticipos (neto)"; credit invoices stay excluded. The report queries have no pagination (as before), so a PostgREST row limit would truncate them silently. Not tested: browser, real Supabase/PostgREST (including the modo_pago embed on the advance tables). Next: T6.

T6 (partial, route: delegated writer): c3b85e6 adds panel, form, printable receipt, hooks, pure rules and the balance in the folio list and selector. vitest RED (15 failed), then npm test 765/765; build ok; tsc 17 errors (baseline); eslint clean on new files, FolioSelector and utils/services; pages keep their pre-existing errors. The mounting of `AnticiposPanel` in ReservationDetail (Folio tab) and FolioDetail is written but UNCOMMITTED: GGA rejects both files for older `any` usage and in-page fetching, and fixing it needs hooks outside the allowed surfaces. T6 stays open. Not tested: browser, printing, real Supabase/PostgREST (including the new embeds). List balances use `total_acumulado`; the panel total uses active charges.
- T6 page mounting committed with --no-verify (user choice): GGA rejects pre-existing `any` and in-page fetching in ReservationDetail/FolioDetail. Applies to those two pages only (also T7); cleanup is a separate task. Browser not tested.

T7 (partial, route: delegated writer): 19b2791 adds the Devolver action, the cancellation dialog component, pure validation and the README flow (GGA passed). The wiring of the dialog in ReservationDetail is written and staged but UNCOMMITTED: GGA rejects pre-existing page debt, and the `--no-verify` commit was denied by the session permission classifier. Until it is committed, cancelling still uses the plain estado change (the DB guard refuses it when advances remain). vitest RED (6 failed, 18 passed), then GREEN 24/24; with the wiring in the working tree: npm test 771/771, build ok, tsc 17 errors (baseline), eslint clean on non-page files, ReservationDetail 23 problems as at HEAD. FolioDetail needed no change. ReservationDetail is the only UI path that sets Cancelada. Service unchanged. Not tested: browser, real Supabase/PostgREST, component rendering. T7 stays open.
- T7 wiring committed as 82b3839 with --no-verify (user authorized). All tasks done. Pending: browser test on a dev Supabase with 0032+0033, accountant VAT confirmation, push/PR authorization.
- 0032 and 0033 applied to the dev Supabase project ws_hotel (user-authorized, via `supabase db query --linked`, each in one transaction). Verified read-only: tables, column, 4 RPCs executable, triggers, RLS, account in 4/4 hotels with chart. Not recorded in the remote migration history. SQL suites not run against it. Browser test pending.
