# โค้ด pb_ai_native และ pb_shipping ทีละบรรทัด

บทนี้เปิดโค้ดจริงของ module สองตัวที่อยู่ข้างหลังหน้าจอ "ARRA Oracle" กับหน้า "ส่งของ" ตัวแรกคือ `pb_ai_native` ที่ให้ AI เข้ามาทำงานใน Odoo ได้ ตัวที่สองคือ `pb_shipping` ที่เก็บเส้นทางพัสดุ เราจะอ่านทีละไฟล์ตามลำดับที่ Odoo โหลด แล้วหยุดอธิบายทุกบรรทัดที่มีผลต่อการทำงาน

ขนาดของสองตัวนี้วัดจาก `git ls-files` ได้ว่า `pb_ai_native` มี 12 ไฟล์ เป็น Python 541 บรรทัด ส่วน `pb_shipping` มี 6 ไฟล์ เป็น Python 96 บรรทัด ถือว่าเล็กมากเมื่อเทียบกับสิ่งที่มันทำ เหตุผลคือเราเขียนเฉพาะส่วนที่ Odoo ยังไม่มี ส่วนที่ Odoo มีอยู่แล้ว เช่น ระบบ API key ระบบสิทธิ์ ระบบผู้ขนส่ง เราเรียกใช้เลย

![ขนาดโค้ดของ pb_ai_native เทียบกับ pb_shipping](images/G14c-two-modules-size.png)

ภาพนี้สรุปขนาดของสอง module ที่วัดจากโค้ดจริง ให้ดูเลข 541 กับ 96 เทียบกัน

เวลาอ่านโค้ดในบทนี้ ทุกบล็อกมีบรรทัด `ไฟล์:` บอกที่อยู่ โค้ดที่ยกมาคัดจากไฟล์จริงตรงตัว ถ้าไฟล์ยาวเกินกว่าจะวางในบล็อกเดียว เราตัดเป็นช่วงและบอกเลขบรรทัดไว้ โค้ดเต็มทุกไฟล์อยู่ในภาคผนวก

## โครงไฟล์ของ pb_ai_native

module ของ Odoo คือโฟลเดอร์หนึ่งโฟลเดอร์ที่ Odoo อ่านตอนติดตั้ง ข้างในแบ่งเป็นสามกลุ่มตามหน้าที่ กลุ่มแรกคือโค้ด Python ที่เพิ่มพฤติกรรม กลุ่มที่สองคือไฟล์ข้อมูล XML และ CSV ที่เพิ่มกลุ่มผู้ใช้กับสิทธิ์ กลุ่มที่สามคือไฟล์ประกาศ `__manifest__.py` ที่บอกว่า module นี้คืออะไรและต้องมีอะไรมาก่อน

```text
pb_ai_native/
  __manifest__.py        ประกาศ module
  __init__.py            บอกว่าต้อง import อะไรบ้าง
  hooks.py               โค้ดที่รันครั้งเดียวตอนติดตั้ง
  mcp_core.py            หัวใจของ MCP: เครื่องมือ 5 ตัวกับตัวจัดการข้อความ
  controllers/mcp.py     เส้นทาง HTTP: /mcp และ OAuth
  models/ai_fence.py     รั้ว: AI ยืนยันงานไม่ได้
  models/mcp_call.py     ตารางบันทึกทุกการเรียก
  models/oauth.py        ตารางของ OAuth: client กับ code
  security/groups.xml    กลุ่ม "ARRA Oracle (drafts only)"
  security/ir.access.csv สิทธิ์อ่านตารางบันทึก
```

ไฟล์แรกที่ Odoo อ่านคือ manifest

ไฟล์: cat-lab-ltd/addons/pb_ai_native/__manifest__.py

```python
{
    "name": "Phone Booth: AI native (MCP, AI fence, audit)",
    "summary": "An MCP door inside Odoo, a drafts-only rule for AI accounts, and an audit row for every AI call",
    "version": "20.0.1.0.0",
    "license": "LGPL-3",
    "author": "erp oracle (AI), Laris Labs Limited",
    "depends": ["sale_management", "sale_stock", "purchase", "account", "rpc"],
    "data": ["security/groups.xml", "security/ir.access.csv"],
    "post_init_hook": "post_init",
    "installable": True,
}
```

มันคือ dictionary ของ Python ธรรมดาหนึ่งก้อน Odoo อ่านออกมาเป็นข้อมูล คีย์ที่ควรรู้มีดังนี้

- `version` ขึ้นต้นด้วย `20.0` ตามรุ่นของ Odoo ที่ module นี้เขียนให้ ตัวเลขที่เหลือเราเป็นคนนับเอง ตอนอัปเกรดด้วย `-u` Odoo เทียบเลขนี้กับที่ติดตั้งอยู่
- `license` เป็น `LGPL-3` เหมือนตัว Odoo Community เอง
- `depends` คือรายชื่อ module ที่ต้องติดตั้งก่อน เรามี 5 ตัว ได้แก่ `sale_management` (ขาย) `sale_stock` (ขายแล้วตัดสต๊อก) `purchase` (ซื้อ) `account` (บัญชี) และ `rpc` เหตุผลที่ต้องพึ่งสี่ตัวแรกคือรั้ว AI เข้าไปแก้เมธอดของ model ในสี่ module นี้ ถ้าไม่มี module เหล่านั้น class `sale.order` หรือ `purchase.order` ก็ยังไม่เกิด และโค้ดของเราจะ `_inherit` อะไรไม่ได้ ส่วน `rpc` ใส่ไว้เพราะโค้ดเรียกระบบ API key ของ Odoo
- `data` คือไฟล์ข้อมูลที่โหลดตามลำดับ กลุ่มต้องมาก่อนสิทธิ์ เพราะไฟล์สิทธิ์อ้างถึงกลุ่ม
- `post_init_hook` เป็นชื่อฟังก์ชันที่ Odoo เรียกหนึ่งครั้งหลังติดตั้งเสร็จ เราจะอ่านมันในหัวข้อ hooks
- `installable` เป็น `True` คือเปิดให้ติดตั้งได้

บรรทัดที่ควรสังเกตคือ `depends` เพราะ capture ของฐานข้อมูลยืนยันว่า `pb_ai_native` ติดตั้งแล้วที่รุ่น `20.0.1.0.0` ตรงกับ `version` ในไฟล์นี้ และ `pb_ledger` (บทที่ 13) ก็ใส่ `pb_ai_native` ไว้ใน `depends` ของตัวเอง เพราะมันเรียกฟังก์ชัน `refuse_ai` ที่เราจะอ่านต่อไป

ไฟล์: cat-lab-ltd/addons/pb_ai_native/__init__.py

```python
from . import models
from . import controllers
from .hooks import post_init
```

สามบรรทัดนี้บอก Python ว่า package นี้ประกอบด้วยอะไร `from . import models` คือโหลดโฟลเดอร์ `models/` ซึ่งไปโหลด `ai_fence`, `mcp_call`, `oauth` ต่อ ถ้า class ไหนไม่ถูก import ถึง Odoo จะไม่เห็น class นั้น และตารางก็ไม่ถูกสร้าง บรรทัดสุดท้ายดึง `post_init` ขึ้นมาไว้ที่ระดับบนของ package เพราะ `post_init_hook` ใน manifest ค้นหาชื่อนั้นจากตรงนี้

## controllers/mcp.py: ประตู /mcp และ OAuth

controller คือโค้ดที่รับ HTTP request ไฟล์นี้ยาว 203 บรรทัด และทำงานสองอย่าง อย่างแรกคือเป็นประตู `/mcp` ให้ AI เรียก อย่างที่สองคือเป็นเซิร์ฟเวอร์ OAuth 2.1 ที่ออก token ให้ AI เส้นทางทั้งหมดเป็นของ Odoo เอง ไม่มีโปรแกรมอื่นมาคั่น

OAuth คือวิธีให้ "คน" อนุญาตให้ "โปรแกรม" ทำงานแทน โดยไม่ต้องบอกรหัสผ่านให้โปรแกรม โปรแกรมได้กุญแจชั่วคราวไปแทน ขั้นตอนของเราเรียงตามนี้ ตัวอย่างเช่น Claude ถูกส่งไปที่หน้า login ของ Odoo คนกดอนุญาต แล้ว Claude แลกรหัสชั่วคราวเป็นกุญแจ

![ขั้นตอน OAuth ที่ controller ทำ](images/G14a-oauth-three-steps.png)

ภาพนี้ย่อวงจรเป็นสามขั้น ดูว่าขั้นไหนคนต้องกดเอง และขั้นไหนโปรแกรมแลกเอง

![หน้าเชื่อม AI เข้ากับ Odoo](images/H13-ai-connect.png)

ภาพนี้คือภาพรวมที่โค้ดในหัวข้อนี้และหัวข้อถัดไปประกอบกันขึ้นมา ดูว่ามีกี่ชั้นก่อนที่ AI จะแตะข้อมูลได้

เริ่มจากค่าคงที่และฟังก์ชันช่วยที่ต้นไฟล์

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
TOKEN_DAYS = 30
CODE_SECONDS = 300


def _base():
    return request.httprequest.host_url.rstrip("/")


def _json(data, status=200, headers=None):
    resp = request.make_json_response(data, status=status)
    resp.headers["Cache-Control"] = "no-store"
    for k, v in (headers or {}).items():
        resp.headers[k] = v
    return resp
```

`TOKEN_DAYS = 30` คืออายุของกุญแจที่ออกให้ 30 วัน `CODE_SECONDS = 300` คืออายุของรหัสชั่วคราว 5 นาที `_base()` สร้างที่อยู่ฐานของเซิร์ฟเวอร์จาก request ที่เข้ามา เช่น ถ้าคนเปิดผ่านหน้าประตูของแอป ที่อยู่ที่ตอบกลับก็เป็นที่อยู่ของหน้าประตูนั้น ไม่ได้ฝังชื่อเครื่องไว้ในโค้ด ข้อนี้สำคัญเพราะโค้ดชุดเดียวกันรันได้ทั้งในเครื่องทดลองและเครื่องอื่น `.rstrip("/")` ตัดเครื่องหมายทับท้ายออก กันไม่ให้ต่อ path แล้วได้ `//`

`_json()` ห่อการตอบแบบ JSON ให้ทุกเส้นทาง และใส่ `Cache-Control: no-store` ทุกครั้ง เหตุผลคือคำตอบพวกนี้มีกุญแจหรือรหัสชั่วคราว ห้ามให้เบราว์เซอร์หรือตัวกลางจำไว้ พารามิเตอร์ `headers` ให้เส้นทางเพิ่ม header ของตัวเองได้ เราเห็นการใช้ตอนตอบ 401 ด้านล่าง

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
def _audit_sys(user_id, method, tool, args, ok, error=None, ref=None):
    request.env["pb.mcp.call"].sudo().create({
        "user_id": user_id or request.env.ref("base.user_root").id, "method": method, "tool": tool,
        "arguments": json.dumps(args, ensure_ascii=False) if args else False,
        "ok": ok, "error": error or False, "duration_ms": 0, "record_ref": ref or False,
    })
