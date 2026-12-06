# ภาคผนวก: โค้ดเต็ม

โค้ดทุกไฟล์ในภาคนี้ดึงตรงจาก git ของ erp-oracle ที่ commit `026783c` ไม่ได้พิมพ์ใหม่ เลข port ถูกแทนด้วย `<port>` ตามกฎของเล่ม

รวม 3,942 บรรทัด

## pb_ai_native: ประตูให้ AI (MCP, OAuth, รั้ว, บันทึก)

### `cat-lab-ltd/addons/pb_ai_native/__init__.py` (3 บรรทัด)

```python
from . import models
from . import controllers
from .hooks import post_init, uninstall
```

### `cat-lab-ltd/addons/pb_ai_native/__manifest__.py` (12 บรรทัด)

```python
{
    "name": "Phone Booth: AI native (MCP, AI fence, audit)",
    "summary": "An MCP door inside Odoo, a drafts-only rule for AI accounts, and an audit row for every AI call",
    "version": "20.0.1.2.0",
    "license": "LGPL-3",
    "author": "erp oracle (AI), Laris Labs Limited",
    "depends": ["sale_management", "sale_stock", "purchase", "account", "rpc"],
    "data": ["security/groups.xml", "security/ir.access.csv", "data/cron.xml"],
    "post_init_hook": "post_init",
    "uninstall_hook": "uninstall",
    "installable": True,
}
```

### `cat-lab-ltd/addons/pb_ai_native/controllers/__init__.py` (1 บรรทัด)

```python
from . import mcp
```

### `cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py` (211 บรรทัด)

```python
"""The MCP door and its OAuth 2.1 sign-in.

POST /mcp takes a Bearer token. A token is an Odoo API key (scope rpc) of one user, so the AI
gets exactly that user's rights. There are two ways to hold one:

1. OAuth 2.1 (what Claude Code, claude.ai and other MCP clients do by themselves):
   /mcp answers 401 with a pointer to /.well-known/oauth-protected-resource, the client registers
   itself (/oauth/register), sends the person to /oauth/authorize (Odoo login, then a consent
   page), and trades the code for a token at /oauth/token with PKCE (S256 only). The token is a
   fresh API key of the person who said yes, valid for 30 days, named after the client, so the
   person can see and revoke it in Odoo under Preferences > Account Security. The key works on
   all of Odoo's API (/json/2 too), not only /mcp, and the consent page says so.
2. A key made by hand (scripts, and the ARRA Oracle account, whose key the install writes to
   <data_dir>/arra-oracle.<database>.key).

Every token issued, every refusal and every MCP call leaves a pb.mcp.call row.
"""
import base64
import hashlib
import json
import secrets
from datetime import timedelta
from urllib.parse import urlencode, urlsplit

from markupsafe import escape

from odoo import fields, http
from odoo.http import request

from .. import mcp_core

TOKEN_DAYS = 30
CODE_SECONDS = 300


def _base():
    return request.httprequest.host_url.rstrip("/")


def _json(data, status=200, headers=None):
    resp = request.make_json_response(data, status=status)
    resp.headers["Cache-Control"] = "no-store"
    for k, v in (headers or {}).items():
        resp.headers[k] = v
    return resp


def _client(client_id):
    c = request.env["pb.oauth.client"].sudo().search([("client_id", "=", client_id or "")], limit=1)
    return {"name": c.name, "redirect_uris": c.redirect_uris.splitlines()} if c else None


def _audit_sys(user_id, method, tool, args, ok, error=None, ref=None):
    request.env["pb.mcp.call"].sudo().create({
        "user_id": user_id or request.env.ref("base.user_root").id, "method": method, "tool": tool,
        "arguments": json.dumps(args, ensure_ascii=False) if args else False,
        "ok": ok, "error": error or False, "duration_ms": 0, "record_ref": ref or False,
    })


class PhoneBoothMcp(http.Controller):

    # ---------- discovery ----------
    @http.route("/.well-known/oauth-protected-resource", type="http", auth="none", methods=["GET"], csrf=False)
    def protected_resource(self, **_kw):
        return _json({"resource": _base() + "/mcp", "authorization_servers": [_base()],
                      "bearer_methods_supported": ["header"], "scopes_supported": ["mcp"]})

    @http.route(["/.well-known/oauth-protected-resource/mcp"], type="http", auth="none", methods=["GET"], csrf=False)
    def protected_resource_mcp(self, **_kw):
        return self.protected_resource()

    @http.route("/.well-known/oauth-authorization-server", type="http", auth="none", methods=["GET"], csrf=False)
    def authorization_server(self, **_kw):
        b = _base()
        return _json({"issuer": b, "authorization_endpoint": b + "/oauth/authorize",
                      "token_endpoint": b + "/oauth/token", "registration_endpoint": b + "/oauth/register",
                      "response_types_supported": ["code"], "grant_types_supported": ["authorization_code"],
                      "code_challenge_methods_supported": ["S256"],
                      "token_endpoint_auth_methods_supported": ["none"], "scopes_supported": ["mcp"]})

    # ---------- dynamic client registration (RFC 7591), public clients only ----------
    @http.route("/oauth/register", type="http", auth="none", methods=["POST"], csrf=False)
    def register(self, **_kw):
        try:
            body = json.loads(request.httprequest.get_data() or b"{}")
        except ValueError:
            return _json({"error": "invalid_client_metadata"}, 400)
        uris = [u for u in body.get("redirect_uris") or [] if isinstance(u, str)]
        if not uris or any(not (u.startswith("http://127.0.0.1") or u.startswith("http://localhost")
                                or u.startswith("https://")) for u in uris):
            return _json({"error": "invalid_redirect_uri",
                          "error_description": "redirect_uris must be https or a loopback address"}, 400)
        client_id = "pbc_" + secrets.token_urlsafe(18)
        name = str(body.get("client_name") or "MCP client")[:80]
        request.env["pb.oauth.client"].sudo().create({"client_id": client_id, "name": name,
                                                      "redirect_uris": "\n".join(uris)})
        _audit_sys(None, "oauth/register", name, {"redirect_uris": uris}, True, ref=client_id)
        return _json({"client_id": client_id, "client_name": name, "redirect_uris": uris,
                      "grant_types": ["authorization_code"], "response_types": ["code"],
                      "token_endpoint_auth_method": "none"}, 201)

    # ---------- authorize: Odoo login, then consent ----------
    @http.route("/oauth/authorize", type="http", auth="none", methods=["GET", "POST"], csrf=False)
    def authorize(self, **kw):
        client = _client(kw.get("client_id"))
        redirect_uri = kw.get("redirect_uri") or ""
        if not client or redirect_uri not in client["redirect_uris"]:
            return request.make_response("Unknown client or redirect_uri.", status=400)
        if kw.get("response_type") != "code" or kw.get("code_challenge_method") != "S256" or not kw.get("code_challenge"):
            return request.make_response("PKCE with S256 and response_type=code are required.", status=400)
        if not request.session.uid:  # not signed in: Odoo's own login page, then back here
            return request.redirect("/web/login?" + urlencode({"redirect": request.httprequest.full_path}), local=True)
        user = request.env["res.users"].sudo().browse(request.session.uid)
        if request.httprequest.method == "POST":
            if not request.validate_csrf(kw.get("csrf_token")):
                return request.make_response("Bad form token.", status=400)
            if kw.get("decision") != "allow":
                _audit_sys(user.id, "oauth/authorize", client["name"], None, False, "denied by user")
                return request.redirect(redirect_uri + ("&" if "?" in redirect_uri else "?") +
                                        urlencode({"error": "access_denied", "state": kw.get("state", "")}), local=False)
            code = secrets.token_urlsafe(32)
            request.env["pb.oauth.code"].sudo().create({
                "code_hash": hashlib.sha256(code.encode()).hexdigest(), "client_id": kw["client_id"],
                "redirect_uri": redirect_uri, "user_id": user.id, "challenge": kw["code_challenge"],
                "expires_at": fields.Datetime.now() + timedelta(seconds=CODE_SECONDS)})
            return request.redirect(redirect_uri + ("&" if "?" in redirect_uri else "?") +
                                    urlencode({"code": code, "state": kw.get("state", "")}), local=False)
        hidden = "".join('<input type="hidden" name="%s" value="%s">' % (escape(k), escape(v))
                         for k, v in kw.items() if k in ("client_id", "redirect_uri", "response_type", "state",
                                                          "code_challenge", "code_challenge_method", "scope", "resource"))
        # the name is what the client says about itself; the redirect host is where the key really goes
        page = CONSENT % {"client": escape(client["name"]), "host": escape(urlsplit(redirect_uri).netloc or redirect_uri),
                          "user": escape(user.name), "company": escape(user.company_id.name),
                          "days": TOKEN_DAYS, "hidden": hidden, "csrf": escape(request.csrf_token())}
        return request.make_response(page, headers=[
            ("Content-Type", "text/html; charset=utf-8"), ("Cache-Control", "no-store"),
            # no other site may show this page in a frame and trick a click on "allow"
            ("X-Frame-Options", "DENY"), ("Content-Security-Policy", "frame-ancestors 'none'")])

    # ---------- token: code + PKCE in, a 30-day API key out ----------
    @http.route("/oauth/token", type="http", auth="none", methods=["POST"], csrf=False)
    def token(self, **kw):
        if kw.get("grant_type") != "authorization_code":
            return _json({"error": "unsupported_grant_type"}, 400)
        Code = request.env["pb.oauth.code"].sudo()
        Code.search([("expires_at", "<", fields.Datetime.now())]).unlink()
        rec = Code.search([("code_hash", "=", hashlib.sha256((kw.get("code") or "").encode()).hexdigest())], limit=1)
        data = rec and {"client_id": rec.client_id, "redirect_uri": rec.redirect_uri, "uid": rec.user_id.id,
                        "challenge": rec.challenge}
        rec.unlink()  # one use only, whatever happens next
        if not data or data["client_id"] != kw.get("client_id") or data["redirect_uri"] != kw.get("redirect_uri"):
            return _json({"error": "invalid_grant"}, 400)
        verifier = kw.get("code_verifier") or ""
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        if not secrets.compare_digest(challenge, data["challenge"]):
            _audit_sys(data["uid"], "oauth/token", data["client_id"], None, False, "PKCE check failed")
            return _json({"error": "invalid_grant", "error_description": "PKCE check failed"}, 400)
        client = _client(data["client_id"]) or {"name": "MCP client"}
        user = request.env["res.users"].sudo().browse(data["uid"])
        expires = fields.Datetime.now() + timedelta(days=TOKEN_DAYS)
        key = request.env["res.users.apikeys"].with_user(user).sudo(False)._generate(
            "rpc", "MCP OAuth: %s" % client["name"], expires)
        _audit_sys(user.id, "oauth/token", client["name"], None, True, ref="api key until %s" % expires.date())
        return _json({"access_token": key, "token_type": "Bearer", "expires_in": TOKEN_DAYS * 86400, "scope": "mcp"})

    # ---------- the MCP door ----------
    @http.route("/mcp", type="http", auth="none", methods=["POST", "GET"], csrf=False)
    def mcp(self, **_kw):
        auth = request.httprequest.headers.get("Authorization", "")
        uid = None
        if auth.lower().startswith("bearer "):
            uid = request.env["res.users.apikeys"].sudo()._check_credentials(scope="rpc", key=auth[7:].strip())
        if not uid:
            challenge = 'Bearer resource_metadata="%s/.well-known/oauth-protected-resource"' % _base()
            return _json({"jsonrpc": "2.0", "id": None, "error": {"code": -32001, "message": "sign in first (OAuth)"}},
                         401, {"WWW-Authenticate": challenge})
        if request.httprequest.method == "GET":  # no server-sent stream: this server is request/response only
            return request.make_response("", status=405, headers=[("Allow", "POST")])
        request.update_env(user=uid)
        env = request.env
        try:
            payload = json.loads(request.httprequest.get_data() or b"null")
        except ValueError:
            return _json({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}}, 400)
        if isinstance(payload, list):
            out = [r for r in (mcp_core.handle(env, m) for m in payload) if r is not None]
            return _json(out) if out else request.make_response("", status=202)
        if not isinstance(payload, dict):
            return _json({"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "invalid request"}}, 400)
        res = mcp_core.handle(env, payload)
        return _json(res) if res is not None else request.make_response("", status=202)


CONSENT = """<!doctype html><html lang="th"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>อนุญาตให้ AI เข้าถึง Odoo</title>
<link rel="stylesheet" href="/dist/kit.css"></head>
<body class="grid min-h-dvh place-items-center bg-page px-4 text-ink">
<form method="post" class="cl-card grid w-full max-w-[440px] gap-4">
  <img src="/icons/apple-touch-icon.png" width="56" height="56" class="rounded-2xl" alt="">
  <h1 class="text-2xl font-bold">อนุญาตให้ <span class="text-primary">%(client)s</span> เข้าถึง Odoo?</h1>
  <p class="text-ink-2">แอปนี้จะได้กุญแจ API ในชื่อ <strong>%(user)s</strong> ที่ %(company)s
  กุญแจนี้ใช้กับ Odoo ได้ทุกส่วนเท่าที่บัญชีนี้ทำได้ ไม่ใช่แค่เครื่องมือ MCP
  ถ้าเป็นบัญชี ARRA Oracle ขั้นที่ต้องให้คนทำ (ยืนยันขาย อนุมัติซื้อ ลงบัญชี ยกเลิกหรือดึงใบกลับเป็นร่าง รับเงิน ตัดสต๊อก) จะถูกปฏิเสธเสมอ</p>
  <ul class="grid list-disc gap-1 pl-5 text-sm text-ink-2"><li>กุญแจจะถูกส่งไปที่ <strong class="cl-mono">%(host)s</strong></li>
  <li>สิทธิ์นี้หมดอายุใน %(days)s วัน</li>
  <li>ถอนสิทธิ์ได้ใน Odoo: ค่ากำหนดของฉัน &gt; ความปลอดภัยของบัญชี</li><li>ทุกครั้งที่เรียกผ่าน MCP จะมีบันทึกให้ตรวจย้อนหลัง</li></ul>
  %(hidden)s<input type="hidden" name="csrf_token" value="%(csrf)s">
  <div class="flex gap-2"><button class="cl-btn cl-btn--primary" name="decision" value="allow">อนุญาต</button>
  <button class="cl-btn cl-btn--secondary" name="decision" value="deny">ไม่อนุญาต</button></div>
</form></body></html>"""
```

### `cat-lab-ltd/addons/pb_ai_native/data/cron.xml` (13 บรรทัด)

```xml
<?xml version="1.0" encoding="utf-8"?>
<odoo noupdate="1">
    <!-- Renews ARRA Oracle's API key file before the key expires (hooks.ensure_arra_key). -->
    <record id="cron_renew_arra_key" model="ir.cron">
        <field name="name">Phone Booth: renew ARRA Oracle API key</field>
        <field name="model_id" ref="base.model_res_users"/>
        <field name="state">code</field>
        <field name="code">model._pb_renew_arra_key()</field>
        <field name="interval_number">1</field>
        <field name="interval_type">days</field>
        <field name="active" eval="True"/>
    </record>
</odoo>
```

### `cat-lab-ltd/addons/pb_ai_native/hooks.py` (101 บรรทัด)

```python
"""Install: make ARRA Oracle the AI account of this ERP and give it an API key.

ARRA Oracle signs in with an API key only (nobody knows a password). The key lasts 90 days
and is written to <data_dir>/arra-oracle.<database>.key inside the Odoo container, mode 600.
One file per database: data_dir is shared by every database of the server, and each database has
its own ARRA Oracle user (module cycle check 2026-12-07: with one shared file, a second database's
daily job would have put its own key over the first one's).
A daily job (data/cron.xml) makes a new key when the file is older than RENEW_DAYS, so the
file always holds a key that works; the old key keeps working until it expires by itself,
so a client that still holds it has ten days to read the new one (review 2026-12-07: before
this, the key ran out after 90 days and nothing made a new one).
An older seed made the account as ai.agent@phonebooth.demo; it is renamed, not duplicated.
"""
import logging
import os
import time
from datetime import timedelta

from odoo import fields

_logger = logging.getLogger(__name__)
LOGIN = "arra.oracle@phonebooth.demo"
KEY_DAYS = 90
RENEW_DAYS = 80


def key_path(dbname):
    from odoo.tools import config
    return os.path.join(config["data_dir"], "arra-oracle.%s.key" % dbname)


def _adopt_legacy_file(env, path):
    """Before 20.0.1.2.0 the file was <data_dir>/arra-oracle.key for every database.
    Move it to this database's name only when the key in it signs in here."""
    from odoo.tools import config
    old = os.path.join(config["data_dir"], "arra-oracle.key")
    if os.path.exists(path) or not os.path.exists(old):
        return
    try:
        key = open(old).read().strip()
        if env["res.users.apikeys"]._check_credentials(scope="rpc", key=key):
            os.replace(old, path)  # keeps its mtime, so the 80-day clock goes on as before
            _logger.info("pb_ai_native: ARRA Oracle key file moved to %s", path)
    except Exception:
        _logger.exception("pb_ai_native: could not check the old ARRA Oracle key file")


def ensure_arra_key(env):
    """Write a fresh key to the key file when it is missing or older than RENEW_DAYS."""
    arra = env["res.users"].sudo().with_context(active_test=False).search([("login", "=", LOGIN)], limit=1)
    if not arra:
        return False
    path = key_path(env.cr.dbname)
    _adopt_legacy_file(env, path)
    if os.path.exists(path) and time.time() - os.path.getmtime(path) < RENEW_DAYS * 86400:
        return False
    try:
        key = env["res.users.apikeys"].with_user(arra)._generate(
            "rpc", "ARRA Oracle (MCP)", fields.Datetime.now() + timedelta(days=KEY_DAYS))
        tmp = path + ".new"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        os.write(fd, (key + "\n").encode())
        os.close(fd)
        os.replace(tmp, path)  # readers see the old key or the new one, never half a file
        _logger.info("pb_ai_native: new ARRA Oracle API key written to %s", path)
        return True
    except Exception:
        _logger.exception("pb_ai_native: could not create the ARRA Oracle API key")
        return False


def post_init(env):
    Users = env["res.users"].with_context(no_reset_password=True)
    gfield = "group_ids" if "group_ids" in Users._fields else "groups_id"
    arra = Users.with_context(active_test=False).search([("login", "in", [LOGIN, "ai.agent@phonebooth.demo"])], limit=1)
    vals = {"name": "ARRA Oracle", "login": LOGIN, "active": True,  # archived by an earlier uninstall
            gfield: [(4, env.ref("base.group_user").id), (4, env.ref("sales_team.group_sale_salesman").id),
                     (4, env.ref("stock.group_stock_user").id), (4, env.ref("purchase.group_purchase_user").id),
                     (4, env.ref("pb_ai_native.group_arra_oracle").id)]}
    if arra:
        arra.write(vals)
    else:
        Users.create(vals)
    ensure_arra_key(env)


def uninstall(env):
    """Taking pb_ai_native out also takes the fence and its group away. ARRA Oracle would keep
    plain sales, stock and purchase rights and a working key, with nothing stopping it from
    confirming (module cycle check 2026-12-07). So: revoke its API keys, archive the account and
    remove this database's key file. Installing again brings the account back with a new key.
    The account and its history stay (archived, not deleted)."""
    arra = env["res.users"].with_context(active_test=False).search([("login", "=", LOGIN)])
    if not arra:
        return
    env["res.users.apikeys"].sudo().search([("user_id", "in", arra.ids)])._remove()
    arra.write({"active": False})
    path = key_path(env.cr.dbname)
    if os.path.exists(path):
        os.remove(path)
    _logger.info("pb_ai_native: uninstalled; ARRA Oracle archived, its API keys revoked, %s removed", path)
```

### `cat-lab-ltd/addons/pb_ai_native/mcp_core.py` (183 บรรทัด)

```python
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
```

### `cat-lab-ltd/addons/pb_ai_native/migrations/20.0.1.2.0/post-migrate.py` (8 บรรทัด)

```python
"""20.0.1.2.0: the ARRA Oracle key file is now one per database (see hooks.key_path)."""
from odoo import SUPERUSER_ID, api

from odoo.addons.pb_ai_native import hooks


def migrate(cr, version):
    hooks.ensure_arra_key(api.Environment(cr, SUPERUSER_ID, {}))
```

### `cat-lab-ltd/addons/pb_ai_native/models/__init__.py` (4 บรรทัด)

```python
from . import ai_fence
from . import mcp_call
from . import oauth
from . import arra_key
```

### `cat-lab-ltd/addons/pb_ai_native/models/ai_fence.py` (73 บรรทัด)

```python
"""What ARRA Oracle (the AI) may do is a decision, not a capability.

An account in group_arra_oracle (ARRA Oracle, the AI) may create and edit drafts. The steps that cannot be undone
quietly need a person: confirming a sale, approving a purchase, posting an entry, taking it
back to draft or cancelling it, posting a payment, validating a stock move. The fence sits on
the model methods, so the web client, the app, JSON-RPC, /json/2 and the MCP door all meet
the same rule.

Each fenced step is fenced on every public method that reaches it, not only on the button the
app uses (review 2026-12-07): purchase.order.button_approve approves on its own when the
company approves in one step, so it is fenced beside button_confirm.
"""
from odoo import _, models
from odoo.exceptions import UserError

AI_GROUP = "pb_ai_native.group_arra_oracle"


def refuse_ai(env, step):
    if env.user.has_group(AI_GROUP):
        raise UserError(_("ARRA Oracle can only prepare drafts. %s needs a person.", step))


class SaleOrder(models.Model):
    _inherit = "sale.order"

    def action_confirm(self):
        refuse_ai(self.env, _("Confirming a sale"))
        return super().action_confirm()


class PurchaseOrder(models.Model):
    _inherit = "purchase.order"

    def button_confirm(self):
        refuse_ai(self.env, _("Approving a purchase"))
        return super().button_confirm()

    def button_approve(self, force=False):
        refuse_ai(self.env, _("Approving a purchase"))
        return super().button_approve(force=force)


class AccountMove(models.Model):
    _inherit = "account.move"

    def action_post(self):
        refuse_ai(self.env, _("Posting an accounting entry"))
        return super().action_post()

    def button_draft(self):
        refuse_ai(self.env, _("Taking a posted entry back to draft"))
        return super().button_draft()

    def button_cancel(self):
        refuse_ai(self.env, _("Cancelling an accounting entry"))
        return super().button_cancel()


class AccountPayment(models.Model):
    _inherit = "account.payment"

    def action_post(self):
        refuse_ai(self.env, _("Posting a payment"))
        return super().action_post()


class StockPicking(models.Model):
    _inherit = "stock.picking"

    def button_validate(self):
        refuse_ai(self.env, _("Validating a stock move"))
        return super().button_validate()
```

### `cat-lab-ltd/addons/pb_ai_native/models/arra_key.py` (12 บรรทัด)

```python
"""The daily job that keeps ARRA Oracle's key file fresh (see hooks.ensure_arra_key)."""
from odoo import api, models

from .. import hooks


class ResUsers(models.Model):
    _inherit = "res.users"

    @api.model
    def _pb_renew_arra_key(self):
        return hooks.ensure_arra_key(self.env)
```

### `cat-lab-ltd/addons/pb_ai_native/models/mcp_call.py` (21 บรรทัด)

```python
"""Audit row for every MCP call: who, which tool, which arguments, ok or not, how long.

Only the server writes them (sudo). Every internal user may read them; nobody may change or
delete them through the ORM's access rules.
"""
from odoo import fields, models


class PbMcpCall(models.Model):
    _name = "pb.mcp.call"
    _description = "MCP call (audit)"
    _order = "id desc"

    user_id = fields.Many2one("res.users", required=True, readonly=True, index=True)
    method = fields.Char(required=True, readonly=True)
    tool = fields.Char(readonly=True, index=True)
    arguments = fields.Text(readonly=True)
    ok = fields.Boolean(readonly=True)
    error = fields.Char(readonly=True)
    duration_ms = fields.Integer(readonly=True)
    record_ref = fields.Char(readonly=True, help="What a writing tool made, e.g. sale.order,42 (S00012)")
```

### `cat-lab-ltd/addons/pb_ai_native/models/oauth.py` (27 บรรทัด)

```python
"""OAuth 2.1 state: registered MCP clients and short-lived authorization codes.

No access rules are granted on these models, so only the server (sudo) reads or writes them.
Codes are stored as SHA-256 hashes, live five minutes and are deleted when used.
"""
from odoo import fields, models


class PbOauthClient(models.Model):
    _name = "pb.oauth.client"
    _description = "MCP OAuth client"

    client_id = fields.Char(required=True, index=True, readonly=True)
    name = fields.Char(required=True, readonly=True)
    redirect_uris = fields.Text(required=True, readonly=True, help="One per line")


class PbOauthCode(models.Model):
    _name = "pb.oauth.code"
    _description = "MCP OAuth authorization code"

    code_hash = fields.Char(required=True, index=True, readonly=True)
    client_id = fields.Char(required=True, readonly=True)
    redirect_uri = fields.Char(required=True, readonly=True)
    user_id = fields.Many2one("res.users", required=True, readonly=True, ondelete="cascade")
    challenge = fields.Char(required=True, readonly=True)
    expires_at = fields.Datetime(required=True, readonly=True)
```

### `cat-lab-ltd/addons/pb_ai_native/security/groups.xml` (7 บรรทัด)

```xml
<?xml version="1.0" encoding="utf-8"?>
<odoo>
    <!-- Marks an account as ARRA Oracle, the AI that works in this ERP. It grants nothing; models/ai_fence.py reads it. -->
    <record id="group_arra_oracle" model="res.groups">
        <field name="name">ARRA Oracle (drafts only)</field>
    </record>
</odoo>
```

### `cat-lab-ltd/addons/pb_ai_native/security/ir.access.csv` (2 บรรทัด)

```text
id,name,model_id,group_id/id,operation,domain
access_pb_mcp_call_user,pb.mcp.call read,pb.mcp.call,base.group_user,r,
```

### `cat-lab-ltd/addons/pb_ai_native/tests/__init__.py` (1 บรรทัด)

```python
from . import test_fence
```

### `cat-lab-ltd/addons/pb_ai_native/tests/test_fence.py` (86 บรรทัด)

```python
"""The AI fence, tried as an ARRA Oracle account on every public method that reaches a fenced step.

Each fenced step must be refused for the AI and still work for a person. The records only need
to exist: the fence is the first line of each method, so it refuses before Odoo looks at them.
Run: odoo -d <db> -u pb_ai_native --test-tags /pb_ai_native --stop-after-init --no-http
"""
from odoo.exceptions import UserError
from odoo.tests import TransactionCase, tagged


@tagged("post_install", "-at_install")
class TestAiFence(TransactionCase):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        Users = cls.env["res.users"].with_context(no_reset_password=True)
        gfield = "group_ids" if "group_ids" in Users._fields else "groups_id"
        groups = ["base.group_user", "sales_team.group_sale_salesman", "stock.group_stock_user",
                  "purchase.group_purchase_user", "pb_ai_native.group_arra_oracle"]
        cls.ai = Users.create({"name": "Fence test AI", "login": "fence-test-ai@example.invalid",
                               gfield: [(6, 0, [cls.env.ref(g).id for g in groups])]})
        cls.partner = cls.env["res.partner"].create({"name": "Fence test customer"})
        cls.product = cls.env["product.product"].create({"name": "Fence test item", "list_price": 100.0,
                                                         "standard_price": 50.0, "type": "consu"})

    def _so(self):
        return self.env["sale.order"].create({"partner_id": self.partner.id, "order_line": [
            (0, 0, {"product_id": self.product.id, "product_uom_qty": 1})]})

    def _po(self):
        return self.env["purchase.order"].create({"partner_id": self.partner.id, "order_line": [
            (0, 0, {"product_id": self.product.id, "product_qty": 1, "price_unit": 50.0})]})

    def _invoice(self, post=False):
        move = self.env["account.move"].create({"move_type": "out_invoice", "partner_id": self.partner.id,
                                                "invoice_line_ids": [(0, 0, {"name": "fence test", "quantity": 1,
                                                                             "price_unit": 100.0, "tax_ids": [(6, 0, [])]})]})
        if post:
            move.action_post()
        return move

    def assertRefused(self, records, method, *args):
        with self.assertRaisesRegex(UserError, "ARRA Oracle can only prepare drafts"):
            getattr(records.with_user(self.ai), method)(*args)

    def test_sale_confirm(self):
        so = self._so()
        self.assertRefused(so, "action_confirm")
        so.action_confirm()  # a person
        self.assertEqual(so.state, "sale")

    def test_purchase_confirm_and_approve(self):
        po = self._po()
        self.assertRefused(po, "button_confirm")
        self.assertRefused(po, "button_approve")  # approves on its own in one-step approval
        self.assertEqual(po.state, "draft")
        po.button_confirm()
        self.assertIn(po.state, ("purchase", "to approve"))

    def test_invoice_post_draft_cancel(self):
        draft = self._invoice()
        self.assertRefused(draft, "action_post")
        posted = self._invoice(post=True)
        self.assertRefused(posted, "button_draft")
        self.assertRefused(posted, "button_cancel")
        self.assertEqual(posted.state, "posted")
        posted.button_draft()  # a person
        self.assertEqual(posted.state, "draft")

    def test_payment_post(self):
        journal = self.env["account.journal"].search([("type", "=", "bank"), ("company_id", "=", self.env.company.id)], limit=1)
        pay = self.env["account.payment"].create({"payment_type": "inbound", "partner_type": "customer",
                                                  "partner_id": self.partner.id, "amount": 100.0, "journal_id": journal.id})
        self.assertRefused(pay, "action_post")
        self.assertEqual(pay.state, "draft")

    def test_picking_validate(self):
        so = self._so()
        so.action_confirm()
        pick = so.picking_ids[:1]
        self.assertTrue(pick, "a confirmed order of a goods item makes a delivery")
        self.assertRefused(pick, "button_validate")

    def test_person_is_not_fenced(self):
        self.assertFalse(self.env.user.has_group("pb_ai_native.group_arra_oracle"))
```

## pb_ledger: ภาษีไทย ใบแจ้งหนี้ รั้วรับเงิน

