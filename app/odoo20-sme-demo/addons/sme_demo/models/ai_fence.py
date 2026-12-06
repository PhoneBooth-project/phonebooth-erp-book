"""Essay point 4: what an AI agent may do is a decision, not a capability.

An account in group_ai_agent may create and edit drafts. The steps that cannot
be undone quietly (confirming a sale, posting an invoice or payment, validating
a stock move) need a person. The fence sits on the model methods, so the web
client, JSON-RPC, the REST route and any future MCP all meet the same rule.
"""
from odoo import _, models
from odoo.exceptions import UserError

AI_GROUP = "sme_demo.group_ai_agent"


def _refuse_ai(env, step):
    if env.user.has_group(AI_GROUP):
        raise UserError(_("AI agent can only prepare drafts. %s needs a person.", step))


class SaleOrder(models.Model):
    _inherit = "sale.order"

    def action_confirm(self):
        _refuse_ai(self.env, _("Confirming a sale"))
        return super().action_confirm()


class AccountMove(models.Model):
    _inherit = "account.move"

    def action_post(self):
        _refuse_ai(self.env, _("Posting an accounting entry"))
        return super().action_post()


class StockPicking(models.Model):
    _inherit = "stock.picking"

    def button_validate(self):
        _refuse_ai(self.env, _("Validating a stock move"))
        return super().button_validate()
