# กับดักของ Odoo 20 ที่เจอจริง

บทนี้รวมสิ่งที่พังระหว่างสร้างแอปในวันเดียว ทุกข้อมาจากบันทึกที่เก็บไว้ตอนทำงานจริง (capture 04) แต่ละข้อเราเขียนครบสี่อย่าง ข้อความ error ตามที่เห็น สาเหตุที่หาได้จากโค้ด Odoo 20 วิธีแก้ที่ใช้อยู่ในโค้ดตอนนี้ และกฎสั้นๆ ที่เก็บไว้ใช้คราวหน้า

เรื่องที่มาจากโค้ดของ Odoo เราอ่านจาก branch `20.0` ของ repo `odoo/odoo` บน GitHub ในวันที่ 6 ธันวาคม 2026 ซึ่งเป็นโค้ดที่ตรงกับรุ่นที่ใช้ในแอป ส่วนบรรทัดไหนที่เราไม่ได้พิสูจน์ถึงต้นตอ เราบอกไว้ตรงนั้น

![กับดักที่เจอในวันเดียว](images/H14-traps.png)

ภาพนี้เป็นสรุปสั้นของกับดักทั้งหมด ข้างล่างคือรายละเอียดทีละข้อ

![จำนวนและผลวัดของกับดักที่แก้](images/G17a-seven-errors.png)

ภาพนี้สรุปจำนวน error ที่เราเจอและแก้ในบันทึก

## ไม่มี `res.bank` แล้ว

**ข้อความที่เห็น** ตอนติดตั้ง module ขึ้นว่า `KeyError: 'res.bank'` ในช่วงโหลด registry (ขั้นที่ Odoo ไล่อ่าน model ทั้งหมดของ module) การติดตั้งหยุดแค่นั้น

**สาเหตุ** โค้ดชุดแรกของเราเรียก model ชื่อ `res.bank` ซึ่งเป็นความจำจากรุ่นเก่า เราไล่ดู `odoo/addons/base/models/` ของรุ่น 20.0 ไม่มีไฟล์ `res_bank.py` ให้อ่านแล้ว ขณะที่รุ่น 19.0 ยังมีไฟล์นี้และมีบรรทัด `_name = 'res.bank'` ในรุ่น 20.0 ข้อมูลธนาคารไปอยู่บน `res.partner.bank` ตรงๆ ดูช่องที่เกี่ยวข้อง

ไฟล์ (Odoo 20.0): odoo/addons/base/models/res_partner_bank.py

```python
    account_number = fields.Char('Account Number', required=True, search='_search_account_number')
    holder_name = fields.Char(
        string="Holder Name",
        help="Account holder name in case it is different than the name of the partner.",
        compute='_compute_account_holder_name',
        readonly=False, store=True,
    )
    bank_name = fields.Char()
```

เทียบกับรุ่น 19.0 ที่ช่องเลขบัญชีชื่อ `acc_number` ชื่อเจ้าของบัญชีคือ `acc_holder_name` และ `bank_name` เป็นช่อง related ไปยัง `bank_id` ที่ชี้ `res.bank` ในรุ่น 20.0 ชื่อทั้งหมดเปลี่ยน ช่อง `bank_name` กลายเป็นข้อความธรรมดาที่เรากรอกเองได้

**วิธีแก้** เขียนบัญชีธนาคารสมมติของบริษัทด้วยช่องของรุ่น 20.0 โดยไม่แตะ `res.bank`

ไฟล์: cat-lab-ltd/addons/pb_ledger/hooks.py

```python
    if not company.partner_id.bank_ids:
        env["res.partner.bank"].create({"partner_id": company.partner_id.id, "bank_name": "ธนาคารตัวอย่าง (สาธิต)",
                                        "account_number": "000-0-00000-0", "holder_name": company.name})
```

เงื่อนไข `if not company.partner_id.bank_ids` ทำให้ hook ที่ถูกเรียกซ้ำไม่สร้างบัญชีที่สอง

**กฎ** ชื่อ model และชื่อช่องที่จำมาจากรุ่นก่อน ต้องไปเปิดโค้ดของรุ่นที่ใช้จริงก่อนเขียน ปัญหาแบบนี้ Odoo ไม่เตือนตอนเขียน มันเตือนตอนโหลด ซึ่งตอนนั้นเรามักเขียนโค้ดไปแล้วหลายไฟล์

