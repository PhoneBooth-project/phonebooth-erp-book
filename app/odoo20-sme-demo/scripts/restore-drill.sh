#!/usr/bin/env bash
# Essay 3: "having a backup does not mean you can restore". Restore the newest backup into a scratch
# database, compare row counts with the counts taken at backup time, run the same tests on it, drop it.
set -euo pipefail
. "$(dirname "$0")/_env.sh"
ts="${1:-$(ls backups/*.dump 2>/dev/null | sort | tail -1 | xargs -n1 basename | sed 's/\.dump$//')}"
[ -n "$ts" ] && [ -f "backups/$ts.dump" ] || { echo "no backup: run scripts/backup.sh first" >&2; exit 1; }
R="${ODOO_DB}_restore_drill"
start=$(date +%s)
cleanup() {
  $DC exec -T db dropdb -U odoo --if-exists "$R" || true
  $DC exec -T odoo rm -rf "/var/lib/odoo/filestore/$R" || true
}
trap cleanup EXIT
cleanup
$DC exec -T db createdb -U odoo -O odoo "$R"
$DC exec -T db pg_restore -U odoo -d "$R" --no-owner < "backups/$ts.dump"
$DC exec -T odoo sh -c "rm -rf /tmp/rd && mkdir -p /tmp/rd && tar -C /tmp/rd -xf - && mkdir -p /var/lib/odoo/filestore && mv /tmp/rd/filestore/$ODOO_DB /var/lib/odoo/filestore/$R && rm -rf /tmp/rd" \
  < "backups/$ts.filestore.tar"
ok=1
while IFS='|' read -r table want; do
  got=$($DC exec -T db psql -U odoo -d "$R" -tAc "select count(*) from $table")
  [ "$got" = "$want" ] && mark=OK || { mark=MISMATCH; ok=0; }
  echo "  $table backup=$want restored=$got $mark"
done < "backups/$ts.counts"
scripts/test.sh "$R" || ok=0
echo "restore took $(( $(date +%s) - start ))s"
[ "$ok" = 1 ] && echo "RESTORE DRILL PASS ($ts)" || { echo "RESTORE DRILL FAIL ($ts)"; exit 1; }
