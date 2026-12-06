#!/usr/bin/env bash
# Install more Odoo apps into the database: scripts/install.sh sale_management,purchase,stock,account
# The server is stopped for the install and started again after it.
set -euo pipefail
MODS="${1:?usage: scripts/install.sh module[,module...]}"
. "$(dirname "$0")/_env.sh"
$DC stop odoo
$DC run --rm --no-deps odoo odoo -d "$ODOO_DB" -i "$MODS" --stop-after-init
$DC up -d odoo
wait_login
echo "INSTALL DONE: $MODS"