## บัญชีธนาคารต้อง "เชื่อถือ" ก่อนออกใบ

**ข้อความที่เห็น** กดลงบัญชีใบแจ้งหนี้ แล้ว Odoo ปฏิเสธว่า "The bank account of your company is not trusted. Please ask an admin or someone with approval rights to check it." อีกครั้งตอนเราลองตั้งค่าเชื่อถือเองด้วยการเขียนตรงๆ แม้ในเปลือก `odoo shell` ก็ได้ข้อความ "You do not have the rights to trust or un-trust accounts."

**สาเหตุ** ใบแจ้งหนี้ของเราพิมพ์บัญชีธนาคารของบริษัท (ช่อง `partner_bank_id`) และตอนลงบัญชี Odoo 20 ตรวจว่าบัญชีนั้นถูกตั้งเป็น "เชื่อถือ" (`allow_out_payment`) แล้วหรือยัง

ไฟล์ (Odoo 20.0): addons/account/models/account_move.py

```python
            if invoice.partner_bank_id and invoice.is_inbound() and not invoice.partner_bank_id.allow_out_payment:
                if self.env.user.id == SUPERUSER_ID or self.env.user.has_group('base.group_public') or self.env.user.has_group('base.group_portal'):
                    # Do not block in case of automated flows, simply remove the information
                    invoice.partner_bank_id = False
                elif invoice.partner_bank_id._user_can_trust():
                    raise RedirectWarning(
                        _(
                            "The company bank account (%(account_number)s) linked to this invoice is not trusted. "
```

โค้ดเป็นเส้นทางสามทาง ถ้าคนที่ลงบัญชีคือผู้ใช้ระบบ (OdooBot) ผู้ใช้สาธารณะ หรือผู้ใช้พอร์ทัล Odoo เงียบและลบบัญชีออกจากใบ ถ้าเป็นคนที่มีสิทธิ์เชื่อถือบัญชี จะเห็นคำเตือนพร้อมปุ่มพาไปตั้งค่า ส่วนคนอื่นทุกคนเจอ `UserError` ข้อความที่เราเห็นคือทางสุดท้าย เพราะบัญชีทดลองไม่มีสิทธิ์เชื่อถือบัญชี

ทำไมเราเชื่อถือเองไม่ได้แม้เป็นผู้ใช้ระบบ ดูเงื่อนไขของ `_user_can_trust`

ไฟล์ (Odoo 20.0): addons/account/models/res_partner_bank.py

```python
    def _user_can_trust(self):
        return super()._user_can_trust() and (
            self.env.su
            or self.env.user.has_group('account.group_validate_bank_account')
            or self.env.user.has_group('base.group_system')
        ) and (
            # Prevent crons from trusting bank accounts (OdooBot), except when loading demo data
            self.env.user.id != SUPERUSER_ID
            or self.env.context.get('install_mode')
            or tools.config['test_enable']
        )
```

วงเล็บชุดแรกถามว่าคุณมีสิทธิ์ไหม ชุดที่สองถามว่าคุณไม่ใช่ OdooBot หรืออยู่ในโหมดติดตั้ง ผู้ใช้ที่ `odoo shell` ใช้เป็นผู้ใช้ระบบ จึงตกที่ชุดที่สอง เว้นแต่ใส่บริบท `install_mode` หรือรันเทสต์ ความตั้งใจของ Odoo ตามที่เขียนไว้ในคอมเมนต์คือกันไม่ให้ cron ตั้งเชื่อถือบัญชีธนาคารเอง ยกเว้นตอนโหลดข้อมูลตัวอย่าง

**วิธีแก้** ตั้งค่าเชื่อถือตอน `post_init_hook` ซึ่งเป็นช่วงติดตั้ง โดยส่งบริบท `install_mode`

ไฟล์: cat-lab-ltd/addons/pb_ledger/hooks.py

```python
    # Odoo 20 refuses to post an invoice that prints an untrusted company bank account
    company.partner_id.bank_ids.with_context(install_mode=True).write({"allow_out_payment": True})
```

