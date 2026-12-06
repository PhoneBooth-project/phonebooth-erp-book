#!/usr/bin/env bash
# Database dump + filestore + row counts. A backup is only trusted after scripts/restore-drill.sh passes on it.
set -euo pipefail
. "$(dirname "$0")/_env.sh"
umask 077; mkdir -p backups
ts=$(date +%Y%m%d-%H%M%S)
$DC exec -T db pg_dump -U odoo -Fc "$ODOO_DB" > "backups/$ts.dump"
$DC exec -T odoo tar -C /var/lib/odoo -cf - "filestore/$ODOO_DB" > "backups/$ts.filestore.tar"
$DC exec -T db psql -U odoo -d "$ODOO_DB" -tA -c \
  "select 'sale_order',count(*) from sale_order union all select 'res_partner',count(*) from res_partner
   union all select 'product_product',count(*) from product_product union all select 'stock_move',count(*) from stock_move
   union all select 'account_move',count(*) from account_move union all select 'sme_idempotency',count(*) from sme_idempotency" \
  > "backups/$ts.counts"
ls -l "backups/$ts".*
echo "BACKUP $ts"
