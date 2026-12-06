# ARRA Oracle ต่อเข้า Odoo ผ่าน MCP

ภาค 2 ของหนังสือเป็นงานประจำวันที่คนทำ ภาค 3 นี้เป็นงานที่ AI ทำในร้านเดียวกัน เราจะดูว่า AI ต่อเข้ามาใน Odoo ได้ยังไง ทำอะไรได้บ้าง และทิ้งร่องรอยอะไรไว้ AI ในร้านตัวอย่างชื่อ **ARRA Oracle** ทำงานผ่านประตูที่เราเขียนเองใน module ชื่อ `pb_ai_native` ประตูนี้อยู่ใน Odoo ตัวเดียวกับที่เก็บใบแจ้งหนี้ ไม่มีเซิร์ฟเวอร์ตัวที่สองมาคั่นกลาง

บทนี้ตอบห้าคำถาม MCP คืออะไร บัญชีของ AI เป็นยังไง ต่อเข้ามาด้วย OAuth 2.1 กับ PKCE ทีละขั้นยังไง AI เรียกเครื่องมืออะไรได้ และบันทึกการเรียกในฐานข้อมูลจริงหน้าตาเป็นยังไง ท้ายบทมีวิธีลองต่อจากโปรแกรมของเราเอง เรื่องรั้วที่กั้นไม่ให้ AI ยืนยันงานเอง แยกไว้ในบทที่ 12 และโค้ดทีละไฟล์อยู่ในบทที่ 14

## MCP คืออะไร

MCP ย่อมาจาก Model Context Protocol เป็นภาษากลางที่โปรแกรม AI ใช้เรียกเครื่องมือของระบบอื่น เปรียบกับปลั๊กไฟ ถ้าเครื่องใช้ไฟฟ้าทุกยี่ห้อใช้หัวปลั๊กแบบเดียวกัน เราก็เสียบเข้ากับเต้ารับตัวไหนก็ได้ MCP ทำให้ AI ยี่ห้อไหนก็ตามที่รู้จักภาษานี้เสียบเข้า Odoo ของเราได้ โดยเราไม่ต้องเขียนตัวต่อแยกให้ทุกยี่ห้อ

ในทางเทคนิค MCP ของเราเป็นแบบ stateless หนึ่งคำขอ HTTP แบบ POST ถือ JSON-RPC หนึ่งก้อน และได้คำตอบกลับหนึ่งก้อน ไม่มีการเปิดช่องค้างไว้ JSON-RPC คือรูปแบบข้อความที่บอกว่าจะเรียกเมธอดอะไร ด้วยพารามิเตอร์อะไร และตอบกลับด้วย `result` หรือ `error` ฝั่งเดียวกับที่แอปของเราคุยกับ Odoo ในบทอื่นๆ เมธอดของ MCP ที่เราตอบมีสี่ตัว

- `initialize` ทักทาย บอกเวอร์ชันของโปรโตคอลและชื่อเซิร์ฟเวอร์
- `ping` ถามว่ายังอยู่ไหม
- `tools/list` ขอรายการเครื่องมือ
- `tools/call` สั่งใช้เครื่องมือหนึ่งตัว

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
PROTOCOL = "2025-06-18"
SERVER = {"name": "phonebooth-odoo", "version": "20.0.1.0.0"}
```

และคำตอบของ `initialize` มีข้อความอธิบายตัวเองให้ AI อ่านด้วย

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
    if method == "initialize":
        return ok({"protocolVersion": params.get("protocolVersion") or PROTOCOL,
                   "capabilities": {"tools": {"listChanged": False}}, "serverInfo": SERVER,
                   "instructions": "Phone Booth Cider Bar demo ERP (made-up data). Read tools never write. "
                                   "draft_quotation makes drafts only; a person confirms."})
```

บรรทัด `instructions` สำคัญกว่าที่เห็น มันคือสิ่งแรกที่ AI อ่านเมื่อเข้ามา และบอกกติกาสามข้อ ข้อมูลเป็นของสมมติ เครื่องมืออ่านไม่เขียน และการร่างใบเสนอราคาเป็นร่างเท่านั้น ให้คนยืนยัน `capabilities` บอกว่าเรามีเฉพาะ `tools` ไม่มี resources หรือ prompts และ `listChanged` เป็น `False` เพราะรายการเครื่องมือไม่เปลี่ยนระหว่างทำงาน ถ้าไม่เข้าใจเมธอดไหน ฟังก์ชัน `handle` ตอบ error รหัส `-32601` คือ method not found

ข้อความที่ไม่มี `id` เป็นการแจ้งเตือน ไม่ต้องตอบ โค้ดจึงคืน `None` และฝั่ง controller ตอบ HTTP 202 ว่ารับแล้ว

## บัญชี ARRA Oracle ใน Odoo

ใน Odoo ผู้ใช้ทุกคนคือแถวใน model `res.users` AI ก็เหมือนกัน ARRA Oracle เป็นผู้ใช้คนหนึ่งชื่อ ARRA Oracle ล็อกอินด้วยอีเมลสมมติ `arra.oracle@phonebooth.demo` ในฐานข้อมูลทดลองมีผู้ใช้ที่ใช้งานอยู่สี่ราย

