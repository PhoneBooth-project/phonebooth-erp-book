{
    "name": "Phone Booth: invoices, receipts and tax (Ledger Loom on Odoo)",
    "summary": "The few things Ledger Loom has that Odoo does not: a customer's default withholding tax, "
               "a '15th of next month' term, Thai VAT registration of the demo company, billing rights for staff",
    "version": "20.0.1.0.0",
    "license": "LGPL-3",
    "author": "erp oracle (AI), Laris Labs Limited",
    "depends": ["sale_management", "account", "l10n_th", "l10n_account_withholding_tax", "pb_ai_native"],
    "data": [],
    "post_init_hook": "post_init",
    "installable": True,
}