### `cat-lab-ltd/addons/pb_ledger/__init__.py` (2 บรรทัด)

```python
from . import models
from .hooks import post_init
```

### `cat-lab-ltd/addons/pb_ledger/__manifest__.py` (12 บรรทัด)

```python
{
    "name": "Phone Booth: invoices, receipts and tax (Ledger Loom on Odoo)",
    "summary": "The few things Ledger Loom has that Odoo does not: a customer's default withholding tax, "
               "a '15th of next month' term, Thai VAT registration of the demo company, billing rights for staff",
    "version": "20.0.1.0.0",
    "license": "LGPL-3",
    "author": "erp oracle (AI), Laris Labs Limited",
    "depends": ["sale_management", "account", "l10n_th", "l10n_account_withholding_tax", "pb_ai_native"],
    "data": [],
    "post_init_hook": "post_init",
    "installable": True,
}
```

### `cat-lab-ltd/addons/pb_ledger/hooks.py` (51 บรรทัด)

```python
"""Set up the demo company the way Ledger Loom's company workspace works. Made-up values only.

Thai tax invoices (l10n_th) only happen for a company in Thailand on the Thai chart of accounts.
Odoo picks the chart when accounting is first installed, from the company's country, so create
the database as Thai (`odoo db init <db> --country TH`, or the database manager's country field).
The hook does not switch charts itself; it says so in the log (module cycle check 2026-12-07:
on a database made without a country the seed's invoices got no tax invoice).
"""
import logging

_logger = logging.getLogger(__name__)

TERM_NAME = "วันที่ 15 ของเดือนถัดไป"


def _thai_tin(first12):
    """A 13-digit Thai tax id with its check digit (the demo uses obviously fake numbers)."""
    s = sum(int(d) * (13 - i) for i, d in enumerate(first12))
    return first12 + str((11 - s % 11) % 10)


def post_init(env):
    company = env.ref("base.main_company")
    if company.country_id.code != "TH":  # the chart is chosen later, from this country
        _logger.warning("pb_ledger: company %s is not in Thailand (country %s): Thai tax invoices "
                        "stay off. Create the database with --country TH.", company.name, company.country_id.code)
    # Ledger Loom: due date = the 15th of the month after the invoice date
    Term = env["account.payment.term"]
    term = Term.search([("name", "=", TERM_NAME)], limit=1)
    if not term:
        term = Term.create({"name": TERM_NAME, "line_ids": [(0, 0, {
            "value": "percent", "value_amount": 100,
            "delay_type": "days_end_of_month_on_the", "days_next_month": "15", "nb_days": 0})]})
    # a VAT-registered company: posting an invoice issues the Thai tax invoice (l10n_th)
    vals = {"l10n_th_is_vat_registered": True}
    if not company.vat:
        vals["vat"] = _thai_tin("000000000000")
    company.write(vals)
    # the bank account printed on invoices (made up)
    if not company.partner_id.bank_ids:
        env["res.partner.bank"].create({"partner_id": company.partner_id.id, "bank_name": "ธนาคารตัวอย่าง (สาธิต)",
                                        "account_number": "000-0-00000-0", "holder_name": company.name})
    # Odoo 20 refuses to post an invoice that prints an untrusted company bank account
    company.partner_id.bank_ids.with_context(install_mode=True).write({"allow_out_payment": True})
    # staff and the try-it account issue invoices and take payments (Odoo's "Billing" group)
    # and invoice any order of the bar, not only their own (a down payment adds a line to the order)
    billing = env.ref("account.group_account_invoice")
    all_orders = env.ref("sales_team.group_sale_salesman_all_leads")
    contacts = env.ref("base.group_partner_manager")  # keep customers' tax id, withholding and terms up to date
    users = env["res.users"].search([("login", "in", ["staff@phonebooth.demo", "demo@phonebooth.demo"])])
    users.write({"group_ids": [(4, billing.id), (4, all_orders.id), (4, contacts.id)]})
```

### `cat-lab-ltd/addons/pb_ledger/models/__init__.py` (1 บรรทัด)

```python
from . import ledger
```

### `cat-lab-ltd/addons/pb_ledger/models/ledger.py` (71 บรรทัด)

```python
"""Only the gaps between Ledger Loom and Odoo 20. Everything else is Odoo's own:
numbering (sequence.mixin), down payments (sale.advance.payment.inv), payment terms,
VAT 7% and the tax invoice (l10n_th), withholding at payment (l10n_account_withholding_tax),
receipts (account.payment + report_payment_receipt), void (button_cancel / credit note).
"""
from odoo import api, fields, models

from odoo.addons.pb_ai_native.models.ai_fence import refuse_ai


class ResPartner(models.Model):
    _inherit = "res.partner"

    # Ledger Loom: customers.withholding_tax_rate (default 3, an explicit 0 is kept).
    # Here it is a real withholding tax, so the rate, the account and the 50 Tawi follow Odoo.
    pb_wht_tax_id = fields.Many2one(
        "account.tax", string="Default withholding tax", company_dependent=True,
        domain="[('is_withholding_tax', '=', True), ('type_tax_use', '=', 'sale')]",
        help="Added to service lines of this customer's quotations and invoices. "
             "Thai withholding applies to services, not to goods, so goods lines keep only VAT.")


def _wants_wht(line, partner):
    """Service lines and lines without a product get the customer's withholding tax."""
    if not partner or not partner.commercial_partner_id.pb_wht_tax_id:
        return False
    return not line.product_id or line.product_id.type == "service"


class SaleOrderLine(models.Model):
    _inherit = "sale.order.line"

    @api.depends("product_id", "company_id", "order_id.partner_id")
    def _compute_tax_ids(self):
        super()._compute_tax_ids()
        for line in self:
            partner = line.order_id.partner_id
            if not line.display_type and _wants_wht(line, partner):
                line.tax_ids |= partner.commercial_partner_id.pb_wht_tax_id


class AccountMoveLine(models.Model):
    _inherit = "account.move.line"

    def _get_computed_taxes(self):
        taxes = super()._get_computed_taxes()
        move = self.move_id
        if move.is_sale_document(include_receipts=True) and _wants_wht(self, move.partner_id):
            taxes |= move.partner_id.commercial_partner_id.pb_wht_tax_id
        return taxes


class AccountPaymentRegister(models.TransientModel):
    _inherit = "account.payment.register"

    def action_create_payments(self):
        refuse_ai(self.env, "Registering a payment")
        return super().action_create_payments()


class AccountMoveReversal(models.TransientModel):
    _inherit = "account.move.reversal"

    def refund_moves(self):
        refuse_ai(self.env, "Issuing a credit note")
        return super().refund_moves()

    def modify_moves(self):
        # reverse_moves(is_modify=True) posts the reversal itself, without action_post
        refuse_ai(self.env, "Issuing a credit note")
        return super().modify_moves()
```

### `cat-lab-ltd/addons/pb_ledger/tests/__init__.py` (1 บรรทัด)

```python
from . import test_fence_ledger
```

### `cat-lab-ltd/addons/pb_ledger/tests/test_fence_ledger.py` (41 บรรทัด)

```python
"""The ledger's fences, tried as an ARRA Oracle account: taking a payment and issuing a credit note,
through both doors of the reversal wizard (refund_moves and modify_moves)."""
from odoo import fields
from odoo.exceptions import UserError
from odoo.tests import TransactionCase, tagged


@tagged("post_install", "-at_install")
class TestLedgerFence(TransactionCase):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        Users = cls.env["res.users"].with_context(no_reset_password=True)
        gfield = "group_ids" if "group_ids" in Users._fields else "groups_id"
        groups = ["base.group_user", "sales_team.group_sale_salesman", "stock.group_stock_user",
                  "purchase.group_purchase_user", "pb_ai_native.group_arra_oracle"]
        cls.ai = Users.create({"name": "Ledger fence AI", "login": "ledger-fence-ai@example.invalid",
                               gfield: [(6, 0, [cls.env.ref(g).id for g in groups])]})
        partner = cls.env["res.partner"].create({"name": "Ledger fence customer"})
        cls.invoice = cls.env["account.move"].create({
            "move_type": "out_invoice", "partner_id": partner.id,
            "invoice_line_ids": [(0, 0, {"name": "fence test", "quantity": 1, "price_unit": 100.0, "tax_ids": [(6, 0, [])]})]})
        cls.invoice.action_post()

    def _refused(self, wizard, method):
        with self.assertRaisesRegex(UserError, "ARRA Oracle can only prepare drafts"):
            getattr(wizard.with_user(self.ai), method)()

    def test_register_payment(self):
        ctx = {"active_model": "account.move", "active_ids": self.invoice.ids}
        wiz = self.env["account.payment.register"].with_context(**ctx).create({})
        self._refused(wiz, "action_create_payments")

    def test_credit_note_both_doors(self):
        ctx = {"active_model": "account.move", "active_ids": self.invoice.ids}
        Rev = self.env["account.move.reversal"].with_context(**ctx)
        vals = {"reason": "fence test", "date": fields.Date.today(), "journal_id": self.invoice.journal_id.id}
        self._refused(Rev.create(vals), "refund_moves")
        self._refused(Rev.create(vals), "modify_moves")
        self.assertEqual(self.invoice.payment_state, "not_paid")
```

## pb_shipping: ขนส่งและเส้นทางพัสดุ

### `cat-lab-ltd/addons/pb_shipping/__init__.py` (2 บรรทัด)

```python
from . import models
from .hooks import post_init
```

### `cat-lab-ltd/addons/pb_shipping/__manifest__.py` (11 บรรทัด)

```python
{
    "name": "Phone Booth: shipping trail and proof photos",
    "summary": "Carriers, tracking numbers, a dated trail of where each parcel went, and its status",
    "version": "20.0.1.0.0",
    "license": "LGPL-3",
    "author": "erp oracle (AI), Laris Labs Limited",
    "depends": ["stock_delivery", "sale_stock", "purchase_stock"],
    "data": ["security/ir.access.csv"],
    "post_init_hook": "post_init",
    "installable": True,
}
```

### `cat-lab-ltd/addons/pb_shipping/hooks.py` (21 บรรทัด)

```python
"""Carriers for the demo. Fixed price, no carrier API account: tracking numbers are typed in,
and the trail is added by people (or later by a carrier integration)."""

CARRIERS = [
    ("Kerry Express", 45.0),
    ("Flash Express", 40.0),
    ("ไปรษณีย์ไทย EMS", 50.0),
    ("รถร้านส่งเอง", 0.0),
]


def post_init(env):
    Carrier = env["delivery.carrier"].sudo()
    for name, price in CARRIERS:
        if Carrier.search([("name", "=", name)], limit=1):
            continue
        service = env["product.product"].sudo().create({
            "name": "ค่าส่ง %s" % name, "type": "service", "sale_ok": False, "purchase_ok": False,
            "list_price": price, "default_code": "SHIP-%s" % name.split()[0].upper()[:8],
        })
        Carrier.create({"name": name, "delivery_type": "fixed", "fixed_price": price, "product_id": service.id})
```

### `cat-lab-ltd/addons/pb_shipping/models/__init__.py` (1 บรรทัด)

```python
from . import shipment
```

### `cat-lab-ltd/addons/pb_shipping/models/shipment.py` (61 บรรทัด)

```python
"""Where a parcel went, step by step.

Odoo's stock_delivery gives a delivery its carrier and tracking number. It keeps no trail of
the parcel after it leaves. pb.shipment.event is that trail: one dated row per scan (picked up,
at a hub, out for delivery, delivered, failed). A person adds them in the app or in Odoo;
a carrier's tracking API could add them later. The newest event is the parcel's status.

Validating an outgoing delivery adds the first event: handed to the carrier.
"""
from odoo import api, fields, models

STATUS = [
    ("handed_over", "ส่งมอบให้ขนส่งแล้ว"),
    ("in_transit", "ระหว่างทาง"),
    ("out_for_delivery", "กำลังนำส่ง"),
    ("delivered", "ส่งถึงแล้ว"),
    ("failed", "ส่งไม่สำเร็จ"),
    ("returned", "ตีกลับ"),
]


class PbShipmentEvent(models.Model):
    _name = "pb.shipment.event"
    _description = "Parcel trail event"
    _order = "at desc, id desc"

    picking_id = fields.Many2one("stock.picking", required=True, ondelete="cascade", index=True)
    at = fields.Datetime(required=True, default=fields.Datetime.now)
    status = fields.Selection(STATUS, required=True)
    location = fields.Char()
    note = fields.Char()


class StockPicking(models.Model):
    _inherit = "stock.picking"

    pb_event_ids = fields.One2many("pb.shipment.event", "picking_id", string="Parcel trail")
    pb_status = fields.Selection(
        [("waiting", "รอส่ง")] + STATUS, compute="_compute_pb_status", store=True, string="Parcel status")
    pb_delivered_at = fields.Datetime(compute="_compute_pb_status", store=True, string="Delivered at")

    @api.depends("state", "pb_event_ids.status", "pb_event_ids.at")
    def _compute_pb_status(self):
        for p in self:
            last = p.pb_event_ids.sorted(lambda e: (e.at, e.id))[-1:] if p.pb_event_ids else p.pb_event_ids
            p.pb_status = last.status if last else "waiting"
            done = p.pb_event_ids.filtered(lambda e: e.status == "delivered")
            p.pb_delivered_at = max(done.mapped("at")) if done else False

    def _action_done(self):
        res = super()._action_done()
        for p in self.filtered(lambda p: p.picking_type_code == "outgoing" and not p.pb_event_ids):
            p.env["pb.shipment.event"].create({
                # to the minute, like a time a person types: a scan entered later for the same
                # minute then sorts after this one (ties go to the newer row)
                "picking_id": p.id, "status": "handed_over",
                "at": fields.Datetime.now().replace(second=0, microsecond=0),
                "location": p.picking_type_id.warehouse_id.name or p.company_id.name,
                "note": ("%s %s" % (p.carrier_id.name or "", p.carrier_tracking_ref or "")).strip() or False,
            })
        return res
```

### `cat-lab-ltd/addons/pb_shipping/security/ir.access.csv` (3 บรรทัด)

```text
id,name,model_id,group_id/id,operation,domain
access_pb_shipment_event_user,pb.shipment.event read,pb.shipment.event,base.group_user,r,
access_pb_shipment_event_stock,pb.shipment.event write,pb.shipment.event,stock.group_stock_user,cru,
```

## ข้อมูลสมมติของร้าน

### `cat-lab-ltd/seed/seed_cider_bar.py` (219 บรรทัด)

```python
# Made-up demo data for the Phone Booth Cider Bar app, run inside `odoo shell` (env is given).
#   docker compose exec -T odoo odoo shell -d <db> --no-http < seed/seed_cider_bar.py
# Safe to run again: everything is found by its code or name before it is created, and opening
# stock is set only the first time, so a second run does not undo real counts, sales or receipts.
# No real customer, price or quantity of the real bar is in here; every number is invented.
from odoo import fields

def product(code, name, price, cost, storable=True, qty=0.0, minimum=None, purchase=False):
    P = env["product.product"]
    p = P.search([("default_code", "=", code)], limit=1)
    vals = {"name": name, "default_code": code, "list_price": price, "standard_price": cost,
            "type": "consu", "sale_ok": True, "purchase_ok": purchase or storable}
    if "is_storable" in P._fields:
        vals["is_storable"] = storable
    p = p or P.create(vals)
    p.write(vals)
    if storable:
        wh = env["stock.warehouse"].search([("company_id", "=", env.company.id)], limit=1)
        quant = env["stock.quant"].with_context(inventory_mode=True)
        q = quant.search([("product_id", "=", p.id), ("location_id", "=", wh.lot_stock_id.id)], limit=1)
        # opening stock once: a second run leaves counts, sales and receipts made since then alone
        if not q:
            q = quant.create({"product_id": p.id, "location_id": wh.lot_stock_id.id})
            q.inventory_quantity = qty
            q.action_apply_inventory()
        if minimum is not None:
            OP = env["stock.warehouse.orderpoint"]
            op = OP.search([("product_id", "=", p.id)], limit=1)
            op_vals = {"product_id": p.id, "warehouse_id": wh.id, "location_id": wh.lot_stock_id.id,
                       "product_min_qty": minimum, "product_max_qty": minimum * 3}
            op.write(op_vals) if op else OP.create(op_vals)
    return p

def partner(name, supplier=False):
    R = env["res.partner"]
    p = R.search([("name", "=", name)], limit=1) or R.create({"name": name, "is_company": True})
    p.write({"supplier_rank": 1} if supplier else {"customer_rank": max(p.customer_rank, 1)})
    return p

apple = product("PB-CID-APL", "ไซเดอร์แอปเปิล ถัง 20 ลิตร", 3200, 1800, qty=3, minimum=2)
lychee = product("PB-CID-LYC", "ไซเดอร์ลิ้นจี่ ถัง 20 ลิตร", 3400, 1900, qty=1, minimum=2)
mango = product("PB-CID-MNG", "ไซเดอร์มะม่วง ถัง 20 ลิตร", 3400, 1900, qty=4, minimum=2)
pint = product("PB-PINT", "ไซเดอร์ 1 แก้วไพนต์ (หน้าร้าน)", 180, 70, storable=False)
yeast = product("PB-YEAST", "ยีสต์ไซเดอร์ ซอง 5 กรัม", 0, 95, qty=2, minimum=10, purchase=True)
juice = product("PB-JUICE", "น้ำแอปเปิลคั้นสด (ลิตร)", 0, 60, qty=40, minimum=60, purchase=True)
glass = product("PB-GLASS", "แก้วไพนต์ Phone Booth", 250, 90, qty=64, minimum=24)

resto = partner("ร้านอาหารตัวอย่าง")
party = partner("งานเลี้ยงบริษัทตัวอย่าง")
walkin = partner("ลูกค้าหน้าร้าน")
orchard = partner("สวนแอปเปิลตัวอย่าง (ผู้ขาย)", supplier=True)

SO = env["sale.order"]
def order(ref, cust, lines, confirm):
    so = SO.search([("client_order_ref", "=", ref)], limit=1)
    if not so:
        so = SO.create({"partner_id": cust.id, "client_order_ref": ref,
                        "order_line": [(0, 0, {"product_id": p.id, "product_uom_qty": q}) for p, q in lines]})
        if confirm:
            so.action_confirm()
    return so

order("demo-1", resto, [(apple, 1), (glass, 4)], True)
order("demo-2", walkin, [(pint, 3)], True)
order("demo-3", party, [(mango, 1), (pint, 12)], False)

PO = env["purchase.order"]
if not PO.search([("partner_ref", "=", "demo-po-1")], limit=1):
    PO.create({"partner_id": orchard.id, "partner_ref": "demo-po-1",
               "order_line": [(0, 0, {"product_id": juice.id, "product_qty": 60, "price_unit": 60}),
                              (0, 0, {"product_id": yeast.id, "product_qty": 20, "price_unit": 95})]})

# people: a staff account for the app, and ARRA Oracle, the AI account (pb_ai_native fences it to drafts).
# ai.agent@phonebooth.demo from an older run is renamed by pb_ai_native on install.
import os, secrets
def user(login, name, xmlids):
    U = env["res.users"].with_context(no_reset_password=True)
    u = U.search([("login", "=", login)], limit=1)
    gfield = "group_ids" if "group_ids" in U._fields else "groups_id"
    groups = [env.ref(x).id for x in xmlids]
    if not u:
        u = U.create({"login": login, "name": name, gfield: [(6, 0, groups + [env.ref("base.group_user").id])]})
    return u
staff = user("staff@phonebooth.demo", "พนักงานหน้าร้าน (สาธิต)",
             ["sales_team.group_sale_salesman_all_leads", "stock.group_stock_user", "purchase.group_purchase_user", "base.group_partner_manager"] + (["account.group_account_invoice"] if env.ref("account.group_account_invoice", raise_if_not_found=False) else []))
pw_file = os.environ.get("STAFF_PW_FILE")
if pw_file and not os.path.exists(pw_file):
    pw = secrets.token_urlsafe(12)
    staff.password = pw
    fd = os.open(pw_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    os.write(fd, (pw + "\n").encode()); os.close(fd)
# the public try-it account: same rights as staff, password shown on the app's login page.
# DEMO_PW comes from the box (kit.config.json holds the same value); without it nothing changes.
demo = user("demo@phonebooth.demo", "บัญชีทดลอง", ["sales_team.group_sale_salesman_all_leads", "stock.group_stock_user", "purchase.group_purchase_user", "base.group_partner_manager"] + (["account.group_account_invoice"] if env.ref("account.group_account_invoice", raise_if_not_found=False) else []))
if os.environ.get("DEMO_PW"):
    demo.password = os.environ["DEMO_PW"]
if env["res.lang"].search_count([("code", "=", "th_TH"), ("active", "=", True)]):
    staff.lang = "th_TH"
    demo.lang = "th_TH"
ai = user("arra.oracle@phonebooth.demo", "ARRA Oracle", ["sales_team.group_sale_salesman"])
if not SO.search([("client_order_ref", "=", "demo-ai-1")], limit=1):
    SO.with_user(ai).create({"partner_id": resto.id, "client_order_ref": "demo-ai-1",
        "order_line": [(0, 0, {"product_id": lychee.id, "product_uom_qty": 1}), (0, 0, {"product_id": glass.id, "product_uom_qty": 6})]})

# a parcel with a trail (needs pb_shipping): demo-1 went out with Kerry and reached the customer.
# The tracking number is made up and says so.
if "pb.shipment.event" in env:
    from datetime import timedelta
    so1 = SO.search([("client_order_ref", "=", "demo-1")], limit=1)
    pick = so1.picking_ids.filtered(lambda p: p.picking_type_code == "outgoing")[:1]
    kerry = env["delivery.carrier"].search([("name", "=", "Kerry Express")], limit=1)
    if pick and kerry and not pick.pb_event_ids:
        pick.write({"carrier_id": kerry.id, "carrier_tracking_ref": "DEMO-KEX-0001"})
        if pick.state != "done":
            for m in pick.move_ids:
                m.quantity = m.product_uom_qty
            pick.move_ids.picked = True
            pick.button_validate()
        # the trail is in the past: it left two days ago and arrived yesterday
        t0 = fields.Datetime.now().replace(second=0, microsecond=0) - timedelta(days=2)
        pick.date_done = t0
        pick.pb_event_ids.filtered(lambda e: e.status == "handed_over").write({"at": t0})
        if not pick.pb_event_ids:
            env["pb.shipment.event"].create({"picking_id": pick.id, "status": "handed_over", "at": t0, "location": "ร้าน Phone Booth"})
        for hours, status, where in [(5, "in_transit", "ศูนย์คัดแยก เชียงใหม่"), (20, "in_transit", "ศูนย์กระจายสินค้า ลำปาง"),
                                     (26, "out_for_delivery", "สาขาปลายทาง"), (29, "delivered", "ร้านอาหารตัวอย่าง")]:
            env["pb.shipment.event"].create({"picking_id": pick.id, "status": status, "at": t0 + timedelta(hours=hours), "location": where,
                                             "note": "ลูกค้าเซ็นรับแล้ว" if status == "delivered" else False})

# invoices, receipts and tax (needs pb_ledger): the Ledger Loom company flow on Odoo's own models.
# Every customer, number and amount is made up. Tax ids are 13 digits of zeros with a check digit.
if "pb_wht_tax_id" in env["res.partner"]._fields:
    from datetime import date
    Tax, Move = env["account.tax"], env["account.move"]
    vat7 = env.company.account_sale_tax_id
    wht = lambda name: Tax.search([("name", "=", name), ("type_tax_use", "=", "sale")], limit=1)
    term15 = env["account.payment.term"].search([("name", "=", "วันที่ 15 ของเดือนถัดไป")], limit=1)
    now_term = env.ref("account.account_payment_term_immediate", raise_if_not_found=False)
    def tin(n):
        s = "%012d" % n
        return s + str((11 - sum(int(d) * (13 - i) for i, d in enumerate(s)) % 11) % 10)
    bar = product("PB-SVC-BAR", "จัดบาร์ไซเดอร์นอกสถานที่ (บริการ)", 15000, 6000, storable=False)
    rent = product("PB-SVC-RENT", "ค่าเช่าตู้กดไซเดอร์ (รายเดือน)", 3000, 0, storable=False)
    (bar | rent).write({"type": "service", "taxes_id": [(6, 0, vat7.ids)]})
    for p, ref, n, w, term in [(resto, "RESTO", 11, "5% WH RENT", term15), (party, "PARTY", 12, "3% WH SERV", term15),
                               (walkin, "WALKIN", 0, None, now_term)]:
        vals = {"ref": ref, "property_payment_term_id": term.id if term else False,
                "pb_wht_tax_id": wht(w).id if w else False}
        if n:
            vals["vat"] = tin(n)
        p.write(vals)

    def from_order(so, method, when, amount=0, post=True):
        wiz = env["sale.advance.payment.inv"].with_context(active_model="sale.order", active_ids=so.ids).create(
            {"advance_payment_method": method, "amount": amount})
        before = so.invoice_ids
        wiz.create_invoices()
        inv = so.invoice_ids - before
        inv.write({"invoice_date": when})
        if post:
            inv.action_post()
        return inv
    def pay(inv, when):
        reg = env["account.payment.register"].with_context(active_model="account.move", active_ids=inv.ids).create({"payment_date": when})
        return reg._create_payments()
    def direct(ref, cust, lines, when, acc_date=None, post=True):
        inv = Move.search([("ref", "=", ref)], limit=1)
        if inv:
            return inv, False
        vals = {"move_type": "out_invoice", "partner_id": cust.id, "ref": ref, "invoice_date": when,
                "invoice_line_ids": [(0, 0, {"product_id": p.id, "quantity": q}) for p, q in lines]}
        inv = Move.create(vals)
        if acc_date:
            inv.date = acc_date
        if post:
            inv.action_post()
        return inv, True

    # 1. a goods order invoiced in full and paid (goods: VAT only, no withholding)
    so1 = SO.search([("client_order_ref", "=", "demo-1")], limit=1)
    if so1 and not so1.invoice_ids:
        pay(from_order(so1, "delivered", date(2026, 11, 3)), date(2026, 11, 20))
    # 2. an event booking split in two: 50% down payment (paid, 3% withheld on the service part),
    #    then the final invoice that deducts it, still a draft
    so4 = order("demo-4", party, [(bar, 1), (pint, 60)], True)
    if not so4.invoice_ids:
        pay(from_order(so4, "percentage", date(2026, 11, 10), 50), date(2026, 11, 25))
        from_order(so4, "delivered", date(2026, 12, 5), post=False)
    # 3. a walk-in order invoiced, never paid, now overdue
    so2 = SO.search([("client_order_ref", "=", "demo-2")], limit=1)
    if so2 and not so2.invoice_ids:
        from_order(so2, "delivered", date(2026, 10, 20))
    # 4. a direct invoice with no order: monthly rent, due on the 15th of next month
    direct("demo-inv-rent-12", resto, [(rent, 1)], date(2026, 12, 1))
    # 5. a wrong invoice voided by a credit note (Odoo never deletes a posted invoice)
    bad, new = direct("demo-inv-wrong", party, [(rent, 2)], date(2026, 11, 15))
    if new:
        rev = env["account.move.reversal"].with_context(active_model="account.move", active_ids=bad.ids).create(
            {"reason": "ออกผิดยอด (ตัวอย่างการยกเลิก)", "journal_id": bad.journal_id.id, "date": date(2026, 11, 16)})
        rev.refund_moves()
        bad.reversal_move_ids.filtered(lambda m: m.state == "draft").action_post()
    # 6. Ledger Loom's "income next year": invoice dated in December, counted in January's books
    direct("demo-inv-next-year", party, [(bar, 1)], date(2026, 12, 28), acc_date=date(2027, 1, 5))
    # 7. a supplier bill, so the tax page has costs and input VAT
    if not Move.search([("ref", "=", "demo-bill-1")], limit=1):
        juice_p = env["product.product"].search([("default_code", "=", "PB-JUICE")], limit=1)
        bill = Move.create({"move_type": "in_invoice", "partner_id": orchard.id, "ref": "demo-bill-1",
                            "invoice_date": date(2026, 11, 5),
                            "invoice_line_ids": [(0, 0, {"product_id": juice_p.id, "quantity": 60, "price_unit": 60})]})
        bill.action_post()
    print("LEDGER invoices=%d payments=%d tax_invoices=%d" % (
        Move.search_count([("move_type", "in", ["out_invoice", "out_refund"])]),
        env["account.payment"].search_count([]), env["l10n_th.tax.invoice"].search_count([])))

env.cr.commit()
print("SEED products=%d orders=%d draft_po=%d" % (
    env["product.product"].search_count([("default_code", "like", "PB-")]),
    SO.search_count([("client_order_ref", "like", "demo-")]),
    PO.search_count([("state", "=", "draft")])))
```

## แอป: ui-kit

### `cat-lab-ltd/ui-kit/index.html` (100 บรรทัด)