| login | ใช้ทำอะไร |
|---|---|
| admin | ผู้ดูแลระบบ |
| staff@phonebooth.demo | พนักงานหน้าร้าน |
| arra.oracle@phonebooth.demo | AI |
| demo@phonebooth.demo | บัญชีทดลองบนหน้าเข้าสู่ระบบ |

ทั้งสี่รายมี `share = false` คือเป็นผู้ใช้ภายในจริง ไม่ใช่บัญชีแชร์ นี่คือหัวใจของการออกแบบ **AI ไม่ได้มีระบบสิทธิ์ของตัวเอง** มันเป็นผู้ใช้ Odoo ธรรมดาที่ได้สิทธิ์เท่าที่กลุ่มของมันให้ ทุกกติกาเดิมของ Odoo ที่ใช้กับพนักงานจึงใช้กับ AI ด้วยโดยไม่ต้องเขียนใหม่

สิ่งเดียวที่เราเพิ่มคือกลุ่มใหม่หนึ่งกลุ่ม

ไฟล์: cat-lab-ltd/addons/pb_ai_native/security/groups.xml

```xml
<odoo>
    <!-- Marks an account as ARRA Oracle, the AI that works in this ERP. It grants nothing; models/ai_fence.py reads it. -->
    <record id="group_arra_oracle" model="res.groups">
        <field name="name">ARRA Oracle (drafts only)</field>
    </record>
</odoo>
```

กลุ่มใน Odoo (group) คือป้ายที่ติดกับผู้ใช้ เพื่อให้กฎต่างๆ ถามได้ว่า "คนนี้อยู่กลุ่มไหน" กลุ่มนี้ไม่ให้สิทธิ์อะไรเลย ดังคอมเมนต์ในไฟล์บอกไว้ มันเป็นแค่ป้ายที่รั้วในบทที่ 12 อ่าน ส่วนสิทธิ์จริงของ AI มาจากกลุ่มของ Odoo ที่ผู้ใช้อยู่ด้วย

ผู้ใช้คนนี้ถูกสร้างตอนติดตั้ง module ผ่าน `post_init_hook` ซึ่งเป็นฟังก์ชันที่ Odoo เรียกหนึ่งครั้งหลังติดตั้งเสร็จ

ไฟล์: cat-lab-ltd/addons/pb_ai_native/hooks.py

```python
    vals = {"name": "ARRA Oracle", "login": LOGIN,
            gfield: [(4, env.ref("base.group_user").id), (4, env.ref("sales_team.group_sale_salesman").id),
                     (4, env.ref("stock.group_stock_user").id), (4, env.ref("purchase.group_purchase_user").id),
                     (4, env.ref("pb_ai_native.group_arra_oracle").id)]}
    if arra:
        arra.write(vals)
    else:
        arra = Users.create(vals)
```

เลข `4` ในแต่ละคู่คือคำสั่งของ Odoo แปลว่า "เพิ่มลิงก์ไปยังรายการนี้" ห้ากลุ่มที่ใส่ให้ ARRA Oracle คือผู้ใช้ภายใน พนักงานขาย ผู้ใช้สต๊อก ผู้ใช้ฝ่ายซื้อ และกลุ่ม drafts only ของเราเอง ไม่มีกลุ่มบัญชี ไม่มีกลุ่มผู้ดูแล ถ้ามีผู้ใช้เก่าอยู่แล้ว (`arra` ไม่ว่าง) โค้ด `write` ทับ ไม่สร้างซ้ำ

ฟิลด์ที่เก็บกลุ่มมีชื่อต่างกันในแต่ละรุ่นของ Odoo ตัวแปร `gfield` จึงเลือกระหว่าง `group_ids` กับ `groups_id` ตามที่ model มีอยู่จริง

บัญชีนี้ไม่มีรหัสผ่านที่ใครรู้ มันเข้าด้วย API key เท่านั้น hook ออก key อายุ 90 วัน เขียนลงไฟล์ในโฟลเดอร์ข้อมูลของ Odoo ในคอนเทนเนอร์ ด้วยสิทธิ์อ่านได้เจ้าของเดียว และไม่พิมพ์ค่า key ออกที่ไหนอีก ในหนังสือเล่มนี้ก็ไม่แสดงค่านั้น

อีกไฟล์ที่เกี่ยวคือสิทธิ์อ่านบันทึกการเรียก

ไฟล์: cat-lab-ltd/addons/pb_ai_native/security/ir.access.csv

```
id,name,model_id,group_id/id,operation,domain
access_pb_mcp_call_user,pb.mcp.call read,pb.mcp.call,base.group_user,r,
```

บรรทัดเดียวนี้ให้ผู้ใช้ภายในทุกคน **อ่าน** model `pb.mcp.call` ได้ และไม่ให้สิทธิ์เขียน แก้ หรือลบ ทางเดียวที่แถวในบันทึกจะเกิดคือโค้ดฝั่งเซิร์ฟเวอร์ที่ทำงานแบบ `sudo` เราจะเห็นในหัวข้อบันทึกด้านล่าง

## OAuth 2.1 กับ PKCE ทีละขั้น