เราใส่ไว้ใน hook เท่านั้น ไม่ได้ใส่ในโค้ดที่ผู้ใช้เรียกตอนทำงานปกติ เพราะเป็นการข้ามขั้นตอนที่ Odoo ตั้งใจให้คนตัดสิน ในร้านจริง เจ้าของร้านต้องเปิดหน้าบัญชีธนาคาร ตรวจเลขบัญชีกับสมุด แล้วกด "Trust Bank Account" เอง ในร้านตัวอย่าง บัญชีเป็นของปลอม เราจึงข้ามได้

![ลำดับที่ Odoo ตรวจบัญชีธนาคารก่อนลงบัญชี](images/G17b-trust-chain.png)

ภาพนี้เป็นสามขั้นตั้งแต่ออกใบจนถึงการตั้งเชื่อถือตอนติดตั้ง

**กฎ** ถ้า Odoo ถามถึงความเชื่อถือ ให้หาว่าใครมีสิทธิ์ตอบ แล้วอย่าเขียนทับทางเลี่ยงเข้าไปในโค้ดที่ผู้ใช้เรียกทุกวัน หลังตั้งเชื่อถือแล้ว Odoo ล็อกเลขบัญชีและเจ้าของบัญชี (`lock_trust_fields`) ห้ามแก้ จึงควรตั้งเลขบัญชีให้ถูกก่อนตั้งเชื่อถือ

## ใบลดหนี้ต้องส่ง journal_id

**ข้อความที่เห็น** แอปเรียกสร้างใบลดหนี้ผ่าน RPC แล้วได้ "Missing required field journal_id"

**สาเหตุ** ใบลดหนี้ของ Odoo ออกผ่าน wizard ชื่อ `account.move.reversal` (wizard คือแบบฟอร์มชั่วคราวที่ถามข้อมูลก่อนทำงาน) ช่อง `journal_id` ของมันกำหนดว่า `required=True` ทั้งที่เป็นช่องที่ Odoo คำนวณให้เองจากใบเดิมได้

ไฟล์ (Odoo 20.0): addons/account/wizard/account_move_reversal.py

```python
    journal_id = fields.Many2one(
        comodel_name='account.journal',
        string='Journal',
        required=True,
        compute='_compute_journal_id',
        readonly=False,
        store=True,
        check_company=True,
    )
```

ช่องที่ `compute` และ `readonly=False` แปลว่า ถ้าไม่มีใครส่งค่ามา Odoo คำนวณให้ แต่ถ้าฝั่งเรียกส่งค่ามาเอง ค่านั้นชนะการคำนวณ แอปรุ่นแรกส่ง `journal_id: false` มาตรงๆ จึงเท่ากับบอกว่าไม่มีสมุดรายวัน และช่องที่บังคับกรอกก็ว่างเปล่า เป็นคนละกรณีกับการไม่ส่งช่องนี้มาเลย

