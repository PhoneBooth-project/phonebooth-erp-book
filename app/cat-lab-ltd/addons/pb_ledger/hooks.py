"""Set up the demo company the way Ledger Loom's company workspace works. Made-up values only."""

TERM_NAME = "วันที่ 15 ของเดือนถัดไป"


def _thai_tin(first12):
    """A 13-digit Thai tax id with its check digit (the demo uses obviously fake numbers)."""
    s = sum(int(d) * (13 - i) for i, d in enumerate(first12))
    return first12 + str((11 - s % 11) % 10)


def post_init(env):
    company = env.ref("base.main_company")
    # Ledger Loom: due date = the 15th of the month after the invoice date
    Term = env["account.payment.term"]
    term = Term.search([("name", "=", TERM_NAME)], limit=1)
    if not term:
        term = Term.create({"name": TERM_NAME, "line_ids": [(0, 0, {
            "value": "percent", "value_amount": 100,
            "delay_type": "days_end_of_month_on_the", "days_next_month": "15", "nb_days": 0})]})
    # a VAT-registered company: posting an invoice issues the Thai tax invoice (l10n_th)
    vals = {"l10n_th_is_vat_registered": True}
    if not company.vat:
        vals["vat"] = _thai_tin("000000000000")
    company.write(vals)
    # the bank account printed on invoices (made up)
    if not company.partner_id.bank_ids:
        env["res.partner.bank"].create({"partner_id": company.partner_id.id, "bank_name": "ธนาคารตัวอย่าง (สาธิต)",
                                        "account_number": "000-0-00000-0", "holder_name": company.name})
    # Odoo 20 refuses to post an invoice that prints an untrusted company bank account
    company.partner_id.bank_ids.with_context(install_mode=True).write({"allow_out_payment": True})
    # staff and the try-it account issue invoices and take payments (Odoo's "Billing" group)
    # and invoice any order of the bar, not only their own (a down payment adds a line to the order)
    billing = env.ref("account.group_account_invoice")
    all_orders = env.ref("sales_team.group_sale_salesman_all_leads")
    contacts = env.ref("base.group_partner_manager")  # keep customers' tax id, withholding and terms up to date
    users = env["res.users"].search([("login", "in", ["staff@phonebooth.demo", "demo@phonebooth.demo"])])
    users.write({"group_ids": [(4, billing.id), (4, all_orders.id), (4, contacts.id)]})
