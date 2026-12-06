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
