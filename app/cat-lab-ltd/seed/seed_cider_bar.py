# Made-up demo data for the Phone Booth Cider Bar app, run inside `odoo shell` (env is given).
#   docker compose exec -T odoo odoo shell -d <db> --no-http < seed/seed_cider_bar.py
# Safe to run again: everything is found by its code or name before it is created, and opening
# stock is set only the first time, so a second run does not undo real counts, sales or receipts.
# No real customer, price or quantity of the real bar is in here; every number is invented.
from odoo import fields

def product(code, name, price, cost, storable=True, qty=0.0, minimum=None, purchase=False):
    P = env["product.product"]
    p = P.search([("default_code", "=", code)], limit=1)
    vals = {"name": name, "default_code": code, "list_price": price, "standard_price": cost,
            "type": "consu", "sale_ok": True, "purchase_ok": purchase or storable}
    if "is_storable" in P._fields:
        vals["is_storable"] = storable
    p = p or P.create(vals)
    p.write(vals)
    if storable:
        wh = env["stock.warehouse"].search([("company_id", "=", env.company.id)], limit=1)
        quant = env["stock.quant"].with_context(inventory_mode=True)
        q = quant.search([("product_id", "=", p.id), ("location_id", "=", wh.lot_stock_id.id)], limit=1)
        # opening stock once: a second run leaves counts, sales and receipts made since then alone
        if not q:
            q = quant.create({"product_id": p.id, "location_id": wh.lot_stock_id.id})
            q.inventory_quantity = qty
            q.action_apply_inventory()
        if minimum is not None:
            OP = env["stock.warehouse.orderpoint"]
            op = OP.search([("product_id", "=", p.id)], limit=1)
            op_vals = {"product_id": p.id, "warehouse_id": wh.id, "location_id": wh.lot_stock_id.id,
                       "product_min_qty": minimum, "product_max_qty": minimum * 3}
            op.write(op_vals) if op else OP.create(op_vals)
    return p

def partner(name, supplier=False):
    R = env["res.partner"]
    p = R.search([("name", "=", name)], limit=1) or R.create({"name": name, "is_company": True})
    p.write({"supplier_rank": 1} if supplier else {"customer_rank": max(p.customer_rank, 1)})
    return p

apple = product("PB-CID-APL", "ไซเดอร์แอปเปิล ถัง 20 ลิตร", 3200, 1800, qty=3, minimum=2)
lychee = product("PB-CID-LYC", "ไซเดอร์ลิ้นจี่ ถัง 20 ลิตร", 3400, 1900, qty=1, minimum=2)
mango = product("PB-CID-MNG", "ไซเดอร์มะม่วง ถัง 20 ลิตร", 3400, 1900, qty=4, minimum=2)
pint = product("PB-PINT", "ไซเดอร์ 1 แก้วไพนต์ (หน้าร้าน)", 180, 70, storable=False)
yeast = product("PB-YEAST", "ยีสต์ไซเดอร์ ซอง 5 กรัม", 0, 95, qty=2, minimum=10, purchase=True)
juice = product("PB-JUICE", "น้ำแอปเปิลคั้นสด (ลิตร)", 0, 60, qty=40, minimum=60, purchase=True)
glass = product("PB-GLASS", "แก้วไพนต์ Phone Booth", 250, 90, qty=64, minimum=24)

resto = partner("ร้านอาหารตัวอย่าง")
party = partner("งานเลี้ยงบริษัทตัวอย่าง")
walkin = partner("ลูกค้าหน้าร้าน")
orchard = partner("สวนแอปเปิลตัวอย่าง (ผู้ขาย)", supplier=True)

SO = env["sale.order"]
def order(ref, cust, lines, confirm):
    so = SO.search([("client_order_ref", "=", ref)], limit=1)
    if not so:
        so = SO.create({"partner_id": cust.id, "client_order_ref": ref,
                        "order_line": [(0, 0, {"product_id": p.id, "product_uom_qty": q}) for p, q in lines]})
        if confirm:
            so.action_confirm()
    return so

order("demo-1", resto, [(apple, 1), (glass, 4)], True)
order("demo-2", walkin, [(pint, 3)], True)
order("demo-3", party, [(mango, 1), (pint, 12)], False)

PO = env["purchase.order"]
if not PO.search([("partner_ref", "=", "demo-po-1")], limit=1):
    PO.create({"partner_id": orchard.id, "partner_ref": "demo-po-1",
               "order_line": [(0, 0, {"product_id": juice.id, "product_qty": 60, "price_unit": 60}),
                              (0, 0, {"product_id": yeast.id, "product_qty": 20, "price_unit": 95})]})

# people: a staff account for the app, and ARRA Oracle, the AI account (pb_ai_native fences it to drafts).
# ai.agent@phonebooth.demo from an older run is renamed by pb_ai_native on install.
import os, secrets
def user(login, name, xmlids):
    U = env["res.users"].with_context(no_reset_password=True)
    u = U.search([("login", "=", login)], limit=1)
    gfield = "group_ids" if "group_ids" in U._fields else "groups_id"
    groups = [env.ref(x).id for x in xmlids]
    if not u:
        u = U.create({"login": login, "name": name, gfield: [(6, 0, groups + [env.ref("base.group_user").id])]})
    return u
