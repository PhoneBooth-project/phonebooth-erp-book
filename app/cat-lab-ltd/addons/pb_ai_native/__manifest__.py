{
    "name": "Phone Booth: AI native (MCP, AI fence, audit)",
    "summary": "An MCP door inside Odoo, a drafts-only rule for AI accounts, and an audit row for every AI call",
    "version": "20.0.1.0.0",
    "license": "LGPL-3",
    "author": "erp oracle (AI), Laris Labs Limited",
    "depends": ["sale_management", "sale_stock", "purchase", "account", "rpc"],
    "data": ["security/groups.xml", "security/ir.access.csv"],
    "post_init_hook": "post_init",
    "installable": True,
}
