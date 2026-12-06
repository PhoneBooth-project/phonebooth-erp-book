#!/usr/bin/env bash
# Give the main company its name, logo, country and report colours.
#   scripts/brand.sh "Cat Lab Ltd" brand/logo.png TH
# Run it BEFORE installing accounting: the country then picks the chart of accounts, and the
# currency (THB for TH) can only change while there are no journal entries.
# Optional report colours: BRAND_PRIMARY=#5A3A2E BRAND_SECONDARY=#1E6FB8 scripts/brand.sh ...
set -euo pipefail
NAME="${1:?usage: scripts/brand.sh \"Company name\" [logo.png] [country code]}"
LOGO="${2:-}"
COUNTRY="${3:-}"
if [ -n "$LOGO" ]; then
  [ -f "$LOGO" ] || { echo "no logo file: $LOGO" >&2; exit 1; }
  LOGO="$(cd "$(dirname "$LOGO")" && pwd)/$(basename "$LOGO")"
fi
. "$(dirname "$0")/_env.sh"

NAME_B64=$(printf '%s' "$NAME" | base64 | tr -d '\n')
LOGO_B64=""
[ -z "$LOGO" ] || LOGO_B64=$(base64 < "$LOGO" | tr -d '\n')

# odoo shell runs what it reads on stdin; values travel base64-encoded so no quoting can break them
OUT=$({
  cat <<PY
import base64
name = base64.b64decode("$NAME_B64").decode()
logo = "$LOGO_B64"
country_code = "$COUNTRY".upper()
colors = {"primary_color": "${BRAND_PRIMARY:-}", "secondary_color": "${BRAND_SECONDARY:-}"}
PY
  cat <<'PY'
company = env.ref("base.main_company")
vals = {"name": name}
if logo:
    vals["logo"] = logo
if country_code:
    country = env["res.country"].search([("code", "=", country_code)], limit=1)
    assert country, "unknown country code %s" % country_code
    vals["country_id"] = country.id
    has_entries = "account.move.line" in env.registry and env["account.move.line"].search_count([], limit=1)
    if country.currency_id and not has_entries:
        country.currency_id.active = True
        vals["currency_id"] = country.currency_id.id
for field, value in colors.items():
    if value and field in company._fields:
        vals[field] = value
company.write(vals)
env.cr.commit()
stored = company.logo
if hasattr(stored, "content"):   # Odoo 20: a BinaryValue holding the raw bytes
    logo_size = len(stored.content)
else:                            # Odoo 17-19: base64 bytes
    logo_size = len(base64.b64decode(stored or b""))
print("BRAND name=%s country=%s currency=%s logo_bytes=%d" % (
    company.name, company.country_id.code, company.currency_id.name, logo_size))
PY
} | $DC run --rm --no-deps -T odoo odoo shell -d "$ODOO_DB" --no-http 2>&1) || { echo "$OUT" | tail -20 >&2; exit 1; }
echo "$OUT" | grep '^BRAND' || { echo "$OUT" | tail -20 >&2; exit 1; }

# a running server picks the new name up at once; restart it anyway so nothing cached stays old
if [ -n "$($DC ps -q odoo 2>/dev/null)" ]; then
  $DC restart odoo >/dev/null
  wait_login
fi
