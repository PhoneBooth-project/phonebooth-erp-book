# Uninstall the modules in $MODS (inside `odoo shell`). Odoo drops their tables and columns.
import os
names = os.environ.get("MODS", "pb_ai_native,pb_shipping,pb_ledger").split(",")
mods = env["ir.module.module"].search([("name", "in", names),
                                       ("state", "=", "installed")])
print("UNINSTALL", mods.mapped("name"))
mods.button_immediate_uninstall()
print("UNINSTALLED")
