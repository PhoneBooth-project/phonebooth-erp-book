"""The ledger's fences, tried as an ARRA Oracle account: taking a payment and issuing a credit note,
through both doors of the reversal wizard (refund_moves and modify_moves)."""
from odoo import fields
from odoo.exceptions import UserError
from odoo.tests import TransactionCase, tagged


@tagged("post_install", "-at_install")
class TestLedgerFence(TransactionCase):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        Users = cls.env["res.users"].with_context(no_reset_password=True)
        gfield = "group_ids" if "group_ids" in Users._fields else "groups_id"
        groups = ["base.group_user", "sales_team.group_sale_salesman", "stock.group_stock_user",
                  "purchase.group_purchase_user", "pb_ai_native.group_arra_oracle"]
        cls.ai = Users.create({"name": "Ledger fence AI", "login": "ledger-fence-ai@example.invalid",
                               gfield: [(6, 0, [cls.env.ref(g).id for g in groups])]})
        partner = cls.env["res.partner"].create({"name": "Ledger fence customer"})
        cls.invoice = cls.env["account.move"].create({
            "move_type": "out_invoice", "partner_id": partner.id,
            "invoice_line_ids": [(0, 0, {"name": "fence test", "quantity": 1, "price_unit": 100.0, "tax_ids": [(6, 0, [])]})]})
        cls.invoice.action_post()

    def _refused(self, wizard, method):
        with self.assertRaisesRegex(UserError, "ARRA Oracle can only prepare drafts"):
            getattr(wizard.with_user(self.ai), method)()

    def test_register_payment(self):
        ctx = {"active_model": "account.move", "active_ids": self.invoice.ids}
        wiz = self.env["account.payment.register"].with_context(**ctx).create({})
        self._refused(wiz, "action_create_payments")

    def test_credit_note_both_doors(self):
        ctx = {"active_model": "account.move", "active_ids": self.invoice.ids}
        Rev = self.env["account.move.reversal"].with_context(**ctx)
        vals = {"reason": "fence test", "date": fields.Date.today(), "journal_id": self.invoice.journal_id.id}
        self._refused(Rev.create(vals), "refund_moves")
        self._refused(Rev.create(vals), "modify_moves")
        self.assertEqual(self.invoice.payment_state, "not_paid")
