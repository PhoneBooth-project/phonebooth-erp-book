"""Install: make ARRA Oracle the AI account of this ERP and give it an API key.

ARRA Oracle signs in with an API key only (nobody knows a password). The key lasts 90 days
and is written to <data_dir>/arra-oracle.<database>.key inside the Odoo container, mode 600.
One file per database: data_dir is shared by every database of the server, and each database has
its own ARRA Oracle user (module cycle check 2026-12-07: with one shared file, a second database's
daily job would have put its own key over the first one's).
A daily job (data/cron.xml) makes a new key when the file is older than RENEW_DAYS, so the
file always holds a key that works; the old key keeps working until it expires by itself,
so a client that still holds it has ten days to read the new one (review 2026-12-07: before
this, the key ran out after 90 days and nothing made a new one).
An older seed made the account as ai.agent@phonebooth.demo; it is renamed, not duplicated.
"""
import logging
import os
import time
from datetime import timedelta

from odoo import fields

_logger = logging.getLogger(__name__)
LOGIN = "arra.oracle@phonebooth.demo"
KEY_DAYS = 90
RENEW_DAYS = 80


def key_path(dbname):
    from odoo.tools import config
    return os.path.join(config["data_dir"], "arra-oracle.%s.key" % dbname)


def _adopt_legacy_file(env, path):
    """Before 20.0.1.2.0 the file was <data_dir>/arra-oracle.key for every database.
    Move it to this database's name only when the key in it signs in here."""
    from odoo.tools import config
    old = os.path.join(config["data_dir"], "arra-oracle.key")
    if os.path.exists(path) or not os.path.exists(old):
        return
    try:
        key = open(old).read().strip()
        if env["res.users.apikeys"]._check_credentials(scope="rpc", key=key):
            os.replace(old, path)  # keeps its mtime, so the 80-day clock goes on as before
            _logger.info("pb_ai_native: ARRA Oracle key file moved to %s", path)
    except Exception:
        _logger.exception("pb_ai_native: could not check the old ARRA Oracle key file")


def ensure_arra_key(env):
    """Write a fresh key to the key file when it is missing or older than RENEW_DAYS."""
    arra = env["res.users"].sudo().with_context(active_test=False).search([("login", "=", LOGIN)], limit=1)
    if not arra:
        return False
    path = key_path(env.cr.dbname)
    _adopt_legacy_file(env, path)
    if os.path.exists(path) and time.time() - os.path.getmtime(path) < RENEW_DAYS * 86400:
        return False
    try:
        key = env["res.users.apikeys"].with_user(arra)._generate(
            "rpc", "ARRA Oracle (MCP)", fields.Datetime.now() + timedelta(days=KEY_DAYS))
        tmp = path + ".new"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        os.write(fd, (key + "\n").encode())
        os.close(fd)
        os.replace(tmp, path)  # readers see the old key or the new one, never half a file
        _logger.info("pb_ai_native: new ARRA Oracle API key written to %s", path)
        return True
    except Exception:
        _logger.exception("pb_ai_native: could not create the ARRA Oracle API key")
        return False


def post_init(env):
    Users = env["res.users"].with_context(no_reset_password=True)
    gfield = "group_ids" if "group_ids" in Users._fields else "groups_id"
    arra = Users.with_context(active_test=False).search([("login", "in", [LOGIN, "ai.agent@phonebooth.demo"])], limit=1)
    vals = {"name": "ARRA Oracle", "login": LOGIN, "active": True,  # archived by an earlier uninstall
            gfield: [(4, env.ref("base.group_user").id), (4, env.ref("sales_team.group_sale_salesman").id),
                     (4, env.ref("stock.group_stock_user").id), (4, env.ref("purchase.group_purchase_user").id),
                     (4, env.ref("pb_ai_native.group_arra_oracle").id)]}
    if arra:
        arra.write(vals)
    else:
        Users.create(vals)
    ensure_arra_key(env)


def uninstall(env):
    """Taking pb_ai_native out also takes the fence and its group away. ARRA Oracle would keep
    plain sales, stock and purchase rights and a working key, with nothing stopping it from
    confirming (module cycle check 2026-12-07). So: revoke its API keys, archive the account and
    remove this database's key file. Installing again brings the account back with a new key.
    The account and its history stay (archived, not deleted)."""
    arra = env["res.users"].with_context(active_test=False).search([("login", "=", LOGIN)])
    if not arra:
        return
    env["res.users.apikeys"].sudo().search([("user_id", "in", arra.ids)])._remove()
    arra.write({"active": False})
    path = key_path(env.cr.dbname)
    if os.path.exists(path):
        os.remove(path)
    _logger.info("pb_ai_native: uninstalled; ARRA Oracle archived, its API keys revoked, %s removed", path)
