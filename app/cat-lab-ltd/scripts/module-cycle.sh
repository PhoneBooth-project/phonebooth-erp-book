#!/usr/bin/env bash
# Module cycle check for a set of Odoo addons on a throwaway database:
#   install -> seed -> tests -> upgrade -> backup -> uninstall -> reinstall -> restore the backup
# with row counts after every step. The live database is counted before and after and must match.
# Run from the stack folder on the box (the one with docker-compose.yml and .env):
#   DOCKER="sudo -n docker" bash cycle/module-cycle.sh
# Settings (env): MODS (comma list), TEST_TAGS, SEED (an odoo-shell script, run twice; empty = none),
# COUNTRY (main company country, default TH: Odoo picks the chart of accounts from it),
# CYCLE_DB (default pbcycle), KEEP=1 to keep the throwaway databases.
# Nothing here touches the live database except reading its counts; the throwaway ones are dropped
# with --force, because the live Odoo's cron thread connects to every database on the server
# (dbfilter only limits web requests).
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
cd "$HERE/.."
set -a; . ./.env; set +a
DC="${DOCKER:-docker} compose"
LIVE=${ODOO_DB:-catlab}; D=${CYCLE_DB:-pbcycle}; R=${D}_restored
MODS=${MODS:-pb_ai_native,pb_shipping,pb_ledger}
TEST_TAGS=${TEST_TAGS:-/pb_ai_native,/pb_ledger}
SEED=${SEED-$HERE/seed_cider_bar.py}
COUNTRY=${COUNTRY:-TH}
FAIL=0
odoo_run() { $DC run --rm --no-deps -T odoo odoo "$@" --no-http; }
counts() { $DC run --rm --no-deps -T -e STEP="$2" -e MODS="$MODS" -e EXTRA_TABLES="${EXTRA_TABLES-}" -e EXTRA_COLUMNS="${EXTRA_COLUMNS-}" odoo odoo shell -d "$1" --no-http --log-level=warn \
             < "$HERE/cycle_counts.py" 2>/dev/null | grep '^COUNTS' | tee -a "$HERE/cycle.log"; }
step() { echo; echo "=== $*" | tee -a "$HERE/cycle.log"; }
drop() { $DC exec -T db dropdb -U odoo --if-exists --force "$1"; $DC exec -T odoo rm -rf "/var/lib/odoo/filestore/$1" \
           "/var/lib/odoo/arra-oracle.$1.key"; }
: > "$HERE/cycle.log"

step "0 live database before"
counts "$LIVE" live-before
LIVE_KEY_BEFORE=$($DC exec -T odoo sh -c 'sha256sum /var/lib/odoo/arra-oracle*.key 2>/dev/null | cut -c1-12')
echo "live key file sha: $LIVE_KEY_BEFORE" | tee -a "$HERE/cycle.log"
drop "$D"; drop "$R"

step "1 install on an empty Thai database (with our tests)"
$DC run --rm --no-deps -T odoo odoo db init "$D" --country "$COUNTRY" --password "$(head -c 18 /dev/urandom | base64)" \
  > "$HERE/cycle-init.log" 2>&1 || FAIL=1
odoo_run -d "$D" -i "$MODS" --test-tags "$TEST_TAGS" --stop-after-init \
  > "$HERE/cycle-install.log" 2>&1 || FAIL=1
grep -E "odoo.tests.(result|stats)|ERROR|CRITICAL" "$HERE/cycle-install.log" | tail -6 | tee -a "$HERE/cycle.log"
counts "$D" after-install

step "2 seed demo data (twice: the second run must change nothing)"
if [ -n "$SEED" ]; then
  for n in 1 2; do
    $DC run --rm --no-deps -T odoo odoo shell -d "$D" --no-http --log-level=warn < "$SEED" >> "$HERE/cycle-seed.log" 2>&1 || FAIL=1
    counts "$D" after-seed-$n
  done
fi

step "3 upgrade (-u) the three modules: data must stay"
odoo_run -d "$D" -u "$MODS" --stop-after-init > "$HERE/cycle-upgrade.log" 2>&1 || FAIL=1
grep -E "ERROR|CRITICAL" "$HERE/cycle-upgrade.log" | tail -4 | tee -a "$HERE/cycle.log"
counts "$D" after-upgrade

step "4 backup (pg_dump + filestore) before taking anything out"
mkdir -p "$HERE/backup"; umask 077
$DC exec -T db pg_dump -U odoo -Fc "$D" > "$HERE/backup/$D.dump"
$DC exec -T odoo sh -c "tar -C /var/lib/odoo -cf - filestore/$D 2>/dev/null || true" > "$HERE/backup/$D.filestore.tar"
ls -l "$HERE/backup" | tail -2 | tee -a "$HERE/cycle.log"

step "5 uninstall the three modules"
$DC run --rm --no-deps -T -e MODS="$MODS" odoo odoo shell -d "$D" --no-http --log-level=warn < "$HERE/cycle_uninstall.py" \
  > "$HERE/cycle-uninstall.log" 2>&1 || FAIL=1
grep -E "^UNINSTALL|ERROR|CRITICAL|Traceback" "$HERE/cycle-uninstall.log" | tail -6 | tee -a "$HERE/cycle.log"
counts "$D" after-uninstall

step "6 install again on the same database"
odoo_run -d "$D" -i "$MODS" --stop-after-init > "$HERE/cycle-reinstall.log" 2>&1 || FAIL=1
grep -E "ERROR|CRITICAL" "$HERE/cycle-reinstall.log" | tail -4 | tee -a "$HERE/cycle.log"
counts "$D" after-reinstall

step "7 restore the step-4 backup into a new database"
$DC exec -T db createdb -U odoo -O odoo "$R"
$DC exec -T db pg_restore -U odoo -d "$R" --no-owner < "$HERE/backup/$D.dump" || FAIL=1
$DC exec -T odoo sh -c "mkdir -p /var/lib/odoo/filestore/$R" 
counts "$R" restored

step "8 live database after"
counts "$LIVE" live-after
LIVE_KEY_AFTER=$($DC exec -T odoo sh -c 'sha256sum /var/lib/odoo/arra-oracle*.key 2>/dev/null | cut -c1-12')
echo "live key file sha: $LIVE_KEY_AFTER" | tee -a "$HERE/cycle.log"

step "9 drop the throwaway databases"
[ "${KEEP:-0}" = 1 ] || { drop "$D"; drop "$R"; }
echo "CYCLE DONE fail=$FAIL" | tee -a "$HERE/cycle.log"
