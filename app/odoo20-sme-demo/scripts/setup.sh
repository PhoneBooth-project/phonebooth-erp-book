#!/usr/bin/env bash
# First run: make secrets, build, create the database with the demo addon. Re-run: just brings it up.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -f .env ]; then
  ( umask 077
    sed -e "s/^PG_PASSWORD=$/PG_PASSWORD=$(openssl rand -hex 24)/" \
        -e "s/^MASTER_PASSWD=$/MASTER_PASSWD=$(openssl rand -hex 24)/" \
        -e "s/^ADMIN_PASSWORD=$/ADMIN_PASSWORD=$(openssl rand -hex 12)/" \
        -e "s/^BIND=.*/BIND=${BIND:-127.0.0.1}/" \
        .env.example > .env
    # first run only: settings given in the environment go into .env (a second company, a UI kit)
    for v in COMPOSE_PROJECT_NAME ODOO_DB ODOO_PORT MODULES COMPOSE_PROFILES UI_PORT; do
      [ -n "${!v:-}" ] || continue
      grep -v "^$v=" .env > .env.tmp && mv .env.tmp .env
      printf '%s="%s"\n' "$v" "${!v}" >> .env
    done )
  echo "wrote .env (mode 600). Set BIND to this box's tailnet address to open it from other machines."
fi
. scripts/_env.sh
MODULES="${MODULES:-sme_demo}"
# the container user must read the conf; the home directory keeps others out
sed -e "s/__MASTER_PASSWD__/$MASTER_PASSWD/" -e "s/__PG_PASSWORD__/$PG_PASSWORD/" -e "s/__ODOO_DB__/$ODOO_DB/" \
    odoo/odoo.conf.template > odoo/odoo.local.conf
chmod 644 odoo/odoo.local.conf

$DC build odoo
$DC up -d db
until $DC exec -T db pg_isready -U odoo >/dev/null 2>&1; do sleep 1; done

if [ "$($DC exec -T db psql -U odoo -d postgres -tAc "select 1 from pg_database where datname='$ODOO_DB'")" != "1" ]; then
  DEMO_FLAG=""
  $DC run --rm --no-deps odoo odoo --help | grep -q -- '--without-demo' && DEMO_FLAG="--without-demo=all"
  echo "creating database $ODOO_DB with $MODULES ($DEMO_FLAG)"
  $DC run --rm --no-deps odoo odoo -d "$ODOO_DB" -i "$MODULES" $DEMO_FLAG --load-language=th_TH --stop-after-init
  printf "env.ref('base.user_admin').password = '%s'\nenv.cr.commit()\n" "$ADMIN_PASSWORD" \
    | $DC run --rm --no-deps -T odoo odoo shell -d "$ODOO_DB" --no-http >/dev/null
  echo "admin password set (ADMIN_PASSWORD in .env)"
fi

$DC up -d   # db, odoo, and ui when COMPOSE_PROFILES=ui
wait_login
echo "SETUP DONE: http://$BIND:$ODOO_PORT  login admin"