staff = user("staff@phonebooth.demo", "พนักงานหน้าร้าน (สาธิต)",
             ["sales_team.group_sale_salesman_all_leads", "stock.group_stock_user", "purchase.group_purchase_user", "base.group_partner_manager"] + (["account.group_account_invoice"] if env.ref("account.group_account_invoice", raise_if_not_found=False) else []))
pw_file = os.environ.get("STAFF_PW_FILE")
if pw_file and not os.path.exists(pw_file):
    pw = secrets.token_urlsafe(12)
    staff.password = pw
    fd = os.open(pw_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    os.write(fd, (pw + "\n").encode()); os.close(fd)
# the public try-it account: same rights as staff, password shown on the app's login page.
# DEMO_PW comes from the box (kit.config.json holds the same value); without it nothing changes.
demo = user("demo@phonebooth.demo", "บัญชีทดลอง", ["sales_team.group_sale_salesman_all_leads", "stock.group_stock_user", "purchase.group_purchase_user", "base.group_partner_manager"] + (["account.group_account_invoice"] if env.ref("account.group_account_invoice", raise_if_not_found=False) else []))
if os.environ.get("DEMO_PW"):
    demo.password = os.environ["DEMO_PW"]
if env["res.lang"].search_count([("code", "=", "th_TH"), ("active", "=", True)]):
    staff.lang = "th_TH"
    demo.lang = "th_TH"
ai = user("arra.oracle@phonebooth.demo", "ARRA Oracle", ["sales_team.group_sale_salesman"])
if not SO.search([("client_order_ref", "=", "demo-ai-1")], limit=1):
    SO.with_user(ai).create({"partner_id": resto.id, "client_order_ref": "demo-ai-1",
        "order_line": [(0, 0, {"product_id": lychee.id, "product_uom_qty": 1}), (0, 0, {"product_id": glass.id, "product_uom_qty": 6})]})

# a parcel with a trail (needs pb_shipping): demo-1 went out with Kerry and reached the customer.
# The tracking number is made up and says so.
if "pb.shipment.event" in env:
    from datetime import timedelta
    so1 = SO.search([("client_order_ref", "=", "demo-1")], limit=1)
    pick = so1.picking_ids.filtered(lambda p: p.picking_type_code == "outgoing")[:1]
    kerry = env["delivery.carrier"].search([("name", "=", "Kerry Express")], limit=1)
    if pick and kerry and not pick.pb_event_ids:
        pick.write({"carrier_id": kerry.id, "carrier_tracking_ref": "DEMO-KEX-0001"})
        if pick.state != "done":
            for m in pick.move_ids:
                m.quantity = m.product_uom_qty
            pick.move_ids.picked = True
            pick.button_validate()
        # the trail is in the past: it left two days ago and arrived yesterday
        t0 = fields.Datetime.now().replace(second=0, microsecond=0) - timedelta(days=2)
        pick.date_done = t0
        pick.pb_event_ids.filtered(lambda e: e.status == "handed_over").write({"at": t0})
        if not pick.pb_event_ids:
            env["pb.shipment.event"].create({"picking_id": pick.id, "status": "handed_over", "at": t0, "location": "ร้าน Phone Booth"})
        for hours, status, where in [(5, "in_transit", "ศูนย์คัดแยก เชียงใหม่"), (20, "in_transit", "ศูนย์กระจายสินค้า ลำปาง"),
                                     (26, "out_for_delivery", "สาขาปลายทาง"), (29, "delivered", "ร้านอาหารตัวอย่าง")]:
            env["pb.shipment.event"].create({"picking_id": pick.id, "status": status, "at": t0 + timedelta(hours=hours), "location": where,
                                             "note": "ลูกค้าเซ็นรับแล้ว" if status == "delivered" else False})

# invoices, receipts and tax (needs pb_ledger): the Ledger Loom company flow on Odoo's own models.
# Every customer, number and amount is made up. Tax ids are 13 digits of zeros with a check digit.
if "pb_wht_tax_id" in env["res.partner"]._fields:
    from datetime import date
    Tax, Move = env["account.tax"], env["account.move"]
    vat7 = env.company.account_sale_tax_id
    wht = lambda name: Tax.search([("name", "=", name), ("type_tax_use", "=", "sale")], limit=1)
    term15 = env["account.payment.term"].search([("name", "=", "วันที่ 15 ของเดือนถัดไป")], limit=1)
    now_term = env.ref("account.account_payment_term_immediate", raise_if_not_found=False)
    def tin(n):
        s = "%012d" % n
        return s + str((11 - sum(int(d) * (13 - i) for i, d in enumerate(s)) % 11) % 10)
    bar = product("PB-SVC-BAR", "จัดบาร์ไซเดอร์นอกสถานที่ (บริการ)", 15000, 6000, storable=False)
    rent = product("PB-SVC-RENT", "ค่าเช่าตู้กดไซเดอร์ (รายเดือน)", 3000, 0, storable=False)
    (bar | rent).write({"type": "service", "taxes_id": [(6, 0, vat7.ids)]})
    for p, ref, n, w, term in [(resto, "RESTO", 11, "5% WH RENT", term15), (party, "PARTY", 12, "3% WH SERV", term15),
                               (walkin, "WALKIN", 0, None, now_term)]:
        vals = {"ref": ref, "property_payment_term_id": term.id if term else False,
                "pb_wht_tax_id": wht(w).id if w else False}
        if n:
            vals["vat"] = tin(n)
        p.write(vals)

    def from_order(so, method, when, amount=0, post=True):
        wiz = env["sale.advance.payment.inv"].with_context(active_model="sale.order", active_ids=so.ids).create(
            {"advance_payment_method": method, "amount": amount})
        before = so.invoice_ids
        wiz.create_invoices()
        inv = so.invoice_ids - before
        inv.write({"invoice_date": when})
        if post:
            inv.action_post()
        return inv
    def pay(inv, when):
        reg = env["account.payment.register"].with_context(active_model="account.move", active_ids=inv.ids).create({"payment_date": when})
        return reg._create_payments()
    def direct(ref, cust, lines, when, acc_date=None, post=True):
        inv = Move.search([("ref", "=", ref)], limit=1)
        if inv:
            return inv, False
        vals = {"move_type": "out_invoice", "partner_id": cust.id, "ref": ref, "invoice_date": when,
                "invoice_line_ids": [(0, 0, {"product_id": p.id, "quantity": q}) for p, q in lines]}
        inv = Move.create(vals)
        if acc_date:
            inv.date = acc_date
        if post:
            inv.action_post()
        return inv, True

    # 1. a goods order invoiced in full and paid (goods: VAT only, no withholding)
    so1 = SO.search([("client_order_ref", "=", "demo-1")], limit=1)
    if so1 and not so1.invoice_ids:
        pay(from_order(so1, "delivered", date(2026, 11, 3)), date(2026, 11, 20))
    # 2. an event booking split in two: 50% down payment (paid, 3% withheld on the service part),
    #    then the final invoice that deducts it, still a draft
    so4 = order("demo-4", party, [(bar, 1), (pint, 60)], True)
    if not so4.invoice_ids:
        pay(from_order(so4, "percentage", date(2026, 11, 10), 50), date(2026, 11, 25))
        from_order(so4, "delivered", date(2026, 12, 5), post=False)
    # 3. a walk-in order invoiced, never paid, now overdue
    so2 = SO.search([("client_order_ref", "=", "demo-2")], limit=1)
    if so2 and not so2.invoice_ids:
        from_order(so2, "delivered", date(2026, 10, 20))
    # 4. a direct invoice with no order: monthly rent, due on the 15th of next month
    direct("demo-inv-rent-12", resto, [(rent, 1)], date(2026, 12, 1))
    # 5. a wrong invoice voided by a credit note (Odoo never deletes a posted invoice)
    bad, new = direct("demo-inv-wrong", party, [(rent, 2)], date(2026, 11, 15))
    if new:
        rev = env["account.move.reversal"].with_context(active_model="account.move", active_ids=bad.ids).create(
            {"reason": "ออกผิดยอด (ตัวอย่างการยกเลิก)", "journal_id": bad.journal_id.id, "date": date(2026, 11, 16)})
        rev.refund_moves()
        bad.reversal_move_ids.filtered(lambda m: m.state == "draft").action_post()
    # 6. Ledger Loom's "income next year": invoice dated in December, counted in January's books
    direct("demo-inv-next-year", party, [(bar, 1)], date(2026, 12, 28), acc_date=date(2027, 1, 5))
    # 7. a supplier bill, so the tax page has costs and input VAT
    if not Move.search([("ref", "=", "demo-bill-1")], limit=1):
        juice_p = env["product.product"].search([("default_code", "=", "PB-JUICE")], limit=1)
        bill = Move.create({"move_type": "in_invoice", "partner_id": orchard.id, "ref": "demo-bill-1",
                            "invoice_date": date(2026, 11, 5),
                            "invoice_line_ids": [(0, 0, {"product_id": juice_p.id, "quantity": 60, "price_unit": 60})]})
        bill.action_post()
    print("LEDGER invoices=%d payments=%d tax_invoices=%d" % (
        Move.search_count([("move_type", "in", ["out_invoice", "out_refund"])]),
        env["account.payment"].search_count([]), env["l10n_th.tax.invoice"].search_count([])))

env.cr.commit()
print("SEED products=%d orders=%d draft_po=%d" % (
    env["product.product"].search_count([("default_code", "like", "PB-")]),
    SO.search_count([("client_order_ref", "like", "demo-")]),
    PO.search_count([("state", "=", "draft")])))
