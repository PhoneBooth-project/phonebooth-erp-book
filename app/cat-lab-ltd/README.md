# Cat Lab Ltd

A fictional company for trying the ERP stack with a brand of its own: Odoo 20 Community with
Thai accounting, a Siamese-cat logo, and a UI kit for the apps around the ERP.

Made 2026-12-06 from Nat's requests:

- "บ. Cat Lab.co use siamese icon draw using omx codex"
- "Cat Lab Ltd"
- "now tailnet and docker compose? then ui app kit"
- "use tailwind and cdn or bundle"

## Phone Booth Cider Bar × Laris Labs Limited (2026-12-06)

Nat: "go Phone Booth Cider Bar X Laris Lab Ltd ใช้สี Phone Booth ด้วย แต่ว่ายังเป็นแมว Cat Lab อยู่ครับ
จะได้โฆษณาโฟนบูทด้วย". The kit (v3) now wears Phone Booth's CI colours (cream `#F2E2D6`, brick
`#672018`, charcoal `#292928`) and its lettering for the wordmark, while the mascot stays the Cat
Lab Siamese. The sample screens show a cider bar with made-up data. The Odoo company behind it is
still named Cat Lab Ltd.

## The app (2026-12-06)

Nat: "ทุกเมนูพวกนี้ต้องมีแอปของเราที่กดใช้เองจริง ได้เองจริงป่ะครับ?" So `ui-kit/index.html` is now
a working app on the real Odoo, and the style guide moved to `ui-kit/guide.html` (one menu item,
"คู่มือดีไซน์").

- **How it reaches Odoo:** the stack's `ui` nginx (`../odoo20-sme-demo/ui.nginx.conf`) proxies
  `/web`, `/odoo`, `/json`, `/mcp`, `/oauth` and the two `/.well-known/oauth-*` documents to Odoo
  on the same origin, and keeps `/web/database` closed. The app
  logs in with `/web/session/authenticate` and calls Odoo's own methods through
  `/web/dataset/call_kw`. The database name comes from `kit.config.json` on the box (not in git).
- **No business logic in the app.** Access rights, record rules and the sale/purchase workflows
  are Odoo's. The app shows data and calls `action_confirm` / `button_confirm`.
- **Pages:** หน้าแรก (today's confirmed sales, work waiting for a person, low stock), ขาย (orders,
  new quotation), สต็อก (on-hand against reorder points), อนุมัติ (confirm quotations, approve
  purchase orders; ones drafted by ARRA Oracle carry the "ร่างโดย ARRA Oracle" chip), บันทึก (the
  audit page: every MCP call, and the chatter history of sales and purchases), plus links to the
  guide and full Odoo. An account counts as ARRA Oracle when it is in the Odoo group
  "ARRA Oracle (drafts only)", the same group the fence checks; the name does not matter.
- **Demo data:** `seed/seed_cider_bar.py`, run inside `odoo shell`; safe to run again. Everything
  in it is invented. It also makes `staff@phonebooth.demo` (sales, stock and purchase user, Thai)
  with a random password written to `/var/lib/odoo/demo-staff.password` in the Odoo container,
  and ARRA Oracle (`arra.oracle@phonebooth.demo`), which drafted one quotation.
- **Try-it account** (Nat: "ทำเป็น demo สำหรับ account ทดสอบได้ไหมครับ? เขียนไว้ในหน้านั้นเลย"):
  `demo@phonebooth.demo`, same rights as staff, never admin. Its login and password live only in the
  box's `kit.config.json` (`"demo": {"login", "password"}`); the login page shows them with a
  one-tap button. Set the password with `DEMO_PW=... ` when running the seed. Visitors' orders
  stay in the demo Odoo; re-running the seed sets nothing back: opening stock is set only the first time, and orders stay.
- **Checked on 2026-12-06:** logged in as staff, created a quotation, confirmed it from อนุมัติ,
  Odoo confirmed it; stock page reads real quantities; no sideways overflow at 390 px.

## ARRA Oracle over MCP, with OAuth and an audit log (2026-12-06)

Nat: "mcp ai native and audit log? mcp oauth?", and "AI Agent ก็เปลี่ยนเป็น ARRA Oracle ครับ".
The addon `addons/pb_ai_native` puts an MCP server inside Odoo itself.

- **The door:** `POST /mcp`, stateless JSON-RPC (MCP protocol 2025-06-18, no SSE stream). A caller
  works with the rights of the Odoo user its token belongs to, nothing more.
- **Tools:** `stock_levels`, `sales_summary`, `order_lookup` and `pending_approvals` read only:
  each runs in a savepoint that is always rolled back. `draft_quotation` is the one write: it makes
  a draft quotation and posts "Drafted through MCP by ..." on its chatter.