**วิธีแก้** ส่งสมุดรายวันของใบเดิมไปให้ครบ พร้อม `move_ids` และบริบท `active_ids` ที่ wizard ใช้ตอนเปิด

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
const ctx = { context: { active_model: "account.move", active_ids: [id] } };
const wid = await call("account.move.reversal", "create", [{ reason: reason || "ยกเลิกใบแจ้งหนี้", date: todayISO(), journal_id: m.journal_id[0], move_ids: [[6, 0, [id]]] }], ctx);
const res = await call("account.move.reversal", "refund_moves", [[wid]], ctx);
```

seed ใช้วิธีเดียวกัน ในฝั่ง Python ส่ง `"journal_id": bad.journal_id.id` ไปพร้อมเหตุผลกับวันที่ หลังเรียก `refund_moves` ได้ใบลดหนี้เป็นร่าง แล้วต้องลงบัญชีอีกขั้น ดังที่แอปเรียก `action_post` ต่อ ผลวัดจริงมีใบลดหนี้สองใบ `RINV/2026/00001` มาจาก seed และ `RINV/2026/00002` มาจากแอป ใบเดิมของใบหลังคือ `INV/2026/00004` เปลี่ยนสถานะเป็น "ถูกกลับรายการ" และไม่ถูกลบ

**กฎ** wizard ของ Odoo เป็นโมเดลธรรมดาที่เรียกผ่าน RPC ได้ แต่ต้องส่งค่าที่หน้าจอของ Odoo เติมให้เองมาให้ครบ ช่องที่ชื่อ `required` ให้ส่งค่าจริง อย่าส่ง `false` เพื่อหวังให้ระบบเติม

## สิทธิ์ที่ขาด และข้อความ "อุ๊ย!"

กับดักกลุ่มนี้มีสองอาการที่เกี่ยวกัน คือสิทธิ์ที่ให้ไม่ครบ และข้อความที่ Odoo ตอบเมื่อขาดสิทธิ์

### `base.` กับ `sales_team.`

สองกรณีที่เจอ กรณีแรก งวดมัดจำของใบสั่งขายที่ไม่ใช่ของเรา ตอนกดสร้างใบแจ้งหนี้งวดแรกจากใบสั่งขาย `S00003` ด้วยบัญชีทดลอง Odoo ตอบว่าไม่มีสิทธิ์สร้างบรรทัดใน `sale.order.line` สาเหตุอยู่ในไฟล์สิทธิ์ของ module `sale` รุ่น 20.0 ซึ่งเขียนสิทธิ์เป็นแถวใน `ir.access.csv`

ไฟล์ (Odoo 20.0): addons/sale/security/ir.access.csv

```csv
sale_order_line_personal_rule,Personal Order Lines,sale.order.line,sales_team.group_sale_salesman,crud,"['|',('salesman_id','=',user.id),('salesman_id','=',False)]"
sale_order_line_see_all,All Orders Lines,sale.order.line,sales_team.group_sale_salesman_all_leads,crud,
```

กลุ่มพนักงานขาย "User: Own Documents Only" (`group_sale_salesman`) ทำได้ครบทั้งสร้าง อ่าน แก้ ลบ แต่เฉพาะบรรทัดของใบที่ตัวเองเป็นผู้ขายหรือใบที่ยังไม่มีผู้ขาย เงินมัดจำคือการเพิ่มบรรทัดลงใบสั่งขายของคนอื่น จึงโดนเงื่อนไขนี้ ส่วนกลุ่ม "User: All Documents" (`group_sale_salesman_all_leads`) ไม่มีเงื่อนไข ทำได้กับทุกใบ

กรณีที่สอง บันทึกข้อมูลลูกค้า บัญชีทดลองแก้ลูกค้าไม่ได้ เพราะไม่มีสิทธิ์เขียน `res.partner` ตอนแรกเราเข้าใจว่ากลุ่มสร้าง-แก้รายชื่อติดต่อก็อยู่ใน `sales_team.` เหมือนกลุ่มขาย ที่จริงมันอยู่ใน `base.` ชื่อ `base.group_partner_manager` ในไฟล์กลุ่มของ `base` รุ่น 20.0 มันชื่อ "Creation" และเป็นกลุ่มที่ผู้ดูแล ERP (`group_erp_manager`) รวมอยู่ด้วย

ทั้งสองกลุ่มถูกให้ใน hook ของ `pb_ledger` พร้อมกลุ่ม "Billing" ของระบบบัญชี

ไฟล์: cat-lab-ltd/addons/pb_ledger/hooks.py

```python
    billing = env.ref("account.group_account_invoice")
    all_orders = env.ref("sales_team.group_sale_salesman_all_leads")
    contacts = env.ref("base.group_partner_manager")  # keep customers' tax id, withholding and terms up to date
    users = env["res.users"].search([("login", "in", ["staff@phonebooth.demo", "demo@phonebooth.demo"])])
    users.write({"group_ids": [(4, billing.id), (4, all_orders.id), (4, contacts.id)]})
