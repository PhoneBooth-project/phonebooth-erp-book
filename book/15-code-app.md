# โค้ดแอป: app.js, topbar.js และ nginx

บทนี้อ่านโค้ดฝั่งหน้าจอทั้งหมดของแอป Phone Booth สามไฟล์หลักคือ `app.js` (1,202 บรรทัด) `topbar.js` (90 บรรทัด) และ `index.html` (100 บรรทัด) กับไฟล์ตั้งค่า `ui.nginx.conf` ที่เป็นประตูหน้าบ้าน ตัวเลขสองตัวแรกมาจากการนับบรรทัดจริง และในไฟล์ `app.js` มี `confirmBox(` 14 ที่ เป็นบรรทัดนิยามฟังก์ชัน 1 ที่ และจุดที่เรียกใช้ 13 จุด

![ขนาดไฟล์หน้าจอของแอป](images/G15a-frontend-size.png)

ภาพนี้สรุปตัวเลขที่วัดจากไฟล์จริง ให้ดูว่าทั้งแอปที่ทำงานครบตั้งแต่ขายยันออกใบ 50 ทวิ อยู่ในไฟล์ JavaScript ไฟล์เดียวกับอีกไฟล์เล็กๆ

เราจะไม่อ่านครบทั้ง 1,202 บรรทัด เพราะหน้าส่วนใหญ่ใช้รูปแบบเดียวกัน เลือกหน้าที่เป็นตัวแทนของแต่ละแบบ แล้วอ่านทีละบรรทัด โค้ดเต็มอยู่ในภาคผนวก ลำดับที่อ่านคือ โครงของหน้า การคุยกับ Odoo การเข้าระบบ กล่องยืนยัน การแปลข้อความผิดพลาด ตัวจัดเส้นทาง แถบเมนู และ nginx

## ไม่มี framework: JavaScript ล้วน

framework คือชุดโค้ดสำเร็จรูปที่ช่วยสร้างหน้าเว็บ เช่น React หรือ Vue แอปนี้ไม่ใช้ตัวไหนเลย ไม่มีขั้นตอน build ไม่มี `node_modules` เบราว์เซอร์โหลดไฟล์ `.js` ตรงๆ เหตุผลที่เลือกทางนี้คือต้นแบบนี้ต้องอ่านง่ายสำหรับคนที่ยังไม่เคยเขียนอะไรมาก่อน และทุกบรรทัดต้องชี้กลับไปหาสิ่งที่เกิดใน Odoo ได้

ดูหน้าแม่ก่อน `index.html` ทำหน้าที่เป็นโครง มีสามส่วนที่สลับกันแสดง

ไฟล์: cat-lab-ltd/ui-kit/index.html

```html
<main id="login" class="grid min-h-dvh content-center justify-items-center px-4 py-10" hidden>
  <form id="login-form" class="cl-card grid w-full max-w-[400px] gap-4">
```

```html
<div id="app" class="flex min-h-dvh flex-col" hidden>
  <header data-topbar></header>
  <script src="topbar.js"></script>
  <!-- second row: the parts of the current app area (บัญชี has tabs); app.js fills it or hides it -->
  <nav class="cl-subnav" aria-label="ส่วนของหน้านี้" data-subnav hidden></nav>
  <main id="view" class="mx-auto w-full flex-1 max-w-[1100px] px-[clamp(16px,4vw,40px)] py-8" tabindex="-1" aria-live="polite"></main>
</div>
```

บล็อกแรกคือหน้าเข้าสู่ระบบ บล็อกที่สองคือตัวแอป ทั้งสองมีแอตทริบิวต์ `hidden` ตั้งแต่ต้น คือซ่อนไว้ก่อน ให้ `app.js` เป็นคนเปิดตัวใดตัวหนึ่งหลังรู้ว่ามี session หรือไม่ ผลคือคนที่ยังไม่ login จะไม่เห็นหน้าแอปแม้แต่เสี้ยววินาที

บล็อกที่สองมีอะไรควรรู้หลายอย่าง

- `<header data-topbar>` เป็นที่ว่างให้ `topbar.js` มาเติมแถบเมนู แอตทริบิวต์ที่ขึ้นต้น `data-` เป็นป้ายที่เราตั้งเอง โค้ด JavaScript หาองค์ประกอบด้วยป้ายเหล่านี้
- `<script src="topbar.js">` อยู่ติดใต้ header โดยตรง เพื่อให้ไฟล์นั้นหา header เจอทันทีที่โหลด
- `<nav data-subnav>` คือแถวแท็บแถวที่สอง `app.js` เป็นคนเติมหรือซ่อน
- `<main id="view">` คือพื้นที่ที่ทุกหน้าถูกวาดลงไป มันมี `tabindex="-1"` ให้โค้ดย้ายโฟกัสมาที่นี่ได้ตอนเปลี่ยนหน้า (ช่วยคนที่ใช้โปรแกรมอ่านหน้าจอ) และ `aria-live="polite"` บอกโปรแกรมอ่านหน้าจอให้อ่านเนื้อหาใหม่เมื่อเปลี่ยน

บรรทัดสุดท้ายของไฟล์โหลดตัวแอป

ไฟล์: cat-lab-ltd/ui-kit/index.html

```html
<script src="app.js" type="module"></script>
```

`type="module"` สำคัญด้วยเหตุสองข้อ โค้ดในไฟล์รันแบบ module ซึ่งมีขอบเขตตัวแปรของตัวเอง ไม่รั่วออกไปเป็นตัวแปรส่วนกลาง และ module ใช้ `await` ที่ระดับบนสุดของไฟล์ได้ ท้ายไฟล์ `app.js` ใช้ความสามารถนี้จริงตอนอ่านค่าตั้งค่าและตรวจ session

![แถบเมนูบนสุดและแถวแท็บของส่วนบัญชี](images/40-invoices.png)

ภาพนี้คือหน้ารายการใบแจ้งหนี้หลัง login ให้ดูแถบเมนูบนสุดที่ `topbar.js` สร้างขึ้น กับแถวแท็บที่สองของส่วน "บัญชี" ที่ `syncSubnav` เติม เมนูทั้งหมดไม่ได้เขียนไว้ใน `index.html` เลย

ต่อไปคือหัวไฟล์ `app.js`

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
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
```

คอมเมนต์ห้าบรรทัดแรกคือสัญญาของไฟล์นี้ และเป็นประโยคที่สำคัญที่สุดของทั้งบท `it has no business logic of its own` ไฟล์นี้ไม่มีตรรกะธุรกิจของตัวเอง ไม่คิดภาษี ไม่คิดเลขที่ใบ ไม่ตัดสินว่าใครกดอะไรได้ สิ่งเหล่านี้เป็นของ Odoo ทั้งหมด `app.js` ทำสองอย่างคือแสดงข้อมูลและเรียกเมธอดที่ Odoo มีอยู่แล้ว

บรรทัดที่เหลือเป็นเครื่องมือเล็กๆ

- `$` คือทางลัดของ `querySelector` ที่หาองค์ประกอบด้วยตัวเลือก CSS พารามิเตอร์ `root = document` คือค่าเริ่มต้น ถ้าไม่บอกก็หาทั้งหน้า
- `view` เก็บองค์ประกอบ `#view` ไว้ครั้งเดียว ทุกหน้าเขียนลงตัวแปรนี้
- `baht`, `num`, `money` สามตัวจัดรูปตัวเลขด้วย `Intl.NumberFormat` ซึ่งเป็นของที่มากับเบราว์เซอร์ `th-TH` คือรูปแบบไทย `baht` ใส่สัญลักษณ์เงินบาทและทศนิยมสองตำแหน่งเสมอ `money` ทศนิยมสองตำแหน่งแต่ไม่ใส่สัญลักษณ์ ใช้ในตาราง และ `num` ไม่เกินสองตำแหน่งตามต้องการ ใช้กับจำนวนสต๊อก
- `esc` คือฟังก์ชันที่ต้องจำ มันเปลี่ยนอักขระ `& < > " '` เป็นรหัส HTML ของมัน ทุกครั้งที่แอปเอาข้อความจาก Odoo ไปใส่ในหน้า (ชื่อลูกค้า ชื่อสินค้า) ต้องผ่าน `esc` ก่อน ถ้าไม่ผ่าน ชื่อลูกค้าที่พิมพ์เป็นแท็ก `script` จะรันในหน้าของคนอื่น ช่อง `s ?? ""` แปลงค่า `null` หรือ `undefined` เป็นข้อความว่างก่อน กันไม่ให้ขึ้นคำว่า `undefined` บนหน้า
- `config` กับ `session` เป็นตัวแปรที่เปลี่ยนค่าได้ (`let`) ตัวแรกเก็บค่าตั้งค่าของเครื่อง ตัวหลังเก็บข้อมูล session ของผู้ใช้ที่ login อยู่