- **The fence (on the model, not in the app):** users in the group "ARRA Oracle (drafts only)"
  are refused every step that needs a person, whatever door they come through (MCP, `/json/2`,
  the web client). A person confirms. Fenced methods (review 2026-12-07 closed the gaps after the
  first four):
  - sale: `sale.order.action_confirm`
  - purchase: `purchase.order.button_confirm`, `purchase.order.button_approve`
  - invoices and entries: `account.move.action_post`, `button_draft`, `button_cancel`
  - payments: `account.payment.action_post`, `account.payment.register.action_create_payments` (pb_ledger)
  - credit notes: `account.move.reversal.refund_moves`, `modify_moves` (pb_ledger)
  - stock: `stock.picking.button_validate`

  Tests: `addons/pb_ai_native/tests/test_fence.py` and `addons/pb_ledger/tests/test_fence_ledger.py`
  call each one as an AI test user and expect the refusal (`--test-tags /pb_ai_native,/pb_ledger`).
- **Audit log:** every MCP call, every token issued and every refusal leaves a `pb.mcp.call` row
  (user, method, tool, arguments, ok or error, ms, record made). Internal users can read it; nobody
  can edit it through the API. The app shows it on the บันทึก page.
- **OAuth 2.1 sign-in** (what Claude Code's `/mcp` and other MCP clients expect):
  - `/mcp` without a token answers 401 with `WWW-Authenticate: Bearer resource_metadata=...`.
  - Discovery: `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`.
  - `/oauth/register`: dynamic client registration for public clients; redirect URIs must be
    https or a loopback address.
  - `/oauth/authorize`: the person signs in with their Odoo login, then sees a consent page (in
    Thai, in the kit's colours) and says yes or no.
  - `/oauth/token`: PKCE S256 is required; a code works once and lives 300 s.
  - The token is an ordinary Odoo API key of that person, valid 30 days, named
    "MCP OAuth: <client>", so they can see and revoke it under Preferences > Account Security.
- **ARRA Oracle's own key:** the install creates or renames the ARRA Oracle user, puts it in the
  group, and writes a 90-day key to `<data_dir>/arra-oracle.<database>.key` (mode 0600) inside the
  Odoo container. Never print it. One file per database: data_dir is shared by all databases of the
  server (before 20.0.1.2.0 it was one `arra-oracle.key`; the upgrade moves it to the database's name
  only when its key signs in there). A daily job (`data/cron.xml`) writes a new key when the file is
  80 days old; the old key keeps working until its own 90 days run out.
- **Connect Claude Code:** `claude mcp add --transport http phonebooth http://<box>:<ui-port>/mcp`,
  then `/mcp` and sign in. The issuer is plain http on the tailnet; some clients insist on https
  and will need the tailnet-kong name (or another https front) first.
- **Install / upgrade:** copy `addons/pb_ai_native` into the stack's `addons/`, then with Odoo
  stopped: `docker compose run --rm --no-deps odoo odoo -d <db> -i pb_ai_native --stop-after-init`
  (`-u` to upgrade), and start Odoo again.
- **Checked on 2026-12-06:** ARRA Oracle's key lists the 5 tools, reads stock and drafted S00006;
  its confirm through `/json/2` was refused ("ARRA Oracle can only prepare drafts. Confirming a sale
  needs a person."). The full OAuth flow in a browser: register, sign in as the try-it account,
  consent, token (Bearer, 30 days), the same code a second time refused, a wrong PKCE verifier
  refused, then `pending_approvals` with the token. Each step shows on the บันทึก page.
- **Module cycle check** (`scripts/module-cycle.sh`, run on the box from the stack folder): on a
  throwaway database it installs the three modules with their tests, seeds twice, upgrades, backs up,
  uninstalls, installs again and restores the backup, printing row counts after every step, and
  counts the live database before and after.

## Shipping trail, purchases and proof photos (2026-12-06)

Nat: "ส่งของไปแล้ว ใช้ขนส่งอะไร track จากขนส่งออกวันไหน ถึงวันไหน ไปไหนมาบ้าง ... อัพรูป ... หลักฐานการซื้อ".

- **Odoo's own parts:** `stock_delivery` gives a delivery its carrier and tracking number. The
  addon `addons/pb_shipping` adds four demo carriers (Kerry Express, Flash Express, ไปรษณีย์ไทย EMS,
  the shop's own van; fixed price, no carrier API account) and `pb.shipment.event`, the parcel's
  trail: one dated row per scan (handed over, in transit, out for delivery, delivered, failed,
  returned) with a place and a note. The newest row is the parcel's status (`pb_status`), and the
  delivered row gives `pb_delivered_at`. Validating an outgoing delivery writes the first row.
- **No live carrier tracking:** the trail is typed in by people. A carrier's tracking API (Kerry,
  Flash, Thailand Post) needs an account with that carrier; it would write the same rows.
- **Photos are Odoo attachments** on the record: proof of delivery on the delivery, the receipt,
  tax invoice or transfer slip on the purchase order. The app opens the phone camera, shrinks a
  photo to 1600 px JPEG and uploads it (Odoo 20 takes the file in `raw`, not `datas`).
- **App pages:** ส่งของ (every delivery: carrier, tracking number, left on, arrived on, status;
  one delivery: set carrier, ship it out, add a status, photos) and ซื้อ (purchase orders with a
  photo count; one order: lines, approve, receive the goods, receipt photos).
- **Every action asks first** in the app's own confirm box, never `window.confirm`.
- **Checked on 2026-12-06:** shipped WH/OUT/00003 with Flash, added "in transit", attached a photo;
  received WH/IN/00001 and attached a receipt photo to P00001; the demo trail of WH/OUT/00001 reads
  handed over, two hubs, out for delivery, delivered.

## Invoices, receipts and tax: Ledger Loom on Odoo (2026-12-06)

Nat: "implement ฟังก์ชันเมื่อกี้ทั้งหมดใน Odoo ... เทียบ feature ต่อ feature ... อันไหนที่ Odoo มีอยู่แล้วก็ใช้
Odoo ... ไม่ต้องเอาข้อมูลจริงเข้า". Ledger Loom is Laris Labs' own invoice app (PocketBase). Its
company flow now runs on this Odoo, with **made-up data only**: no Ledger Loom or Laris record was
copied. Odoo does the work wherever it already can. The addon `addons/pb_ledger` adds only the gaps,
and the app's new menu item **บัญชี** has eight tabs on a second row.

| Ledger Loom | On Odoo 20 | Built here |
|---|---|---|
| Invoice number `INV-<timestamp>` on first save, `INV-DRAFT` before | Journal sequence: a draft has no number, posting gives `INV/2026/00001` (no gaps) | — |
| Quotation, then invoice | `sale.order` (quotation) and `account.move` (invoice) | App tab ออกใบใหม่ |
| Split invoice `INV-<ref>-<n>` with percentages summing to 100 | Down payments (`sale.advance.payment.inv`: percentage or fixed). The final invoice deducts them | Same tab, "แบ่งงวด" |
| Direct invoice with free lines | `account.move` with product or text lines | Same tab, "ออกตรง" |
| Discount, % or amount | Line discount % | — |
| Due date = the 15th of next month | Payment term `days_end_of_month_on_the` 15 | Term "วันที่ 15 ของเดือนถัดไป" (hook) |
| No VAT | VAT 7% and the Thai tax invoice `TINV/…` issued on posting (`l10n_th`) | Company set to VAT-registered with a fake tax id 0000000000001 (hook) |
| Customer `withholding_tax_rate` (default 3) | Withholding taxes (3% service, 5% rent, …) taken at payment, with the 50 ทวิ report | `res.partner.pb_wht_tax_id`, added to **service** lines only (Thai withholding does not apply to goods) |
| net = total − withholding | Payment register: `withholding_net_amount`; the invoice total keeps VAT | Confirm box shows "ตัดหนี้ / หัก ณ ที่จ่าย / รับเข้าจริง" before paying |
| Receipt `OR-…` must point to a live invoice; cannot change its source | `account.payment` reconciled to the invoice; receipt PDF `account.report_payment_receipt` | Tab รับเงิน, and a pay form on each invoice (partial payments too) |
| An invoice with a receipt cannot be deleted; `voided` status | A posted invoice is never deleted: cancel a draft, or a credit note (`account.move.reversal`) for a posted one | "ยกเลิกด้วยใบลดหนี้" with a reason |
| Income counted once (an invoice drops out once receipted) | Accrual: income once, on the invoice; the payment only settles it | Tab สรุปรายได้ (by month and by customer) |
| `incomeNextYear` | The accounting date `date` can differ from the invoice date | "ลงบัญชีวันที่ (รายได้ปีหน้า)" field |
| Tax page (Corporate Income Tax) | No CIT estimate in Community | Tab ภาษี: SME 0/15/20% vs 20% flat, minus tax withheld; VAT per month (ภ.พ.30) |
| Customers (short name, tax id, withholding) | `res.partner` (`ref`, `vat`, `l10n_th_branch_name`, payment term) | Tab ลูกค้า (edit, add) |
| Issuer / company profile, bank accounts | `res.company`, `res.partner.bank` | Tab บริษัท (read-only), fake bank account (trusted, or Odoo 20 refuses to post) |
| Records list with filters and cards | — | Tab ใบแจ้งหนี้: search, status, customer, year, unpaid only; owed / overdue / drafts cards |
| ใบรับเงิน with a certified ID card copy ("สำเนาถูกต้อง", watermark) | — | Tab สำเนาบัตร: stamped in the browser, attached to the payment |
| Print | Odoo's PDFs: invoice, tax invoice, payment receipt (nginx now proxies `/report`) | Print buttons |

- **Rights:** staff and the try-it account get Odoo's Billing group, "Sales: all documents" (a down
  payment adds a line to someone else's order) and Contact Creation. ARRA Oracle gets none of them,
  and the fence in `pb_ai_native` now also refuses `account.payment.register.action_create_payments`
  and `account.move.reversal.refund_moves` to it.
- **Access errors** from Odoo ("อุ๊ย! ... ชนะใจผู้ดูแลระบบ") are shown as one plain line: which right
  is missing.
- **Demo data** (seed, all invented): a goods invoice paid in full; an event booking split 50%
  (paid, 225 baht withheld) with the final invoice still a draft; an overdue walk-in invoice; a
  monthly rent invoice; a wrong invoice voided by a credit note; a December invoice counted in
  January; a supplier bill for the tax page.
- **Checked on 2026-12-06 as the try-it account:** direct invoice for the bar service, posted as
  INV/2026/00006 with TINV, paid with 450 baht withheld (net 15,600) and the receipt printed; rent
  invoice INV/2026/00004 voided by RINV/2026/00002; a 30% down payment drafted from S00003; a
  customer edited; a certified copy attached to PBNK1/2026/00003. Every tab has exactly one current
  menu item and one current tab, and no page scrolls sideways.
- **Not ported:** Ledger Loom's personal workspace (40(2)/40(7)/40(8) personal income tax, other
  income) does not fit a company ERP. PND 3/53 filing files (Enterprise `l10n_th_reports`) are not
  in Community.

## What is here

- `icon/`: the logo (a Siamese face) and the mascot (the cat holding a lab flask), drawn with
  Codex's image tool. See `icon/README.md`.
- `ui-kit/`: the UI kit. It is a Tailwind CSS v4 theme with `cl-` components, plus a showcase
  page, a CDN starter and the build script. See `ui-kit/DESIGN.md`.

## How the ERP runs

The ERP is the `../odoo20-sme-demo/` stack, run a second time on the same box beside the demo
restaurant. It has its own compose project, database, volumes and ports. These are the steps
that built it on 2026-12-06:

```
# in a copy of the stack folder on the box
COMPOSE_PROJECT_NAME=catlab-ltd ODOO_DB=catlab ODOO_PORT=<port> UI_PORT=<port> \
  MODULES=base COMPOSE_PROFILES=ui,kong BIND=<tailnet address> scripts/setup.sh
# before accounting: TH then picks the Thai chart of accounts and THB
BRAND_PRIMARY=#583228 BRAND_SECONDARY=#1070C0 scripts/brand.sh "Cat Lab Ltd" brand/logo.png TH
scripts/install.sh sale_management,purchase,stock,account
cp tailnet-kong.override.yml docker-compose.override.yml && docker compose up -d kong
```

Notes on those steps:

- `brand/logo.png` is `ui-kit/icons/icon-512.png`.
- The kit goes in `ui/` beside the compose file. After an update: `./build.sh`, then copy
  `ui-kit/` to `ui/`.

What was checked on 2026-12-06:

- **Company:** Cat Lab Ltd, Thailand, THB, chart `th` (`l10n_th`), Thai language, report colours
  `#583228` and `#1070C0`, the Siamese face on the login page.
- **Modules:** `account`, `l10n_th`, `purchase`, `sale_management`, `stock`.
- **Through the stack's Kong:** `/web/login` returns 200, `/web/database/manager` returns 404,
  and `/kit/` returns 200.
- **UI kit:** served by the `ui` service, in light and dark, at desktop width and at 390 px.
- **CDN starter:** compiles the theme in the browser.

Hosts, addresses and the box-specific deploy scripts are left out of this repo on purpose.

## The tailnet name

The stack's Kong (`kong/kong.yml`) has four routes:

- Odoo
- `/web/database`, closed
- the kit under `/kit/`
- `/health`

`docker-compose.override.yml` puts that Kong on laris-co/tailnet-kong's `edge` network. A pull
request to laris-co/tailnet-kong adds the company's route and its tailscale sidecar. After it
merges:

1. The gateway's owner runs `git pull && ./deploy.sh` and then `./login.sh catlab`, and approves
   the new node once.
2. Odoo's `web.base.url` is set to the new name.

## Not done yet

The Odoo backend still wears Odoo's own colours. The kit covers the apps around the ERP. Giving
Odoo's screens the Cat Lab colours would take a small theme addon that sets Odoo's SCSS brand
variables.
