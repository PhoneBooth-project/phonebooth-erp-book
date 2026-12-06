// Phone Booth Cider Bar app: a small front end on top of the real Odoo.
// It talks to Odoo on the same origin (the ui service proxies /web, /odoo and /json to Odoo),
// so the browser keeps Odoo's own session cookie. Every rule stays in Odoo: access rights,
// record rules, the sale and purchase workflows. This file only shows data and calls Odoo's
// own methods (action_confirm, button_confirm); it has no business logic of its own.

const $ = (sel, root = document) => root.querySelector(sel);
const view = $("#view");
const baht = new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let config = {};
let session = null;

// ---------- Odoo JSON-RPC ----------
class OdooError extends Error {}
async function rpc(path, params = {}) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ jsonrpc: "2.0", method: "call", params }),
  });
  const body = await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }));
  if (body.error) {
    const e = new OdooError(body.error.data?.message || body.error.message);
    e.expired = body.error.code === 100;
    throw e;
  }
  return body.result;
}
const call = (model, method, args = [], kwargs = {}) =>
  rpc(`/web/dataset/call_kw/${model}/${method}`, { model, method, args, kwargs });
const searchRead = (model, domain, fields, extra = {}) => call(model, "search_read", [domain], { fields, ...extra });

// ---------- small UI helpers ----------
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.dataset.show = "true";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.dataset.show = "false"), 2600);
}
// the app's own confirm box: every action that writes to Odoo asks first, with what will happen.
// Never window.confirm. Resolves true only when the person presses the action button.
function confirmBox({ title, text = "", facts = [], ok }) {
  const dlg = $("#confirm");
  $("#confirm-title").textContent = title;
  $("#confirm-text").textContent = text;
  $("#confirm-text").hidden = !text;
  $("#confirm-facts").innerHTML = facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
  $("#confirm-ok").textContent = ok;
  dlg.returnValue = "cancel";
  return new Promise((resolve) => {
    dlg.addEventListener("close", () => resolve(dlg.returnValue === "ok"), { once: true });
    dlg.showModal();
  });
}
// a click on the backdrop (outside the box) cancels
document.addEventListener("click", (e) => { if (e.target.id === "confirm") e.target.close("cancel"); });
const actionData = (o) => `data-name="${esc(o.name)}" data-partner="${esc(o.partner_id?.[1] || "")}" data-amount="${o.amount_total}"`;

const loading = () => `<div class="grid place-items-center py-20 text-ink-3"><span class="cl-spinner" aria-hidden="true"></span><span class="sr-only">กำลังโหลด</span></div>`;
// Odoo's access errors are long and joking ("อุ๊ย! ... ชนะใจผู้ดูแลระบบ"): say plainly which right is missing instead
function plainError(msg = "") {
  if (!/ไม่มีสิทธิ์เข้าถึง|not allowed to access|You are not allowed|Access Denied/i.test(msg)) return msg;
  const what = [...msg.matchAll(/^- (.+)$/gm)].map((m) => m[1].trim()).join(", ");
  const act = /'สร้าง'|create/i.test(msg) ? "สร้าง" : /'เขียน'|write/i.test(msg) ? "แก้ไข" : /'ลบ'|unlink|delete/i.test(msg) ? "ลบ" : "ดู";
  return `บัญชีนี้ไม่มีสิทธิ์${act}${what ? ` ${what}` : "ข้อมูลนี้"} ใน Odoo ให้ผู้ดูแลเพิ่มสิทธิ์ให้บัญชีนี้ แล้วลองใหม่`;
}
const errorBox = (e) => `<div class="cl-alert cl-alert--danger" role="alert"><svg class="cl-icon" aria-hidden="true"><use href="#i-alert"/></svg><div><strong>Odoo ตอบกลับว่าทำไม่ได้</strong>${esc(plainError(e.message))}</div></div>`;
const pageHead = (title, sub, action = "") => `
  <div class="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div><h1 class="text-3xl font-bold">${title}</h1>${sub ? `<p class="text-sm text-ink-3">${sub}</p>` : ""}</div>${action}
  </div>`;
const odooLink = (path, label = "เปิดใน Odoo") => `<a class="cl-btn cl-btn--ghost cl-btn--sm" href="/odoo/${path}" target="_blank" rel="noopener"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-ext"/></svg>${label}</a>`;

const SO_STATE = {
  draft: ["ร่าง", ""], sent: ["ส่งใบเสนอราคาแล้ว", "cl-chip--person"],
  sale: ["ยืนยันแล้ว", "cl-chip--confirmed"], done: ["ปิดแล้ว", "cl-chip--done"], cancel: ["ยกเลิก", "cl-chip--cancel"],
};
const PO_STATE = {
  draft: ["ร่าง", ""], sent: ["ส่งแล้ว", "cl-chip--person"], "to approve": ["รออนุมัติ", "cl-chip--person"],
  purchase: ["สั่งซื้อแล้ว", "cl-chip--confirmed"], done: ["ปิดแล้ว", "cl-chip--done"], cancel: ["ยกเลิก", "cl-chip--cancel"],
};
const chip = (map, state) => { const [t, c] = map[state] || [state, ""]; return `<span class="cl-chip ${c}">${esc(t)}</span>`; };
// ARRA Oracle accounts are the users in Odoo's group "ARRA Oracle (drafts only)" (addon pb_ai_native).
// The group, not the name, decides: the same group is what Odoo's fence checks before refusing a confirm.
const ORACLE_GROUP = "ARRA Oracle (drafts only)";
let oracle = { users: new Set(), partners: new Set() };
async function loadOracle() {
  try {
    const rows = await searchRead("res.users", [["group_ids.name", "=", ORACLE_GROUP]], ["partner_id"], { context: { active_test: false } });
    oracle = { users: new Set(rows.map((u) => u.id)), partners: new Set(rows.map((u) => u.partner_id[0])) };
  } catch { /* without the addon nobody is marked */ }
}
const isAI = (user) => oracle.users.has(user?.[0]);
const aiChip = (text) => `<span class="cl-chip cl-chip--ai cl-chip--icon"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-bot"/></svg>${text}</span>`;
const who = (user) => isAI(user)
  ? aiChip(`ร่างโดย ${esc(user[1])}`)
  : `<span class="text-xs text-ink-3">โดย ${esc(user?.[1] || "-")}</span>`;
const when = (utc) => new Date(utc.replace(" ", "T") + "Z").toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const plain = (html) => { const d = document.createElement("div"); d.innerHTML = html || ""; return d.textContent.replace(/\s+/g, " ").trim(); };

// local midnight as Odoo's UTC datetime string
function todayStartUTC() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 19).replace("T", " ");
}

// ---------- stock levels (shared by home and stock) ----------
async function stockLevels() {
  const [products, points] = await Promise.all([
    searchRead("product.product", [["is_storable", "=", true]], ["name", "default_code", "qty_available", "uom_id"], { order: "default_code" }),
    searchRead("stock.warehouse.orderpoint", [], ["product_id", "product_min_qty"]),
  ]);
  const min = Object.fromEntries(points.map((p) => [p.product_id[0], p.product_min_qty]));
  return products.map((p) => {
    const m = min[p.id] ?? 0;
    const level = p.qty_available <= 0 ? "out" : p.qty_available <= m ? "low" : "ok";
    return { ...p, min: m, level };
  });
}

// ---------- pages ----------
async function pageHome() {
  const since = todayStartUTC();
  const [today, drafts, pos, stock, recent] = await Promise.all([
    searchRead("sale.order", [["state", "=", "sale"], ["date_order", ">=", since]], ["amount_total"]),
    call("sale.order", "search_count", [[["state", "in", ["draft", "sent"]]]]),
    call("purchase.order", "search_count", [[["state", "in", ["draft", "sent", "to approve"]]]]),
    stockLevels(),
    searchRead("sale.order", [], ["name", "partner_id", "amount_total", "state", "date_order"], { order: "date_order desc", limit: 6 }),
  ]);
  const total = today.reduce((s, o) => s + o.amount_total, 0);
  const low = stock.filter((p) => p.level !== "ok");
  view.innerHTML = pageHead("หน้าแรก", `สวัสดี ${esc(session.name)} · ${new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "short" })}`,
    `<a class="cl-btn cl-btn--primary" href="#sales/new"><svg class="cl-icon" aria-hidden="true"><use href="#i-plus"/></svg>ใบเสนอราคาใหม่</a>`) + `
    <div class="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-4">
      <a class="cl-card cl-kpi hover:shadow-md" href="#sales"><span class="cl-kpi__label">ยอดขายที่ยืนยันวันนี้</span><span class="cl-kpi__value">${baht.format(total)}</span><span class="cl-kpi__delta">${today.length} ออเดอร์</span></a>
      <a class="cl-card cl-kpi hover:shadow-md" href="#approve"><span class="cl-kpi__label">รอคนอนุมัติ</span><span class="cl-kpi__value">${drafts + pos}</span><span class="cl-kpi__delta">ขาย ${drafts} · ซื้อ ${pos}</span></a>
      <a class="cl-card cl-kpi hover:shadow-md" href="#stock"><span class="cl-kpi__label">ของใกล้หมด</span><span class="cl-kpi__value">${low.length}</span><span class="cl-kpi__delta ${low.length ? "cl-kpi__delta--down" : ""}">${low.length ? esc(low.map((p) => p.name).slice(0, 2).join(", ")) : "พอทุกตัว"}</span></a>
    </div>
    <h2 class="mt-10 mb-3 text-xl font-bold">ออเดอร์ล่าสุด</h2>
    ${orderTable(recent)}`;
}

function orderTable(rows, withActions = false) {
  if (!rows.length) return `<div class="cl-card text-ink-2">ยังไม่มีออเดอร์</div>`;
  return `<div class="cl-table-wrap"><table class="cl-table">
    <thead><tr><th scope="col">เลขที่</th><th scope="col">ลูกค้า</th><th scope="col" class="cl-num">ยอด</th><th scope="col">สถานะ</th>${withActions ? `<th scope="col"><span class="sr-only">ทำ</span></th>` : ""}</tr></thead>
    <tbody>${rows.map((o) => `<tr>
      <td class="cl-mono"><a href="/odoo/sales/${o.id}" target="_blank" rel="noopener">${esc(o.name)}</a></td>
      <td>${esc(o.partner_id?.[1])}</td><td class="cl-num">${money.format(o.amount_total)}</td><td>${chip(SO_STATE, o.state)}</td>
      ${withActions ? `<td class="text-right">${["draft", "sent"].includes(o.state) ? `<button class="cl-btn cl-btn--secondary cl-btn--sm" type="button" data-confirm-so="${o.id}" ${actionData(o)}>ยืนยันออเดอร์</button>` : ""}</td>` : ""}
    </tr>`).join("")}</tbody></table></div>`;
}

async function pageSales() {
  const rows = await searchRead("sale.order", [], ["name", "partner_id", "amount_total", "state"], { order: "id desc", limit: 50 });
  view.innerHTML = pageHead("ขาย", "ใบเสนอราคาและออเดอร์ทั้งหมดจาก Odoo",
    `<div class="flex gap-2">${odooLink("sales")}<a class="cl-btn cl-btn--primary" href="#sales/new"><svg class="cl-icon" aria-hidden="true"><use href="#i-plus"/></svg>ใบเสนอราคาใหม่</a></div>`) + orderTable(rows, true);
}

async function pageNewQuote() {
  const [partners, products] = await Promise.all([
    searchRead("res.partner", [["customer_rank", ">", 0]], ["name"], { order: "name", limit: 80 }),
    searchRead("product.product", [["sale_ok", "=", true]], ["name", "list_price"], { order: "default_code" }),
  ]);
  const productOptions = products.map((p) => `<option value="${p.id}" data-price="${p.list_price}">${esc(p.name)} · ${baht.format(p.list_price)}</option>`).join("");
  const line = () => `<div class="grid grid-cols-[minmax(0,1fr)_96px_auto] items-end gap-2" data-line>
      <div class="cl-field"><label class="cl-label">สินค้า</label><select class="cl-select" name="product">${productOptions}</select></div>
      <div class="cl-field"><label class="cl-label">จำนวน</label><input class="cl-input" name="qty" type="number" min="1" step="1" value="1" inputmode="numeric"></div>
      <button class="cl-btn cl-btn--ghost cl-btn--icon" type="button" data-remove aria-label="ลบรายการนี้">×</button>
    </div>`;
  view.innerHTML = pageHead("ใบเสนอราคาใหม่", "บันทึกแล้วจะเป็นใบเสนอราคา (ร่าง) ใน Odoo จนกว่าคนจะกดยืนยัน") + `
    <form id="quote" class="cl-card grid max-w-[720px] gap-5">
      <div class="cl-field"><label class="cl-label" for="q-partner">ลูกค้า</label>
        <select class="cl-select" id="q-partner" name="partner" required>${partners.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></div>
      <div class="grid gap-3" id="lines">${line()}</div>
      <button class="cl-btn cl-btn--secondary cl-btn--sm justify-self-start" type="button" id="add-line"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-plus"/></svg>เพิ่มรายการ</button>
      <div class="flex items-baseline justify-between border-t border-line pt-4"><span class="text-ink-2">รวมโดยประมาณ (ก่อนภาษี)</span><span class="text-2xl font-bold tabular-nums" id="q-total"></span></div>
      <div class="flex flex-wrap gap-2"><button class="cl-btn cl-btn--primary" type="submit">บันทึกใบเสนอราคา</button><a class="cl-btn cl-btn--ghost" href="#sales">ยกเลิก</a></div>
    </form>`;
  const form = $("#quote"), lines = $("#lines");
  const total = () => {
    let t = 0;
    lines.querySelectorAll("[data-line]").forEach((l) => {
      t += Number(l.querySelector("select").selectedOptions[0]?.dataset.price || 0) * Number(l.querySelector("input").value || 0);
    });
    $("#q-total").textContent = baht.format(t);
  };
  $("#add-line").onclick = () => { lines.insertAdjacentHTML("beforeend", line()); total(); };
  lines.addEventListener("click", (e) => { if (e.target.closest("[data-remove]") && lines.children.length > 1) { e.target.closest("[data-line]").remove(); total(); } });
  lines.addEventListener("input", total);
  total();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    const rows = [...lines.querySelectorAll("[data-line]")];
    const sure = await confirmBox({
      title: "บันทึกใบเสนอราคานี้ไหม?",
      text: "Odoo จะสร้างใบเสนอราคาสถานะร่าง ยังไม่ตัดสต็อก จนกว่าจะมีคนกดยืนยันในหน้าอนุมัติ",
      facts: [["ลูกค้า", form.partner.selectedOptions[0]?.text || "-"],
        ["รายการ", rows.map((l) => `${l.querySelector("select").selectedOptions[0]?.text} × ${l.querySelector("input").value}`).join(", ")],
        ["รวมโดยประมาณ", $("#q-total").textContent]],
      ok: "บันทึกใบเสนอราคา",
    });
    if (!sure) return;
    btn.setAttribute("aria-busy", "true");
    try {
      const order_line = rows.map((l) => [0, 0, {
        product_id: Number(l.querySelector("select").value), product_uom_qty: Number(l.querySelector("input").value),
      }]);
      const id = await call("sale.order", "create", [{ partner_id: Number(form.partner.value), order_line }]);
      const [so] = await searchRead("sale.order", [["id", "=", id]], ["name"]);
      toast(`สร้าง ${so.name} ใน Odoo แล้ว รอยืนยัน`);
      location.hash = "#approve";
    } catch (err) {
      form.insertAdjacentHTML("afterbegin", errorBox(err));
    } finally { btn.removeAttribute("aria-busy"); }
  };
}