## call() และ searchRead(): คุยกับ Odoo ผ่าน JSON-RPC

JSON-RPC คือวิธีเรียกฟังก์ชันที่อยู่อีกเครื่องโดยส่งข้อความ JSON ไปหนึ่งก้อน แล้วรับคำตอบ JSON กลับหนึ่งก้อน Odoo มีประตูนี้ให้อยู่แล้วที่ `/web/dataset/call_kw/<model>/<method>` เราไม่ได้สร้างประตูใหม่ แอปทั้งแอปคุยกับ Odoo ผ่านสามบรรทัดแรกของหัวข้อนี้

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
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
```

อ่านทีละบรรทัด

- `class OdooError extends Error {}` สร้างชนิดข้อผิดพลาดของเราเอง หน้าอื่นแยกได้ว่าข้อผิดพลาดนี้มาจาก Odoo
- `async function` คือฟังก์ชันที่ทำงานแบบรอผลได้ ภายในใช้ `await` หยุดรอจนอีกฝั่งตอบ โดยไม่ทำให้หน้าจอค้าง
- `fetch(path, {...})` ส่ง HTTP request `method: "POST"` และ `Content-Type: application/json` ตามที่ Odoo คาดหวัง ส่วนที่ควรอ่านช้าคือ `credentials: "same-origin"` บอกเบราว์เซอร์ให้แนบ cookie ของ session ไปกับ request เพราะแอปกับ Odoo อยู่ที่ origin เดียวกัน (nginx ที่เดียว ดูหัวข้อสุดท้าย) cookie ที่ Odoo ให้ตอน login จึงไปถึง Odoo เองทุกครั้ง โดยแอปไม่ต้องจัดการ token ใดๆ
- `JSON.stringify({ jsonrpc: "2.0", method: "call", params })` ห่อพารามิเตอร์ในซองของ JSON-RPC ที่ Odoo รู้จัก
- `res.json().catch(...)` อ่านคำตอบเป็น JSON ถ้าอ่านไม่ได้ (เช่นเซิร์ฟเวอร์ตอบหน้า HTML ของข้อผิดพลาด) ก็สร้างก้อนข้อผิดพลาดที่มีข้อความ `HTTP` ตามด้วยรหัสสถานะแทน แทนที่จะปล่อยให้ข้อผิดพลาดของ JSON ที่อ่านไม่ออกโผล่มา
- ถ้าคำตอบมี `error` ก็สร้าง `OdooError` โดยเลือกข้อความจาก `error.data.message` ก่อน เพราะข้อความของ `UserError` (เช่นข้อความจากรั้ว AI) อยู่ที่นั่น ถ้าไม่มีก็ใช้ `error.message`
- `e.expired = body.error.code === 100` ทำป้ายไว้ว่า session หมดอายุ Odoo ใช้รหัส 100 สำหรับกรณีนี้ ตัวจัดเส้นทางใช้ป้ายนี้พากลับไปหน้า login (ดูหัวข้อตัวจัดเส้นทาง)
- `return body.result` คืนเฉพาะผลลัพธ์ ซองถูกลอกทิ้ง

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
const call = (model, method, args = [], kwargs = {}) =>
  rpc(`/web/dataset/call_kw/${model}/${method}`, { model, method, args, kwargs });
const searchRead = (model, domain, fields, extra = {}) => call(model, "search_read", [domain], { fields, ...extra });
```

สองบรรทัดนี้คือ "API" ทั้งหมดของแอป `call` เรียกเมธอดใดๆ ของ model ใดๆ ใน Odoo `model` คือชื่อ model เช่น `sale.order` `method` คือชื่อเมธอด เช่น `action_confirm` `args` คืออาร์กิวเมนต์ตามตำแหน่ง ซึ่งส่วนใหญ่คือรายการ id ของเอกสารที่จะทำ และ `kwargs` คืออาร์กิวเมนต์ที่ตั้งชื่อ โครงสร้างตรงกับที่ Python ฝั่ง Odoo รับ

`searchRead` เป็นทางลัดของ `call` ที่ใช้บ่อยที่สุด มันเรียก `search_read` ซึ่งค้นแถวตามเงื่อนไข (`domain`) แล้วอ่านเฉพาะช่องที่ขอ (`fields`) ในครั้งเดียว เงื่อนไขเป็นรายการสามตัวแบบเดียวกับที่ฝั่ง Python ใช้ เช่น `["state", "in", ["draft", "sent"]]` อาร์กิวเมนต์ `extra` ให้ใส่ตัวเลือกเพิ่ม เช่น `order` กับ `limit` ผ่าน `...extra` ซึ่งเป็นการกระจายคุณสมบัติของวัตถุมารวมกัน

ผลลัพธ์ของการออกแบบนี้คือ แอปไม่มีฟังก์ชัน "สร้างใบเสนอราคา" ของตัวเอง ตอนสร้างก็เรียก `call("sale.order", "create", [{...}])` ตรงๆ เมธอดและชื่อ model เหล่านี้คือเมธอดชุดเดียวกับที่ MCP ของบทก่อนเรียก และชุดเดียวกับที่ปุ่มใน Odoo เรียก ดังนั้นสิทธิ์ record rule และรั้ว AI จึงบังคับใช้กับแอปโดยอัตโนมัติ เราไม่ได้เขียนอะไรเพิ่ม

## เข้าระบบและ session

หน้า login ใช้บัญชีของ Odoo จริง ดูฝั่งส่งฟอร์มก่อน

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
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
```

`addEventListener("submit", ...)` ผูกฟังก์ชันกับเหตุการณ์ส่งฟอร์ม ข้างในมีรายละเอียดที่ควรอ่านทีละข้อ

- `e.preventDefault()` กันไม่ให้เบราว์เซอร์ส่งฟอร์มแบบเดิมที่โหลดหน้าใหม่ เราจะส่งเองผ่าน `rpc`
- `e.submitter` คือปุ่มที่กด `aria-busy="true"` ทำให้ปุ่มแสดงสถานะรอ (CSS ของชุดออกแบบดูแอตทริบิวต์นี้) และกันกดซ้ำ ตอนจบ `finally` เอาแอตทริบิวต์ออกเสมอ ไม่ว่าสำเร็จหรือล้ม
- `/web/session/authenticate` คือประตู login ของ Odoo รับชื่อฐานข้อมูล (`config.db`) ชื่อผู้ใช้ และรหัสผ่าน ถ้าถูก Odoo ตอบพร้อมตั้ง cookie ของ session
- `/web/session/get_session_info` ขอข้อมูลของ session ที่เพิ่งได้ เช่นชื่อผู้ใช้และบริษัท เก็บใน `session`
- `e.target.password.value = ""` ล้างช่องรหัสผ่านทันทีหลังใช้ ไม่ปล่อยไว้ในหน้า
- ถ้าล้มเหลว ข้อความของ Odoo ที่ตรงกับคำว่า `access denied`, `wrong login` หรือ `credentials` ถูกแทนด้วยข้อความไทยบรรทัดเดียวว่า "อีเมลหรือรหัสผ่านไม่ถูกต้อง" นอกนั้นแสดงข้อความตามที่ได้

รหัสผ่านไม่ถูกเก็บที่ไหนในแอปเลย ไม่อยู่ใน `localStorage` ไม่อยู่ในตัวแปรใดๆ หลังจากส่งให้ Odoo แล้ว ที่เหลือคือ cookie

ฝั่งท้ายไฟล์ มีโค้ดที่รันตอนโหลดหน้า

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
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
```

