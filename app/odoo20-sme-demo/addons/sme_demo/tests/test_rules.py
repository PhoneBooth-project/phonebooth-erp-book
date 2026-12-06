"""Each test is one sentence from the essay, made checkable.

Run: scripts/test.sh (also run by scripts/restore-drill.sh on the restored copy).
"""
from odoo.exceptions import UserError, ValidationError
from odoo.tests import TransactionCase, tagged


@tagged("post_install", "-at_install", "sme_demo")
class TestEssayRules(TransactionCase):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        P = cls.env["product.product"]
        cls.kaprao = P.search([("default_code", "=", "DISH-KAPRAO")], limit=1)
        cls.pork = P.search([("default_code", "=", "ING-PORK")], limit=1)
        cls.egg = P.search([("default_code", "=", "ING-EGG")], limit=1)
        cls.basil = P.search([("default_code", "=", "ING-BASIL")], limit=1)
        cls.walkin = cls.env["res.partner"].search([("ref", "=", "WALKIN")], limit=1)
        cls.wh1 = cls.env["stock.warehouse"].search([("code", "!=", "BR2")], limit=1)
        cls.wh2 = cls.env["stock.warehouse"].search([("code", "=", "BR2")], limit=1)
        cls.agent = cls.env["res.users"].search([("login", "=", "ai.agent@demo.test")], limit=1)

    def _qty(self, product, wh):
        return product.with_context(warehouse_id=wh.id).qty_available

    def _sell(self, qty, wh, env=None):
        env = env or self.env
        return env["sale.order"].create({
            "partner_id": self.walkin.id,
            "warehouse_id": wh.id,
            "order_line": [(0, 0, {"product_id": self.kaprao.id, "product_uom_qty": qty})],
        })

    def _deliver(self, order):
        for picking in order.picking_ids:
            for move in picking.move_ids:
                move.quantity = move.product_uom_qty
                if "picked" in move._fields:
                    move.picked = True
            picking.button_validate()

    def test_seed_is_there(self):
        """The demo data exists (a restore that lost it fails here, not silently)."""
        self.assertTrue(self.kaprao and self.pork and self.egg and self.walkin and self.agent and self.wh2)

    def test_one_dish_sold_cuts_its_recipe_from_that_branch(self):
        """Essay 1: selling one plate must take its ingredients out of stock, by recipe, at that branch."""
        pork1, egg1, pork2 = self._qty(self.pork, self.wh1), self._qty(self.egg, self.wh1), self._qty(self.pork, self.wh2)
        order = self._sell(2, self.wh1)
        order.action_confirm()
        self._deliver(order)
        self.assertAlmostEqual(self._qty(self.pork, self.wh1), pork1 - 0.24, places=3)
        self.assertAlmostEqual(self._qty(self.egg, self.wh1), egg1 - 2, places=3)
        self.assertAlmostEqual(self._qty(self.pork, self.wh2), pork2, places=3, msg="branch 2 must not move")

    def test_waste_is_a_record_not_a_missing_number(self):
        """Essay 1: spoiled basil leaves stock through a scrap, so the loss has a date, a qty and a reason."""
        before = self._qty(self.basil, self.wh1)
        # Odoo 20: a scrap is a stock.move with is_scrap (stock.scrap is gone)
        scrap = self.env["stock.move"].create({
            "is_scrap": True,
            "product_id": self.basil.id,
            "quantity": 0.5,
            "location_id": self.wh1.lot_stock_id.id,
            "location_dest_id": self.env.company.scrap_location_id.id,
            "company_id": self.env.company.id,
        })
        scrap.action_scrap()
        self.assertEqual(scrap.state, "done")
        self.assertEqual(scrap.location_dest_id, self.env.company.scrap_location_id)
        self.assertAlmostEqual(self._qty(self.basil, self.wh1), before - 0.5, places=3)

    def test_ai_agent_drafts_but_cannot_confirm(self):
        """Essay 4: an AI agent can prepare an order; confirming it needs a person."""
        order = self._sell(1, self.wh1, env=self.env(user=self.agent))
        self.assertEqual(order.state, "draft")
        with self.assertRaisesRegex(UserError, "needs a person"):
            order.action_confirm()
        order.with_user(self.env.ref("base.user_admin")).action_confirm()
        self.assertEqual(order.state, "sale")

    def test_retried_order_is_not_a_second_order(self):
        """Essay 5: a timeout and a retry must not bill the customer twice."""
        SO = self.env["sale.order"]
        body = {"customer_ref": "WALKIN", "lines": [{"sku": "DISH-KAPRAO", "qty": 3}]}
        first, created1 = SO.sme_create_order_idempotent("line-msg-0001", body)
        again, created2 = SO.sme_create_order_idempotent("line-msg-0001", dict(body))
        self.assertTrue(created1)
        self.assertFalse(created2)
        self.assertEqual(first, again)
        self.assertEqual(self.env["sme.idempotency"].search_count([("key", "=", "line-msg-0001")]), 1)
        with self.assertRaisesRegex(ValidationError, "different order"):
            SO.sme_create_order_idempotent("line-msg-0001", {"customer_ref": "WALKIN",
                                                             "lines": [{"sku": "DISH-KAPRAO", "qty": 4}]})
