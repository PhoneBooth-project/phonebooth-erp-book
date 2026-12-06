"""The daily job that keeps ARRA Oracle's key file fresh (see hooks.ensure_arra_key)."""
from odoo import api, models

from .. import hooks


class ResUsers(models.Model):
    _inherit = "res.users"

    @api.model
    def _pb_renew_arra_key(self):
        return hooks.ensure_arra_key(self.env)
