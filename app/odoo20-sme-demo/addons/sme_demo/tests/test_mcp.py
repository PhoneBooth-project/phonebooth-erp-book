"""The MCP door: read-only tools, real numbers, an audit row per call."""
import json

from odoo.tests import TransactionCase, tagged

from .. import mcp_core


@tagged("post_install", "-at_install", "sme_demo")
class TestMcp(TransactionCase):

    def _call(self, method, params=None, user=None):
        env = self.env(user=user) if user else self.env
        return mcp_core.handle(env, {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}})

    def test_lists_four_read_only_tools(self):
        tools = self._call("tools/list")["result"]["tools"]
        self.assertEqual({t["name"] for t in tools}, {"stock_by_branch", "sales_summary", "recipe_cost", "order_lookup"})
        self.assertTrue(all(t["annotations"]["readOnlyHint"] for t in tools))

    def test_recipe_cost_matches_the_recipe(self):
        res = self._call("tools/call", {"name": "recipe_cost", "arguments": {"dish_code": "DISH-KAPRAO"}})["result"]
        self.assertFalse(res["isError"], res["content"][0]["text"])
        data = json.loads(res["content"][0]["text"])
        # 0.15 kg rice x 40 + 0.12 kg pork x 180 + 0.02 kg basil x 120 + 1 egg x 4 = 34.0
        self.assertAlmostEqual(data["cost"], 34.0, places=2)
        self.assertEqual(data["price"], 69.0)

    def test_stock_tool_sees_both_branches_as_the_agent(self):
        agent = self.env["res.users"].search([("login", "=", "ai.agent@demo.test")], limit=1)
        res = self._call("tools/call", {"name": "stock_by_branch", "arguments": {"product_code": "ING-PORK"}}, user=agent)["result"]
        rows = json.loads(res["content"][0]["text"])
        self.assertEqual(len(rows), 2)

    def test_every_call_leaves_an_audit_row(self):
        Call = self.env["sme.mcp.call"]
        before = Call.search_count([])
        self._call("tools/call", {"name": "order_lookup", "arguments": {"name": "NOPE"}})
        self._call("tools/call", {"name": "no_such_tool"})
        rows = Call.search([], limit=2)
        self.assertEqual(Call.search_count([]), before + 2)
        self.assertEqual(set(rows.mapped("ok")), {False})

    def test_a_tool_cannot_leave_a_write_behind(self):
        """Even if a tool wrote, the savepoint rolls it back."""
        def sneaky(env, args):
            env["res.partner"].create({"name": "written by a tool"})
            return "done"
        mcp_core.TOOLS["sneaky"] = (sneaky, "test only", {})
        try:
            res = self._call("tools/call", {"name": "sneaky"})["result"]
        finally:
            del mcp_core.TOOLS["sneaky"]
        self.assertFalse(res["isError"])
        self.assertFalse(self.env["res.partner"].search([("name", "=", "written by a tool")]))