```

ตัวช่วยตรวจ `env.ref("<xmlid>")` ซึ่งชื่อ xmlid ต้องขึ้นต้นด้วยชื่อ module ที่ประกาศกลุ่มนั้นจริง ถ้าใส่ผิด Odoo จะ error ตอนติดตั้ง ซึ่งดีกว่าไปพังตอนผู้ใช้กดปุ่ม คำสั่ง `(4, id)` แปลว่า "เพิ่มโดยไม่แตะของเดิม" ต่างจาก `(6, 0, [...])` ที่แทนที่ทั้งหมด และชื่อช่อง `group_ids` เป็นชื่อใหม่ของ `groups_id` ในรุ่น 20.0

บัญชี ARRA Oracle ไม่ได้รับสิทธิ์ทั้งสามกลุ่มนี้ และรั้ว `refuse_ai` (ประกาศใน `pb_ai_native` ใช้กับการรับเงินกับการออกใบลดหนี้ใน `pb_ledger` ด้วย) ยังปฏิเสธสองขั้นนี้เพิ่ม สิทธิ์ที่ให้พนักงานจึงไม่รั่วไปถึงบัญชี ARRA Oracle แต่รั้วนี้ผูกกับบัญชีของ AI เท่านั้น โทเค็น OAuth ออกในนามของคนที่กดอนุญาต จึงมีสิทธิ์เท่าคนนั้น และ `refuse_ai` ไม่ได้กั้นมันไว้ เรื่องนี้อยู่ในบทที่ 12 และ 19

![สิทธิ์ที่ขาดกับกลุ่มที่ให้](images/G17c-permission-groups.png)

ภาพนี้จับคู่อาการที่เจอกับกลุ่มสิทธิ์ที่แก้ได้

### "อุ๊ย!" เมื่อไม่มีสิทธิ์

**ข้อความที่เห็น** Odoo ตอบเป็นภาษาไทยว่า "อุ๊ย! ดูเหมือนว่าคุณจะบังเอิญไปเจอเอกสารลับ ขออภัย ... ไม่มีสิทธิ์เข้าถึง ... สำหรับ:" ตามด้วยรายการโมเดล และประโยคท้ายที่ชวนเอาคุกกี้ไปประจบผู้ดูแลระบบ

**สาเหตุ** ข้อความนี้สร้างในฟังก์ชัน `_make_record_access_error` ของไฟล์ `odoo/addons/base/models/ir_access.py` ต้นฉบับภาษาอังกฤษขึ้นต้นว่า "Uh-oh! Looks like you have stumbled upon some top-secret records." ตามด้วยบรรทัด `- <ชื่อโมเดล> (<ชื่อทางเทคนิค>)` และประโยคเรื่องคุกกี้ แปลไทยของ Odoo คือ "อุ๊ย!" ตามที่เห็น ข้อความนี้ถูกต้องตามเจตนาของ Odoo แต่ไม่เหมาะกับพนักงานร้านที่แค่กดบันทึกลูกค้า

**วิธีแก้** แอปเขียนฟังก์ชัน `plainError` ดักข้อความแบบนี้ ดึงบรรทัดที่ขึ้นต้นด้วย `- ` ออกมาเป็นชื่อสิ่งที่ขาดสิทธิ์ แล้วบอกคำสั่งที่ทำไม่ได้เป็นภาษาธรรมดา

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
function plainError(msg = "") {
  if (!/ไม่มีสิทธิ์เข้าถึง|not allowed to access|You are not allowed|Access Denied/i.test(msg)) return msg;
  const what = [...msg.matchAll(/^- (.+)$/gm)].map((m) => m[1].trim()).join(", ");
  const act = /'สร้าง'|create/i.test(msg) ? "สร้าง" : /'เขียน'|write/i.test(msg) ? "แก้ไข" : /'ลบ'|unlink|delete/i.test(msg) ? "ลบ" : "ดู";
  return `บัญชีนี้ไม่มีสิทธิ์${act}${what ? ` ${what}` : "ข้อมูลนี้"} ใน Odoo ให้ผู้ดูแลเพิ่มสิทธิ์ให้บัญชีนี้ แล้วลองใหม่`;
}
```

ตัวดักมีสองภาษาเพราะข้อความขึ้นกับภาษาของผู้ใช้ ถ้าบัญชีใช้ภาษาไทยจะเห็นคำว่า "ไม่มีสิทธิ์เข้าถึง" ถ้าเป็นอังกฤษจะเห็น "not allowed" และตัวแปรช่องที่ระบุการกระทำ (`'create'` หรือ `'write'`) ถูกแปลด้วยเช่นกัน ฟังก์ชันจึงเขียนรูปแบบทั้งไทยและอังกฤษไว้ อย่างไรก็ตามฟังก์ชันนี้เป็นแค่ชั้นแสดงผล มันไม่ให้สิทธิ์ใคร หลังให้กลุ่ม `base.group_partner_manager` แก้ลูกค้าบันทึกได้ตามผลวัดจริงในบันทึก ข้อความนี้ไม่ขึ้นอีก

**กฎ** ให้สิทธิ์ที่งานต้องใช้ด้วยกลุ่มของ Odoo เอง ห้ามเปิดทางลัดในแอป ข้อความของ Odoo แปลให้อ่านง่ายได้ แต่ต้องคงเนื้อหาไว้ว่าขาดอะไร

