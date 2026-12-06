"""What ARRA Oracle (the AI) may do is a decision, not a capability.

An account in group_arra_oracle (ARRA Oracle, the AI) may create and edit drafts. The steps that cannot be undone
quietly need a person: confirming a sale, approving a purchase, posting an entry, taking it
back to draft or cancelling it, posting a payment, validating a stock move. The fence sits on
the model methods, so the web client, the app, JSON-RPC, /json/2 and the MCP door all meet
the same rule.

Each fenced step is fenced on every public method that reaches it, not only on the button the
app uses (review 2026-12-07): purchase.order.button_approve approves on its own when the
company approves in one step, so it is fenced beside button_confirm.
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

    def button_approve(self, force=False):
        refuse_ai(self.env, _("Approving a purchase"))
        return super().button_approve(force=force)


class AccountMove(models.Model):
    _inherit = "account.move"

    def action_post(self):
        refuse_ai(self.env, _("Posting an accounting entry"))
        return super().action_post()

    def button_draft(self):
        refuse_ai(self.env, _("Taking a posted entry back to draft"))
        return super().button_draft()

    def button_cancel(self):
        refuse_ai(self.env, _("Cancelling an accounting entry"))
        return super().button_cancel()


class AccountPayment(models.Model):
    _inherit = "account.payment"

    def action_post(self):
        refuse_ai(self.env, _("Posting a payment"))
        return super().action_post()


class StockPicking(models.Model):
    _inherit = "stock.picking"

    def button_validate(self):
        refuse_ai(self.env, _("Validating a stock move"))
        return super().button_validate()