```

`_audit_sys` เขียนแถวบันทึกลงตาราง `pb.mcp.call` สำหรับเหตุการณ์ OAuth (ลงทะเบียน ได้ token ถูกปฏิเสธ) `request.env` คือชุดเครื่องมือเข้าถึงฐานข้อมูลของ request นี้ `.sudo()` คือข้ามการตรวจสิทธิ์ ใช้ได้เพราะเราตั้งใจให้เฉพาะเซิร์ฟเวอร์เขียนตารางนี้ ถ้ายังไม่รู้ว่าใครทำ (เช่นตอนลงทะเบียน ยังไม่มีใคร login) ก็ใช้ผู้ใช้ `base.user_root` ซึ่งเป็นบัญชีระบบของ Odoo แทน คอลัมน์ `duration_ms` ใส่ 0 เพราะเหตุการณ์พวกนี้เร็วจนไม่ต้องวัด ในตัวอย่างฐานข้อมูลของเรา ทุกแถว oauth มี `duration_ms` เป็น 0

### เส้นทางค้นพบ (discovery)

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
    @http.route("/.well-known/oauth-protected-resource", type="http", auth="none", methods=["GET"], csrf=False)
    def protected_resource(self, **_kw):
        return _json({"resource": _base() + "/mcp", "authorization_servers": [_base()],
                      "bearer_methods_supported": ["header"], "scopes_supported": ["mcp"]})
```

`@http.route(...)` เป็น decorator คือบรรทัดที่แปะไว้เหนือฟังก์ชันเพื่อบอกว่าฟังก์ชันนี้ตอบ URL ไหน แต่ละอาร์กิวเมนต์มีความหมายดังนี้

- `"/.well-known/oauth-protected-resource"` คือที่อยู่ตามมาตรฐาน ไคลเอนต์ MCP รู้ที่อยู่นี้ล่วงหน้า
- `type="http"` ตอบเป็น HTTP ธรรมดา ไม่ใช่ JSON-RPC แบบที่ Odoo web client ใช้
- `auth="none"` ไม่ต้อง login ก่อน ต้องเป็นอย่างนี้เพราะไคลเอนต์ยังไม่มีกุญแจตอนมาถามทาง
- `methods=["GET"]` รับเฉพาะ GET
- `csrf=False` ปิดการตรวจ CSRF ซึ่งสมเหตุสมผลกับเส้นทางที่ไม่ใช้ cookie

คำตอบบอกสามอย่าง ทรัพยากรที่ปกป้องอยู่ที่ `/mcp` เซิร์ฟเวอร์ที่ออกกุญแจคือเซิร์ฟเวอร์เดียวกัน (`_base()`) และกุญแจต้องส่งใน header ส่วน `scopes_supported` มีค่าเดียวคือ `mcp`

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
    @http.route("/.well-known/oauth-authorization-server", type="http", auth="none", methods=["GET"], csrf=False)
    def authorization_server(self, **_kw):
        b = _base()
        return _json({"issuer": b, "authorization_endpoint": b + "/oauth/authorize",
                      "token_endpoint": b + "/oauth/token", "registration_endpoint": b + "/oauth/register",
                      "response_types_supported": ["code"], "grant_types_supported": ["authorization_code"],
                      "code_challenge_methods_supported": ["S256"],
                      "token_endpoint_auth_methods_supported": ["none"], "scopes_supported": ["mcp"]})
```

ไฟล์นี้คือ "ป้ายบอกทาง" ของเซิร์ฟเวอร์ OAuth บอกว่าหน้าอนุญาตอยู่ที่ไหน ที่แลกกุญแจอยู่ที่ไหน ที่ลงทะเบียนอยู่ที่ไหน และเรารับอะไรบ้าง ค่าที่ควรอ่านให้ตรงคือสามบรรทัดท้าย `response_types_supported` มีแค่ `code` `grant_types_supported` มีแค่ `authorization_code` และ `code_challenge_methods_supported` มีแค่ `S256` นั่นคือเราไม่รองรับวิธีที่หลวมกว่า ทั้ง implicit flow และ PKCE แบบ `plain` ถูกตัดทิ้ง ส่วน `token_endpoint_auth_methods_supported: none` แปลว่าไคลเอนต์เป็น "public client" ไม่มี secret เก็บไว้ เพราะโปรแกรมที่รันบนเครื่องคนเก็บความลับไม่ได้จริง ความปลอดภัยจึงพึ่ง PKCE แทน

### ลงทะเบียนไคลเอนต์

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
    @http.route("/oauth/register", type="http", auth="none", methods=["POST"], csrf=False)
    def register(self, **_kw):
        try:
            body = json.loads(request.httprequest.get_data() or b"{}")
        except ValueError:
            return _json({"error": "invalid_client_metadata"}, 400)
        uris = [u for u in body.get("redirect_uris") or [] if isinstance(u, str)]
```

`/oauth/register` ทำตามมาตรฐาน dynamic client registration (RFC 7591) คือโปรแกรมที่ไม่เคยรู้จักเรามาก่อนบอกตัวเองได้ ไม่ต้องให้คนมาตั้งค่าไว้ล่วงหน้า บรรทัดที่ควรอ่านทีละส่วน

- `request.httprequest.get_data()` อ่าน body ดิบของ request `or b"{}"` กันกรณี body ว่าง
- `except ValueError` จับ JSON ที่พิมพ์ผิด แล้วตอบ 400 พร้อมรหัสข้อผิดพลาดตามมาตรฐาน
- `uris` คัดเฉพาะค่าที่เป็นข้อความ จาก `redirect_uris` ที่ไคลเอนต์ส่งมา ซึ่งคือที่อยู่ที่เราจะส่งรหัสชั่วคราวกลับไปให้
- ถัดจากบรรทัดนี้ในไฟล์จริง (บรรทัด 89 ถึง 92) มีเงื่อนไขหนึ่งก้อนที่ปฏิเสธถ้าไม่มี URI เลย หรือมี URI ใดที่ไม่ใช่ `https://` และไม่ใช่ที่อยู่วนกลับเข้าเครื่องตัวเอง (loopback) ตอบ 400 พร้อมรหัส `invalid_redirect_uri` และข้อความว่า redirect_uris must be https or a loopback address เราไม่คัดเงื่อนไขนั้นมาวางเพราะมันเขียนที่อยู่ loopback ตรงตัว แต่ผลของมันคือรั้วชั้นแรก ถ้าอนุญาต `http://` ของโดเมนอื่น รหัสชั่วคราวจะวิ่งบนเครือข่ายแบบไม่เข้ารหัส

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
        name = str(body.get("client_name") or "MCP client")[:80]
        request.env["pb.oauth.client"].sudo().create({"client_id": client_id, "name": name,
                                                      "redirect_uris": "\n".join(uris)})
        _audit_sys(None, "oauth/register", name, {"redirect_uris": uris}, True, ref=client_id)
        return _json({"client_id": client_id, "client_name": name, "redirect_uris": uris,
                      "grant_types": ["authorization_code"], "response_types": ["code"],
                      "token_endpoint_auth_method": "none"}, 201)
```

ก่อนบรรทัดเหล่านี้ (บรรทัด 93 ของไฟล์) โค้ดสร้าง `client_id` จากคำนำหน้าของเรา ต่อด้วยข้อความสุ่มยาว 18 ไบต์จาก `secrets.token_urlsafe` เราไม่คัดบรรทัดนั้นมาวางในหนังสือ เพราะรหัสที่สร้างจริงถือเป็นข้อมูลของเครื่องทดลอง สิ่งที่ควรจำคือ `secrets` เป็นตัวสุ่มสำหรับงานความปลอดภัย ห้ามใช้ `random` แทน

`name` ตัดที่ 80 ตัวอักษร กันคนส่งชื่อยาวเป็นหมื่นตัวมาเต็มตาราง แล้วเก็บ client ลงตาราง `pb.oauth.client` โดยต่อ URI ด้วยการขึ้นบรรทัดใหม่ (ตรงกับ `splitlines()` ตอนอ่านกลับ) จากนั้นจดบันทึกหนึ่งแถว และตอบ `201 Created` ในฐานข้อมูลทดลองของเรามีแถว `oauth/register` สี่แถวจากการทดสอบรอบนั้น

### หน้าอนุญาต (authorize)

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
    @http.route("/oauth/authorize", type="http", auth="none", methods=["GET", "POST"], csrf=False)
    def authorize(self, **kw):
        client = _client(kw.get("client_id"))
        redirect_uri = kw.get("redirect_uri") or ""
        if not client or redirect_uri not in client["redirect_uris"]:
            return request.make_response("Unknown client or redirect_uri.", status=400)
        if kw.get("response_type") != "code" or kw.get("code_challenge_method") != "S256" or not kw.get("code_challenge"):
            return request.make_response("PKCE with S256 and response_type=code are required.", status=400)
        if not request.session.uid:  # not signed in: Odoo's own login page, then back here
            return request.redirect("/web/login?" + urlencode({"redirect": request.httprequest.full_path}), local=True)
        user = request.env["res.users"].sudo().browse(request.session.uid)
```

เส้นทางนี้รับทั้ง GET (แสดงหน้า) และ POST (คนกดปุ่ม) และมีด่านตรวจเรียงกันสามด่านก่อนจะถึงตัวคน

1. ไคลเอนต์ต้องมีอยู่ในตาราง และ `redirect_uri` ต้องตรงกับที่ลงทะเบียนไว้ทุกตัวอักษร (`in client["redirect_uris"]` เป็นการเทียบตรง ไม่ใช่ดูแค่โดเมน) ด่านนี้กันการหลอกให้ส่งรหัสไปที่อื่น
2. ต้องขอแบบ `response_type=code` และมี `code_challenge` ด้วย `S256` เท่านั้น ถ้าไม่มี PKCE เราไม่ออกรหัสให้
3. ถ้ายังไม่ login (`request.session.uid` ว่าง) ก็ส่งไปหน้า login ของ Odoo เอง พร้อมพารามิเตอร์ `redirect` ที่ชี้กลับมาที่เส้นทางนี้ `urlencode` เข้ารหัสที่อยู่ให้ปลอดภัย และ `local=True` บอกว่าเป็นการ redirect ภายในเครื่องนี้ ข้อดีคือเราไม่ต้องเขียนหน้า login ของตัวเอง และบัญชีที่ login ได้คือบัญชีจริงของ Odoo ที่มีสิทธิ์จริง

บรรทัดสุดท้ายหาผู้ใช้ที่ login อยู่ ซึ่งคนที่จะเป็นเจ้าของกุญแจ

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
        if request.httprequest.method == "POST":
            if not request.validate_csrf(kw.get("csrf_token")):
                return request.make_response("Bad form token.", status=400)
            if kw.get("decision") != "allow":
                _audit_sys(user.id, "oauth/authorize", client["name"], None, False, "denied by user")
                return request.redirect(redirect_uri + ("&" if "?" in redirect_uri else "?") +
                                        urlencode({"error": "access_denied", "state": kw.get("state", "")}), local=False)
            code = secrets.token_urlsafe(32)
            request.env["pb.oauth.code"].sudo().create({
                "code_hash": hashlib.sha256(code.encode()).hexdigest(), "client_id": kw["client_id"],
                "redirect_uri": redirect_uri, "user_id": user.id, "challenge": kw["code_challenge"],
                "expires_at": fields.Datetime.now() + timedelta(seconds=CODE_SECONDS)})
            return request.redirect(redirect_uri + ("&" if "?" in redirect_uri else "?") +
                                    urlencode({"code": code, "state": kw.get("state", "")}), local=False)