บัญชี ARRA Oracle ใช้ key ที่ออกตอนติดตั้ง แต่ถ้าเป็นโปรแกรมอื่นอย่าง Claude Code หรือแอปที่พนักงานใช้ล่ะ จะให้พนักงานคัดลอก key ไปวางเองก็เสี่ยง วิธีที่โปรแกรม MCP ส่วนใหญ่ใช้คือ OAuth 2.1 ซึ่งเป็นมาตรฐานของการ "ให้โปรแกรมหนึ่งทำงานแทนเราในอีกระบบ โดยไม่ต้องบอกรหัสผ่าน" เราเขียนส่วนนี้ไว้ใน `controllers/mcp.py` ตามลำดับต่อไปนี้

![การ์ด: AI ต่อเข้า Odoo ยังไง](images/G11b-oauth-flow.png)

การ์ดนี้สรุปสามช่วงใหญ่ ลงทะเบียนโปรแกรม คนกดอนุญาต และแลก token ด้วย PKCE ข้างล่างคือรายละเอียดของแต่ละขั้น และทุกช่วงมีแถวในบันทึกของ Odoo

### ขั้นที่ 1 ถูกปฏิเสธพร้อมคำใบ้

โปรแกรมยิง `POST` ไปที่ประตู MCP โดยไม่มี token Odoo ตอบ 401 พร้อมหัวข้อ `WWW-Authenticate` ที่ชี้ว่าให้ไปอ่านเอกสารประตูที่ไหน

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
        if not uid:
            challenge = 'Bearer resource_metadata="%s/.well-known/oauth-protected-resource"' % _base()
            return _json({"jsonrpc": "2.0", "id": None, "error": {"code": -32001, "message": "sign in first (OAuth)"}},
                         401, {"WWW-Authenticate": challenge})
```

`_base()` คือที่อยู่ฐานของเซิร์ฟเวอร์ที่เรียกเข้ามา ฟังก์ชันอ่านจากคำขอเอง จึงไม่ต้องตั้งค่าที่อยู่ไว้ในโค้ด และในหนังสือเล่มนี้เราไม่เขียนที่อยู่ของเครื่องทดลอง ถ้า token ผิดหรือหมดอายุ จะเจอคำตอบนี้เหมือนกัน

### ขั้นที่ 2 ค้นหาประตู

โปรแกรมอ่านเอกสารสองใบที่ Odoo เปิดให้ ไม่ต้องล็อกอิน ใบแรก `oauth-protected-resource` บอกว่าทรัพยากรคืออะไรและใครออก token ให้ ใบที่สอง `oauth-authorization-server` บอกที่อยู่ของขั้นตอนต่อไปทั้งสาม

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
        return _json({"issuer": b, "authorization_endpoint": b + "/oauth/authorize",
                      "token_endpoint": b + "/oauth/token", "registration_endpoint": b + "/oauth/register",
                      "response_types_supported": ["code"], "grant_types_supported": ["authorization_code"],
                      "code_challenge_methods_supported": ["S256"],
                      "token_endpoint_auth_methods_supported": ["none"], "scopes_supported": ["mcp"]})
```

แต่ละคีย์บอกข้อตกลงหนึ่งข้อ `response_types_supported` มีแค่ `code` คือรับเฉพาะการแลก code เป็น token `code_challenge_methods_supported` มีแค่ `S256` คือต้องใช้ PKCE แบบแฮชเท่านั้น ไม่รับแบบส่งตัวอักษรตรงๆ และ `token_endpoint_auth_methods_supported` เป็น `none` เพราะโปรแกรมที่ต่อเข้ามาเป็น public client ที่เก็บความลับของตัวเองไม่ได้ เช่นโปรแกรมบนเครื่องของพนักงาน ความปลอดภัยทั้งหมดจึงพึ่ง PKCE

### ขั้นที่ 3 ลงทะเบียนโปรแกรม

โปรแกรมส่งชื่อกับรายการ redirect URI มาที่ `/oauth/register` redirect URI คือที่อยู่ที่ Odoo จะส่งผู้ใช้กลับไปหลังกดอนุญาต กติกาของเราคือต้องเป็น https หรือที่อยู่ในเครื่องของคนเรียกเอง (loopback) เท่านั้น เพราะ code จะเดินทางไปกับที่อยู่นั้น โค้ดตรวจทุก URI ที่ส่งมา ถ้ามีอันไหนไม่ขึ้นต้นด้วย https และไม่ใช่ที่อยู่ในเครื่อง จะตอบ 400 ด้วยข้อความด้านล่าง ถ้ายอมให้ชี้ไปเว็บอะไรก็ได้ ใครก็ลงทะเบียนเพื่อรับ code ของคนอื่นได้

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
            return _json({"error": "invalid_redirect_uri",
                          "error_description": "redirect_uris must be https or a loopback address"}, 400)
