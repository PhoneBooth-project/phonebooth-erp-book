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
