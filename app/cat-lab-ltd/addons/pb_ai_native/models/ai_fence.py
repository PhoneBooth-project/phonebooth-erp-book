"""What ARRA Oracle (the AI) may do is a decision, not a capability.

An account in group_arra_oracle (ARRA Oracle, the AI) may create and edit drafts. The steps that cannot be undone
quietly need a person: confirming a sale, approving a purchase, posting an entry, validating
a stock move. The fence sits on the model methods, so the web client, the app, JSON-RPC and
the MCP door all meet the same rule.
"""
from odoo import _, models
from odoo.exceptions import UserError

AI_GROUP = "pb_ai_native.group_arra_oracle"


def refuse_ai(env, step):
    if env.user.has_group(AI_GROUP):
        raise UserError(_("ARRA Oracle can only prepare drafts. %s needs a person.", step))


class SaleOrder(models.Model):
    _inherit = "sale.order"

    def action_confirm(self):
        refuse_ai(self.env, _("Confirming a sale"))
        return super().action_confirm()


class PurchaseOrder(models.Model):
    _inherit = "purchase.order"

    def button_confirm(self):
        refuse_ai(self.env, _("Approving a purchase"))
        return super().button_confirm()


class AccountMove(models.Model):
    _inherit = "account.move"

    def action_post(self):
        refuse_ai(self.env, _("Posting an accounting entry"))
        return super().action_post()


class StockPicking(models.Model):
    _inherit = "stock.picking"

    def button_validate(self):
        refuse_ai(self.env, _("Validating a stock move"))
        return super().button_validate()