บรรทัดแรกใช้ `await` ระดับบนสุดอ่านไฟล์ `kit.config.json` จากเซิร์ฟเวอร์ ไฟล์นี้ไม่อยู่ใน repo แต่ละเครื่องมีของตัวเอง เก็บชื่อฐานข้อมูลและบัญชีทดลอง `cache: "no-store"` กันเบราว์เซอร์จำค่าเก่า ถ้าอ่านไม่ได้ก็ใช้วัตถุว่าง `{}` ไม่ให้แอปล้ม

เครื่องหมาย `?.` เรียกว่า optional chaining อ่านว่า "ถ้ามีก็เอา ถ้าไม่มีก็ถือว่าไม่มีค่า ไม่ต้องพัง" `config.demo?.login` ปลอดภัยแม้ไม่มี `demo` เลย ถ้ามีบัญชีทดลองครบทั้งผู้ใช้และรหัสผ่าน ก็แสดงกล่อง "ลองกดเล่นได้เลย" (`#demo-box`) ที่หน้า login กดปุ่มแล้วโค้ดกรอกสองช่องและส่งฟอร์มแทนคน บัญชีและรหัสไม่ได้ฝังในไฟล์ที่เผยแพร่ แต่มาจากไฟล์ตั้งค่าของเครื่อง

บล็อก `try` สุดท้ายคือการเข้าซ้ำ ถ้าเบราว์เซอร์ยังมี cookie ของ session เดิม การขอ `get_session_info` จะได้ `uid` กลับมา และเข้าแอปได้เลยโดยไม่ต้องพิมพ์รหัสอีก ถ้าไม่มี `uid` ก็ throw เอง ไปลงที่ `catch` แล้วแสดงหน้า login

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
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
```

`showApp` สลับสองบล็อกที่ซ่อนอยู่ แล้วเติมชื่อผู้ใช้ลงทุกที่ที่มีป้าย `data-user` (แถบเมนูที่ `topbar.js` สร้างมีป้ายนี้) และเปิดปุ่มออกจากระบบ การหาชื่อบริษัท `allowed_companies?.[co]?.name` ใช้ `?.` ซ้อนกัน เพราะข้อมูล session ในบางรุ่นหรือบางบัญชีอาจไม่มีส่วนนี้ บรรทัดสุดท้าย `loadOracle().then(route)` รอให้โหลดรายชื่อบัญชี AI เสร็จก่อน แล้วค่อยวาดหน้า ลำดับนี้สำคัญเพราะหน้า "บันทึก" และ "อนุมัติ" ต้องรู้แล้วว่าบัญชีไหนเป็น AI ตอนวาดแถวแรก

## confirmBox: กล่องยืนยันของเราเอง

คำสั่งที่ได้จาก Nat ตรงๆ คือ "ทุก action ควรมีหน้าจอ confirm ด้วย แต่ว่าไม่ได้ทำเป็น alert นะ ต้องทำกล่องเองครับ" ในโค้ดทั้งแอปจึงไม่มี `window.confirm` เลย มีฟังก์ชัน `confirmBox` ที่เรียกใช้ 13 จุด

ตัวกล่องอยู่ใน `index.html` เป็นองค์ประกอบ `dialog` ซึ่งเป็นกล่องโต้ตอบที่มากับเบราว์เซอร์รุ่นใหม่

ไฟล์: cat-lab-ltd/ui-kit/index.html

```html
<dialog class="cl-dialog" id="confirm" aria-labelledby="confirm-title">
  <form method="dialog">
    <div class="cl-dialog__body">
      <h2 class="cl-dialog__title" id="confirm-title"></h2>
      <p class="text-ink-2" id="confirm-text"></p>
      <dl class="cl-dialog__facts" id="confirm-facts"></dl>
    </div>
    <div class="cl-dialog__actions">
      <button class="cl-btn cl-btn--secondary" value="cancel" autofocus>ยกเลิก</button>
      <button class="cl-btn cl-btn--primary" value="ok" id="confirm-ok"></button>
    </div>
  </form>
</dialog>
```

ฟอร์มข้างในมี `method="dialog"` ซึ่งเป็นวิธีพิเศษ เมื่อกดปุ่มใดปุ่มหนึ่งในฟอร์มชนิดนี้ เบราว์เซอร์ปิดกล่อง และเก็บ `value` ของปุ่มที่กดไว้ใน `returnValue` ของกล่อง ปุ่ม "ยกเลิก" มีค่า `cancel` ปุ่มยืนยันมีค่า `ok` ปุ่มแรกมี `autofocus` ซึ่งเป็นสาเหตุที่เมื่อกล่องเปิด โฟกัสอยู่ที่ "ยกเลิก" ไม่ใช่ปุ่มยืนยัน ถ้าคนกด Enter รัวๆ โดยไม่ได้อ่าน ผลคือยกเลิก ไม่ใช่ทำจริง ส่วนหัวเรื่อง ข้อความ และตารางข้อเท็จจริง (`dl` คือรายการแบบ ชื่อ ค่า) ว่างเปล่า รอ JavaScript เติม

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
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
```

ลายเซ็น `confirmBox({ title, text = "", facts = [], ok })` รับวัตถุหนึ่งก้อนและแยกช่องออกมาเลย (destructuring) `title` กับ `ok` จำเป็น `text` กับ `facts` เป็นตัวเลือก ถ้าไม่ส่งมาก็เป็นข้อความว่างกับรายการว่าง

- สามบรรทัดแรกเติมหัวเรื่อง ข้อความ และซ่อนย่อหน้าถ้าไม่มีข้อความ (`hidden = !text`)
- `facts.map(([k, v]) => ...)` แปลงรายการคู่ `[ชื่อ, ค่า]` เป็นแท็ก `dt` กับ `dd` ทั้งชื่อและค่าผ่าน `esc` ทุกตัว เพราะค่ามาจากข้อมูลลูกค้า
- `dlg.returnValue = "cancel"` ตั้งค่าเริ่มต้นเป็นยกเลิกก่อนเปิดทุกครั้ง ถ้ากล่องปิดด้วยวิธีที่ไม่ผ่านปุ่ม (เช่นกด Esc) ค่านี้ยังเป็น `cancel`
- ส่วนที่เป็นหัวใจ คือ `new Promise` Promise คือ "คำสัญญาว่าจะมีค่าให้ทีหลัง" ฟังก์ชันคืนคำสัญญานี้ทันที แล้วรอจนกล่องปิด จึงเรียก `resolve` ด้วยผลว่า `returnValue` เป็น `ok` หรือไม่ `{ once: true }` ทำให้ตัวฟังเหตุการณ์ `close` ทำงานครั้งเดียวแล้วหายไป ไม่สะสมทุกครั้งที่เปิดกล่อง
- `dlg.showModal()` เปิดกล่องแบบ modal ซึ่งเบราว์เซอร์เป็นคนทำให้พื้นหลังกดไม่ได้ ดักโฟกัสไว้ในกล่อง และปิดด้วย Esc ให้เอง
- ตัวฟังที่ `document` ด้านล่าง จับการคลิกนอกกล่อง เมื่อคลิกที่พื้นหลังของ `dialog` เหตุการณ์จะมี `target.id` เป็น `confirm` ก็ปิดด้วยค่า `cancel`

เพราะฟังก์ชันคืน Promise จุดเรียกใช้จึงเขียนได้เป็นเส้นตรง

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
    const sure = await confirmBox({
      title: "บันทึกใบเสนอราคานี้ไหม?",
      text: "Odoo จะสร้างใบเสนอราคาสถานะร่าง ยังไม่ตัดสต็อก จนกว่าจะมีคนกดยืนยันในหน้าอนุมัติ",
      facts: [["ลูกค้า", form.partner.selectedOptions[0]?.text || "-"],
        ["รายการ", rows.map((l) => `${l.querySelector("select").selectedOptions[0]?.text} × ${l.querySelector("input").value}`).join(", ")],
        ["รวมโดยประมาณ", $("#q-total").textContent]],
      ok: "บันทึกใบเสนอราคา",
    });
    if (!sure) return;
