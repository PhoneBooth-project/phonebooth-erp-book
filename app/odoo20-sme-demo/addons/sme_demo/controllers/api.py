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
