"""Audit row for every MCP call: who, which tool, which arguments, ok or not, how long.

Rows are written by the server only (sudo). No group may write or delete them.
"""
from odoo import fields, models


class SmeMcpCall(models.Model):
    _name = "sme.mcp.call"
    _description = "MCP call (audit)"
    _order = "id desc"

    user_id = fields.Many2one("res.users", required=True, readonly=True, index=True)
    method = fields.Char(required=True, readonly=True)
    tool = fields.Char(readonly=True, index=True)
    arguments = fields.Text(readonly=True)
    ok = fields.Boolean(readonly=True)
    error = fields.Char(readonly=True)
    duration_ms = fields.Integer(readonly=True)