## PDF 404 เพราะ /report ไม่ผ่านประตู

**อาการ** กดปุ่มพิมพ์ใบแจ้งหนี้ ใบกำกับภาษี ใบเสร็จ หรือใบ 50 ทวิ ในแอป แล้วได้หน้า 404 ทั้งที่ใบเหล่านี้เปิดได้ปกติในหน้า Odoo เอง

**สาเหตุ** Odoo ให้ PDF ผ่านเส้นทางขึ้นต้นด้วย `/report`

ไฟล์ (Odoo 20.0): addons/web/controllers/report.py

```python
    @route([
        '/report/<converter>/<reportname>',
        '/report/<converter>/<reportname>/<docids>',
```

แต่ nginx ที่เป็นประตูหน้าของแอปส่งต่อให้ Odoo เฉพาะเส้นทางที่ขึ้นต้นด้วยชื่อที่เราเขียนไว้ในรายการ ตอนแรกรายการยังไม่มี `report` คำขอ `/report/pdf/...` จึงไม่ตรงกับบล็อกส่งต่อ ไปตกที่บล็อกสุดท้ายซึ่งหาไฟล์ในโฟลเดอร์แอป ไม่เจอก็ตอบ 404

**วิธีแก้** เติม `report` เข้าไปในรายการ

ไฟล์: odoo20-sme-demo/ui.nginx.conf

```nginx
  location ^~ /web/database { return 404; }
  location ~ ^/(web|odoo|json|report|mcp|oauth|\.well-known/oauth-[a-z-]+)(/|$) {
```

บรรทัดแรกปิดหน้าจัดการฐานข้อมูลไว้ เครื่องหมาย `^~` ทำให้บรรทัดนี้ชนะบล็อกถัดไปที่เป็น regex บรรทัดที่สองคือรายการเส้นทางที่ส่งต่อให้ Odoo ตามหลังเราเพิ่ม `report` แล้ว ทดสอบผ่านต้นทางของแอปได้ PDF ทั้งสี่ชนิดคือ ใบแจ้งหนี้ ใบกำกับภาษี ใบเสร็จ และ 50 ทวิ ตอบ HTTP 200 และชนิดเนื้อหา `application/pdf`

![ก่อนและหลังเพิ่ม report](images/G17d-report-404.png)

ภาพนี้เทียบเส้นทางที่ผ่านประตูก่อนและหลังแก้

**กฎ** ทุกครั้งที่ใช้ฟีเจอร์ของ Odoo ที่มี URL ขึ้นต้นใหม่ ให้เพิ่มคำนั้นเข้าประตูหน้า แล้วลองกดจริงจากต้นทางของแอป อย่าลองแค่ในหน้า Odoo เพราะจะผ่านเสมอ

## tour พังตอนเข้าครั้งแรก

**ข้อความที่เห็น** เปิดหน้า Odoo เป็นครั้งแรกด้วยบัญชีผู้ดูแล แล้วหน้าจอพังด้วยข้อผิดพลาดของเว็บไคลเอนต์ที่บันทึกไว้ในคอมเมนต์ของโค้ดว่า `TourInteractive undefined` tour คือแผนแนะนำการใช้ที่ Odoo เปิดให้ผู้ใช้ใหม่ชมตอนเข้าครั้งแรก

**สาเหตุที่ไล่ได้** ช่อง `tour_enabled` ของผู้ใช้ คำนวณจากเงื่อนไขใน module `web_tour`

ไฟล์ (Odoo 20.0): addons/web_tour/models/res_users.py

```python
    tour_enabled = fields.Boolean(compute='_compute_tour_enabled', store=True, readonly=False, string="Onboarding")

    @api.depends("create_date")
    def _compute_tour_enabled(self):
        demo_modules_count = self.env['ir.module.module'].sudo().search_count([('demo', '=', True)])
        for user in self:
            user.tour_enabled = user._is_admin() and demo_modules_count == 0 and not modules.module.current_test
```