```html
<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Phone Booth Cider Bar · แอปร้าน</title>
<meta name="description" content="แอปร้าน Phone Booth Cider Bar × Laris Labs Limited ต่อกับ Odoo จริง: ขาย สต็อก และอนุมัติ ข้อมูลในระบบสาธิตเป็นข้อมูลสมมติ">
<meta name="theme-color" content="#B7162D">
<link rel="icon" href="icons/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap">
<script>
  (function () { document.documentElement.dataset.theme = localStorage.getItem("cl-theme") || "light"; })();
</script>
<link rel="stylesheet" href="dist/kit.css">
<style>
  @font-face { font-family: "Phone Booth CI"; src: url("fonts/phone-booth-ci.ttf") format("truetype"); font-display: swap; }
  .pb-word { font-family: "Phone Booth CI", var(--font-sans); letter-spacing: 0.08em; color: var(--color-primary); }
</style>
</head>
<body class="overflow-x-clip">
<svg width="0" height="0" class="absolute" aria-hidden="true">
  <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/></symbol>
  <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
  <symbol id="i-check" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7"/></symbol>
  <symbol id="i-copy" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></symbol>
  <symbol id="i-box" viewBox="0 0 24 24"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9"/></symbol>
  <symbol id="i-chart" viewBox="0 0 24 24"><path d="M5 19v-7M10.5 19V5M16 19v-4M3 19h18"/></symbol>
  <symbol id="i-cart" viewBox="0 0 24 24"><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2"/><circle cx="9.5" cy="20" r="1.2"/><circle cx="17" cy="20" r="1.2"/></symbol>
  <symbol id="i-bot" viewBox="0 0 24 24"><rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4.5V8M9.5 15.5h5"/><circle cx="12" cy="3.6" r="0.9"/><circle cx="9" cy="12.5" r="0.6"/><circle cx="15" cy="12.5" r="0.6"/></symbol>
  <symbol id="i-bell" viewBox="0 0 24 24"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></symbol>
  <symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></symbol>
  <symbol id="i-moon" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a7.5 7.5 0 1 0 10.5 10.5z"/></symbol>
  <symbol id="i-alert" viewBox="0 0 24 24"><path d="M12 4 21 20H3z"/><path d="M12 10v4M12 17h.01"/></symbol>
  <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></symbol>
  <symbol id="i-home" viewBox="0 0 24 24"><path d="m4 11 8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/></symbol>
  <symbol id="i-check-list" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M3.5 18l1.5 1.5 2.5-2.5"/></symbol>
  <symbol id="i-book" viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></symbol>
  <symbol id="i-out" viewBox="0 0 24 24"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/></symbol>
  <symbol id="i-log" viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/></symbol>
  <symbol id="i-ext" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></symbol>
</svg>

<!-- login: shown until Odoo says who you are -->
<main id="login" class="grid min-h-dvh content-center justify-items-center px-4 py-10" hidden>
  <form id="login-form" class="cl-card grid w-full max-w-[400px] gap-4">
    <img class="size-16 rounded-2xl" src="icons/apple-touch-icon.png" width="64" height="64" alt="">
    <div>
      <h1 class="text-2xl font-bold"><span class="pb-word">PHONE BOOTH</span> Cider Bar</h1>
      <p class="text-ink-2">เข้าระบบด้วยบัญชี Odoo ของร้าน</p>
    </div>
    <div class="cl-field"><label class="cl-label" for="l-login">อีเมลหรือชื่อผู้ใช้</label><input class="cl-input" id="l-login" name="login" autocomplete="username" required></div>
    <div class="cl-field"><label class="cl-label" for="l-pass">รหัสผ่าน</label><input class="cl-input" id="l-pass" name="password" type="password" autocomplete="current-password" required></div>
    <div id="login-error" class="cl-alert cl-alert--danger" role="alert" hidden></div>
    <button class="cl-btn cl-btn--primary cl-btn--lg cl-btn--block" type="submit">เข้าสู่ระบบ</button>
    <p class="text-xs text-ink-3">ระบบสาธิต ข้อมูลทั้งหมดเป็นข้อมูลสมมติ · ทำโดย Laris Labs Limited</p>
  </form>
  <!-- try-it account: filled from kit.config.json on the box; hidden when the box sets none -->
  <section id="demo-box" class="mt-4 grid w-full max-w-[400px] gap-3 rounded-card border border-dashed border-line-strong p-5" aria-labelledby="demo-title" hidden>
    <h2 id="demo-title" class="font-bold">ลองกดเล่นได้เลย</h2>
    <p class="text-sm text-ink-2">ใช้บัญชีทดลองนี้เข้าไปขาย ดูสต็อก และกดอนุมัติได้จริง ทุกอย่างบันทึกลง Odoo สาธิต ข้อมูลเป็นของสมมติ และอาจถูกล้างกลับเป็นค่าเริ่มต้น</p>
    <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
      <dt class="text-ink-3">ผู้ใช้</dt><dd class="cl-mono select-all break-all" data-demo-login></dd>
      <dt class="text-ink-3">รหัสผ่าน</dt><dd class="cl-mono select-all break-all" data-demo-password></dd>
    </dl>
    <button class="cl-btn cl-btn--secondary cl-btn--block" type="button" id="demo-go">เข้าด้วยบัญชีทดลอง</button>
  </section>
</main>

<!-- the app -->
<div id="app" class="flex min-h-dvh flex-col" hidden>
  <header data-topbar></header>
  <script src="topbar.js"></script>
  <!-- second row: the parts of the current app area (บัญชี has tabs); app.js fills it or hides it -->
  <nav class="cl-subnav" aria-label="ส่วนของหน้านี้" data-subnav hidden></nav>
  <main id="view" class="mx-auto w-full flex-1 max-w-[1100px] px-[clamp(16px,4vw,40px)] py-8" tabindex="-1" aria-live="polite"></main>
</div>

<!-- the app's own confirm box; app.js fills it before every action that writes to Odoo -->
<dialog class="cl-dialog" id="confirm" aria-labelledby="confirm-title">
  <form method="dialog">
    <div class="cl-dialog__body">
      <h2 class="cl-dialog__title" id="confirm-title"></h2>
      <p class="text-ink-2" id="confirm-text"></p>
      <dl class="cl-dialog__facts" id="confirm-facts"></dl>
    </div>
    <div class="cl-dialog__actions">
      <button class="cl-btn cl-btn--secondary" value="cancel" autofocus>ยกเลิก</button>
      <button class="cl-btn cl-btn--primary" value="ok" id="confirm-ok"></button>
    </div>
  </form>
</dialog>

<div class="cl-toast" role="status" aria-live="polite" id="toast"></div>
<script src="app.js" type="module"></script>
</body>
</html>
```

### `cat-lab-ltd/ui-kit/topbar.js` (90 บรรทัด)

```js
// The one top bar of the Phone Booth app. Every page (index.html, guide.html) has
// <header data-topbar></header> followed by <script src="topbar.js"></script>, so the menu
// cannot drift between pages: same items, same order, exactly one current item.
// Order = importance, left to right. Account things sit on the right, apart from the menu.
(function () {
  var ITEMS = [
    ["home", "./#home", "หน้าแรก"],
    ["sales", "./#sales", "ขาย"],
    ["money", "./#money", "บัญชี"],
    ["ship", "./#ship", "ส่งของ"],
    ["stock", "./#stock", "สต็อก"],
    ["buy", "./#buy", "ซื้อ"],
    ["approve", "./#approve", "อนุมัติ"],
    ["log", "./#log", "บันทึก"],
    ["guide", "guide.html", "คู่มือดีไซน์"],
  ];
  var ICON = {
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a7.5 7.5 0 1 0 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/>',
  };
  var svg = function (name) {
    return '<svg class="cl-icon" viewBox="0 0 24 24" aria-hidden="true" data-icon="' + name + '">' + ICON[name] + "</svg>";
  };
  var page = document.body.dataset.page || "app";

  var header = document.querySelector("[data-topbar]");
  header.className = "cl-topbar";
  header.innerHTML =
    '<a class="cl-topbar__brand" href="./#home" aria-label="หน้าแรก Phone Booth Cider Bar">' +
    '<img src="icons/logo-96.png" width="32" height="32" alt=""><span class="pb-word max-sm:hidden">PHONE BOOTH</span></a>' +
    '<nav class="cl-topnav" aria-label="เมนูหลัก">' +
    ITEMS.map(function (it) {
      return '<a href="' + it[1] + '" data-key="' + it[0] + '">' + it[2] +
        (it[0] === "approve" ? '<span class="cl-badge" data-approve-count hidden></span>' : "") + "</a>";
    }).join("") +
    "</nav>" +
    '<div class="cl-topbar__end">' +
    '<span class="cl-topbar__user max-lg:hidden" data-user></span>' +
    '<button class="cl-btn cl-btn--ghost cl-btn--sm cl-btn--icon" type="button" data-theme-toggle aria-label="สลับโหมดมืด" aria-pressed="false">' + svg("moon") + "</button>" +
    '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="/odoo" target="_blank" rel="noopener" aria-label="เปิด Odoo เต็ม (แท็บใหม่)">' + svg("ext") + '<span class="max-sm:hidden">Odoo</span></a>' +
    '<button class="cl-btn cl-btn--ghost cl-btn--sm cl-btn--icon" type="button" data-logout aria-label="ออกจากระบบ" hidden>' + svg("out") + "</button>" +
    "</div>";

  // on phones the menu scrolls sideways: keep the current item in the middle of it
  // (after layout and fonts, so the widths are real; scrollIntoView would also move the page)
  var nav = header.querySelector(".cl-topnav");
  function centre(a) {
    var go = function () { nav.scrollLeft = a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2; };
    requestAnimationFrame(go);
    if (document.fonts) document.fonts.ready.then(go);
  }
  // the app keeps the bar hidden until login: centre again once the menu has a real width
  if (window.ResizeObserver) new ResizeObserver(function () {
    var cur = nav.querySelector("[aria-current]");
    if (cur && nav.clientWidth) nav.scrollLeft = cur.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2;
  }).observe(nav);

  // exactly one current item: the guide page, or the app's hash route (sales/new counts as sales, money/pay as money)
  function sync() {
    var key = page === "guide" ? "guide" : (location.hash.slice(1) || "home").split("/")[0];
    if (!ITEMS.some(function (it) { return it[0] === key; })) key = "home";
    header.querySelectorAll(".cl-topnav a").forEach(function (a) {
      if (a.dataset.key === key) {
        a.setAttribute("aria-current", "page");
        centre(a);
      } else a.removeAttribute("aria-current");
    });
  }
  window.addEventListener("hashchange", sync);
  sync();

  // theme: one toggle for every page; pages that repaint (the guide's contrast ratios) listen for "cl-theme"
  var root = document.documentElement;
  var themeBtn = header.querySelector("[data-theme-toggle]");
  function syncTheme() {
    var dark = root.dataset.theme === "dark";
    themeBtn.setAttribute("aria-pressed", String(dark));
    themeBtn.setAttribute("aria-label", dark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด");
    themeBtn.querySelector("svg").innerHTML = dark ? ICON.sun : ICON.moon;
  }
  themeBtn.addEventListener("click", function () {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem("cl-theme", root.dataset.theme);
    syncTheme();
    window.dispatchEvent(new Event("cl-theme"));
  });
  syncTheme();
})();
```

### `cat-lab-ltd/ui-kit/app.js` (1202 บรรทัด)

```js
// Phone Booth Cider Bar app: a small front end on top of the real Odoo.
// It talks to Odoo on the same origin (the ui service proxies /web, /odoo and /json to Odoo),
// so the browser keeps Odoo's own session cookie. Every rule stays in Odoo: access rights,
// record rules, the sale and purchase workflows. This file only shows data and calls Odoo's
// own methods (action_confirm, button_confirm); it has no business logic of its own.

const $ = (sel, root = document) => root.querySelector(sel);
const view = $("#view");
const baht = new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let config = {};
let session = null;

// ---------- Odoo JSON-RPC ----------
class OdooError extends Error {}
async function rpc(path, params = {}) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ jsonrpc: "2.0", method: "call", params }),
  });
  const body = await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }));
  if (body.error) {
    const e = new OdooError(body.error.data?.message || body.error.message);
    e.expired = body.error.code === 100;
    throw e;
  }
  return body.result;
}
const call = (model, method, args = [], kwargs = {}) =>
  rpc(`/web/dataset/call_kw/${model}/${method}`, { model, method, args, kwargs });
const searchRead = (model, domain, fields, extra = {}) => call(model, "search_read", [domain], { fields, ...extra });

// ---------- small UI helpers ----------
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.dataset.show = "true";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.dataset.show = "false"), 2600);
}
// the app's own confirm box: every action that writes to Odoo asks first, with what will happen.
// Never window.confirm. Resolves true only when the person presses the action button.
function confirmBox({ title, text = "", facts = [], ok }) {
  const dlg = $("#confirm");
  $("#confirm-title").textContent = title;
  $("#confirm-text").textContent = text;
  $("#confirm-text").hidden = !text;
  $("#confirm-facts").innerHTML = facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
  $("#confirm-ok").textContent = ok;
  dlg.returnValue = "cancel";
  return new Promise((resolve) => {
    dlg.addEventListener("close", () => resolve(dlg.returnValue === "ok"), { once: true });
    dlg.showModal();
  });
}
// a click on the backdrop (outside the box) cancels
document.addEventListener("click", (e) => { if (e.target.id === "confirm") e.target.close("cancel"); });
const actionData = (o) => `data-name="${esc(o.name)}" data-partner="${esc(o.partner_id?.[1] || "")}" data-amount="${o.amount_total}"`;

const loading = () => `<div class="grid place-items-center py-20 text-ink-3"><span class="cl-spinner" aria-hidden="true"></span><span class="sr-only">กำลังโหลด</span></div>`;
// Odoo's access errors are long and joking ("อุ๊ย! ... ชนะใจผู้ดูแลระบบ"): say plainly which right is missing instead
function plainError(msg = "") {
  if (!/ไม่มีสิทธิ์เข้าถึง|not allowed to access|You are not allowed|Access Denied/i.test(msg)) return msg;
  const what = [...msg.matchAll(/^- (.+)$/gm)].map((m) => m[1].trim()).join(", ");
  const act = /'สร้าง'|create/i.test(msg) ? "สร้าง" : /'เขียน'|write/i.test(msg) ? "แก้ไข" : /'ลบ'|unlink|delete/i.test(msg) ? "ลบ" : "ดู";
  return `บัญชีนี้ไม่มีสิทธิ์${act}${what ? ` ${what}` : "ข้อมูลนี้"} ใน Odoo ให้ผู้ดูแลเพิ่มสิทธิ์ให้บัญชีนี้ แล้วลองใหม่`;
}
const errorBox = (e) => `<div class="cl-alert cl-alert--danger" role="alert"><svg class="cl-icon" aria-hidden="true"><use href="#i-alert"/></svg><div><strong>Odoo ตอบกลับว่าทำไม่ได้</strong>${esc(plainError(e.message))}</div></div>`;
const pageHead = (title, sub, action = "") => `
  <div class="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div><h1 class="text-3xl font-bold">${title}</h1>${sub ? `<p class="text-sm text-ink-3">${sub}</p>` : ""}</div>${action}
  </div>`;
const odooLink = (path, label = "เปิดใน Odoo") => `<a class="cl-btn cl-btn--ghost cl-btn--sm" href="/odoo/${path}" target="_blank" rel="noopener"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-ext"/></svg>${label}</a>`;

const SO_STATE = {
  draft: ["ร่าง", ""], sent: ["ส่งใบเสนอราคาแล้ว", "cl-chip--person"],
  sale: ["ยืนยันแล้ว", "cl-chip--confirmed"], done: ["ปิดแล้ว", "cl-chip--done"], cancel: ["ยกเลิก", "cl-chip--cancel"],
};
const PO_STATE = {
  draft: ["ร่าง", ""], sent: ["ส่งแล้ว", "cl-chip--person"], "to approve": ["รออนุมัติ", "cl-chip--person"],
  purchase: ["สั่งซื้อแล้ว", "cl-chip--confirmed"], done: ["ปิดแล้ว", "cl-chip--done"], cancel: ["ยกเลิก", "cl-chip--cancel"],
};
const chip = (map, state) => { const [t, c] = map[state] || [state, ""]; return `<span class="cl-chip ${c}">${esc(t)}</span>`; };
// ARRA Oracle accounts are the users in Odoo's group "ARRA Oracle (drafts only)" (addon pb_ai_native).
// The group, not the name, decides: the same group is what Odoo's fence checks before refusing a confirm.
const ORACLE_GROUP = "ARRA Oracle (drafts only)";
let oracle = { users: new Set(), partners: new Set() };
async function loadOracle() {
  try {
    const rows = await searchRead("res.users", [["group_ids.name", "=", ORACLE_GROUP]], ["partner_id"], { context: { active_test: false } });
    oracle = { users: new Set(rows.map((u) => u.id)), partners: new Set(rows.map((u) => u.partner_id[0])) };
  } catch { /* without the addon nobody is marked */ }
}
const isAI = (user) => oracle.users.has(user?.[0]);
const aiChip = (text) => `<span class="cl-chip cl-chip--ai cl-chip--icon"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-bot"/></svg>${text}</span>`;
const who = (user) => isAI(user)
  ? aiChip(`ร่างโดย ${esc(user[1])}`)
  : `<span class="text-xs text-ink-3">โดย ${esc(user?.[1] || "-")}</span>`;
const when = (utc) => new Date(utc.replace(" ", "T") + "Z").toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const plain = (html) => { const d = document.createElement("div"); d.innerHTML = html || ""; return d.textContent.replace(/\s+/g, " ").trim(); };

// local midnight as Odoo's UTC datetime string
function todayStartUTC() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 19).replace("T", " ");
}

// ---------- stock levels (shared by home and stock) ----------
async function stockLevels() {
  const [products, points] = await Promise.all([
    searchRead("product.product", [["is_storable", "=", true]], ["name", "default_code", "qty_available", "uom_id"], { order: "default_code" }),
    searchRead("stock.warehouse.orderpoint", [], ["product_id", "product_min_qty"]),
  ]);
  const min = Object.fromEntries(points.map((p) => [p.product_id[0], p.product_min_qty]));
  return products.map((p) => {
    const m = min[p.id] ?? 0;
    const level = p.qty_available <= 0 ? "out" : p.qty_available <= m ? "low" : "ok";
    return { ...p, min: m, level };
  });
}

// ---------- pages ----------
async function pageHome() {
  const since = todayStartUTC();
  const [today, drafts, pos, stock, recent] = await Promise.all([
    searchRead("sale.order", [["state", "=", "sale"], ["date_order", ">=", since]], ["amount_total"]),
    call("sale.order", "search_count", [[["state", "in", ["draft", "sent"]]]]),
    call("purchase.order", "search_count", [[["state", "in", ["draft", "sent", "to approve"]]]]),
    stockLevels(),
    searchRead("sale.order", [], ["name", "partner_id", "amount_total", "state", "date_order"], { order: "date_order desc", limit: 6 }),
  ]);
  const total = today.reduce((s, o) => s + o.amount_total, 0);
  const low = stock.filter((p) => p.level !== "ok");
  view.innerHTML = pageHead("หน้าแรก", `สวัสดี ${esc(session.name)} · ${new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "short" })}`,
    `<a class="cl-btn cl-btn--primary" href="#sales/new"><svg class="cl-icon" aria-hidden="true"><use href="#i-plus"/></svg>ใบเสนอราคาใหม่</a>`) + `
    <div class="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-4">
      <a class="cl-card cl-kpi hover:shadow-md" href="#sales"><span class="cl-kpi__label">ยอดขายที่ยืนยันวันนี้</span><span class="cl-kpi__value">${baht.format(total)}</span><span class="cl-kpi__delta">${today.length} ออเดอร์</span></a>
      <a class="cl-card cl-kpi hover:shadow-md" href="#approve"><span class="cl-kpi__label">รอคนอนุมัติ</span><span class="cl-kpi__value">${drafts + pos}</span><span class="cl-kpi__delta">ขาย ${drafts} · ซื้อ ${pos}</span></a>
      <a class="cl-card cl-kpi hover:shadow-md" href="#stock"><span class="cl-kpi__label">ของใกล้หมด</span><span class="cl-kpi__value">${low.length}</span><span class="cl-kpi__delta ${low.length ? "cl-kpi__delta--down" : ""}">${low.length ? esc(low.map((p) => p.name).slice(0, 2).join(", ")) : "พอทุกตัว"}</span></a>
    </div>
    <h2 class="mt-10 mb-3 text-xl font-bold">ออเดอร์ล่าสุด</h2>
    ${orderTable(recent)}`;
}

function orderTable(rows, withActions = false) {
  if (!rows.length) return `<div class="cl-card text-ink-2">ยังไม่มีออเดอร์</div>`;
  return `<div class="cl-table-wrap"><table class="cl-table">
    <thead><tr><th scope="col">เลขที่</th><th scope="col">ลูกค้า</th><th scope="col" class="cl-num">ยอด</th><th scope="col">สถานะ</th>${withActions ? `<th scope="col"><span class="sr-only">ทำ</span></th>` : ""}</tr></thead>
    <tbody>${rows.map((o) => `<tr>
      <td class="cl-mono"><a href="/odoo/sales/${o.id}" target="_blank" rel="noopener">${esc(o.name)}</a></td>
      <td>${esc(o.partner_id?.[1])}</td><td class="cl-num">${money.format(o.amount_total)}</td><td>${chip(SO_STATE, o.state)}</td>
      ${withActions ? `<td class="text-right">${["draft", "sent"].includes(o.state) ? `<button class="cl-btn cl-btn--secondary cl-btn--sm" type="button" data-confirm-so="${o.id}" ${actionData(o)}>ยืนยันออเดอร์</button>` : ""}</td>` : ""}
    </tr>`).join("")}</tbody></table></div>`;
}

async function pageSales() {
  const rows = await searchRead("sale.order", [], ["name", "partner_id", "amount_total", "state"], { order: "id desc", limit: 50 });
  view.innerHTML = pageHead("ขาย", "ใบเสนอราคาและออเดอร์ทั้งหมดจาก Odoo",
    `<div class="flex gap-2">${odooLink("sales")}<a class="cl-btn cl-btn--primary" href="#sales/new"><svg class="cl-icon" aria-hidden="true"><use href="#i-plus"/></svg>ใบเสนอราคาใหม่</a></div>`) + orderTable(rows, true);
}

async function pageNewQuote() {
  const [partners, products] = await Promise.all([
    searchRead("res.partner", [["customer_rank", ">", 0]], ["name"], { order: "name", limit: 80 }),
    searchRead("product.product", [["sale_ok", "=", true]], ["name", "list_price"], { order: "default_code" }),
  ]);
  const productOptions = products.map((p) => `<option value="${p.id}" data-price="${p.list_price}">${esc(p.name)} · ${baht.format(p.list_price)}</option>`).join("");
  const line = () => `<div class="grid grid-cols-[minmax(0,1fr)_96px_auto] items-end gap-2" data-line>
      <div class="cl-field"><label class="cl-label">สินค้า</label><select class="cl-select" name="product">${productOptions}</select></div>
      <div class="cl-field"><label class="cl-label">จำนวน</label><input class="cl-input" name="qty" type="number" min="1" step="1" value="1" inputmode="numeric"></div>
      <button class="cl-btn cl-btn--ghost cl-btn--icon" type="button" data-remove aria-label="ลบรายการนี้">×</button>
    </div>`;
  view.innerHTML = pageHead("ใบเสนอราคาใหม่", "บันทึกแล้วจะเป็นใบเสนอราคา (ร่าง) ใน Odoo จนกว่าคนจะกดยืนยัน") + `
    <form id="quote" class="cl-card grid max-w-[720px] gap-5">
      <div class="cl-field"><label class="cl-label" for="q-partner">ลูกค้า</label>
        <select class="cl-select" id="q-partner" name="partner" required>${partners.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></div>
      <div class="grid gap-3" id="lines">${line()}</div>
      <button class="cl-btn cl-btn--secondary cl-btn--sm justify-self-start" type="button" id="add-line"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-plus"/></svg>เพิ่มรายการ</button>
      <div class="flex items-baseline justify-between border-t border-line pt-4"><span class="text-ink-2">รวมโดยประมาณ (ก่อนภาษี)</span><span class="text-2xl font-bold tabular-nums" id="q-total"></span></div>
      <div class="flex flex-wrap gap-2"><button class="cl-btn cl-btn--primary" type="submit">บันทึกใบเสนอราคา</button><a class="cl-btn cl-btn--ghost" href="#sales">ยกเลิก</a></div>
    </form>`;
  const form = $("#quote"), lines = $("#lines");
  const total = () => {
    let t = 0;
    lines.querySelectorAll("[data-line]").forEach((l) => {
      t += Number(l.querySelector("select").selectedOptions[0]?.dataset.price || 0) * Number(l.querySelector("input").value || 0);
    });
    $("#q-total").textContent = baht.format(t);
  };
  $("#add-line").onclick = () => { lines.insertAdjacentHTML("beforeend", line()); total(); };
  lines.addEventListener("click", (e) => { if (e.target.closest("[data-remove]") && lines.children.length > 1) { e.target.closest("[data-line]").remove(); total(); } });
  lines.addEventListener("input", total);
  total();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    const rows = [...lines.querySelectorAll("[data-line]")];
    const sure = await confirmBox({
      title: "บันทึกใบเสนอราคานี้ไหม?",
      text: "Odoo จะสร้างใบเสนอราคาสถานะร่าง ยังไม่ตัดสต็อก จนกว่าจะมีคนกดยืนยันในหน้าอนุมัติ",
      facts: [["ลูกค้า", form.partner.selectedOptions[0]?.text || "-"],
        ["รายการ", rows.map((l) => `${l.querySelector("select").selectedOptions[0]?.text} × ${l.querySelector("input").value}`).join(", ")],
        ["รวมโดยประมาณ", $("#q-total").textContent]],
      ok: "บันทึกใบเสนอราคา",
    });
    if (!sure) return;
    btn.setAttribute("aria-busy", "true");
    try {
      const order_line = rows.map((l) => [0, 0, {
        product_id: Number(l.querySelector("select").value), product_uom_qty: Number(l.querySelector("input").value),
      }]);
      const id = await call("sale.order", "create", [{ partner_id: Number(form.partner.value), order_line }]);
      const [so] = await searchRead("sale.order", [["id", "=", id]], ["name"]);
      toast(`สร้าง ${so.name} ใน Odoo แล้ว รอยืนยัน`);
      location.hash = "#approve";
    } catch (err) {
      form.insertAdjacentHTML("afterbegin", errorBox(err));
    } finally { btn.removeAttribute("aria-busy"); }
  };
}

async function pageStock() {
  const rows = await stockLevels();
  view.innerHTML = pageHead("สต็อก", "จำนวนคงเหลือจริงในคลังของ Odoo เทียบกับจุดสั่งซื้อ", odooLink("inventory")) + `
    <div class="cl-search mb-4 max-w-[420px]"><svg class="cl-icon" aria-hidden="true"><use href="#i-search"/></svg><input class="cl-input" type="search" placeholder="ค้นหาสินค้า" aria-label="ค้นหาสินค้า" id="stock-q"></div>
    <ul class="cl-card grid p-0" id="stock-list">${rows.map((p) => {
      const pct = Math.max(4, Math.min(100, p.min ? (p.qty_available / (p.min * 3)) * 100 : 100));
      const state = p.level === "out" ? `<span class="cl-chip cl-chip--cancel">หมด</span>` : p.level === "low" ? `<span class="cl-chip cl-chip--person">ใกล้หมด</span>` : "";
      return `<li class="grid gap-2 border-b border-line px-5 py-4 last:border-b-0" data-name="${esc((p.name + " " + (p.default_code || "")).toLowerCase())}">
        <div class="flex flex-wrap items-baseline justify-between gap-3"><span class="font-semibold">${esc(p.name)}</span>
          <span class="flex items-center gap-2">${state}<span class="tabular-nums text-ink-2">${num.format(p.qty_available)} ${esc(p.uom_id?.[1] || "")}</span></span></div>
        <div class="cl-meter ${p.level === "ok" ? "" : "cl-meter--" + p.level}" style="--value:${pct}%"><span></span></div>
        <span class="text-xs text-ink-3">จุดสั่งซื้อ ${num.format(p.min)} · รหัส ${esc(p.default_code || "-")}</span>
      </li>`;
    }).join("")}</ul>`;
  $("#stock-q").oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    view.querySelectorAll("#stock-list > li").forEach((li) => (li.hidden = q && !li.dataset.name.includes(q)));
  };
}

async function pageApprove() {
  const [sos, pos] = await Promise.all([
    searchRead("sale.order", [["state", "in", ["draft", "sent"]]], ["name", "partner_id", "amount_total", "create_uid", "order_line"], { order: "id desc" }),
    searchRead("purchase.order", [["state", "in", ["draft", "sent", "to approve"]]], ["name", "partner_id", "amount_total", "create_uid", "state"], { order: "id desc" }),
  ]);
  const item = (o, kind) => `<li class="grid gap-2 border-b border-line py-4 last:border-b-0">
      <div class="flex items-center justify-between gap-3"><a class="cl-mono" href="/odoo/${kind === "so" ? "sales" : "purchase"}/${o.id}" target="_blank" rel="noopener">${esc(o.name)}</a><span class="font-bold tabular-nums">${baht.format(o.amount_total)}</span></div>
      <span class="text-sm">${esc(o.partner_id?.[1])}</span>
      <div class="flex flex-wrap items-center gap-2">${who(o.create_uid)}
        <button class="cl-btn cl-btn--secondary cl-btn--sm ml-auto" type="button" ${actionData(o)} ${kind === "so" ? `data-confirm-so="${o.id}">ยืนยันออเดอร์` : `data-confirm-po="${o.id}">อนุมัติใบสั่งซื้อ`}</button></div>
    </li>`;
  view.innerHTML = pageHead("อนุมัติ", "งานที่ร่างไว้รอคนกด: กดแล้ว Odoo ยืนยันจริง ตัดสต็อกและสร้างงานถัดไปตามขั้นตอนของ Odoo") + `
    <div class="grid items-start gap-6 lg:grid-cols-2">
      <section class="cl-card"><div class="mb-1 flex items-center justify-between"><h2 class="text-lg font-bold">ใบเสนอราคารอยืนยัน</h2><span class="cl-chip cl-chip--person">${sos.length} รายการ</span></div>
        ${sos.length ? `<ul>${sos.map((o) => item(o, "so")).join("")}</ul>` : `<p class="py-6 text-ink-2">ไม่มีงานค้าง</p>`}</section>
      <section class="cl-card"><div class="mb-1 flex items-center justify-between"><h2 class="text-lg font-bold">ใบสั่งซื้อรออนุมัติ</h2><span class="cl-chip cl-chip--person">${pos.length} รายการ</span></div>
        ${pos.length ? `<ul>${pos.map((o) => item(o, "po")).join("")}</ul>` : `<p class="py-6 text-ink-2">ไม่มีงานค้าง</p>`}</section>
    </div>
    <p class="mt-6 max-w-[72ch] text-sm text-ink-3">ARRA Oracle ร่างงานได้ แต่การยืนยันขายและอนุมัติซื้อต้องเป็นคนกด สิทธิ์ของแต่ละบัญชีมาจาก Odoo ถ้าบัญชีนี้ไม่มีสิทธิ์ Odoo จะปฏิเสธและแอปจะแสดงเหตุผล</p>`;
}

