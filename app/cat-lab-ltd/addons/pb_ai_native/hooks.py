"""Install: make ARRA Oracle the AI account of this ERP and give it an API key.

ARRA Oracle signs in with an API key only (nobody knows a password). The key lasts 90 days
and is written to <data_dir>/arra-oracle.key inside the Odoo container, mode 600.
An older seed made the account as ai.agent@phonebooth.demo; it is renamed, not duplicated.
"""
import logging
import os
from datetime import timedelta

from odoo import fields
from odoo.tools import config

_logger = logging.getLogger(__name__)
LOGIN = "arra.oracle@phonebooth.demo"


def post_init(env):
    Users = env["res.users"].with_context(no_reset_password=True)
    gfield = "group_ids" if "group_ids" in Users._fields else "groups_id"
    arra = Users.search([("login", "in", [LOGIN, "ai.agent@phonebooth.demo"])], limit=1)
    vals = {"name": "ARRA Oracle", "login": LOGIN,
            gfield: [(4, env.ref("base.group_user").id), (4, env.ref("sales_team.group_sale_salesman").id),
                     (4, env.ref("stock.group_stock_user").id), (4, env.ref("purchase.group_purchase_user").id),
                     (4, env.ref("pb_ai_native.group_arra_oracle").id)]}
    if arra:
        arra.write(vals)
    else:
        arra = Users.create(vals)
    path = os.path.join(config["data_dir"], "arra-oracle.key")
    if os.path.exists(path):
        return
    try:
        key = env["res.users.apikeys"].with_user(arra)._generate(
            "rpc", "ARRA Oracle (MCP)", fields.Datetime.now() + timedelta(days=90))
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        os.write(fd, (key + "\n").encode())
        os.close(fd)
        _logger.info("pb_ai_native: ARRA Oracle API key written to %s", path)
    except Exception:
        _logger.exception("pb_ai_native: could not create the ARRA Oracle API key")
