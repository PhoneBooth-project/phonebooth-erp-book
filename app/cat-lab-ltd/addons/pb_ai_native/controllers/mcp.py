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