// two records of who did what: every MCP call (pb.mcp.call, written by the addon) and the
// chatter of sales and purchases (Odoo's own history: created, confirmed, state changes)
const MCP_METHOD = { "tools/call": "เรียกเครื่องมือ", "tools/list": "ดูรายการเครื่องมือ", "oauth/token": "ได้สิทธิ์ OAuth", "oauth/register": "ลงทะเบียนแอป" };
async function pageLog() {
  const [calls, msgs] = await Promise.all([
    searchRead("pb.mcp.call", [], ["create_date", "user_id", "method", "tool", "arguments", "ok", "error", "duration_ms", "record_ref"], { order: "id desc", limit: 40 })
      .catch(() => null),
    searchRead("mail.message", [["model", "in", ["sale.order", "purchase.order"]], ["message_type", "in", ["notification", "tracking", "comment"]]],
      ["date", "author_id", "model", "res_id", "record_name", "body"], { order: "id desc", limit: 40 }),
  ]);
  const callRows = (calls || []).map((c) => `<tr>
      <td class="whitespace-nowrap text-ink-2">${when(c.create_date)}</td>
      <td>${isAI(c.user_id) ? aiChip(esc(c.user_id[1])) : esc(c.user_id?.[1])}</td>
      <td><span class="block max-w-[44ch] truncate font-semibold">${esc(c.tool || "-")}</span><span class="block max-w-[44ch] truncate text-xs text-ink-3" title="${esc(c.arguments || "")}">${esc(MCP_METHOD[c.method] || c.method)}${c.arguments && c.arguments !== "{}" ? ` · <span class="cl-mono">${esc(c.arguments)}</span>` : ""}</span></td>
      <td>${c.ok ? `<span class="cl-chip cl-chip--confirmed">สำเร็จ</span>` : `<span class="cl-chip cl-chip--cancel">ถูกปฏิเสธ</span><span class="block text-xs text-ink-3">${esc(c.error || "")}</span>`}
        ${c.record_ref ? `<span class="block max-w-[24ch] truncate text-xs text-ink-3" title="${esc(c.record_ref)}">${esc(c.record_ref)}</span>` : ""}</td>
      <td class="cl-num text-ink-2">${c.duration_ms} ms</td>
    </tr>`).join("");
  const msgItem = (m) => {
    const path = m.model === "sale.order" ? "sales" : "purchase";
    const ai = oracle.partners.has(m.author_id?.[0]);
    return `<li class="grid gap-1 border-b border-line py-3 last:border-b-0">
      <div class="flex flex-wrap items-center gap-2"><a class="cl-mono" href="/odoo/${path}/${m.res_id}" target="_blank" rel="noopener">${esc(m.record_name)}</a>
        ${ai ? aiChip(esc(m.author_id[1])) : `<span class="text-sm font-semibold">${esc(m.author_id?.[1] || "-")}</span>`}
        <span class="ml-auto text-xs text-ink-3">${when(m.date)}</span></div>
      <span class="text-sm text-ink-2">${esc(plain(m.body)) || "-"}</span></li>`;
  };
  view.innerHTML = pageHead("บันทึก", "ใครทำอะไร เมื่อไร: ทุกครั้งที่ ARRA Oracle หรือแอปอื่นเรียก Odoo ผ่าน MCP และประวัติของใบขายกับใบซื้อใน Odoo") + `
    <section class="mb-10">
      <h2 class="mb-1 text-xl font-bold">การเรียกผ่าน MCP</h2>
      <p class="mb-3 max-w-[72ch] text-sm text-ink-3">เขียนโดย Odoo ทุกครั้งที่มีการเรียก ทั้งที่สำเร็จและที่ถูกปฏิเสธ แก้หรือลบจากแอปไม่ได้</p>
      ${calls === null ? `<div class="cl-card text-ink-2">บัญชีนี้ไม่มีสิทธิ์ดูบันทึก MCP หรือ Odoo ยังไม่ได้ติดตั้ง pb_ai_native</div>`
        : calls.length ? `<div class="cl-table-wrap"><table class="cl-table">
        <thead><tr><th scope="col">เวลา</th><th scope="col">บัญชี</th><th scope="col">เครื่องมือ</th><th scope="col">ผล</th><th scope="col" class="cl-num">ใช้เวลา</th></tr></thead>
        <tbody>${callRows}</tbody></table></div>` : `<div class="cl-card text-ink-2">ยังไม่มีการเรียก</div>`}
    </section>
    <section>
      <div class="mb-3 flex flex-wrap items-end justify-between gap-3"><h2 class="text-xl font-bold">ประวัติใบขายและใบซื้อ</h2>${odooLink("sales")}</div>
      <div class="cl-card">${msgs.length ? `<ul>${msgs.map(msgItem).join("")}</ul>` : `<p class="py-6 text-ink-2">ยังไม่มีประวัติ</p>`}</div>
    </section>`;
}

// confirm buttons on any page: Odoo's own workflow methods
view.addEventListener("click", async (e) => {
  const so = e.target.closest("[data-confirm-so]"), po = e.target.closest("[data-confirm-po]");
  const btn = so || po;
  if (!btn || btn.getAttribute("aria-busy") === "true") return;
  const facts = [["เลขที่", btn.dataset.name], [so ? "ลูกค้า" : "ผู้ขาย", btn.dataset.partner], ["ยอด", baht.format(Number(btn.dataset.amount || 0))]];
  const sure = await confirmBox(so
    ? { title: `ยืนยันออเดอร์ ${btn.dataset.name}?`, text: "ใบเสนอราคาจะเป็นคำสั่งขายจริงใน Odoo และสร้างใบส่งของ ย้อนกลับได้ด้วยการยกเลิกใน Odoo เท่านั้น", facts, ok: "ยืนยันออเดอร์" }
    : { title: `อนุมัติใบสั่งซื้อ ${btn.dataset.name}?`, text: "Odoo จะออกใบสั่งซื้อจริงถึงผู้ขาย และรอรับของเข้าคลัง", facts, ok: "อนุมัติใบสั่งซื้อ" });
  if (!sure) return;
  btn.setAttribute("aria-busy", "true");
  try {
    if (so) await call("sale.order", "action_confirm", [[Number(so.dataset.confirmSo)]]);
    else await call("purchase.order", "button_confirm", [[Number(po.dataset.confirmPo)]]);
    toast(so ? "ยืนยันออเดอร์ใน Odoo แล้ว" : "อนุมัติใบสั่งซื้อใน Odoo แล้ว");
    route();
  } catch (err) {
    btn.removeAttribute("aria-busy");
    view.insertAdjacentHTML("afterbegin", errorBox(err));
  }
});


// ---------- photos as proof (ir.attachment on the record) ----------
// Any record can carry photos: a delivery its proof of delivery, a purchase its receipt.
// The phone's camera opens directly (capture). Photos are shrunk to 1600 px JPEG before upload.
async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
  const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(blob); });
  return { b64, kb: Math.round(blob.size / 1024) };
}
async function photoBlock(model, id, title, hint) {
  const files = await searchRead("ir.attachment", [["res_model", "=", model], ["res_id", "=", id], ["mimetype", "=like", "image/%"]],
    ["name", "create_date", "create_uid"], { order: "id desc" });
  return `<section class="cl-card grid gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2"><h2 class="text-lg font-bold">${title}</h2>
      <label class="cl-btn cl-btn--secondary cl-btn--sm cursor-pointer"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-plus"/></svg>เพิ่มรูป
        <input class="sr-only" type="file" accept="image/*" capture="environment" data-upload="${model}:${id}" data-title="${esc(title)}"></label></div>
    <p class="text-sm text-ink-3">${hint}</p>
    ${files.length ? `<ul class="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">${files.map((f) => `<li class="grid gap-1">
      <a href="/web/content/${f.id}" target="_blank" rel="noopener"><img class="aspect-square w-full rounded-control border border-line object-cover" src="/web/image/${f.id}/320x320" alt="${esc(f.name)}" loading="lazy"></a>
      <span class="text-xs text-ink-3">${when(f.create_date)} · ${esc(f.create_uid?.[1] || "")}</span></li>`).join("")}</ul>`
      : `<p class="rounded-control border border-dashed border-line-strong p-4 text-sm text-ink-2">ยังไม่มีรูป</p>`}
  </section>`;
}
view.addEventListener("change", async (e) => {
  const input = e.target.closest("[data-upload]");
  if (!input?.files?.[0]) return;
  const file = input.files[0];
  const [model, id] = input.dataset.upload.split(":");
  const sure = await confirmBox({ title: "แนบรูปนี้ไหม?", text: "รูปจะเก็บใน Odoo ติดกับเอกสารนี้ ทุกคนที่เห็นเอกสารจะเห็นรูป",
    facts: [["ไฟล์", file.name], ["แนบที่", input.dataset.title]], ok: "แนบรูป" });
  if (!sure) { input.value = ""; return; }
  try {
    const { b64, kb } = await shrink(file);
    await call("ir.attachment", "create", [{ name: file.name.replace(/\.[^.]+$/, "") + ".jpg", raw: b64, mimetype: "image/jpeg", res_model: model, res_id: Number(id) }]);
    toast(`แนบรูปแล้ว (${kb} KB)`);
    route();
  } catch (err) { view.insertAdjacentHTML("afterbegin", errorBox(err)); }
});

// ---------- deliveries: carrier, tracking number, the parcel's trail ----------
const SHIP_STATUS = {
  waiting: ["รอส่ง", ""], handed_over: ["ส่งมอบให้ขนส่งแล้ว", "cl-chip--person"], in_transit: ["ระหว่างทาง", "cl-chip--person"],
  out_for_delivery: ["กำลังนำส่ง", "cl-chip--person"], delivered: ["ส่งถึงแล้ว", "cl-chip--confirmed"],
  failed: ["ส่งไม่สำเร็จ", "cl-chip--cancel"], returned: ["ตีกลับ", "cl-chip--cancel"],
};
const PICK_FIELDS = ["name", "origin", "partner_id", "carrier_id", "carrier_tracking_ref", "scheduled_date", "date_done", "state", "pb_status", "pb_delivered_at", "picking_type_code"];
const dateOnly = (utc) => (utc ? new Date(utc.replace(" ", "T") + "Z").toLocaleDateString("th-TH", { day: "numeric", month: "short" }) : "-");
const toUTC = (local) => new Date(local).toISOString().slice(0, 19).replace("T", " ");
const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