```

ถ้าผ่าน Odoo สร้าง client id แบบสุ่มที่ขึ้นต้นด้วยคำนำหน้าคงที่ เก็บลงตาราง `pb.oauth.client` พร้อมชื่อและรายการ URI แล้วตอบกลับด้วยรหัส 201 และจดบันทึกหนึ่งแถว ค่า client id ไม่ใช่ความลับในตัวมันเอง แต่เราไม่พิมพ์ลงหนังสือเล่มนี้ เพราะเป็นตัวระบุของโปรแกรมแต่ละตัวในฐานข้อมูลทดลอง

### ขั้นที่ 4 คนล็อกอินและกดอนุญาต

โปรแกรมเปิดเบราว์เซอร์ไปที่ `/oauth/authorize` พร้อม `code_challenge` ซึ่งเป็นแฮชของความลับที่โปรแกรมสร้างและเก็บไว้เอง ฟังก์ชัน `authorize` ตรวจตามลำดับ client ต้องมีจริงและ redirect URI ต้องตรงกับที่ลงทะเบียน ต้องเป็น `response_type=code` และ `code_challenge_method=S256` และต้องมี challenge มาด้วย ขาดข้อใดตอบ 400 ทันที จากนั้นถ้ายังไม่ได้ล็อกอิน Odoo ส่งไปหน้าล็อกอินของตัวเอง แล้วเด้งกลับมาที่เดิม

หลังล็อกอิน คนจะเห็นหน้าขออนุญาตเป็นภาษาไทย บอกว่าแอปนี้จะได้กุญแจ API ในชื่อใคร ที่บริษัทไหน และพูดตรงๆ ว่ากุญแจนี้ใช้กับ Odoo ได้ทุกส่วนเท่าที่บัญชีนี้ทำได้ ไม่ใช่แค่เครื่องมือ MCP มีเงื่อนไขให้อ่านสี่ข้อ กุญแจจะถูกส่งไปที่เครื่องไหน (อ่านจากที่อยู่ที่จะส่งกลับ ไม่ใช่ชื่อที่โปรแกรมตั้งเอง) สิทธิ์หมดอายุใน 30 วัน ถอนสิทธิ์ได้ในค่ากำหนดของฉัน หมวดความปลอดภัยของบัญชี และทุกครั้งที่เรียกผ่าน MCP จะมีบันทึกให้ตรวจย้อนหลัง มีปุ่ม "อนุญาต" กับ "ไม่อนุญาต"

ถ้ากดอนุญาต Odoo สร้าง code แบบสุ่ม และเก็บ **แฮชของ code** ไม่ใช่ตัว code

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
            code = secrets.token_urlsafe(32)
            request.env["pb.oauth.code"].sudo().create({
                "code_hash": hashlib.sha256(code.encode()).hexdigest(), "client_id": kw["client_id"],
                "redirect_uri": redirect_uri, "user_id": user.id, "challenge": kw["code_challenge"],
                "expires_at": fields.Datetime.now() + timedelta(seconds=CODE_SECONDS)})
```

`CODE_SECONDS` มีค่า 300 คือ code มีชีวิตห้านาที เก็บแบบแฮชเพื่อว่าถ้าใครอ่านตาราง `pb.oauth.code` ได้ ก็ไม่ได้ code ที่ใช้งานได้ ตารางนี้ไม่มีกฎสิทธิ์ให้ใครเลย มีแต่โค้ดเซิร์ฟเวอร์ที่เข้าได้ ถ้ากดไม่อนุญาต Odoo จดบันทึกว่า "denied by user" และส่งผู้ใช้กลับพร้อมรหัส `access_denied`

### ขั้นที่ 5 แลก code เป็น token

โปรแกรมได้ code มาทาง redirect URI แล้วส่งไปที่ `/oauth/token` พร้อม `code_verifier` คือความลับตัวจริงที่เก็บไว้ตั้งแต่ขั้นที่ 4

PKCE (อ่านว่า พิก-ซี) คือกลไกที่ทำให้ code ที่ถูกดักไปใช้ไม่ได้ ลองนึกถึงตู้ฝากของ โปรแกรมเอากุญแจแม่กุญแจ (verifier) ไปซ่อนไว้ แล้วฝากรูปถ่ายของกุญแจ (challenge) ไว้กับ Odoo ตอนมารับของต้องเอากุญแจจริงมา Odoo ถ่ายรูปซ้ำแล้วเทียบกับรูปที่ฝากไว้ ถ้าใครแอบเอาใบรับของ (code) ไปก็ไม่มีกุญแจจริง รับของไม่ได้

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
        rec.unlink()  # one use only, whatever happens next
        if not data or data["client_id"] != kw.get("client_id") or data["redirect_uri"] != kw.get("redirect_uri"):
            return _json({"error": "invalid_grant"}, 400)
        verifier = kw.get("code_verifier") or ""
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        if not secrets.compare_digest(challenge, data["challenge"]):
            _audit_sys(data["uid"], "oauth/token", data["client_id"], None, False, "PKCE check failed")
            return _json({"error": "invalid_grant", "error_description": "PKCE check failed"}, 400)