```

นี่คือรูปแบบที่ทุกปุ่มที่เขียนลง Odoo ใช้ `await confirmBox(...)` หยุดรอจนคนตัดสินใจ ได้ `true` หรือ `false` กลับมา `if (!sure) return` ออกจากฟังก์ชันทันทีถ้าไม่ยืนยัน ไม่มีการเรียก Odoo เลย โค้ดที่เขียนจริงอยู่หลังบรรทัดนี้ จึงไม่มีทางรันโดยไม่ผ่านกล่อง ข้อความในกล่องบอกผลของการกด ("ยังไม่ตัดสต็อก จนกว่าจะมีคนกดยืนยัน") และ `facts` แสดงข้อมูลที่กำลังจะถูกบันทึก ให้คนเห็นก่อนกด

![กล่องยืนยันก่อนออกใบแจ้งหนี้](images/60-confirm-post.png)

ภาพนี้คือกล่องที่เกิดจากโค้ดด้านบนรูปแบบเดียวกัน ให้ดูว่าหัวเรื่อง ข้อความ และตารางข้อเท็จจริงมาจากสามอาร์กิวเมนต์ ส่วนปุ่มซ้ายคือที่โฟกัสอยู่

ปุ่มอนุมัติของหน้า "อนุมัติ" ใช้การ "ฟังที่ตัวแม่" แทนผูกทีละปุ่ม

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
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
```

เทคนิคนี้เรียก event delegation คือผูกตัวฟังที่ `view` ซึ่งเป็นตัวแม่ของทุกหน้า ตัวเดียว แทนที่จะผูกกับทุกปุ่ม ปุ่มที่ถูกวาดทีหลังจึงทำงานทันที โดยไม่ต้องผูกใหม่ทุกครั้งที่เปลี่ยนหน้า `e.target.closest("[data-confirm-so]")` ไล่ขึ้นหาองค์ประกอบที่ใกล้ที่สุดที่มีป้ายนี้ จึงทำงานแม้คนคลิกที่ไอคอนในปุ่ม

บรรทัดสำคัญ

- `btn.dataset.name` อ่านค่าจากป้าย `data-name` ที่ฟังก์ชัน `actionData` ใส่ไว้ตอนวาดปุ่ม (เลขที่ ลูกค้า ยอด) ข้อมูลที่โชว์ในกล่องจึงไม่ต้องขอ Odoo ซ้ำ
- `btn.getAttribute("aria-busy") === "true"` กันกดซ้ำระหว่างรอ Odoo ตอบ
- `so ? {...} : {...}` เลือกข้อความตามว่าเป็นใบขายหรือใบซื้อ
- บรรทัดที่ Odoo ทำงานจริงมีบรรทัดเดียว `call("sale.order", "action_confirm", [[id]])` หรือ `call("purchase.order", "button_confirm", ...)` ซึ่งตรงกับเมธอดสองตัวที่รั้ว AI ของบทก่อนครอบอยู่ ถ้าคนที่ login คือบัญชี ARRA Oracle บรรทัดนี้จะได้ข้อผิดพลาดกลับมาและแสดงในกล่องแดง
- `[[Number(...)]]` ที่มีวงเล็บสองชั้นเป็นรูปแบบของ Odoo อาร์กิวเมนต์แรกของเมธอดแบบนี้คือรายการ id ของเอกสาร ดังนั้นชั้นนอกคืออาร์กิวเมนต์ ชั้นในคือรายการ id
- ถ้าสำเร็จ `toast(...)` แสดงข้อความสั้นมุมจอ แล้ว `route()` วาดหน้าใหม่ให้เห็นผล ถ้าล้มเหลว เอา `aria-busy` ออกและแทรกกล่องข้อผิดพลาดไว้บนสุด

### plainError: แปลข้อความที่ Odoo ปฏิเสธ

เมื่อบัญชีไม่มีสิทธิ์ Odoo ตอบข้อความยาวที่เป็นมุก ("อุ๊ย! ... ชนะใจผู้ดูแลระบบ") Nat เจอข้อความนี้ตอนกดบันทึกลูกค้า แอปจึงแปลงให้เป็นประโยคเดียว

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
function plainError(msg = "") {
  if (!/ไม่มีสิทธิ์เข้าถึง|not allowed to access|You are not allowed|Access Denied/i.test(msg)) return msg;
  const what = [...msg.matchAll(/^- (.+)$/gm)].map((m) => m[1].trim()).join(", ");
  const act = /'สร้าง'|create/i.test(msg) ? "สร้าง" : /'เขียน'|write/i.test(msg) ? "แก้ไข" : /'ลบ'|unlink|delete/i.test(msg) ? "ลบ" : "ดู";
  return `บัญชีนี้ไม่มีสิทธิ์${act}${what ? ` ${what}` : "ข้อมูลนี้"} ใน Odoo ให้ผู้ดูแลเพิ่มสิทธิ์ให้บัญชีนี้ แล้วลองใหม่`;
}
const errorBox = (e) => `<div class="cl-alert cl-alert--danger" role="alert"><svg class="cl-icon" aria-hidden="true"><use href="#i-alert"/></svg><div><strong>Odoo ตอบกลับว่าทำไม่ได้</strong>${esc(plainError(e.message))}</div></div>`;
```

ฟังก์ชันนี้ใช้ regular expression (รูปแบบข้อความที่เขียนระหว่างเครื่องหมาย `/`) สามชุด

1. ชุดแรกในบรรทัดที่สองตรวจว่านี่คือข้อผิดพลาดเรื่องสิทธิ์หรือไม่ มีทั้งคำไทยและอังกฤษ เพราะข้อความของ Odoo เปลี่ยนตามภาษาของผู้ใช้ ธง `i` คือไม่สนตัวพิมพ์ใหญ่เล็ก ถ้าไม่ใช่ ก็คืนข้อความเดิมโดยไม่แตะ นั่นคือข้อความจาก `UserError` เช่นของรั้ว AI ผ่านไปตรงๆ เพราะมันอ่านรู้เรื่องอยู่แล้ว
2. ชุดที่สองในบรรทัด `what` หาบรรทัดที่ขึ้นต้นด้วย `- ` ในข้อความ ซึ่ง Odoo ใช้ลิสต์ชื่อ model ที่ไม่มีสิทธิ์ ธง `g` คือหาทุกที่ที่ตรง และ `m` คือให้ `^` กับ `$` หมายถึงต้นและท้ายของทุกบรรทัด `[...msg.matchAll(...)]` กระจายผลเป็นอาร์เรย์ แล้ว `map` เอาข้อความในวงเล็บแรก
3. ชุดที่สามในบรรทัด `act` เดาว่าสิทธิ์ที่ขาดคือการกระทำไหน สร้าง แก้ไข ลบ ถ้าไม่เข้าเลยก็ถือว่าขาดสิทธิ์ "ดู" ลำดับของ `?:` ซ้อนกันทำให้ตรวจเรียงจากบนลงล่าง

ผลลัพธ์คือประโยคเดียวตามแบบ "บัญชีนี้ไม่มีสิทธิ์แก้ไข ติดต่อ (res.partner) ใน Odoo ให้ผู้ดูแลเพิ่มสิทธิ์..." ซึ่งบอกชัดทั้งว่าขาดอะไรและต้องทำอะไรต่อ นี่คือข้อความที่ตรงกับเหตุการณ์จริงที่บันทึกไว้ในการทดสอบ การแก้ข้อมูลลูกค้าด้วยบัญชีทดลองล้มเหลวจนกว่าจะให้สิทธิ์ `base.group_partner_manager` (บทที่ 17)

`errorBox` ห่อข้อความในกล่องแจ้งเตือนสีแดง มีหัว "Odoo ตอบกลับว่าทำไม่ได้" และผ่าน `esc` ก่อนใส่ลงหน้าเสมอ เพราะข้อความผิดพลาดบางส่วนมาจากข้อมูลที่ผู้ใช้พิมพ์ `role="alert"` บอกโปรแกรมอ่านหน้าจอให้อ่านทันที

## ตัวจัดเส้นทางและหน้าต่างๆ

หน้าในแอปนี้ไม่ได้มี URL แยกบนเซิร์ฟเวอร์ ใช้ส่วนที่อยู่หลังเครื่องหมาย `#` ของ URL (เรียกว่า hash) เช่น `#sales/new` เบราว์เซอร์ไม่ส่งส่วนนี้ไปที่เซิร์ฟเวอร์ และบอก JavaScript ได้เมื่อมันเปลี่ยน วิธีนี้ทำให้ไม่ต้องตั้ง nginx ให้รู้จักทุกหน้า

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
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
```

`routes` คือตารางที่จับคู่ "ชื่อเส้นทาง" กับ "ฟังก์ชันที่วาดหน้า" ทั้ง 19 เส้นทาง ชื่อที่มี `:id` เป็นแม่แบบสำหรับเอกสารที่ระบุด้วยเลข เช่น `ship/42` คือใบส่งของเลข 42 และ `money/7` คือใบแจ้งหนี้เลข 7

อ่านฟังก์ชัน `route` ทีละบรรทัด

- `location.hash.slice(1)` ตัด `#` ออก ถ้าว่างก็เป็น `home`
- `key.split("/")` แยกเป็นสองส่วน `top` คือก่อนเครื่องหมายทับ และ `arg` คือหลังเครื่องหมายทับ ใช้ destructuring ของอาร์เรย์
- บรรทัด `const page = ...` ตัดสินว่าจะวาดหน้าไหน ลำดับคือ ถ้าชื่อเต็มอยู่ในตารางก็ใช้เลย (`sales/new`, `money/pay`) ไม่งั้นถ้าส่วนท้ายเป็นตัวเลขล้วน (`/^\d+$/`) และมีแม่แบบ `top/:id` ก็สร้างฟังก์ชันที่เรียกหน้านั้นพร้อมเลข id ไม่งั้นถอยไปหน้าแรก ดังนั้น hash มั่วๆ ก็ไม่ทำให้แอปพัง
- `view.innerHTML = loading()` แสดงวงกลมหมุนทันที ให้คนเห็นว่ากำลังโหลด
- `syncSubnav()` ปรับแถวแท็บแถวที่สอง (หัวข้อถัดไป)
- `await page()` วาดหน้า ถ้าสำเร็จก็ `refreshBadge()` ปรับตัวเลขบนเมนู "อนุมัติ"
- `catch` มีสองทาง ถ้าข้อผิดพลาดมีป้าย `expired` (session หมดอายุ ตั้งไว้ใน `rpc`) ก็กลับหน้า login ไม่งั้นแสดงกล่องข้อผิดพลาดแทนหน้า
- `view.focus({ preventScroll: true })` ย้ายโฟกัสมาที่เนื้อหาโดยไม่เลื่อนหน้า