async function pageShip() {
  const rows = await searchRead("stock.picking", [["picking_type_code", "=", "outgoing"], ["state", "!=", "cancel"]], PICK_FIELDS, { order: "id desc", limit: 50 });
  view.innerHTML = pageHead("ส่งของ", "ใบส่งของจากออเดอร์ที่ยืนยันแล้ว: ส่งกับขนส่งเจ้าไหน เลขพัสดุ ออกวันไหน ถึงวันไหน และตอนนี้อยู่ไหน", odooLink("inventory")) +
    (rows.length ? `<div class="cl-table-wrap"><table class="cl-table">
      <thead><tr><th scope="col">ใบส่งของ</th><th scope="col">ลูกค้า</th><th scope="col">ขนส่ง</th><th scope="col">ส่งออก</th><th scope="col">ถึง</th><th scope="col">สถานะ</th></tr></thead>
      <tbody>${rows.map((p) => `<tr>
        <td><a class="cl-mono" href="#ship/${p.id}">${esc(p.name)}</a><span class="block text-xs text-ink-3">${esc(p.origin || "")}</span></td>
        <td>${esc(p.partner_id?.[1] || "-")}</td>
        <td>${esc(p.carrier_id?.[1] || "-")}${p.carrier_tracking_ref ? `<span class="cl-mono block text-xs text-ink-3">${esc(p.carrier_tracking_ref)}</span>` : ""}</td>
        <td class="whitespace-nowrap">${dateOnly(p.date_done)}</td><td class="whitespace-nowrap">${dateOnly(p.pb_delivered_at)}</td>
        <td>${chip(SHIP_STATUS, p.pb_status)}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="cl-card text-ink-2">ยังไม่มีใบส่งของ ยืนยันออเดอร์ในหน้าอนุมัติแล้ว Odoo จะสร้างให้</div>`);
}

async function pageShipOne(id) {
  const [[p], carriers, events] = await Promise.all([
    searchRead("stock.picking", [["id", "=", id]], PICK_FIELDS),
    searchRead("delivery.carrier", [], ["name"], { order: "name" }),
    searchRead("pb.shipment.event", [["picking_id", "=", id]], ["at", "status", "location", "note", "create_uid"], { order: "at desc, id desc" }),
  ]);
  if (!p) throw new Error("ไม่พบใบส่งของนี้");
  const done = p.state === "done";
  const photos = await photoBlock("stock.picking", id, "รูปหลักฐานการส่ง", "ถ่ายกล่องก่อนส่ง ใบรับของขนส่ง หรือรูปตอนส่งถึงลูกค้า");
  view.innerHTML = pageHead(`ใบส่งของ ${esc(p.name)}`, `${esc(p.origin || "")} · ${esc(p.partner_id?.[1] || "")}`,
    `<div class="flex gap-2"><a class="cl-btn cl-btn--ghost cl-btn--sm" href="#ship">← ส่งของทั้งหมด</a>${odooLink("action-stock.action_picking_tree_all/" + id)}</div>`) + `
    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div class="grid gap-6">
        <section class="cl-card grid gap-4">
          <div class="flex items-center justify-between"><h2 class="text-lg font-bold">ขนส่ง</h2>${chip(SHIP_STATUS, p.pb_status)}</div>
          <dl class="cl-dialog__facts"><dt>ส่งออก</dt><dd>${p.date_done ? when(p.date_done) : "ยังไม่ส่ง"}</dd><dt>ถึงลูกค้า</dt><dd>${p.pb_delivered_at ? when(p.pb_delivered_at) : "-"}</dd></dl>
          <form id="carrier-form" class="grid gap-3">
            <div class="cl-field"><label class="cl-label" for="s-carrier">ขนส่ง</label><select class="cl-select" id="s-carrier" name="carrier"><option value="">ยังไม่เลือก</option>
              ${carriers.map((c) => `<option value="${c.id}" ${p.carrier_id?.[0] === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
            <div class="cl-field"><label class="cl-label" for="s-ref">เลขพัสดุ</label><input class="cl-input cl-mono" id="s-ref" name="ref" value="${esc(p.carrier_tracking_ref || "")}" autocomplete="off"></div>
            <div class="flex flex-wrap gap-2"><button class="cl-btn cl-btn--secondary" type="submit" name="act" value="save">บันทึกขนส่ง</button>
              ${done ? "" : `<button class="cl-btn cl-btn--primary" type="submit" name="act" value="ship">ส่งของออก</button>`}</div>
          </form>
        </section>
        ${photos}
      </div>
      <section class="cl-card grid gap-4">
        <h2 class="text-lg font-bold">เส้นทางพัสดุ</h2>
        ${events.length ? `<ol class="grid gap-0">${events.map((e, i) => `<li class="relative grid gap-0.5 border-l-2 ${i ? "border-line" : "border-primary"} pb-4 pl-4">
          <span class="absolute -left-[7px] top-1 size-3 rounded-full ${i ? "bg-line-strong" : "bg-primary"}"></span>
          <span class="flex flex-wrap items-center gap-2">${chip(SHIP_STATUS, e.status)}<span class="text-xs text-ink-3">${when(e.at)}</span></span>
          <span class="text-sm font-semibold">${esc(e.location || "")}</span>${e.note ? `<span class="text-sm text-ink-2">${esc(e.note)}</span>` : ""}
          <span class="text-xs text-ink-3">บันทึกโดย ${esc(e.create_uid?.[1] || "")}</span></li>`).join("")}</ol>`
          : `<p class="text-sm text-ink-2">ยังไม่มีความเคลื่อนไหว กด "ส่งของออก" แล้ว Odoo จะลงจุดแรกให้</p>`}
        ${done ? `<form id="event-form" class="grid gap-3 border-t border-line pt-4">
          <h3 class="font-bold">อัปเดตสถานะพัสดุ</h3>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="cl-field"><label class="cl-label" for="e-status">สถานะ</label><select class="cl-select" id="e-status" name="status">
              ${Object.entries(SHIP_STATUS).filter(([k]) => k !== "waiting" && k !== "handed_over").map(([k, [t]]) => `<option value="${k}">${t}</option>`).join("")}</select></div>
            <div class="cl-field"><label class="cl-label" for="e-at">เวลา</label><input class="cl-input" id="e-at" name="at" type="datetime-local" value="${nowLocal()}" required></div>
          </div>
          <div class="cl-field"><label class="cl-label" for="e-loc">ที่ไหน</label><input class="cl-input" id="e-loc" name="location" placeholder="เช่น ศูนย์คัดแยก เชียงใหม่" required></div>
          <div class="cl-field"><label class="cl-label" for="e-note">หมายเหตุ</label><input class="cl-input" id="e-note" name="note"></div>
          <button class="cl-btn cl-btn--secondary justify-self-start" type="submit">เพิ่มสถานะ</button>
        </form>` : ""}
      </section>
    </div>`;

  $("#carrier-form").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, act = e.submitter?.value;
    const carrier = f.carrier.selectedOptions[0]?.text, ref = f.ref.value.trim();
    if (act === "ship" && !f.carrier.value) { f.insertAdjacentHTML("afterbegin", errorBox(new Error("เลือกขนส่งก่อนส่งของออก"))); return; }
    const sure = await confirmBox(act === "ship"
      ? { title: `ส่งของ ${p.name} ออกไหม?`, text: "Odoo จะตัดสต็อกออกจากคลังจริง และลงจุดแรกของเส้นทางว่า ส่งมอบให้ขนส่งแล้ว", facts: [["ลูกค้า", p.partner_id?.[1] || "-"], ["ขนส่ง", carrier], ["เลขพัสดุ", ref || "-"]], ok: "ส่งของออก" }
      : { title: "บันทึกขนส่งไหม?", facts: [["ใบส่งของ", p.name], ["ขนส่ง", f.carrier.value ? carrier : "-"], ["เลขพัสดุ", ref || "-"]], ok: "บันทึก" });
    if (!sure) return;
    try {
      await call("stock.picking", "write", [[id], { carrier_id: Number(f.carrier.value) || false, carrier_tracking_ref: ref || false }]);
      if (act === "ship") {
        const res = await call("stock.picking", "button_validate", [[id]]);
        if (res && typeof res === "object") throw new Error("Odoo ต้องการข้อมูลเพิ่ม (เช่น ส่งไม่ครบจำนวน) เปิดใบนี้ใน Odoo เพื่อทำต่อ");
        toast(`ส่งของ ${p.name} ออกแล้ว`);
      } else toast("บันทึกขนส่งแล้ว");
      route();
    } catch (err) { f.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
  const ev = $("#event-form");
  if (ev) ev.onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const sure = await confirmBox({ title: "เพิ่มสถานะพัสดุไหม?", facts: [["ใบส่งของ", p.name], ["สถานะ", f.status.selectedOptions[0].text], ["ที่ไหน", f.location.value], ["เวลา", new Date(f.at.value).toLocaleString("th-TH")]], ok: "เพิ่มสถานะ" });
    if (!sure) return;
    try {
      await call("pb.shipment.event", "create", [{ picking_id: id, status: f.status.value, at: toUTC(f.at.value), location: f.location.value.trim(), note: f.note.value.trim() || false }]);
      toast("เพิ่มสถานะแล้ว");
      route();
    } catch (err) { f.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
}

// ---------- purchases: what we bought, the receipt as proof, receiving the goods ----------
async function pageBuy() {
  const rows = await searchRead("purchase.order", [["state", "!=", "cancel"]], ["name", "partner_id", "amount_total", "state", "date_order", "receipt_status"], { order: "id desc", limit: 50 });
  const files = rows.length ? await searchRead("ir.attachment", [["res_model", "=", "purchase.order"], ["res_id", "in", rows.map((r) => r.id)], ["mimetype", "=like", "image/%"]], ["res_id"]) : [];
  const n = {};
  files.forEach((f) => (n[f.res_id] = (n[f.res_id] || 0) + 1));
  view.innerHTML = pageHead("ซื้อ", "ใบสั่งซื้อจากผู้ขาย พร้อมรูปหลักฐานการซื้อ และการรับของเข้าคลัง", odooLink("purchase")) +
    (rows.length ? `<div class="cl-table-wrap"><table class="cl-table">
      <thead><tr><th scope="col">เลขที่</th><th scope="col">ผู้ขาย</th><th scope="col" class="cl-num">ยอด</th><th scope="col">สถานะ</th><th scope="col">หลักฐาน</th></tr></thead>
      <tbody>${rows.map((o) => `<tr><td><a class="cl-mono" href="#buy/${o.id}">${esc(o.name)}</a></td><td>${esc(o.partner_id?.[1])}</td>
        <td class="cl-num">${money.format(o.amount_total)}</td><td>${chip(PO_STATE, o.state)}${o.receipt_status === "full" ? ` <span class="cl-chip cl-chip--done">รับของครบ</span>` : ""}</td>
        <td>${n[o.id] ? `<span class="cl-chip cl-chip--confirmed">${n[o.id]} รูป</span>` : `<span class="cl-chip cl-chip--cancel">ยังไม่มี</span>`}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="cl-card text-ink-2">ยังไม่มีใบสั่งซื้อ</div>`);
}

async function pageBuyOne(id) {
  const [[o], lines, picks] = await Promise.all([
    searchRead("purchase.order", [["id", "=", id]], ["name", "partner_id", "amount_total", "state", "date_order", "create_uid"]),
    searchRead("purchase.order.line", [["order_id", "=", id]], ["product_id", "product_qty", "qty_received", "price_unit", "price_subtotal"]),
    searchRead("stock.picking", [["purchase_id", "=", id]], ["name", "state", "date_done", "scheduled_date"]).catch(() => []),
  ]);
  if (!o) throw new Error("ไม่พบใบสั่งซื้อนี้");
  const photos = await photoBlock("purchase.order", id, "หลักฐานการซื้อ", "รูปใบเสร็จ ใบกำกับภาษี สลิปโอนเงิน หรือของที่ได้รับ");
  view.innerHTML = pageHead(`ใบสั่งซื้อ ${esc(o.name)}`, `${esc(o.partner_id?.[1] || "")} · ${chip(PO_STATE, o.state)}`,
    `<div class="flex gap-2"><a class="cl-btn cl-btn--ghost cl-btn--sm" href="#buy">← ซื้อทั้งหมด</a>${odooLink("purchase/" + id)}</div>`) + `
    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div class="grid gap-6">
        <section class="cl-card grid gap-3"><h2 class="text-lg font-bold">รายการ</h2>
          <div class="cl-table-wrap"><table class="cl-table"><thead><tr><th scope="col">สินค้า</th><th scope="col" class="cl-num">สั่ง</th><th scope="col" class="cl-num">รับแล้ว</th><th scope="col" class="cl-num">รวม</th></tr></thead>
          <tbody>${lines.map((l) => `<tr><td>${esc(l.product_id?.[1])}</td><td class="cl-num">${num.format(l.product_qty)}</td><td class="cl-num">${num.format(l.qty_received)}</td><td class="cl-num">${money.format(l.price_subtotal)}</td></tr>`).join("")}</tbody></table></div>
          <div class="flex items-baseline justify-between border-t border-line pt-3"><span class="text-ink-2">ยอดรวม</span><span class="text-xl font-bold tabular-nums">${baht.format(o.amount_total)}</span></div>
          ${["draft", "sent", "to approve"].includes(o.state) ? `<button class="cl-btn cl-btn--primary justify-self-start" type="button" data-confirm-po="${o.id}" ${actionData(o)}>อนุมัติใบสั่งซื้อ</button>` : ""}
        </section>
        <section class="cl-card grid gap-3"><h2 class="text-lg font-bold">รับของเข้าคลัง</h2>
          ${picks.length ? `<ul>${picks.map((k) => `<li class="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 last:border-b-0">
            <span><span class="cl-mono">${esc(k.name)}</span><span class="block text-xs text-ink-3">${k.state === "done" ? "รับแล้ว " + when(k.date_done) : "นัดรับ " + dateOnly(k.scheduled_date)}</span></span>
            ${k.state === "done" ? `<span class="cl-chip cl-chip--done">รับแล้ว</span>` : `<button class="cl-btn cl-btn--secondary cl-btn--sm" type="button" data-receive="${k.id}" data-name="${esc(k.name)}">รับของครบ</button>`}</li>`).join("")}</ul>`
            : `<p class="text-sm text-ink-2">อนุมัติใบสั่งซื้อแล้ว Odoo จะสร้างใบรับของให้</p>`}
        </section>
      </div>
      ${photos}
    </div>`;
}
view.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-receive]");
  if (!btn || btn.getAttribute("aria-busy") === "true") return;
  const sure = await confirmBox({ title: `รับของ ${btn.dataset.name} เข้าคลังไหม?`, text: "Odoo จะเพิ่มสต็อกตามจำนวนที่สั่งทั้งหมด ถ้าได้ของไม่ครบ ให้ทำใน Odoo แทน", facts: [["ใบรับของ", btn.dataset.name]], ok: "รับของครบ" });
  if (!sure) return;
  btn.setAttribute("aria-busy", "true");
  try {
    const res = await call("stock.picking", "button_validate", [[Number(btn.dataset.receive)]]);
    if (res && typeof res === "object") throw new Error("Odoo ต้องการข้อมูลเพิ่ม เปิดใบรับของนี้ใน Odoo เพื่อทำต่อ");
    toast("รับของเข้าคลังแล้ว");
    route();
  } catch (err) { btn.removeAttribute("aria-busy"); view.insertAdjacentHTML("afterbegin", errorBox(err)); }
});

// ---------- บัญชี: invoices, receipts, income and tax (Ledger Loom on Odoo) ----------
// Every rule is Odoo's own: numbers come from the journal sequence when an invoice is posted,
// VAT 7% issues the Thai tax invoice (l10n_th), withholding is taken when the payment is registered,
// a posted invoice is never deleted (it is voided by a credit note). This code shows and calls.
const MONEY_TABS = [["money", "ใบแจ้งหนี้"], ["money/new", "ออกใบใหม่"], ["money/pay", "รับเงิน"], ["money/summary", "สรุปรายได้"],
  ["money/tax", "ภาษี"], ["money/customers", "ลูกค้า"], ["money/company", "บริษัท"], ["money/copy", "สำเนาบัตร"]];
function syncSubnav() {
  const nav = $("[data-subnav]");
  const key = location.hash.slice(1) || "home";
  if (!key.startsWith("money")) { nav.hidden = true; nav.innerHTML = ""; return; }
  const cur = MONEY_TABS.find(([k]) => k === key)?.[0] || "money";
  nav.innerHTML = MONEY_TABS.map(([k, t]) => `<a href="#${k}" ${k === cur ? 'aria-current="true"' : ""}>${t}</a>`).join("");
  nav.hidden = false;
  nav.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
}
const dmy = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "-");
const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const pdf = (report, id, label) => `<a class="cl-btn cl-btn--ghost cl-btn--sm" href="/report/pdf/${report}/${id}" target="_blank" rel="noopener"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-ext"/></svg>${label}</a>`;
const INV_FIELDS = ["name", "move_type", "state", "payment_state", "partner_id", "invoice_date", "date", "invoice_date_due", "amount_untaxed",
  "amount_tax", "amount_total", "amount_residual", "amount_untaxed_signed", "amount_tax_signed", "amount_total_signed", "ref", "invoice_origin",
  "invoice_payment_term_id", "l10n_th_tax_invoice_ids", "reversed_entry_id", "reversal_move_ids", "create_uid", "withholding_total_amount_currency"];
const INV_STATUS = {
  draft: ["ร่าง (ยังไม่มีเลข)", ""], open: ["ค้างรับ", "cl-chip--person"], overdue: ["เกินกำหนด", "cl-chip--cancel"],
  partial: ["รับบางส่วน", "cl-chip--person"], paid: ["รับครบแล้ว", "cl-chip--confirmed"], reversed: ["ยกเลิกด้วยใบลดหนี้", "cl-chip--cancel"],
  cancel: ["ยกเลิก", "cl-chip--cancel"], refund: ["ใบลดหนี้", "cl-chip--done"],
};
function invStatus(m) {
  if (m.state === "draft") return "draft";
  if (m.state === "cancel") return "cancel";
  if (m.move_type === "out_refund") return "refund";
  if (m.payment_state === "reversed") return "reversed";
  if (["paid", "in_payment"].includes(m.payment_state)) return "paid";
  if (m.payment_state === "partial") return "partial";
  return m.invoice_date_due && m.invoice_date_due < todayISO() ? "overdue" : "open";
}
const wht = (m) => Math.abs(m.withholding_total_amount_currency || 0);

async function pageMoney() {
  const rows = await searchRead("account.move", [["move_type", "in", ["out_invoice", "out_refund"]]], INV_FIELDS, { order: "invoice_date desc, id desc", limit: 500 });
  const tinv = rows.flatMap((r) => r.l10n_th_tax_invoice_ids);
  const tnum = Object.fromEntries((tinv.length ? await searchRead("l10n_th.tax.invoice", [["id", "in", tinv]], ["tax_invoice_number"]) : []).map((t) => [t.id, t.tax_invoice_number]));
  const open = rows.filter((r) => ["open", "overdue", "partial"].includes(invStatus(r)));
  const late = open.filter((r) => invStatus(r) === "overdue");
  const years = [...new Set(rows.map((r) => (r.date || "").slice(0, 4)).filter(Boolean))].sort().reverse();
  const customers = [...new Map(rows.map((r) => [r.partner_id?.[0], r.partner_id?.[1]])).entries()];
  const sum = (a, f) => a.reduce((s, r) => s + r[f], 0);
  view.innerHTML = pageHead("ใบแจ้งหนี้", "ใบแจ้งหนี้และใบลดหนี้ทั้งหมดใน Odoo: เลขที่ออกตอนกดออกใบ ใบที่ออกแล้วไม่ลบ ยกเลิกด้วยใบลดหนี้",
    `<div class="flex gap-2">${odooLink("action-account.action_move_out_invoice_type")}<a class="cl-btn cl-btn--primary" href="#money/new"><svg class="cl-icon" aria-hidden="true"><use href="#i-plus"/></svg>ออกใบใหม่</a></div>`) + `
    <div class="mb-6 grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-4">
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">ค้างรับทั้งหมด</span><span class="cl-kpi__value">${baht.format(sum(open, "amount_residual"))}</span><span class="cl-kpi__delta">${open.length} ใบ</span></div>
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">เกินกำหนดชำระ</span><span class="cl-kpi__value">${baht.format(sum(late, "amount_residual"))}</span><span class="cl-kpi__delta ${late.length ? "cl-kpi__delta--down" : ""}">${late.length} ใบ</span></div>
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">ร่างที่ยังไม่ออก</span><span class="cl-kpi__value">${rows.filter((r) => r.state === "draft").length}</span><span class="cl-kpi__delta">กดออกใบแล้วจึงได้เลข</span></div>
    </div>
    <form id="inv-filter" class="mb-4 flex flex-wrap items-end gap-3">
      <div class="cl-search min-w-[220px] flex-1"><svg class="cl-icon" aria-hidden="true"><use href="#i-search"/></svg><input class="cl-input" type="search" name="q" placeholder="เลขที่ อ้างอิง หรือชื่อลูกค้า" aria-label="ค้นหาใบแจ้งหนี้"></div>
      <div class="cl-field"><label class="cl-label" for="f-status">สถานะ</label><select class="cl-select" id="f-status" name="status"><option value="">ทั้งหมด</option>${Object.entries(INV_STATUS).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join("")}</select></div>
      <div class="cl-field"><label class="cl-label" for="f-cust">ลูกค้า</label><select class="cl-select" id="f-cust" name="cust"><option value="">ทุกราย</option>${customers.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join("")}</select></div>
      <div class="cl-field"><label class="cl-label" for="f-year">ปีบัญชี</label><select class="cl-select" id="f-year" name="year"><option value="">ทุกปี</option>${years.map((y) => `<option>${y}</option>`).join("")}</select></div>
      <label class="cl-check pb-2"><input type="checkbox" name="unpaid">เฉพาะที่ค้างรับ</label>
    </form>
    ${rows.length ? `<div class="cl-table-wrap"><table class="cl-table">
      <thead><tr><th scope="col">เลขที่</th><th scope="col">ลูกค้า</th><th scope="col">วันที่</th><th scope="col">ครบกำหนด</th><th scope="col" class="cl-num">ยอดรวม</th><th scope="col" class="cl-num">ค้างรับ</th><th scope="col">สถานะ</th></tr></thead>
      <tbody id="inv-rows">${rows.map((m) => { const st = invStatus(m); return `<tr data-st="${st}" data-cust="${m.partner_id?.[0]}" data-year="${(m.date || "").slice(0, 4)}" data-text="${esc(`${m.name || ""} ${m.ref || ""} ${m.partner_id?.[1] || ""}`.toLowerCase())}">
        <td><a class="cl-mono" href="#money/${m.id}">${esc(m.name || "ร่าง #" + m.id)}</a><span class="block max-w-[32ch] truncate text-xs text-ink-3" title="${esc(m.ref || "")}">${esc(m.ref || m.invoice_origin || "")}${m.l10n_th_tax_invoice_ids.length ? ` · ${esc(m.l10n_th_tax_invoice_ids.map((t) => tnum[t]).join(", "))}` : ""}</span></td>
        <td>${esc(m.partner_id?.[1] || "-")}</td><td class="whitespace-nowrap">${dmy(m.invoice_date)}${m.date && m.date.slice(0, 4) !== (m.invoice_date || "").slice(0, 4) ? `<span class="block text-xs text-ink-3">ลงบัญชี ${dmy(m.date)}</span>` : ""}</td>
        <td class="whitespace-nowrap">${dmy(m.invoice_date_due)}</td><td class="cl-num">${money.format(m.amount_total_signed)}</td>
        <td class="cl-num">${m.amount_residual ? money.format(m.amount_residual) : "-"}</td><td class="whitespace-nowrap">${chip(INV_STATUS, st)}</td></tr>`; }).join("")}</tbody></table></div>
      <p class="mt-3 text-sm text-ink-3" id="inv-count"></p>`
      : `<div class="cl-card text-ink-2">ยังไม่มีใบแจ้งหนี้</div>`}`;
  const f = $("#inv-filter");
  const apply = () => {
    const q = f.q.value.trim().toLowerCase();
    let n = 0;
    view.querySelectorAll("#inv-rows tr").forEach((tr) => {
      const show = (!q || tr.dataset.text.includes(q)) && (!f.status.value || tr.dataset.st === f.status.value) && (!f.cust.value || tr.dataset.cust === f.cust.value)
        && (!f.year.value || tr.dataset.year === f.year.value) && (!f.unpaid.checked || ["open", "overdue", "partial"].includes(tr.dataset.st));
      tr.hidden = !show; n += show;
    });
    if ($("#inv-count")) $("#inv-count").textContent = `แสดง ${n} จาก ${rows.length} ใบ`;
  };
  f.addEventListener("input", apply);
  f.addEventListener("submit", (e) => e.preventDefault());
  apply();
}

async function pageMoneyNew() {
  const [orders, partners, products, terms] = await Promise.all([
    searchRead("sale.order", [["state", "=", "sale"], ["invoice_status", "!=", "invoiced"]], ["name", "partner_id", "amount_total", "amount_invoiced", "invoice_status"], { order: "id desc" }),
    searchRead("res.partner", [["customer_rank", ">", 0]], ["name", "ref", "property_payment_term_id"], { order: "name" }),
    searchRead("product.product", [["sale_ok", "=", true]], ["name", "list_price", "default_code"], { order: "default_code" }),
    searchRead("account.payment.term", [], ["name"], { order: "sequence, id" }),
  ]);
  const prodOpts = `<option value="">(ไม่มีสินค้า พิมพ์รายละเอียดเอง)</option>` + products.map((p) => `<option value="${p.id}" data-price="${p.list_price}" data-name="${esc(p.name)}">${esc(p.name)}</option>`).join("");
  const line = () => `<div class="grid grid-cols-2 items-end gap-2 border-b border-line pb-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_80px_110px_80px_auto]" data-line>
      <div class="cl-field col-span-2 sm:col-span-1"><label class="cl-label">สินค้า</label><select class="cl-select" name="product">${prodOpts}</select></div>
      <div class="cl-field col-span-2 sm:col-span-1"><label class="cl-label">รายละเอียด</label><input class="cl-input" name="desc" placeholder="ใช้ชื่อสินค้าถ้าเว้นว่าง"></div>
      <div class="cl-field"><label class="cl-label">จำนวน</label><input class="cl-input" name="qty" type="number" min="0" step="any" value="1"></div>
      <div class="cl-field"><label class="cl-label">ราคา/หน่วย</label><input class="cl-input" name="price" type="number" min="0" step="any" value="0"></div>
      <div class="cl-field"><label class="cl-label">ส่วนลด %</label><input class="cl-input" name="disc" type="number" min="0" max="100" step="any" value="0"></div>
      <button class="cl-btn cl-btn--ghost cl-btn--icon" type="button" data-remove aria-label="ลบรายการนี้">×</button></div>`;
  view.innerHTML = pageHead("ออกใบแจ้งหนี้ใหม่", "จากออเดอร์ที่ยืนยันแล้ว (เต็มจำนวน หรือแบ่งงวดเป็นเงินดาวน์) หรือออกตรงโดยไม่มีออเดอร์ ได้ใบร่างก่อนเสมอ") + `
    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <form id="from-order" class="cl-card grid gap-4">
        <h2 class="text-lg font-bold">จากออเดอร์</h2>
        ${orders.length ? `
        <div class="cl-field"><label class="cl-label" for="o-so">ออเดอร์</label><select class="cl-select" id="o-so" name="so">${orders.map((o) => `<option value="${o.id}">${esc(o.name)} · ${esc(o.partner_id[1])} · ${baht.format(o.amount_total)}${o.amount_invoiced ? ` (ออกแล้ว ${money.format(o.amount_invoiced)})` : ""}</option>`).join("")}</select></div>
        <fieldset class="grid gap-2"><legend class="cl-label mb-1">ออกแบบไหน</legend>
          <label class="cl-check"><input type="radio" name="method" value="delivered" checked>ส่วนที่เหลือทั้งหมด (หักเงินดาวน์ที่ออกไปแล้ว)</label>
          <label class="cl-check"><input type="radio" name="method" value="percentage">แบ่งงวด: เงินดาวน์เป็น %</label>
          <label class="cl-check"><input type="radio" name="method" value="fixed">แบ่งงวด: เงินดาวน์เป็นจำนวนเงิน</label></fieldset>
        <div class="cl-field"><label class="cl-label" for="o-amt">% หรือจำนวนเงิน (เฉพาะแบ่งงวด)</label><input class="cl-input" id="o-amt" name="amount" type="number" min="0" step="any" value="50"></div>
        <div class="cl-field"><label class="cl-label" for="o-date">วันที่ใบแจ้งหนี้</label><input class="cl-input" id="o-date" name="date" type="date" value="${todayISO()}" required></div>
        <button class="cl-btn cl-btn--primary justify-self-start" type="submit">สร้างใบร่าง</button>`
        : `<p class="text-sm text-ink-2">ไม่มีออเดอร์ที่ยืนยันแล้วและยังออกใบไม่ครบ</p>`}
      </form>
      <form id="direct" class="cl-card grid gap-4">
        <h2 class="text-lg font-bold">ออกตรง (ไม่มีออเดอร์)</h2>
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="cl-field sm:col-span-2"><label class="cl-label" for="d-cust">ลูกค้า</label><select class="cl-select" id="d-cust" name="cust">${partners.map((p) => `<option value="${p.id}" data-term="${p.property_payment_term_id?.[0] || ""}">${esc(p.name)}${p.ref ? ` (${esc(p.ref)})` : ""}</option>`).join("")}</select></div>
          <div class="cl-field"><label class="cl-label" for="d-date">วันที่ใบแจ้งหนี้</label><input class="cl-input" id="d-date" name="date" type="date" value="${todayISO()}" required></div>
          <div class="cl-field"><label class="cl-label" for="d-term">เงื่อนไขชำระ</label><select class="cl-select" id="d-term" name="term"><option value="">ตามลูกค้า</option>${terms.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select></div>
          <div class="cl-field sm:col-span-2"><label class="cl-label" for="d-acc">ลงบัญชีวันที่ (รายได้ปีหน้า)</label><input class="cl-input" id="d-acc" name="acc" type="date">
            <span class="text-xs text-ink-3">เว้นว่าง = วันเดียวกับใบแจ้งหนี้ ใส่วันในปีหน้าถ้ารายได้นี้นับเป็นของปีหน้า</span></div>
        </div>
        <div class="grid gap-3" id="d-lines">${line()}</div>
        <button class="cl-btn cl-btn--secondary cl-btn--sm justify-self-start" type="button" id="d-add"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-plus"/></svg>เพิ่มรายการ</button>
        <div class="flex items-baseline justify-between border-t border-line pt-3"><span class="text-ink-2">รวมก่อนภาษี (VAT และหัก ณ ที่จ่าย Odoo คิดให้)</span><span class="text-xl font-bold tabular-nums" id="d-total"></span></div>
        <button class="cl-btn cl-btn--primary justify-self-start" type="submit">สร้างใบร่าง</button>
      </form>
    </div>`;

  const fo = $("#from-order");
  if (orders.length) fo.onsubmit = async (e) => {
    e.preventDefault();
    const so = orders.find((o) => o.id === Number(fo.so.value)), method = fo.method.value, amount = Number(fo.amount.value || 0);
    const label = { delivered: "ส่วนที่เหลือทั้งหมด", percentage: `เงินดาวน์ ${num.format(amount)}%`, fixed: `เงินดาวน์ ${baht.format(amount)}` }[method];
    const sure = await confirmBox({ title: `สร้างใบแจ้งหนี้ร่างจาก ${so.name}?`, text: "ได้ใบร่างก่อน ยังไม่มีเลขที่ ตรวจแล้วกด ออกใบแจ้งหนี้ ในหน้าถัดไป",
      facts: [["ลูกค้า", so.partner_id[1]], ["ออกแบบ", label], ["วันที่", dmy(fo.date.value)]], ok: "สร้างใบร่าง" });
    if (!sure) return;
    try {
      const ctx = { context: { active_model: "sale.order", active_ids: [so.id], active_id: so.id } };
      const [before] = await searchRead("sale.order", [["id", "=", so.id]], ["invoice_ids"]);
      const wid = await call("sale.advance.payment.inv", "create", [{ advance_payment_method: method, amount: method === "percentage" ? amount : 0, fixed_amount: method === "fixed" ? amount : 0 }], ctx);
      await call("sale.advance.payment.inv", "create_invoices", [[wid]], ctx);
      const [after] = await searchRead("sale.order", [["id", "=", so.id]], ["invoice_ids"]);
      const id = after.invoice_ids.find((i) => !before.invoice_ids.includes(i));
      if (!id) throw new Error("Odoo ไม่ได้สร้างใบใหม่");
      await call("account.move", "write", [[id], { invoice_date: fo.date.value }]);
      toast("สร้างใบร่างแล้ว");
      location.hash = `#money/${id}`;
    } catch (err) { fo.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };

  const fd = $("#direct"), lines = $("#d-lines");
  const total = () => {
    let t = 0;
    lines.querySelectorAll("[data-line]").forEach((l) => { t += Number(l.querySelector("[name=qty]").value || 0) * Number(l.querySelector("[name=price]").value || 0) * (1 - Number(l.querySelector("[name=disc]").value || 0) / 100); });
    $("#d-total").textContent = baht.format(t);
  };
  $("#d-add").onclick = () => { lines.insertAdjacentHTML("beforeend", line()); total(); };
  lines.addEventListener("click", (e) => { if (e.target.closest("[data-remove]") && lines.children.length > 1) { e.target.closest("[data-line]").remove(); total(); } });
  lines.addEventListener("change", (e) => {
    if (e.target.name !== "product") return;
    const o = e.target.selectedOptions[0];
    e.target.closest("[data-line]").querySelector("[name=price]").value = o.dataset.price || 0;
    total();
  });
  lines.addEventListener("input", total);
  total();
  fd.onsubmit = async (e) => {
    e.preventDefault();
    const rows = [...lines.querySelectorAll("[data-line]")].map((l) => ({
      product: Number(l.querySelector("[name=product]").value) || false, name: l.querySelector("[name=desc]").value.trim() || l.querySelector("[name=product]").selectedOptions[0].dataset.name || "",
      qty: Number(l.querySelector("[name=qty]").value || 0), price: Number(l.querySelector("[name=price]").value || 0), disc: Number(l.querySelector("[name=disc]").value || 0) }));
    if (rows.some((r) => !r.name)) { fd.insertAdjacentHTML("afterbegin", errorBox(new Error("ทุกรายการต้องมีสินค้าหรือรายละเอียด"))); return; }
    const sure = await confirmBox({ title: "สร้างใบแจ้งหนี้ร่าง?", text: "ได้ใบร่างก่อน ยังไม่มีเลขที่ Odoo คิด VAT 7% และหัก ณ ที่จ่ายตามลูกค้าให้",
      facts: [["ลูกค้า", fd.cust.selectedOptions[0].text], ["วันที่", dmy(fd.date.value)], ...(fd.acc.value ? [["ลงบัญชี", dmy(fd.acc.value)]] : []),
        ["รายการ", rows.map((r) => `${r.name} × ${num.format(r.qty)}`).join(", ")], ["รวมก่อนภาษี", $("#d-total").textContent]], ok: "สร้างใบร่าง" });
    if (!sure) return;
    try {
      const vals = { move_type: "out_invoice", partner_id: Number(fd.cust.value), invoice_date: fd.date.value,
        invoice_line_ids: rows.map((r) => [0, 0, { ...(r.product ? { product_id: r.product } : {}), name: r.name, quantity: r.qty, price_unit: r.price, discount: r.disc }]) };
      if (fd.term.value) vals.invoice_payment_term_id = Number(fd.term.value);
      const id = await call("account.move", "create", [vals]);
      if (fd.acc.value) await call("account.move", "write", [[id], { date: fd.acc.value }]);
      toast("สร้างใบร่างแล้ว");
      location.hash = `#money/${id}`;
    } catch (err) { fd.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
}

async function pageMoneyOne(id) {
  const [m] = await searchRead("account.move", [["id", "=", id]], [...INV_FIELDS, "reconciled_payment_ids", "matched_payment_ids", "narration", "journal_id"]);
  if (!m) throw new Error("ไม่พบใบนี้");
  const [lines, journals] = await Promise.all([
    searchRead("account.move.line", [["move_id", "=", id], ["display_type", "in", ["product", "line_section", "line_note"]]], ["name", "product_id", "quantity", "price_unit", "discount", "tax_ids", "price_subtotal", "display_type"], { order: "sequence, id" }),
    searchRead("account.journal", [["type", "in", ["bank", "cash"]]], ["name"]),
  ]);
  const taxIds = [...new Set(lines.flatMap((l) => l.tax_ids))];
  const payIds = [...new Set([...(m.reconciled_payment_ids || []), ...(m.matched_payment_ids || [])])];
  const [taxes, tinv, pays, photos] = await Promise.all([
    taxIds.length ? searchRead("account.tax", [["id", "in", taxIds]], ["name"]) : [],
    m.l10n_th_tax_invoice_ids.length ? searchRead("l10n_th.tax.invoice", [["id", "in", m.l10n_th_tax_invoice_ids]], ["tax_invoice_number", "date", "total_amount", "vat_amount", "state"]) : [],
    payIds.length ? searchRead("account.payment", [["id", "in", payIds]], ["name", "date", "amount", "withholding_amount", "journal_id", "state", "memo"]) : [],
    photoBlock("account.move", id, "เอกสารแนบ", "สลิปโอนเงิน หนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ) ที่ลูกค้าส่งมา หรือใบสั่งซื้อของลูกค้า"),
  ]);
  const tname = Object.fromEntries(taxes.map((t) => [t.id, t.name]));
  const st = invStatus(m), w = wht(m), canPay = m.state === "posted" && m.move_type === "out_invoice" && ["not_paid", "partial"].includes(m.payment_state);
  const refund = m.move_type === "out_refund";
  const fact = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  view.innerHTML = pageHead(`${refund ? "ใบลดหนี้" : "ใบแจ้งหนี้"} ${esc(m.name || "ร่าง")}`, `${esc(m.partner_id?.[1] || "")} · ${chip(INV_STATUS, st)}`,
    `<div class="flex flex-wrap gap-2"><a class="cl-btn cl-btn--ghost cl-btn--sm" href="#money">← ใบแจ้งหนี้ทั้งหมด</a>
      ${m.state === "posted" ? pdf("account.report_invoice", id, refund ? "พิมพ์ใบลดหนี้" : "พิมพ์ใบแจ้งหนี้") : ""}
      ${tinv.map((t) => pdf("l10n_th.report_tax_invoice", t.id, "ใบกำกับภาษี " + esc(t.tax_invoice_number))).join("")}
      ${odooLink("action-account.action_move_out_invoice_type/" + id)}</div>`) + `
    <div class="grid items-start gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <div class="grid gap-6">
        <section class="cl-card grid gap-4">
          <dl class="cl-dialog__facts">
            ${fact("วันที่", dmy(m.invoice_date))}${fact("ลงบัญชี", dmy(m.date) + (m.date?.slice(0, 4) !== m.invoice_date?.slice(0, 4) ? " (คนละปีกับวันที่ใบ)" : ""))}
            ${fact("ครบกำหนด", dmy(m.invoice_date_due))}${fact("เงื่อนไขชำระ", esc(m.invoice_payment_term_id?.[1] || "-"))}
            ${fact("อ้างอิง", esc(m.ref || "-"))}${m.invoice_origin ? fact("ออเดอร์", esc(m.invoice_origin)) : ""}
            ${m.reversed_entry_id ? fact("ลดหนี้ของ", `<a href="#money/${m.reversed_entry_id[0]}">${esc(m.reversed_entry_id[1])}</a>`) : ""}
            ${m.reversal_move_ids.length ? fact("ใบลดหนี้", m.reversal_move_ids.map((r) => `<a href="#money/${r}">#${r}</a>`).join(", ")) : ""}
            ${tinv.length ? fact("ใบกำกับภาษี", tinv.map((t) => `${esc(t.tax_invoice_number)} (${dmy(t.date)})`).join(", ")) : ""}
          </dl>
          <div class="cl-table-wrap"><table class="cl-table">
            <thead><tr><th scope="col">รายการ</th><th scope="col" class="cl-num">จำนวน</th><th scope="col" class="cl-num">ราคา</th><th scope="col" class="cl-num">ลด</th><th scope="col">ภาษี</th><th scope="col" class="cl-num">รวม</th></tr></thead>
            <tbody>${lines.map((l) => l.display_type !== "product" ? `<tr><td colspan="6" class="font-semibold">${esc(l.name)}</td></tr>` : `<tr>
              <td>${esc(l.name || l.product_id?.[1] || "")}</td><td class="cl-num">${num.format(l.quantity)}</td><td class="cl-num">${money.format(l.price_unit)}</td>
              <td class="cl-num">${l.discount ? num.format(l.discount) + "%" : "-"}</td><td class="text-xs">${l.tax_ids.map((t) => `<span class="block whitespace-nowrap">${esc(tname[t])}</span>`).join("")}</td><td class="cl-num">${money.format(l.price_subtotal)}</td></tr>`).join("")}</tbody></table></div>
          <dl class="ml-auto grid w-full max-w-[340px] grid-cols-[1fr_auto] gap-x-6 gap-y-1 tabular-nums">
            <dt class="text-ink-2">รวมก่อนภาษี</dt><dd class="text-right">${money.format(m.amount_untaxed)}</dd>
            <dt class="text-ink-2">VAT 7%</dt><dd class="text-right">${money.format(m.amount_tax)}</dd>
            <dt class="font-bold">ยอดรวม</dt><dd class="text-right font-bold">${baht.format(m.amount_total)}</dd>
            ${w ? `<dt class="text-ink-2">หัก ณ ที่จ่าย (ตอนรับเงิน)</dt><dd class="text-right">−${money.format(w)}</dd><dt class="text-ink-2">รับจริงโดยประมาณ</dt><dd class="text-right">${money.format(m.amount_total - w)}</dd>` : ""}
            ${m.state === "posted" && !refund ? `<dt class="text-ink-2">ค้างรับ</dt><dd class="text-right font-semibold">${money.format(m.amount_residual)}</dd>` : ""}
          </dl>
          <div class="flex flex-wrap gap-2 border-t border-line pt-4">
            ${m.state === "draft" ? `<button class="cl-btn cl-btn--primary" type="button" data-inv="post">${refund ? "ออกใบลดหนี้" : "ออกใบแจ้งหนี้ (ให้เลขที่)"}</button><button class="cl-btn cl-btn--ghost" type="button" data-inv="cancel">ยกเลิกร่าง</button>` : ""}
            ${m.state === "cancel" ? `<button class="cl-btn cl-btn--secondary" type="button" data-inv="draft">กลับเป็นร่าง</button>` : ""}
            ${m.state === "posted" && m.payment_state === "not_paid" ? `<button class="cl-btn cl-btn--ghost" type="button" data-inv="draft">แก้ไข (กลับเป็นร่าง)</button>` : ""}
            ${m.state === "posted" && !refund && m.payment_state === "not_paid" ? `<span class="flex flex-wrap gap-2"><input class="cl-input w-auto" id="void-reason" placeholder="เหตุผลที่ยกเลิก" aria-label="เหตุผลที่ยกเลิก"><button class="cl-btn cl-btn--ghost" type="button" data-inv="void">ยกเลิกด้วยใบลดหนี้</button></span>` : ""}
            ${!refund ? `<button class="cl-btn cl-btn--ghost" type="button" data-inv="copy">ทำสำเนาเป็นร่างใหม่</button>` : ""}
          </div>
        </section>
        ${photos}
      </div>
      <div class="grid gap-6">
        ${canPay ? `<form id="pay-form" class="cl-card grid gap-3">
          <h2 class="text-lg font-bold">รับเงิน</h2>
          <p class="text-sm text-ink-3">Odoo ออกใบรับเงิน จับคู่กับใบนี้ และหัก ณ ที่จ่ายตามภาษีในรายการ${w ? ` (${money.format(w)} บาทถ้ารับเต็ม)` : ""}</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="cl-field"><label class="cl-label" for="p-date">วันที่รับ</label><input class="cl-input" id="p-date" name="date" type="date" value="${todayISO()}" required></div>
            <div class="cl-field"><label class="cl-label" for="p-jr">รับเข้า</label><select class="cl-select" id="p-jr" name="journal">${journals.map((j) => `<option value="${j.id}">${esc(j.name)}</option>`).join("")}</select></div>
          </div>
          <div class="cl-field"><label class="cl-label" for="p-amt">ยอดที่ตัดหนี้ (ก่อนหัก ณ ที่จ่าย)</label><input class="cl-input" id="p-amt" name="amount" type="number" min="0.01" step="0.01" value="${m.amount_residual.toFixed(2)}" required>
            <span class="text-xs text-ink-3">น้อยกว่ายอดค้าง = รับบางส่วน ส่วนที่เหลือยังค้างรับ</span></div>
          <div class="cl-field"><label class="cl-label" for="p-memo">บันทึก</label><input class="cl-input" id="p-memo" name="memo" value="${esc(m.name)}"></div>
          <button class="cl-btn cl-btn--primary justify-self-start" type="submit">รับเงิน</button>
        </form>` : ""}
        <section class="cl-card grid gap-3">
          <h2 class="text-lg font-bold">การรับเงิน</h2>
          ${pays.length ? `<ul>${pays.map((p) => `<li class="grid gap-1 border-b border-line py-3 last:border-b-0">
            <div class="flex flex-wrap items-center justify-between gap-2"><span class="cl-mono">${esc(p.name)}</span><span class="font-bold tabular-nums">${baht.format(p.amount - (p.withholding_amount || 0))}</span></div>
            <span class="text-sm text-ink-2">${dmy(p.date)} · ${esc(p.journal_id?.[1] || "")}${p.withholding_amount ? ` · ตัดหนี้ ${money.format(p.amount)} หัก ณ ที่จ่าย ${money.format(p.withholding_amount)}` : ""}</span>
            <div class="flex flex-wrap gap-2">${pdf("account.report_payment_receipt", p.id, "ใบเสร็จรับเงิน")}</div></li>`).join("")}</ul>`
            : `<p class="text-sm text-ink-2">${m.state === "posted" ? "ยังไม่ได้รับเงิน" : "ออกใบก่อนจึงรับเงินได้"}</p>`}
        </section>
      </div>
    </div>`;

  view.querySelectorAll("[data-inv]").forEach((b) => b.addEventListener("click", async () => {
    const act = b.dataset.inv, facts = [["เลขที่", m.name || "ร่าง"], ["ลูกค้า", m.partner_id?.[1] || "-"], ["ยอดรวม", baht.format(m.amount_total)]];
    let reason = "";
    const box = {
      post: { title: refund ? "ออกใบลดหนี้นี้?" : "ออกใบแจ้งหนี้นี้?", text: "Odoo ให้เลขที่ตามลำดับ ลงบัญชี และออกใบกำกับภาษี หลังจากนี้ใบนี้จะไม่ถูกลบ แก้ได้ด้วยการกลับเป็นร่างถ้ายังไม่ได้รับเงิน", ok: refund ? "ออกใบลดหนี้" : "ออกใบแจ้งหนี้" },
      cancel: { title: "ยกเลิกใบร่างนี้?", text: "ใบร่างจะเป็นสถานะยกเลิก ยังกลับมาเป็นร่างได้", ok: "ยกเลิกร่าง" },
      draft: { title: "กลับเป็นร่าง?", text: "ใบจะกลับไปแก้ไขได้ เลขที่เดิมยังอยู่กับใบนี้", ok: "กลับเป็นร่าง" },
      void: { title: "ยกเลิกใบนี้ด้วยใบลดหนี้?", text: "Odoo ออกใบลดหนี้เต็มจำนวนและจับคู่กับใบนี้ ใบเดิมยังอยู่ ไม่ถูกลบ", ok: "ออกใบลดหนี้" },
      copy: { title: "ทำสำเนาเป็นใบร่างใหม่?", text: "ได้ใบร่างใหม่ที่มีรายการเหมือนกัน วันที่และเลขที่ตั้งใหม่ตอนออกใบ", ok: "ทำสำเนา" },
    }[act];
    if (act === "void") {
      reason = (view.querySelector("#void-reason")?.value || "").trim();
      facts.push(["เหตุผล", reason || "ยกเลิกใบแจ้งหนี้"]);
    }
    if (!(await confirmBox({ ...box, facts }))) return;
    b.setAttribute("aria-busy", "true");
    try {
      if (act === "post") await call("account.move", "action_post", [[id]]);
      if (act === "cancel") await call("account.move", "button_cancel", [[id]]);
      if (act === "draft") await call("account.move", "button_draft", [[id]]);
      if (act === "copy") { const nid = await call("account.move", "copy", [[id]]); toast("ทำสำเนาแล้ว"); location.hash = `#money/${nid}`; return; }
      if (act === "void") {
        const ctx = { context: { active_model: "account.move", active_ids: [id] } };
        const wid = await call("account.move.reversal", "create", [{ reason: reason || "ยกเลิกใบแจ้งหนี้", date: todayISO(), journal_id: m.journal_id[0], move_ids: [[6, 0, [id]]] }], ctx);
        const res = await call("account.move.reversal", "refund_moves", [[wid]], ctx);
        const rid = res?.res_id;
        if (rid) await call("account.move", "action_post", [[rid]]);
        toast("ออกใบลดหนี้แล้ว");
        if (rid) { location.hash = `#money/${rid}`; return; }
      }
      toast("เรียบร้อย");
      route();
    } catch (err) { b.removeAttribute("aria-busy"); view.insertAdjacentHTML("afterbegin", errorBox(err)); }
  }));

  const pf = $("#pay-form");
  if (pf) pf.onsubmit = async (e) => {
    e.preventDefault();
    const ctx = { context: { active_model: "account.move", active_ids: [id] } };
    try {
      const amount = Number(pf.amount.value);
      const vals = { payment_date: pf.date.value, journal_id: Number(pf.journal.value), communication: pf.memo.value.trim() || m.name };
      if (Math.abs(amount - m.amount_residual) > 0.005) Object.assign(vals, { amount, payment_difference_handling: "open" });
      const wid = await call("account.payment.register", "create", [vals], ctx);
      const [r] = await call("account.payment.register", "read", [[wid], ["amount", "withholding_net_amount", "withhold", "display_withholding"]], ctx);
      const net = r.display_withholding && r.withholding_net_amount ? r.withholding_net_amount : r.amount;
      const sure = await confirmBox({ title: `รับเงินใบ ${m.name}?`, text: "Odoo ออกใบรับเงิน ลงบัญชี และจับคู่กับใบแจ้งหนี้ ยกเลิกได้ใน Odoo เท่านั้น",
        facts: [["ลูกค้า", m.partner_id?.[1] || "-"], ["ตัดหนี้", baht.format(r.amount)], ["หัก ณ ที่จ่าย", baht.format(r.amount - net)], ["รับเข้าจริง", baht.format(net)],
          ["วันที่", dmy(pf.date.value)], ["รับเข้า", pf.journal.selectedOptions[0].text]], ok: "รับเงิน" });
      if (!sure) return;
      await call("account.payment.register", "action_create_payments", [[wid]], ctx);
      toast("รับเงินแล้ว");
      route();
    } catch (err) { pf.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
}

async function pageMoneyPay() {
  const [pays, open] = await Promise.all([
    searchRead("account.payment", [["partner_type", "=", "customer"], ["payment_type", "=", "inbound"]], ["name", "date", "partner_id", "amount", "withholding_amount", "journal_id", "state", "reconciled_invoice_ids", "memo"], { order: "date desc, id desc", limit: 200 }),
    searchRead("account.move", [["move_type", "=", "out_invoice"], ["state", "=", "posted"], ["payment_state", "in", ["not_paid", "partial"]]], INV_FIELDS, { order: "invoice_date_due" }),
  ]);
  const files = pays.length ? await searchRead("ir.attachment", [["res_model", "=", "account.payment"], ["res_id", "in", pays.map((p) => p.id)]], ["res_id"]) : [];
  const n = {}; files.forEach((f) => (n[f.res_id] = (n[f.res_id] || 0) + 1));
  view.innerHTML = pageHead("รับเงิน", "ใบรับเงินทุกใบจับคู่กับใบแจ้งหนี้ หัก ณ ที่จ่ายถูกเก็บไว้ในใบรับเงิน พิมพ์ใบเสร็จได้จากแต่ละใบ", odooLink("action-account.action_account_payments")) + `
    <section class="mb-8"><h2 class="mb-3 text-xl font-bold">รอรับเงิน</h2>
      ${open.length ? `<ul class="cl-card grid p-0">${open.map((m) => `<li class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3 last:border-b-0">
        <span><a class="cl-mono" href="#money/${m.id}">${esc(m.name)}</a><span class="block text-sm text-ink-2">${esc(m.partner_id?.[1])} · ครบกำหนด ${dmy(m.invoice_date_due)}</span></span>
        <span class="flex items-center gap-3">${chip(INV_STATUS, invStatus(m))}<span class="font-bold tabular-nums">${baht.format(m.amount_residual)}</span><a class="cl-btn cl-btn--secondary cl-btn--sm" href="#money/${m.id}">รับเงิน</a></span></li>`).join("")}</ul>`
        : `<div class="cl-card text-ink-2">ไม่มีใบค้างรับ</div>`}</section>
    <section><h2 class="mb-3 text-xl font-bold">รับเงินแล้ว</h2>
      ${pays.length ? `<div class="cl-table-wrap"><table class="cl-table">
        <thead><tr><th scope="col">ใบรับเงิน</th><th scope="col">ลูกค้า</th><th scope="col">วันที่</th><th scope="col" class="cl-num">ตัดหนี้</th><th scope="col" class="cl-num">หัก ณ ที่จ่าย</th><th scope="col" class="cl-num">รับจริง</th><th scope="col"><span class="sr-only">พิมพ์</span></th></tr></thead>
        <tbody>${pays.map((p) => `<tr><td><span class="cl-mono">${esc(p.name)}</span><span class="block text-xs text-ink-3">${esc(p.memo || "")}${n[p.id] ? ` · ${n[p.id]} ไฟล์แนบ` : ""}</span></td>
          <td>${esc(p.partner_id?.[1] || "-")}</td><td class="whitespace-nowrap">${dmy(p.date)}</td><td class="cl-num">${money.format(p.amount)}</td>
          <td class="cl-num">${p.withholding_amount ? money.format(p.withholding_amount) : "-"}</td><td class="cl-num font-semibold">${money.format(p.amount - (p.withholding_amount || 0))}</td>
          <td class="text-right">${pdf("account.report_payment_receipt", p.id, "ใบเสร็จ")}</td></tr>`).join("")}</tbody></table></div>`
        : `<div class="cl-card text-ink-2">ยังไม่มีการรับเงิน</div>`}</section>`;
}

// money in one year, counted once: income on the invoice's accounting date (so "income next year" lands in its year),
// withholding on the payment date. Credit notes subtract.
async function yearData(year) {
  const [moves, pays] = await Promise.all([
    searchRead("account.move", [["move_type", "in", ["out_invoice", "out_refund", "in_invoice", "in_refund"]], ["state", "=", "posted"], ["date", ">=", `${year}-01-01`], ["date", "<=", `${year}-12-31`]],
      ["move_type", "date", "partner_id", "amount_untaxed_signed", "amount_tax_signed", "amount_total_signed", "amount_residual_signed"]),
    searchRead("account.payment", [["partner_type", "=", "customer"], ["state", "!=", "canceled"], ["date", ">=", `${year}-01-01`], ["date", "<=", `${year}-12-31`]], ["date", "partner_id", "amount", "withholding_amount", "payment_type"]),
  ]);
  return { sales: moves.filter((m) => m.move_type.startsWith("out_")), costs: moves.filter((m) => m.move_type.startsWith("in_")), pays: pays.filter((p) => p.payment_type === "inbound") };
}
async function yearsAvailable() {
  const rows = await searchRead("account.move", [["state", "=", "posted"], ["move_type", "in", ["out_invoice", "out_refund"]]], ["date"]);
  const ys = new Set(rows.map((r) => r.date.slice(0, 4))); ys.add(todayISO().slice(0, 4));
  return [...ys].sort().reverse();
}
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const yearPicker = (years, year) => `<div class="cl-field"><label class="cl-label" for="y-pick">ปี</label><select class="cl-select" id="y-pick">${years.map((y) => `<option ${y === year ? "selected" : ""}>${y}</option>`).join("")}</select></div>`;
const moneyYear = () => sessionStorage.getItem("pb-year") || todayISO().slice(0, 4);
function bindYear() { $("#y-pick").onchange = (e) => { sessionStorage.setItem("pb-year", e.target.value); route(); }; }

async function pageMoneySummary() {
  const years = await yearsAvailable(), year = years.includes(moneyYear()) ? moneyYear() : years[0];
  const { sales, pays } = await yearData(year);
  const month = Array.from({ length: 12 }, () => ({ rev: 0, vat: 0, total: 0, got: 0, wht: 0 }));
  const cust = {};
  for (const m of sales) {
    const k = Number(m.date.slice(5, 7)) - 1, c = (cust[m.partner_id?.[1] || "-"] ||= { rev: 0, vat: 0, due: 0, wht: 0, got: 0 });
    month[k].rev += m.amount_untaxed_signed; month[k].vat += m.amount_tax_signed; month[k].total += m.amount_total_signed;
    c.rev += m.amount_untaxed_signed; c.vat += m.amount_tax_signed; c.due += m.amount_residual_signed;
  }
  for (const p of pays) {
    const k = Number(p.date.slice(5, 7)) - 1, c = (cust[p.partner_id?.[1] || "-"] ||= { rev: 0, vat: 0, due: 0, wht: 0, got: 0 });
    month[k].got += p.amount - (p.withholding_amount || 0); month[k].wht += p.withholding_amount || 0;
    c.got += p.amount - (p.withholding_amount || 0); c.wht += p.withholding_amount || 0;
  }
  const T = month.reduce((a, r) => ({ rev: a.rev + r.rev, vat: a.vat + r.vat, total: a.total + r.total, got: a.got + r.got, wht: a.wht + r.wht }), { rev: 0, vat: 0, total: 0, got: 0, wht: 0 });
  const cell = (v) => `<td class="cl-num">${v ? money.format(v) : "-"}</td>`;
  view.innerHTML = pageHead(`สรุปรายได้ ${year}`, "รายได้นับครั้งเดียวตามวันที่ลงบัญชีของใบแจ้งหนี้ (ใบลดหนี้หักออก) เงินที่รับและหัก ณ ที่จ่ายนับตามวันที่รับ", yearPicker(years, year)) + `
    <div class="mb-6 grid grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))] gap-4">
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">รายได้ก่อน VAT</span><span class="cl-kpi__value">${baht.format(T.rev)}</span></div>
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">VAT ขาย</span><span class="cl-kpi__value">${baht.format(T.vat)}</span></div>
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">รับเงินเข้าจริง</span><span class="cl-kpi__value">${baht.format(T.got)}</span></div>
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">ถูกหัก ณ ที่จ่าย</span><span class="cl-kpi__value">${baht.format(T.wht)}</span><span class="cl-kpi__delta">เครดิตภาษีตอนยื่น ภ.ง.ด.50</span></div>
    </div>
    <h2 class="mb-3 text-xl font-bold">รายเดือน</h2>
    <div class="cl-table-wrap mb-8"><table class="cl-table"><thead><tr><th scope="col">เดือน</th><th scope="col" class="cl-num">รายได้ก่อน VAT</th><th scope="col" class="cl-num">VAT</th><th scope="col" class="cl-num">รวมตามใบ</th><th scope="col" class="cl-num">รับจริง</th><th scope="col" class="cl-num">หัก ณ ที่จ่าย</th></tr></thead>
      <tbody>${month.map((r, i) => `<tr><td>${MONTHS[i]}</td>${cell(r.rev)}${cell(r.vat)}${cell(r.total)}${cell(r.got)}${cell(r.wht)}</tr>`).join("")}
      <tr class="font-bold"><td>รวม</td>${cell(T.rev)}${cell(T.vat)}${cell(T.total)}${cell(T.got)}${cell(T.wht)}</tr></tbody></table></div>
    <h2 class="mb-3 text-xl font-bold">รายลูกค้า</h2>
    <div class="cl-table-wrap"><table class="cl-table"><thead><tr><th scope="col">ลูกค้า</th><th scope="col" class="cl-num">รายได้ก่อน VAT</th><th scope="col" class="cl-num">VAT</th><th scope="col" class="cl-num">รับจริง</th><th scope="col" class="cl-num">หัก ณ ที่จ่าย</th><th scope="col" class="cl-num">ยังค้าง</th></tr></thead>
      <tbody>${Object.entries(cust).sort((a, b) => b[1].rev - a[1].rev).map(([n, c]) => `<tr><td>${esc(n)}</td>${cell(c.rev)}${cell(c.vat)}${cell(c.got)}${cell(c.wht)}${cell(c.due)}</tr>`).join("") || `<tr><td colspan="6" class="text-ink-2">ไม่มีรายการในปีนี้</td></tr>`}</tbody></table></div>`;
  bindYear();
}

// Thai corporate income tax for an SME (paid-up capital up to 5 M and revenue up to 30 M a year):
// 0% on the first 300,000 of net profit, 15% up to 3,000,000, 20% above. Others pay 20% flat.
function citSME(profit) {
  const p = Math.max(0, profit);
  return Math.max(0, Math.min(p, 3e6) - 3e5) * 0.15 + Math.max(0, p - 3e6) * 0.2;
}
async function pageMoneyTax() {
  const years = await yearsAvailable(), year = years.includes(moneyYear()) ? moneyYear() : years[0];
  const { sales, costs, pays } = await yearData(year);
  const s = (a, f) => a.reduce((t, r) => t + r[f], 0);
  const rev = s(sales, "amount_untaxed_signed"), cost = -s(costs, "amount_untaxed_signed"), profit = rev - cost;
  const wht = pays.reduce((t, p) => t + (p.withholding_amount || 0), 0);
  const sme = citSME(profit), flat = Math.max(0, profit) * 0.2;
  const vatm = Array.from({ length: 12 }, () => ({ out: 0, inp: 0 }));
  sales.forEach((m) => (vatm[Number(m.date.slice(5, 7)) - 1].out += m.amount_tax_signed));
  costs.forEach((m) => (vatm[Number(m.date.slice(5, 7)) - 1].inp += -m.amount_tax_signed));
  const row = (k, v, strong) => `<dt class="${strong ? "font-bold" : "text-ink-2"}">${k}</dt><dd class="text-right tabular-nums ${strong ? "font-bold" : ""}">${baht.format(v)}</dd>`;
  view.innerHTML = pageHead(`ภาษี ${year}`, "ประมาณการจากเอกสารที่ออกแล้วใน Odoo เพื่อวางแผน ไม่ใช่แบบยื่นภาษี ตัวเลขจริงให้ผู้ทำบัญชีตรวจ", yearPicker(years, year)) + `
    <div class="grid items-start gap-6 lg:grid-cols-2">
      <section class="cl-card grid gap-4"><h2 class="text-lg font-bold">ภาษีเงินได้นิติบุคคล (ประมาณ)</h2>
        <dl class="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2">
          ${row("รายได้ (ก่อน VAT)", rev)}${row("ค่าใช้จ่ายจากบิลซื้อ (ก่อน VAT)", cost)}${row("กำไรสุทธิโดยประมาณ", profit, true)}
          ${row("ภาษีแบบ SME (0% / 15% / 20%)", sme)}${row("ภาษีแบบอัตราเดียว 20%", flat)}
          ${row("หักภาษีที่ถูกหัก ณ ที่จ่ายแล้ว", -wht)}${row("ต้องจ่ายเพิ่มโดยประมาณ (SME)", Math.max(0, sme - wht), true)}
        </dl>
        <p class="text-sm text-ink-3">SME = ทุนชำระไม่เกิน 5 ล้าน และรายได้ไม่เกิน 30 ล้านบาทต่อปี: กำไร 300,000 บาทแรกยกเว้น ถึง 3 ล้านเสีย 15% ส่วนเกินเสีย 20% ค่าใช้จ่ายที่ไม่มีบิลใน Odoo ไม่ได้นับ</p>
        ${wht > sme ? `<div class="cl-alert"><svg class="cl-icon" aria-hidden="true"><use href="#i-info"/></svg><div><strong>ถูกหักไว้มากกว่าภาษีที่ประมาณ</strong>ขอคืนได้ประมาณ ${baht.format(wht - sme)}</div></div>` : ""}
      </section>
      <section class="cl-card grid gap-3"><h2 class="text-lg font-bold">ภาษีมูลค่าเพิ่ม รายเดือน (ภ.พ.30)</h2>
        <div class="cl-table-wrap"><table class="cl-table"><thead><tr><th scope="col">เดือน</th><th scope="col" class="cl-num">ภาษีขาย</th><th scope="col" class="cl-num">ภาษีซื้อ</th><th scope="col" class="cl-num">ต้องชำระ</th></tr></thead>
          <tbody>${vatm.map((v, i) => (v.out || v.inp) ? `<tr><td>${MONTHS[i]}</td><td class="cl-num">${money.format(v.out)}</td><td class="cl-num">${money.format(v.inp)}</td><td class="cl-num font-semibold">${money.format(v.out - v.inp)}</td></tr>` : "").join("") || `<tr><td colspan="4" class="text-ink-2">ไม่มีรายการในปีนี้</td></tr>`}</tbody></table></div>
        <p class="text-sm text-ink-3">ติดลบ = ภาษีซื้อมากกว่าภาษีขาย ยกไปเดือนถัดไปหรือขอคืน</p>
      </section>
    </div>`;
  bindYear();
}

async function pageMoneyCustomers() {
  const [rows, whts, terms] = await Promise.all([
    searchRead("res.partner", [["customer_rank", ">", 0]], ["name", "ref", "vat", "email", "phone", "pb_wht_tax_id", "property_payment_term_id", "credit", "l10n_th_branch_name"], { order: "name" }),
    searchRead("account.tax", [["is_withholding_tax", "=", true], ["type_tax_use", "=", "sale"]], ["name"], { order: "amount" }),
    searchRead("account.payment.term", [], ["name"], { order: "sequence, id" }),
  ]);
  view.innerHTML = pageHead("ลูกค้า", "ชื่อย่อ เลขผู้เสียภาษี หัก ณ ที่จ่ายที่ใช้ประจำ และเงื่อนไขชำระ ใบแจ้งหนี้ใหม่ใช้ค่าพวกนี้เอง", `<button class="cl-btn cl-btn--primary" type="button" data-cust-edit="0"><svg class="cl-icon" aria-hidden="true"><use href="#i-plus"/></svg>ลูกค้าใหม่</button>`) + `
    <form id="cust-form" class="cl-card mb-6 grid gap-3" hidden>
      <h2 class="text-lg font-bold" id="cf-title"></h2>
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="cl-field"><label class="cl-label" for="cf-name">ชื่อ</label><input class="cl-input" id="cf-name" name="name" required></div>
        <div class="cl-field"><label class="cl-label" for="cf-ref">ชื่อย่อ</label><input class="cl-input" id="cf-ref" name="ref"></div>
        <div class="cl-field"><label class="cl-label" for="cf-vat">เลขประจำตัวผู้เสียภาษี</label><input class="cl-input cl-mono" id="cf-vat" name="vat" inputmode="numeric" maxlength="13"></div>
        <div class="cl-field"><label class="cl-label" for="cf-branch">สาขา</label><input class="cl-input" id="cf-branch" name="branch" placeholder="สำนักงานใหญ่ หรือ 00001"></div>
        <div class="cl-field"><label class="cl-label" for="cf-wht">หัก ณ ที่จ่ายประจำ (งานบริการ)</label><select class="cl-select" id="cf-wht" name="wht"><option value="">ไม่หัก</option>${whts.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select></div>
        <div class="cl-field"><label class="cl-label" for="cf-term">เงื่อนไขชำระ</label><select class="cl-select" id="cf-term" name="term"><option value="">ไม่กำหนด</option>${terms.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select></div>
        <div class="cl-field"><label class="cl-label" for="cf-email">อีเมล</label><input class="cl-input" id="cf-email" name="email" type="email"></div>
        <div class="cl-field"><label class="cl-label" for="cf-phone">โทร</label><input class="cl-input" id="cf-phone" name="phone"></div>
      </div>
      <div class="flex gap-2"><button class="cl-btn cl-btn--primary" type="submit">บันทึก</button><button class="cl-btn cl-btn--ghost" type="button" id="cf-close">ปิด</button></div>
    </form>
    <div class="cl-table-wrap"><table class="cl-table"><thead><tr><th scope="col">ลูกค้า</th><th scope="col">เลขผู้เสียภาษี</th><th scope="col">หัก ณ ที่จ่าย</th><th scope="col">เงื่อนไขชำระ</th><th scope="col" class="cl-num">ค้างรับ</th><th scope="col"><span class="sr-only">แก้</span></th></tr></thead>
      <tbody>${rows.map((p) => `<tr><td>${esc(p.name)}${p.ref ? `<span class="block text-xs text-ink-3">${esc(p.ref)}</span>` : ""}</td>
        <td class="cl-mono">${esc(p.vat || "-")}</td><td>${esc(p.pb_wht_tax_id?.[1] || "-")}</td><td>${esc(p.property_payment_term_id?.[1] || "-")}</td>
        <td class="cl-num">${p.credit ? money.format(p.credit) : "-"}</td><td class="text-right"><button class="cl-btn cl-btn--ghost cl-btn--sm" type="button" data-cust-edit="${p.id}">แก้ไข</button></td></tr>`).join("")}</tbody></table></div>`;
  const f = $("#cust-form");
  let editing = 0;
  view.querySelectorAll("[data-cust-edit]").forEach((b) => b.addEventListener("click", () => {
    editing = Number(b.dataset.custEdit);
    const p = rows.find((r) => r.id === editing) || {};
    $("#cf-title").textContent = editing ? `แก้ไข ${p.name}` : "ลูกค้าใหม่";
    f.name.value = p.name || ""; f.ref.value = p.ref || ""; f.vat.value = p.vat || ""; f.branch.value = p.l10n_th_branch_name || "";
    f.wht.value = p.pb_wht_tax_id?.[0] || ""; f.term.value = p.property_payment_term_id?.[0] || ""; f.email.value = p.email || ""; f.phone.value = p.phone || "";
    f.hidden = false; f.name.focus();
  }));
  $("#cf-close").onclick = () => (f.hidden = true);
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (f.vat.value && !/^\d{13}$/.test(f.vat.value.trim())) { f.insertAdjacentHTML("afterbegin", errorBox(new Error("เลขผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก"))); return; }
    const vals = { name: f.name.value.trim(), ref: f.ref.value.trim() || false, vat: f.vat.value.trim() || false, l10n_th_branch_name: f.branch.value.trim() || false,
      pb_wht_tax_id: Number(f.wht.value) || false, property_payment_term_id: Number(f.term.value) || false, email: f.email.value.trim() || false, phone: f.phone.value.trim() || false };
    const sure = await confirmBox({ title: editing ? `บันทึกการแก้ไข ${vals.name}?` : `เพิ่มลูกค้า ${vals.name}?`, text: "ใบแจ้งหนี้ที่ออกไปแล้วไม่เปลี่ยน ค่าใหม่ใช้กับใบถัดไป",
      facts: [["ชื่อย่อ", vals.ref || "-"], ["เลขผู้เสียภาษี", vals.vat || "-"], ["หัก ณ ที่จ่าย", f.wht.selectedOptions[0].text], ["เงื่อนไขชำระ", f.term.selectedOptions[0].text]], ok: "บันทึก" });
    if (!sure) return;
    try {
      if (editing) await call("res.partner", "write", [[editing], vals]);
      else await call("res.partner", "create", [{ ...vals, is_company: true, customer_rank: 1 }]);
      toast("บันทึกลูกค้าแล้ว");
      route();
    } catch (err) { f.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
}

async function pageMoneyCompany() {
  const co = session.user_companies?.current_company;
  const [[c], journals] = await Promise.all([
    searchRead("res.company", [["id", "=", co]], ["name", "vat", "street", "street2", "city", "zip", "phone", "email", "l10n_th_is_vat_registered", "partner_id", "currency_id"]),
    searchRead("account.journal", [["type", "in", ["sale", "bank", "cash"]]], ["name", "code", "type"]),
  ]);
  const banks = await searchRead("res.partner.bank", [["partner_id", "=", c.partner_id[0]]], ["bank_name", "account_number", "holder_name"]).catch(() => []);
  const fact = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  view.innerHTML = pageHead("บริษัท", "ผู้ออกเอกสาร: ชื่อ ที่อยู่ เลขผู้เสียภาษี และบัญชีธนาคารที่พิมพ์บนใบแจ้งหนี้ แก้ได้ใน Odoo โดยผู้ดูแล", odooLink("settings")) + `
    <div class="grid items-start gap-6 lg:grid-cols-2">
      <section class="cl-card grid gap-3"><h2 class="text-lg font-bold">${esc(c.name)}</h2>
        <dl class="cl-dialog__facts">${fact("เลขผู้เสียภาษี", `<span class="cl-mono">${esc(c.vat || "-")}</span>`)}
          ${fact("จด VAT", c.l10n_th_is_vat_registered ? "จดแล้ว: ออกใบกำกับภาษีทุกครั้งที่ออกใบแจ้งหนี้" : "ยังไม่จด")}
          ${fact("ที่อยู่", esc([c.street, c.street2, c.city, c.zip].filter(Boolean).join(" ") || "-"))}${fact("โทร", esc(c.phone || "-"))}${fact("อีเมล", esc(c.email || "-"))}${fact("สกุลเงิน", esc(c.currency_id?.[1] || ""))}</dl>
      </section>
      <section class="cl-card grid gap-3"><h2 class="text-lg font-bold">บัญชีรับเงิน</h2>
        ${banks.length ? `<ul>${banks.map((b) => `<li class="border-b border-line py-2 last:border-b-0"><span class="font-semibold">${esc(b.bank_name || "")}</span> <span class="cl-mono">${esc(b.account_number)}</span><span class="block text-sm text-ink-3">${esc(b.holder_name || "")}</span></li>`).join("")}</ul>` : `<p class="text-sm text-ink-2">ยังไม่มีบัญชีธนาคาร</p>`}
        <h3 class="mt-2 font-bold">สมุดรายวัน</h3>
        <ul class="text-sm">${journals.map((j) => `<li class="flex justify-between border-b border-line py-1.5 last:border-b-0"><span>${esc(j.name)}</span><span class="cl-mono text-ink-3">${esc(j.code)}</span></li>`).join("")}</ul>
        <p class="text-sm text-ink-3">เลขที่เอกสารมาจากลำดับของแต่ละสมุด เช่น INV/2026/00001 ออกตอนกดออกใบ ร่างไม่มีเลข จึงไม่มีเลขโดด</p>
      </section>
    </div>`;
}

// a certified copy of an ID card for a receipt (Ledger Loom's ใบรับเงิน): the picture never leaves the browser
// until the person attaches it; the watermark says what it may be used for, and "สำเนาถูกต้อง" with the date sits under it.
async function pageMoneyCopy() {
  const pays = await searchRead("account.payment", [["partner_type", "=", "customer"]], ["name", "partner_id", "date"], { order: "id desc", limit: 50 });
  view.innerHTML = pageHead("สำเนาบัตรรับรอง", "ทำสำเนาบัตรประชาชนพร้อมลายน้ำ คำว่า สำเนาถูกต้อง และวันที่ แล้วแนบกับใบรับเงิน รูปอยู่ในเครื่องจนกว่าจะกดแนบ") + `
    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <form id="copy-form" class="cl-card grid gap-3">
        <div class="cl-field"><label class="cl-label" for="c-file">รูปบัตร</label><input class="cl-input" id="c-file" name="file" type="file" accept="image/*" required></div>
        <div class="cl-field"><label class="cl-label" for="c-wm">ลายน้ำ</label><input class="cl-input" id="c-wm" name="wm" value="ใช้สำหรับรับเงินเท่านั้น"></div>
        <div class="cl-field"><label class="cl-label" for="c-date">วันที่</label><input class="cl-input" id="c-date" name="date" type="date" value="${todayISO()}"></div>
        <div class="cl-field"><label class="cl-label" for="c-pay">แนบกับใบรับเงิน</label><select class="cl-select" id="c-pay" name="pay">${pays.map((p) => `<option value="${p.id}">${esc(p.name)} · ${esc(p.partner_id?.[1] || "")}</option>`).join("")}</select></div>
        <div class="flex flex-wrap gap-2"><button class="cl-btn cl-btn--primary" type="submit" ${pays.length ? "" : "disabled"}>แนบกับใบรับเงิน</button><button class="cl-btn cl-btn--secondary" type="button" id="c-save">บันทึกลงเครื่อง</button></div>
      </form>
      <section class="cl-card grid place-items-center"><canvas id="c-canvas" class="w-full max-w-[640px] rounded-control border border-line" width="1200" height="1500" aria-label="ตัวอย่างสำเนา"></canvas></section>
    </div>`;
  const f = $("#copy-form"), cv = $("#c-canvas"), g = cv.getContext("2d");
  let img = null;
  const draw = () => {
    const ink = "#222"; // the copy is paper: dark ink on white in either theme
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
    const bx = 150, by = 120, bw = 900, bh = 570;
    if (img) { const k = Math.min(bw / img.width, bh / img.height), w = img.width * k, h = img.height * k; g.drawImage(img, bx + (bw - w) / 2, by + (bh - h) / 2, w, h); }
    else { g.strokeStyle = "#999"; g.setLineDash([12, 8]); g.strokeRect(bx, by, bw, bh); g.setLineDash([]); g.fillStyle = "#777"; g.font = "36px sans-serif"; g.textAlign = "center"; g.fillText("เลือกรูปบัตร", bx + bw / 2, by + bh / 2); }
    // watermark across the card, between two lines below it, so it cannot be cropped off both
    const wm = `# ${f.wm.value.trim()} #`;
    g.save(); g.globalAlpha = 0.35; g.fillStyle = "#1070C0"; g.font = "bold 54px sans-serif"; g.textAlign = "center";
    g.translate(bx + bw / 2, by + bh / 2); g.rotate(-0.35); g.fillText(wm, 0, 0); g.restore();
    g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(200, 800); g.lineTo(1000, 800); g.moveTo(200, 880); g.lineTo(1000, 880); g.stroke();
    g.fillStyle = ink; g.textAlign = "center"; g.font = "40px sans-serif"; g.fillText(wm, 600, 855);
    g.font = "bold 48px sans-serif"; g.fillText("สำเนาถูกต้อง", 820, 990);
    g.font = "38px sans-serif"; g.fillText(f.date.value ? new Date(f.date.value + "T00:00:00").toLocaleDateString("th-TH", { day: "2-digit", month: "2-digit", year: "numeric" }) : "", 820, 1070);
  };
  f.file.onchange = async () => { img = f.file.files[0] ? await createImageBitmap(f.file.files[0]) : null; draw(); };
  f.addEventListener("input", draw);
  draw();
  const blob = () => new Promise((r) => cv.toBlob(r, "image/jpeg", 0.85));
  $("#c-save").onclick = async () => {
    if (!img) return f.insertAdjacentHTML("afterbegin", errorBox(new Error("เลือกรูปบัตรก่อน")));
    const a = document.createElement("a"); a.href = URL.createObjectURL(await blob()); a.download = `สำเนาบัตร-${f.date.value}.jpg`; a.click();
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const sure = await confirmBox({ title: "แนบสำเนาบัตรกับใบรับเงิน?", text: "รูปสำเนาที่มีลายน้ำจะเก็บใน Odoo ติดกับใบรับเงินนี้ คนที่เห็นใบรับเงินจะเห็นรูป",
      facts: [["ใบรับเงิน", f.pay.selectedOptions[0].text], ["ลายน้ำ", f.wm.value], ["วันที่", dmy(f.date.value)]], ok: "แนบ" });
    if (!sure) return;
    try {
      const b = await blob();
      const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(b); });
      await call("ir.attachment", "create", [{ name: `สำเนาบัตรรับรอง-${f.date.value}.jpg`, raw: b64, mimetype: "image/jpeg", res_model: "account.payment", res_id: Number(f.pay.value) }]);
      toast("แนบสำเนาแล้ว");
      location.hash = "#money/pay";
    } catch (err) { f.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
}

// ---------- routing ----------
const routes = { home: pageHome, sales: pageSales, "sales/new": pageNewQuote, ship: pageShip, "ship/:id": pageShipOne,
  stock: pageStock, buy: pageBuy, "buy/:id": pageBuyOne, approve: pageApprove, log: pageLog,
  money: pageMoney, "money/new": pageMoneyNew, "money/:id": pageMoneyOne, "money/pay": pageMoneyPay, "money/summary": pageMoneySummary,
  "money/tax": pageMoneyTax, "money/customers": pageMoneyCustomers, "money/company": pageMoneyCompany, "money/copy": pageMoneyCopy };
async function route() {
  const key = location.hash.slice(1) || "home";
  const [top, arg] = key.split("/");
  const page = routes[key] || (/^\d+$/.test(arg || "") && routes[top + "/:id"] ? () => routes[top + "/:id"](Number(arg)) : pageHome);
  view.innerHTML = loading();
  syncSubnav();
  try {
    await page();
    refreshBadge();
  } catch (err) {
    if (err.expired) return showLogin();
    view.innerHTML = errorBox(err);
  }
  view.focus({ preventScroll: true });
}

async function refreshBadge() {
  try {
    const n = (await call("sale.order", "search_count", [[["state", "in", ["draft", "sent"]]]]))
      + (await call("purchase.order", "search_count", [[["state", "in", ["draft", "sent", "to approve"]]]]));
    document.querySelectorAll("[data-approve-count]").forEach((b) => { b.textContent = n; b.hidden = !n; });
  } catch { /* the badge is a nicety */ }
}

// ---------- session ----------
function showLogin(message) {
  $("#app").hidden = true;
  $("#login").hidden = false;
  const box = $("#login-error");
  box.hidden = !message;
  box.textContent = message || "";
  $("#l-login").focus();
}
function showApp() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  document.querySelectorAll("[data-user]").forEach((el) => (el.textContent = session.name));
  document.querySelectorAll("[data-logout]").forEach((b) => (b.hidden = false));
  const co = session.user_companies?.current_company;
  const coName = session.user_companies?.allowed_companies?.[co]?.name || "";
  document.querySelectorAll("[data-company]").forEach((el) => (el.textContent = coName));
  loadOracle().then(route);
}

$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  btn.setAttribute("aria-busy", "true");
  try {
    await rpc("/web/session/authenticate", { db: config.db, login: e.target.login.value.trim(), password: e.target.password.value });
    session = await rpc("/web/session/get_session_info");
    e.target.password.value = "";
    showApp();
  } catch (err) {
    showLogin(/access denied|wrong login|credentials/i.test(err.message) ? "อีเมลหรือรหัสผ่านไม่ถูกต้อง" : err.message);
  } finally { btn.removeAttribute("aria-busy"); }
});
document.querySelectorAll("[data-logout]").forEach((b) => b.addEventListener("click", async () => {
  if (!(await confirmBox({ title: "ออกจากระบบ?", facts: [["บัญชี", session?.name || "-"]], ok: "ออกจากระบบ" }))) return;
  try { await rpc("/web/session/destroy"); } catch { /* already gone */ }
  session = null;
  showLogin();
}));
window.addEventListener("hashchange", () => session && route());

// the box serves kit.config.json ({"db": "<odoo database>", "demo": {"login", "password"}});
// it is not in the repo. "demo" is the public try-it account, shown on the login page.
config = await fetch("kit.config.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
if (config.demo?.login && config.demo?.password) {
  $("[data-demo-login]").textContent = config.demo.login;
  $("[data-demo-password]").textContent = config.demo.password;
  $("#demo-box").hidden = false;
  $("#demo-go").addEventListener("click", () => {
    $("#l-login").value = config.demo.login;
    $("#l-pass").value = config.demo.password;
    $("#login-form").requestSubmit($("#login-form").querySelector('[type="submit"]'));
  });
}
try {
  session = await rpc("/web/session/get_session_info");
  if (!session?.uid) throw new Error("no session");
  showApp();
} catch {
  showLogin();
}
```

### `cat-lab-ltd/ui-kit/src/catlab.css` (481 บรรทัด)

```css
/* Phone Booth Cider Bar x Laris Labs Limited UI kit (v3 of the Cat Lab kit): a Tailwind CSS v4 theme
   plus a few component classes. Colours match Phone Booth's Odoo app: white ground, crimson, graphite.
   The mascot stays the Cat Lab Siamese, so its sapphire eyes are the accent and its lab flask's
   teal is success. Every text pair passes WCAG AA (DESIGN.md).

   Use it one of three ways (DESIGN.md has the details):
   1. Bundle, no build on your side: <link rel="stylesheet" href="dist/kit.css">
   2. Your own Tailwind v4 build:     import "tailwindcss", then this file (src/kit.css shows how)
   3. Prototype on the Tailwind CDN:   starter-cdn.html carries this file inline.

   Never write the at-rule names import or source in this file, not even in a comment: the
   CDN compiler adds Tailwind itself only when the text it reads has no "@" + "import" in it
   anywhere, and build.sh refuses a theme that has one.
   Dark theme: <html data-theme="dark">. The dark: variant follows that attribute. */

@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

/* Only brand colours exist: Tailwind's default palette is switched off, so bg-blue-500
   and friends produce nothing. `static` keeps every token as a CSS variable even when no
   utility uses it, so plain CSS and scripts can read var(--color-...) too. */
@theme static {
  --color-*: initial;
  --color-white: #FFFFFF;
  --color-black: #000000;

  /* palette: Phone Booth Cider Bar, as its Odoo app wears it (crimson mark #B7162D, crimson
     #F66B71 on dark, graphite #0E0F12), plus the Cat Lab cat: seal-brown mask, sapphire eyes, flask teal */
  --color-seal-950: #160C0A;
  --color-seal-900: #24130F;
  --color-seal-800: #2E1914;
  --color-seal-700: #43251C;
  --color-seal-600: #583228;
  --color-seal-500: #6E4436;
  --color-seal-400: #8B6253;
  --color-crimson-900: #5C0B18;
  --color-crimson-800: #941424;
  --color-crimson-700: #B7162D;
  --color-crimson-500: #E0414B;
  --color-crimson-400: #F66B71;
  --color-crimson-300: #FBA9AD;
  --color-crimson-100: #FBE7EA;
  --color-graphite-950: #0E0F12;
  --color-graphite-900: #181A1D;
  --color-graphite-800: #202328;
  --color-graphite-700: #33363D;
  --color-graphite-500: #5E6068;
  --color-graphite-400: #8A8A92;
  --color-graphite-100: #F5F5F6;
  --color-sapphire-300: #6CC2FA;
  --color-sapphire-400: #28A8F8;
  --color-sapphire-600: #1070C0;
  --color-sapphire-700: #0B5A9C;
  --color-teal-300: #3FD1B0;
  --color-teal-500: #0A9F84;
  --color-teal-700: #05634F;

  /* roles, light theme; [data-theme="dark"] below swaps them */
  --color-page: #FFFFFF;
  --color-surface: #FFFFFF;
  --color-surface-2: #F5F5F6;
  --color-surface-3: #ECECEE;
  --color-line: #E2E2E5;
  --color-line-strong: #8A8A92;
  --color-ink: #0E0F12;
  --color-ink-2: #44464D;
  --color-ink-3: #5E6068;
  --color-link: #0B5A9C;
  --color-primary: #B7162D;
  --color-primary-hover: #941424;
  --color-on-primary: #FFFFFF;
  --color-accent: #1070C0;
  --color-accent-hover: #0B5A9C;
  --color-on-accent: #FFFFFF;
  --color-focus: #1070C0;
  --color-success: #17703A;
  --color-warning: #8A5300;
  --color-danger: #B23A00;
  --color-on-danger: #FFFFFF;

  /* soft pairs for chips and alerts: bg-*-soft with text-*-ink */
  --color-neutral-soft: #F0F0F2;
  --color-neutral-ink: #2E3036;
  --color-primary-soft: #FBE7EA;
  --color-primary-ink: #941424;
  --color-accent-soft: #E4F1FB;
  --color-accent-ink: #0B5A9C;
  --color-success-soft: #E0F4E6;
  --color-success-ink: #145F31;
  --color-warning-soft: #FBEBD3;
  --color-warning-ink: #7A4800;
  --color-danger-soft: #FDEAE0;
  --color-danger-ink: #953000;

  /* type: Thai stacks tone marks and vowels above and below the line, so lines are taller
     than Tailwind's defaults. The size scale itself is Tailwind's (xs 12 ... 5xl 48). */
  --font-sans: "IBM Plex Sans Thai", "IBM Plex Sans", "Sukhumvit Set", "Thonburi", "Noto Sans Thai", system-ui, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  --text-xs--line-height: 1.6;
  --text-sm--line-height: 1.65;
  --text-base--line-height: 1.65;
  --text-lg--line-height: 1.65;
  --text-xl--line-height: 1.45;
  --text-2xl--line-height: 1.35;
  --text-3xl--line-height: 1.3;
  --text-4xl--line-height: 1.25;
  --text-5xl--line-height: 1.2;

  /* shape: controls 10 px, cards 16 px (the app icon's curve) */
  --radius-control: 0.625rem;
  --radius-card: 1rem;

  /* shadows are tinted graphite */
  --shadow-xs: 0 1px 2px rgb(14 15 18 / 0.06);
  --shadow-sm: 0 1px 2px rgb(14 15 18 / 0.06), 0 2px 8px rgb(14 15 18 / 0.05);
  --shadow-md: 0 1px 2px rgb(14 15 18 / 0.06), 0 8px 24px rgb(14 15 18 / 0.08);
  --shadow-lg: 0 2px 4px rgb(14 15 18 / 0.08), 0 20px 48px rgb(14 15 18 / 0.14);
  --drop-shadow-brand: 0 18px 30px rgb(14 15 18 / 0.18);

  --ease-brand: cubic-bezier(0.2, 0.7, 0.2, 1);
}

@layer base {
  :root { color-scheme: light; }

  /* dark theme: same token names, new values. In the dark, depth comes from lighter
     surfaces and borders; the brown shadows fade into the page. */
  [data-theme="dark"] {
    color-scheme: dark;
    --color-page: #0E0F12;
    --color-surface: #181A1D;
    --color-surface-2: #202328;
    --color-surface-3: #2A2D33;
    --color-line: #33363D;
    --color-line-strong: #7D818B;
    --color-ink: #F4F4F5;
    --color-ink-2: #C9CBD1;
    --color-ink-3: #A2A5AE;
    --color-link: #6CC2FA;
    --color-primary: #F66B71;
    --color-primary-hover: #F88A8F;
    --color-on-primary: #0E0F12;
    --color-accent: #6CC2FA;
    --color-accent-hover: #8FD0FB;
    --color-on-accent: #0B1B2A;
    --color-focus: #6CC2FA;
    --color-success: #7CD591;
    --color-warning: #F2B657;
    --color-danger: #FF9A5C;
    --color-on-danger: #1F0D03;
    --color-neutral-soft: #23262B;
    --color-neutral-ink: #DADCE0;
    --color-primary-soft: #3A1218;
    --color-primary-ink: #FBA9AD;
    --color-accent-soft: #0F2A40;
    --color-accent-ink: #8FD0FB;
    --color-success-soft: #10301A;
    --color-success-ink: #8EE0A2;
    --color-warning-soft: #33240C;
    --color-warning-ink: #F5C77A;
    --color-danger-soft: #3A1E0E;
    --color-danger-ink: #FFB98E;
  }

  /* a bare `border` draws the brand line colour, not the text colour */
  *, ::after, ::before, ::backdrop, ::file-selector-button { border-color: var(--color-line, currentcolor); }

  body {
    background-color: var(--color-page);
    color: var(--color-ink);
    line-height: 1.65;
    -webkit-font-smoothing: antialiased;
  }
  h1, h2, h3, h4 { text-wrap: balance; }
  p { text-wrap: pretty; }
  /* a link with no classes looks like a link; give it classes and you style it yourself */
  a:not([class]) { color: var(--color-link); text-decoration: underline; text-underline-offset: 3px; }
  a:not([class]):hover { text-decoration-thickness: 2px; }
  code, kbd { font-family: var(--font-mono); font-size: 0.92em; }
  :focus-visible { outline: 3px solid var(--color-focus); outline-offset: 2px; }
  ::selection { background-color: var(--color-accent-soft); color: var(--color-ink); }

  @media (prefers-reduced-motion: reduce) {
    *, ::before, ::after {
      transition-duration: 0.01ms !important; animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important; scroll-behavior: auto !important;
    }
  }
}

/* Component classes, all prefixed cl-. They sit in the components layer, so a utility on
   the same element wins: <button class="cl-btn cl-btn--primary w-full">. */
@layer components {
  /* icons: <svg class="cl-icon"><use href="#i-search"/></svg> */
  .cl-icon {
    width: 1.25rem; height: 1.25rem; flex: none;
    fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round;
  }
  .cl-icon--sm { width: 1rem; height: 1rem; }

  /* buttons: one primary per screen; busy state is aria-busy="true" plus a cl-spinner */
  .cl-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
    min-height: 2.5rem; padding: 0 1rem;
    border: 1px solid transparent; border-radius: var(--radius-control);
    font-family: var(--font-sans); font-size: 0.875rem; font-weight: 600; line-height: 1;
    white-space: nowrap; text-decoration: none; cursor: pointer; user-select: none;
    transition-property: background-color, border-color, color, transform;
    transition-duration: 120ms; transition-timing-function: var(--ease-brand);
  }
  .cl-btn:active:not(:disabled) { transform: translateY(1px); }
  .cl-btn:disabled, .cl-btn[aria-disabled="true"] { opacity: 0.5; cursor: not-allowed; }
  .cl-btn--primary { background-color: var(--color-primary); color: var(--color-on-primary); }
  .cl-btn--primary:hover:not(:disabled) { background-color: var(--color-primary-hover); }
  .cl-btn--accent { background-color: var(--color-accent); color: var(--color-on-accent); }
  .cl-btn--accent:hover:not(:disabled) { background-color: var(--color-accent-hover); }
  .cl-btn--secondary { background-color: var(--color-surface); color: var(--color-ink); border-color: var(--color-line-strong); }
  .cl-btn--secondary:hover:not(:disabled) { background-color: var(--color-surface-2); }
  .cl-btn--ghost { background-color: transparent; color: var(--color-ink); }
  .cl-btn--ghost:hover:not(:disabled) { background-color: var(--color-surface-2); }
  .cl-btn--danger { background-color: var(--color-danger); color: var(--color-on-danger); }
  .cl-btn--danger:hover:not(:disabled) { filter: brightness(0.92); }
  .cl-btn--sm { min-height: 2rem; padding: 0 0.75rem; font-size: 0.75rem; border-radius: 0.375rem; }
  .cl-btn--lg { min-height: 3rem; padding: 0 1.5rem; font-size: 1rem; }
  .cl-btn--icon { padding: 0; width: 2.5rem; }
  .cl-btn--block { width: 100%; }
  /* touch screens: controls grow to 44 px */
  @media (pointer: coarse) {
    .cl-btn, .cl-btn--sm, .cl-input, .cl-select { min-height: 2.75rem; }
    .cl-btn--icon { width: 2.75rem; }
  }

  .cl-spinner {
    width: 1rem; height: 1rem; flex: none;
    border: 2px solid currentColor; border-right-color: transparent; border-radius: 9999px;
    animation: cl-spin 0.8s linear infinite;
  }
  @keyframes cl-spin { to { transform: rotate(360deg); } }

  /* form fields: an error sets aria-invalid="true" and says what is wrong and what is expected */
  .cl-field { display: grid; gap: 0.375rem; }
  .cl-label { font-size: 0.875rem; font-weight: 600; color: var(--color-ink); }
  .cl-help { font-size: 0.75rem; line-height: 1.5; color: var(--color-ink-3); }
  .cl-error { font-size: 0.75rem; line-height: 1.5; font-weight: 500; color: var(--color-danger-ink); }
  .cl-input, .cl-select, .cl-textarea {
    width: 100%; min-height: 2.5rem; padding: 0.5rem 0.75rem;
    background-color: var(--color-surface); color: var(--color-ink);
    border: 1px solid var(--color-line-strong); border-radius: var(--radius-control);
    font-family: var(--font-sans); font-size: 0.875rem; line-height: 1.5;
    outline: 2px solid transparent; outline-offset: 1px;
    transition-property: border-color; transition-duration: 120ms; transition-timing-function: var(--ease-brand);
  }
  .cl-input::placeholder, .cl-textarea::placeholder { color: var(--color-ink-3); }
  .cl-input:hover, .cl-select:hover, .cl-textarea:hover { border-color: var(--color-ink-3); }
  .cl-input:focus-visible, .cl-select:focus-visible, .cl-textarea:focus-visible {
    /* an outline, never a shadow: it shows at once and survives forced-colors mode */
    outline: 2px solid var(--color-focus); outline-offset: 1px; border-color: var(--color-focus);
  }
  .cl-input[aria-invalid="true"] { border-color: var(--color-danger); }
  .cl-input:disabled { background-color: var(--color-surface-2); color: var(--color-ink-3); cursor: not-allowed; }
  .cl-textarea { min-height: 6rem; resize: vertical; }
  .cl-select {
    appearance: none; padding-right: 2.25rem;
    background-image: linear-gradient(45deg, transparent 50%, var(--color-ink-2) 50%),
                      linear-gradient(135deg, var(--color-ink-2) 50%, transparent 50%);
    background-position: calc(100% - 18px) 55%, calc(100% - 13px) 55%;
    background-size: 5px 5px, 5px 5px; background-repeat: no-repeat;
  }
  .cl-search { position: relative; }
  .cl-search > .cl-icon {
    position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%);
    color: var(--color-ink-3); pointer-events: none;
  }
  .cl-search > .cl-input { padding-left: 2.5rem; }

  .cl-check { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.875rem; cursor: pointer; }
  .cl-check > input { width: 1.125rem; height: 1.125rem; margin: 0; accent-color: var(--color-primary); }

  /* the switch is a checkbox with role="switch" */
  .cl-switch { display: inline-flex; align-items: center; gap: 0.75rem; font-size: 0.875rem; cursor: pointer; }
  .cl-switch > input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .cl-switch__track {
    position: relative; width: 2.5rem; height: 1.5rem; flex: none;
    background-color: var(--color-surface-3); border: 1px solid var(--color-line-strong); border-radius: 9999px;
    transition-property: background-color, border-color; transition-duration: 200ms; transition-timing-function: var(--ease-brand);
  }
  .cl-switch__track::after {
    content: ""; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px;
    background-color: var(--color-surface); border-radius: 9999px; box-shadow: var(--shadow-xs);
    transition: transform 200ms var(--ease-brand);
  }
  .cl-switch > input:checked + .cl-switch__track { background-color: var(--color-success); border-color: var(--color-success); }
  .cl-switch > input:checked + .cl-switch__track::after { transform: translateX(16px); }
  .cl-switch > input:focus-visible + .cl-switch__track { outline: 3px solid var(--color-focus); outline-offset: 2px; }

  /* status chips: one per ERP state, always a word next to the colour */
  .cl-chip {
    display: inline-flex; align-items: center; gap: 0.375rem;
    height: 1.5rem; padding: 0 0.625rem; border-radius: 9999px;
    font-size: 0.75rem; font-weight: 600; line-height: 1; white-space: nowrap;
    background-color: var(--color-neutral-soft); color: var(--color-neutral-ink);
  }
  .cl-chip::before { content: ""; width: 7px; height: 7px; border-radius: 9999px; background-color: currentColor; }
  .cl-chip--icon::before { display: none; }
  .cl-chip--confirmed { background-color: var(--color-accent-soft); color: var(--color-accent-ink); }
  .cl-chip--done { background-color: var(--color-success-soft); color: var(--color-success-ink); }
  .cl-chip--cancel { background-color: var(--color-danger-soft); color: var(--color-danger-ink); }
  .cl-chip--person { background-color: var(--color-warning-soft); color: var(--color-warning-ink); }
  .cl-chip--ai { background-color: var(--color-primary-soft); color: var(--color-primary-ink); }
  .cl-badge {
    display: inline-grid; place-items: center; min-width: 1.25rem; height: 1.25rem; padding: 0 0.375rem;
    border-radius: 9999px; background-color: var(--color-danger); color: var(--color-on-danger);
    font-size: 11px; font-weight: 700; line-height: 1;
  }

  /* cards and numbers */
  .cl-card {
    background-color: var(--color-surface); border: 1px solid var(--color-line);
    border-radius: var(--radius-card); padding: 1.5rem; box-shadow: var(--shadow-xs);
  }
  .cl-kpi { display: grid; gap: 0.25rem; }
  .cl-kpi__label { font-size: 0.875rem; color: var(--color-ink-2); }
  .cl-kpi__value { font-size: 1.875rem; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; }
  .cl-kpi__delta { font-size: 0.75rem; font-weight: 600; color: var(--color-ink-3); }
  .cl-kpi__delta--up { color: var(--color-success-ink); }
  .cl-kpi__delta--down { color: var(--color-danger-ink); }

  /* tables: numbers right-aligned in tabular figures; scrolls sideways inside its frame */
  .cl-table-wrap {
    overflow-x: auto; background-color: var(--color-surface);
    border: 1px solid var(--color-line); border-radius: var(--radius-card);
  }
  .cl-table { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
  .cl-table th {
    text-align: left; font-weight: 600; color: var(--color-ink-2); white-space: nowrap;
    background-color: var(--color-surface-2); padding: 0.625rem 0.875rem; border-bottom: 1px solid var(--color-line);
  }
  /* cells keep one line and the frame scrolls sideways; add whitespace-normal to a cell that should wrap */
  .cl-table td { padding: 0.75rem 0.875rem; border-bottom: 1px solid var(--color-line); vertical-align: middle; white-space: nowrap; }
  .cl-table tbody tr:last-child td { border-bottom: 0; }
  .cl-table tbody tr:hover td { background-color: var(--color-surface-2); }
  .cl-table .cl-num { text-align: right; }
  .cl-num { font-variant-numeric: tabular-nums; }
  .cl-mono { font-family: var(--font-mono); font-size: 0.92em; }

  /* tabs: role="tablist" / "tab" / "tabpanel"; arrow keys move between tabs */
  .cl-tabs { display: flex; gap: 0.25rem; border-bottom: 1px solid var(--color-line); overflow-x: auto; }
  .cl-tab {
    padding: 0.625rem 0.875rem; margin-bottom: -1px; background: none; border: 0; border-bottom: 2px solid transparent;
    color: var(--color-ink-2); font-size: 0.875rem; font-weight: 600; line-height: 1.2; white-space: nowrap; cursor: pointer;
  }
  .cl-tab:hover { color: var(--color-ink); }
  .cl-tab[aria-selected="true"] { color: var(--color-ink); border-bottom-color: var(--color-primary); }

  /* alerts: icon, a bold first line, then the detail */
  .cl-alert {
    display: grid; grid-template-columns: 1.25rem 1fr; gap: 0.75rem; align-items: start;
    padding: 0.75rem 1rem; border-radius: var(--radius-control);
    font-size: 0.875rem; line-height: 1.55;
    background-color: var(--color-accent-soft); color: var(--color-accent-ink);
  }
  .cl-alert > .cl-icon { margin-top: 1px; }
  .cl-alert strong { display: block; }
  .cl-alert--success { background-color: var(--color-success-soft); color: var(--color-success-ink); }
  .cl-alert--warning { background-color: var(--color-warning-soft); color: var(--color-warning-ink); }
  .cl-alert--danger { background-color: var(--color-danger-soft); color: var(--color-danger-ink); }

  .cl-toast {
    position: fixed; left: 50%; bottom: 1.5rem; z-index: 50;
    transform: translate(-50%, 16px); opacity: 0; pointer-events: none;
    display: inline-flex; align-items: center; gap: 0.5rem;
    padding: 0.625rem 1rem; border-radius: 9999px;
    background-color: var(--color-ink); color: var(--color-page);
    font-size: 0.875rem; font-weight: 600; box-shadow: var(--shadow-lg);
    transition: opacity 200ms var(--ease-brand), transform 200ms var(--ease-brand);
  }
  .cl-toast[data-show="true"] { opacity: 1; transform: translate(-50%, 0); }

  /* people and agents: an AI agent is always marked as one, never with a person's initial */
  .cl-avatar {
    display: inline-grid; place-items: center; width: 2rem; height: 2rem; flex: none; border-radius: 9999px;
    background-color: var(--color-primary-soft); color: var(--color-primary-ink); font-size: 13px; font-weight: 700;
  }
  .cl-avatar--ai { background-color: var(--color-accent-soft); color: var(--color-accent-ink); }

  /* app chrome */
  .cl-appbar {
    display: flex; align-items: center; gap: 0.75rem;
    padding: 0.625rem 1rem; background-color: var(--color-surface); border-bottom: 1px solid var(--color-line);
  }
  .cl-appbar__brand {
    display: inline-flex; align-items: center; gap: 0.5rem;
    font-weight: 700; color: var(--color-ink); text-decoration: none;
  }
  .cl-appbar__brand > img { width: 1.75rem; height: 1.75rem; border-radius: 0.5rem; }
  .cl-bottomnav {
    display: grid; grid-auto-flow: column; grid-auto-columns: 1fr;
    background-color: var(--color-surface); border-top: 1px solid var(--color-line);
  }
  .cl-bottomnav > a {
    display: grid; justify-items: center; gap: 2px; padding: 0.5rem 0 0.625rem;
    font-size: 11px; font-weight: 600; color: var(--color-ink-3); text-decoration: none;
  }
  .cl-bottomnav > a[aria-current="page"] { color: var(--color-primary-ink); }

  /* the one top bar of every page (topbar.js): brand, the menu, then account things on the right.
     Exactly one menu item has aria-current="page": crimson, semibold, 2px underline. Resting items
     keep a transparent 2px underline so the row never jumps. On phones the menu scrolls sideways. */
  .cl-topbar {
    position: sticky; top: 0; z-index: 30;
    display: flex; align-items: center; gap: 0.75rem;
    padding: 0 clamp(12px, 3vw, 32px); min-height: 3.5rem;
    background-color: color-mix(in srgb, var(--color-page) 92%, transparent);
    backdrop-filter: blur(12px); border-bottom: 1px solid var(--color-line);
  }
  .cl-topbar__brand {
    display: flex; flex: none; align-items: center; gap: 0.5rem; font-size: 0.875rem; text-decoration: none;
  }
  .cl-topbar__brand > img { width: 2rem; height: 2rem; border-radius: 0.625rem; }
  .cl-topnav {
    position: relative; display: flex; flex: 1 1 auto; min-width: 0; align-self: stretch; gap: 0.25rem;
    overflow-x: auto; scrollbar-width: none; scroll-behavior: smooth;
  }
  .cl-topnav::-webkit-scrollbar { display: none; }
  .cl-topnav > a {
    display: inline-flex; flex: none; align-items: center; gap: 0.375rem; padding: 0 0.625rem;
    border-bottom: 2px solid transparent; border-top: 2px solid transparent;
    font-size: 0.875rem; font-weight: 500; white-space: nowrap; color: var(--color-ink-2); text-decoration: none;
  }
  .cl-topnav > a:hover { color: var(--color-ink); background-color: var(--color-surface-2); }
  .cl-topnav > a[aria-current="page"] {
    color: var(--color-primary-ink); font-weight: 700; border-bottom-color: var(--color-primary);
  }
  [data-theme="dark"] .cl-topnav > a[aria-current="page"] { color: var(--color-primary); }
  .cl-topbar__end { display: flex; flex: none; align-items: center; gap: 0.25rem; }
  .cl-topbar__user { padding-inline: 0.5rem; font-size: 0.8125rem; color: var(--color-ink-3); white-space: nowrap; }
  /* second row: parts of one page (the guide's sections), never mixed into the top bar */
  .cl-subnav {
    position: sticky; top: 3.5rem; z-index: 20; display: flex; gap: 0.25rem; overflow-x: auto; scrollbar-width: none;
    padding: 0 clamp(12px, 3vw, 32px); background-color: var(--color-surface-2); border-bottom: 1px solid var(--color-line);
  }
  .cl-subnav > a {
    flex: none; padding: 0.5rem 0.625rem; border-bottom: 2px solid transparent; font-size: 0.8125rem; font-weight: 500;
    white-space: nowrap; color: var(--color-ink-2); text-decoration: none;
  }
  .cl-subnav > a:hover { color: var(--color-ink); }
  .cl-subnav > a[aria-current="true"] { color: var(--color-ink); font-weight: 700; border-bottom-color: var(--color-ink); }

  /* the app's own confirm box (never window.confirm): a modal <dialog> with what will happen
     and two buttons; Esc or the backdrop cancels */
  .cl-dialog {
    width: min(440px, calc(100vw - 2rem)); margin: auto; padding: 0; border: 1px solid var(--color-line);
    border-radius: var(--radius-card); background-color: var(--color-surface); color: var(--color-ink);
    box-shadow: 0 24px 48px -12px rgb(14 15 18 / 0.35);
  }
  .cl-dialog::backdrop { background-color: rgb(14 15 18 / 0.5); }
  .cl-dialog__body { display: grid; gap: 0.75rem; padding: 1.5rem; }
  .cl-dialog__title { font-size: 1.25rem; font-weight: 700; }
  .cl-dialog__facts { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.25rem 1rem; font-size: 0.875rem; }
  .cl-dialog__facts > dt { color: var(--color-ink-3); }
  .cl-dialog__facts > dd { font-weight: 600; overflow-wrap: anywhere; }
  .cl-dialog__actions {
    display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.5rem; padding: 1rem 1.5rem;
    border-top: 1px solid var(--color-line); background-color: var(--color-surface-2);
    border-radius: 0 0 var(--radius-card) var(--radius-card);
  }

; the current page has aria-current="page" */
  .cl-navitem {
    display: flex; align-items: center; gap: 0.625rem; min-height: 2.5rem;
    border-radius: var(--radius-control); padding: 0.5rem 0.625rem;
    font-size: 0.875rem; font-weight: 600; color: var(--color-ink-2); text-decoration: none;
  }
  .cl-navitem:hover { background-color: var(--color-surface-2); color: var(--color-ink); }
  .cl-navitem[aria-current="page"] { background-color: var(--color-primary-soft); color: var(--color-primary-ink); }

  /* stock meter: style="--value: 40%", plus --low or --out */
  .cl-meter { height: 6px; border-radius: 9999px; background-color: var(--color-surface-3); overflow: hidden; }
  .cl-meter > span { display: block; height: 100%; width: var(--value, 50%); background-color: var(--color-success); border-radius: inherit; }
  .cl-meter--low > span { background-color: var(--color-warning); }
  .cl-meter--out > span { background-color: var(--color-danger); }
}
```

## ประตูหน้า: nginx

### `odoo20-sme-demo/ui.nginx.conf` (31 บรรทัด)

```nginx
# nginx for the optional ui service: the company's app and UI kit, plus Odoo on the same origin.
# Same origin means the app can log in to Odoo and keep Odoo's session cookie with no CORS.
# Odoo's own rules (record rules, groups, the AI fence) still decide what each call may do.
server {
  listen 80;
  server_name _;
  root /usr/share/nginx/html;
  index index.html;
  charset utf-8;
  client_max_body_size 20m;

  location ~ \.md$ { default_type text/plain; }
  location ~ \.webmanifest$ { default_type application/manifest+json; }
  location / { try_files $uri $uri/ =404; }

  # the database manager stays closed on this door too (list_db is off in odoo.conf as well);
  # ^~ makes this prefix win over the Odoo regex below
  location ^~ /web/database { return 404; }

  # Odoo: JSON-RPC session login and calls, the web client, its assets and images, and the
  # printed PDFs (/report/pdf/...), and the MCP door with its OAuth sign-in (pb_ai_native)
  location ~ ^/(web|odoo|json|report|mcp|oauth|\.well-known/oauth-[a-z-]+)(/|$) {
    proxy_pass http://odoo:<port>;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 300s;
    proxy_redirect off;
  }
}
```

## sme_demo: ร้านอาหารตัวอย่าง (อีกห้องทดลอง)

### `odoo20-sme-demo/addons/sme_demo/__init__.py` (3 บรรทัด)

```python
from . import models
from . import controllers
from .hooks import post_init
```

### `odoo20-sme-demo/addons/sme_demo/__manifest__.py` (14 บรรทัด)

```python
{
    "name": "SME Demo: ERP readiness",
    "summary": "A fictional two-branch restaurant that demonstrates what an ERP must keep consistent",
    "version": "20.0.1.1.0",
    "license": "LGPL-3",
    "author": "erp oracle (AI)",
    "depends": ["sale_management", "sale_stock", "mrp", "account", "rpc"],
    "data": [
        "security/groups.xml",
        "security/ir.access.csv",
    ],
    "post_init_hook": "post_init",
    "installable": True,
}
```

### `odoo20-sme-demo/addons/sme_demo/controllers/__init__.py` (2 บรรทัด)

```python
from . import api
from . import mcp
```

### `odoo20-sme-demo/addons/sme_demo/controllers/api.py` (31 บรรทัด)

```python
"""POST /demo/api/orders: the door another system uses to send an order.

Auth is an Odoo API key (Authorization: Bearer <key>), so every call runs as a
real user with that user's rights, and the AI fence applies to it.
"""
import json

from odoo import http
from odoo.exceptions import AccessError, UserError, ValidationError
from odoo.http import request


class SmeDemoApi(http.Controller):

    @http.route("/demo/api/orders", type="http", auth="bearer", bearer_scope="rpc", methods=["POST"], csrf=False)
    def create_order(self, **_kw):
        key = request.httprequest.headers.get("Idempotency-Key")
        try:
            payload = json.loads(request.httprequest.get_data() or b"{}")
        except ValueError:
            return request.make_json_response({"error": "body is not JSON"}, status=400)
        try:
            order, created = request.env["sale.order"].sme_create_order_idempotent(key, payload)
        except AccessError as e:
            return request.make_json_response({"error": str(e)}, status=403)
        except (UserError, ValidationError) as e:
            return request.make_json_response({"error": str(e)}, status=422)
        return request.make_json_response(
            {"order": order.name, "id": order.id, "state": order.state, "created": created},
            status=201 if created else 200,
        )
```

### `odoo20-sme-demo/addons/sme_demo/controllers/mcp.py` (26 บรรทัด)

```python
"""POST /mcp: the MCP door. Same API key as the REST route (scope rpc), same user rights."""
import json

from odoo import http
from odoo.http import request

from .. import mcp_core


class SmeDemoMcp(http.Controller):

    @http.route("/mcp", type="http", auth="bearer", bearer_scope="rpc", methods=["POST"], csrf=False)
    def mcp(self, **_kw):
        try:
            payload = json.loads(request.httprequest.get_data() or b"null")
        except ValueError:
            return request.make_json_response(
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}}, status=400)
        if isinstance(payload, list):
            out = [r for r in (mcp_core.handle(request.env, m) for m in payload) if r is not None]
            return request.make_json_response(out) if out else request.make_response("", status=202)
        if not isinstance(payload, dict):
            return request.make_json_response(
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "invalid request"}}, status=400)
        res = mcp_core.handle(request.env, payload)
        return request.make_json_response(res) if res is not None else request.make_response("", status=202)
```

### `odoo20-sme-demo/addons/sme_demo/hooks.py` (106 บรรทัด)

```python
"""Seed one fictional restaurant with two branches. Every name and number is made up."""
import logging
import os
from datetime import timedelta

from odoo import fields
from odoo.tools import config

_logger = logging.getLogger(__name__)

INGREDIENTS = [
    # code, name, uom xmlid, cost per uom, stock branch 1, stock branch 2
    ("ING-RICE", "ข้าวสาร", "uom.product_uom_kgm", 40.0, 50.0, 30.0),
    ("ING-PORK", "หมูสับ", "uom.product_uom_kgm", 180.0, 10.0, 6.0),
    ("ING-CHICKEN", "อกไก่", "uom.product_uom_kgm", 120.0, 10.0, 6.0),
    ("ING-BASIL", "ใบกะเพรา", "uom.product_uom_kgm", 120.0, 2.0, 1.0),
    ("ING-NOODLE", "เส้นใหญ่", "uom.product_uom_kgm", 50.0, 8.0, 5.0),
    ("ING-EGG", "ไข่ไก่", "uom.product_uom_unit", 4.0, 120.0, 60.0),
]
DISHES = [
    # code, name, price, recipe [(ingredient code, qty)]
    ("DISH-KAPRAO", "ข้าวกะเพราหมูสับไข่ดาว", 69.0,
     [("ING-RICE", 0.15), ("ING-PORK", 0.12), ("ING-BASIL", 0.02), ("ING-EGG", 1)]),
    ("DISH-SEEEW", "ผัดซีอิ๊วไก่", 65.0,
     [("ING-NOODLE", 0.20), ("ING-CHICKEN", 0.12), ("ING-EGG", 1)]),
]
CUSTOMERS = [
    ("WALKIN", "ลูกค้าหน้าร้าน (demo)"),
    ("CATER01", "บริษัท ตัวอย่างจัดเลี้ยง จำกัด (demo)"),
]


def _uom(env, xmlid):
    return env.ref(xmlid, raise_if_not_found=False) or env.ref("uom.product_uom_unit")


def _groups_field(env):
    return "group_ids" if "group_ids" in env["res.users"]._fields else "groups_id"


def _set_qty(env, product, location, qty):
    env["stock.quant"].with_context(inventory_mode=True).create({
        "product_id": product.id,
        "location_id": location.id,
        "inventory_quantity": qty,
    }).action_apply_inventory()


def post_init(env):
    company = env.company
    company.name = "ครัวตัวอย่าง (demo)"

    wh1 = env["stock.warehouse"].search([("company_id", "=", company.id)], limit=1)
    wh1.name = "สาขา 1 (demo)"
    wh2 = env["stock.warehouse"].create({"name": "สาขา 2 (demo)", "code": "BR2", "company_id": company.id})

    Product = env["product.product"]
    storable = {"type": "consu", "is_storable": True} if "is_storable" in Product._fields else {"type": "product"}
    ingredients = {}
    for code, name, uom_xmlid, cost, q1, q2 in INGREDIENTS:
        uom = _uom(env, uom_xmlid)
        p = Product.create(dict(storable, name=name, default_code=code, uom_id=uom.id,
                                standard_price=cost, sale_ok=False, purchase_ok=True))
        ingredients[code] = p
        _set_qty(env, p, wh1.lot_stock_id, q1)
        _set_qty(env, p, wh2.lot_stock_id, q2)

    for code, name, price, recipe in DISHES:
        dish = Product.create({"name": name, "default_code": code, "type": "consu",
                               "list_price": price, "sale_ok": True, "purchase_ok": False})
        env["mrp.bom"].create({
            "product_tmpl_id": dish.product_tmpl_id.id,
            "product_qty": 1,
            "type": "phantom",  # a kit: selling one dish takes its ingredients out of stock
            "bom_line_ids": [(0, 0, {"product_id": ingredients[c].id, "product_qty": q}) for c, q in recipe],
        })

    for ref, name in CUSTOMERS:
        env["res.partner"].create({"name": name, "ref": ref, "is_company": ref != "WALKIN"})

    gf = _groups_field(env)
    sales = env.ref("sales_team.group_sale_salesman")
    stock_user = env.ref("stock.group_stock_user")
    Users = env["res.users"].with_context(no_reset_password=True)
    Users.create({"name": "แคชเชียร์ (demo)", "login": "cashier@demo.test",
                  gf: [(4, sales.id), (4, stock_user.id)]})
    agent = Users.create({"name": "AI agent (demo)", "login": "ai.agent@demo.test",
                          gf: [(4, sales.id), (4, env.ref("sme_demo.group_ai_agent").id)]})

    # Odoo 20's onboarding tour crashes on first login (TourInteractive undefined): keep tours off.
    users = env["res.users"].with_context(active_test=False).search([])
    if "tour_enabled" in users._fields:
        users.write({"tour_enabled": False})

    # The agent signs in with an API key only. It expires in 90 days; nobody knows a password.
    # Odoo 20 matches the scope exactly: "rpc" is the scope of /json/2 and of our /demo/api route.
    try:
        key = env["res.users.apikeys"].with_user(agent)._generate(
            "rpc", "demo agent", fields.Datetime.now() + timedelta(days=90))
        path = os.path.join(config["data_dir"], "ai-agent.key")
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(key + "\n")
        _logger.info("sme_demo: AI agent API key written to %s", path)
    except Exception:  # the demo still works without the key; scripts/agent-key.sh can make one
        _logger.exception("sme_demo: could not create the AI agent API key")
```

### `odoo20-sme-demo/addons/sme_demo/mcp_core.py` (147 บรรทัด)

```python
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
```

### `odoo20-sme-demo/addons/sme_demo/models/__init__.py` (3 บรรทัด)

```python
from . import idempotency
from . import ai_fence
from . import mcp_call
```

### `odoo20-sme-demo/addons/sme_demo/models/ai_fence.py` (40 บรรทัด)

```python
"""Essay point 4: what an AI agent may do is a decision, not a capability.

An account in group_ai_agent may create and edit drafts. The steps that cannot
be undone quietly (confirming a sale, posting an invoice or payment, validating
a stock move) need a person. The fence sits on the model methods, so the web
client, JSON-RPC, the REST route and any future MCP all meet the same rule.
"""
from odoo import _, models
from odoo.exceptions import UserError

AI_GROUP = "sme_demo.group_ai_agent"


def _refuse_ai(env, step):
    if env.user.has_group(AI_GROUP):
        raise UserError(_("AI agent can only prepare drafts. %s needs a person.", step))


class SaleOrder(models.Model):
    _inherit = "sale.order"

    def action_confirm(self):
        _refuse_ai(self.env, _("Confirming a sale"))
        return super().action_confirm()


class AccountMove(models.Model):
    _inherit = "account.move"

    def action_post(self):
        _refuse_ai(self.env, _("Posting an accounting entry"))
        return super().action_post()


class StockPicking(models.Model):
    _inherit = "stock.picking"

    def button_validate(self):
        _refuse_ai(self.env, _("Validating a stock move"))
        return super().button_validate()
```

### `odoo20-sme-demo/addons/sme_demo/models/idempotency.py` (70 บรรทัด)

```python
"""Essay point 5: a retried request must not create a second order.

An outside system (a LINE bot, a web form, an AI agent) sends an order with an
Idempotency-Key header. The same key with the same body returns the first order.
The same key with a different body is refused, because that is a bug upstream,
not a retry.
"""
import hashlib
import json

from odoo import _, api, fields, models
from odoo.exceptions import ValidationError


class SmeIdempotency(models.Model):
    _name = "sme.idempotency"
    _description = "Idempotency key of an order sent by another system"

    key = fields.Char(required=True, index=True, readonly=True)
    request_hash = fields.Char(required=True, readonly=True)
    sale_order_id = fields.Many2one("sale.order", required=True, readonly=True, ondelete="restrict")

    if hasattr(models, "Constraint"):
        _key_unique = models.Constraint("UNIQUE(key)", "This idempotency key was already used.")
    else:
        _sql_constraints = [("key_unique", "UNIQUE(key)", "This idempotency key was already used.")]


class SaleOrder(models.Model):
    _inherit = "sale.order"

    @api.model
    def sme_create_order_idempotent(self, key, payload):
        """Create a draft sale order once per key. Returns (order, created)."""
        if not key or len(key) > 200:
            raise ValidationError(_("Idempotency-Key is required (at most 200 characters)."))
        canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
        request_hash = hashlib.sha256(canonical.encode()).hexdigest()

        # Two copies of one request can arrive at the same moment: serialise them on the key.
        self.env.cr.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [key])
        Idem = self.env["sme.idempotency"].sudo()
        seen = Idem.search([("key", "=", key)], limit=1)
        if seen:
            if seen.request_hash != request_hash:
                raise ValidationError(_("Idempotency-Key %s was already used for a different order.", key))
            return seen.sale_order_id, False

        partner = self.env["res.partner"].search([("ref", "=", payload.get("customer_ref"))], limit=1)
        if not partner:
            raise ValidationError(_("Unknown customer_ref: %s", payload.get("customer_ref")))
        lines = []
        for line in payload.get("lines") or []:
            product = self.env["product.product"].search([("default_code", "=", line.get("sku"))], limit=1)
            if not product:
                raise ValidationError(_("Unknown sku: %s", line.get("sku")))
            qty = float(line.get("qty") or 0)
            if qty <= 0:
                raise ValidationError(_("qty must be more than zero for %s", line.get("sku")))
            lines.append((0, 0, {"product_id": product.id, "product_uom_qty": qty}))
        if not lines:
            raise ValidationError(_("An order needs at least one line."))

        order = self.create({
            "partner_id": partner.id,
            "client_order_ref": payload.get("channel_ref") or key,
            "order_line": lines,
        })
        Idem.create({"key": key, "request_hash": request_hash, "sale_order_id": order.id})
        return order, True
```

### `odoo20-sme-demo/addons/sme_demo/models/mcp_call.py` (19 บรรทัด)

```python
"""Audit row for every MCP call: who, which tool, which arguments, ok or not, how long.

Rows are written by the server only (sudo). No group may write or delete them.
"""
from odoo import fields, models


class SmeMcpCall(models.Model):
    _name = "sme.mcp.call"
    _description = "MCP call (audit)"
    _order = "id desc"

    user_id = fields.Many2one("res.users", required=True, readonly=True, index=True)
    method = fields.Char(required=True, readonly=True)
    tool = fields.Char(readonly=True, index=True)
    arguments = fields.Text(readonly=True)
    ok = fields.Boolean(readonly=True)
    error = fields.Char(readonly=True)
    duration_ms = fields.Integer(readonly=True)
```

### `odoo20-sme-demo/addons/sme_demo/security/groups.xml` (7 บรรทัด)

```xml
<?xml version="1.0" encoding="utf-8"?>
<odoo>
    <!-- Marks an account as an AI agent. It grants nothing; the fences in models/ai_fence.py read it. -->
    <record id="group_ai_agent" model="res.groups">
        <field name="name">AI agent (drafts only)</field>
    </record>
</odoo>
```

### `odoo20-sme-demo/addons/sme_demo/security/ir.access.csv` (3 บรรทัด)

```text
id,name,model_id,group_id/id,operation,domain
access_sme_idempotency_user,sme.idempotency user,sme.idempotency,base.group_user,r,
access_sme_mcp_call_system,sme.mcp.call system,sme.mcp.call,base.group_system,r,
```

### `odoo20-sme-demo/addons/sme_demo/tests/__init__.py` (2 บรรทัด)

```python
from . import test_rules
from . import test_mcp
```

### `odoo20-sme-demo/addons/sme_demo/tests/test_mcp.py` (55 บรรทัด)

```python
"""The MCP door: read-only tools, real numbers, an audit row per call."""
import json

from odoo.tests import TransactionCase, tagged

from .. import mcp_core


@tagged("post_install", "-at_install", "sme_demo")
class TestMcp(TransactionCase):

    def _call(self, method, params=None, user=None):
        env = self.env(user=user) if user else self.env
        return mcp_core.handle(env, {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}})

    def test_lists_four_read_only_tools(self):
        tools = self._call("tools/list")["result"]["tools"]
        self.assertEqual({t["name"] for t in tools}, {"stock_by_branch", "sales_summary", "recipe_cost", "order_lookup"})
        self.assertTrue(all(t["annotations"]["readOnlyHint"] for t in tools))

    def test_recipe_cost_matches_the_recipe(self):
        res = self._call("tools/call", {"name": "recipe_cost", "arguments": {"dish_code": "DISH-KAPRAO"}})["result"]
        self.assertFalse(res["isError"], res["content"][0]["text"])
        data = json.loads(res["content"][0]["text"])
        # 0.15 kg rice x 40 + 0.12 kg pork x 180 + 0.02 kg basil x 120 + 1 egg x 4 = 34.0
        self.assertAlmostEqual(data["cost"], 34.0, places=2)
        self.assertEqual(data["price"], 69.0)

    def test_stock_tool_sees_both_branches_as_the_agent(self):
        agent = self.env["res.users"].search([("login", "=", "ai.agent@demo.test")], limit=1)
        res = self._call("tools/call", {"name": "stock_by_branch", "arguments": {"product_code": "ING-PORK"}}, user=agent)["result"]
        rows = json.loads(res["content"][0]["text"])
        self.assertEqual(len(rows), 2)

    def test_every_call_leaves_an_audit_row(self):
        Call = self.env["sme.mcp.call"]
        before = Call.search_count([])
        self._call("tools/call", {"name": "order_lookup", "arguments": {"name": "NOPE"}})
        self._call("tools/call", {"name": "no_such_tool"})
        rows = Call.search([], limit=2)
        self.assertEqual(Call.search_count([]), before + 2)
        self.assertEqual(set(rows.mapped("ok")), {False})

    def test_a_tool_cannot_leave_a_write_behind(self):
        """Even if a tool wrote, the savepoint rolls it back."""
        def sneaky(env, args):
            env["res.partner"].create({"name": "written by a tool"})
            return "done"
        mcp_core.TOOLS["sneaky"] = (sneaky, "test only", {})
        try:
            res = self._call("tools/call", {"name": "sneaky"})["result"]
        finally:
            del mcp_core.TOOLS["sneaky"]
        self.assertFalse(res["isError"])
        self.assertFalse(self.env["res.partner"].search([("name", "=", "written by a tool")]))
