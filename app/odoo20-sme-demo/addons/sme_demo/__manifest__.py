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