ตัวฟังที่ทำให้ `route` ทำงานตอน hash เปลี่ยนคือบรรทัด `window.addEventListener("hashchange", () => session && route())` ใกล้ท้ายไฟล์ เงื่อนไข `session &&` กันไม่ให้วาดหน้าถ้ายังไม่ login

![สถาปัตยกรรมคำขอของแอป](images/G15b-request-path.png)

ภาพนี้ย่อเส้นทางของทุกคำขอเป็นสามขั้น ให้ดูว่าแอปไม่มีเซิร์ฟเวอร์ของตัวเองคั่น

### หน้าสต๊อก: ตัวแทนของหน้าอ่านอย่างเดียว

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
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
```

ฟังก์ชันนี้แชร์กันระหว่างหน้าแรกกับหน้าสต๊อก `Promise.all([...])` ส่งสองคำขอไปพร้อมกันแทนที่จะรอทีละอัน แล้วรอจนทั้งสองกลับมา `const [products, points]` รับผลสองก้อนตามลำดับ จุดที่ควรสังเกตคือเงื่อนไข `["is_storable", "=", true]` ซึ่งเป็นชื่อช่องของ Odoo 20 ตัวเดียวกับที่ `_storable` ในฝั่ง Python ใช้

`Object.fromEntries(points.map(...))` สร้างพจนานุกรมจากเลขสินค้าไปหาจุดสั่งซื้อ `p.product_id[0]` เพราะช่อง many2one ที่ได้จาก `search_read` เป็นคู่ `[id, ชื่อ]` เอาตัวแรกคือ id สูตรระดับ `out`, `low`, `ok` เหมือนกับฝั่ง Python ทุกประการ (`mcp_core.py` บรรทัด 34) เพื่อให้หน้าจอกับ AI เห็นตัวเลขตรงกัน `...p` กระจายช่องเดิมของสินค้าแล้วเพิ่ม `min` กับ `level`

ฟังก์ชันที่วาดหน้าสต๊อกต่อมาใช้ผลนี้ มีช่องค้นหาที่น่าสนใจตรงที่กรองทางฝั่งเบราว์เซอร์เท่านั้น

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
  $("#stock-q").oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    view.querySelectorAll("#stock-list > li").forEach((li) => (li.hidden = q && !li.dataset.name.includes(q)));
  };
```

ตอนวาดแต่ละแถว โค้ดฝังชื่อและรหัสสินค้าแบบตัวพิมพ์เล็กไว้ใน `data-name` ของ `li` ตัวฟัง `oninput` จึงแค่ซ่อนแถวที่ `data-name` ไม่มีคำที่พิมพ์ ไม่ต้องถาม Odoo อีก `li.hidden = q && ...` ถ้าช่องค้นหาว่าง `q` เป็นข้อความว่างซึ่งนับเป็นเท็จ ทุกแถวจึงโผล่กลับมา

### หน้าบันทึกกับการรู้จักบัญชี AI

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
const ORACLE_GROUP = "ARRA Oracle (drafts only)";
let oracle = { users: new Set(), partners: new Set() };
async function loadOracle() {
  try {
    const rows = await searchRead("res.users", [["group_ids.name", "=", ORACLE_GROUP]], ["partner_id"], { context: { active_test: false } });
    oracle = { users: new Set(rows.map((u) => u.id)), partners: new Set(rows.map((u) => u.partner_id[0])) };
  } catch { /* without the addon nobody is marked */ }
}
const isAI = (user) => oracle.users.has(user?.[0]);
```

นี่คือจุดที่แอปเชื่อมกับ `pb_ai_native` ชื่อ `ORACLE_GROUP` ตรงกับชื่อกลุ่มใน `groups.xml` ทุกตัวอักษร แอปถาม Odoo ว่าผู้ใช้คนไหนอยู่ในกลุ่มนี้ (`group_ids.name`) ซึ่งตรงกับกลุ่มที่รั้ว AI ใช้ตัดสินใจ `context: { active_test: false }` ให้รวมผู้ใช้ที่ถูกปิดบัญชีด้วย เพื่อให้แถวบันทึกเก่าของบัญชีที่ปิดไปแล้วยังติดป้ายบอท ผลถูกเก็บใน `Set` ซึ่งตรวจว่า "มีหรือไม่" ได้เร็ว

`catch { ... }` ที่ไม่มีตัวแปรและมีแค่คอมเมนต์ คือการยอมกลืนข้อผิดพลาดโดยตั้งใจ ถ้า Odoo ไม่ได้ติดตั้ง `pb_ai_native` กลุ่มไม่มี การค้นล้มเหลว แอปก็แค่ไม่ติดป้ายใคร ไม่พัง `isAI` รับค่า many2one (คู่ id กับชื่อ) แล้วดูตัวแรก

ที่หน้าบันทึก การดึงบันทึก MCP เขียนให้ทนต่อการไม่มีสิทธิ์

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
  const [calls, msgs] = await Promise.all([
    searchRead("pb.mcp.call", [], ["create_date", "user_id", "method", "tool", "arguments", "ok", "error", "duration_ms", "record_ref"], { order: "id desc", limit: 40 })
      .catch(() => null),
    searchRead("mail.message", [["model", "in", ["sale.order", "purchase.order"]], ["message_type", "in", ["notification", "tracking", "comment"]]],
      ["date", "author_id", "model", "res_id", "record_name", "body"], { order: "id desc", limit: 40 }),
  ]);
```