```

### `odoo20-sme-demo/addons/sme_demo/tests/test_rules.py` (96 บรรทัด)

```python
"""Each test is one sentence from the essay, made checkable.

Run: scripts/test.sh (also run by scripts/restore-drill.sh on the restored copy).
"""
from odoo.exceptions import UserError, ValidationError
from odoo.tests import TransactionCase, tagged


@tagged("post_install", "-at_install", "sme_demo")
class TestEssayRules(TransactionCase):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        P = cls.env["product.product"]
        cls.kaprao = P.search([("default_code", "=", "DISH-KAPRAO")], limit=1)
        cls.pork = P.search([("default_code", "=", "ING-PORK")], limit=1)
        cls.egg = P.search([("default_code", "=", "ING-EGG")], limit=1)
        cls.basil = P.search([("default_code", "=", "ING-BASIL")], limit=1)
        cls.walkin = cls.env["res.partner"].search([("ref", "=", "WALKIN")], limit=1)
        cls.wh1 = cls.env["stock.warehouse"].search([("code", "!=", "BR2")], limit=1)
        cls.wh2 = cls.env["stock.warehouse"].search([("code", "=", "BR2")], limit=1)
        cls.agent = cls.env["res.users"].search([("login", "=", "ai.agent@demo.test")], limit=1)

    def _qty(self, product, wh):
        return product.with_context(warehouse_id=wh.id).qty_available

    def _sell(self, qty, wh, env=None):
        env = env or self.env
        return env["sale.order"].create({
            "partner_id": self.walkin.id,
            "warehouse_id": wh.id,
            "order_line": [(0, 0, {"product_id": self.kaprao.id, "product_uom_qty": qty})],
        })

    def _deliver(self, order):
        for picking in order.picking_ids:
            for move in picking.move_ids:
                move.quantity = move.product_uom_qty
                if "picked" in move._fields:
                    move.picked = True
            picking.button_validate()

    def test_seed_is_there(self):
        """The demo data exists (a restore that lost it fails here, not silently)."""
        self.assertTrue(self.kaprao and self.pork and self.egg and self.walkin and self.agent and self.wh2)

    def test_one_dish_sold_cuts_its_recipe_from_that_branch(self):
        """Essay 1: selling one plate must take its ingredients out of stock, by recipe, at that branch."""
        pork1, egg1, pork2 = self._qty(self.pork, self.wh1), self._qty(self.egg, self.wh1), self._qty(self.pork, self.wh2)
        order = self._sell(2, self.wh1)
        order.action_confirm()
        self._deliver(order)
        self.assertAlmostEqual(self._qty(self.pork, self.wh1), pork1 - 0.24, places=3)
        self.assertAlmostEqual(self._qty(self.egg, self.wh1), egg1 - 2, places=3)
        self.assertAlmostEqual(self._qty(self.pork, self.wh2), pork2, places=3, msg="branch 2 must not move")

    def test_waste_is_a_record_not_a_missing_number(self):
        """Essay 1: spoiled basil leaves stock through a scrap, so the loss has a date, a qty and a reason."""
        before = self._qty(self.basil, self.wh1)
        # Odoo 20: a scrap is a stock.move with is_scrap (stock.scrap is gone)
        scrap = self.env["stock.move"].create({
            "is_scrap": True,
            "product_id": self.basil.id,
            "quantity": 0.5,
            "location_id": self.wh1.lot_stock_id.id,
            "location_dest_id": self.env.company.scrap_location_id.id,
            "company_id": self.env.company.id,
        })
        scrap.action_scrap()
        self.assertEqual(scrap.state, "done")
        self.assertEqual(scrap.location_dest_id, self.env.company.scrap_location_id)
        self.assertAlmostEqual(self._qty(self.basil, self.wh1), before - 0.5, places=3)

    def test_ai_agent_drafts_but_cannot_confirm(self):
        """Essay 4: an AI agent can prepare an order; confirming it needs a person."""
        order = self._sell(1, self.wh1, env=self.env(user=self.agent))
        self.assertEqual(order.state, "draft")
        with self.assertRaisesRegex(UserError, "needs a person"):
            order.action_confirm()
        order.with_user(self.env.ref("base.user_admin")).action_confirm()
        self.assertEqual(order.state, "sale")

    def test_retried_order_is_not_a_second_order(self):
        """Essay 5: a timeout and a retry must not bill the customer twice."""
        SO = self.env["sale.order"]
        body = {"customer_ref": "WALKIN", "lines": [{"sku": "DISH-KAPRAO", "qty": 3}]}
        first, created1 = SO.sme_create_order_idempotent("line-msg-0001", body)
        again, created2 = SO.sme_create_order_idempotent("line-msg-0001", dict(body))
        self.assertTrue(created1)
        self.assertFalse(created2)
        self.assertEqual(first, again)
        self.assertEqual(self.env["sme.idempotency"].search_count([("key", "=", "line-msg-0001")]), 1)
        with self.assertRaisesRegex(ValidationError, "different order"):
            SO.sme_create_order_idempotent("line-msg-0001", {"customer_ref": "WALKIN",
                                                             "lines": [{"sku": "DISH-KAPRAO", "qty": 4}]})
