"""OAuth 2.1 state: registered MCP clients and short-lived authorization codes.

No access rules are granted on these models, so only the server (sudo) reads or writes them.
Codes are stored as SHA-256 hashes, live five minutes and are deleted when used.
"""
from odoo import fields, models


class PbOauthClient(models.Model):
    _name = "pb.oauth.client"
    _description = "MCP OAuth client"

    client_id = fields.Char(required=True, index=True, readonly=True)
    name = fields.Char(required=True, readonly=True)
    redirect_uris = fields.Text(required=True, readonly=True, help="One per line")


class PbOauthCode(models.Model):
    _name = "pb.oauth.code"
    _description = "MCP OAuth authorization code"

    code_hash = fields.Char(required=True, index=True, readonly=True)
    client_id = fields.Char(required=True, readonly=True)
    redirect_uri = fields.Char(required=True, readonly=True)
    user_id = fields.Many2one("res.users", required=True, readonly=True, ondelete="cascade")
    challenge = fields.Char(required=True, readonly=True)
    expires_at = fields.Datetime(required=True, readonly=True)