คำขอแรกต่อท้ายด้วย `.catch(() => null)` ถ้าบัญชีนั้นอ่านตาราง `pb.mcp.call` ไม่ได้ หรือยังไม่ติดตั้ง module ก็ได้ `null` แทนข้อผิดพลาด และตอนวาดหน้า `calls === null` แสดงข้อความ "บัญชีนี้ไม่มีสิทธิ์ดูบันทึก MCP หรือ Odoo ยังไม่ได้ติดตั้ง pb_ai_native" แทนที่จะพังทั้งหน้า คำขอที่สอง `mail.message` คือ chatter ของ Odoo เอง (ประวัติสร้างและยืนยันใบขายและใบซื้อ) สองแหล่งนี้ประกอบเป็นหน้า "บันทึก" ที่เห็นในบทที่ 11

### หน้าส่งของ: ตัวแทนของหน้าที่เขียน

หน้าใบส่งของหนึ่งใบ (`pageShipOne`) เป็นตัวอย่างที่ดีของการเขียนลง Odoo สองแบบในหน้าเดียว

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
    try {
      await call("stock.picking", "write", [[id], { carrier_id: Number(f.carrier.value) || false, carrier_tracking_ref: ref || false }]);
      if (act === "ship") {
        const res = await call("stock.picking", "button_validate", [[id]]);
        if (res && typeof res === "object") throw new Error("Odoo ต้องการข้อมูลเพิ่ม (เช่น ส่งไม่ครบจำนวน) เปิดใบนี้ใน Odoo เพื่อทำต่อ");
        toast(`ส่งของ ${p.name} ออกแล้ว`);
      } else toast("บันทึกขนส่งแล้ว");
      route();
    } catch (err) { f.insertAdjacentHTML("afterbegin", errorBox(err)); }
```

ขั้นแรกเขียนขนส่งกับเลขพัสดุด้วย `write` ธรรมดา ถ้าคนกด "ส่งของออก" ก็เรียก `button_validate` ซึ่งเป็นเมธอดที่รั้ว AI ครอบไว้ และเป็นเมธอดที่ในที่สุดเรียก `_action_done` ที่ `pb_shipping` เกาะอยู่ เมื่อสำเร็จ Odoo จึงลงจุดแรกของเส้นทางพัสดุให้เองโดยแอปไม่ได้ทำอะไรเพิ่ม

บรรทัด `typeof res === "object"` สำคัญ ถ้า `button_validate` ต้องถามอะไรเพิ่ม (เช่นส่งไม่ครบ) Odoo ไม่ล้มเหลว แต่คืนวัตถุที่บอกให้เปิด wizard แอปนี้ไม่ได้ทำ wizard นั้น จึงโยนข้อผิดพลาดบอกให้คนไปทำต่อใน Odoo ซึ่งเป็นข้อตกลงของแอปทั้งหมด งานปกติทำในแอป งานผิดปกติไปทำใน Odoo เต็ม

ส่วนเพิ่มจุดบนเส้นทางเรียก `call("pb.shipment.event", "create", [...])` โดยแปลงเวลาที่คนกรอก (เวลาเครื่อง) เป็น UTC ด้วย `toUTC` เพราะ Odoo เก็บ `Datetime` เป็น UTC เสมอ ส่วนตอนแสดงผล ฟังก์ชัน `when` ทำกลับ

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
const when = (utc) => new Date(utc.replace(" ", "T") + "Z").toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
```

Odoo ส่งเวลามาในรูป `2026-12-04 15:14:00` (มีช่องว่าง ไม่มีเขตเวลา) โค้ดเปลี่ยนช่องว่างเป็น `T` และต่อ `Z` ท้าย ให้ JavaScript รู้ว่านี่คือ UTC แล้ว `toLocaleString("th-TH", ...)` แปลงเป็นเวลาของเครื่องคนดูพร้อมเดือนแบบไทย บรรทัดเดียวนี้อธิบายว่าทำไมวันที่ในหน้าจอต่างจากตารางในฐานข้อมูล 7 ชั่วโมง ฐานข้อมูลเก็บ UTC หน้าจอแสดงเวลาท้องถิ่น

![เปรียบเทียบหน้าที่ของแอปกับ Odoo](images/G15c-app-vs-odoo.png)

ภาพนี้จัดสิ่งที่ `app.js` ทำไว้ซ้าย และสิ่งที่ปล่อยให้ Odoo ตัดสินไว้ขวา ใช้เป็นกฎตัดสินเวลาจะเพิ่มโค้ดใหม่ว่าควรเขียนฝั่งไหน

## topbar.js และ syncSubnav

แถบเมนูบนสุดอยู่ในไฟล์แยกของตัวเอง เพราะมีสองหน้าที่ใช้ร่วมกัน คือหน้าแอป (`index.html`) กับหน้าคู่มือดีไซน์ (`guide.html`) คอมเมนต์หัวไฟล์บอกเหตุผลว่า เมนูจึงไม่มีทางต่างกันระหว่างหน้า คือรายการเดียวกัน ลำดับเดียวกัน และมีรายการปัจจุบันได้หนึ่งอันเท่านั้น

ไฟล์: cat-lab-ltd/ui-kit/topbar.js

```js
(function () {
  var ITEMS = [
    ["home", "./#home", "หน้าแรก"],
    ["sales", "./#sales", "ขาย"],
    ["money", "./#money", "บัญชี"],
    ["ship", "./#ship", "ส่งของ"],
    ["stock", "./#stock", "สต็อก"],
    ["buy", "./#buy", "ซื้อ"],
    ["approve", "./#approve", "อนุมัติ"],
    ["log", "./#log", "บันทึก"],
    ["guide", "guide.html", "คู่มือดีไซน์"],
  ];
```

ทั้งไฟล์ห่อด้วย `(function () { ... })();` ซึ่งเป็นฟังก์ชันที่เรียกตัวเองทันที (IIFE) เหตุผลคือไฟล์นี้ไม่ใช่ module ตัวแปรของมันจะไปปนกับตัวแปรส่วนกลางถ้าไม่ห่อ และใช้ `var` แทน `let` เพราะเขียนตามสไตล์เก่าที่ทำงานได้ทุกเบราว์เซอร์ ลำดับของรายการ `ITEMS` คือลำดับบนแถบจากซ้ายไปขวา เรียงตามความสำคัญ แต่ละรายการมีสามช่อง คือ key ที่ใช้เทียบกับ hash ที่อยู่ปลายทาง และข้อความที่แสดง รายการ `guide` ชี้ไปที่ไฟล์อื่น ที่เหลือชี้ไปที่ hash ของแอป

ไฟล์: cat-lab-ltd/ui-kit/topbar.js

```js
  var header = document.querySelector("[data-topbar]");
  header.className = "cl-topbar";
  header.innerHTML =
    '<a class="cl-topbar__brand" href="./#home" aria-label="หน้าแรก Phone Booth Cider Bar">' +
    '<img src="icons/logo-96.png" width="32" height="32" alt=""><span class="pb-word max-sm:hidden">PHONE BOOTH</span></a>' +
    '<nav class="cl-topnav" aria-label="เมนูหลัก">' +
    ITEMS.map(function (it) {
      return '<a href="' + it[1] + '" data-key="' + it[0] + '">' + it[2] +
        (it[0] === "approve" ? '<span class="cl-badge" data-approve-count hidden></span>' : "") + "</a>";
    }).join("") +
    "</nav>" +
```

สคริปต์หา `header` ด้วยป้าย `data-topbar` แล้วเขียนทั้งแถบลงไปด้วย `innerHTML` จากรายการ `ITEMS` ด้วย `map` ซึ่งแปลงแต่ละรายการเป็นแท็ก `a` แล้ว `join("")` ต่อกัน มีข้อยกเว้นหนึ่งอย่าง ถ้าเป็นรายการ `approve` จะต่อ `span` ของตัวเลขแจ้งเตือน (`data-approve-count`) ท้ายข้อความ ซึ่ง `refreshBadge` ใน `app.js` มาเติมตัวเลขทีหลังตามจำนวนงานที่รอคนกด `max-sm:hidden` เป็นคลาสของ Tailwind ที่ซ่อนคำว่า PHONE BOOTH บนจอเล็ก เพื่อให้เมนูมีที่