```

## สคริปต์ติดตั้งและทดสอบ

### `odoo20-sme-demo/odoo/Dockerfile` (8 บรรทัด)

```dockerfile
# odoo:20.0 + Thai fonts so PDF reports print Thai instead of boxes.
FROM odoo:20.0
USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends fonts-thai-tlwg \
 && fc-cache -f \
 && apt-get clean && rm -rf /var/lib/apt/lists/*
USER odoo
```

### `odoo20-sme-demo/odoo/odoo.conf.template` (15 บรรทัด)

```ini
[options]
admin_passwd = __MASTER_PASSWD__
db_host = db
db_port = 5432
db_user = odoo
db_password = __PG_PASSWORD__
http_interface = 0.0.0.0
list_db = False
dbfilter = ^__ODOO_DB__$
workers = 0
max_cron_threads = 1
addons_path = /mnt/extra-addons
data_dir = /var/lib/odoo
# behind Kong / tailscale serve: trust X-Forwarded-* for scheme, host and client IP
proxy_mode = True
```

### `odoo20-sme-demo/scripts/_env.sh` (17 บรรทัด)

```bash
# shared by every script: load .env, pick docker (DOCKER="sudo docker" on a box where you are not in the docker group)
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -f .env ] || { echo "no .env: run scripts/setup.sh first" >&2; exit 1; }
set -a; . ./.env; set +a
DC="${DOCKER:-docker} compose"

# wait until Odoo answers its login page (about two minutes at most)
wait_login() {
  local code
  for _ in $(seq 1 60); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://$BIND:$ODOO_PORT/web/login" || true)
    [ "$code" = "200" ] && return 0
    sleep 2
  done
  echo "odoo did not answer on http://$BIND:$ODOO_PORT/web/login" >&2
  return 1
}
```

### `odoo20-sme-demo/scripts/setup.sh` (43 บรรทัด)

```bash
#!/usr/bin/env bash
# First run: make secrets, build, create the database with the demo addon. Re-run: just brings it up.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -f .env ]; then
  ( umask 077
    sed -e "s/^PG_PASSWORD=$/PG_PASSWORD=$(openssl rand -hex 24)/" \
        -e "s/^MASTER_PASSWD=$/MASTER_PASSWD=$(openssl rand -hex 24)/" \
        -e "s/^ADMIN_PASSWORD=$/ADMIN_PASSWORD=$(openssl rand -hex 12)/" \
        -e "s/^BIND=.*/BIND=${BIND:-127.0.0.1}/" \
        .env.example > .env
    # first run only: settings given in the environment go into .env (a second company, a UI kit)
    for v in COMPOSE_PROJECT_NAME ODOO_DB ODOO_PORT MODULES COMPOSE_PROFILES UI_PORT; do
      [ -n "${!v:-}" ] || continue
      grep -v "^$v=" .env > .env.tmp && mv .env.tmp .env
      printf '%s="%s"\n' "$v" "${!v}" >> .env
    done )
  echo "wrote .env (mode 600). Set BIND to this box's tailnet address to open it from other machines."
