#!/usr/bin/env bash
# The ERP's own read-only MCP door, called the way an AI client calls it, as the AI agent account.
set -euo pipefail
. "$(dirname "$0")/_env.sh"
KEY=$($DC exec -T odoo cat /var/lib/odoo/ai-agent.key | tr -d '\r\n')
URL="http://$BIND:$ODOO_PORT/mcp"
rpc() { curl -s -X POST "$URL" -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" -d "$1"; echo; }
echo "1) initialize";  rpc '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"demo","version":"0"}}}' | cut -c1-200
echo "2) tools/list";  rpc '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | python3 -c 'import sys,json; print([t["name"] for t in json.load(sys.stdin)["result"]["tools"]])'
echo "3) recipe_cost"; rpc '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"recipe_cost","arguments":{"dish_code":"DISH-KAPRAO"}}}' | python3 -c 'import sys,json; print(json.load(sys.stdin)["result"]["content"][0]["text"][:300])'
echo "4) stock_by_branch ING-PORK"; rpc '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"stock_by_branch","arguments":{"product_code":"ING-PORK"}}}' | python3 -c 'import sys,json; print(json.load(sys.stdin)["result"]["content"][0]["text"])'
echo "5) no key";      curl -s -o /dev/null -w '   HTTP %{http_code}\n' -X POST "$URL" -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":5,"method":"tools/list"}'
echo "6) audit rows (newest 5)"
$DC exec -T db psql -U odoo -d "$ODOO_DB" -c \
  "select c.id, u.login, c.method, c.tool, c.ok, c.duration_ms from sme_mcp_call c join res_users u on u.id=c.user_id order by c.id desc limit 5"