```

อ่านทีละบรรทัด

- `rec.unlink()` ลบ code ทิ้งทันทีที่ค้นเจอ ก่อนตรวจอะไรทั้งนั้น ผลคือ code ใช้ได้ครั้งเดียว ต่อให้การตรวจข้างล่างล้มเหลว โปรแกรมที่ลองผิดก็ต้องเริ่มขอ code ใหม่ทั้งหมด
- `data["client_id"] != kw.get("client_id")` และ `redirect_uri` ต้องตรงกับที่ผูกไว้ตอนออก code มิฉะนั้นตอบ `invalid_grant`
- `challenge` คือรูปถ่ายซ้ำ แฮช SHA-256 ของ verifier แล้วเข้ารหัส base64 แบบที่ใช้ใน URL ได้ ตัดเครื่องหมาย `=` ท้ายออกตามมาตรฐาน
- `secrets.compare_digest` เทียบสองข้อความโดยใช้เวลาเท่ากันไม่ว่าจะต่างกันที่ตัวไหน กันการเดาจากความเร็วของคำตอบ
- ถ้าไม่ตรง จดบันทึกว่า `PKCE check failed` และตอบ 400

ถ้าทุกอย่างผ่าน Odoo ออก API key ใหม่ของ **คนที่กดอนุญาต** อายุ 30 วัน ตั้งชื่อตามโปรแกรม และส่งกลับเป็น `access_token`

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
        key = request.env["res.users.apikeys"].with_user(user).sudo(False)._generate(
            "rpc", "MCP OAuth: %s" % client["name"], expires)
        _audit_sys(user.id, "oauth/token", client["name"], None, True, ref="api key until %s" % expires.date())
        return _json({"access_token": key, "token_type": "Bearer", "expires_in": TOKEN_DAYS * 86400, "scope": "mcp"})
```

token จึงเป็นแค่ API key ธรรมดาของ Odoo ขอบเขต `rpc` ชื่อ "MCP OAuth: ชื่อโปรแกรม" ผลดีคือเจ้าของบัญชีเห็นและเพิกถอนได้เองในค่ากำหนดของฉัน โดยไม่ต้องมีหน้าจัดการ token ที่เราเขียนเพิ่ม

### ขั้นที่ 6 เรียกใช้ด้วย Bearer

จากนี้โปรแกรมส่งทุกคำขอพร้อมหัวข้อ `Authorization: Bearer` แล้วตามด้วย token ประตู MCP ตรวจ key ด้วยกลไกของ Odoo เอง แล้วสลับไปทำงานในนามผู้ใช้เจ้าของ key

ไฟล์: cat-lab-ltd/addons/pb_ai_native/controllers/mcp.py

```python
        if auth.lower().startswith("bearer "):
            uid = request.env["res.users.apikeys"].sudo()._check_credentials(scope="rpc", key=auth[7:].strip())
```

หลังบรรทัดนี้มีคำสั่ง `request.update_env(user=uid)` ทำให้ทุกคำค้นในคำขอนั้นผ่านกฎสิทธิ์ของผู้ใช้คนนั้น ไม่มีทางลัด

![การ์ด: บันทึกการเรียกในร้านตัวอย่าง](images/G11a-ten-rows.png)

การ์ดนี้เป็นตัวเลขจากตารางบันทึกจริง ซึ่งจะเล่าละเอียดในหัวข้อบันทึกการเรียก

## เครื่องมือที่ AI เรียกได้

ตอนนี้ประตูมีเครื่องมือห้าตัว นิยามอยู่ในตัวแปร `TOOLS` ของ `mcp_core.py` แต่ละรายการมีฟังก์ชัน คำอธิบายที่ AI อ่าน พารามิเตอร์ ฟิลด์ที่จำเป็น และธงว่า "เขียนหรือไม่"

| เครื่องมือ | ทำอะไร | พารามิเตอร์ | เขียนไหม |
|---|---|---|---|
| `stock_levels` | สต๊อกคงเหลือของสินค้าที่เก็บสต๊อก พร้อมจุดสั่งซื้อและระดับ ok low out | `product_code` ไม่บังคับ | ไม่ |
| `sales_summary` | จำนวนและยอดรวมใบสั่งขายแยกตามสถานะ | `date_from` `date_to` ไม่บังคับ | ไม่ |
| `order_lookup` | ใบสั่งขายหนึ่งใบ ใครสร้าง ส่งของหรือยัง รายการสินค้า | `name` บังคับ | ไม่ |
| `pending_approvals` | ใบเสนอราคาที่รอยืนยัน และใบสั่งซื้อที่รออนุมัติ | ไม่มี | ไม่ |
| `draft_quotation` | สร้างใบเสนอราคา **ร่าง** | `customer` `lines` บังคับ `note` ไม่บังคับ | ร่างอย่างเดียว |

คำอธิบายของเครื่องมือเขียนเป็นภาษาอังกฤษเพราะเป็นข้อความที่ AI อ่าน ไม่ใช่คนอ่าน และทุกเครื่องมือส่งคำอธิบายพร้อมหมายเหตุ `readOnlyHint` ให้โปรแกรมรู้ว่าเครื่องมือไหนไม่เขียน

### เครื่องมืออ่านถูกย้อนกลับเสมอ

เครื่องมือสี่ตัวแรกอ่านอย่างเดียว แต่เราไม่เชื่อว่าโค้ดจะไม่เผลอเขียน จึงรันทุกตัวใน savepoint แล้วย้อนกลับเสมอ savepoint คือจุดบันทึกชั่วคราวในฐานข้อมูล ย้อนกลับไปที่จุดนั้นแล้วเหมือนไม่เคยมีอะไรเปลี่ยน

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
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

กลเม็ดอยู่ที่ `raise _Rollback(data)` หลังอ่านเสร็จ โค้ดจงใจโยน exception พร้อมผลลัพธ์ติดไป ทำให้ `with env.cr.savepoint()` ย้อนกลับ แล้ว `except` ดึงผลออกมาใช้ ก่อนหน้านั้น `env.flush_all()` บังคับให้ Odoo ส่งการเปลี่ยนที่ค้างในหน่วยความจำลงฐานข้อมูลก่อน เพื่อให้ถ้ามีการเขียนจริงก็ถูกย้อนด้วย ท้ายสุด `env.invalidate_all()` ล้างแคช เพื่อไม่ให้ค่าที่ถูกย้อนค้างอยู่ ส่วนฝั่ง `writes` ใช้ savepoint ปกติ ถ้าสำเร็จก็ยืนยัน ถ้าพังก็ย้อน