การสร้างแถบด้วยโค้ดแทนการเขียน HTML ซ้ำสองไฟล์คือหัวใจของบทเรียนข้อ "หนึ่งแถบเมนูทุกหน้า" ถ้าอยากเพิ่มเมนูใหม่ แก้ที่ `ITEMS` ที่เดียว ทั้งสองหน้าได้ตามทันที

ไฟล์: cat-lab-ltd/ui-kit/topbar.js

```js
  function sync() {
    var key = page === "guide" ? "guide" : (location.hash.slice(1) || "home").split("/")[0];
    if (!ITEMS.some(function (it) { return it[0] === key; })) key = "home";
    header.querySelectorAll(".cl-topnav a").forEach(function (a) {
      if (a.dataset.key === key) {
        a.setAttribute("aria-current", "page");
        centre(a);
      } else a.removeAttribute("aria-current");
    });
  }
  window.addEventListener("hashchange", sync);
  sync();
```

ฟังก์ชัน `sync` ตัดสินว่ารายการไหนคือ "หน้าปัจจุบัน" บรรทัดแรกเลือก key ถ้าอยู่หน้าคู่มือ (`page === "guide"`) ก็เป็น `guide` ถ้าไม่ก็เอาส่วนแรกของ hash ก่อนเครื่องหมายทับ นั่นคือเหตุที่ `sales/new` นับเป็น `sales` และ `money/pay` นับเป็น `money` อย่างที่คอมเมนต์ในไฟล์บอกไว้ ถ้า key ไม่ตรงรายการไหน ก็ถอยไป `home` เพื่อให้มีรายการปัจจุบันเสมอ

จากนั้นวนทุกลิงก์ ตัวที่ตรงถูกใส่ `aria-current="page"` ที่เหลือถูกเอาออก ทำให้ได้ **หนึ่งรายการปัจจุบันเสมอ** แอตทริบิวต์ `aria-current` เป็นทั้งตัวบอกโปรแกรมอ่านหน้าจอและเป็นที่ที่ CSS ใช้ขีดเส้นใต้สีแดง

แถบเมนูเลื่อนข้างได้บนมือถือ จึงมีฟังก์ชัน `centre` เลื่อนให้รายการปัจจุบันอยู่ตรงกลาง

ไฟล์: cat-lab-ltd/ui-kit/topbar.js

```js
  function centre(a) {
    var go = function () { nav.scrollLeft = a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2; };
    requestAnimationFrame(go);
    if (document.fonts) document.fonts.ready.then(go);
  }
  // the app keeps the bar hidden until login: centre again once the menu has a real width
  if (window.ResizeObserver) new ResizeObserver(function () {
    var cur = nav.querySelector("[aria-current]");
    if (cur && nav.clientWidth) nav.scrollLeft = cur.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2;
  }).observe(nav);
```

สูตร `a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2` คือระยะจากซ้ายสุดของเมนูถึงรายการ ลบด้วยพื้นที่ว่างครึ่งหนึ่งที่เหลือรอบรายการ ผลคือรายการอยู่กลางแถวพอดี เหตุผลที่ไม่ใช้ `scrollIntoView` ซึ่งเป็นคำสั่งสำเร็จรูป ตามคอมเมนต์ในโค้ดคือ `scrollIntoView` เลื่อนทั้งหน้าด้วย แต่เราต้องการเลื่อนเฉพาะแถบเมนู

มีสามเวลาที่ต้องเรียกซ้ำ เพราะความกว้างที่แท้จริงยังไม่นิ่งตอนแรก `requestAnimationFrame` รอให้เบราว์เซอร์จัดหน้าเสร็จหนึ่งรอบ `document.fonts.ready` รอให้ฟอนต์โหลดเสร็จ เพราะฟอนต์เปลี่ยนความกว้างของข้อความ และ `ResizeObserver` เรียกอีกครั้งเมื่อแถบเปลี่ยนขนาด ซึ่งจำเป็นเพราะแอปซ่อนแถบไว้จนกว่าจะ login ตอนซ่อน แถบกว้าง 0 คำนวณอะไรไม่ได้ พอแถบโผล่ ผู้สังเกตการณ์ตัวนี้จึงคำนวณใหม่ให้ถูก

### syncSubnav: แถวที่สอง

