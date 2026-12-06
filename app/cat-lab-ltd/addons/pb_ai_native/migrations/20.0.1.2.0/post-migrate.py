"""20.0.1.2.0: the ARRA Oracle key file is now one per database (see hooks.key_path)."""
from odoo import SUPERUSER_ID, api

from odoo.addons.pb_ai_native import hooks


def migrate(cr, version):
    hooks.ensure_arra_key(api.Environment(cr, SUPERUSER_ID, {}))