ถ้าเกิดข้อผิดพลาด ฟังก์ชันไม่ตอบ error ของโปรโตคอล แต่ตอบผลปกติที่มีธง `isError` เป็นจริงและข้อความ `error: ...` เพราะ AI อ่านข้อความนั้นแล้วแก้คำขอเองได้ นี่คือการออกแบบ "ผลที่ล้มเหลวคือผลที่โมเดลอ่านได้"

### เครื่องมือเขียนตัวเดียว

`draft_quotation` ตรวจข้อมูลก่อนสร้างทุกข้อ ลูกค้าต้องมีจริงโดยใช้ชื่อตรงตัว สินค้าแต่ละรายการต้องมีรหัสที่รู้จัก จำนวนต้องมากกว่าศูนย์ และต้องมีอย่างน้อยหนึ่งบรรทัด

ไฟล์: cat-lab-ltd/addons/pb_ai_native/mcp_core.py

```python
    so = env["sale.order"].create({"partner_id": partner.id, "order_line": lines,
                                   "note": args.get("note") or False})
    so.message_post(body="Drafted through MCP by %s. A person confirms it." % env.user.name)
    return {"quotation": so.name, "state": so.state, "amount_total": so.amount_total,
            "next": "A person confirms it in the app (อนุมัติ) or in Odoo."}, "sale.order,%d (%s)" % (so.id, so.name)
```

หลังสร้าง ใบเสนอราคาอยู่ในสถานะ `draft` และเครื่องมือฝากข้อความลงช่องประวัติ (chatter) ของใบ ข้อความนี้คือที่มาของแถว "Drafted through MCP by ARRA Oracle" ที่เห็นในหน้าบันทึก ค่าที่ส่งกลับมีฟิลด์ `next` บอก AI ว่าขั้นถัดไปเป็นของคน ค่าสุดท้ายในทูเพิลคือ `record_ref` ข้อความ `sale.order,6 (S00006)` ที่จะถูกจดลงบันทึก

![การ์ด: เครื่องมืออ่านกับเครื่องมือเขียน](images/G11c-tools-read-write.png)

การ์ดนี้เทียบสองกลุ่มเครื่องมือ กลุ่มซ้ายย้อนกลับเสมอ กลุ่มขวามีตัวเดียวและทิ้งได้แค่ร่าง

## บันทึกการเรียก 10 แถวจริง

ทุกอย่างที่ผ่านประตู ทั้งการเรียกเครื่องมือ การลงทะเบียน การออก token และการถูกปฏิเสธ มีแถวใน model `pb.mcp.call` หนึ่งแถว

ไฟล์: cat-lab-ltd/addons/pb_ai_native/models/mcp_call.py

```python
    user_id = fields.Many2one("res.users", required=True, readonly=True, index=True)
    method = fields.Char(required=True, readonly=True)
    tool = fields.Char(readonly=True, index=True)
    arguments = fields.Text(readonly=True)
    ok = fields.Boolean(readonly=True)
    error = fields.Char(readonly=True)
    duration_ms = fields.Integer(readonly=True)
    record_ref = fields.Char(readonly=True, help="What a writing tool made, e.g. sale.order,42 (S00012)")
```

ทุกฟิลด์เป็น `readonly` ใครก็เปลี่ยนไม่ได้ผ่านหน้าจอ และอย่างที่เห็นในหัวข้อก่อนหน้า สิทธิ์ของผู้ใช้มีแค่อ่าน ตัวเขียนคือฟังก์ชัน `audit` ใน `mcp_core.py` ที่สร้างแถวด้วย `sudo()` ฟิลด์ `error` ตัดที่ 250 ตัวอักษร เพื่อไม่ให้ข้อความผิดพลาดยาวๆ ท่วมตาราง

ต่อไปคือ 10 แถวจริงจากฐานข้อมูลทดลอง เวลาในฐานข้อมูลเป็น UTC ตารางข้างล่างบวก 7 ชั่วโมงให้เป็นเวลาไทย เหมือนที่หน้า "บันทึก" ในแอปแสดง ค่าในคอลัมน์เครื่องมือของแถวที่ 7 เป็นรหัส client จึงเขียนแทนด้วยคำว่า client id

| ที่ | เวลา | method | เครื่องมือหรือเป้าหมาย | ผล | ms |
|---|---|---|---|---|---|
| 1 | 21:52:10 | `tools/list` | (ไม่มี) | สำเร็จ | 0 |
| 2 | 21:52:10 | `tools/call` | `stock_levels` | สำเร็จ | 15 |
| 3 | 21:52:10 | `tools/call` | `draft_quotation` | สำเร็จ ได้ใบ S00006 | 273 |
| 4 | 21:53:42 | `oauth/register` | OAuth test (erp oracle) | สำเร็จ | 0 |
| 5 | 21:55:32 | `oauth/register` | OAuth test (erp oracle) | สำเร็จ | 0 |
| 6 | 21:56:08 | `oauth/register` | OAuth test (erp oracle) | สำเร็จ | 0 |
| 7 | 21:56:09 | `oauth/token` | client id | **ล้มเหลว PKCE check failed** | 0 |
| 8 | 21:56:50 | `oauth/register` | OAuth test (erp oracle) | สำเร็จ | 0 |
| 9 | 21:56:50 | `oauth/token` | OAuth test (erp oracle) | สำเร็จ api key until 2027-01-05 | 0 |
| 10 | 21:56:51 | `tools/call` | `pending_approvals` | สำเร็จ | 9 |

