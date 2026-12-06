"""Seed one fictional restaurant with two branches. Every name and number is made up."""
import logging
import os
from datetime import timedelta

from odoo import fields
from odoo.tools import config

_logger = logging.getLogger(__name__)

INGREDIENTS = [
    # code, name, uom xmlid, cost per uom, stock branch 1, stock branch 2
    ("ING-RICE", "ข้าวสาร", "uom.product_uom_kgm", 40.0, 50.0, 30.0),
    ("ING-PORK", "หมูสับ", "uom.product_uom_kgm", 180.0, 10.0, 6.0),
    ("ING-CHICKEN", "อกไก่", "uom.product_uom_kgm", 120.0, 10.0, 6.0),
    ("ING-BASIL", "ใบกะเพรา", "uom.product_uom_kgm", 120.0, 2.0, 1.0),
    ("ING-NOODLE", "เส้นใหญ่", "uom.product_uom_kgm", 50.0, 8.0, 5.0),
    ("ING-EGG", "ไข่ไก่", "uom.product_uom_unit", 4.0, 120.0, 60.0),
]
DISHES = [
    # code, name, price, recipe [(ingredient code, qty)]
    ("DISH-KAPRAO", "ข้าวกะเพราหมูสับไข่ดาว", 69.0,
     [("ING-RICE", 0.15), ("ING-PORK", 0.12), ("ING-BASIL", 0.02), ("ING-EGG", 1)]),
    ("DISH-SEEEW", "ผัดซีอิ๊วไก่", 65.0,
     [("ING-NOODLE", 0.20), ("ING-CHICKEN", 0.12), ("ING-EGG", 1)]),
]
CUSTOMERS = [
    ("WALKIN", "ลูกค้าหน้าร้าน (demo)"),
    ("CATER01", "บริษัท ตัวอย่างจัดเลี้ยง จำกัด (demo)"),
]


def _uom(env, xmlid):
    return env.ref(xmlid, raise_if_not_found=False) or env.ref("uom.product_uom_unit")


def _groups_field(env):
    return "group_ids" if "group_ids" in env["res.users"]._fields else "groups_id"


def _set_qty(env, product, location, qty):
    env["stock.quant"].with_context(inventory_mode=True).create({
        "product_id": product.id,
        "location_id": location.id,
        "inventory_quantity": qty,
    }).action_apply_inventory()


def post_init(env):
    company = env.company
    company.name = "ครัวตัวอย่าง (demo)"

    wh1 = env["stock.warehouse"].search([("company_id", "=", company.id)], limit=1)
    wh1.name = "สาขา 1 (demo)"
    wh2 = env["stock.warehouse"].create({"name": "สาขา 2 (demo)", "code": "BR2", "company_id": company.id})

    Product = env["product.product"]
    storable = {"type": "consu", "is_storable": True} if "is_storable" in Product._fields else {"type": "product"}
    ingredients = {}
    for code, name, uom_xmlid, cost, q1, q2 in INGREDIENTS:
        uom = _uom(env, uom_xmlid)
        p = Product.create(dict(storable, name=name, default_code=code, uom_id=uom.id,
                                standard_price=cost, sale_ok=False, purchase_ok=True))
        ingredients[code] = p
        _set_qty(env, p, wh1.lot_stock_id, q1)
        _set_qty(env, p, wh2.lot_stock_id, q2)

    for code, name, price, recipe in DISHES:
        dish = Product.create({"name": name, "default_code": code, "type": "consu",
                               "list_price": price, "sale_ok": True, "purchase_ok": False})
        env["mrp.bom"].create({
            "product_tmpl_id": dish.product_tmpl_id.id,
            "product_qty": 1,
            "type": "phantom",  # a kit: selling one dish takes its ingredients out of stock
            "bom_line_ids": [(0, 0, {"product_id": ingredients[c].id, "product_qty": q}) for c, q in recipe],
        })

    for ref, name in CUSTOMERS:
        env["res.partner"].create({"name": name, "ref": ref, "is_company": ref != "WALKIN"})

    gf = _groups_field(env)
    sales = env.ref("sales_team.group_sale_salesman")
    stock_user = env.ref("stock.group_stock_user")
    Users = env["res.users"].with_context(no_reset_password=True)
    Users.create({"name": "แคชเชียร์ (demo)", "login": "cashier@demo.test",
                  gf: [(4, sales.id), (4, stock_user.id)]})
    agent = Users.create({"name": "AI agent (demo)", "login": "ai.agent@demo.test",
                          gf: [(4, sales.id), (4, env.ref("sme_demo.group_ai_agent").id)]})

    # Odoo 20's onboarding tour crashes on first login (TourInteractive undefined): keep tours off.
    users = env["res.users"].with_context(active_test=False).search([])
    if "tour_enabled" in users._fields:
        users.write({"tour_enabled": False})

    # The agent signs in with an API key only. It expires in 90 days; nobody knows a password.
    # Odoo 20 matches the scope exactly: "rpc" is the scope of /json/2 and of our /demo/api route.
    try:
        key = env["res.users.apikeys"].with_user(agent)._generate(
            "rpc", "demo agent", fields.Datetime.now() + timedelta(days=90))
        path = os.path.join(config["data_dir"], "ai-agent.key")
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(key + "\n")
        _logger.info("sme_demo: AI agent API key written to %s", path)
    except Exception:  # the demo still works without the key; scripts/agent-key.sh can make one
        _logger.exception("sme_demo: could not create the AI agent API key")