async function pageStock() {
  const rows = await stockLevels();
  view.innerHTML = pageHead("สต็อก", "จำนวนคงเหลือจริงในคลังของ Odoo เทียบกับจุดสั่งซื้อ", odooLink("inventory")) + `
    <div class="cl-search mb-4 max-w-[420px]"><svg class="cl-icon" aria-hidden="true"><use href="#i-search"/></svg><input class="cl-input" type="search" placeholder="ค้นหาสินค้า" aria-label="ค้นหาสินค้า" id="stock-q"></div>
    <ul class="cl-card grid p-0" id="stock-list">${rows.map((p) => {
      const pct = Math.max(4, Math.min(100, p.min ? (p.qty_available / (p.min * 3)) * 100 : 100));
      const state = p.level === "out" ? `<span class="cl-chip cl-chip--cancel">หมด</span>` : p.level === "low" ? `<span class="cl-chip cl-chip--person">ใกล้หมด</span>` : "";
      return `<li class="grid gap-2 border-b border-line px-5 py-4 last:border-b-0" data-name="${esc((p.name + " " + (p.default_code || "")).toLowerCase())}">
        <div class="flex flex-wrap items-baseline justify-between gap-3"><span class="font-semibold">${esc(p.name)}</span>
          <span class="flex items-center gap-2">${state}<span class="tabular-nums text-ink-2">${num.format(p.qty_available)} ${esc(p.uom_id?.[1] || "")}</span></span></div>
        <div class="cl-meter ${p.level === "ok" ? "" : "cl-meter--" + p.level}" style="--value:${pct}%"><span></span></div>
        <span class="text-xs text-ink-3">จุดสั่งซื้อ ${num.format(p.min)} · รหัส ${esc(p.default_code || "-")}</span>
      </li>`;
    }).join("")}</ul>`;
  $("#stock-q").oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    view.querySelectorAll("#stock-list > li").forEach((li) => (li.hidden = q && !li.dataset.name.includes(q)));
  };
}

async function pageApprove() {
  const [sos, pos] = await Promise.all([
    searchRead("sale.order", [["state", "in", ["draft", "sent"]]], ["name", "partner_id", "amount_total", "create_uid", "order_line"], { order: "id desc" }),
    searchRead("purchase.order", [["state", "in", ["draft", "sent", "to approve"]]], ["name", "partner_id", "amount_total", "create_uid", "state"], { order: "id desc" }),
  ]);
  const item = (o, kind) => `<li class="grid gap-2 border-b border-line py-4 last:border-b-0">
      <div class="flex items-center justify-between gap-3"><a class="cl-mono" href="/odoo/${kind === "so" ? "sales" : "purchase"}/${o.id}" target="_blank" rel="noopener">${esc(o.name)}</a><span class="font-bold tabular-nums">${baht.format(o.amount_total)}</span></div>
      <span class="text-sm">${esc(o.partner_id?.[1])}</span>
      <div class="flex flex-wrap items-center gap-2">${who(o.create_uid)}
        <button class="cl-btn cl-btn--secondary cl-btn--sm ml-auto" type="button" ${actionData(o)} ${kind === "so" ? `data-confirm-so="${o.id}">ยืนยันออเดอร์` : `data-confirm-po="${o.id}">อนุมัติใบสั่งซื้อ`}</button></div>
    </li>`;
  view.innerHTML = pageHead("อนุมัติ", "งานที่ร่างไว้รอคนกด: กดแล้ว Odoo ยืนยันจริง ตัดสต็อกและสร้างงานถัดไปตามขั้นตอนของ Odoo") + `
    <div class="grid items-start gap-6 lg:grid-cols-2">
      <section class="cl-card"><div class="mb-1 flex items-center justify-between"><h2 class="text-lg font-bold">ใบเสนอราคารอยืนยัน</h2><span class="cl-chip cl-chip--person">${sos.length} รายการ</span></div>
        ${sos.length ? `<ul>${sos.map((o) => item(o, "so")).join("")}</ul>` : `<p class="py-6 text-ink-2">ไม่มีงานค้าง</p>`}</section>
      <section class="cl-card"><div class="mb-1 flex items-center justify-between"><h2 class="text-lg font-bold">ใบสั่งซื้อรออนุมัติ</h2><span class="cl-chip cl-chip--person">${pos.length} รายการ</span></div>
        ${pos.length ? `<ul>${pos.map((o) => item(o, "po")).join("")}</ul>` : `<p class="py-6 text-ink-2">ไม่มีงานค้าง</p>`}</section>
    </div>
    <p class="mt-6 max-w-[72ch] text-sm text-ink-3">ARRA Oracle ร่างงานได้ แต่การยืนยันขายและอนุมัติซื้อต้องเป็นคนกด สิทธิ์ของแต่ละบัญชีมาจาก Odoo ถ้าบัญชีนี้ไม่มีสิทธิ์ Odoo จะปฏิเสธและแอปจะแสดงเหตุผล</p>`;
}

// two records of who did what: every MCP call (pb.mcp.call, written by the addon) and the
// chatter of sales and purchases (Odoo's own history: created, confirmed, state changes)
const MCP_METHOD = { "tools/call": "เรียกเครื่องมือ", "tools/list": "ดูรายการเครื่องมือ", "oauth/token": "ได้สิทธิ์ OAuth", "oauth/register": "ลงทะเบียนแอป" };
async function pageLog() {
  const [calls, msgs] = await Promise.all([
    searchRead("pb.mcp.call", [], ["create_date", "user_id", "method", "tool", "arguments", "ok", "error", "duration_ms", "record_ref"], { order: "id desc", limit: 40 })
      .catch(() => null),
    searchRead("mail.message", [["model", "in", ["sale.order", "purchase.order"]], ["message_type", "in", ["notification", "tracking", "comment"]]],
      ["date", "author_id", "model", "res_id", "record_name", "body"], { order: "id desc", limit: 40 }),
  ]);
  const callRows = (calls || []).map((c) => `<tr>
      <td class="whitespace-nowrap text-ink-2">${when(c.create_date)}</td>
      <td>${isAI(c.user_id) ? aiChip(esc(c.user_id[1])) : esc(c.user_id?.[1])}</td>
      <td><span class="block max-w-[44ch] truncate font-semibold">${esc(c.tool || "-")}</span><span class="block max-w-[44ch] truncate text-xs text-ink-3" title="${esc(c.arguments || "")}">${esc(MCP_METHOD[c.method] || c.method)}${c.arguments && c.arguments !== "{}" ? ` · <span class="cl-mono">${esc(c.arguments)}</span>` : ""}</span></td>
      <td>${c.ok ? `<span class="cl-chip cl-chip--confirmed">สำเร็จ</span>` : `<span class="cl-chip cl-chip--cancel">ถูกปฏิเสธ</span><span class="block text-xs text-ink-3">${esc(c.error || "")}</span>`}
        ${c.record_ref ? `<span class="block max-w-[24ch] truncate text-xs text-ink-3" title="${esc(c.record_ref)}">${esc(c.record_ref)}</span>` : ""}</td>
      <td class="cl-num text-ink-2">${c.duration_ms} ms</td>
    </tr>`).join("");
  const msgItem = (m) => {
    const path = m.model === "sale.order" ? "sales" : "purchase";
    const ai = oracle.partners.has(m.author_id?.[0]);
    return `<li class="grid gap-1 border-b border-line py-3 last:border-b-0">
      <div class="flex flex-wrap items-center gap-2"><a class="cl-mono" href="/odoo/${path}/${m.res_id}" target="_blank" rel="noopener">${esc(m.record_name)}</a>
        ${ai ? aiChip(esc(m.author_id[1])) : `<span class="text-sm font-semibold">${esc(m.author_id?.[1] || "-")}</span>`}
        <span class="ml-auto text-xs text-ink-3">${when(m.date)}</span></div>
      <span class="text-sm text-ink-2">${esc(plain(m.body)) || "-"}</span></li>`;
  };
  view.innerHTML = pageHead("บันทึก", "ใครทำอะไร เมื่อไร: ทุกครั้งที่ ARRA Oracle หรือแอปอื่นเรียก Odoo ผ่าน MCP และประวัติของใบขายกับใบซื้อใน Odoo") + `
    <section class="mb-10">
      <h2 class="mb-1 text-xl font-bold">การเรียกผ่าน MCP</h2>
      <p class="mb-3 max-w-[72ch] text-sm text-ink-3">เขียนโดย Odoo ทุกครั้งที่มีการเรียก ทั้งที่สำเร็จและที่ถูกปฏิเสธ แก้หรือลบจากแอปไม่ได้</p>
      ${calls === null ? `<div class="cl-card text-ink-2">บัญชีนี้ไม่มีสิทธิ์ดูบันทึก MCP หรือ Odoo ยังไม่ได้ติดตั้ง pb_ai_native</div>`
        : calls.length ? `<div class="cl-table-wrap"><table class="cl-table">
        <thead><tr><th scope="col">เวลา</th><th scope="col">บัญชี</th><th scope="col">เครื่องมือ</th><th scope="col">ผล</th><th scope="col" class="cl-num">ใช้เวลา</th></tr></thead>
        <tbody>${callRows}</tbody></table></div>` : `<div class="cl-card text-ink-2">ยังไม่มีการเรียก</div>`}
    </section>
    <section>
      <div class="mb-3 flex flex-wrap items-end justify-between gap-3"><h2 class="text-xl font-bold">ประวัติใบขายและใบซื้อ</h2>${odooLink("sales")}</div>
      <div class="cl-card">${msgs.length ? `<ul>${msgs.map(msgItem).join("")}</ul>` : `<p class="py-6 text-ink-2">ยังไม่มีประวัติ</p>`}</div>
    </section>`;
}

// confirm buttons on any page: Odoo's own workflow methods
view.addEventListener("click", async (e) => {
  const so = e.target.closest("[data-confirm-so]"), po = e.target.closest("[data-confirm-po]");
  const btn = so || po;
  if (!btn || btn.getAttribute("aria-busy") === "true") return;
  const facts = [["เลขที่", btn.dataset.name], [so ? "ลูกค้า" : "ผู้ขาย", btn.dataset.partner], ["ยอด", baht.format(Number(btn.dataset.amount || 0))]];
  const sure = await confirmBox(so
    ? { title: `ยืนยันออเดอร์ ${btn.dataset.name}?`, text: "ใบเสนอราคาจะเป็นคำสั่งขายจริงใน Odoo และสร้างใบส่งของ ย้อนกลับได้ด้วยการยกเลิกใน Odoo เท่านั้น", facts, ok: "ยืนยันออเดอร์" }
    : { title: `อนุมัติใบสั่งซื้อ ${btn.dataset.name}?`, text: "Odoo จะออกใบสั่งซื้อจริงถึงผู้ขาย และรอรับของเข้าคลัง", facts, ok: "อนุมัติใบสั่งซื้อ" });
  if (!sure) return;
  btn.setAttribute("aria-busy", "true");
  try {
    if (so) await call("sale.order", "action_confirm", [[Number(so.dataset.confirmSo)]]);
    else await call("purchase.order", "button_confirm", [[Number(po.dataset.confirmPo)]]);
    toast(so ? "ยืนยันออเดอร์ใน Odoo แล้ว" : "อนุมัติใบสั่งซื้อใน Odoo แล้ว");
    route();
  } catch (err) {
    btn.removeAttribute("aria-busy");
    view.insertAdjacentHTML("afterbegin", errorBox(err));
  }
});


// ---------- photos as proof (ir.attachment on the record) ----------
// Any record can carry photos: a delivery its proof of delivery, a purchase its receipt.
// The phone's camera opens directly (capture). Photos are shrunk to 1600 px JPEG before upload.
async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
  const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(blob); });
  return { b64, kb: Math.round(blob.size / 1024) };
}
async function photoBlock(model, id, title, hint) {
  const files = await searchRead("ir.attachment", [["res_model", "=", model], ["res_id", "=", id], ["mimetype", "=like", "image/%"]],
    ["name", "create_date", "create_uid"], { order: "id desc" });
  return `<section class="cl-card grid gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2"><h2 class="text-lg font-bold">${title}</h2>
      <label class="cl-btn cl-btn--secondary cl-btn--sm cursor-pointer"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-plus"/></svg>เพิ่มรูป
        <input class="sr-only" type="file" accept="image/*" capture="environment" data-upload="${model}:${id}" data-title="${esc(title)}"></label></div>
    <p class="text-sm text-ink-3">${hint}</p>
    ${files.length ? `<ul class="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">${files.map((f) => `<li class="grid gap-1">
      <a href="/web/content/${f.id}" target="_blank" rel="noopener"><img class="aspect-square w-full rounded-control border border-line object-cover" src="/web/image/${f.id}/320x320" alt="${esc(f.name)}" loading="lazy"></a>
      <span class="text-xs text-ink-3">${when(f.create_date)} · ${esc(f.create_uid?.[1] || "")}</span></li>`).join("")}</ul>`
      : `<p class="rounded-control border border-dashed border-line-strong p-4 text-sm text-ink-2">ยังไม่มีรูป</p>`}
  </section>`;
}
view.addEventListener("change", async (e) => {
  const input = e.target.closest("[data-upload]");
  if (!input?.files?.[0]) return;
  const file = input.files[0];
  const [model, id] = input.dataset.upload.split(":");
  const sure = await confirmBox({ title: "แนบรูปนี้ไหม?", text: "รูปจะเก็บใน Odoo ติดกับเอกสารนี้ ทุกคนที่เห็นเอกสารจะเห็นรูป",
    facts: [["ไฟล์", file.name], ["แนบที่", input.dataset.title]], ok: "แนบรูป" });
  if (!sure) { input.value = ""; return; }
  try {
    const { b64, kb } = await shrink(file);
    await call("ir.attachment", "create", [{ name: file.name.replace(/\.[^.]+$/, "") + ".jpg", raw: b64, mimetype: "image/jpeg", res_model: model, res_id: Number(id) }]);
    toast(`แนบรูปแล้ว (${kb} KB)`);
    route();
  } catch (err) { view.insertAdjacentHTML("afterbegin", errorBox(err)); }
});