![หน้าบันทึกของแอป](images/30-log.png)

ภาพนี้คือหน้า "บันทึก" ของแอป ส่วนบนคือ 10 แถวเดียวกันนี้เรียงใหม่สุดขึ้นก่อน ส่วนล่างคือประวัติใบขายและใบซื้อที่ดึงจาก chatter ของ Odoo ป้ายสีแดง ARRA Oracle บอกว่าแถวไหนเป็นงานของ AI

ลองอ่านเรื่องราวจากตาราง

**แถวที่ 1 ถึง 3 คือ ARRA Oracle ทำงานด้วย key ของตัวเอง** ขอรายการเครื่องมือ ดูสต๊อกสินค้ารหัสยีสต์ใช้ 15 มิลลิวินาที แล้วร่างใบเสนอราคาให้ร้านอาหารตัวอย่าง ใช้ 273 มิลลิวินาที ซึ่งนานกว่าเพราะต้องเขียนจริง ได้ใบ S00006 ยอด 3,638 บาท สถานะร่าง ตรงกับตารางใบสั่งขายที่ S00006 เป็น `draft` และไม่มีใครยืนยัน ในฐานข้อมูลมีใบร่างอยู่สองใบ คือ S00004 กับ S00006 ตรงกับเลข 2 บนเมนู อนุมัติ ของแอป

**แถวที่ 4 ถึง 9 คือการลองต่อด้วย OAuth** ชื่อโปรแกรมทดสอบคือ "OAuth test (erp oracle)" ลงทะเบียนสี่ครั้ง สองครั้งแรก (แถวที่ 4 และ 5) ไม่มีการขอ token ตามมาในบันทึก ครั้งที่สามตามด้วยการขอ token ที่ล้ม ซึ่งเป็นแถวเดียวที่ค่า `ok` เป็นเท็จจากสิบแถว ครั้งที่สี่ตามด้วยการขอ token ที่สำเร็จ

**แถวที่ 7 คือรั้วทำงานจริง** ข้อความ error คือ `PKCE check failed` เกิดเมื่อ verifier ที่ส่งมาแฮชแล้วไม่ตรงกับ challenge ที่ฝากไว้ตอนขอ code มันเกิดหนึ่งวินาทีหลังการลงทะเบียนครั้งที่สาม ผลคือ verifier ผิดถูกปฏิเสธจริง คอลัมน์เครื่องมือของแถวนี้เก็บ client id ตามโค้ด `_audit_sys(data["uid"], "oauth/token", data["client_id"], ...)` ในขณะที่แถวสำเร็จเก็บชื่อโปรแกรม

**แถวที่ 8 ถึง 9 คือรอบที่สำเร็จ** ลงทะเบียนใหม่ แล้วแลก code ได้ key อายุถึง 5 มกราคม 2027 ซึ่งเป็นวันที่ 30 นับจากวันที่ 6 ธันวาคม 2026 ตรงกับ `TOKEN_DAYS = 30` ในโค้ด

**แถวที่ 10 คือการใช้ token** เรียก `pending_approvals` ใช้ 9 มิลลิวินาที

มีข้อสังเกตหนึ่งข้อที่ต้องบอกตรงๆ ในหน้าบันทึกของแอป แถวที่ 7 9 และ 10 ไม่ได้เป็นของ ARRA Oracle แต่แสดงเป็น "บัญชีทดลอง" เพราะ OAuth ออก key ให้ **บัญชีของคนที่กดอนุญาต** ซึ่งตอนทดสอบเป็นบัญชีทดลอง ส่วนแถวลงทะเบียน (แถวที่ 4 5 6 และ 8) แสดงเป็น OdooBot เพราะตอนลงทะเบียนยังไม่มีผู้ใช้คนไหนเข้าสู่ระบบ โค้ดจึงใช้ผู้ใช้ระบบแทน นี่หมายความว่าวันนี้ AI ที่ต่อด้วย OAuth ทำงานในนามคนนั้นเต็มสิทธิ์ของคนนั้น รวมถึงข้ามรั้วบางข้อได้ ถ้าคนนั้นมีสิทธิ์ยืนยัน และบันทึกไม่ได้จดว่า AI ทำแทนใคร ข้อนี้เป็นช่องที่ยังเปิดอยู่ แบบ "Oracle หนึ่งตัวต่อคนหนึ่งคน" ที่ออกแบบไว้เพื่อปิดช่องนี้ยังไม่ได้ทำ จะเล่าในบทที่ 19