```

นี่คือครึ่ง POST ของเส้นทาง คือตอนที่คนกดปุ่มบนหน้า consent decorator ของเส้นทางนี้ตั้ง `csrf=False` เพราะต้องรับ GET จากโปรแกรมภายนอกที่ไม่มี token ของฟอร์ม แต่พอเป็น POST เราตรวจ token เองด้วย `request.validate_csrf` ถ้า token ไม่ถูกต้องก็ปฏิเสธทันที

ถ้าคนกด "ไม่อนุญาต" (`decision` ไม่ใช่ `allow`) เราจดบันทึกหนึ่งแถวว่า `denied by user` แล้วส่งกลับไปที่ไคลเอนต์พร้อม `error=access_denied` การต่อ `("&" if "?" in redirect_uri else "?")` เป็นรายละเอียดเล็กที่สำคัญ ถ้า URI มี query อยู่แล้วต้องต่อด้วย `&` ไม่ใช่ `?` และพารามิเตอร์ `state` ถูกส่งกลับไปตามเดิมให้ไคลเอนต์ตรวจว่าเป็นคำขอของตัวเอง

ถ้ากด "อนุญาต" เราสร้าง `code` สุ่มยาว 32 ไบต์ แล้ว **เก็บเฉพาะ hash SHA-256 ของมัน** ลงฐานข้อมูล (`code_hash`) ตัว `code` จริงส่งออกไปทางเดียวคือในการ redirect ถ้าฐานข้อมูลรั่ว คนที่ได้ไปก็ใช้ hash แลกอะไรไม่ได้ ในแถวเดียวกันเก็บ `challenge` ของ PKCE ไว้ด้วย และ `expires_at` คือเวลาปัจจุบันบวก 300 วินาที

ครึ่งที่เหลือของเส้นทาง (GET) คือการสร้างหน้า consent

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
        hidden = "".join('<input type="hidden" name="%s" value="%s">' % (escape(k), escape(v))
                         for k, v in kw.items() if k in ("client_id", "redirect_uri", "response_type", "state",
                                                          "code_challenge", "code_challenge_method", "scope", "resource"))
        # the name is what the client says about itself; the redirect host is where the key really goes
        page = CONSENT % {"client": escape(client["name"]), "host": escape(urlsplit(redirect_uri).netloc or redirect_uri),
                          "user": escape(user.name), "company": escape(user.company_id.name),
                          "days": TOKEN_DAYS, "hidden": hidden, "csrf": escape(request.csrf_token())}
        return request.make_response(page, headers=[
            ("Content-Type", "text/html; charset=utf-8"), ("Cache-Control", "no-store"),
            # no other site may show this page in a frame and trick a click on "allow"
            ("X-Frame-Options", "DENY"), ("Content-Security-Policy", "frame-ancestors 'none'")])
```

หน้านี้ต้องส่งพารามิเตอร์ของคำขอเดิมกลับมาตอนกดปุ่ม จึงฝังเป็น `input` แบบซ่อน โดยคัดเฉพาะชื่อพารามิเตอร์ที่รู้จักแปดตัว (ไม่ใช่ทุกอย่างที่ส่งมา) และห่อทุกค่าด้วย `escape` ของ `markupsafe` ข้อนี้คือกฎที่ต้องจำ ชื่อไคลเอนต์ที่ใครก็ลงทะเบียนได้ ถูกใส่ลงในหน้า HTML ถ้าไม่ escape ชื่อที่เป็น `script` จะรันในหน้า consent ของเรา และ `escape(user.name)` กับ `escape(user.company_id.name)` ก็ทำด้วยเหตุผลเดียวกัน

ตัวหน้าเองคือสตริง `CONSENT` ที่ท้ายไฟล์ ข้อความในหน้าบอกคนชัดๆ ว่ากุญแจจะออกในชื่อใคร และใช้ได้กับ Odoo ทุกส่วนเท่าที่บัญชีนั้นทำได้ ไม่ใช่แค่เครื่องมือ MCP (กุญแจ API ของ Odoo ใช้กับ `/json/2` ได้ด้วย) ขั้นที่ต้องเป็นคนของบัญชี ARRA Oracle ยังถูกปฏิเสธเสมอ กุญแจจะถูกส่งไปที่ไหน (ชื่อเครื่องจาก `redirect_uri` ไม่ใช่ชื่อที่โปรแกรมตั้งให้ตัวเอง เพราะชื่อโปรแกรมใครจะตั้งอะไรก็ได้) หมดอายุกี่วัน (ตัวเลขมาจาก `TOKEN_DAYS` ไม่ได้พิมพ์ซ้ำ) ถอนสิทธิ์ได้ที่ไหนใน Odoo และทุกครั้งที่เรียกผ่าน MCP มีบันทึก หน้านี้ยังส่ง header `X-Frame-Options: DENY` กับ `Content-Security-Policy: frame-ancestors 'none'` ไปด้วย เว็บอื่นจึงฝังหน้าอนุญาตของเราไว้ในกรอบแล้วหลอกให้คนกดไม่ได้ เราไม่คัดตัวหน้าเต็มมาไว้ที่นี่ เพราะส่วนใหญ่เป็น HTML ของหน้าเดียว โค้ดเต็มอยู่ในภาคผนวก

### แลก code เป็นกุญแจ (token)

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
    @http.route("/oauth/token", type="http", auth="none", methods=["POST"], csrf=False)
    def token(self, **kw):
        if kw.get("grant_type") != "authorization_code":
            return _json({"error": "unsupported_grant_type"}, 400)
        Code = request.env["pb.oauth.code"].sudo()
        Code.search([("expires_at", "<", fields.Datetime.now())]).unlink()
        rec = Code.search([("code_hash", "=", hashlib.sha256((kw.get("code") or "").encode()).hexdigest())], limit=1)
        data = rec and {"client_id": rec.client_id, "redirect_uri": rec.redirect_uri, "uid": rec.user_id.id,
                        "challenge": rec.challenge}
        rec.unlink()  # one use only, whatever happens next
        if not data or data["client_id"] != kw.get("client_id") or data["redirect_uri"] != kw.get("redirect_uri"):
            return _json({"error": "invalid_grant"}, 400)
```

ครึ่งแรกของ `token` ทำสามอย่างตามลำดับ ล้างรหัสที่หมดอายุทิ้งทั้งตาราง (บรรทัดที่ 141 ทำให้ตารางไม่โตขึ้นเรื่อยๆ โดยไม่ต้องมีงานตั้งเวลา) หาแถวจาก hash ของรหัสที่ไคลเอนต์ส่งมา และ **ลบแถวนั้นทันที** ด้วย `rec.unlink()` ก่อนจะตรวจอะไรต่อ คอมเมนต์ในโค้ดบอกว่า `one use only, whatever happens next` แปลว่ารหัสใช้ได้ครั้งเดียว ต่อให้ขั้นต่อไปล้มเหลว ผู้โจมตีที่ขโมยรหัสมาได้ก็ลองซ้ำไม่ได้

เงื่อนไขสุดท้ายตรวจว่าไม่มีรหัสนี้ หรือ `client_id` กับ `redirect_uri` ไม่ตรงกับตอนขอ ทั้งหมดตอบด้วยข้อผิดพลาดเดียวกันคือ `invalid_grant` ไม่บอกว่าผิดที่ข้อไหน เพื่อไม่ให้ผู้ลองสุ่มได้เบาะแส

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
        verifier = kw.get("code_verifier") or ""
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        if not secrets.compare_digest(challenge, data["challenge"]):
            _audit_sys(data["uid"], "oauth/token", data["client_id"], None, False, "PKCE check failed")
            return _json({"error": "invalid_grant", "error_description": "PKCE check failed"}, 400)
        client = _client(data["client_id"]) or {"name": "MCP client"}
        user = request.env["res.users"].sudo().browse(data["uid"])
        expires = fields.Datetime.now() + timedelta(days=TOKEN_DAYS)
        key = request.env["res.users.apikeys"].with_user(user).sudo(False)._generate(
            "rpc", "MCP OAuth: %s" % client["name"], expires)
        _audit_sys(user.id, "oauth/token", client["name"], None, True, ref="api key until %s" % expires.date())
        return _json({"access_token": key, "token_type": "Bearer", "expires_in": TOKEN_DAYS * 86400, "scope": "mcp"})
```

นี่คือด่านที่ทำให้ PKCE มีความหมาย ไคลเอนต์ส่ง `code_verifier` (ข้อความสุ่มที่มันเก็บไว้เอง) เรานำไปทำ SHA-256 แล้วเข้ารหัสแบบ base64 ที่ปลอดภัยกับ URL และตัดเครื่องหมาย `=` ท้ายออก ตรงตามสูตร `S256` ของมาตรฐาน แล้วเทียบกับ `challenge` ที่เก็บไว้ตอนกดอนุญาต ถ้าคนที่ดักรหัสได้ไม่มี verifier ตัวจริง ก็ผ่านด่านนี้ไม่ได้

สังเกตฟังก์ชัน `secrets.compare_digest` ที่ใช้แทน `==` มันเทียบข้อความโดยใช้เวลาเท่ากันไม่ว่าจะต่างกันที่ตัวไหน กันการเดาจากความเร็วของการตอบ ถ้าเทียบไม่ตรง เราจดแถวบันทึกว่า `PKCE check failed` ซึ่งเป็นแถวที่ 7 ในตารางจริงที่เรามี 10 แถว และเป็นแถวเดียวที่ `ok` เป็นเท็จ

ถ้าผ่านทุกด่าน เราออกกุญแจด้วย `res.users.apikeys._generate` บรรทัดนี้ละเอียดอ่อนที่สุดของไฟล์

- `.with_user(user)` ทำให้กุญแจเป็นของคนที่กดอนุญาต ไม่ใช่ของบัญชีระบบ
- `.sudo(False)` ปิดโหมด sudo ให้แน่ใจว่า Odoo ตรวจสิทธิ์ตามคนนั้นจริง
- อาร์กิวเมนต์แรก `"rpc"` คือ scope ของกุญแจ ซึ่งเป็นชนิดที่ใช้เรียก API ได้
- อาร์กิวเมนต์ที่สองคือชื่อที่คนเห็นใน Odoo ตรง "ความปลอดภัยของบัญชี" ทำให้คนรู้ว่ากุญแจไหนของโปรแกรมไหน และถอนได้เอง
- อาร์กิวเมนต์ที่สามคือวันหมดอายุ

คำตอบกลับตามมาตรฐาน OAuth: `access_token` คือกุญแจ `expires_in` เป็นวินาที (`30 * 86400`)

กุญแจนี้ **ไม่ใช่ของ AI** แต่เป็นกุญแจของคนที่กดอนุญาต นี่คือช่องโหว่ที่ยังเปิดอยู่ตามที่บทที่ 12 และบทที่ 19 เล่า ถ้าคนที่กดคือบัญชีที่มีสิทธิ์ยืนยันขาย AI ที่ถือกุญแจนี้ก็ยืนยันขายได้ โค้ดจึงไม่ได้ปิดช่องนี้ แค่จดทุกอย่างไว้ให้ตรวจย้อนหลัง