ผู้ใช้ที่เป็นผู้ดูแลระบบ ในฐานข้อมูลที่ไม่มีข้อมูลตัวอย่างของ Odoo เลย จะได้ค่าเปิด tour สคริปต์ `setup.sh` ของเราใส่ `--without-demo=all` ตอนสร้างฐานข้อมูล เมื่อรุ่นที่ใช้รองรับตัวเลือกนี้ จำนวน module ตัวอย่างจึงเป็นศูนย์ และเงื่อนไขเป็นจริงสำหรับ admin ส่วนการที่ตัว JavaScript ของ tour ล้มด้วยข้อความที่เห็น เราไม่ได้ไล่ถึงต้นตอในโค้ดฝั่งเบราว์เซอร์ เรารู้แค่ว่าปิดค่านี้แล้วอาการหาย

**วิธีแก้** ตั้ง `tour_enabled` เป็นเท็จให้ผู้ใช้ทุกคนตอน seed

ไฟล์: odoo20-sme-demo/addons/sme_demo/hooks.py

```python
    # Odoo 20's onboarding tour crashes on first login (TourInteractive undefined): keep tours off.
    users = env["res.users"].with_context(active_test=False).search([])
    if "tour_enabled" in users._fields:
        users.write({"tour_enabled": False})
```

เช็ก `"tour_enabled" in users._fields` มีไว้ให้โค้ดเดียวกันรันบนรุ่นที่ไม่มีช่องนี้ได้ `active_test=False` ทำให้ค้นผู้ใช้ที่ถูกปิดใช้งานด้วย การแก้นี้อยู่ใน `sme_demo` ตั้งแต่ commit `92f4cda` เวลา 15:07 ของวันนั้น ส่วนฐานข้อมูล Phone Booth ใช้ชุดคำสั่งสร้างฐานข้อมูลเดียวกัน ถ้าเราสร้างฐานข้อมูลใหม่ที่ไม่มี `sme_demo` ให้ตั้งค่านี้เองก่อนใครเข้าครั้งแรก

**กฎ** ฐานข้อมูลที่สร้างแบบไม่มีข้อมูลตัวอย่าง เปิด tour ให้ผู้ดูแลเสมอ ถ้า tour ของรุ่นที่ใช้ยังมีปัญหา ให้ปิดก่อนเข้าครั้งแรก

## กับดักเล็กที่เจอระหว่างทาง

กลุ่มนี้เล็กพอที่ไม่ต้องมีหัวข้อของตัวเอง แต่เจ็บไม่น้อยกว่ากัน ข้อมูลของสองข้อแรกมาจากบันทึกฉบับย่อรุ่นแรกของหนังสือ ซึ่งเก็บข้อความ error ไว้ไม่ครบ ส่วนสาเหตุเราตรวจจากโค้ดรุ่น 20.0 ใหม่

- **สิทธิ์ใน `ir.access.csv` เขียน `rwc` แล้วติดตั้งไม่ผ่าน** ใน Odoo 20 ช่อง `operation` ของ `ir.access` ต้องเป็นหนึ่งในค่าที่ไฟล์ `ir_access.py` ประกาศ เช่น `r` `cr` `ru` `cru` `crud` ตัวอักษรเรียงตามลำดับ crud และ `u` แทนการแก้ไข ไม่ใช่ `w` ดังนั้น `rwc` ไม่อยู่ในรายการ ให้เขียน `cru` ตามไฟล์ของ `pb_shipping` ที่ใช้ `r` กับ `cru`
- **แนบไฟล์ผ่าน RPC แล้วขึ้น `_check_contents should handle that`** ข้อความนี้เป็น assertion ในขั้นย่อรูปของ `ir.attachment` (`odoo/addons/base/models/ir_attachment.py`) ที่ยืนยันว่าค่าที่เข้ามามี `mimetype` และไม่มี `datas` เพราะมันเชื่อว่า `_check_contents` แปลงเนื้อไฟล์ไปเป็น `raw` ให้แล้ว ใน Odoo 20 ให้ส่งเนื้อไฟล์ base64 ทางช่อง `raw` ตามที่แอปทำตอนแนบรูปหลักฐาน ไม่ใช้ `datas`
- **`res.users` ไม่มี `groups_id` แล้ว** รุ่น 20.0 ใช้ `group_ids` ในโค้ดที่ต้องรันได้หลายรุ่น เราเช็กชื่อช่องก่อน ดังบรรทัด `gfield` ใน seed
- **`read_group` ไม่ทำงานตามที่คาด** ในบันทึกรุ่นแรกจดไว้ว่า "เงียบ ไม่มีผล" ลายเซ็นของ `read_group` ในรุ่น 20.0 รับ `domain, groupby, aggregates` และคืนรายการ tuple ไม่ใช่ dict แบบรุ่นก่อน เราจึงเลิกใช้และนับเองจาก `search_read` เรายังไม่ได้ทดสอบว่าการเรียกแบบเก่าล้มด้วยข้อความอะไร
- **สถานะพัสดุสลับเพราะเวลาชนกัน** จุดที่ระบบเติมอัตโนมัติตอนส่งของ กับจุดที่คนพิมพ์เองในนาทีเดียวกัน ถ้าเวลาตรงกันเป๊ะ ลำดับไม่แน่นอน เราตัดวินาทีของจุดอัตโนมัติทิ้ง ให้เป็นนาทีเต็มเหมือนเวลาที่คนพิมพ์ ใน `pb_shipping/models/shipment.py` ใช้ `.replace(second=0, microsecond=0)` และเรียงตาม `(at, id)` เมื่อเวลาเท่ากันแถวใหม่กว่าจะมาทีหลัง

