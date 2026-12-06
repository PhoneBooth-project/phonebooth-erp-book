#!/usr/bin/env bash
# Live demo of essays 4 and 5 over HTTP, as the AI agent account (API key, no password).
set -euo pipefail
. "$(dirname "$0")/_env.sh"
KEY=$($DC exec -T odoo cat /var/lib/odoo/ai-agent.key | tr -d '\r\n')
URL="http://$BIND:$ODOO_PORT"
IDEM="demo-$(date +%s)"
BODY='{"customer_ref":"CATER01","lines":[{"sku":"DISH-KAPRAO","qty":20},{"sku":"DISH-SEEEW","qty":10}]}'
send() { curl -s -w '  HTTP %{http_code}\n' -X POST "$URL/demo/api/orders" \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -H "Idempotency-Key: $IDEM" -d "$1"; }
echo "1) the agent sends an order (key $IDEM)";              send "$BODY"
echo "2) network timeout, the agent retries the same request"; send "$BODY"
echo "3) same key, different body (a bug upstream)";         send '{"customer_ref":"CATER01","lines":[{"sku":"DISH-KAPRAO","qty":99}]}'
ID=$(curl -s -X POST "$URL/demo/api/orders" -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $IDEM" -d "$BODY" | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')
echo "4) the agent tries to confirm order id $ID itself (JSON-2 API)"
curl -s -w '  HTTP %{http_code}\n' -X POST "$URL/json/2/sale.order/action_confirm" \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d "{\"ids\":[$ID]}" | cut -c1-400
