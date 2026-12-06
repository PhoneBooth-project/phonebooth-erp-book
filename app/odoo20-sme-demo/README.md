# odoo20-sme-demo

A small Odoo 20 Community instance for showing an SME owner what the essay
"ในยุค Vibe Coding … SME ควรสร้าง ERP ใช้เองด้วยหรือเปล่า" (see
`ψ/inbox/2026-12-06_founding-brief.md`) means in a running system.

The company is fictional: **ครัวตัวอย่าง (demo)**, a restaurant with two branches. That is the
essay's own example. Every name, price and quantity is made up. No client's data is in here, and
nothing from NSM's books goes into it beyond the general patterns those books made public.

## What it shows

| Essay point | What you do in the demo | Proof (test in `addons/sme_demo/tests/test_rules.py`) |
|---|---|---|
| 1. ERP means linked data, not many screens | Sell 2 plates of kaprao at branch 1 and deliver. Pork, basil, rice and eggs leave branch 1's stock by recipe (a kit BOM), branch 2 does not move, and the invoice links to the order | `test_one_dish_sold_cuts_its_recipe_from_that_branch` |
| 1. Waste and spoilage | Scrap 0.5 kg basil (a scrap move, `stock.move` with `is_scrap`). The loss has a date, a quantity and a location instead of being a gap found at stock count | `test_waste_is_a_record_not_a_missing_number` |
| 3. A backup is not a restore | `scripts/backup.sh`, then `scripts/restore-drill.sh` restores into a scratch DB, compares row counts with backup time, runs the same tests on the copy and drops it | `RESTORE DRILL PASS` line |
| 4. What an AI agent may do is a decision | The agent account (API key only, 90-day expiry) can draft orders. Confirming a sale, posting an entry or validating stock is refused on the model, so every door (web, JSON-2 API, REST route) meets the same rule | `test_ai_agent_drafts_but_cannot_confirm`, `scripts/demo-api.sh` step 4 |
| 5. An integration must survive retries | `POST /demo/api/orders` with an `Idempotency-Key`: the retry returns the first order; the same key with a different body is refused | `test_retried_order_is_not_a_second_order`, `scripts/demo-api.sh` steps 1-3 |
| 4. AI reads through MCP, read-only | `POST /mcp` inside the ERP (stateless JSON-RPC, same API key and rights). Four read tools: `stock_by_branch`, `sales_summary`, `recipe_cost`, `order_lookup`. Each call runs in a savepoint that is always rolled back, and leaves a row in `sme.mcp.call` (who, tool, arguments, ok, ms) | `tests/test_mcp.py` (5 tests, one proves a tool that tries to write leaves nothing), `scripts/demo-mcp.sh` |
| 7. Buy the core, build the edge | Stock, recipes, accounting, invoices and reports are stock Odoo. The custom addon is only the parts that are this business's own rules (359 lines of Python, tests included) | `wc -l addons/sme_demo/**/*.py` |

## Readiness levels (essay's closing section)

- **Prototype-ready:** `scripts/setup.sh` on an empty box.
- **Production-ready:** rules enforced on the model, tests in git, audit through Odoo's chatter
  and tracking, AI access fenced.
- **Operations-ready:** backup plus a restore drill that has actually passed. Not covered yet:
  monitoring, an on-call person, upgrade practice. Say so when demoing.
- **Enterprise-ready:** out of scope for this demo. There is no SSO, pen test, SLA or vendor
  assessment, and the demo should not pretend otherwise.

## Run

```
BIND=127.0.0.1 scripts/setup.sh      # first run makes .env with random secrets (mode 600)
scripts/test.sh                      # essay-rule tests, rolled back
scripts/backup.sh && scripts/restore-drill.sh
scripts/demo-api.sh                  # idempotency + AI fence over HTTP
scripts/demo-mcp.sh                  # the read-only MCP door + its audit rows
```

Connect Claude Code to it (the key is the AI agent's, scope `rpc`):

```
claude mcp add --transport http sme-demo http://<BIND>:<ODOO_PORT>/mcp \
  --header "Authorization: Bearer $(docker compose exec -T odoo cat /var/lib/odoo/ai-agent.key)"
```

On a box where you are not in the `docker` group, prefix with `DOCKER="sudo docker"`.
`BIND` is a loopback or tailnet address, never `0.0.0.0`. Login `admin`, password
`ADMIN_PASSWORD` in `.env`. Other demo users: `cashier@demo.test` (no password until set) and
`ai.agent@demo.test` (API key only, in `/var/lib/odoo/ai-agent.key` inside the container).

## A second company on the same box

The stack can run again beside the demo as a different company, with its own brand. Cat Lab
Ltd (`ψ/lab/cat-lab-ltd/`) was made this way.

**1. Copy the folder.** On the first run, `setup.sh` copies these settings from the environment
into `.env`:

- `COMPOSE_PROJECT_NAME`: wins over `name:` in the compose file, so the containers and volumes
  are separate
- `ODOO_DB`
- `ODOO_PORT` and `UI_PORT`
- `MODULES`: what the database starts with; `base` for a plain company
- `COMPOSE_PROFILES`

**2. Brand it before accounting goes in.** Run
`scripts/brand.sh "Name" logo.png TH` (optional `BRAND_PRIMARY` / `BRAND_SECONDARY` for report
colours). It sets the main company's name, logo and country.

Order matters:

- The country decides the chart of accounts when `account` is installed. TH gives `l10n_th`.
- The currency can only change while there are no journal entries.

**3. Add apps.** Run `scripts/install.sh sale_management,purchase,stock,account`. It stops the
server, installs, and starts it again.

**4. Optional compose profiles** (set in `COMPOSE_PROFILES`):

- `ui`: nginx serving a static site from `./ui` (`UI_DIR`), for example the company's UI kit.
  `ui.nginx.conf` serves `.md` as UTF-8 text and the web manifest with its own type.
- `kong`: DB-less Kong reading `kong/kong.yml`. It serves:
  - Odoo
  - `/web/database`, closed (404)
  - the `ui` site under `/kit/`
  - `/health`

  Its host port is loopback only.

`odoo.conf` sets `proxy_mode` because the stack sits behind Kong.

### Odoo 20 notes

- **Binary fields return a value object, not base64.** `company.logo` is a `BinaryValue`, so
  `bytes(v)` or `v.content` gives the image. Writing a base64 string still works. `brand.sh`
  handles both, so it still runs on 17 to 19.
- **Restart after rsync.** A single-file bind mount keeps the old inode when rsync replaces the
  file. After updating `ui.nginx.conf` or `kong/kong.yml`, run
  `docker compose up -d --force-recreate <service>`.
- **`sudo` drops environment variables.** `COMPOSE_PROFILES=x sudo docker compose ...` does not
  see the profile, so use `--profile x`.

## Layout

- `docker-compose.yml`: Postgres 17 and Odoo 20 (`odoo/Dockerfile` adds Thai fonts), plus the
  optional `ui` and `kong` services.
- `addons/sme_demo/`: seed (`hooks.py`), idempotent orders, AI fence, REST route, MCP
  (`mcp_core.py`, `controllers/mcp.py`), audit model, tests.
- `scripts/`: setup, test, backup, restore drill, API demo, MCP demo, `brand.sh`, `install.sh`.
- `kong/kong.yml`: the stack's own gateway rules.
- `ui.nginx.conf`: the `ui` service's site config.
