# Row counts for the module cycle check, run inside `odoo shell` (env is given). Reads only.
import json
import os

cr = env.cr
TABLES = ["sale_order", "sale_order_line", "purchase_order", "account_move", "account_move_line",
          "account_payment", "stock_picking", "stock_move", "stock_quant", "res_partner", "res_users",
          "res_users_apikeys", "product_product", "delivery_carrier", "account_payment_term",
          "res_partner_bank"]
# the addons' own tables and stored columns on Odoo tables: their rows are what an uninstall drops
EXTRA_TABLES = os.environ.get("EXTRA_TABLES", "pb_shipment_event,pb_mcp_call,pb_oauth_client,pb_oauth_code")
EXTRA_COLUMNS = os.environ.get("EXTRA_COLUMNS", "res_partner.pb_wht_tax_id,stock_picking.pb_status")
TABLES += [t for t in EXTRA_TABLES.split(",") if t]
out = {}
for t in TABLES:
    cr.execute("select to_regclass(%s)", [t])
    if cr.fetchone()[0]:
        cr.execute('select count(*) from "%s"' % t)
        out[t] = cr.fetchone()[0]
    else:
        out[t] = "-"  # table not there


def filled(t, c):
    cr.execute("select 1 from information_schema.columns where table_name=%s and column_name=%s", [t, c])
    if not cr.fetchone():
        return "-"
    cr.execute('select count(*) from "%s" where "%s" is not null' % (t, c))
    return cr.fetchone()[0]


for tc in filter(None, EXTRA_COLUMNS.split(",")):
    out[tc] = filled(*tc.split(".", 1))
out["stock_picking.carrier_tracking_ref"] = filled("stock_picking", "carrier_tracking_ref")
cr.execute("select coalesce(sum(amount_total_signed), 0) from account_move where state = 'posted'")
out["posted_total"] = float(cr.fetchone()[0])
cr.execute("select u.login, u.active, (select count(*) from res_users_apikeys k where k.user_id = u.id) "
           "from res_users u where u.login in ('arra.oracle@phonebooth.demo', 'ai.agent@phonebooth.demo')")
out["arra"] = ["%s active=%s keys=%s" % r for r in cr.fetchall()]
MODS = os.environ.get("MODS", "pb_ai_native,pb_shipping,pb_ledger").split(",")
cr.execute("select name, state from ir_module_module where name = any(%s) order by name", [MODS])
out["modules"] = dict(cr.fetchall())
cr.execute("select module, count(*) from ir_model_data where module = any(%s) group by module order by module", [MODS])
out["xmlids"] = dict(cr.fetchall())
from odoo.tools import config
kd = config["data_dir"]
out["key_files"] = sorted(f for f in os.listdir(kd) if f.startswith("arra-oracle"))
print("COUNTS", os.environ.get("STEP", "?"), cr.dbname, json.dumps(out, ensure_ascii=False, sort_keys=True))