การตรวจของวันนั้นยังมีอีกข้อที่ไม่อยู่ในสิบแถว คือเมื่อใช้ key ของ ARRA Oracle เรียกยืนยันใบขายผ่านอีกประตูหนึ่ง Odoo ตอบปฏิเสธว่า "ARRA Oracle can only prepare drafts. Confirming a sale needs a person" เรื่องนี้อยู่ในบทที่ 12

## ลองต่อจากโปรแกรมของเรา

ถ้ามีเครื่องทดลองของตัวเอง ลองต่อได้ตามลำดับนี้ ตัวแปร `MCP_URL` ในตัวอย่างคือที่อยู่ประตู MCP ของเครื่องทดลอง ลงท้ายด้วย `/mcp` ซึ่งเราไม่เขียนไว้ในหนังสือ

**ขั้นที่ 1 ดูว่าประตูปิดอยู่จริง**

```bash
curl -s -i -X POST "$MCP_URL" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

- `-s` ปิดแถบความคืบหน้า `-i` แสดงหัวข้อ HTTP ที่ตอบกลับ `-X POST` ระบุว่าส่งแบบ POST
- `-H` ใส่หัวข้อบอกว่าส่ง JSON `-d` คือเนื้อหา มี `id` เพราะไม่มี id จะเป็นการแจ้งเตือนที่ไม่มีคำตอบ
- สิ่งที่ควรเห็นตามโค้ดคือ 401 กับหัวข้อ `WWW-Authenticate: Bearer resource_metadata=...` และเนื้อหา `sign in first (OAuth)` ถ้าได้ 200 โดยไม่มี token แปลว่าประตูเปิด ต้องหยุดตรวจทันที

**ขั้นที่ 2 เพิ่มเข้าโปรแกรม MCP**

```bash
claude mcp add --transport http phonebooth "$MCP_URL"
```

`--transport http` บอกว่าคุยผ่าน HTTP ปกติ ไม่ใช่โปรแกรมในเครื่อง `phonebooth` คือชื่อที่เราตั้งให้เรียก จากนั้นในโปรแกรมพิมพ์ `/mcp` เลือกรายการนี้ แล้วเลือกเข้าสู่ระบบ ระบบจะเปิดเบราว์เซอร์ให้ล็อกอินด้วยบัญชี Odoo และกดอนุญาต

**ขั้นที่ 3 ตรวจผลในหน้าบันทึก**

หลังกดอนุญาต เปิดหน้า "บันทึก" ในแอป ควรเห็นแถวลงทะเบียนและแถว token ขึ้นด้านบน ถ้าเห็นแถวสีส้ม "ถูกปฏิเสธ" ให้อ่านข้อความใต้ป้ายก่อน ซึ่งบอกสาเหตุตรงๆ เช่น `PKCE check failed` หรือ `denied by user`

ข้อควรระวังที่เจอในการตั้งค่า คือเซิร์ฟเวอร์ของเครื่องทดลองรับการเข้าถึงแบบไม่เข้ารหัสในวงปิด โปรแกรม MCP บางตัวไม่ยอมทำ OAuth กับที่อยู่แบบนั้นและต้องการ https ถ้าเจอ ต้องมีทางเข้าแบบ https มาคั่นหน้าเครื่องทดลองก่อน ไม่ควรแก้โค้ดของเราให้ผ่อนกฎ

**ขั้นที่ 4 ลองให้ AI ทำงาน**

ลองสั่งในภาษาธรรมดา เช่น "ขอดูสต๊อกยีสต์หน่อย" AI จะเลือก `stock_levels` เอง ส่ง `product_code` ให้ถูก และสรุปผลให้อ่าน ต่อด้วย "ร่างใบเสนอราคาให้ร้านอาหารตัวอย่าง" แล้วเปิดแอปไปหน้าอนุมัติ ควรเห็นใบร่างใหม่พร้อมป้าย ARRA Oracle หรือชื่อบัญชีที่ใช้ต่อ กับบรรทัดในหน้าบันทึกที่ระบุ `draft_quotation` และเวลาที่ใช้

![การ์ด: ภาพรวมการต่อ AI เข้า Odoo](images/H13-ai-connect.png)

การ์ดสุดท้ายนี้สรุปทั้งบทในสามขั้น คนกดอนุญาต AI เรียกผ่าน MCP และ Odoo จดทุกครั้ง

## สิ่งที่บทนี้ทิ้งไว้เป็นกฎ

- AI คือผู้ใช้ Odoo ธรรมดาที่ติดป้ายกลุ่ม สิทธิ์ทั้งหมดผ่านกลไกเดิมของ Odoo ไม่มีระบบสิทธิ์สองชั้น
- ประตูรับเฉพาะ PKCE แบบ S256 และ code ใช้ได้ครั้งเดียว อายุห้านาที เก็บเป็นแฮช
- token เป็น API key ปกติ เจ้าของเห็นและถอนได้เองใน Odoo
- เครื่องมืออ่านรันใน savepoint ที่ย้อนกลับเสมอ เครื่องมือเขียนมีตัวเดียวและทิ้งได้แค่ร่าง
- ทุกการเรียก ทุกการลงทะเบียน ทุกการปฏิเสธ มีแถวในบันทึก และไม่มีใครแก้หรือลบผ่าน ORM ได้
- วันนี้ token ของ OAuth ออกให้บัญชีของคน ไม่ใช่บัญชี Oracle ของคนนั้น เป็นช่องที่ยังไม่ได้ปิด
