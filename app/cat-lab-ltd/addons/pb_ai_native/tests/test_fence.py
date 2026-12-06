"""The AI fence, tried as an ARRA Oracle account on every public method that reaches a fenced step.

Each fenced step must be refused for the AI and still work for a person. The records only need
to exist: the fence is the first line of each method, so it refuses before Odoo looks at them.
Run: odoo -d <db> -u pb_ai_native --test-tags /pb_ai_native --stop-after-init --no-http
"""
from odoo.exceptions import UserError
from odoo.tests import TransactionCase, tagged


@tagged("post_install", "-at_install")
class TestAiFence(TransactionCase):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        Users = cls.env["res.users"].with_context(no_reset_password=True)
        gfield = "group_ids" if "group_ids" in Users._fields else "groups_id"
        groups = ["base.group_user", "sales_team.group_sale_salesman", "stock.group_stock_user",
                  "purchase.group_purchase_user", "pb_ai_native.group_arra_oracle"]
        cls.ai = Users.create({"name": "Fence test AI", "login": "fence-test-ai@example.invalid",
                               gfield: [(6, 0, [cls.env.ref(g).id for g in groups])]})
        cls.partner = cls.env["res.partner"].create({"name": "Fence test customer"})
        cls.product = cls.env["product.product"].create({"name": "Fence test item", "list_price": 100.0,
                                                         "standard_price": 50.0, "type": "consu"})

    def _so(self):
        return self.env["sale.order"].create({"partner_id": self.partner.id, "order_line": [
            (0, 0, {"product_id": self.product.id, "product_uom_qty": 1})]})

    def _po(self):
        return self.env["purchase.order"].create({"partner_id": self.partner.id, "order_line": [
            (0, 0, {"product_id": self.product.id, "product_qty": 1, "price_unit": 50.0})]})

    def _invoice(self, post=False):
        move = self.env["account.move"].create({"move_type": "out_invoice", "partner_id": self.partner.id,
                                                "invoice_line_ids": [(0, 0, {"name": "fence test", "quantity": 1,
                                                                             "price_unit": 100.0, "tax_ids": [(6, 0, [])]})]})
        if post:
            move.action_post()
        return move

    def assertRefused(self, records, method, *args):
        with self.assertRaisesRegex(UserError, "ARRA Oracle can only prepare drafts"):
            getattr(records.with_user(self.ai), method)(*args)

    def test_sale_confirm(self):
        so = self._so()
        self.assertRefused(so, "action_confirm")
        so.action_confirm()  # a person
        self.assertEqual(so.state, "sale")

    def test_purchase_confirm_and_approve(self):
        po = self._po()
        self.assertRefused(po, "button_confirm")
        self.assertRefused(po, "button_approve")  # approves on its own in one-step approval
        self.assertEqual(po.state, "draft")
        po.button_confirm()
        self.assertIn(po.state, ("purchase", "to approve"))

    def test_invoice_post_draft_cancel(self):
        draft = self._invoice()
        self.assertRefused(draft, "action_post")
        posted = self._invoice(post=True)
        self.assertRefused(posted, "button_draft")
        self.assertRefused(posted, "button_cancel")
        self.assertEqual(posted.state, "posted")
        posted.button_draft()  # a person
        self.assertEqual(posted.state, "draft")

    def test_payment_post(self):
        journal = self.env["account.journal"].search([("type", "=", "bank"), ("company_id", "=", self.env.company.id)], limit=1)
        pay = self.env["account.payment"].create({"payment_type": "inbound", "partner_type": "customer",
                                                  "partner_id": self.partner.id, "amount": 100.0, "journal_id": journal.id})
        self.assertRefused(pay, "action_post")
        self.assertEqual(pay.state, "draft")

    def test_picking_validate(self):
        so = self._so()
        so.action_confirm()
        pick = so.picking_ids[:1]
        self.assertTrue(pick, "a confirmed order of a goods item makes a delivery")
        self.assertRefused(pick, "button_validate")

    def test_person_is_not_fenced(self):
        self.assertFalse(self.env.user.has_group("pb_ai_native.group_arra_oracle"))