พื้นที่ "บัญชี" มีแท็บย่อยแปดอัน จึงมีแถวที่สองซึ่งอยู่ใน `app.js` ไม่ใช่ `topbar.js` เพราะมันรู้จักเฉพาะแอป

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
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
```

ถ้า hash ไม่ได้ขึ้นต้นด้วย `money` แถวที่สองถูกซ่อนและล้าง ถ้าใช่ ก็หาแท็บที่ตรงกับ hash เต็ม ถ้าไม่เจอ (เช่นกำลังเปิดใบแจ้งหนี้เลข 7 ซึ่ง hash คือ `money/7`) ก็ถือว่าอยู่ที่แท็บ "ใบแจ้งหนี้" `find(([k]) => k === key)?.[0]` ใช้ destructuring ในพารามิเตอร์เพื่อหยิบ key ตัวแรกของแต่ละคู่

ตรงนี้ใช้ `scrollIntoView` ได้ ต่างจากแถบบนสุด เพราะ `{ block: "nearest", inline: "center" }` สั่งว่าไม่ต้องเลื่อนแนวตั้งถ้ามองเห็นอยู่แล้ว และเลื่อนแนวนอนให้แท็บอยู่กลาง ผลคือแถวแรกตอบว่า "แอปไหน" แถวที่สองตอบว่า "ส่วนไหนของแอปนี้" ตามที่บทที่ 4 อธิบายเรื่องหน้าจอ

## ui.nginx.conf: ประตูหน้าบ้าน

บทที่ 3 อธิบายว่าทำไมต้อง origin เดียว บทนี้อ่านไฟล์ที่ทำให้มันเป็นจริง nginx คือโปรแกรมรับ HTTP ที่ทำสองอย่างในไฟล์นี้ คือเสิร์ฟไฟล์ของแอป (HTML, JS, CSS, รูป) และส่งต่อคำขอบางเส้นทางให้ Odoo เลข port ในไฟล์จริงเราแทนด้วย `<port>` ในหนังสือ

![ประตูเดียวที่เสิร์ฟทั้งแอปและ Odoo](images/G15b-request-path.png)

ภาพนี้คือภาพเดียวกับด้านบน ให้ย้อนมาดูอีกครั้งตอนอ่านบล็อก `location` ว่าแต่ละบล็อกเป็นขั้นไหน

ไฟล์: odoo20-sme-demo/ui.nginx.conf

```nginx
server {
  listen <port>;
  server_name _;
  root /usr/share/nginx/html;
  index index.html;
  charset utf-8;
  client_max_body_size 20m;

  location ~ \.md$ { default_type text/plain; }
  location ~ \.webmanifest$ { default_type application/manifest+json; }
  location / { try_files $uri $uri/ =404; }
```

`server { ... }` คือเว็บไซต์หนึ่งตัว `listen` บอกว่ารับที่ port ไหน `server_name _` คือรับทุกชื่อโดเมน `root` คือโฟลเดอร์ที่ไฟล์ของแอปอยู่ในคอนเทนเนอร์ `index index.html` คือไฟล์ที่เสิร์ฟเมื่อขอแค่ `/` `charset utf-8` กันภาษาไทยเพี้ยน `client_max_body_size 20m` ยอมให้ส่งข้อมูลต่อคำขอได้ถึง 20 เมกะไบต์ ซึ่งเป็นเพดานที่ใหญ่กว่ารูปที่แอปย่อแล้ว (ย่อให้ด้านยาว 1600 พิกเซล ในหน้ารูปหลักฐาน) ถ้าไม่ตั้ง ค่าเริ่มต้นของ nginx เล็กกว่านี้มาก และการแนบไฟล์จะล้มเหลว

สามบรรทัด `location` สุดท้ายของบล็อกนี้ทำหน้าที่ต่างกัน สองบรรทัดแรกตั้งชนิดไฟล์ให้เบราว์เซอร์ ไฟล์ `.md` เสิร์ฟเป็นข้อความธรรมดา และ `.webmanifest` เสิร์ฟเป็นชนิดที่เบราว์เซอร์รู้จักสำหรับแอปบนมือถือ ส่วนบรรทัดที่สาม `location /` คือกฎทั่วไป หาไฟล์ที่ตรงกับ URL (`$uri`) หรือโฟลเดอร์ (`$uri/`) ถ้าไม่เจอตอบ 404 ไม่มีการ "ตกไปหน้าแรก" ซึ่งต่างจากเว็บ SPA ทั่วไป เพราะแอปนี้ใช้ hash ในการแยกหน้า เซิร์ฟเวอร์จึงไม่ต้องรู้จักเส้นทางของหน้า

ไฟล์: odoo20-sme-demo/ui.nginx.conf

```nginx
  # the database manager stays closed on this door too (list_db is off in odoo.conf as well);
  # ^~ makes this prefix win over the Odoo regex below
  location ^~ /web/database { return 404; }
```

หน้าจัดการฐานข้อมูลของ Odoo (`/web/database`) ที่ให้สร้างหรือลบฐานข้อมูลได้ ถูกปิดที่นี่ด้วย `return 404` และคอมเมนต์บอกว่า `list_db` ก็ปิดใน `odoo.conf` ด้วย คือปิดสองชั้น เครื่องหมาย `^~` สำคัญ มันทำให้ prefix นี้ชนะ regex ของ Odoo ที่อยู่ถัดไป ซึ่งขึ้นต้นด้วย `web` เหมือนกัน nginx เลือก location ตามลำดับความสำคัญ ถ้าไม่ใส่ `^~` regex ด้านล่างจะจับ `/web/database` ไปก่อนและส่งให้ Odoo

ไฟล์: odoo20-sme-demo/ui.nginx.conf

```nginx
  location ~ ^/(web|odoo|json|report|mcp|oauth|\.well-known/oauth-[a-z-]+)(/|$) {
    proxy_pass http://odoo:<port>;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 300s;
    proxy_redirect off;
  }
}
```

นี่คือบล็อกที่ทำให้ทุกอย่างทำงานรวมกัน regex ในบรรทัดแรกหมายถึง "ถ้า URL ขึ้นต้นด้วยคำใดคำหนึ่งใน `web`, `odoo`, `json`, `report`, `mcp`, `oauth` หรือ `.well-known/oauth-` ตามด้วยตัวอักษรและขีด แล้วต่อด้วย `/` หรือจบ ส่งให้ Odoo" แต่ละคำมีเหตุผล

- `web` คือประตู JSON-RPC ที่ `rpc()` ใช้ (`/web/dataset/call_kw`, `/web/session/authenticate`) และไฟล์รูปกับเนื้อหา (`/web/image`, `/web/content`) ที่หน้ารูปหลักฐานใช้
- `odoo` คือหน้า Odoo เต็มที่ปุ่ม "Odoo" เปิด และลิงก์ `/odoo/sales/...` ในตารางต่างๆ
- `json` คือเส้นทาง JSON ของ Odoo 20
- `report` คือ PDF ใบแจ้งหนี้ ใบกำกับภาษี ใบเสร็จ และใบ 50 ทวิ (`/report/pdf/...`) คำนี้เคยหายไปจากรายการ แล้วทำให้ปุ่ม PDF ตอบ 404 จนเราเพิ่มเข้ามา บทที่ 17 เล่าเรื่องนี้
- `mcp` และ `oauth` และ `.well-known/oauth-...` คือประตู AI ของ `pb_ai_native` ที่อ่านในบทนี้ ถ้าไม่เปิดสามเส้นทางนี้ AI ภายนอกเข้ามาไม่ได้ และโค้ด OAuth ที่ส่งไคลเอนต์ไปหน้าอนุญาตก็ไม่มีที่ให้ลง

ส่วนบรรทัดข้างใน

- `proxy_pass http://odoo:<port>` ส่งคำขอต่อไปยังบริการชื่อ `odoo` ซึ่งเป็นชื่อที่ Docker ตั้งให้คอนเทนเนอร์ของ Odoo ในเครือข่ายภายใน ชื่อนี้ใช้ได้เฉพาะในเครือข่ายนั้น โลกภายนอกไม่เห็น
- `proxy_set_header Host $http_host` ส่งชื่อโดเมนที่ผู้ใช้เปิดไปให้ Odoo ไม่งั้น Odoo เห็นเป็นชื่อภายใน `odoo` แล้วสร้างลิงก์ผิด โค้ด OAuth ของเรา (`_base()`) อ่านที่อยู่จาก request ดังนั้นบรรทัดนี้ทำให้ที่อยู่ในป้ายบอกทางถูกต้อง
- `X-Forwarded-Host` และ `X-Forwarded-Proto` บอก Odoo ว่าผู้ใช้เข้ามาทางโดเมนและโปรโตคอล (http หรือ https) อะไร
- `X-Real-IP` ส่ง IP ของผู้เรียกจริงไปให้ Odoo เพราะไม่งั้น Odoo เห็นทุกคนเป็นที่อยู่ของ nginx
- `proxy_read_timeout 300s` รอ Odoo ตอบได้ 5 นาที สำหรับงานที่ช้า เช่นสร้าง PDF หรือรายงานใหญ่ ค่าเริ่มต้นสั้นกว่านั้น
- `proxy_redirect off` ไม่ให้ nginx เขียนที่อยู่ในคำตอบประเภท redirect ใหม่ เพราะเราส่ง `Host` ที่ถูกให้ Odoo ไปแล้ว Odoo จึงสร้างที่อยู่ถูกเอง

ผลรวมคือเบราว์เซอร์เห็นเว็บเดียว ไฟล์ของแอปมาจากโฟลเดอร์ ส่วนข้อมูลมาจาก Odoo ผ่านชื่อโดเมนเดียวกัน cookie ของ session ที่ Odoo ตั้งตอน login จึงถูกแนบมากับทุกคำขอ โดยไม่ต้องมี CORS (กติกาของเบราว์เซอร์ที่ห้ามหน้าเว็บเรียกโดเมนอื่น เว้นแต่โดเมนนั้นอนุญาต) และไม่ต้องมีเซิร์ฟเวอร์ตัวกลางของเราที่มีโค้ดให้ต้องดูแล

## กฎที่ทิ้งไว้

- **ทุกข้อความที่มาจากข้อมูลต้องผ่าน `esc`** ก่อนเข้า `innerHTML` กฎนี้ไม่มีข้อยกเว้น
- **ทุกปุ่มที่เขียนลง Odoo ต้อง `await confirmBox(...)` ก่อน** แล้ว `if (!sure) return` ห้ามใช้ `window.confirm` กล่องของเราโฟกัสที่ "ยกเลิก" และบอกผลของการกดไว้
- **แอปไม่ตัดสินแทน Odoo** ไม่คิดภาษี ไม่คิดเลขที่ ไม่เช็กสิทธิ์ ถ้า Odoo ปฏิเสธ แอปแสดงเหตุผลด้วย `plainError`
- **งานที่ผิดปกติให้ส่งไปทำใน Odoo เต็ม** เช่นตอน `button_validate` ขอข้อมูลเพิ่ม แอปไม่พยายามทำ wizard ซ้ำ
- **เมนูมีที่เดียว** รายการอยู่ใน `ITEMS` ของ `topbar.js` และมีรายการปัจจุบันได้หนึ่งอันเสมอ
- **nginx ต้องรู้ทุกเส้นทางที่ส่งต่อ** ถ้าเพิ่มเส้นทางใหม่ฝั่ง Odoo (เช่น `report` ที่เคยลืม) ต้องเพิ่มใน regex ด้วย
- **ข้อจำกัด** ไฟล์ `app.js` ยังไม่มีชุดทดสอบ และแอปยังไม่ได้ตรวจกับเบราว์เซอร์ทุกค่าย บทที่ 19 รวมสิ่งที่ยังไม่ได้ตรวจไว้

บทต่อไปย้อนมาที่ฝั่ง Odoo อีกครั้ง คือข้อมูลสมมติที่ seed สร้างให้ และวิธีติดตั้งกับอัปเกรด module ที่เราเพิ่งอ่านมา
