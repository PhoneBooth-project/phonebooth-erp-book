"""Only the gaps between Ledger Loom and Odoo 20. Everything else is Odoo's own:
numbering (sequence.mixin), down payments (sale.advance.payment.inv), payment terms,
VAT 7% and the tax invoice (l10n_th), withholding at payment (l10n_account_withholding_tax),
receipts (account.payment + report_payment_receipt), void (button_cancel / credit note).
"""
from odoo import api, fields, models

from odoo.addons.pb_ai_native.models.ai_fence import refuse_ai


class ResPartner(models.Model):
    _inherit = "res.partner"

    # Ledger Loom: customers.withholding_tax_rate (default 3, an explicit 0 is kept).
    # Here it is a real withholding tax, so the rate, the account and the 50 Tawi follow Odoo.
    pb_wht_tax_id = fields.Many2one(
        "account.tax", string="Default withholding tax", company_dependent=True,
        domain="[('is_withholding_tax', '=', True), ('type_tax_use', '=', 'sale')]",
        help="Added to service lines of this customer's quotations and invoices. "
             "Thai withholding applies to services, not to goods, so goods lines keep only VAT.")


def _wants_wht(line, partner):
    """Service lines and lines without a product get the customer's withholding tax."""
    if not partner or not partner.commercial_partner_id.pb_wht_tax_id:
        return False
    return not line.product_id or line.product_id.type == "service"


class SaleOrderLine(models.Model):
    _inherit = "sale.order.line"

    @api.depends("product_id", "company_id", "order_id.partner_id")
    def _compute_tax_ids(self):
        super()._compute_tax_ids()
        for line in self:
            partner = line.order_id.partner_id
            if not line.display_type and _wants_wht(line, partner):
                line.tax_ids |= partner.commercial_partner_id.pb_wht_tax_id


class AccountMoveLine(models.Model):
    _inherit = "account.move.line"

    def _get_computed_taxes(self):
        taxes = super()._get_computed_taxes()
        move = self.move_id
        if move.is_sale_document(include_receipts=True) and _wants_wht(self, move.partner_id):
            taxes |= move.partner_id.commercial_partner_id.pb_wht_tax_id
        return taxes


class AccountPaymentRegister(models.TransientModel):
    _inherit = "account.payment.register"

    def action_create_payments(self):
        refuse_ai(self.env, "Registering a payment")
        return super().action_create_payments()


class AccountMoveReversal(models.TransientModel):
    _inherit = "account.move.reversal"

    def refund_moves(self):
        refuse_ai(self.env, "Issuing a credit note")
        return super().refund_moves()

    def modify_moves(self):
        # reverse_moves(is_modify=True) posts the reversal itself, without action_post
        refuse_ai(self.env, "Issuing a credit note")
        return super().modify_moves()
