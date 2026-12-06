"""A small read-only MCP server inside the ERP (stateless JSON-RPC over one POST).

Essay point 4 done for real: the AI reads through the same rights as the user the key
belongs to, every tool call runs in a savepoint that is always rolled back (a tool
cannot write even by mistake), and every call leaves an audit row.
"""
import json
import time

from odoo import fields

PROTOCOL = "2025-06-18"
SERVER = {"name": "sme-demo-odoo", "version": "20.0.1.1.0"}


class _Rollback(Exception):
    pass


def _stock_by_branch(env, args):
    domain = [("is_storable", "=", True)] if "is_storable" in env["product.product"]._fields else [("type", "=", "product")]
    if args.get("product_code"):
        domain.append(("default_code", "=", args["product_code"]))
    rows = []
    for wh in env["stock.warehouse"].search([]):
        for p in env["product.product"].search(domain, order="default_code"):
            rows.append({"branch": wh.name, "code": p.default_code, "product": p.name,
                         "qty": round(p.with_context(warehouse_id=wh.id).qty_available, 3),
                         "uom": p.uom_id.name})
    return rows


def _sales_summary(env, args):
    domain = []
    if args.get("date_from"):
        domain.append(("date_order", ">=", args["date_from"]))
    if args.get("date_to"):
        domain.append(("date_order", "<=", args["date_to"] + " 23:59:59"))
    out = {}
    for so in env["sale.order"].search(domain):
        row = out.setdefault(so.state, {"orders": 0, "amount_total": 0.0})
        row["orders"] += 1
        row["amount_total"] = round(row["amount_total"] + so.amount_total, 2)
    return {"by_state": out, "currency": env.company.currency_id.name}


def _recipe_cost(env, args):
    dish = env["product.product"].search([("default_code", "=", args.get("dish_code"))], limit=1)
    if not dish:
        raise ValueError("unknown dish_code: %s" % args.get("dish_code"))
    bom = env["mrp.bom"]._bom_find(dish)[dish]
    lines, cost = [], 0.0
    for line in bom.bom_line_ids:
        c = line.product_qty * line.product_id.standard_price
        cost += c
        lines.append({"code": line.product_id.default_code, "ingredient": line.product_id.name,
                      "qty": line.product_qty, "uom": (line.uom_id if "uom_id" in line._fields else line.product_uom_id).name, "cost": round(c, 2)})
    price = dish.lst_price
    return {"dish": dish.name, "price": price, "cost": round(cost, 2),
            "margin_pct": round((price - cost) / price * 100, 1) if price else None, "lines": lines}


def _order_lookup(env, args):
    so = env["sale.order"].search([("name", "=", args.get("name"))], limit=1)
    if not so:
        raise ValueError("unknown order: %s" % args.get("name"))
    return {"order": so.name, "state": so.state, "customer": so.partner_id.name,
            "amount_total": so.amount_total, "invoice_status": so.invoice_status,
            "deliveries": [{"name": p.name, "state": p.state} for p in so.picking_ids],
            "lines": [{"product": l.product_id.default_code, "qty": l.product_uom_qty,
                       "delivered": l.qty_delivered, "invoiced": l.qty_invoiced} for l in so.order_line]}


TOOLS = {
    "stock_by_branch": (_stock_by_branch, "Stock on hand per branch for every stocked ingredient (optionally one product_code).",
                        {"product_code": {"type": "string", "description": "e.g. ING-PORK"}}),
    "sales_summary": (_sales_summary, "Number and total of sale orders by state, optionally within dates (YYYY-MM-DD).",
                      {"date_from": {"type": "string"}, "date_to": {"type": "string"}}),
    "recipe_cost": (_recipe_cost, "Ingredient cost, price and margin of one dish, from its recipe (kit BOM).",
                    {"dish_code": {"type": "string", "description": "e.g. DISH-KAPRAO"}}),
    "order_lookup": (_order_lookup, "One sale order: state, deliveries, invoicing and lines.",
                     {"name": {"type": "string", "description": "e.g. S00007"}}),
}
REQUIRED = {"recipe_cost": ["dish_code"], "order_lookup": ["name"]}


def tools_list():
    return [{"name": n, "description": d,
             "inputSchema": {"type": "object", "properties": props, "required": REQUIRED.get(n, [])},
             "annotations": {"readOnlyHint": True}}
            for n, (_fn, d, props) in TOOLS.items()]


def _audit(env, method, tool, args, ok, error, started):
    env["sme.mcp.call"].sudo().create({
        "user_id": env.uid, "method": method, "tool": tool,
        "arguments": json.dumps(args, ensure_ascii=False) if args is not None else False,
        "ok": ok, "error": (error or "")[:250] or False,
        "duration_ms": int((time.monotonic() - started) * 1000),
    })


def handle(env, msg):
    """One JSON-RPC message in, one response dict out (None for notifications)."""
    started = time.monotonic()
    mid, method, params = msg.get("id"), msg.get("method"), msg.get("params") or {}

    def ok(result):
        return {"jsonrpc": "2.0", "id": mid, "result": result}

    def err(code, message):
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": code, "message": message}}

    if mid is None:  # notifications (e.g. notifications/initialized): nothing to answer
        return None
    if method == "initialize":
        return ok({"protocolVersion": params.get("protocolVersion") or PROTOCOL,
                   "capabilities": {"tools": {"listChanged": False}}, "serverInfo": SERVER,
                   "instructions": "Read-only ERP data of a fictional restaurant. Tools never write."})
    if method == "ping":
        return ok({})
    if method == "tools/list":
        _audit(env, method, None, None, True, None, started)
        return ok({"tools": tools_list()})
    if method != "tools/call":
        return err(-32601, "method not found: %s" % method)

    name, args = params.get("name"), params.get("arguments") or {}
    if name not in TOOLS:
        _audit(env, method, name, args, False, "unknown tool", started)
        return err(-32602, "unknown tool: %s" % name)
    try:
        try:
            with env.cr.savepoint():
                data = TOOLS[name][0](env, args)
                env.flush_all()
                raise _Rollback(data)  # always roll back: a read-only tool leaves nothing behind
        except _Rollback as r:
            data = r.args[0]
        env.invalidate_all()
    except Exception as e:  # tool errors are results the model can read, not protocol errors
        env.invalidate_all()
        _audit(env, method, name, args, False, str(e), started)
        return ok({"content": [{"type": "text", "text": "error: %s" % e}], "isError": True})
    _audit(env, method, name, args, True, None, started)
    text = json.dumps(data, ensure_ascii=False, default=str)
    return ok({"content": [{"type": "text", "text": text}], "isError": False})