## วิธีหาสาเหตุ: อ่านโค้ด Odoo 20 เอง

ทุกข้อข้างบนหาสาเหตุด้วยวิธีเดียวกัน เราเขียนเป็นห้าขั้นเพื่อทำซ้ำได้

1. จดข้อความ error ทั้งก้อนก่อนแก้อะไร ข้อความคือคำค้นที่ดีที่สุด อย่างประโยค "is not trusted" พาไปถึงบรรทัดใน `account_move.py` ได้ตรงๆ
2. ค้นข้อความนั้นในโค้ดของรุ่นที่ใช้จริง ข้อความอยู่ในไฟล์ `.py` เป็นภาษาอังกฤษ ถ้าเจอข้อความไทยให้ค้นในไฟล์แปล `th.po` ย้อนไปหา msgid ภาษาอังกฤษ อย่างที่เราหา "อุ๊ย!" จนเจอ `_make_record_access_error`
3. อ่านเงื่อนไขที่อยู่เหนือบรรทัดนั้นขึ้นไป เงื่อนไขบอกว่าต้องทำอะไรให้ผ่าน เช่นเงื่อนไขสองชั้นของ `_user_can_trust`
4. ทดลองแก้ในเปลือก `odoo shell` ก่อน แล้วค่อยเขียนลง hook หรือโมเดล ทางเดียวกับที่เราลองก่อนเขียน `pb_ledger` ดังที่หนังสือรุ่นแรกบันทึก
5. เขียนกฎหนึ่งบรรทัดลงใน README ของ module หรือบทแบบนี้ เพื่อให้คนต่อไปไม่ต้องค้นซ้ำ

ข้อควรระวังอย่างเดียวคือโค้ดที่เราอ่านเป็น branch `20.0` ของ repo ต้นทาง ส่วนที่เครื่องทดลองรันคือภาพ Docker `odoo:20.0` สองอย่างนี้อาจต่างกันที่ commit ถ้าเรื่องไหนสำคัญ ให้เปิดไฟล์ในคอนเทนเนอร์ที่รันอยู่จริงเทียบอีกที เราไม่ได้ทำขั้นนี้กับทุกข้อ

### กฎที่ได้จากบทนี้

- ชื่อ model และช่องจากความจำ ต้องเทียบกับโค้ดของรุ่นที่ใช้จริง
- ตั้งความเชื่อถือของบัญชีธนาคารตอนติดตั้ง และตรวจเลขบัญชีก่อนตั้ง
- เรียก wizard ผ่าน RPC ให้ส่งค่าจริงของช่องที่ `required`
- สิทธิ์ให้ด้วยกลุ่มของ Odoo ดูชื่อ module ของ xmlid ให้ตรงกับที่ประกาศ
- แปลข้อความขาดสิทธิ์ให้พนักงานอ่านรู้เรื่อง แต่ไม่ปิดบังว่าขาดอะไร
- URL ใหม่จาก Odoo ต้องถูกเพิ่มที่ประตูหน้า แล้วทดสอบจากต้นทางของแอป
- ปิด tour ของผู้ใช้ก่อนเข้าครั้งแรก ถ้ารุ่นที่ใช้ยังมีปัญหา
