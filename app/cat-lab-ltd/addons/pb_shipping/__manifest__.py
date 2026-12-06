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
