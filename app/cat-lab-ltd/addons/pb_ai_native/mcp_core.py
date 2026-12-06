"""A small MCP server inside Odoo (stateless JSON-RPC over one POST).

- The AI works with the rights of the user its token belongs to. Nothing more.
- Read tools run in a savepoint that is always rolled back, so they cannot write by mistake.
- One write tool, draft_quotation, makes a draft only. Confirming it needs a person
  (models/ai_fence.py refuses action_confirm for ARRA Oracle accounts).
- Every call leaves an audit row in pb.mcp.call.
"""
import json
import time

PROTOCOL = "2025-06-18"
SERVER = {"name": "phonebooth-odoo", "version": "20.0.1.0.0"}


class _Rollback(Exception):
    pass


def _storable(env):
    P = env["product.product"]
    return [("is_storable", "=", True)] if "is_storable" in P._fields else [("type", "=", "product")]


def _stock_levels(env, args):
    domain = _storable(env)
    if args.get("product_code"):
        domain.append(("default_code", "=", args["product_code"]))
    mins = {op.product_id.id: op.product_min_qty for op in env["stock.warehouse.orderpoint"].search([])}
    rows = []
    for p in env["product.product"].search(domain, order="default_code"):
        qty, low = p.qty_available, mins.get(p.id, 0.0)
        rows.append({"code": p.default_code, "product": p.name, "qty": round(qty, 3), "uom": p.uom_id.name,
                     "reorder_min": low, "level": "out" if qty <= 0 else "low" if qty <= low else "ok"})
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


def _order_lookup(env, args):
    so = env["sale.order"].search([("name", "=", args.get("name"))], limit=1)
    if not so:
        raise ValueError("unknown order: %s" % args.get("name"))
    return {"order": so.name, "state": so.state, "customer": so.partner_id.name,
            "amount_total": so.amount_total, "created_by": so.create_uid.name,
            "deliveries": [{"name": p.name, "state": p.state} for p in so.picking_ids],
            "lines": [{"product": l.product_id.default_code, "name": l.product_id.name,
                       "qty": l.product_uom_qty, "delivered": l.qty_delivered} for l in so.order_line]}


def _pending_approvals(env, args):
    sos = env["sale.order"].search([("state", "in", ["draft", "sent"])])
    pos = env["purchase.order"].search([("state", "in", ["draft", "sent", "to approve"])])
    return {"quotations": [{"name": o.name, "customer": o.partner_id.name, "amount_total": o.amount_total,
                            "created_by": o.create_uid.name} for o in sos],
            "purchases": [{"name": o.name, "vendor": o.partner_id.name, "amount_total": o.amount_total,
                           "created_by": o.create_uid.name} for o in pos]}


def _draft_quotation(env, args):
    partner = env["res.partner"].search([("name", "=", args.get("customer"))], limit=1)
    if not partner:
        raise ValueError("unknown customer: %s (use the exact name)" % args.get("customer"))
    lines = []
    for item in args.get("lines") or []:
        p = env["product.product"].search([("default_code", "=", item.get("product_code"))], limit=1)
        if not p:
            raise ValueError("unknown product_code: %s" % item.get("product_code"))
        qty = float(item.get("qty") or 0)
        if qty <= 0:
            raise ValueError("qty must be more than 0 for %s" % item.get("product_code"))
        lines.append((0, 0, {"product_id": p.id, "product_uom_qty": qty}))
    if not lines:
        raise ValueError("a quotation needs at least one line")
    so = env["sale.order"].create({"partner_id": partner.id, "order_line": lines,
                                   "note": args.get("note") or False})
    so.message_post(body="Drafted through MCP by %s. A person confirms it." % env.user.name)
    return {"quotation": so.name, "state": so.state, "amount_total": so.amount_total,
            "next": "A person confirms it in the app (อนุมัติ) or in Odoo."}, "sale.order,%d (%s)" % (so.id, so.name)


