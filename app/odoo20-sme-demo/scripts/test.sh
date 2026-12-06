#!/usr/bin/env bash
# Run the essay-rule tests against a database (default: the demo DB). Rolls back; leaves no data.
set -euo pipefail
. "$(dirname "$0")/_env.sh"
DB="${1:-$ODOO_DB}"
mkdir -p backups; LOG="backups/test-$DB.log"
set +e
$DC run --rm --no-deps odoo odoo -d "$DB" -u sme_demo --test-tags /sme_demo --stop-after-init --no-http > "$LOG" 2>&1
rc=$?
set -e
grep -E "odoo\.addons\.sme_demo\.tests|odoo\.tests\.(result|stats)|(FAIL|ERROR):" "$LOG" | sed -E 's/^[0-9-]+ [0-9:,]+ [0-9]+ //' | tail -20
summary=$(grep -Eo "[0-9]+ failed, [0-9]+ error\(s\) of [0-9]+ tests" "$LOG" | tail -1 || true)
echo "SUMMARY [$DB]: ${summary:-no summary line} (odoo rc=$rc)"
case "$summary" in "0 failed, 0 error(s) of "*) [ "$rc" = 0 ] && exit 0 ;; esac
exit 1