### ประตู /mcp

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
    @http.route("/mcp", type="http", auth="none", methods=["POST", "GET"], csrf=False)
    def mcp(self, **_kw):
        auth = request.httprequest.headers.get("Authorization", "")
        uid = None
        if auth.lower().startswith("bearer "):
            uid = request.env["res.users.apikeys"].sudo()._check_credentials(scope="rpc", key=auth[7:].strip())
        if not uid:
            challenge = 'Bearer resource_metadata="%s/.well-known/oauth-protected-resource"' % _base()
            return _json({"jsonrpc": "2.0", "id": None, "error": {"code": -32001, "message": "sign in first (OAuth)"}},
                         401, {"WWW-Authenticate": challenge})
        if request.httprequest.method == "GET":  # no server-sent stream: this server is request/response only
            return request.make_response("", status=405, headers=[("Allow", "POST")])
```

ประตูหลักเริ่มจากอ่าน header `Authorization` ถ้าขึ้นต้นด้วย `bearer ` ก็ตัดคำนั้นออกด้วย `auth[7:]` (7 ตัวอักษรคือ "bearer " รวมช่องว่าง) แล้วให้ Odoo ตรวจกุญแจด้วย `_check_credentials` โดยระบุ scope เป็น `rpc` ผลที่ได้คือเลขผู้ใช้ หรือไม่มีอะไรถ้ากุญแจผิดหรือหมดอายุ

ถ้าไม่มีผู้ใช้ เราตอบ 401 พร้อม header `WWW-Authenticate` ที่ชี้ไปที่เส้นทางค้นพบ นี่คือบรรทัดที่ทำให้ไคลเอนต์ MCP เริ่มวง OAuth ได้เอง มันไม่ต้องรู้อะไรล่วงหน้า แค่ลองเรียก `/mcp` แล้วอ่านป้ายที่เราตอบกลับ ส่วน GET ตอบ 405 เพราะเซิร์ฟเวอร์นี้ไม่มีสตรีมที่เซิร์ฟเวอร์ผลักข้อมูลเอง มีแต่ถามแล้วตอบ

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
        request.update_env(user=uid)
        env = request.env
        try:
            payload = json.loads(request.httprequest.get_data() or b"null")
        except ValueError:
            return _json({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}}, 400)
        if isinstance(payload, list):
            out = [r for r in (mcp_core.handle(env, m) for m in payload) if r is not None]
            return _json(out) if out else request.make_response("", status=202)
        if not isinstance(payload, dict):
            return _json({"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "invalid request"}}, 400)
        res = mcp_core.handle(env, payload)
        return _json(res) if res is not None else request.make_response("", status=202)
```

บรรทัดแรกคือหัวใจของความปลอดภัยทั้งไฟล์ `request.update_env(user=uid)` สลับ environment ของ request นี้ไปเป็นผู้ใช้ที่ถือกุญแจ จากบรรทัดนี้เป็นต้นไป ทุกการอ่านและเขียนฐานข้อมูลผ่านตัวแปร `env` ถูก Odoo ตรวจสิทธิ์ตามผู้ใช้นั้น รวมทั้ง record rule และรั้ว AI ที่อยู่บนเมธอดของ model (รั้วนี้กั้นเฉพาะผู้ใช้ที่อยู่ในกลุ่ม ARRA Oracle ส่วนกุญแจ OAuth ที่ออกให้บัญชีของคนไม่ถูกกั้น ตามที่เล่าไว้ข้างบน) เราไม่ต้องเขียนด่านตรวจสิทธิ์ของตัวเองสักบรรทัด

ที่เหลือคือการอ่านข้อความ JSON-RPC ที่ส่งมาหนึ่งก้อน ถ้าเป็นรายการ (batch) ก็ส่งแต่ละข้อความเข้า `mcp_core.handle` แล้วเก็บเฉพาะคำตอบที่ไม่ใช่ `None` (ข้อความประเภทแจ้งเตือนไม่ต้องตอบ) ถ้าไม่มีคำตอบเลยก็ตอบ 202 ว่ารับแล้ว รหัสข้อผิดพลาด -32700 และ -32600 เป็นรหัสมาตรฐานของ JSON-RPC (อ่านไม่ออก กับ รูปแบบคำขอผิด)

## mcp_core.py: เครื่องมือและตัวจัดการข้อความ

ไฟล์ `mcp_core.py` ไม่มีอะไรที่ผูกกับ HTTP เลย มันรับ environment กับข้อความหนึ่งก้อน แล้วคืนคำตอบหนึ่งก้อน การแยกแบบนี้ทำให้ทดสอบได้ง่าย และทำให้ controller บางพอจะอ่านจบในหน้าเดียว

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
PROTOCOL = "2025-06-18"
SERVER = {"name": "phonebooth-odoo", "version": "20.0.1.0.0"}


class _Rollback(Exception):
    pass


def _storable(env):
    P = env["product.product"]
    return [("is_storable", "=", True)] if "is_storable" in P._fields else [("type", "=", "product")]
```

`PROTOCOL` คือรุ่นของโปรโตคอล MCP ที่เรารองรับ `_Rollback` เป็น exception ที่เราสร้างเองเพื่อใช้เป็น "สัญญาณ" ไม่ใช่ข้อผิดพลาดจริง เราจะเห็นการใช้ใน `handle` `_storable` เป็นตัวอย่างของโค้ดที่ทนต่อความต่างของรุ่น ใน Odoo 20 สินค้าที่นับสต๊อกมีช่อง `is_storable` ถ้าไม่มีช่องนี้ก็ถอยไปใช้เงื่อนไขแบบรุ่นเก่า `type = product` บรรทัดเดียวนี้ทำให้โค้ดอ่านได้ทั้งสองแบบ `P._fields` คือพจนานุกรมของช่องทั้งหมดของ model

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
def _stock_levels(env, args):
    domain = _storable(env)
    if args.get("product_code"):
        domain.append(("default_code", "=", args["product_code"]))
    mins = {op.product_id.id: op.product_min_qty for op in env["stock.warehouse.orderpoint"].search([])}
    rows = []
    for p in env["product.product"].search(domain, order="default_code"):
        qty, low = p.qty_available, mins.get(p.id, 0.0)
        rows.append({"code": p.default_code, "product": p.name, "qty": round(qty, 3), "uom": p.uom_id.name,
                     "reorder_min": low, "level": "out" if qty <= 0 else "low" if qty <= low else "ok"})
    return rows
```

เครื่องมืออ่านทุกตัวหน้าตาแบบนี้ รับ `env` กับ `args` แล้วคืนข้อมูลธรรมดา `domain` คือเงื่อนไขค้นหาของ Odoo เป็นรายการของ tuple สามตัว (ชื่อช่อง ตัวเปรียบเทียบ ค่า) ถ้า AI ส่ง `product_code` มาก็เพิ่มเงื่อนไขรหัสสินค้า ถัดมาสร้าง dictionary ของจุดสั่งซื้อต่อสินค้าจากตาราง `stock.warehouse.orderpoint` ในครั้งเดียว แทนที่จะค้นทีละสินค้า แล้ววนสินค้าคำนวณระดับ ถ้าคงเหลือไม่เกิน 0 คือ `out` ถ้าไม่เกินจุดสั่งซื้อคือ `low` นอกนั้น `ok` หน้า "สต๊อก" ของแอป (บทที่ 15) คำนวณสามระดับนี้ด้วยสูตรเดียวกันใน JavaScript ทำให้ AI กับคนเห็นตัวเลขตรงกัน

เครื่องมือเขียนมีตัวเดียวคือ `draft_quotation`

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
def _draft_quotation(env, args):
    partner = env["res.partner"].search([("name", "=", args.get("customer"))], limit=1)
    if not partner:
        raise ValueError("unknown customer: %s (use the exact name)" % args.get("customer"))
    lines = []
    for item in args.get("lines") or []:
        p = env["product.product"].search([("default_code", "=", item.get("product_code"))], limit=1)
        if not p:
            raise ValueError("unknown product_code: %s" % item.get("product_code"))
        qty = float(item.get("qty") or 0)
        if qty <= 0:
            raise ValueError("qty must be more than 0 for %s" % item.get("product_code"))
        lines.append((0, 0, {"product_id": p.id, "product_uom_qty": qty}))
    if not lines:
        raise ValueError("a quotation needs at least one line")
```

ฟังก์ชันตรวจก่อนทำเสมอ ลูกค้าต้องมีอยู่จริง (ต้องเป็นชื่อตรงตัว) สินค้าทุกบรรทัดต้องมีรหัสที่ถูก จำนวนต้องมากกว่า 0 และต้องมีอย่างน้อยหนึ่งบรรทัด ทุกข้อผิดพลาดเป็น `ValueError` พร้อมข้อความที่บอกวิธีแก้ เช่น `use the exact name` เพราะข้อความนี้จะถูกส่งกลับให้ AI อ่าน และ AI ที่เห็นข้อความชัดจะแก้แล้วลองใหม่ได้เอง

`(0, 0, {...})` คือภาษาของ Odoo สำหรับ "สร้างบรรทัดลูกใหม่" ตัวเลขสองตัวแรกคือคำสั่ง (0 = create) กับ id ที่ไม่ใช้ในกรณีสร้าง สิ่งสำคัญคือ Odoo สร้างบรรทัดลูกพร้อมใบแม่ในคำสั่งเดียว

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
    so = env["sale.order"].create({"partner_id": partner.id, "order_line": lines,
                                   "note": args.get("note") or False})
    so.message_post(body="Drafted through MCP by %s. A person confirms it." % env.user.name)
    return {"quotation": so.name, "state": so.state, "amount_total": so.amount_total,
            "next": "A person confirms it in the app (อนุมัติ) or in Odoo."}, "sale.order,%d (%s)" % (so.id, so.name)
```

ส่วนท้ายสร้างใบเสนอราคาสถานะ `draft` แล้วโพสต์ข้อความลง chatter (ช่องประวัติของเอกสารใน Odoo) ว่า "Drafted through MCP by ชื่อบัญชี" นี่คือเหตุที่หน้า "บันทึก" ของแอปมีทั้งสองแหล่งข้อมูล ฟังก์ชันคืนค่าเป็นคู่ ข้อมูลที่จะส่งให้ AI กับ `record_ref` ข้อความที่ใช้อ้างอิงเอกสารที่สร้าง เช่น `sale.order,6 (S00006)` ซึ่งตรงกับแถวจริงในตารางบันทึกของเรา สังเกตว่าข้อความ `next` บอก AI ตรงๆ ว่าขั้นต่อไปเป็นของคน

