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