fi
. scripts/_env.sh
MODULES="${MODULES:-sme_demo}"
# the container user must read the conf; the home directory keeps others out
sed -e "s/__MASTER_PASSWD__/$MASTER_PASSWD/" -e "s/__PG_PASSWORD__/$PG_PASSWORD/" -e "s/__ODOO_DB__/$ODOO_DB/" \
    odoo/odoo.conf.template > odoo/odoo.local.conf
chmod 644 odoo/odoo.local.conf

$DC build odoo
$DC up -d db
until $DC exec -T db pg_isready -U odoo >/dev/null 2>&1; do sleep 1; done

if [ "$($DC exec -T db psql -U odoo -d postgres -tAc "select 1 from pg_database where datname='$ODOO_DB'")" != "1" ]; then
  DEMO_FLAG=""
  $DC run --rm --no-deps odoo odoo --help | grep -q -- '--without-demo' && DEMO_FLAG="--without-demo=all"
  echo "creating database $ODOO_DB with $MODULES ($DEMO_FLAG)"
  $DC run --rm --no-deps odoo odoo -d "$ODOO_DB" -i "$MODULES" $DEMO_FLAG --load-language=th_TH --stop-after-init
  printf "env.ref('base.user_admin').password = '%s'\nenv.cr.commit()\n" "$ADMIN_PASSWORD" \
    | $DC run --rm --no-deps -T odoo odoo shell -d "$ODOO_DB" --no-http >/dev/null
  echo "admin password set (ADMIN_PASSWORD in .env)"
fi

$DC up -d   # db, odoo, and ui when COMPOSE_PROFILES=ui
wait_login
echo "SETUP DONE: http://$BIND:$ODOO_PORT  login admin"
```

### `odoo20-sme-demo/scripts/install.sh` (11 บรรทัด)

```bash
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
```

### `odoo20-sme-demo/scripts/test.sh` (15 บรรทัด)

```bash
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
```

### `odoo20-sme-demo/scripts/backup.sh` (15 บรรทัด)

```bash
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
```

### `odoo20-sme-demo/scripts/restore-drill.sh` (28 บรรทัด)

```bash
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
```

