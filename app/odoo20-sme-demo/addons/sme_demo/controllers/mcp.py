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
