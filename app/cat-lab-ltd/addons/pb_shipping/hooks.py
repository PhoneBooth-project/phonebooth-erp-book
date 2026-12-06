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