# name: (function, description, properties, required, writes)
TOOLS = {
    "stock_levels": (_stock_levels, "Stock on hand of every stocked product with its reorder point and level (ok/low/out). Optional product_code.",
                     {"product_code": {"type": "string", "description": "e.g. PB-CID-APL"}}, [], False),
    "sales_summary": (_sales_summary, "Number and total of sale orders by state, optionally within dates (YYYY-MM-DD).",
                      {"date_from": {"type": "string"}, "date_to": {"type": "string"}}, [], False),
    "order_lookup": (_order_lookup, "One sale order: state, customer, who created it, deliveries and lines.",
                     {"name": {"type": "string", "description": "e.g. S00007"}}, ["name"], False),
    "pending_approvals": (_pending_approvals, "Quotations waiting to be confirmed and purchase orders waiting for approval.",
                          {}, [], False),
    "draft_quotation": (_draft_quotation,
                        "Create a DRAFT quotation. ARRA Oracle cannot confirm it; a person confirms it. "
                        "customer is the exact customer name; lines are product codes (see stock_levels) and quantities.",
                        {"customer": {"type": "string"},
                         "lines": {"type": "array", "items": {"type": "object", "properties": {
                             "product_code": {"type": "string"}, "qty": {"type": "number"}},
                             "required": ["product_code", "qty"]}},
                         "note": {"type": "string"}}, ["customer", "lines"], True),
}


def tools_list():
    return [{"name": n, "description": d,
             "inputSchema": {"type": "object", "properties": props, "required": req},
             "annotations": {"readOnlyHint": not writes, "destructiveHint": False}}
            for n, (_fn, d, props, req, writes) in TOOLS.items()]


def audit(env, method, tool, args, ok, error, started, record_ref=None):
    env["pb.mcp.call"].sudo().create({
        "user_id": env.uid, "method": method, "tool": tool,
        "arguments": json.dumps(args, ensure_ascii=False) if args is not None else False,
        "ok": ok, "error": (error or "")[:250] or False,
        "duration_ms": int((time.monotonic() - started) * 1000),
        "record_ref": record_ref or False,
    })


def handle(env, msg):
    """One JSON-RPC message in, one response dict out (None for notifications)."""
    started = time.monotonic()
    mid, method, params = msg.get("id"), msg.get("method"), msg.get("params") or {}

    def ok(result):
        return {"jsonrpc": "2.0", "id": mid, "result": result}

    def err(code, message):
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": code, "message": message}}

    if mid is None:
        return None
    if method == "initialize":
        return ok({"protocolVersion": params.get("protocolVersion") or PROTOCOL,
                   "capabilities": {"tools": {"listChanged": False}}, "serverInfo": SERVER,
                   "instructions": "Phone Booth Cider Bar demo ERP (made-up data). Read tools never write. "
                                   "draft_quotation makes drafts only; a person confirms."})
    if method == "ping":
        return ok({})
    if method == "tools/list":
        audit(env, method, None, None, True, None, started)
        return ok({"tools": tools_list()})
    if method != "tools/call":
        return err(-32601, "method not found: %s" % method)

    name, args = params.get("name"), params.get("arguments") or {}
    if name not in TOOLS:
        audit(env, method, name, args, False, "unknown tool", started)
        return err(-32602, "unknown tool: %s" % name)
    fn, writes = TOOLS[name][0], TOOLS[name][4]
    ref = None
    try:
        if writes:
            with env.cr.savepoint():
                data, ref = fn(env, args)
        else:
            try:
                with env.cr.savepoint():
                    data = fn(env, args)
                    env.flush_all()
                    raise _Rollback(data)
            except _Rollback as r:
                data = r.args[0]
            env.invalidate_all()
    except Exception as e:  # a refused or failed call is a result the model can read
        env.invalidate_all()
        audit(env, method, name, args, False, str(e), started)
        return ok({"content": [{"type": "text", "text": "error: %s" % e}], "isError": True})
    audit(env, method, name, args, True, None, started, ref)
    return ok({"content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False, default=str)}],
               "isError": False})