// ---------- deliveries: carrier, tracking number, the parcel's trail ----------
const SHIP_STATUS = {
  waiting: ["รอส่ง", ""], handed_over: ["ส่งมอบให้ขนส่งแล้ว", "cl-chip--person"], in_transit: ["ระหว่างทาง", "cl-chip--person"],
  out_for_delivery: ["กำลังนำส่ง", "cl-chip--person"], delivered: ["ส่งถึงแล้ว", "cl-chip--confirmed"],
  failed: ["ส่งไม่สำเร็จ", "cl-chip--cancel"], returned: ["ตีกลับ", "cl-chip--cancel"],
};
const PICK_FIELDS = ["name", "origin", "partner_id", "carrier_id", "carrier_tracking_ref", "scheduled_date", "date_done", "state", "pb_status", "pb_delivered_at", "picking_type_code"];
const dateOnly = (utc) => (utc ? new Date(utc.replace(" ", "T") + "Z").toLocaleDateString("th-TH", { day: "numeric", month: "short" }) : "-");
const toUTC = (local) => new Date(local).toISOString().slice(0, 19).replace("T", " ");
const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

async function pageShip() {
  const rows = await searchRead("stock.picking", [["picking_type_code", "=", "outgoing"], ["state", "!=", "cancel"]], PICK_FIELDS, { order: "id desc", limit: 50 });
  view.innerHTML = pageHead("ส่งของ", "ใบส่งของจากออเดอร์ที่ยืนยันแล้ว: ส่งกับขนส่งเจ้าไหน เลขพัสดุ ออกวันไหน ถึงวันไหน และตอนนี้อยู่ไหน", odooLink("inventory")) +
    (rows.length ? `<div class="cl-table-wrap"><table class="cl-table">
      <thead><tr><th scope="col">ใบส่งของ</th><th scope="col">ลูกค้า</th><th scope="col">ขนส่ง</th><th scope="col">ส่งออก</th><th scope="col">ถึง</th><th scope="col">สถานะ</th></tr></thead>
      <tbody>${rows.map((p) => `<tr>
        <td><a class="cl-mono" href="#ship/${p.id}">${esc(p.name)}</a><span class="block text-xs text-ink-3">${esc(p.origin || "")}</span></td>
        <td>${esc(p.partner_id?.[1] || "-")}</td>
        <td>${esc(p.carrier_id?.[1] || "-")}${p.carrier_tracking_ref ? `<span class="cl-mono block text-xs text-ink-3">${esc(p.carrier_tracking_ref)}</span>` : ""}</td>
        <td class="whitespace-nowrap">${dateOnly(p.date_done)}</td><td class="whitespace-nowrap">${dateOnly(p.pb_delivered_at)}</td>
        <td>${chip(SHIP_STATUS, p.pb_status)}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="cl-card text-ink-2">ยังไม่มีใบส่งของ ยืนยันออเดอร์ในหน้าอนุมัติแล้ว Odoo จะสร้างให้</div>`);
}

async function pageShipOne(id) {
  const [[p], carriers, events] = await Promise.all([
    searchRead("stock.picking", [["id", "=", id]], PICK_FIELDS),
    searchRead("delivery.carrier", [], ["name"], { order: "name" }),
    searchRead("pb.shipment.event", [["picking_id", "=", id]], ["at", "status", "location", "note", "create_uid"], { order: "at desc, id desc" }),
  ]);
  if (!p) throw new Error("ไม่พบใบส่งของนี้");
  const done = p.state === "done";
  const photos = await photoBlock("stock.picking", id, "รูปหลักฐานการส่ง", "ถ่ายกล่องก่อนส่ง ใบรับของขนส่ง หรือรูปตอนส่งถึงลูกค้า");
  view.innerHTML = pageHead(`ใบส่งของ ${esc(p.name)}`, `${esc(p.origin || "")} · ${esc(p.partner_id?.[1] || "")}`,
    `<div class="flex gap-2"><a class="cl-btn cl-btn--ghost cl-btn--sm" href="#ship">← ส่งของทั้งหมด</a>${odooLink("action-stock.action_picking_tree_all/" + id)}</div>`) + `
    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div class="grid gap-6">
        <section class="cl-card grid gap-4">
          <div class="flex items-center justify-between"><h2 class="text-lg font-bold">ขนส่ง</h2>${chip(SHIP_STATUS, p.pb_status)}</div>
          <dl class="cl-dialog__facts"><dt>ส่งออก</dt><dd>${p.date_done ? when(p.date_done) : "ยังไม่ส่ง"}</dd><dt>ถึงลูกค้า</dt><dd>${p.pb_delivered_at ? when(p.pb_delivered_at) : "-"}</dd></dl>
          <form id="carrier-form" class="grid gap-3">
            <div class="cl-field"><label class="cl-label" for="s-carrier">ขนส่ง</label><select class="cl-select" id="s-carrier" name="carrier"><option value="">ยังไม่เลือก</option>
              ${carriers.map((c) => `<option value="${c.id}" ${p.carrier_id?.[0] === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
            <div class="cl-field"><label class="cl-label" for="s-ref">เลขพัสดุ</label><input class="cl-input cl-mono" id="s-ref" name="ref" value="${esc(p.carrier_tracking_ref || "")}" autocomplete="off"></div>
            <div class="flex flex-wrap gap-2"><button class="cl-btn cl-btn--secondary" type="submit" name="act" value="save">บันทึกขนส่ง</button>
              ${done ? "" : `<button class="cl-btn cl-btn--primary" type="submit" name="act" value="ship">ส่งของออก</button>`}</div>
          </form>
        </section>
        ${photos}
      </div>
      <section class="cl-card grid gap-4">
        <h2 class="text-lg font-bold">เส้นทางพัสดุ</h2>
        ${events.length ? `<ol class="grid gap-0">${events.map((e, i) => `<li class="relative grid gap-0.5 border-l-2 ${i ? "border-line" : "border-primary"} pb-4 pl-4">
          <span class="absolute -left-[7px] top-1 size-3 rounded-full ${i ? "bg-line-strong" : "bg-primary"}"></span>
          <span class="flex flex-wrap items-center gap-2">${chip(SHIP_STATUS, e.status)}<span class="text-xs text-ink-3">${when(e.at)}</span></span>
          <span class="text-sm font-semibold">${esc(e.location || "")}</span>${e.note ? `<span class="text-sm text-ink-2">${esc(e.note)}</span>` : ""}
          <span class="text-xs text-ink-3">บันทึกโดย ${esc(e.create_uid?.[1] || "")}</span></li>`).join("")}</ol>`
          : `<p class="text-sm text-ink-2">ยังไม่มีความเคลื่อนไหว กด "ส่งของออก" แล้ว Odoo จะลงจุดแรกให้</p>`}
        ${done ? `<form id="event-form" class="grid gap-3 border-t border-line pt-4">
          <h3 class="font-bold">อัปเดตสถานะพัสดุ</h3>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="cl-field"><label class="cl-label" for="e-status">สถานะ</label><select class="cl-select" id="e-status" name="status">
              ${Object.entries(SHIP_STATUS).filter(([k]) => k !== "waiting" && k !== "handed_over").map(([k, [t]]) => `<option value="${k}">${t}</option>`).join("")}</select></div>
            <div class="cl-field"><label class="cl-label" for="e-at">เวลา</label><input class="cl-input" id="e-at" name="at" type="datetime-local" value="${nowLocal()}" required></div>
          </div>
          <div class="cl-field"><label class="cl-label" for="e-loc">ที่ไหน</label><input class="cl-input" id="e-loc" name="location" placeholder="เช่น ศูนย์คัดแยก เชียงใหม่" required></div>
          <div class="cl-field"><label class="cl-label" for="e-note">หมายเหตุ</label><input class="cl-input" id="e-note" name="note"></div>
          <button class="cl-btn cl-btn--secondary justify-self-start" type="submit">เพิ่มสถานะ</button>
        </form>` : ""}
      </section>
    </div>`;

  $("#carrier-form").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, act = e.submitter?.value;
    const carrier = f.carrier.selectedOptions[0]?.text, ref = f.ref.value.trim();
    if (act === "ship" && !f.carrier.value) { f.insertAdjacentHTML("afterbegin", errorBox(new Error("เลือกขนส่งก่อนส่งของออก"))); return; }
    const sure = await confirmBox(act === "ship"
      ? { title: `ส่งของ ${p.name} ออกไหม?`, text: "Odoo จะตัดสต็อกออกจากคลังจริง และลงจุดแรกของเส้นทางว่า ส่งมอบให้ขนส่งแล้ว", facts: [["ลูกค้า", p.partner_id?.[1] || "-"], ["ขนส่ง", carrier], ["เลขพัสดุ", ref || "-"]], ok: "ส่งของออก" }
      : { title: "บันทึกขนส่งไหม?", facts: [["ใบส่งของ", p.name], ["ขนส่ง", f.carrier.value ? carrier : "-"], ["เลขพัสดุ", ref || "-"]], ok: "บันทึก" });
    if (!sure) return;
    try {
      await call("stock.picking", "write", [[id], { carrier_id: Number(f.carrier.value) || false, carrier_tracking_ref: ref || false }]);
      if (act === "ship") {
        const res = await call("stock.picking", "button_validate", [[id]]);
        if (res && typeof res === "object") throw new Error("Odoo ต้องการข้อมูลเพิ่ม (เช่น ส่งไม่ครบจำนวน) เปิดใบนี้ใน Odoo เพื่อทำต่อ");
        toast(`ส่งของ ${p.name} ออกแล้ว`);
      } else toast("บันทึกขนส่งแล้ว");
      route();
    } catch (err) { f.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
  const ev = $("#event-form");
  if (ev) ev.onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const sure = await confirmBox({ title: "เพิ่มสถานะพัสดุไหม?", facts: [["ใบส่งของ", p.name], ["สถานะ", f.status.selectedOptions[0].text], ["ที่ไหน", f.location.value], ["เวลา", new Date(f.at.value).toLocaleString("th-TH")]], ok: "เพิ่มสถานะ" });
    if (!sure) return;
    try {
      await call("pb.shipment.event", "create", [{ picking_id: id, status: f.status.value, at: toUTC(f.at.value), location: f.location.value.trim(), note: f.note.value.trim() || false }]);
      toast("เพิ่มสถานะแล้ว");
      route();
    } catch (err) { f.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
}

// ---------- purchases: what we bought, the receipt as proof, receiving the goods ----------
async function pageBuy() {
  const rows = await searchRead("purchase.order", [["state", "!=", "cancel"]], ["name", "partner_id", "amount_total", "state", "date_order", "receipt_status"], { order: "id desc", limit: 50 });
  const files = rows.length ? await searchRead("ir.attachment", [["res_model", "=", "purchase.order"], ["res_id", "in", rows.map((r) => r.id)], ["mimetype", "=like", "image/%"]], ["res_id"]) : [];
  const n = {};
  files.forEach((f) => (n[f.res_id] = (n[f.res_id] || 0) + 1));
  view.innerHTML = pageHead("ซื้อ", "ใบสั่งซื้อจากผู้ขาย พร้อมรูปหลักฐานการซื้อ และการรับของเข้าคลัง", odooLink("purchase")) +
    (rows.length ? `<div class="cl-table-wrap"><table class="cl-table">
      <thead><tr><th scope="col">เลขที่</th><th scope="col">ผู้ขาย</th><th scope="col" class="cl-num">ยอด</th><th scope="col">สถานะ</th><th scope="col">หลักฐาน</th></tr></thead>
      <tbody>${rows.map((o) => `<tr><td><a class="cl-mono" href="#buy/${o.id}">${esc(o.name)}</a></td><td>${esc(o.partner_id?.[1])}</td>
        <td class="cl-num">${money.format(o.amount_total)}</td><td>${chip(PO_STATE, o.state)}${o.receipt_status === "full" ? ` <span class="cl-chip cl-chip--done">รับของครบ</span>` : ""}</td>
        <td>${n[o.id] ? `<span class="cl-chip cl-chip--confirmed">${n[o.id]} รูป</span>` : `<span class="cl-chip cl-chip--cancel">ยังไม่มี</span>`}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="cl-card text-ink-2">ยังไม่มีใบสั่งซื้อ</div>`);
}

async function pageBuyOne(id) {
  const [[o], lines, picks] = await Promise.all([
    searchRead("purchase.order", [["id", "=", id]], ["name", "partner_id", "amount_total", "state", "date_order", "create_uid"]),
    searchRead("purchase.order.line", [["order_id", "=", id]], ["product_id", "product_qty", "qty_received", "price_unit", "price_subtotal"]),
    searchRead("stock.picking", [["purchase_id", "=", id]], ["name", "state", "date_done", "scheduled_date"]).catch(() => []),
  ]);
  if (!o) throw new Error("ไม่พบใบสั่งซื้อนี้");
  const photos = await photoBlock("purchase.order", id, "หลักฐานการซื้อ", "รูปใบเสร็จ ใบกำกับภาษี สลิปโอนเงิน หรือของที่ได้รับ");
  view.innerHTML = pageHead(`ใบสั่งซื้อ ${esc(o.name)}`, `${esc(o.partner_id?.[1] || "")} · ${chip(PO_STATE, o.state)}`,
    `<div class="flex gap-2"><a class="cl-btn cl-btn--ghost cl-btn--sm" href="#buy">← ซื้อทั้งหมด</a>${odooLink("purchase/" + id)}</div>`) + `
    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div class="grid gap-6">
        <section class="cl-card grid gap-3"><h2 class="text-lg font-bold">รายการ</h2>
          <div class="cl-table-wrap"><table class="cl-table"><thead><tr><th scope="col">สินค้า</th><th scope="col" class="cl-num">สั่ง</th><th scope="col" class="cl-num">รับแล้ว</th><th scope="col" class="cl-num">รวม</th></tr></thead>
          <tbody>${lines.map((l) => `<tr><td>${esc(l.product_id?.[1])}</td><td class="cl-num">${num.format(l.product_qty)}</td><td class="cl-num">${num.format(l.qty_received)}</td><td class="cl-num">${money.format(l.price_subtotal)}</td></tr>`).join("")}</tbody></table></div>
          <div class="flex items-baseline justify-between border-t border-line pt-3"><span class="text-ink-2">ยอดรวม</span><span class="text-xl font-bold tabular-nums">${baht.format(o.amount_total)}</span></div>
          ${["draft", "sent", "to approve"].includes(o.state) ? `<button class="cl-btn cl-btn--primary justify-self-start" type="button" data-confirm-po="${o.id}" ${actionData(o)}>อนุมัติใบสั่งซื้อ</button>` : ""}
        </section>
        <section class="cl-card grid gap-3"><h2 class="text-lg font-bold">รับของเข้าคลัง</h2>
          ${picks.length ? `<ul>${picks.map((k) => `<li class="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 last:border-b-0">
            <span><span class="cl-mono">${esc(k.name)}</span><span class="block text-xs text-ink-3">${k.state === "done" ? "รับแล้ว " + when(k.date_done) : "นัดรับ " + dateOnly(k.scheduled_date)}</span></span>
            ${k.state === "done" ? `<span class="cl-chip cl-chip--done">รับแล้ว</span>` : `<button class="cl-btn cl-btn--secondary cl-btn--sm" type="button" data-receive="${k.id}" data-name="${esc(k.name)}">รับของครบ</button>`}</li>`).join("")}</ul>`
            : `<p class="text-sm text-ink-2">อนุมัติใบสั่งซื้อแล้ว Odoo จะสร้างใบรับของให้</p>`}
        </section>
      </div>
      ${photos}
    </div>`;
}
view.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-receive]");
  if (!btn || btn.getAttribute("aria-busy") === "true") return;
  const sure = await confirmBox({ title: `รับของ ${btn.dataset.name} เข้าคลังไหม?`, text: "Odoo จะเพิ่มสต็อกตามจำนวนที่สั่งทั้งหมด ถ้าได้ของไม่ครบ ให้ทำใน Odoo แทน", facts: [["ใบรับของ", btn.dataset.name]], ok: "รับของครบ" });
  if (!sure) return;
  btn.setAttribute("aria-busy", "true");
  try {
    const res = await call("stock.picking", "button_validate", [[Number(btn.dataset.receive)]]);
    if (res && typeof res === "object") throw new Error("Odoo ต้องการข้อมูลเพิ่ม เปิดใบรับของนี้ใน Odoo เพื่อทำต่อ");
    toast("รับของเข้าคลังแล้ว");
    route();
  } catch (err) { btn.removeAttribute("aria-busy"); view.insertAdjacentHTML("afterbegin", errorBox(err)); }
});

// ---------- บัญชี: invoices, receipts, income and tax (Ledger Loom on Odoo) ----------
// Every rule is Odoo's own: numbers come from the journal sequence when an invoice is posted,
// VAT 7% issues the Thai tax invoice (l10n_th), withholding is taken when the payment is registered,
// a posted invoice is never deleted (it is voided by a credit note). This code shows and calls.
const MONEY_TABS = [["money", "ใบแจ้งหนี้"], ["money/new", "ออกใบใหม่"], ["money/pay", "รับเงิน"], ["money/summary", "สรุปรายได้"],
  ["money/tax", "ภาษี"], ["money/customers", "ลูกค้า"], ["money/company", "บริษัท"], ["money/copy", "สำเนาบัตร"]];
function syncSubnav() {
  const nav = $("[data-subnav]");
  const key = location.hash.slice(1) || "home";
  if (!key.startsWith("money")) { nav.hidden = true; nav.innerHTML = ""; return; }
  const cur = MONEY_TABS.find(([k]) => k === key)?.[0] || "money";
  nav.innerHTML = MONEY_TABS.map(([k, t]) => `<a href="#${k}" ${k === cur ? 'aria-current="true"' : ""}>${t}</a>`).join("");
  nav.hidden = false;
  nav.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
}
const dmy = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "-");
const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const pdf = (report, id, label) => `<a class="cl-btn cl-btn--ghost cl-btn--sm" href="/report/pdf/${report}/${id}" target="_blank" rel="noopener"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-ext"/></svg>${label}</a>`;
const INV_FIELDS = ["name", "move_type", "state", "payment_state", "partner_id", "invoice_date", "date", "invoice_date_due", "amount_untaxed",
  "amount_tax", "amount_total", "amount_residual", "amount_untaxed_signed", "amount_tax_signed", "amount_total_signed", "ref", "invoice_origin",
  "invoice_payment_term_id", "l10n_th_tax_invoice_ids", "reversed_entry_id", "reversal_move_ids", "create_uid", "withholding_total_amount_currency"];
const INV_STATUS = {
  draft: ["ร่าง (ยังไม่มีเลข)", ""], open: ["ค้างรับ", "cl-chip--person"], overdue: ["เกินกำหนด", "cl-chip--cancel"],
  partial: ["รับบางส่วน", "cl-chip--person"], paid: ["รับครบแล้ว", "cl-chip--confirmed"], reversed: ["ยกเลิกด้วยใบลดหนี้", "cl-chip--cancel"],
  cancel: ["ยกเลิก", "cl-chip--cancel"], refund: ["ใบลดหนี้", "cl-chip--done"],
};
function invStatus(m) {
  if (m.state === "draft") return "draft";
  if (m.state === "cancel") return "cancel";
  if (m.move_type === "out_refund") return "refund";
  if (m.payment_state === "reversed") return "reversed";
  if (["paid", "in_payment"].includes(m.payment_state)) return "paid";
  if (m.payment_state === "partial") return "partial";
  return m.invoice_date_due && m.invoice_date_due < todayISO() ? "overdue" : "open";
}
const wht = (m) => Math.abs(m.withholding_total_amount_currency || 0);

async function pageMoney() {
  const rows = await searchRead("account.move", [["move_type", "in", ["out_invoice", "out_refund"]]], INV_FIELDS, { order: "invoice_date desc, id desc", limit: 500 });
  const tinv = rows.flatMap((r) => r.l10n_th_tax_invoice_ids);
  const tnum = Object.fromEntries((tinv.length ? await searchRead("l10n_th.tax.invoice", [["id", "in", tinv]], ["tax_invoice_number"]) : []).map((t) => [t.id, t.tax_invoice_number]));
  const open = rows.filter((r) => ["open", "overdue", "partial"].includes(invStatus(r)));
  const late = open.filter((r) => invStatus(r) === "overdue");
  const years = [...new Set(rows.map((r) => (r.date || "").slice(0, 4)).filter(Boolean))].sort().reverse();
  const customers = [...new Map(rows.map((r) => [r.partner_id?.[0], r.partner_id?.[1]])).entries()];
  const sum = (a, f) => a.reduce((s, r) => s + r[f], 0);
  view.innerHTML = pageHead("ใบแจ้งหนี้", "ใบแจ้งหนี้และใบลดหนี้ทั้งหมดใน Odoo: เลขที่ออกตอนกดออกใบ ใบที่ออกแล้วไม่ลบ ยกเลิกด้วยใบลดหนี้",
    `<div class="flex gap-2">${odooLink("action-account.action_move_out_invoice_type")}<a class="cl-btn cl-btn--primary" href="#money/new"><svg class="cl-icon" aria-hidden="true"><use href="#i-plus"/></svg>ออกใบใหม่</a></div>`) + `
    <div class="mb-6 grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-4">
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">ค้างรับทั้งหมด</span><span class="cl-kpi__value">${baht.format(sum(open, "amount_residual"))}</span><span class="cl-kpi__delta">${open.length} ใบ</span></div>
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">เกินกำหนดชำระ</span><span class="cl-kpi__value">${baht.format(sum(late, "amount_residual"))}</span><span class="cl-kpi__delta ${late.length ? "cl-kpi__delta--down" : ""}">${late.length} ใบ</span></div>
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">ร่างที่ยังไม่ออก</span><span class="cl-kpi__value">${rows.filter((r) => r.state === "draft").length}</span><span class="cl-kpi__delta">กดออกใบแล้วจึงได้เลข</span></div>
    </div>
    <form id="inv-filter" class="mb-4 flex flex-wrap items-end gap-3">
      <div class="cl-search min-w-[220px] flex-1"><svg class="cl-icon" aria-hidden="true"><use href="#i-search"/></svg><input class="cl-input" type="search" name="q" placeholder="เลขที่ อ้างอิง หรือชื่อลูกค้า" aria-label="ค้นหาใบแจ้งหนี้"></div>
      <div class="cl-field"><label class="cl-label" for="f-status">สถานะ</label><select class="cl-select" id="f-status" name="status"><option value="">ทั้งหมด</option>${Object.entries(INV_STATUS).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join("")}</select></div>
      <div class="cl-field"><label class="cl-label" for="f-cust">ลูกค้า</label><select class="cl-select" id="f-cust" name="cust"><option value="">ทุกราย</option>${customers.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join("")}</select></div>
      <div class="cl-field"><label class="cl-label" for="f-year">ปีบัญชี</label><select class="cl-select" id="f-year" name="year"><option value="">ทุกปี</option>${years.map((y) => `<option>${y}</option>`).join("")}</select></div>
      <label class="cl-check pb-2"><input type="checkbox" name="unpaid">เฉพาะที่ค้างรับ</label>
    </form>
    ${rows.length ? `<div class="cl-table-wrap"><table class="cl-table">
      <thead><tr><th scope="col">เลขที่</th><th scope="col">ลูกค้า</th><th scope="col">วันที่</th><th scope="col">ครบกำหนด</th><th scope="col" class="cl-num">ยอดรวม</th><th scope="col" class="cl-num">ค้างรับ</th><th scope="col">สถานะ</th></tr></thead>
      <tbody id="inv-rows">${rows.map((m) => { const st = invStatus(m); return `<tr data-st="${st}" data-cust="${m.partner_id?.[0]}" data-year="${(m.date || "").slice(0, 4)}" data-text="${esc(`${m.name || ""} ${m.ref || ""} ${m.partner_id?.[1] || ""}`.toLowerCase())}">
        <td><a class="cl-mono" href="#money/${m.id}">${esc(m.name || "ร่าง #" + m.id)}</a><span class="block max-w-[32ch] truncate text-xs text-ink-3" title="${esc(m.ref || "")}">${esc(m.ref || m.invoice_origin || "")}${m.l10n_th_tax_invoice_ids.length ? ` · ${esc(m.l10n_th_tax_invoice_ids.map((t) => tnum[t]).join(", "))}` : ""}</span></td>
        <td>${esc(m.partner_id?.[1] || "-")}</td><td class="whitespace-nowrap">${dmy(m.invoice_date)}${m.date && m.date.slice(0, 4) !== (m.invoice_date || "").slice(0, 4) ? `<span class="block text-xs text-ink-3">ลงบัญชี ${dmy(m.date)}</span>` : ""}</td>
        <td class="whitespace-nowrap">${dmy(m.invoice_date_due)}</td><td class="cl-num">${money.format(m.amount_total_signed)}</td>
        <td class="cl-num">${m.amount_residual ? money.format(m.amount_residual) : "-"}</td><td class="whitespace-nowrap">${chip(INV_STATUS, st)}</td></tr>`; }).join("")}</tbody></table></div>
      <p class="mt-3 text-sm text-ink-3" id="inv-count"></p>`
      : `<div class="cl-card text-ink-2">ยังไม่มีใบแจ้งหนี้</div>`}`;
  const f = $("#inv-filter");
  const apply = () => {
    const q = f.q.value.trim().toLowerCase();
    let n = 0;
    view.querySelectorAll("#inv-rows tr").forEach((tr) => {
      const show = (!q || tr.dataset.text.includes(q)) && (!f.status.value || tr.dataset.st === f.status.value) && (!f.cust.value || tr.dataset.cust === f.cust.value)
        && (!f.year.value || tr.dataset.year === f.year.value) && (!f.unpaid.checked || ["open", "overdue", "partial"].includes(tr.dataset.st));
      tr.hidden = !show; n += show;
    });
    if ($("#inv-count")) $("#inv-count").textContent = `แสดง ${n} จาก ${rows.length} ใบ`;
  };
  f.addEventListener("input", apply);
  f.addEventListener("submit", (e) => e.preventDefault());
  apply();
}

async function pageMoneyNew() {
  const [orders, partners, products, terms] = await Promise.all([
    searchRead("sale.order", [["state", "=", "sale"], ["invoice_status", "!=", "invoiced"]], ["name", "partner_id", "amount_total", "amount_invoiced", "invoice_status"], { order: "id desc" }),
    searchRead("res.partner", [["customer_rank", ">", 0]], ["name", "ref", "property_payment_term_id"], { order: "name" }),
    searchRead("product.product", [["sale_ok", "=", true]], ["name", "list_price", "default_code"], { order: "default_code" }),
    searchRead("account.payment.term", [], ["name"], { order: "sequence, id" }),
  ]);
  const prodOpts = `<option value="">(ไม่มีสินค้า พิมพ์รายละเอียดเอง)</option>` + products.map((p) => `<option value="${p.id}" data-price="${p.list_price}" data-name="${esc(p.name)}">${esc(p.name)}</option>`).join("");
  const line = () => `<div class="grid grid-cols-2 items-end gap-2 border-b border-line pb-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_80px_110px_80px_auto]" data-line>
      <div class="cl-field col-span-2 sm:col-span-1"><label class="cl-label">สินค้า</label><select class="cl-select" name="product">${prodOpts}</select></div>
      <div class="cl-field col-span-2 sm:col-span-1"><label class="cl-label">รายละเอียด</label><input class="cl-input" name="desc" placeholder="ใช้ชื่อสินค้าถ้าเว้นว่าง"></div>
      <div class="cl-field"><label class="cl-label">จำนวน</label><input class="cl-input" name="qty" type="number" min="0" step="any" value="1"></div>
      <div class="cl-field"><label class="cl-label">ราคา/หน่วย</label><input class="cl-input" name="price" type="number" min="0" step="any" value="0"></div>
      <div class="cl-field"><label class="cl-label">ส่วนลด %</label><input class="cl-input" name="disc" type="number" min="0" max="100" step="any" value="0"></div>
      <button class="cl-btn cl-btn--ghost cl-btn--icon" type="button" data-remove aria-label="ลบรายการนี้">×</button></div>`;
  view.innerHTML = pageHead("ออกใบแจ้งหนี้ใหม่", "จากออเดอร์ที่ยืนยันแล้ว (เต็มจำนวน หรือแบ่งงวดเป็นเงินดาวน์) หรือออกตรงโดยไม่มีออเดอร์ ได้ใบร่างก่อนเสมอ") + `
    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <form id="from-order" class="cl-card grid gap-4">
        <h2 class="text-lg font-bold">จากออเดอร์</h2>
        ${orders.length ? `
        <div class="cl-field"><label class="cl-label" for="o-so">ออเดอร์</label><select class="cl-select" id="o-so" name="so">${orders.map((o) => `<option value="${o.id}">${esc(o.name)} · ${esc(o.partner_id[1])} · ${baht.format(o.amount_total)}${o.amount_invoiced ? ` (ออกแล้ว ${money.format(o.amount_invoiced)})` : ""}</option>`).join("")}</select></div>
        <fieldset class="grid gap-2"><legend class="cl-label mb-1">ออกแบบไหน</legend>
          <label class="cl-check"><input type="radio" name="method" value="delivered" checked>ส่วนที่เหลือทั้งหมด (หักเงินดาวน์ที่ออกไปแล้ว)</label>
          <label class="cl-check"><input type="radio" name="method" value="percentage">แบ่งงวด: เงินดาวน์เป็น %</label>
          <label class="cl-check"><input type="radio" name="method" value="fixed">แบ่งงวด: เงินดาวน์เป็นจำนวนเงิน</label></fieldset>
        <div class="cl-field"><label class="cl-label" for="o-amt">% หรือจำนวนเงิน (เฉพาะแบ่งงวด)</label><input class="cl-input" id="o-amt" name="amount" type="number" min="0" step="any" value="50"></div>
        <div class="cl-field"><label class="cl-label" for="o-date">วันที่ใบแจ้งหนี้</label><input class="cl-input" id="o-date" name="date" type="date" value="${todayISO()}" required></div>
        <button class="cl-btn cl-btn--primary justify-self-start" type="submit">สร้างใบร่าง</button>`
        : `<p class="text-sm text-ink-2">ไม่มีออเดอร์ที่ยืนยันแล้วและยังออกใบไม่ครบ</p>`}
      </form>
      <form id="direct" class="cl-card grid gap-4">
        <h2 class="text-lg font-bold">ออกตรง (ไม่มีออเดอร์)</h2>
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="cl-field sm:col-span-2"><label class="cl-label" for="d-cust">ลูกค้า</label><select class="cl-select" id="d-cust" name="cust">${partners.map((p) => `<option value="${p.id}" data-term="${p.property_payment_term_id?.[0] || ""}">${esc(p.name)}${p.ref ? ` (${esc(p.ref)})` : ""}</option>`).join("")}</select></div>
          <div class="cl-field"><label class="cl-label" for="d-date">วันที่ใบแจ้งหนี้</label><input class="cl-input" id="d-date" name="date" type="date" value="${todayISO()}" required></div>
          <div class="cl-field"><label class="cl-label" for="d-term">เงื่อนไขชำระ</label><select class="cl-select" id="d-term" name="term"><option value="">ตามลูกค้า</option>${terms.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select></div>
          <div class="cl-field sm:col-span-2"><label class="cl-label" for="d-acc">ลงบัญชีวันที่ (รายได้ปีหน้า)</label><input class="cl-input" id="d-acc" name="acc" type="date">
            <span class="text-xs text-ink-3">เว้นว่าง = วันเดียวกับใบแจ้งหนี้ ใส่วันในปีหน้าถ้ารายได้นี้นับเป็นของปีหน้า</span></div>
        </div>
        <div class="grid gap-3" id="d-lines">${line()}</div>
        <button class="cl-btn cl-btn--secondary cl-btn--sm justify-self-start" type="button" id="d-add"><svg class="cl-icon cl-icon--sm" aria-hidden="true"><use href="#i-plus"/></svg>เพิ่มรายการ</button>
        <div class="flex items-baseline justify-between border-t border-line pt-3"><span class="text-ink-2">รวมก่อนภาษี (VAT และหัก ณ ที่จ่าย Odoo คิดให้)</span><span class="text-xl font-bold tabular-nums" id="d-total"></span></div>
        <button class="cl-btn cl-btn--primary justify-self-start" type="submit">สร้างใบร่าง</button>
      </form>
    </div>`;

  const fo = $("#from-order");
  if (orders.length) fo.onsubmit = async (e) => {
    e.preventDefault();
    const so = orders.find((o) => o.id === Number(fo.so.value)), method = fo.method.value, amount = Number(fo.amount.value || 0);
    const label = { delivered: "ส่วนที่เหลือทั้งหมด", percentage: `เงินดาวน์ ${num.format(amount)}%`, fixed: `เงินดาวน์ ${baht.format(amount)}` }[method];
    const sure = await confirmBox({ title: `สร้างใบแจ้งหนี้ร่างจาก ${so.name}?`, text: "ได้ใบร่างก่อน ยังไม่มีเลขที่ ตรวจแล้วกด ออกใบแจ้งหนี้ ในหน้าถัดไป",
      facts: [["ลูกค้า", so.partner_id[1]], ["ออกแบบ", label], ["วันที่", dmy(fo.date.value)]], ok: "สร้างใบร่าง" });
    if (!sure) return;
    try {
      const ctx = { context: { active_model: "sale.order", active_ids: [so.id], active_id: so.id } };
      const [before] = await searchRead("sale.order", [["id", "=", so.id]], ["invoice_ids"]);
      const wid = await call("sale.advance.payment.inv", "create", [{ advance_payment_method: method, amount: method === "percentage" ? amount : 0, fixed_amount: method === "fixed" ? amount : 0 }], ctx);
      await call("sale.advance.payment.inv", "create_invoices", [[wid]], ctx);
      const [after] = await searchRead("sale.order", [["id", "=", so.id]], ["invoice_ids"]);
      const id = after.invoice_ids.find((i) => !before.invoice_ids.includes(i));
      if (!id) throw new Error("Odoo ไม่ได้สร้างใบใหม่");
      await call("account.move", "write", [[id], { invoice_date: fo.date.value }]);
      toast("สร้างใบร่างแล้ว");
      location.hash = `#money/${id}`;
    } catch (err) { fo.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };

  const fd = $("#direct"), lines = $("#d-lines");
  const total = () => {
    let t = 0;
    lines.querySelectorAll("[data-line]").forEach((l) => { t += Number(l.querySelector("[name=qty]").value || 0) * Number(l.querySelector("[name=price]").value || 0) * (1 - Number(l.querySelector("[name=disc]").value || 0) / 100); });
    $("#d-total").textContent = baht.format(t);
  };
  $("#d-add").onclick = () => { lines.insertAdjacentHTML("beforeend", line()); total(); };
  lines.addEventListener("click", (e) => { if (e.target.closest("[data-remove]") && lines.children.length > 1) { e.target.closest("[data-line]").remove(); total(); } });
  lines.addEventListener("change", (e) => {
    if (e.target.name !== "product") return;
    const o = e.target.selectedOptions[0];
    e.target.closest("[data-line]").querySelector("[name=price]").value = o.dataset.price || 0;
    total();
  });
  lines.addEventListener("input", total);
  total();
  fd.onsubmit = async (e) => {
    e.preventDefault();
    const rows = [...lines.querySelectorAll("[data-line]")].map((l) => ({
      product: Number(l.querySelector("[name=product]").value) || false, name: l.querySelector("[name=desc]").value.trim() || l.querySelector("[name=product]").selectedOptions[0].dataset.name || "",
      qty: Number(l.querySelector("[name=qty]").value || 0), price: Number(l.querySelector("[name=price]").value || 0), disc: Number(l.querySelector("[name=disc]").value || 0) }));
    if (rows.some((r) => !r.name)) { fd.insertAdjacentHTML("afterbegin", errorBox(new Error("ทุกรายการต้องมีสินค้าหรือรายละเอียด"))); return; }
    const sure = await confirmBox({ title: "สร้างใบแจ้งหนี้ร่าง?", text: "ได้ใบร่างก่อน ยังไม่มีเลขที่ Odoo คิด VAT 7% และหัก ณ ที่จ่ายตามลูกค้าให้",
      facts: [["ลูกค้า", fd.cust.selectedOptions[0].text], ["วันที่", dmy(fd.date.value)], ...(fd.acc.value ? [["ลงบัญชี", dmy(fd.acc.value)]] : []),
        ["รายการ", rows.map((r) => `${r.name} × ${num.format(r.qty)}`).join(", ")], ["รวมก่อนภาษี", $("#d-total").textContent]], ok: "สร้างใบร่าง" });
    if (!sure) return;
    try {
      const vals = { move_type: "out_invoice", partner_id: Number(fd.cust.value), invoice_date: fd.date.value,
        invoice_line_ids: rows.map((r) => [0, 0, { ...(r.product ? { product_id: r.product } : {}), name: r.name, quantity: r.qty, price_unit: r.price, discount: r.disc }]) };
      if (fd.term.value) vals.invoice_payment_term_id = Number(fd.term.value);
      const id = await call("account.move", "create", [vals]);
      if (fd.acc.value) await call("account.move", "write", [[id], { date: fd.acc.value }]);
      toast("สร้างใบร่างแล้ว");
      location.hash = `#money/${id}`;
    } catch (err) { fd.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
}

async function pageMoneyOne(id) {
  const [m] = await searchRead("account.move", [["id", "=", id]], [...INV_FIELDS, "reconciled_payment_ids", "matched_payment_ids", "narration", "journal_id"]);
  if (!m) throw new Error("ไม่พบใบนี้");
  const [lines, journals] = await Promise.all([
    searchRead("account.move.line", [["move_id", "=", id], ["display_type", "in", ["product", "line_section", "line_note"]]], ["name", "product_id", "quantity", "price_unit", "discount", "tax_ids", "price_subtotal", "display_type"], { order: "sequence, id" }),
    searchRead("account.journal", [["type", "in", ["bank", "cash"]]], ["name"]),
  ]);
  const taxIds = [...new Set(lines.flatMap((l) => l.tax_ids))];
  const payIds = [...new Set([...(m.reconciled_payment_ids || []), ...(m.matched_payment_ids || [])])];
  const [taxes, tinv, pays, photos] = await Promise.all([
    taxIds.length ? searchRead("account.tax", [["id", "in", taxIds]], ["name"]) : [],
    m.l10n_th_tax_invoice_ids.length ? searchRead("l10n_th.tax.invoice", [["id", "in", m.l10n_th_tax_invoice_ids]], ["tax_invoice_number", "date", "total_amount", "vat_amount", "state"]) : [],
    payIds.length ? searchRead("account.payment", [["id", "in", payIds]], ["name", "date", "amount", "withholding_amount", "journal_id", "state", "memo"]) : [],
    photoBlock("account.move", id, "เอกสารแนบ", "สลิปโอนเงิน หนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ) ที่ลูกค้าส่งมา หรือใบสั่งซื้อของลูกค้า"),
  ]);
  const tname = Object.fromEntries(taxes.map((t) => [t.id, t.name]));
  const st = invStatus(m), w = wht(m), canPay = m.state === "posted" && m.move_type === "out_invoice" && ["not_paid", "partial"].includes(m.payment_state);
  const refund = m.move_type === "out_refund";
  const fact = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  view.innerHTML = pageHead(`${refund ? "ใบลดหนี้" : "ใบแจ้งหนี้"} ${esc(m.name || "ร่าง")}`, `${esc(m.partner_id?.[1] || "")} · ${chip(INV_STATUS, st)}`,
    `<div class="flex flex-wrap gap-2"><a class="cl-btn cl-btn--ghost cl-btn--sm" href="#money">← ใบแจ้งหนี้ทั้งหมด</a>
      ${m.state === "posted" ? pdf("account.report_invoice", id, refund ? "พิมพ์ใบลดหนี้" : "พิมพ์ใบแจ้งหนี้") : ""}
      ${tinv.map((t) => pdf("l10n_th.report_tax_invoice", t.id, "ใบกำกับภาษี " + esc(t.tax_invoice_number))).join("")}
      ${odooLink("action-account.action_move_out_invoice_type/" + id)}</div>`) + `
    <div class="grid items-start gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <div class="grid gap-6">
        <section class="cl-card grid gap-4">
          <dl class="cl-dialog__facts">
            ${fact("วันที่", dmy(m.invoice_date))}${fact("ลงบัญชี", dmy(m.date) + (m.date?.slice(0, 4) !== m.invoice_date?.slice(0, 4) ? " (คนละปีกับวันที่ใบ)" : ""))}
            ${fact("ครบกำหนด", dmy(m.invoice_date_due))}${fact("เงื่อนไขชำระ", esc(m.invoice_payment_term_id?.[1] || "-"))}
            ${fact("อ้างอิง", esc(m.ref || "-"))}${m.invoice_origin ? fact("ออเดอร์", esc(m.invoice_origin)) : ""}
            ${m.reversed_entry_id ? fact("ลดหนี้ของ", `<a href="#money/${m.reversed_entry_id[0]}">${esc(m.reversed_entry_id[1])}</a>`) : ""}
            ${m.reversal_move_ids.length ? fact("ใบลดหนี้", m.reversal_move_ids.map((r) => `<a href="#money/${r}">#${r}</a>`).join(", ")) : ""}
            ${tinv.length ? fact("ใบกำกับภาษี", tinv.map((t) => `${esc(t.tax_invoice_number)} (${dmy(t.date)})`).join(", ")) : ""}
          </dl>
          <div class="cl-table-wrap"><table class="cl-table">
            <thead><tr><th scope="col">รายการ</th><th scope="col" class="cl-num">จำนวน</th><th scope="col" class="cl-num">ราคา</th><th scope="col" class="cl-num">ลด</th><th scope="col">ภาษี</th><th scope="col" class="cl-num">รวม</th></tr></thead>
            <tbody>${lines.map((l) => l.display_type !== "product" ? `<tr><td colspan="6" class="font-semibold">${esc(l.name)}</td></tr>` : `<tr>
              <td>${esc(l.name || l.product_id?.[1] || "")}</td><td class="cl-num">${num.format(l.quantity)}</td><td class="cl-num">${money.format(l.price_unit)}</td>
              <td class="cl-num">${l.discount ? num.format(l.discount) + "%" : "-"}</td><td class="text-xs">${l.tax_ids.map((t) => `<span class="block whitespace-nowrap">${esc(tname[t])}</span>`).join("")}</td><td class="cl-num">${money.format(l.price_subtotal)}</td></tr>`).join("")}</tbody></table></div>
          <dl class="ml-auto grid w-full max-w-[340px] grid-cols-[1fr_auto] gap-x-6 gap-y-1 tabular-nums">
            <dt class="text-ink-2">รวมก่อนภาษี</dt><dd class="text-right">${money.format(m.amount_untaxed)}</dd>
            <dt class="text-ink-2">VAT 7%</dt><dd class="text-right">${money.format(m.amount_tax)}</dd>
            <dt class="font-bold">ยอดรวม</dt><dd class="text-right font-bold">${baht.format(m.amount_total)}</dd>
            ${w ? `<dt class="text-ink-2">หัก ณ ที่จ่าย (ตอนรับเงิน)</dt><dd class="text-right">−${money.format(w)}</dd><dt class="text-ink-2">รับจริงโดยประมาณ</dt><dd class="text-right">${money.format(m.amount_total - w)}</dd>` : ""}
            ${m.state === "posted" && !refund ? `<dt class="text-ink-2">ค้างรับ</dt><dd class="text-right font-semibold">${money.format(m.amount_residual)}</dd>` : ""}
          </dl>
          <div class="flex flex-wrap gap-2 border-t border-line pt-4">
            ${m.state === "draft" ? `<button class="cl-btn cl-btn--primary" type="button" data-inv="post">${refund ? "ออกใบลดหนี้" : "ออกใบแจ้งหนี้ (ให้เลขที่)"}</button><button class="cl-btn cl-btn--ghost" type="button" data-inv="cancel">ยกเลิกร่าง</button>` : ""}
            ${m.state === "cancel" ? `<button class="cl-btn cl-btn--secondary" type="button" data-inv="draft">กลับเป็นร่าง</button>` : ""}
            ${m.state === "posted" && m.payment_state === "not_paid" ? `<button class="cl-btn cl-btn--ghost" type="button" data-inv="draft">แก้ไข (กลับเป็นร่าง)</button>` : ""}
            ${m.state === "posted" && !refund && m.payment_state === "not_paid" ? `<span class="flex flex-wrap gap-2"><input class="cl-input w-auto" id="void-reason" placeholder="เหตุผลที่ยกเลิก" aria-label="เหตุผลที่ยกเลิก"><button class="cl-btn cl-btn--ghost" type="button" data-inv="void">ยกเลิกด้วยใบลดหนี้</button></span>` : ""}
            ${!refund ? `<button class="cl-btn cl-btn--ghost" type="button" data-inv="copy">ทำสำเนาเป็นร่างใหม่</button>` : ""}
          </div>
        </section>
        ${photos}
      </div>
      <div class="grid gap-6">
        ${canPay ? `<form id="pay-form" class="cl-card grid gap-3">
          <h2 class="text-lg font-bold">รับเงิน</h2>
          <p class="text-sm text-ink-3">Odoo ออกใบรับเงิน จับคู่กับใบนี้ และหัก ณ ที่จ่ายตามภาษีในรายการ${w ? ` (${money.format(w)} บาทถ้ารับเต็ม)` : ""}</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="cl-field"><label class="cl-label" for="p-date">วันที่รับ</label><input class="cl-input" id="p-date" name="date" type="date" value="${todayISO()}" required></div>
            <div class="cl-field"><label class="cl-label" for="p-jr">รับเข้า</label><select class="cl-select" id="p-jr" name="journal">${journals.map((j) => `<option value="${j.id}">${esc(j.name)}</option>`).join("")}</select></div>
          </div>
          <div class="cl-field"><label class="cl-label" for="p-amt">ยอดที่ตัดหนี้ (ก่อนหัก ณ ที่จ่าย)</label><input class="cl-input" id="p-amt" name="amount" type="number" min="0.01" step="0.01" value="${m.amount_residual.toFixed(2)}" required>
            <span class="text-xs text-ink-3">น้อยกว่ายอดค้าง = รับบางส่วน ส่วนที่เหลือยังค้างรับ</span></div>
          <div class="cl-field"><label class="cl-label" for="p-memo">บันทึก</label><input class="cl-input" id="p-memo" name="memo" value="${esc(m.name)}"></div>
          <button class="cl-btn cl-btn--primary justify-self-start" type="submit">รับเงิน</button>
        </form>` : ""}
        <section class="cl-card grid gap-3">
          <h2 class="text-lg font-bold">การรับเงิน</h2>
          ${pays.length ? `<ul>${pays.map((p) => `<li class="grid gap-1 border-b border-line py-3 last:border-b-0">
            <div class="flex flex-wrap items-center justify-between gap-2"><span class="cl-mono">${esc(p.name)}</span><span class="font-bold tabular-nums">${baht.format(p.amount - (p.withholding_amount || 0))}</span></div>
            <span class="text-sm text-ink-2">${dmy(p.date)} · ${esc(p.journal_id?.[1] || "")}${p.withholding_amount ? ` · ตัดหนี้ ${money.format(p.amount)} หัก ณ ที่จ่าย ${money.format(p.withholding_amount)}` : ""}</span>
            <div class="flex flex-wrap gap-2">${pdf("account.report_payment_receipt", p.id, "ใบเสร็จรับเงิน")}</div></li>`).join("")}</ul>`
            : `<p class="text-sm text-ink-2">${m.state === "posted" ? "ยังไม่ได้รับเงิน" : "ออกใบก่อนจึงรับเงินได้"}</p>`}
        </section>
      </div>
    </div>`;

  view.querySelectorAll("[data-inv]").forEach((b) => b.addEventListener("click", async () => {
    const act = b.dataset.inv, facts = [["เลขที่", m.name || "ร่าง"], ["ลูกค้า", m.partner_id?.[1] || "-"], ["ยอดรวม", baht.format(m.amount_total)]];
    let reason = "";
    const box = {
      post: { title: refund ? "ออกใบลดหนี้นี้?" : "ออกใบแจ้งหนี้นี้?", text: "Odoo ให้เลขที่ตามลำดับ ลงบัญชี และออกใบกำกับภาษี หลังจากนี้ใบนี้จะไม่ถูกลบ แก้ได้ด้วยการกลับเป็นร่างถ้ายังไม่ได้รับเงิน", ok: refund ? "ออกใบลดหนี้" : "ออกใบแจ้งหนี้" },
      cancel: { title: "ยกเลิกใบร่างนี้?", text: "ใบร่างจะเป็นสถานะยกเลิก ยังกลับมาเป็นร่างได้", ok: "ยกเลิกร่าง" },
      draft: { title: "กลับเป็นร่าง?", text: "ใบจะกลับไปแก้ไขได้ เลขที่เดิมยังอยู่กับใบนี้", ok: "กลับเป็นร่าง" },
      void: { title: "ยกเลิกใบนี้ด้วยใบลดหนี้?", text: "Odoo ออกใบลดหนี้เต็มจำนวนและจับคู่กับใบนี้ ใบเดิมยังอยู่ ไม่ถูกลบ", ok: "ออกใบลดหนี้" },
      copy: { title: "ทำสำเนาเป็นใบร่างใหม่?", text: "ได้ใบร่างใหม่ที่มีรายการเหมือนกัน วันที่และเลขที่ตั้งใหม่ตอนออกใบ", ok: "ทำสำเนา" },
    }[act];
    if (act === "void") {
      reason = (view.querySelector("#void-reason")?.value || "").trim();
      facts.push(["เหตุผล", reason || "ยกเลิกใบแจ้งหนี้"]);
    }
    if (!(await confirmBox({ ...box, facts }))) return;
    b.setAttribute("aria-busy", "true");
    try {
      if (act === "post") await call("account.move", "action_post", [[id]]);
      if (act === "cancel") await call("account.move", "button_cancel", [[id]]);
      if (act === "draft") await call("account.move", "button_draft", [[id]]);
      if (act === "copy") { const nid = await call("account.move", "copy", [[id]]); toast("ทำสำเนาแล้ว"); location.hash = `#money/${nid}`; return; }
      if (act === "void") {
        const ctx = { context: { active_model: "account.move", active_ids: [id] } };
        const wid = await call("account.move.reversal", "create", [{ reason: reason || "ยกเลิกใบแจ้งหนี้", date: todayISO(), journal_id: m.journal_id[0], move_ids: [[6, 0, [id]]] }], ctx);
        const res = await call("account.move.reversal", "refund_moves", [[wid]], ctx);
        const rid = res?.res_id;
        if (rid) await call("account.move", "action_post", [[rid]]);
        toast("ออกใบลดหนี้แล้ว");
        if (rid) { location.hash = `#money/${rid}`; return; }
      }
      toast("เรียบร้อย");
      route();
    } catch (err) { b.removeAttribute("aria-busy"); view.insertAdjacentHTML("afterbegin", errorBox(err)); }
  }));

  const pf = $("#pay-form");
  if (pf) pf.onsubmit = async (e) => {
    e.preventDefault();
    const ctx = { context: { active_model: "account.move", active_ids: [id] } };
    try {
      const amount = Number(pf.amount.value);
      const vals = { payment_date: pf.date.value, journal_id: Number(pf.journal.value), communication: pf.memo.value.trim() || m.name };
      if (Math.abs(amount - m.amount_residual) > 0.005) Object.assign(vals, { amount, payment_difference_handling: "open" });
      const wid = await call("account.payment.register", "create", [vals], ctx);
      const [r] = await call("account.payment.register", "read", [[wid], ["amount", "withholding_net_amount", "withhold", "display_withholding"]], ctx);
      const net = r.display_withholding && r.withholding_net_amount ? r.withholding_net_amount : r.amount;
      const sure = await confirmBox({ title: `รับเงินใบ ${m.name}?`, text: "Odoo ออกใบรับเงิน ลงบัญชี และจับคู่กับใบแจ้งหนี้ ยกเลิกได้ใน Odoo เท่านั้น",
        facts: [["ลูกค้า", m.partner_id?.[1] || "-"], ["ตัดหนี้", baht.format(r.amount)], ["หัก ณ ที่จ่าย", baht.format(r.amount - net)], ["รับเข้าจริง", baht.format(net)],
          ["วันที่", dmy(pf.date.value)], ["รับเข้า", pf.journal.selectedOptions[0].text]], ok: "รับเงิน" });
      if (!sure) return;
      await call("account.payment.register", "action_create_payments", [[wid]], ctx);
      toast("รับเงินแล้ว");
      route();
    } catch (err) { pf.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
}

async function pageMoneyPay() {
  const [pays, open] = await Promise.all([
    searchRead("account.payment", [["partner_type", "=", "customer"], ["payment_type", "=", "inbound"]], ["name", "date", "partner_id", "amount", "withholding_amount", "journal_id", "state", "reconciled_invoice_ids", "memo"], { order: "date desc, id desc", limit: 200 }),
    searchRead("account.move", [["move_type", "=", "out_invoice"], ["state", "=", "posted"], ["payment_state", "in", ["not_paid", "partial"]]], INV_FIELDS, { order: "invoice_date_due" }),
  ]);
  const files = pays.length ? await searchRead("ir.attachment", [["res_model", "=", "account.payment"], ["res_id", "in", pays.map((p) => p.id)]], ["res_id"]) : [];
  const n = {}; files.forEach((f) => (n[f.res_id] = (n[f.res_id] || 0) + 1));
  view.innerHTML = pageHead("รับเงิน", "ใบรับเงินทุกใบจับคู่กับใบแจ้งหนี้ หัก ณ ที่จ่ายถูกเก็บไว้ในใบรับเงิน พิมพ์ใบเสร็จได้จากแต่ละใบ", odooLink("action-account.action_account_payments")) + `
    <section class="mb-8"><h2 class="mb-3 text-xl font-bold">รอรับเงิน</h2>
      ${open.length ? `<ul class="cl-card grid p-0">${open.map((m) => `<li class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3 last:border-b-0">
        <span><a class="cl-mono" href="#money/${m.id}">${esc(m.name)}</a><span class="block text-sm text-ink-2">${esc(m.partner_id?.[1])} · ครบกำหนด ${dmy(m.invoice_date_due)}</span></span>
        <span class="flex items-center gap-3">${chip(INV_STATUS, invStatus(m))}<span class="font-bold tabular-nums">${baht.format(m.amount_residual)}</span><a class="cl-btn cl-btn--secondary cl-btn--sm" href="#money/${m.id}">รับเงิน</a></span></li>`).join("")}</ul>`
        : `<div class="cl-card text-ink-2">ไม่มีใบค้างรับ</div>`}</section>
    <section><h2 class="mb-3 text-xl font-bold">รับเงินแล้ว</h2>
      ${pays.length ? `<div class="cl-table-wrap"><table class="cl-table">
        <thead><tr><th scope="col">ใบรับเงิน</th><th scope="col">ลูกค้า</th><th scope="col">วันที่</th><th scope="col" class="cl-num">ตัดหนี้</th><th scope="col" class="cl-num">หัก ณ ที่จ่าย</th><th scope="col" class="cl-num">รับจริง</th><th scope="col"><span class="sr-only">พิมพ์</span></th></tr></thead>
        <tbody>${pays.map((p) => `<tr><td><span class="cl-mono">${esc(p.name)}</span><span class="block text-xs text-ink-3">${esc(p.memo || "")}${n[p.id] ? ` · ${n[p.id]} ไฟล์แนบ` : ""}</span></td>
          <td>${esc(p.partner_id?.[1] || "-")}</td><td class="whitespace-nowrap">${dmy(p.date)}</td><td class="cl-num">${money.format(p.amount)}</td>
          <td class="cl-num">${p.withholding_amount ? money.format(p.withholding_amount) : "-"}</td><td class="cl-num font-semibold">${money.format(p.amount - (p.withholding_amount || 0))}</td>
          <td class="text-right">${pdf("account.report_payment_receipt", p.id, "ใบเสร็จ")}</td></tr>`).join("")}</tbody></table></div>`
        : `<div class="cl-card text-ink-2">ยังไม่มีการรับเงิน</div>`}</section>`;
}

// money in one year, counted once: income on the invoice's accounting date (so "income next year" lands in its year),
// withholding on the payment date. Credit notes subtract.
async function yearData(year) {
  const [moves, pays] = await Promise.all([
    searchRead("account.move", [["move_type", "in", ["out_invoice", "out_refund", "in_invoice", "in_refund"]], ["state", "=", "posted"], ["date", ">=", `${year}-01-01`], ["date", "<=", `${year}-12-31`]],
      ["move_type", "date", "partner_id", "amount_untaxed_signed", "amount_tax_signed", "amount_total_signed", "amount_residual_signed"]),
    searchRead("account.payment", [["partner_type", "=", "customer"], ["state", "!=", "canceled"], ["date", ">=", `${year}-01-01`], ["date", "<=", `${year}-12-31`]], ["date", "partner_id", "amount", "withholding_amount", "payment_type"]),
  ]);
  return { sales: moves.filter((m) => m.move_type.startsWith("out_")), costs: moves.filter((m) => m.move_type.startsWith("in_")), pays: pays.filter((p) => p.payment_type === "inbound") };
}
async function yearsAvailable() {
  const rows = await searchRead("account.move", [["state", "=", "posted"], ["move_type", "in", ["out_invoice", "out_refund"]]], ["date"]);
  const ys = new Set(rows.map((r) => r.date.slice(0, 4))); ys.add(todayISO().slice(0, 4));
  return [...ys].sort().reverse();
}
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const yearPicker = (years, year) => `<div class="cl-field"><label class="cl-label" for="y-pick">ปี</label><select class="cl-select" id="y-pick">${years.map((y) => `<option ${y === year ? "selected" : ""}>${y}</option>`).join("")}</select></div>`;
const moneyYear = () => sessionStorage.getItem("pb-year") || todayISO().slice(0, 4);
function bindYear() { $("#y-pick").onchange = (e) => { sessionStorage.setItem("pb-year", e.target.value); route(); }; }

async function pageMoneySummary() {
  const years = await yearsAvailable(), year = years.includes(moneyYear()) ? moneyYear() : years[0];
  const { sales, pays } = await yearData(year);
  const month = Array.from({ length: 12 }, () => ({ rev: 0, vat: 0, total: 0, got: 0, wht: 0 }));
  const cust = {};
  for (const m of sales) {
    const k = Number(m.date.slice(5, 7)) - 1, c = (cust[m.partner_id?.[1] || "-"] ||= { rev: 0, vat: 0, due: 0, wht: 0, got: 0 });
    month[k].rev += m.amount_untaxed_signed; month[k].vat += m.amount_tax_signed; month[k].total += m.amount_total_signed;
    c.rev += m.amount_untaxed_signed; c.vat += m.amount_tax_signed; c.due += m.amount_residual_signed;
  }
  for (const p of pays) {
    const k = Number(p.date.slice(5, 7)) - 1, c = (cust[p.partner_id?.[1] || "-"] ||= { rev: 0, vat: 0, due: 0, wht: 0, got: 0 });
    month[k].got += p.amount - (p.withholding_amount || 0); month[k].wht += p.withholding_amount || 0;
    c.got += p.amount - (p.withholding_amount || 0); c.wht += p.withholding_amount || 0;
  }
  const T = month.reduce((a, r) => ({ rev: a.rev + r.rev, vat: a.vat + r.vat, total: a.total + r.total, got: a.got + r.got, wht: a.wht + r.wht }), { rev: 0, vat: 0, total: 0, got: 0, wht: 0 });
  const cell = (v) => `<td class="cl-num">${v ? money.format(v) : "-"}</td>`;
  view.innerHTML = pageHead(`สรุปรายได้ ${year}`, "รายได้นับครั้งเดียวตามวันที่ลงบัญชีของใบแจ้งหนี้ (ใบลดหนี้หักออก) เงินที่รับและหัก ณ ที่จ่ายนับตามวันที่รับ", yearPicker(years, year)) + `
    <div class="mb-6 grid grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))] gap-4">
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">รายได้ก่อน VAT</span><span class="cl-kpi__value">${baht.format(T.rev)}</span></div>
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">VAT ขาย</span><span class="cl-kpi__value">${baht.format(T.vat)}</span></div>
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">รับเงินเข้าจริง</span><span class="cl-kpi__value">${baht.format(T.got)}</span></div>
      <div class="cl-card cl-kpi"><span class="cl-kpi__label">ถูกหัก ณ ที่จ่าย</span><span class="cl-kpi__value">${baht.format(T.wht)}</span><span class="cl-kpi__delta">เครดิตภาษีตอนยื่น ภ.ง.ด.50</span></div>
    </div>
    <h2 class="mb-3 text-xl font-bold">รายเดือน</h2>
    <div class="cl-table-wrap mb-8"><table class="cl-table"><thead><tr><th scope="col">เดือน</th><th scope="col" class="cl-num">รายได้ก่อน VAT</th><th scope="col" class="cl-num">VAT</th><th scope="col" class="cl-num">รวมตามใบ</th><th scope="col" class="cl-num">รับจริง</th><th scope="col" class="cl-num">หัก ณ ที่จ่าย</th></tr></thead>
      <tbody>${month.map((r, i) => `<tr><td>${MONTHS[i]}</td>${cell(r.rev)}${cell(r.vat)}${cell(r.total)}${cell(r.got)}${cell(r.wht)}</tr>`).join("")}
      <tr class="font-bold"><td>รวม</td>${cell(T.rev)}${cell(T.vat)}${cell(T.total)}${cell(T.got)}${cell(T.wht)}</tr></tbody></table></div>
    <h2 class="mb-3 text-xl font-bold">รายลูกค้า</h2>
    <div class="cl-table-wrap"><table class="cl-table"><thead><tr><th scope="col">ลูกค้า</th><th scope="col" class="cl-num">รายได้ก่อน VAT</th><th scope="col" class="cl-num">VAT</th><th scope="col" class="cl-num">รับจริง</th><th scope="col" class="cl-num">หัก ณ ที่จ่าย</th><th scope="col" class="cl-num">ยังค้าง</th></tr></thead>
      <tbody>${Object.entries(cust).sort((a, b) => b[1].rev - a[1].rev).map(([n, c]) => `<tr><td>${esc(n)}</td>${cell(c.rev)}${cell(c.vat)}${cell(c.got)}${cell(c.wht)}${cell(c.due)}</tr>`).join("") || `<tr><td colspan="6" class="text-ink-2">ไม่มีรายการในปีนี้</td></tr>`}</tbody></table></div>`;
  bindYear();
}

// Thai corporate income tax for an SME (paid-up capital up to 5 M and revenue up to 30 M a year):
// 0% on the first 300,000 of net profit, 15% up to 3,000,000, 20% above. Others pay 20% flat.
function citSME(profit) {
  const p = Math.max(0, profit);
  return Math.max(0, Math.min(p, 3e6) - 3e5) * 0.15 + Math.max(0, p - 3e6) * 0.2;
}
async function pageMoneyTax() {
  const years = await yearsAvailable(), year = years.includes(moneyYear()) ? moneyYear() : years[0];
  const { sales, costs, pays } = await yearData(year);
  const s = (a, f) => a.reduce((t, r) => t + r[f], 0);
  const rev = s(sales, "amount_untaxed_signed"), cost = -s(costs, "amount_untaxed_signed"), profit = rev - cost;
  const wht = pays.reduce((t, p) => t + (p.withholding_amount || 0), 0);
  const sme = citSME(profit), flat = Math.max(0, profit) * 0.2;
  const vatm = Array.from({ length: 12 }, () => ({ out: 0, inp: 0 }));
  sales.forEach((m) => (vatm[Number(m.date.slice(5, 7)) - 1].out += m.amount_tax_signed));
  costs.forEach((m) => (vatm[Number(m.date.slice(5, 7)) - 1].inp += -m.amount_tax_signed));
  const row = (k, v, strong) => `<dt class="${strong ? "font-bold" : "text-ink-2"}">${k}</dt><dd class="text-right tabular-nums ${strong ? "font-bold" : ""}">${baht.format(v)}</dd>`;
  view.innerHTML = pageHead(`ภาษี ${year}`, "ประมาณการจากเอกสารที่ออกแล้วใน Odoo เพื่อวางแผน ไม่ใช่แบบยื่นภาษี ตัวเลขจริงให้ผู้ทำบัญชีตรวจ", yearPicker(years, year)) + `
    <div class="grid items-start gap-6 lg:grid-cols-2">
      <section class="cl-card grid gap-4"><h2 class="text-lg font-bold">ภาษีเงินได้นิติบุคคล (ประมาณ)</h2>
        <dl class="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2">
          ${row("รายได้ (ก่อน VAT)", rev)}${row("ค่าใช้จ่ายจากบิลซื้อ (ก่อน VAT)", cost)}${row("กำไรสุทธิโดยประมาณ", profit, true)}
          ${row("ภาษีแบบ SME (0% / 15% / 20%)", sme)}${row("ภาษีแบบอัตราเดียว 20%", flat)}
          ${row("หักภาษีที่ถูกหัก ณ ที่จ่ายแล้ว", -wht)}${row("ต้องจ่ายเพิ่มโดยประมาณ (SME)", Math.max(0, sme - wht), true)}
        </dl>
        <p class="text-sm text-ink-3">SME = ทุนชำระไม่เกิน 5 ล้าน และรายได้ไม่เกิน 30 ล้านบาทต่อปี: กำไร 300,000 บาทแรกยกเว้น ถึง 3 ล้านเสีย 15% ส่วนเกินเสีย 20% ค่าใช้จ่ายที่ไม่มีบิลใน Odoo ไม่ได้นับ</p>
        ${wht > sme ? `<div class="cl-alert"><svg class="cl-icon" aria-hidden="true"><use href="#i-info"/></svg><div><strong>ถูกหักไว้มากกว่าภาษีที่ประมาณ</strong>ขอคืนได้ประมาณ ${baht.format(wht - sme)}</div></div>` : ""}
      </section>
      <section class="cl-card grid gap-3"><h2 class="text-lg font-bold">ภาษีมูลค่าเพิ่ม รายเดือน (ภ.พ.30)</h2>
        <div class="cl-table-wrap"><table class="cl-table"><thead><tr><th scope="col">เดือน</th><th scope="col" class="cl-num">ภาษีขาย</th><th scope="col" class="cl-num">ภาษีซื้อ</th><th scope="col" class="cl-num">ต้องชำระ</th></tr></thead>
          <tbody>${vatm.map((v, i) => (v.out || v.inp) ? `<tr><td>${MONTHS[i]}</td><td class="cl-num">${money.format(v.out)}</td><td class="cl-num">${money.format(v.inp)}</td><td class="cl-num font-semibold">${money.format(v.out - v.inp)}</td></tr>` : "").join("") || `<tr><td colspan="4" class="text-ink-2">ไม่มีรายการในปีนี้</td></tr>`}</tbody></table></div>
        <p class="text-sm text-ink-3">ติดลบ = ภาษีซื้อมากกว่าภาษีขาย ยกไปเดือนถัดไปหรือขอคืน</p>
      </section>
    </div>`;
  bindYear();
}

async function pageMoneyCustomers() {
  const [rows, whts, terms] = await Promise.all([
    searchRead("res.partner", [["customer_rank", ">", 0]], ["name", "ref", "vat", "email", "phone", "pb_wht_tax_id", "property_payment_term_id", "credit", "l10n_th_branch_name"], { order: "name" }),
    searchRead("account.tax", [["is_withholding_tax", "=", true], ["type_tax_use", "=", "sale"]], ["name"], { order: "amount" }),
    searchRead("account.payment.term", [], ["name"], { order: "sequence, id" }),
  ]);
  view.innerHTML = pageHead("ลูกค้า", "ชื่อย่อ เลขผู้เสียภาษี หัก ณ ที่จ่ายที่ใช้ประจำ และเงื่อนไขชำระ ใบแจ้งหนี้ใหม่ใช้ค่าพวกนี้เอง", `<button class="cl-btn cl-btn--primary" type="button" data-cust-edit="0"><svg class="cl-icon" aria-hidden="true"><use href="#i-plus"/></svg>ลูกค้าใหม่</button>`) + `
    <form id="cust-form" class="cl-card mb-6 grid gap-3" hidden>
      <h2 class="text-lg font-bold" id="cf-title"></h2>
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="cl-field"><label class="cl-label" for="cf-name">ชื่อ</label><input class="cl-input" id="cf-name" name="name" required></div>
        <div class="cl-field"><label class="cl-label" for="cf-ref">ชื่อย่อ</label><input class="cl-input" id="cf-ref" name="ref"></div>
        <div class="cl-field"><label class="cl-label" for="cf-vat">เลขประจำตัวผู้เสียภาษี</label><input class="cl-input cl-mono" id="cf-vat" name="vat" inputmode="numeric" maxlength="13"></div>
        <div class="cl-field"><label class="cl-label" for="cf-branch">สาขา</label><input class="cl-input" id="cf-branch" name="branch" placeholder="สำนักงานใหญ่ หรือ 00001"></div>
        <div class="cl-field"><label class="cl-label" for="cf-wht">หัก ณ ที่จ่ายประจำ (งานบริการ)</label><select class="cl-select" id="cf-wht" name="wht"><option value="">ไม่หัก</option>${whts.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select></div>
        <div class="cl-field"><label class="cl-label" for="cf-term">เงื่อนไขชำระ</label><select class="cl-select" id="cf-term" name="term"><option value="">ไม่กำหนด</option>${terms.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select></div>
        <div class="cl-field"><label class="cl-label" for="cf-email">อีเมล</label><input class="cl-input" id="cf-email" name="email" type="email"></div>
        <div class="cl-field"><label class="cl-label" for="cf-phone">โทร</label><input class="cl-input" id="cf-phone" name="phone"></div>
      </div>
      <div class="flex gap-2"><button class="cl-btn cl-btn--primary" type="submit">บันทึก</button><button class="cl-btn cl-btn--ghost" type="button" id="cf-close">ปิด</button></div>
    </form>
    <div class="cl-table-wrap"><table class="cl-table"><thead><tr><th scope="col">ลูกค้า</th><th scope="col">เลขผู้เสียภาษี</th><th scope="col">หัก ณ ที่จ่าย</th><th scope="col">เงื่อนไขชำระ</th><th scope="col" class="cl-num">ค้างรับ</th><th scope="col"><span class="sr-only">แก้</span></th></tr></thead>
      <tbody>${rows.map((p) => `<tr><td>${esc(p.name)}${p.ref ? `<span class="block text-xs text-ink-3">${esc(p.ref)}</span>` : ""}</td>
        <td class="cl-mono">${esc(p.vat || "-")}</td><td>${esc(p.pb_wht_tax_id?.[1] || "-")}</td><td>${esc(p.property_payment_term_id?.[1] || "-")}</td>
        <td class="cl-num">${p.credit ? money.format(p.credit) : "-"}</td><td class="text-right"><button class="cl-btn cl-btn--ghost cl-btn--sm" type="button" data-cust-edit="${p.id}">แก้ไข</button></td></tr>`).join("")}</tbody></table></div>`;
  const f = $("#cust-form");
  let editing = 0;
  view.querySelectorAll("[data-cust-edit]").forEach((b) => b.addEventListener("click", () => {
    editing = Number(b.dataset.custEdit);
    const p = rows.find((r) => r.id === editing) || {};
    $("#cf-title").textContent = editing ? `แก้ไข ${p.name}` : "ลูกค้าใหม่";
    f.name.value = p.name || ""; f.ref.value = p.ref || ""; f.vat.value = p.vat || ""; f.branch.value = p.l10n_th_branch_name || "";
    f.wht.value = p.pb_wht_tax_id?.[0] || ""; f.term.value = p.property_payment_term_id?.[0] || ""; f.email.value = p.email || ""; f.phone.value = p.phone || "";
    f.hidden = false; f.name.focus();
  }));
  $("#cf-close").onclick = () => (f.hidden = true);
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (f.vat.value && !/^\d{13}$/.test(f.vat.value.trim())) { f.insertAdjacentHTML("afterbegin", errorBox(new Error("เลขผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก"))); return; }
    const vals = { name: f.name.value.trim(), ref: f.ref.value.trim() || false, vat: f.vat.value.trim() || false, l10n_th_branch_name: f.branch.value.trim() || false,
      pb_wht_tax_id: Number(f.wht.value) || false, property_payment_term_id: Number(f.term.value) || false, email: f.email.value.trim() || false, phone: f.phone.value.trim() || false };
    const sure = await confirmBox({ title: editing ? `บันทึกการแก้ไข ${vals.name}?` : `เพิ่มลูกค้า ${vals.name}?`, text: "ใบแจ้งหนี้ที่ออกไปแล้วไม่เปลี่ยน ค่าใหม่ใช้กับใบถัดไป",
      facts: [["ชื่อย่อ", vals.ref || "-"], ["เลขผู้เสียภาษี", vals.vat || "-"], ["หัก ณ ที่จ่าย", f.wht.selectedOptions[0].text], ["เงื่อนไขชำระ", f.term.selectedOptions[0].text]], ok: "บันทึก" });
    if (!sure) return;
    try {
      if (editing) await call("res.partner", "write", [[editing], vals]);
      else await call("res.partner", "create", [{ ...vals, is_company: true, customer_rank: 1 }]);
      toast("บันทึกลูกค้าแล้ว");
      route();
    } catch (err) { f.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
}

async function pageMoneyCompany() {
  const co = session.user_companies?.current_company;
  const [[c], journals] = await Promise.all([
    searchRead("res.company", [["id", "=", co]], ["name", "vat", "street", "street2", "city", "zip", "phone", "email", "l10n_th_is_vat_registered", "partner_id", "currency_id"]),
    searchRead("account.journal", [["type", "in", ["sale", "bank", "cash"]]], ["name", "code", "type"]),
  ]);
  const banks = await searchRead("res.partner.bank", [["partner_id", "=", c.partner_id[0]]], ["bank_name", "account_number", "holder_name"]).catch(() => []);
  const fact = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  view.innerHTML = pageHead("บริษัท", "ผู้ออกเอกสาร: ชื่อ ที่อยู่ เลขผู้เสียภาษี และบัญชีธนาคารที่พิมพ์บนใบแจ้งหนี้ แก้ได้ใน Odoo โดยผู้ดูแล", odooLink("settings")) + `
    <div class="grid items-start gap-6 lg:grid-cols-2">
      <section class="cl-card grid gap-3"><h2 class="text-lg font-bold">${esc(c.name)}</h2>
        <dl class="cl-dialog__facts">${fact("เลขผู้เสียภาษี", `<span class="cl-mono">${esc(c.vat || "-")}</span>`)}
          ${fact("จด VAT", c.l10n_th_is_vat_registered ? "จดแล้ว: ออกใบกำกับภาษีทุกครั้งที่ออกใบแจ้งหนี้" : "ยังไม่จด")}
          ${fact("ที่อยู่", esc([c.street, c.street2, c.city, c.zip].filter(Boolean).join(" ") || "-"))}${fact("โทร", esc(c.phone || "-"))}${fact("อีเมล", esc(c.email || "-"))}${fact("สกุลเงิน", esc(c.currency_id?.[1] || ""))}</dl>
      </section>
      <section class="cl-card grid gap-3"><h2 class="text-lg font-bold">บัญชีรับเงิน</h2>
        ${banks.length ? `<ul>${banks.map((b) => `<li class="border-b border-line py-2 last:border-b-0"><span class="font-semibold">${esc(b.bank_name || "")}</span> <span class="cl-mono">${esc(b.account_number)}</span><span class="block text-sm text-ink-3">${esc(b.holder_name || "")}</span></li>`).join("")}</ul>` : `<p class="text-sm text-ink-2">ยังไม่มีบัญชีธนาคาร</p>`}
        <h3 class="mt-2 font-bold">สมุดรายวัน</h3>
        <ul class="text-sm">${journals.map((j) => `<li class="flex justify-between border-b border-line py-1.5 last:border-b-0"><span>${esc(j.name)}</span><span class="cl-mono text-ink-3">${esc(j.code)}</span></li>`).join("")}</ul>
        <p class="text-sm text-ink-3">เลขที่เอกสารมาจากลำดับของแต่ละสมุด เช่น INV/2026/00001 ออกตอนกดออกใบ ร่างไม่มีเลข จึงไม่มีเลขโดด</p>
      </section>
    </div>`;
}

// a certified copy of an ID card for a receipt (Ledger Loom's ใบรับเงิน): the picture never leaves the browser
// until the person attaches it; the watermark says what it may be used for, and "สำเนาถูกต้อง" with the date sits under it.
async function pageMoneyCopy() {
  const pays = await searchRead("account.payment", [["partner_type", "=", "customer"]], ["name", "partner_id", "date"], { order: "id desc", limit: 50 });
  view.innerHTML = pageHead("สำเนาบัตรรับรอง", "ทำสำเนาบัตรประชาชนพร้อมลายน้ำ คำว่า สำเนาถูกต้อง และวันที่ แล้วแนบกับใบรับเงิน รูปอยู่ในเครื่องจนกว่าจะกดแนบ") + `
    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <form id="copy-form" class="cl-card grid gap-3">
        <div class="cl-field"><label class="cl-label" for="c-file">รูปบัตร</label><input class="cl-input" id="c-file" name="file" type="file" accept="image/*" required></div>
        <div class="cl-field"><label class="cl-label" for="c-wm">ลายน้ำ</label><input class="cl-input" id="c-wm" name="wm" value="ใช้สำหรับรับเงินเท่านั้น"></div>
        <div class="cl-field"><label class="cl-label" for="c-date">วันที่</label><input class="cl-input" id="c-date" name="date" type="date" value="${todayISO()}"></div>
        <div class="cl-field"><label class="cl-label" for="c-pay">แนบกับใบรับเงิน</label><select class="cl-select" id="c-pay" name="pay">${pays.map((p) => `<option value="${p.id}">${esc(p.name)} · ${esc(p.partner_id?.[1] || "")}</option>`).join("")}</select></div>
        <div class="flex flex-wrap gap-2"><button class="cl-btn cl-btn--primary" type="submit" ${pays.length ? "" : "disabled"}>แนบกับใบรับเงิน</button><button class="cl-btn cl-btn--secondary" type="button" id="c-save">บันทึกลงเครื่อง</button></div>
      </form>
      <section class="cl-card grid place-items-center"><canvas id="c-canvas" class="w-full max-w-[640px] rounded-control border border-line" width="1200" height="1500" aria-label="ตัวอย่างสำเนา"></canvas></section>
    </div>`;
  const f = $("#copy-form"), cv = $("#c-canvas"), g = cv.getContext("2d");
  let img = null;
  const draw = () => {
    const ink = "#222"; // the copy is paper: dark ink on white in either theme
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
    const bx = 150, by = 120, bw = 900, bh = 570;
    if (img) { const k = Math.min(bw / img.width, bh / img.height), w = img.width * k, h = img.height * k; g.drawImage(img, bx + (bw - w) / 2, by + (bh - h) / 2, w, h); }
    else { g.strokeStyle = "#999"; g.setLineDash([12, 8]); g.strokeRect(bx, by, bw, bh); g.setLineDash([]); g.fillStyle = "#777"; g.font = "36px sans-serif"; g.textAlign = "center"; g.fillText("เลือกรูปบัตร", bx + bw / 2, by + bh / 2); }
    // watermark across the card, between two lines below it, so it cannot be cropped off both
    const wm = `# ${f.wm.value.trim()} #`;
    g.save(); g.globalAlpha = 0.35; g.fillStyle = "#1070C0"; g.font = "bold 54px sans-serif"; g.textAlign = "center";
    g.translate(bx + bw / 2, by + bh / 2); g.rotate(-0.35); g.fillText(wm, 0, 0); g.restore();
    g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(200, 800); g.lineTo(1000, 800); g.moveTo(200, 880); g.lineTo(1000, 880); g.stroke();
    g.fillStyle = ink; g.textAlign = "center"; g.font = "40px sans-serif"; g.fillText(wm, 600, 855);
    g.font = "bold 48px sans-serif"; g.fillText("สำเนาถูกต้อง", 820, 990);
    g.font = "38px sans-serif"; g.fillText(f.date.value ? new Date(f.date.value + "T00:00:00").toLocaleDateString("th-TH", { day: "2-digit", month: "2-digit", year: "numeric" }) : "", 820, 1070);
  };
  f.file.onchange = async () => { img = f.file.files[0] ? await createImageBitmap(f.file.files[0]) : null; draw(); };
  f.addEventListener("input", draw);
  draw();
  const blob = () => new Promise((r) => cv.toBlob(r, "image/jpeg", 0.85));
  $("#c-save").onclick = async () => {
    if (!img) return f.insertAdjacentHTML("afterbegin", errorBox(new Error("เลือกรูปบัตรก่อน")));
    const a = document.createElement("a"); a.href = URL.createObjectURL(await blob()); a.download = `สำเนาบัตร-${f.date.value}.jpg`; a.click();
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const sure = await confirmBox({ title: "แนบสำเนาบัตรกับใบรับเงิน?", text: "รูปสำเนาที่มีลายน้ำจะเก็บใน Odoo ติดกับใบรับเงินนี้ คนที่เห็นใบรับเงินจะเห็นรูป",
      facts: [["ใบรับเงิน", f.pay.selectedOptions[0].text], ["ลายน้ำ", f.wm.value], ["วันที่", dmy(f.date.value)]], ok: "แนบ" });
    if (!sure) return;
    try {
      const b = await blob();
      const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(b); });
      await call("ir.attachment", "create", [{ name: `สำเนาบัตรรับรอง-${f.date.value}.jpg`, raw: b64, mimetype: "image/jpeg", res_model: "account.payment", res_id: Number(f.pay.value) }]);
      toast("แนบสำเนาแล้ว");
      location.hash = "#money/pay";
    } catch (err) { f.insertAdjacentHTML("afterbegin", errorBox(err)); }
  };
}

// ---------- routing ----------
const routes = { home: pageHome, sales: pageSales, "sales/new": pageNewQuote, ship: pageShip, "ship/:id": pageShipOne,
  stock: pageStock, buy: pageBuy, "buy/:id": pageBuyOne, approve: pageApprove, log: pageLog,
  money: pageMoney, "money/new": pageMoneyNew, "money/:id": pageMoneyOne, "money/pay": pageMoneyPay, "money/summary": pageMoneySummary,
  "money/tax": pageMoneyTax, "money/customers": pageMoneyCustomers, "money/company": pageMoneyCompany, "money/copy": pageMoneyCopy };
async function route() {
  const key = location.hash.slice(1) || "home";
  const [top, arg] = key.split("/");
  const page = routes[key] || (/^\d+$/.test(arg || "") && routes[top + "/:id"] ? () => routes[top + "/:id"](Number(arg)) : pageHome);
  view.innerHTML = loading();
  syncSubnav();
  try {
    await page();
    refreshBadge();
  } catch (err) {
    if (err.expired) return showLogin();
    view.innerHTML = errorBox(err);
  }
  view.focus({ preventScroll: true });
}

async function refreshBadge() {
  try {
    const n = (await call("sale.order", "search_count", [[["state", "in", ["draft", "sent"]]]]))
      + (await call("purchase.order", "search_count", [[["state", "in", ["draft", "sent", "to approve"]]]]));
    document.querySelectorAll("[data-approve-count]").forEach((b) => { b.textContent = n; b.hidden = !n; });
  } catch { /* the badge is a nicety */ }
}

// ---------- session ----------
function showLogin(message) {
  $("#app").hidden = true;
  $("#login").hidden = false;
  const box = $("#login-error");
  box.hidden = !message;
  box.textContent = message || "";
  $("#l-login").focus();
}
function showApp() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  document.querySelectorAll("[data-user]").forEach((el) => (el.textContent = session.name));
  document.querySelectorAll("[data-logout]").forEach((b) => (b.hidden = false));
  const co = session.user_companies?.current_company;
  const coName = session.user_companies?.allowed_companies?.[co]?.name || "";
  document.querySelectorAll("[data-company]").forEach((el) => (el.textContent = coName));
  loadOracle().then(route);
}

$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  btn.setAttribute("aria-busy", "true");
  try {
    await rpc("/web/session/authenticate", { db: config.db, login: e.target.login.value.trim(), password: e.target.password.value });
    session = await rpc("/web/session/get_session_info");
    e.target.password.value = "";
    showApp();
  } catch (err) {
    showLogin(/access denied|wrong login|credentials/i.test(err.message) ? "อีเมลหรือรหัสผ่านไม่ถูกต้อง" : err.message);
  } finally { btn.removeAttribute("aria-busy"); }
});
document.querySelectorAll("[data-logout]").forEach((b) => b.addEventListener("click", async () => {
  if (!(await confirmBox({ title: "ออกจากระบบ?", facts: [["บัญชี", session?.name || "-"]], ok: "ออกจากระบบ" }))) return;
  try { await rpc("/web/session/destroy"); } catch { /* already gone */ }
  session = null;
  showLogin();
}));
window.addEventListener("hashchange", () => session && route());

// the box serves kit.config.json ({"db": "<odoo database>", "demo": {"login", "password"}});
// it is not in the repo. "demo" is the public try-it account, shown on the login page.
config = await fetch("kit.config.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
if (config.demo?.login && config.demo?.password) {
  $("[data-demo-login]").textContent = config.demo.login;
  $("[data-demo-password]").textContent = config.demo.password;
  $("#demo-box").hidden = false;
  $("#demo-go").addEventListener("click", () => {
    $("#l-login").value = config.demo.login;
    $("#l-pass").value = config.demo.password;
    $("#login-form").requestSubmit($("#login-form").querySelector('[type="submit"]'));
  });
}
try {
  session = await rpc("/web/session/get_session_info");
  if (!session?.uid) throw new Error("no session");
  showApp();
} catch {
  showLogin();
}