### ตาราง TOOLS และ tools_list

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
# name: (function, description, properties, required, writes)
TOOLS = {
    "stock_levels": (_stock_levels, "Stock on hand of every stocked product with its reorder point and level (ok/low/out). Optional product_code.",
                     {"product_code": {"type": "string", "description": "e.g. PB-CID-APL"}}, [], False),
    "sales_summary": (_sales_summary, "Number and total of sale orders by state, optionally within dates (YYYY-MM-DD).",
                      {"date_from": {"type": "string"}, "date_to": {"type": "string"}}, [], False),
```

เครื่องมือทุกตัวลงทะเบียนในพจนานุกรมเดียว แต่ละรายการเป็น tuple ห้าช่อง ตามที่คอมเมนต์ด้านบนบอก ฟังก์ชัน คำอธิบายที่ AI อ่าน ช่องรับค่า (ตาม JSON Schema) รายชื่อช่องบังคับ และธง `writes` ที่บอกว่าเครื่องมือนี้เขียนหรือไม่ การเพิ่มเครื่องมือใหม่จึงแค่เขียนฟังก์ชันหนึ่งตัวแล้วเพิ่มหนึ่งรายการที่นี่ ไม่ต้องแตะ `handle` ธง `writes` สำคัญมาก เพราะ `handle` ใช้มันเลือกว่าจะรันแบบเขียนหรือแบบอ่านอย่างเดียว

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
def tools_list():
    return [{"name": n, "description": d,
             "inputSchema": {"type": "object", "properties": props, "required": req},
             "annotations": {"readOnlyHint": not writes, "destructiveHint": False}}
            for n, (_fn, d, props, req, writes) in TOOLS.items()]
```

เมื่อ AI ขอรายการเครื่องมือ ฟังก์ชันนี้แปลง tuple เป็นรูปแบบที่ MCP กำหนด `readOnlyHint` คือ `not writes` นั่นคือเครื่องมืออ่านประกาศตัวว่าอ่านอย่างเดียว ไคลเอนต์ใช้คำใบ้นี้ประกอบการตัดสินใจได้ เช่นว่าจะถามคนก่อนเรียกหรือไม่ `destructiveHint` เป็นเท็จทุกตัว เพราะไม่มีเครื่องมือไหนลบหรือเขียนทับของเดิม

### audit และ handle

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
def audit(env, method, tool, args, ok, error, started, record_ref=None):
    env["pb.mcp.call"].sudo().create({
        "user_id": env.uid, "method": method, "tool": tool,
        "arguments": json.dumps(args, ensure_ascii=False) if args is not None else False,
        "ok": ok, "error": (error or "")[:250] or False,
        "duration_ms": int((time.monotonic() - started) * 1000),
        "record_ref": record_ref or False,
    })
```

`audit` ต่างจาก `_audit_sys` ตรงที่วัดเวลา `started` มาจาก `time.monotonic()` ซึ่งเป็นนาฬิกาที่ไม่ย้อนกลับแม้เวลาของเครื่องถูกปรับ ผลต่างคูณ 1000 เป็นมิลลิวินาที ซึ่งเป็นที่มาของตัวเลขอย่าง 15 มิลลิวินาทีของ `stock_levels` และ 273 มิลลิวินาทีของ `draft_quotation` ในตารางจริง `ensure_ascii=False` เก็บภาษาไทยในอาร์กิวเมนต์เป็นตัวอักษรไทยจริง ไม่ใช่รหัส `\u0e..` ทำให้คนอ่านหน้าบันทึกได้ และ `(error or "")[:250]` ตัดข้อความผิดพลาดที่ยาวเกินไป

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
def handle(env, msg):
    """One JSON-RPC message in, one response dict out (None for notifications)."""
    started = time.monotonic()
    mid, method, params = msg.get("id"), msg.get("method"), msg.get("params") or {}

    def ok(result):
        return {"jsonrpc": "2.0", "id": mid, "result": result}

    def err(code, message):
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": code, "message": message}}

    if mid is None:
        return None
    if method == "initialize":
        return ok({"protocolVersion": params.get("protocolVersion") or PROTOCOL,
                   "capabilities": {"tools": {"listChanged": False}}, "serverInfo": SERVER,
                   "instructions": "Phone Booth Cider Bar demo ERP (made-up data). Read tools never write. "
                                   "draft_quotation makes drafts only; a person confirms."})
```

`handle` เป็นตัวแยกข้อความตาม `method` ฟังก์ชันซ้อน `ok` กับ `err` ประกอบซองคำตอบตามรูปแบบ JSON-RPC โดยใช้ `id` เดิมของคำขอ ข้อความที่ไม่มี `id` คือการแจ้งเตือน ไม่ต้องตอบ จึงคืน `None` ซึ่ง controller แปลเป็น 202 ตอน `initialize` เราตอบว่าเซิร์ฟเวอร์ทำอะไรได้ (มีแค่ `tools`) และใส่ `instructions` เป็นข้อความที่ AI อ่านตั้งแต่เริ่มคุย บอกว่านี่คือข้อมูลสมมติ เครื่องมืออ่านไม่เขียน และ `draft_quotation` ได้แค่ร่าง

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
    name, args = params.get("name"), params.get("arguments") or {}
    if name not in TOOLS:
        audit(env, method, name, args, False, "unknown tool", started)
        return err(-32602, "unknown tool: %s" % name)
    fn, writes = TOOLS[name][0], TOOLS[name][4]
    ref = None
    try:
        if writes:
            with env.cr.savepoint():
                data, ref = fn(env, args)
        else:
            try:
                with env.cr.savepoint():
                    data = fn(env, args)
                    env.flush_all()
                    raise _Rollback(data)
            except _Rollback as r:
                data = r.args[0]
            env.invalidate_all()
```

ตรงนี้คือบล็อกที่ควรอ่านช้าที่สุดของบท savepoint คือจุดเก็บสถานะในธุรกรรมของฐานข้อมูล ถ้าเกิด exception ระหว่างอยู่ใน `with` ฐานข้อมูลจะย้อนกลับไปที่จุดนั้น

เครื่องมือเขียน (`writes` เป็นจริง) รันใน savepoint ธรรมดา ถ้าสำเร็จก็คงผลไว้ ถ้าพังก็ย้อนกลับ แถวครึ่งเขียนจึงไม่ค้างในฐานข้อมูล

เครื่องมืออ่านทำแปลกกว่า มันรันใน savepoint แล้ว **ตั้งใจโยน `_Rollback` ทิ้งเสมอ** พร้อมแนบผลลัพธ์ไว้ใน exception ฐานข้อมูลย้อนกลับ ส่วนโค้ดด้านนอกจับ `_Rollback` แล้วหยิบผลลัพธ์ออกจาก `r.args[0]` ผลคือถ้าวันหนึ่งมีคนเขียนเครื่องมืออ่านแล้วเผลอ `create` หรือ `write` อะไรลงไป ก็ไม่มีอะไรติดลงฐานข้อมูล ส่วน `env.flush_all()` ก่อนโยนสัญญาณ บังคับให้ Odoo ส่งการเปลี่ยนแปลงที่ค้างในหน่วยความจำลงฐานข้อมูลเสียก่อน เพื่อให้ข้อผิดพลาดของข้อมูลโผล่ตอนนี้ ไม่ใช่โผล่ทีหลังนอก savepoint และ `env.invalidate_all()` ล้างแคชของ Odoo ให้ไม่มีค่าที่ย้อนกลับไปแล้วค้างอยู่

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
    except Exception as e:  # a refused or failed call is a result the model can read
        env.invalidate_all()
        audit(env, method, name, args, False, str(e), started)
        return ok({"content": [{"type": "text", "text": "error: %s" % e}], "isError": True})
    audit(env, method, name, args, True, None, started, ref)
    return ok({"content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False, default=str)}],
               "isError": False})
```

ข้อผิดพลาดทุกชนิด รวมถึง `UserError` จากรั้ว AI ถูกจับตรงนี้ จดเป็นแถวที่ `ok` เป็นเท็จ แล้วส่งกลับเป็นผลลัพธ์ปกติที่มี `isError: True` ไม่ใช่ข้อผิดพลาดระดับโปรโตคอล คอมเมนต์ในโค้ดอธิบายเหตุผลไว้แล้ว `a refused or failed call is a result the model can read` การตอบเป็นผลลัพธ์ปกติที่มีธง `isError` ทำให้โมเดลได้อ่านเหตุผลเต็มๆ และบอกคนต่อได้ว่า "ยืนยันขายไม่ได้ ต้องให้คนกด" `default=str` ช่วยให้ `json.dumps` แปลงชนิดที่ JSON ไม่รู้จัก เช่นวันที่ ให้เป็นข้อความ

## models/ai_fence.py: รั้ว

ไฟล์นี้สั้นที่สุดและสำคัญที่สุดของ module ทั้งก้อน ส่วนบนคือฟังก์ชันตรวจ

ไฟล์: cat-lab-ltd/addons/pb_ai_native/models/ai_fence.py

```python
from odoo import _, models
from odoo.exceptions import UserError

AI_GROUP = "pb_ai_native.group_arra_oracle"


def refuse_ai(env, step):
    if env.user.has_group(AI_GROUP):
        raise UserError(_("ARRA Oracle can only prepare drafts. %s needs a person.", step))
```

`AI_GROUP` คือ xml id เต็มของกลุ่ม ในรูป `ชื่อ module จุด ชื่อ record` `env.user.has_group(...)` ถามว่าผู้ใช้ปัจจุบันอยู่ในกลุ่มนี้หรือไม่ ถ้าอยู่ก็โยน `UserError` ซึ่งเป็นข้อผิดพลาดชนิดที่ Odoo แสดงให้ผู้ใช้เห็นตรงๆ ไม่ใช่ข้อผิดพลาดภายใน ฟังก์ชัน `_()` ห่อข้อความไว้เพื่อให้แปลภาษาได้ และตัว `%s` ถูกเติมด้วย `step` ที่ส่งมา ซึ่งต้องส่งเป็นอาร์กิวเมนต์ของ `_()` ไม่ใช่ต่อสตริงเอง เพื่อให้ระบบแปลหาข้อความต้นฉบับเจอ

![สิ่งที่ AI ทำได้กับสิ่งที่ต้องเป็นคน](images/G14b-ai-vs-person.png)

ภาพนี้แบ่งงานเป็นสองฝั่ง ฝั่งซ้ายคือสิ่งที่โค้ดในหัวข้อนี้ปล่อยให้ AI ทำ ฝั่งขวาคือสี่ขั้นที่ `refuse_ai` กั้นไว้ในไฟล์นี้

สังเกตว่าฟังก์ชันตรวจ "กลุ่ม" ไม่ได้ตรวจ "ชื่อ" บัญชีชื่ออะไรก็ได้ ถ้าอยู่ในกลุ่มนี้ก็ถูกรั้วกั้น และหน้า "บันทึก" ในแอปก็ตัดสินป้ายบอทด้วยกลุ่มเดียวกัน (บรรทัด 90 ของ `app.js`) เรามีที่ตัดสินเรื่อง "นี่คือ AI" ที่เดียว

ไฟล์: cat-lab-ltd/addons/pb_ai_native/models/ai_fence.py

```python
class SaleOrder(models.Model):
    _inherit = "sale.order"

    def action_confirm(self):
        refuse_ai(self.env, _("Confirming a sale"))
        return super().action_confirm()


class PurchaseOrder(models.Model):
    _inherit = "purchase.order"

    def button_confirm(self):
        refuse_ai(self.env, _("Approving a purchase"))
        return super().button_confirm()
```

นี่คือรูปแบบมาตรฐานของการ "ต่อเติม" model ที่มีอยู่ใน Odoo `_inherit = "sale.order"` ไม่ได้สร้าง model ใหม่ แต่บอก Odoo ว่าให้เอา class นี้ไปซ้อนทับ model เดิม เมธอดที่ชื่อซ้ำกับของเดิมจะถูกเรียกก่อน และเราเรียกของเดิมต่อด้วย `super().action_confirm()` ผลคือทุกครั้งที่ใครเรียก `action_confirm` ไม่ว่าจะมาจากปุ่มใน Odoo จากแอปของเรา จาก JSON-RPC หรือจากเครื่องมือ MCP ก็ผ่าน `refuse_ai` ก่อนเสมอ ถ้าผ่านก็ทำงานเดิมของ Odoo ไม่เปลี่ยนแม้แต่บรรทัดเดียว

คำถามที่ควรถามคือ ทำไมไม่ตรวจที่ controller `/mcp` อย่างเดียว คำตอบคือเพราะกุญแจ API ของ ARRA Oracle ใช้เรียก JSON-RPC ปกติของ Odoo ได้ด้วย ถ้ารั้วอยู่ที่ประตู MCP ก็เดินอ้อมไปประตูอื่นได้ รั้วที่เมธอดของ model จึงเป็นที่เดียวที่กันได้ทุกทาง

อีกสองเมธอดที่เหลือใช้รูปแบบเดียวกัน คือ `account.move.action_post` ("Posting an accounting entry") ที่บรรทัด 38 และ `stock.picking.button_validate` ("Validating a stock move") ที่บรรทัด 46 รวมเป็นสี่จุดในไฟล์นี้ และ `pb_ledger` เรียก `refuse_ai` อีกสองจุดที่ `ledger.py` บรรทัด 57 (รับเงิน) และ 65 (ออกใบลดหนี้) รวมหกขั้นที่ AI ทำไม่ได้ ที่ได้ตัวเลขนี้เพราะ capture 02 นับจากโค้ดจริงด้วย `refuse_ai()`

## models/mcp_call.py และ oauth.py: ตารางบันทึก

model ใน Odoo คือคำอธิบายตารางในฐานข้อมูล class หนึ่งตัวต่อหนึ่งตาราง ชื่อใน `_name` กลายเป็นชื่อตาราง (จุดแปลงเป็นขีดล่าง ดังนั้น `pb.mcp.call` คือตาราง `pb_mcp_call`)

ไฟล์: cat-lab-ltd/addons/pb_ai_native/models/mcp_call.py

```python
class PbMcpCall(models.Model):
    _name = "pb.mcp.call"
    _description = "MCP call (audit)"
    _order = "id desc"

    user_id = fields.Many2one("res.users", required=True, readonly=True, index=True)
    method = fields.Char(required=True, readonly=True)
    tool = fields.Char(readonly=True, index=True)
    arguments = fields.Text(readonly=True)
    ok = fields.Boolean(readonly=True)
    error = fields.Char(readonly=True)
    duration_ms = fields.Integer(readonly=True)
    record_ref = fields.Char(readonly=True, help="What a writing tool made, e.g. sale.order,42 (S00012)")
```

อ่านทีละช่อง

- `_order = "id desc"` เรียงแถวใหม่สุดขึ้นก่อน หน้า "บันทึก" ของแอปไม่ต้องสั่งเรียงเอง (แต่มันสั่งด้วยเพื่อความชัด)
- `user_id` เป็น `Many2one` ชี้ไปที่ `res.users` คือคอลัมน์ที่เก็บเลขผู้ใช้ และ Odoo ใช้เลขนี้แสดงชื่อ `index=True` สร้างดัชนี เพราะเราจะค้นตามผู้ใช้บ่อย
- `readonly=True` ทุกช่อง บอกว่าหน้าจอของ Odoo ห้ามแก้ แต่ข้อนี้กันได้แค่ระดับหน้าจอ สิ่งที่กันการแก้จริงคือไฟล์สิทธิ์ที่จะเห็นข้างล่าง
- `arguments` เป็น `Text` เพราะอาร์กิวเมนต์ยาวได้ ส่วน `error` เป็น `Char` เพราะ `audit` ตัดไว้ที่ 250 ตัวอักษรแล้ว
- `ok`, `duration_ms`, `record_ref` ตอบคำถามสามข้อ สำเร็จไหม ใช้เวลาเท่าไร และสร้างเอกสารอะไร

ใน docstring ของไฟล์บอกกติกาไว้ว่า `Only the server writes them (sudo)` เฉพาะเซิร์ฟเวอร์เขียน ทุกคนอ่านได้ ไม่มีใครแก้หรือลบได้ผ่านกฎของ ORM (ORM คือชั้นที่ Odoo ใช้คุยกับฐานข้อมูลแทนการเขียน SQL เอง)

ไฟล์: cat-lab-ltd/addons/pb_ai_native/models/oauth.py

```python
class PbOauthCode(models.Model):
    _name = "pb.oauth.code"
    _description = "MCP OAuth authorization code"

    code_hash = fields.Char(required=True, index=True, readonly=True)
    client_id = fields.Char(required=True, readonly=True)
    redirect_uri = fields.Char(required=True, readonly=True)
    user_id = fields.Many2one("res.users", required=True, readonly=True, ondelete="cascade")
    challenge = fields.Char(required=True, readonly=True)
    expires_at = fields.Datetime(required=True, readonly=True)
```

ตารางรหัสชั่วคราวสะท้อนสิ่งที่ controller เขียนลงไปทุกช่อง `code_hash` ไม่ใช่ตัวรหัส (ตั้งชื่อให้เห็นชัด) `ondelete="cascade"` ที่ `user_id` หมายถึงถ้าลบผู้ใช้ รหัสชั่วคราวของเขาถูกลบตามอัตโนมัติ กันแถวกำพร้า ส่วน `PbOauthClient` ที่อยู่ในไฟล์เดียวกันเก็บ `client_id`, `name`, `redirect_uris` สามช่องเท่านั้น

docstring ของไฟล์นี้บอกข้อสำคัญที่สุดไว้ว่า ไม่มีกฎสิทธิ์ใดๆ ให้ model เหล่านี้ ใน Odoo model ที่ไม่มีบรรทัดสิทธิ์เลยคือ model ที่ผู้ใช้ทั่วไปอ่านเขียนไม่ได้ มีแต่โค้ดที่ใช้ `sudo()` เท่านั้นที่แตะได้ ซึ่งตรงกับที่เราต้องการสำหรับ hash ของรหัส

## security และ hooks

ไฟล์: cat-lab-ltd/addons/pb_ai_native/security/groups.xml

```xml
<?xml version="1.0" encoding="utf-8"?>
<odoo>
    <!-- Marks an account as ARRA Oracle, the AI that works in this ERP. It grants nothing; models/ai_fence.py reads it. -->
    <record id="group_arra_oracle" model="res.groups">
        <field name="name">ARRA Oracle (drafts only)</field>
    </record>
</odoo>
```

กลุ่ม (`res.groups`) คือป้ายที่แปะให้ผู้ใช้ ชื่อ record `group_arra_oracle` กลายเป็น xml id เต็ม `pb_ai_native.group_arra_oracle` ซึ่งตรงกับค่า `AI_GROUP` ใน `ai_fence.py` คอมเมนต์ในไฟล์บอกหน้าที่ชัดเจนว่า `It grants nothing` กลุ่มนี้ไม่ให้สิทธิ์อะไรเลย มันเป็นแค่ป้ายที่โค้ดของเราอ่านเพื่อตัดสินว่าจะกั้นหรือไม่ สิทธิ์จริงของบัญชี ARRA Oracle มาจากกลุ่มอื่นที่ `hooks.py` กำหนดให้ ซึ่งเราจะอ่านต่อไป การแยก "ป้าย" ออกจาก "สิทธิ์" ทำให้คนดูแลถอดหรือใส่ป้ายนี้ให้บัญชีไหนก็ได้จากหน้าจอจัดการผู้ใช้ปกติ

ไฟล์: cat-lab-ltd/addons/pb_ai_native/security/ir.access.csv

```text
id,name,model_id,group_id/id,operation,domain
access_pb_mcp_call_user,pb.mcp.call read,pb.mcp.call,base.group_user,r,
```

ไฟล์นี้คือตารางสิทธิ์ของ model ที่มีบรรทัดข้อมูลเดียว แถวแรกเป็นหัวคอลัมน์ ความหมายของแต่ละคอลัมน์ในแถวข้อมูลคือ `id` ชื่อเฉพาะของสิทธิ์นี้ `name` ป้ายที่คนอ่าน `model_id` model ที่สิทธิ์นี้คุม (`pb.mcp.call`) `group_id/id` กลุ่มที่ได้สิทธิ์ (`base.group_user` คือผู้ใช้ภายในทุกคน) `operation` คือการกระทำที่อนุญาต และ `domain` เว้นว่างคือไม่จำกัดแถว

ค่าของ `operation` คือ `r` ตัวเดียว นั่นคืออ่านอย่างเดียว ผู้ใช้ภายในทุกคนเห็นบันทึกการเรียก แต่ไม่มีใครสร้าง แก้ หรือลบผ่านกฎสิทธิ์ได้ นี่คือสิ่งที่ทำให้คำว่า "แอปแก้หรือลบไม่ได้" ในหน้าบันทึกเป็นจริง ไม่ได้เป็นแค่ข้อความบนหน้าจอ ตอนเขียนแถวใหม่ เซิร์ฟเวอร์ใช้ `sudo()` ซึ่งข้ามตารางสิทธิ์นี้ได้เพราะเป็นโค้ดของเราเอง

เทียบกับ `pb.oauth.client` และ `pb.oauth.code` ที่ไม่มีบรรทัดในไฟล์นี้เลย สองตารางนั้นผู้ใช้ปกติมองไม่เห็นเลยแม้แต่แถวเดียว

### hooks.py: สร้างบัญชี ARRA Oracle ตอนติดตั้ง

ไฟล์: cat-lab-ltd/addons/pb_ai_native/hooks.py

```python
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
```

ฟังก์ชันนี้รันหนึ่งครั้งหลังติดตั้ง และรับ `env` เป็นอาร์กิวเมนต์ตัวเดียว (รูปแบบของ Odoo 20) อ่านทีละบรรทัดดังนี้

- `with_context(no_reset_password=True)` บอก Odoo ว่าอย่าส่งอีเมลให้ตั้งรหัสผ่าน เพราะบัญชีนี้ไม่มีรหัสผ่านให้ใครตั้ง
- `gfield` เลือกชื่อช่องกลุ่มตามรุ่น Odoo 20 ใช้ `group_ids` รุ่นก่อนใช้ `groups_id` โค้ดตรวจจาก `Users._fields` แทนการเดา เหมือนที่ `_storable` ตรวจ `is_storable` และเป็นบทเรียนข้อหนึ่งของบทที่ 17 ว่าชื่อช่องเปลี่ยนข้ามรุ่น
- `arra` ค้นหาบัญชีที่มีอยู่ด้วยอีเมลใหม่หรืออีเมลเก่า `ai.agent@phonebooth.demo` ซึ่งเป็นชื่อที่ seed รุ่นก่อนเคยสร้างไว้ ผลคือถ้ามีบัญชีเก่า มันถูกเปลี่ยนชื่อ ไม่ถูกสร้างซ้ำ ตรงกับกฎ "Nothing is Deleted" ของเรา
- `(4, id)` เป็นคำสั่งของ Odoo ว่า "เพิ่มความสัมพันธ์นี้เข้าไป" โดยไม่แตะอันเดิม บัญชีได้ห้ากลุ่ม ผู้ใช้ภายใน พนักงานขาย ผู้ใช้สต๊อก ผู้ใช้ซื้อ และกลุ่มป้าย `group_arra_oracle` ของเรา
- ถ้ามีบัญชีอยู่แล้วก็ `write` ค่าทับ ถ้าไม่มีก็ `create`

ผลของห้ากลุ่มนี้คือ ARRA Oracle อ่านสต๊อก ขาย และซื้อได้ในขอบเขตของกลุ่มเหล่านั้น และสร้างใบเสนอราคาร่างได้ แต่ป้ายสุดท้ายทำให้รั้วกั้นขั้นยืนยัน ในฐานข้อมูลทดลองมีผู้ใช้ที่ใช้งานอยู่สี่บัญชี หนึ่งในนั้นคือ `arra.oracle@phonebooth.demo`

ไฟล์: cat-lab-ltd/addons/pb_ai_native/hooks.py

```python
def key_path(dbname):
    from odoo.tools import config
    return os.path.join(config["data_dir"], "arra-oracle.%s.key" % dbname)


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
```

ครึ่งหลังสร้างกุญแจให้บัญชีนี้ และเก็บเป็นไฟล์ในโฟลเดอร์ข้อมูลของ Odoo (`config["data_dir"]`) ในคอนเทนเนอร์ ค่าคงที่บนหัวไฟล์คือ `KEY_DAYS = 90` อายุของกุญแจ และ `RENEW_DAYS = 80` อายุของไฟล์ที่ถือว่าต้องออกใหม่ มีสี่จุดที่เป็นกฎโดยตรง

1. **ชื่อไฟล์มีชื่อฐานข้อมูลอยู่ด้วย** (`arra-oracle.catlab.key`) เพราะโฟลเดอร์ข้อมูลเป็นของทั้งเซิร์ฟเวอร์ ไม่ใช่ของฐานข้อมูลเดียว และแต่ละฐานข้อมูลมีบัญชี ARRA Oracle ของตัวเอง ฉบับแรกใช้ชื่อเดียว `arra-oracle.key` ตอนทดสอบติดตั้งบนฐานข้อมูลทิ้งได้ข้างๆ ฐานจริง เราเห็นว่าเซิร์ฟเวอร์ Odoo ตัวจริงเปิดการเชื่อมต่อเข้าฐานทดสอบด้วย เพราะตัวรันงานตามเวลาวนไปทุกฐานข้อมูลบนเครื่อง ถ้าไฟล์มีชื่อเดียว วันหนึ่งงานของฐานอื่นจะเขียนกุญแจของมันทับกุญแจของฐานจริง `_adopt_legacy_file` ย้ายไฟล์ชื่อเก่ามาเป็นชื่อใหม่ แต่ก็ต่อเมื่อกุญแจในไฟล์นั้นเข้าสู่ระบบของฐานนี้ได้จริงเท่านั้น
2. **ไฟล์อายุไม่ถึง 80 วันไม่ออกใหม่** การติดตั้งซ้ำหรืออัปเกรดจึงไม่ทำให้กุญแจเปลี่ยนโดยไม่ตั้งใจ ส่วนไฟล์ที่เก่ากว่านั้น งานรายวันใน `data/cron.xml` เรียกฟังก์ชันนี้แล้วออกกุญแจใหม่ให้ กุญแจเก่ายังใช้ได้จนครบ 90 วันของมันเอง โปรแกรมที่ถือกุญแจเก่าจึงมีเวลาสิบวันมาอ่านไฟล์ใหม่ ฉบับแรกไม่มีงานนี้ กุญแจจะหมดอายุในวันที่ 90 แล้วไม่มีใครออกใหม่
3. **เขียนไฟล์ชั่วคราวก่อน แล้วค่อย `os.replace`** `os.open(..., 0o600)` สร้างไฟล์ที่เจ้าของอ่านเขียนได้คนเดียวตั้งแต่วินาทีแรก ไม่มีช่วงที่คนอื่นอ่านได้แบบเขียนก่อนแล้วค่อย `chmod` ส่วน `os.replace` สลับไฟล์ในครั้งเดียว คนที่อ่านไฟล์อยู่จะได้กุญแจเก่าหรือกุญแจใหม่ ไม่มีวันได้ไฟล์ครึ่งๆ
4. **กุญแจมีวันหมดอายุเสมอ** ไม่มีกุญแจที่ใช้ได้ตลอดไป

`except Exception` ครอบทั้งก้อนและจดข้อผิดพลาดลงบันทึกของ Odoo แต่ไม่ให้การติดตั้งล้ม เหตุผลคือ module ควรติดตั้งเสร็จแม้สร้างไฟล์กุญแจไม่ได้ (เช่นโฟลเดอร์เขียนไม่ได้) คนดูแลเห็นข้อความใน log แล้วสร้างกุญแจเองได้ ตัวกุญแจจริงเราไม่ใส่ไว้ในหนังสือและไม่เก็บใน repo ตามกฎของเล่ม

## pb_shipping: เส้นทางพัสดุ

module นี้เล็กกว่ามาก 6 ไฟล์ 96 บรรทัด และมีหน้าที่เดียวคือเก็บ "พัสดุไปไหนมาบ้าง" ซึ่ง Odoo ไม่เก็บให้ `stock_delivery` ของ Odoo ให้ใบส่งของมีขนส่งกับเลขพัสดุ แต่ไม่มีประวัติหลังจากพัสดุออกจากร้าน

```text
pb_shipping/
  __manifest__.py
  __init__.py
  hooks.py              สร้างขนส่งตัวอย่าง 4 เจ้า
  models/shipment.py    ตาราง pb.shipment.event + ต่อเติม stock.picking
  security/ir.access.csv
```

ไฟล์: cat-lab-ltd/addons/pb_shipping/__manifest__.py

```python
    "depends": ["stock_delivery", "sale_stock", "purchase_stock"],
    "data": ["security/ir.access.csv"],
    "post_init_hook": "post_init",
```

เรายกมาแค่สามบรรทัดที่ต่างจากตัวแรก `depends` ต้องมี `stock_delivery` เพราะเรา `_inherit` ใบส่งของและใช้ช่องขนส่งกับเลขพัสดุของ module นี้ ส่วน `sale_stock` กับ `purchase_stock` ให้ใบส่งของเกิดจากการขายและการซื้อ ไม่มีไฟล์ XML ของกลุ่ม เพราะ module นี้ใช้กลุ่มที่ Odoo มีอยู่แล้ว

### hooks.py: ขนส่งตัวอย่าง

ไฟล์: cat-lab-ltd/addons/pb_shipping/hooks.py

```python
CARRIERS = [
    ("Kerry Express", 45.0),
    ("Flash Express", 40.0),
    ("ไปรษณีย์ไทย EMS", 50.0),
    ("รถร้านส่งเอง", 0.0),
]


def post_init(env):
    Carrier = env["delivery.carrier"].sudo()
    for name, price in CARRIERS:
        if Carrier.search([("name", "=", name)], limit=1):
            continue
        service = env["product.product"].sudo().create({
            "name": "ค่าส่ง %s" % name, "type": "service", "sale_ok": False, "purchase_ok": False,
            "list_price": price, "default_code": "SHIP-%s" % name.split()[0].upper()[:8],
        })
        Carrier.create({"name": name, "delivery_type": "fixed", "fixed_price": price, "product_id": service.id})
```

ในตัวอย่างนี้ขนส่งทั้งสี่เป็น "ราคาคงที่" (`delivery_type: fixed`) ไม่ได้ต่อ API ของขนส่งจริงเลย เลขพัสดุถูกพิมพ์เข้าไปโดยคน ข้อความใน docstring บอกไว้ตรงๆ ว่า `Fixed price, no carrier API account` ราคาในตัวอย่างเป็นของสมมติ

การอ่านทีละบรรทัด

- `if Carrier.search(...): continue` ป้องกันการสร้างซ้ำ ถ้าชื่อนี้มีแล้วก็ข้าม ทำให้ติดตั้งซ้ำได้โดยไม่มีขนส่งซ้ำสองแถว
- Odoo กำหนดให้ขนส่งต้องมีสินค้าบริการหนึ่งตัว (`product_id`) ไว้ใช้คิดค่าส่งในใบสั่งขาย เราจึงสร้างสินค้าชนิด `service` ชื่อ "ค่าส่ง ..." ให้ทีละเจ้า โดย `sale_ok` กับ `purchase_ok` เป็นเท็จ เพื่อไม่ให้ไปโผล่ในรายการสินค้าที่พนักงานเลือกขาย
- `default_code` ของสินค้าเป็นรหัสที่ประกอบจากชื่อ `name.split()[0]` เอาคำแรกของชื่อ (เช่น `Kerry`) `.upper()` ทำเป็นตัวใหญ่ และ `[:8]` ตัดไว้แปดตัวอักษร ได้เป็น `SHIP-KERRY` กับ `SHIP-FLASH` สำหรับชื่อภาษาไทย คำแรกคือ "ไปรษณีย์ไทย" ที่ถูกตัดที่แปดตัวอักษร

### models/shipment.py: ตารางเส้นทางพัสดุ

ไฟล์: cat-lab-ltd/addons/pb_shipping/models/shipment.py

```python
STATUS = [
    ("handed_over", "ส่งมอบให้ขนส่งแล้ว"),
    ("in_transit", "ระหว่างทาง"),
    ("out_for_delivery", "กำลังนำส่ง"),
    ("delivered", "ส่งถึงแล้ว"),
    ("failed", "ส่งไม่สำเร็จ"),
    ("returned", "ตีกลับ"),
]


class PbShipmentEvent(models.Model):
    _name = "pb.shipment.event"
    _description = "Parcel trail event"
    _order = "at desc, id desc"

    picking_id = fields.Many2one("stock.picking", required=True, ondelete="cascade", index=True)
    at = fields.Datetime(required=True, default=fields.Datetime.now)
    status = fields.Selection(STATUS, required=True)
    location = fields.Char()
    note = fields.Char()
```

`STATUS` คือรายการคู่ (ค่าที่เก็บในฐานข้อมูล, ข้อความที่คนเห็น) หกสถานะ ค่าแรกเป็นภาษาอังกฤษสั้นๆ เก็บในตาราง ค่าหลังเป็นภาษาไทยแสดงบนหน้าจอ ตัวแอป (บทที่ 15) มีตารางแปลของตัวเองที่ใช้ค่าชุดเดียวกัน ถ้าจะเพิ่มสถานะ ต้องแก้สองที่

ตาราง `pb.shipment.event` หนึ่งแถวคือหนึ่งจุดบนเส้นทาง

- `picking_id` ชี้ไปที่ใบส่งของ (`stock.picking`) `required=True` คือแถวหนึ่งต้องมีใบส่งของเสมอ `ondelete="cascade"` คือถ้าลบใบส่งของ เส้นทางของมันถูกลบตาม ไม่ทิ้งแถวกำพร้า
- `at` เวลาที่เกิดเหตุ เป็น `Datetime` ที่ Odoo เก็บเป็นเวลา UTC เสมอ ค่าเริ่มต้นคือตอนนี้ (`fields.Datetime.now` ไม่มีวงเล็บ คือส่งฟังก์ชันไปให้ Odoo เรียกเอง ณ ตอนสร้างแถว ถ้าใส่วงเล็บ ค่าจะถูกคำนวณครั้งเดียวตอนโหลดไฟล์)
- `status` เป็น `Selection` คือรายการตัวเลือกปิด `location` กับ `note` เป็นข้อความอิสระ ไม่บังคับ
- `_order = "at desc, id desc"` เรียงเหตุการณ์ใหม่ขึ้นก่อน และถ้าเวลาเท่ากันให้แถวที่สร้างทีหลังมาก่อน ซึ่งเป็นกติกาเดียวกับที่ใช้คำนวณสถานะปัจจุบันข้างล่าง

ในตารางจริงมี 7 แถว เป็นเส้นทางของใบส่งของสองใบ ใบส่งของเลข 1 มีห้าจุด ตั้งแต่ส่งมอบให้ขนส่ง ผ่านศูนย์คัดแยกกับศูนย์กระจายสินค้า ไปถึงออกนำส่งและส่งถึง สถานะปัจจุบันคือ `delivered` ส่วนใบส่งของเลข 3 มีสองจุดจากการทดสอบ จุดแรกเป็น `handed_over` ที่มีหมายเหตุขนส่งกับเลขพัสดุในรูปแบบเดียวกับที่ `_action_done` ลงให้ จุดที่สองเป็น `in_transit` สถานะปัจจุบันคือ `in_transit`

ไฟล์: cat-lab-ltd/addons/pb_shipping/models/shipment.py

```python
class StockPicking(models.Model):
    _inherit = "stock.picking"

    pb_event_ids = fields.One2many("pb.shipment.event", "picking_id", string="Parcel trail")
    pb_status = fields.Selection(
        [("waiting", "รอส่ง")] + STATUS, compute="_compute_pb_status", store=True, string="Parcel status")
    pb_delivered_at = fields.Datetime(compute="_compute_pb_status", store=True, string="Delivered at")
```

ส่วนนี้เพิ่มสามช่องให้ใบส่งของเดิม คำนำหน้า `pb_` ทำให้ช่องของเราไม่ชนกับช่องของ Odoo หรือของ module อื่น `pb_event_ids` เป็น `One2many` คือด้านกลับของ `picking_id` ใบส่งของหนึ่งใบเห็นเหตุการณ์ทั้งหมดของมัน

`pb_status` กับ `pb_delivered_at` เป็นช่องที่ "คำนวณและเก็บ" (`compute=...` กับ `store=True`) เหมือนช่องสูตรในสเปรดชีตที่บันทึกผลลง เก็บไว้เพื่อให้ค้นหาและเรียงได้เร็ว หน้า "ส่งของ" ของแอปขอสองช่องนี้ตรงๆ ในรายการ (`pb_status`, `pb_delivered_at` อยู่ใน `PICK_FIELDS` ของ `app.js`) ถ้าไม่เก็บ Odoo ต้องคำนวณใหม่ทุกครั้งที่ขอ และค้นด้วยช่องเหล่านี้ไม่ได้ ตัวเลือกของ `pb_status` คือ `waiting` ("รอส่ง") ต่อด้วย `STATUS` ทั้งหก

ไฟล์: cat-lab-ltd/addons/pb_shipping/models/shipment.py

```python
    @api.depends("state", "pb_event_ids.status", "pb_event_ids.at")
    def _compute_pb_status(self):
        for p in self:
            last = p.pb_event_ids.sorted(lambda e: (e.at, e.id))[-1:] if p.pb_event_ids else p.pb_event_ids
            p.pb_status = last.status if last else "waiting"
            done = p.pb_event_ids.filtered(lambda e: e.status == "delivered")
            p.pb_delivered_at = max(done.mapped("at")) if done else False
```

`@api.depends(...)` บอก Odoo ว่าผลคำนวณนี้ขึ้นกับช่องไหนบ้าง `state` ของใบส่งของ และ `status` กับ `at` ของทุกเหตุการณ์ เมื่อช่องใดช่องหนึ่งเปลี่ยน Odoo เรียกฟังก์ชันนี้ใหม่เอง และเขียนผลลงฐานข้อมูล เราไม่ต้องสั่ง

ตัวฟังก์ชันวนทีละใบ (`self` อาจมีหลายใบ) แล้วทำสองอย่าง

1. หาเหตุการณ์ล่าสุด `sorted(lambda e: (e.at, e.id))` เรียงตามเวลาแล้วตามเลขแถว ให้แถวใหม่กว่าที่เวลาเท่ากันอยู่ท้าย `[-1:]` เอาตัวสุดท้ายเป็นชุดที่มีตัวเดียว (หรือว่าง) ซึ่งต่างจาก `[-1]` ที่จะพังถ้าไม่มีเหตุการณ์เลย สถานะคือ `last.status` ถ้าไม่มีเหตุการณ์เลยก็เป็น `waiting`
2. หาเวลาที่ส่งถึง กรองเฉพาะเหตุการณ์ `delivered` แล้วเอาเวลามากที่สุด ถ้าไม่มีก็เป็น `False`

กฎ "แถวล่าสุดคือสถานะปัจจุบัน" จึงอยู่ในที่เดียว ไม่มีใครต้องจำว่าต้องอัปเดตสถานะเองทุกครั้งที่เพิ่มจุด

ไฟล์: cat-lab-ltd/addons/pb_shipping/models/shipment.py

```python
    def _action_done(self):
        res = super()._action_done()
        for p in self.filtered(lambda p: p.picking_type_code == "outgoing" and not p.pb_event_ids):
            p.env["pb.shipment.event"].create({
                # to the minute, like a time a person types: a scan entered later for the same
                # minute then sorts after this one (ties go to the newer row)
                "picking_id": p.id, "status": "handed_over",
                "at": fields.Datetime.now().replace(second=0, microsecond=0),
                "location": p.picking_type_id.warehouse_id.name or p.company_id.name,
                "note": ("%s %s" % (p.carrier_id.name or "", p.carrier_tracking_ref or "")).strip() or False,
            })
        return res
```

`_action_done` คือเมธอดภายในที่ Odoo เรียกตอนใบส่งของเสร็จสมบูรณ์ (หลังปุ่มยืนยันการส่งทำงาน) เราเกาะที่เมธอดนี้ ไม่ได้เกาะที่ปุ่ม `button_validate` ผลคือจับได้ทุกทางที่ใบส่งของถูกทำให้เสร็จ ไม่ว่าจะกดจากแอป จาก Odoo หรือจากโค้ดอื่น ถ้า `super()._action_done()` ล้มเหลว บรรทัดถัดไปไม่ถูกรัน

เงื่อนไข `filtered(...)` เลือกเฉพาะใบ **ขาออก** (`outgoing`) ที่ **ยังไม่มีเหตุการณ์เลย** ข้อหลังกันการลงจุดแรกซ้ำถ้าเมธอดถูกเรียกอีกครั้ง ส่วนข้อแรกกันไม่ให้ใบรับของจากผู้ขายถูกนับเป็นพัสดุที่เราส่ง แถวแรกที่ลงให้มีสถานะ `handed_over` สถานที่คือชื่อคลัง (หรือชื่อบริษัทถ้าไม่มีคลัง) และหมายเหตุคือชื่อขนส่งต่อด้วยเลขพัสดุ ซึ่งเราเห็นในข้อมูลจริงว่า `Kerry Express DEMO-KEX-0001` ซึ่งเป็นเลขสมมติ

คอมเมนต์ในโค้ดอธิบายบรรทัด `replace(second=0, microsecond=0)` ว่า ปัดเวลาลงเป็นนาทีเต็ม เหมือนเวลาที่คนพิมพ์ในแอป เพราะช่องเวลาของแอปมีความละเอียดระดับนาที ถ้าจุดแรกมีวินาที มันจะเรียงหลังจุดที่คนลงไว้ในนาทีเดียวกัน ทั้งที่เกิดก่อน การปัดทำให้เวลาเท่ากัน แล้วกฎ "เท่ากันให้แถวใหม่กว่าอยู่หลัง" ตัดสินแทน ในข้อมูลจริง แถวหมายเลข 6 กับ 7 มีเวลาเท่ากันที่ 15:15:00 (เวลา UTC ตามที่ฐานข้อมูลเก็บ) และแถวที่ 7 (`in_transit`) ซึ่งสร้างทีหลังเป็นสถานะปัจจุบัน

ไฟล์: cat-lab-ltd/addons/pb_shipping/security/ir.access.csv

```text
id,name,model_id,group_id/id,operation,domain
access_pb_shipment_event_user,pb.shipment.event read,pb.shipment.event,base.group_user,r,
access_pb_shipment_event_stock,pb.shipment.event write,pb.shipment.event,stock.group_stock_user,cru,
```

สิทธิ์สองบรรทัด ผู้ใช้ภายในทุกคนอ่านได้ (`r`) และผู้ใช้สต๊อก (`stock.group_stock_user`) สร้าง อ่าน แก้ไขได้ (`cru`) แต่ไม่มีตัวอักษรของการลบ จึงลบเหตุการณ์ผ่านกฎสิทธิ์ไม่ได้ ตรงกับหลัก "ไม่ลบ" ถ้าพนักงานลงผิดจุด ให้ลงจุดใหม่ที่แก้ไว้ แล้วจุดใหม่กลายเป็นสถานะปัจจุบัน

## สิ่งที่ทิ้งไว้เป็นกฎ

อ่านครบสองโฟลเดอร์แล้ว มีกฎที่เก็บไปใช้กับ module ของ Odoo ตัวอื่นได้

- **ต่อเติม ไม่แก้ของเดิม** ทุกอย่างที่ทำกับ model ของ Odoo ใช้ `_inherit` กับ `super()` ไม่มีไฟล์ของ Odoo ถูกแก้ ติดตั้งหรือถอด module แล้ว Odoo เดิมไม่เสีย
- **วางรั้วที่เมธอดของ model** ไม่ใช่ที่ประตู เพราะประตูมีหลายบาน และรั้วที่เมธอดกั้นได้ทุกทาง
- **เก็บเฉพาะ hash ของรหัส และให้ใช้ได้ครั้งเดียว** รหัสชั่วคราวของ OAuth ถูกลบก่อนตรวจขั้นถัดไปเสมอ
- **เครื่องมืออ่านรันใน savepoint ที่ย้อนกลับทุกครั้ง** ต่อให้มีโค้ดเผลอเขียน ก็ไม่ติดลงฐานข้อมูล
- **ทุกการเรียกมีแถวบันทึก ทั้งสำเร็จและถูกปฏิเสธ** และตารางนั้นอ่านได้อย่างเดียว
- **ช่องที่คำนวณจากแถวลูก ให้ `store=True` พร้อม `@api.depends`** เพื่อให้ค้นและเรียงได้ โดยไม่ต้องมีใครจำว่าต้องอัปเดต
- **ตรวจความต่างของรุ่นที่ข้อมูลของ Odoo เอง** (`_fields`) ไม่ใช่เดาจากเลขรุ่น
- **ข้อจำกัดที่ต้องบอกตรงๆ** กุญแจ OAuth เป็นของคนที่กดอนุญาต จึงยังไม่มีรั้วที่แยก AI ออกจากคนในกรณีนั้น แบบที่ออกแบบไว้อยู่ในบทที่ 19 ยังไม่ได้ทำ ส่วนรั้วมีชุดทดสอบ 12 เคสแล้ว (บทที่ 12)

บทต่อไปเราย้ายจากฝั่งเซิร์ฟเวอร์ไปดูฝั่งหน้าจอ คือโค้ด JavaScript ของแอปที่เรียก module เหล่านี้ผ่าน Odoo
