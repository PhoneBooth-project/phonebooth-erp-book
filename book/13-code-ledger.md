# โค้ด pb_ledger ทีละบรรทัด

บทนี้เป็นบทแรกที่เราเปิดโค้ดจริงของ module ที่เขียนเอง `pb_ledger` คือ module ที่ทำให้ Odoo ออกใบแจ้งหนี้ รับเงินแบบหัก ณ ที่จ่าย และออกใบลดหนี้ ได้ตรงกับที่ร้านต้องการ ทั้ง module มีไฟล์ Python ห้าไฟล์ รวม 119 บรรทัดในฉบับแรก เป็นตัวเลขจาก capture ของเล่ม เล็กพอที่เราจะอ่านครบทุกไฟล์ในบทเดียว

เหตุผลที่มันเล็กขนาดนี้ไม่ใช่เพราะเราฝีมือดี แต่เพราะเราไล่ดูก่อนว่า Odoo ทำอะไรได้อยู่แล้ว แล้วเขียนเฉพาะช่องว่างที่เหลือ

![งานบัญชีที่ Odoo ทำให้เอง กับที่เราเขียนเพิ่ม](images/H09-ledger-split.png)

ฝั่งซ้ายของการ์ดคือสิ่งที่ได้มาฟรีจากการติดตั้ง Odoo ฝั่งขวาคือสิ่งที่ 119 บรรทัดนี้เติมให้ ตลอดบทเราจะเจอสี่เรื่องของฝั่งขวาทีละเรื่อง

ทุกก้อนโค้ดในบทนี้คัดจากไฟล์จริงโดยไม่แก้ ใต้ชื่อไฟล์ทุกก้อนคือคำอธิบายว่าแต่ละบรรทัดทำอะไรและทำไมต้องมี

## `__manifest__.py` และ depends

Odoo รู้จัก module จากไฟล์ `__manifest__.py` ไฟล์นี้คือบัตรประชาชนของ module เป็นพจนานุกรม Python หนึ่งก้อน

ไฟล์: cat-lab-ltd/addons/pb_ledger/__manifest__.py

```python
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
```

`name` กับ `summary` คือข้อความที่คนเห็นในหน้ารายการ app ของ Odoo summary ของเราเขียนตรงๆ ว่าอะไรคือ "ไม่กี่อย่างที่ Ledger Loom มีแต่ Odoo ไม่มี" ซึ่งเป็นสี่เรื่องเดียวกับในการ์ดข้างบน คือภาษีหัก ณ ที่จ่ายตั้งต้นของลูกค้า เงื่อนไขชำระวันที่ 15 ของเดือนถัดไป การจดทะเบียน VAT ของบริษัทตัวอย่าง และสิทธิ์ออกใบของพนักงาน

`version` เป็นเลขห้าส่วน สองส่วนแรก `20.0` บอกว่าเขียนสำหรับ Odoo 20 อีกสามส่วนคือเวอร์ชันของ module เอง ฐานข้อมูลตัวอย่างใน capture บันทึกว่า `pb_ledger` ติดตั้งแล้วที่เวอร์ชัน 20.0.1.0.0 ตรงกับไฟล์นี้ `license` เป็น LGPL-3 ซึ่งเป็นสัญญาอนุญาตที่ Odoo Community ใช้เอง ส่วน `installable` เป็น `True` คือยอมให้ติดตั้ง ถ้าตั้งเป็น `False` Odoo จะข้าม module นี้ไปเฉยๆ

บรรทัดที่สำคัญที่สุดคือ `depends` รายชื่อ module ที่ต้องติดตั้งก่อนเรา Odoo อ่านรายการนี้แล้วโหลดตามลำดับ ถ้า module ไหนยังไม่มี มันจะติดตั้งให้ก่อน ทีละตัว

- `sale_management` ให้ใบเสนอราคาและคำสั่งขาย ซึ่งเราต้องใช้เพราะภาษีเริ่มตั้งแต่บรรทัดของใบเสนอราคา
- `account` คือระบบบัญชีหลัก ใบแจ้งหนี้ ใบลดหนี้ และการรับเงินอยู่ที่นี่
- `l10n_th` ชุดภาษีไทย ให้ VAT 7% และใบกำกับภาษี
- `l10n_account_withholding_tax` ให้ภาษีหัก ณ ที่จ่ายและรายงาน 50 ทวิ
- `pb_ai_native` คือ module ของเราเอง ที่มีฟังก์ชัน `refuse_ai` ให้ยืมไปใช้

ตัวสุดท้ายต้องใส่ เพราะโค้ดของเรา import ฟังก์ชันจากมัน ถ้าไม่ประกาศ depends Odoo อาจโหลด `pb_ledger` ก่อน แล้ว import พังตอนเริ่มระบบ

`data` เป็นลิสต์ว่าง module นี้ไม่มีไฟล์ XML หรือ CSV เลย ทุกอย่างที่ตั้งค่าเริ่มต้น เช่น เงื่อนไขชำระ หรือสิทธิ์ผู้ใช้ เราทำในโค้ด Python ผ่าน hook ซึ่งเป็นช่องที่ `post_init_hook` ชี้ไป ชื่อ `post_init` ต้องหาเจอในแพ็กเกจ ซึ่งเป็นหน้าที่ของไฟล์ `__init__.py`

ไฟล์: cat-lab-ltd/addons/pb_ledger/__init__.py

```python
from . import models
from .hooks import post_init
```

บรรทัดแรกโหลดโฟลเดอร์ `models` ทั้งโฟลเดอร์ ซึ่งมีไฟล์ `__init__.py` ของมันเองหนึ่งบรรทัดว่า `from . import ledger` บรรทัดที่สองดึงฟังก์ชัน `post_init` ขึ้นมาไว้ที่ระดับบนสุดของแพ็กเกจ เพื่อให้ Odoo หาเจอด้วยชื่อที่เขียนใน manifest

## `pb_wht_tax_id` บนลูกค้า

ภาษีหัก ณ ที่จ่ายคือภาษีที่ลูกค้าหักจากเงินที่จ่ายเราไว้ก่อน แล้วนำส่งสรรพากรแทนเรา ลูกค้าแต่ละรายมีอัตราไม่เหมือนกัน เช่น ร้านอาหารที่เช่าตู้เราโดนหัก 5% ค่าเช่า บริษัทที่จ้างจัดงานโดนหัก 3% ค่าบริการ เราจึงต้องมีที่เก็บ "อัตราตั้งต้น" ไว้ที่ตัวลูกค้า

Odoo มีตาราง `res.partner` เก็บทั้งลูกค้าและผู้ขายอยู่แล้ว เราไม่สร้างตารางใหม่ แต่เติมหนึ่งช่องเข้าไปด้วย `_inherit`

ไฟล์: cat-lab-ltd/addons/pb_ledger/models/ledger.py

```python
from odoo import api, fields, models

from odoo.addons.pb_ai_native.models.ai_fence import refuse_ai


class ResPartner(models.Model):
    _inherit = "res.partner"

    # Ledger Loom: customers.withholding_tax_rate (default 3, an explicit 0 is kept).
    # Here it is a real withholding tax, so the rate, the account and the 50 Tawi follow Odoo.
    pb_wht_tax_id = fields.Many2one(
        "account.tax", string="Default withholding tax", company_dependent=True,
        domain="[('is_withholding_tax', '=', True), ('type_tax_use', '=', 'sale')]",
        help="Added to service lines of this customer's quotations and invoices. "
             "Thai withholding applies to services, not to goods, so goods lines keep only VAT.")
```

สองบรรทัดนำเข้าด้านบนคือของที่ไฟล์ทั้งไฟล์ใช้ `api`, `fields`, `models` มาจาก Odoo ส่วน `refuse_ai` นำเข้าจาก `pb_ai_native` ตามที่ประกาศ depends ไว้ คือฟังก์ชันตัวเดียวกับที่บทที่ 12 อ่านไปแล้ว

`_inherit = "res.partner"` ไม่สร้าง model ใหม่ แต่ต่อเติมของเดิม ช่อง `pb_wht_tax_id` จึงไปโผล่ในตาราง `res.partner` และในฟอร์มลูกค้าที่ใช้ model นี้ทั้งหมด

ชนิดของช่องคือ `Many2one` แปลว่า "หลายต่อหนึ่ง" ลูกค้าหลายคนเลือกภาษีตัวเดียวกันได้ แต่ลูกค้าหนึ่งคนมีภาษีตั้งต้นได้อันเดียว ค่าที่เก็บจริงคือ id ของแถวในตาราง `account.tax` พารามิเตอร์ที่ใส่เข้าไปมีสี่ตัว

- `"account.tax"` ชื่อ model ปลายทาง ซึ่งเป็นตารางภาษีของ Odoo
- `string` ป้ายที่แสดงในฟอร์ม
- `company_dependent=True` บอกให้เก็บค่าแยกตามบริษัท ถ้าวันหนึ่งมีหลายบริษัทในฐานข้อมูลเดียว ลูกค้ารายเดียวกันตั้งภาษีต่างกันได้
- `domain` ตัวกรองรายการที่ให้เลือก คือภาษีที่ `is_withholding_tax` เป็นจริง และ `type_tax_use` เป็น `sale` แปลว่าต้องเป็นภาษีหัก ณ ที่จ่ายฝั่งขายเท่านั้น

ตารางภาษีในฐานข้อมูลตัวอย่างมี 44 แถว มีทั้ง VAT 7% และภาษีหัก ณ ที่จ่ายหลายแบบ ตัวกรอง `domain` ตัดเหลือกลุ่มที่ใช้กับฝั่งขาย ในนั้นมีสองตัวที่ร้านใช้จริง คือ "3% WH SERV" และ "5% WH RENT" ภาษีฝั่งซื้อ เช่น "3% WH C SERV" ที่ใช้ตอนเราเป็นคนหักของผู้ขาย จะไม่โผล่ในรายการนี้ ผู้ใช้จึงเลือกผิดฝั่งไม่ได้

`help` คือข้อความที่ขึ้นเมื่อเอาเมาส์ชี้ช่อง มันอธิบายกฎของไทยไว้ในตัวช่องเลย ว่าภาษีหัก ณ ที่จ่ายใช้กับ "บริการ" ไม่ใช่ "สินค้า" กฎนี้คือหัวใจของส่วนถัดไป

หนังสือไม่ได้ตรวจว่าคอลัมน์ `is_withholding_tax` ถูกนิยามใน module ไหนของ Odoo แต่ capture แสดงว่ามันมีอยู่ในตาราง `account_tax` และ module ที่เราประกาศ depends ไว้มีทั้ง `l10n_th` และ `l10n_account_withholding_tax` จึงใช้ในโดเมนนี้ได้

## `_wants_wht` และการใส่ภาษีอัตโนมัติ

ลูกค้ามีภาษีตั้งต้นแล้ว ขั้นต่อไปคือทำให้บรรทัดในใบเสนอราคาและใบแจ้งหนี้หยิบมันไปใช้เอง โดยไม่ต้องให้พนักงานเลือกทีละบรรทัด

เรื่องนี้แบ่งเป็นสามชิ้น ชิ้นแรกคือฟังก์ชันตัดสินใจว่าบรรทัดนี้ "ควรโดนหัก" ไหม

ไฟล์: cat-lab-ltd/addons/pb_ledger/models/ledger.py

```python
def _wants_wht(line, partner):
    """Service lines and lines without a product get the customer's withholding tax."""
    if not partner or not partner.commercial_partner_id.pb_wht_tax_id:
        return False
    return not line.product_id or line.product_id.type == "service"
```

ฟังก์ชันนี้อยู่นอกคลาส ไม่ใช่เมธอดของ model ใดๆ เพราะต้องใช้ร่วมกันสองที่ คือบรรทัดใบเสนอราคา กับบรรทัดใบแจ้งหนี้ รับสองค่า `line` บรรทัดที่กำลังพิจารณา และ `partner` ลูกค้า

บรรทัดแรกในฟังก์ชันคือด่านกันตก ถ้าไม่มีลูกค้า หรือลูกค้าไม่ได้ตั้งภาษีตั้งต้นไว้ ตอบ `False` ทันที ไม่มีอะไรถูกเพิ่ม ส่วน `commercial_partner_id` คือ "ตัวตนทางการค้า" ของผู้ติดต่อ ถ้าบริษัทมีผู้ติดต่อเป็นรายคน ผู้ติดต่อทุกคนจะชี้กลับมาที่บริษัทแม่ ภาษีจึงอ่านจากบริษัทเสมอ ไม่ว่าใบจะออกในชื่อผู้ติดต่อคนไหน

บรรทัดสุดท้ายคือกฎของเรา คืนค่า `True` เมื่อบรรทัดนั้นไม่มีสินค้า หรือสินค้าเป็นชนิด `service` สินค้าที่ไม่ใช่บริการ เช่น สินค้าหน้าร้านที่นับเป็นชิ้น ได้ `False` ถูกต้องตามกฎหมายที่ไม่หักกับการซื้อสินค้า ส่วนบรรทัดที่ไม่มีสินค้าเลย เช่น บรรทัดค่าบริการที่พิมพ์เอง เรานับว่าเป็นบริการไว้ก่อน

ชิ้นที่สองคือบรรทัดของใบเสนอราคา

ไฟล์: cat-lab-ltd/addons/pb_ledger/models/ledger.py

```python
class SaleOrderLine(models.Model):
    _inherit = "sale.order.line"

    @api.depends("product_id", "company_id", "order_id.partner_id")
    def _compute_tax_ids(self):
        super()._compute_tax_ids()
        for line in self:
            partner = line.order_id.partner_id
            if not line.display_type and _wants_wht(line, partner):
                line.tax_ids |= partner.commercial_partner_id.pb_wht_tax_id
```

`_compute_tax_ids` คือเมธอดของ Odoo ที่คำนวณช่อง `tax_ids` ของบรรทัดขาย คือรายการภาษีที่ติดกับบรรทัด ปกติมันใส่ VAT 7% ให้ตามสินค้า เราเข้าไปต่อท้ายผลของมัน

`@api.depends(...)` บอก Odoo ว่าให้คำนวณใหม่เมื่อไรบ้าง คือเมื่อสินค้า บริษัท หรือลูกค้าของใบเปลี่ยน เราประกาศให้ครบเท่ากับของเดิม ผลคือถ้าพนักงานเปลี่ยนลูกค้าในใบเสนอราคา ภาษีจะถูกคำนวณใหม่ตามลูกค้าคนใหม่ทันที

บรรทัดแรกในเมธอด `super()._compute_tax_ids()` ให้ Odoo ทำงานเดิมของมันก่อน เมื่อกลับมา `tax_ids` ของทุกบรรทัดมี VAT แล้ว เราวนทีละบรรทัด หยิบลูกค้าของใบ แล้วเช็กสองเงื่อนไข `not line.display_type` ข้ามบรรทัดหัวข้อและบรรทัดหมายเหตุ ซึ่ง Odoo เก็บในตารางเดียวกันกับบรรทัดสินค้า และ `_wants_wht(line, partner)` ตามที่อ่านไปเมื่อครู่

เมื่อผ่านทั้งสองเงื่อนไข `line.tax_ids |= ...` ต่อภาษีหัก ณ ที่จ่ายเข้าไป เครื่องหมาย `|=` คือการรวมเซตของ recordset ถ้ามีอยู่แล้วไม่ซ้ำ บรรทัดบริการจึงจบด้วยภาษีสองตัว คือ VAT 7% กับ 3% WH SERV

ชิ้นที่สามคือบรรทัดของใบแจ้งหนี้ ซึ่งจำเป็นเพราะใบแจ้งหนี้ที่ออกตรง ไม่ผ่านใบเสนอราคา ไม่เคยผ่านบรรทัดขายเลย

ไฟล์: cat-lab-ltd/addons/pb_ledger/models/ledger.py

```python
class AccountMoveLine(models.Model):
    _inherit = "account.move.line"

    def _get_computed_taxes(self):
        taxes = super()._get_computed_taxes()
        move = self.move_id
        if move.is_sale_document(include_receipts=True) and _wants_wht(self, move.partner_id):
            taxes |= move.partner_id.commercial_partner_id.pb_wht_tax_id
        return taxes
```

`account.move.line` คือบรรทัดของรายการบัญชี ซึ่งใบแจ้งหนี้ก็ใช้ตารางนี้ `_get_computed_taxes` คือเมธอดที่ Odoo ถามว่า "บรรทัดนี้ควรได้ภาษีอะไร" และคืนรายการภาษีมา เราเรียกของเดิมก่อนด้วย `super()` เก็บผลไว้ใน `taxes`

บรรทัด `move = self.move_id` อ่านใบแจ้งหนี้เจ้าของบรรทัด โค้ดอ่าน `self.move_id` ตรงๆ แบบนี้ได้เมื่อ `self` เป็นบรรทัดเดียว เราเขียนบนสมมติฐานว่า Odoo เรียกทีละบรรทัด และใบตัวอย่างในภาพทำงานถูกตามนั้น

เงื่อนไข `move.is_sale_document(include_receipts=True)` คือยามเฝ้าประตูอีกชั้น ภาษีหัก ณ ที่จ่ายของเราเป็นภาษีฝั่งขาย ใบซื้อจากผู้ขาย เช่นใบเรียกเก็บเงินของสวนแอปเปิลตัวอย่างใน capture จึงต้องไม่โดน เมธอดนี้ตอบจริงเฉพาะเอกสารฝั่งขาย ซึ่งรวมใบแจ้งหนี้ ใบลดหนี้ และใบเสร็จขาย ที่เหลือ `_wants_wht` กับ `|=` ทำงานเหมือนฝั่งใบเสนอราคาทุกประการ

ผลของทั้งสามชิ้นเห็นบนหน้าจอเมื่อเปิดใบแจ้งหนี้ร่างของงานเลี้ยงบริษัทตัวอย่าง

![ใบแจ้งหนี้ร่างที่มีภาษีหัก ณ ที่จ่ายเฉพาะบรรทัดบริการ](images/60-confirm-post.png)

ในคอลัมน์ภาษี บรรทัดจัดบาร์นอกสถานที่ซึ่งเป็นบริการมี "7%" กับ "3% WH SERV" ส่วนบรรทัดสินค้าหน้าร้านมีแค่ "7%" บรรทัดเงินดาวน์ที่ติดลบ 7,500 มี 3% WH SERV ตามบรรทัดบริการที่มันหัก และบรรทัดติดลบ 5,400 มีแค่ 7% ตามบรรทัดสินค้า ตัวเลขสองตัวนี้คือครึ่งหนึ่งของ 15,000 และ 10,800 ซึ่งเป็นเงินดาวน์ 50% ที่ออกไปแล้ว

![การ์ดแยกบรรทัดสินค้ากับบรรทัดบริการ](images/G13a-goods-vs-service.png)

การ์ดนี้สรุปกฎของ `_wants_wht` เป็นสองฝั่ง สินค้าได้ VAT อย่างเดียว บริการได้ VAT พร้อมภาษีหัก ณ ที่จ่าย

ภาษีที่ติดบรรทัดเป็นเพียงการ "ตั้งใจจะหัก" เงินยังไม่ถูกหักจนกว่าจะรับเงิน ตอนนั้น wizard รับเงินของ Odoo อ่านภาษีเหล่านี้แล้วคำนวณยอดสุทธิให้เอง ตัวอย่างใน capture คือ ใบ INV/2026/00006 ยอดรวม 16,050 บาท ฐานบริการ 15,000 หัก 3% ได้ 450 รับจริง 15,600 ในชื่อ PBNK1/2026/00003

![ลำดับจากใบเสนอราคาถึงเงินเข้า](images/G13b-wht-flow.png)

การ์ดนี้ย่อสามจังหวะ ตั้งที่ลูกค้า ใส่ให้บรรทัดบริการ แล้วหักตอนรับเงิน

## รั้วรับเงินและใบลดหนี้

สองคลาสสุดท้ายของ `ledger.py` ไม่เกี่ยวกับภาษี แต่เป็นรั้วสามขั้นสุดท้ายของบทที่ 12 จากทั้งหมด 11 ขั้น

ไฟล์: cat-lab-ltd/addons/pb_ledger/models/ledger.py

```python
class AccountPaymentRegister(models.TransientModel):
    _inherit = "account.payment.register"

    def action_create_payments(self):
        refuse_ai(self.env, "Registering a payment")
        return super().action_create_payments()


class AccountMoveReversal(models.TransientModel):
    _inherit = "account.move.reversal"

    def refund_moves(self):
        refuse_ai(self.env, "Issuing a credit note")
        return super().refund_moves()

    def modify_moves(self):
        # reverse_moves(is_modify=True) posts the reversal itself, without action_post
        refuse_ai(self.env, "Issuing a credit note")
        return super().modify_moves()
```

wizard กลับรายการของ Odoo มีปุ่มสองแบบ `refund_moves` ออกใบลดหนี้อย่างเดียว ส่วน `modify_moves` ออกใบลดหนี้แล้วเปิดใบร่างใหม่ให้แก้ต่อ ในซอร์สของ Odoo ปุ่มที่สองเรียก `reverse_moves(is_modify=True)` ซึ่งลงบัญชีใบลดหนี้เองโดยไม่ผ่าน `action_post` รั้วที่ `action_post` จึงไม่เห็นมัน ฉบับแรกของเรามีแค่ `refund_moves` ปุ่ม `modify_moves` จึงเป็นทางอ้อมที่เปิดอยู่ จนเราอ่านซอร์สทวนแล้วเพิ่มรั้วตัวนี้

สองคลาสนี้ใช้ `models.TransientModel` แทน `models.Model` ใน Odoo นี่คือ wizard หรือหน้าต่างทำงานชั่วคราว ข้อมูลที่กรอกในฟอร์มถูกเก็บเป็นแถวในฐานข้อมูล แต่ Odoo ล้างทิ้งเป็นระยะ เพราะมีไว้ใช้ครั้งเดียวไม่ใช่เอกสารถาวร ปุ่ม "สร้างการชำระเงิน" กับ "กลับรายการ" ใน Odoo ล้วนเป็นปุ่มของ wizard แบบนี้

ทุกเมธอดมีรูปเดียวกับคลาสในบทที่ 12 เรียก `refuse_ai` ก่อน แล้วค่อย `super()` เมื่อบัญชีเป็น AI ข้อผิดพลาดเกิดก่อนที่ Odoo จะสร้างใบรับเงินหรือใบลดหนี้ ไม่มีอะไรหลุดไปในบัญชี

สังเกตว่าข้อความ `"Registering a payment"` กับ `"Issuing a credit note"` เป็นสตริงธรรมดา ไม่ได้ห่อด้วย `_()` เหมือนในไฟล์ `ai_fence.py` ผลคือขั้นในไฟล์นี้ไม่ถูกส่งไปแปลภาษา ข้อความที่ AI เห็นจึงเป็นภาษาอังกฤษเสมอ เป็นความต่างเล็กๆ ที่เห็นได้จากการอ่านสองไฟล์เทียบกัน และ `_` ในไฟล์นี้ก็ไม่ได้ถูกนำเข้าด้วย บรรทัดนำเข้ามีแค่ `api, fields, models`

ฝั่งแอป เส้นทางของทั้งสองปุ่มคือ "สร้าง wizard แล้วเรียกปุ่ม" ตามโค้ดนี้

ไฟล์: cat-lab-ltd/ui-kit/app.js

```js
        const wid = await call("account.move.reversal", "create", [{ reason: reason || "ยกเลิกใบแจ้งหนี้", date: todayISO(), journal_id: m.journal_id[0], move_ids: [[6, 0, [id]]] }], ctx);
        const res = await call("account.move.reversal", "refund_moves", [[wid]], ctx);
```

บรรทัดแรกเรียก `create` ส่งเหตุผล วันที่ สมุดรายวันของใบเดิม และรายการใบที่จะกลับรายการ `[[6, 0, [id]]]` เป็นคำสั่งของ Odoo ที่แปลว่า "แทนที่ทั้งรายการด้วยรายการนี้" บรรทัดที่สองเรียก `refund_moves` ซึ่งเป็นเมธอดที่รั้วของเรานั่งอยู่ ถ้าไม่ส่ง `journal_id` ของใบเดิม Odoo 20 จะตอบว่า "Missing required field journal_id" ตามที่ capture จดไว้ในรายการข้อผิดพลาดที่เจอ และบทที่ 17 จะเล่าต่อ

ผลของการกลับรายการจริงอยู่ในฐานข้อมูลตัวอย่าง INV/2026/00004 ค่าเช่าตู้ 3,210 บาท ถูกยกเลิกด้วยใบลดหนี้ RINV/2026/00002 ใบเดิมยังอยู่และสถานะเป็น reversed ไม่มีอะไรถูกลบ

![ใบลดหนี้ RINV/2026/00002](images/45-credit-note.png)

หน้าใบลดหนี้ในภาพอ้างกลับไปที่ INV/2026/00004 ในช่องอ้างอิงและช่อง "ลดหนี้ของ" รายการเดียวคือค่าเช่าตู้ (รายเดือน) 3,000 บาท พร้อม VAT 7% และ 5% WH RENT ยอดรวม 3,210 บาท

## `hooks.py` สร้างเงื่อนไขชำระ บัญชีธนาคาร และสิทธิ์

บางอย่างที่ร้านต้องมีไม่ใช่ "พฤติกรรม" แต่เป็น "ข้อมูลตั้งต้น" เช่น เงื่อนไขชำระวันที่ 15 ของเดือนถัดไป หรือสถานะจด VAT ของบริษัท เราใส่ไว้ในฟังก์ชัน `post_init` ที่ Odoo เรียกครั้งเดียวหลังติดตั้ง module เสร็จ

เริ่มจากส่วนหัวของไฟล์

ไฟล์: cat-lab-ltd/addons/pb_ledger/hooks.py

```python
TERM_NAME = "วันที่ 15 ของเดือนถัดไป"


def _thai_tin(first12):
    """A 13-digit Thai tax id with its check digit (the demo uses obviously fake numbers)."""
    s = sum(int(d) * (13 - i) for i, d in enumerate(first12))
    return first12 + str((11 - s % 11) % 10)
```

`TERM_NAME` คือชื่อเงื่อนไขชำระที่จะสร้าง แยกเป็นค่าคงที่เพราะใช้สองที่ ตอนค้นว่ามีหรือยัง และตอนสร้าง

`_thai_tin` ประกอบเลขประจำตัวผู้เสียภาษี 13 หลักจาก 12 หลักแรก หลักที่ 13 คือหลักตรวจ เลขหลักแรกคูณ 13 หลักที่สองคูณ 12 ไล่ลงไปจนหลักที่ 12 คูณ 2 `enumerate` ให้ลำดับ `i` เริ่มที่ 0 จึงใช้ `13 - i` นำผลรวม `s` มาหาเศษหาร 11 ลบออกจาก 11 แล้วเอาเศษหาร 10 อีกรอบ ได้หลักตรวจ ถ้าป้อน 12 ตัวเลขศูนย์ ผลรวมเป็นศูนย์ หลักตรวจได้ 1 ออกมาเป็น 0000000000001 ซึ่งตรงกับเลขสมมติของบริษัทตัวอย่างที่ใช้ในเอกสาร PDF เราคำนวณหลักตรวจเพื่อให้เลขสมมติมีรูปแบบถูกต้องเหมือนเลขจริง ส่วนการที่ Odoo จะตรวจหลักนี้ด้วยหรือไม่ เราไม่ได้ทดลอง

ต่อมาคือส่วนแรกของ `post_init` ที่สร้างเงื่อนไขชำระ

ไฟล์: cat-lab-ltd/addons/pb_ledger/hooks.py

```python
def post_init(env):
    company = env.ref("base.main_company")
    # Ledger Loom: due date = the 15th of the month after the invoice date
    Term = env["account.payment.term"]
    term = Term.search([("name", "=", TERM_NAME)], limit=1)
    if not term:
        term = Term.create({"name": TERM_NAME, "line_ids": [(0, 0, {
            "value": "percent", "value_amount": 100,
            "delay_type": "days_end_of_month_on_the", "days_next_month": "15", "nb_days": 0})]})
```

`post_init(env)` รับ `env` ตรงๆ `env.ref("base.main_company")` ดึงบริษัทหลักของฐานข้อมูลด้วย id ที่ Odoo ตั้งไว้ `env["account.payment.term"]` คือ model ของเงื่อนไขชำระ

บรรทัด `Term.search(..., limit=1)` หาเงื่อนไขชื่อนี้ก่อน ถ้ามีแล้วก็ไม่สร้างซ้ำ ทำให้ hook รันซ้ำได้ปลอดภัย เมื่อยังไม่มี จึงสร้างด้วย `Term.create` ค่าของ `line_ids` เป็นลิสต์ของคำสั่ง `(0, 0, {...})` ซึ่งในภาษาของ Odoo แปลว่า "สร้างแถวลูกใหม่ด้วยค่าเหล่านี้" ตัวเลขสองตัวแรกคือรหัสคำสั่ง ตัวที่สามคือค่าของแถว

แถวลูกเก็บกติกาของงวดเดียว

- `value` เป็น `percent` และ `value_amount` เป็น 100 แปลว่างวดนี้รับร้อยละ 100 ของยอด ไม่แบ่งงวด
- `delay_type` เป็น `days_end_of_month_on_the` ชนิดที่นับไปถึงสิ้นเดือนแล้วไปวันที่ที่กำหนดของเดือนถัดไป
- `days_next_month` เป็น `"15"` คือวันที่ 15 และเป็นสตริงไม่ใช่ตัวเลข
- `nb_days` เป็น 0 ไม่บวกวันเพิ่ม

ผลที่ตรวจได้ใน capture คือตารางเงื่อนไขชำระมีสองแถว ของ Odoo เอง "15 Days" ชนิด `days_after` และของเรา "วันที่ 15 ของเดือนถัดไป" ชนิด `days_end_of_month_on_the` ค่า 15 และใบแจ้งหนี้ตัวอย่างยืนยันพฤติกรรม ใบวันที่ 10 พฤศจิกายน ครบกำหนด 15 ธันวาคม ใบวันที่ 5 ธันวาคม และใบวันที่ 28 ธันวาคม ครบกำหนด 15 มกราคมปีถัดไปทั้งคู่

ส่วนที่สองจัดการบริษัทและบัญชีธนาคาร

ไฟล์: cat-lab-ltd/addons/pb_ledger/hooks.py

```python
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
```

ช่อง `l10n_th_is_vat_registered` เมื่อเป็นจริง ทำให้การลงบัญชีใบแจ้งหนี้ออกใบกำกับภาษีพ่วงมาด้วย ใน capture ตาราง `l10n_th_tax_invoice` มี 7 แถว และใบแจ้งหนี้ INV/2026/00006 ที่ลงบัญชีทำให้ Odoo สร้าง TINV/2026/00007 ขึ้นเอง โค้ดตั้งเลขภาษีให้บริษัทเฉพาะเมื่อยังว่าง ไม่เขียนทับของที่มีอยู่

เรื่องธนาคารมีสามบรรทัดที่ต้องอ่านช้าๆ Odoo 20 ไม่มี model `res.bank` ที่เคยเป็นที่เก็บชื่อธนาคาร ชื่อธนาคารเก็บในช่อง `bank_name` ของ `res.partner.bank` เลย พร้อม `account_number` และ `holder_name` เราจึงสร้างบัญชีธนาคารสมมติเข้าคู่ค้าของบริษัท เฉพาะเมื่อยังไม่มี บัญชีนี้คือบัญชีที่พิมพ์บนใบแจ้งหนี้

บรรทัดสุดท้ายแก้ข้อผิดพลาดที่เราเจอจริง Odoo 20 ไม่ยอมลงบัญชีใบแจ้งหนี้ที่พิมพ์บัญชีธนาคารซึ่งยังไม่ "เชื่อถือ" ช่อง `allow_out_payment` คือสวิตช์เชื่อถือนั้น capture จดว่าการเขียนค่านี้ตรงๆ ล้มเหลวแม้ในเชลล์ของ Odoo ด้วยข้อความ "You do not have the rights to trust" ทางที่ได้ผลคือส่ง `with_context(install_mode=True)` ซึ่งเป็นบริบทที่ Odoo ยอมให้ตอนติดตั้ง ซึ่งเป็นเหตุผลที่งานนี้ต้องอยู่ใน hook ตอนติดตั้ง ไม่ใช่ในโค้ดที่ผู้ใช้เรียก

ส่วนสุดท้ายให้สิทธิ์พนักงาน

ไฟล์: cat-lab-ltd/addons/pb_ledger/hooks.py

```python
    # staff and the try-it account issue invoices and take payments (Odoo's "Billing" group)
    # and invoice any order of the bar, not only their own (a down payment adds a line to the order)
    billing = env.ref("account.group_account_invoice")
    all_orders = env.ref("sales_team.group_sale_salesman_all_leads")
    contacts = env.ref("base.group_partner_manager")  # keep customers' tax id, withholding and terms up to date
    users = env["res.users"].search([("login", "in", ["staff@phonebooth.demo", "demo@phonebooth.demo"])])
    users.write({"group_ids": [(4, billing.id), (4, all_orders.id), (4, contacts.id)]})
```

สามบรรทัดแรกหยิบกลุ่มสิทธิ์สามกลุ่มด้วยชื่อเต็ม แต่ละกลุ่มมาจากบทเรียนที่เจอตอนใช้งานจริง ตามบันทึกของ capture

- `account.group_account_invoice` คือกลุ่ม "การเรียกเก็บเงิน" ของ Odoo ให้ออกใบและรับเงิน
- `sales_team.group_sale_salesman_all_leads` ให้เห็นและแก้ออเดอร์ของทุกคน ไม่ใช่เฉพาะของตัวเอง เหตุผลคือการออกใบเงินดาวน์ต้องเพิ่มบรรทัดลงออเดอร์ ซึ่งบัญชีทดลองไม่มีสิทธิ์สร้างบรรทัดในออเดอร์ที่คนอื่นเป็นเจ้าของ
- `base.group_partner_manager` ให้แก้ข้อมูลคู่ค้า ถ้าไม่ให้ บันทึกลูกค้าแล้วเจอข้อความ "อุ๊ย!" ที่บทที่ 12 พูดถึง สังเกตว่า xmlid ขึ้นต้นด้วย `base.` ไม่ใช่ `sales_team.`

บรรทัด `search` หาผู้ใช้สองบัญชีจาก login คือบัญชีพนักงานกับบัญชีทดลอง ไม่แตะบัญชีอื่น โดยเฉพาะบัญชี ARRA Oracle ที่ไม่ได้อยู่ในรายการนี้ มันจึงไม่ได้สิทธิ์เรียกเก็บเงินตั้งแต่ต้น รั้วที่ wizard รับเงินจึงเป็นชั้นที่สอง เผื่อวันหนึ่งมีคนให้สิทธิ์นั้นกับบัญชี AI โดยไม่ตั้งใจ ข้อนี้เป็นเหตุผลที่เรายึดไว้ ไม่ใช่สิ่งที่ฐานข้อมูลจดไว้

บรรทัดสุดท้ายเขียนกลุ่มลงผู้ใช้ ชื่อช่อง `group_ids` เป็นชื่อของ Odoo 20 และ `(4, id)` คือคำสั่ง "เชื่อมแถวนี้เพิ่มเข้าไป" ไม่ลบอันที่มีอยู่ รันซ้ำก็ไม่ซ้อน ควรรู้ว่า `post_init_hook` รันตอนติดตั้ง ไม่รันตอนอัปเกรด ผู้ใช้ที่เพิ่งสร้างหลังจากนั้นต้องได้กลุ่มเหล่านี้ทางอื่น

![ใบร่างของ S00008 ที่ใช้เงื่อนไขชำระของเรา](images/44-invoice-final-draft.png)

ใบร่างในภาพลงวันที่ 5 ธันวาคม เงื่อนไขชำระเป็น "วันที่ 15 ของเดือนถัดไป" ช่องครบกำหนดจึงขึ้นเป็น 15 มกราคมของปีถัดไป และมีปุ่ม "ออกใบแจ้งหนี้ (ให้เลขที่)" ให้กด เพราะบัญชีที่เปิดอยู่ได้กลุ่มเรียกเก็บเงินจาก hook ข้างบน

## สิ่งที่ไม่ต้องเขียนเพราะ Odoo มีแล้ว

ไฟล์ `ledger.py` เปิดด้วยข้อความที่สรุปปรัชญาของ module ทั้งก้อน

ไฟล์: cat-lab-ltd/addons/pb_ledger/models/ledger.py

```python
"""Only the gaps between Ledger Loom and Odoo 20. Everything else is Odoo's own:
numbering (sequence.mixin), down payments (sale.advance.payment.inv), payment terms,
VAT 7% and the tax invoice (l10n_th), withholding at payment (l10n_account_withholding_tax),
receipts (account.payment + report_payment_receipt), void (button_cancel / credit note).
"""
```

ทุกคำในวงเล็บคือสิ่งที่เราไม่ได้เขียน และเรามีหลักฐานว่ามันทำงาน

- การรันเลขที่ อยู่ที่ `sequence.mixin` ฐานข้อมูลตัวอย่างมี INV/2026/00001 ถึง 00006 เรียงโดยไม่มีเลขโดด และใบข้ามปีได้ INV/2027/00001
- เงินดาวน์ เป็นหน้าที่ของ wizard `sale.advance.payment.inv` ออเดอร์ S00008 แบ่งเป็นเงินดาวน์ 50% ใบแรกยอด 13,803 และใบสุดท้ายหักเงินดาวน์เองในรูปบรรทัดติดลบ
- VAT 7% และใบกำกับภาษี มาจาก `l10n_th` ใบกำกับภาษีมี 7 แถวในตารางของมัน
- ภาษีหัก ณ ที่จ่ายตอนรับเงิน และ 50 ทวิ มาจาก `l10n_account_withholding_tax` ในรายงาน `l10n_th.report_50_tawi`
- ใบเสร็จ คือ `account.payment` พร้อมรายงาน PDF ใน capture ใบรับเงินมีสามใบ PBNK1/2026/00001, 00002 และ 00003 ยอด 4,494, 13,803 และ 16,050
- การยกเลิก ทำผ่าน `button_cancel` หรือใบลดหนี้ ฐานข้อมูลมีใบลดหนี้สองใบ ยอด 6,420 และ 3,210

ที่เราเขียนเองมีแค่สี่เรื่อง ใส่ภาษีอัตโนมัติ เงื่อนไขชำระ สิทธิ์พนักงาน และรั้วสามขั้น ที่เหลือคือการเลือกให้ถูกว่าจะเกาะ Odoo ตรงไหน

![เส้นทางจากใบเสนอราคาถึงเงินเข้า](images/H10-invoice-flow.png)

การ์ดนี้ย่อเส้นทางทั้งหมดเป็นสามขั้น ใบเสนอราคา ใบแจ้งหนี้ที่มีมัดจำและใบกำกับภาษี และการรับเงินที่หัก ณ ที่จ่ายพร้อม 50 ทวิ ทุกขั้นเป็นปุ่มของ Odoo เดิม แอปของเราทำให้ปุ่มกดง่ายและถามก่อนกดเท่านั้น

![ตัวเลขของ pb_ledger](images/G13c-ledger-numbers.png)

การ์ดสุดท้ายรวมตัวเลขของ module นี้ ห้าไฟล์ ห้า module ที่พึ่งพา และ 119 บรรทัด ตัวเลขในการ์ดเป็นของฉบับแรกที่มีรั้วสองขั้น ตอนนี้มีสามขั้น และมีโฟลเดอร์ `tests` เพิ่มมาอีกหนึ่งไฟล์

สี่ข้อที่ได้จากการอ่านโค้ดชุดนี้

- ก่อนเขียนโค้ดเพิ่ม ให้ลองทำงานนั้นใน Odoo เปล่าๆ ก่อน แล้วเขียนเฉพาะช่องที่ขาด
- ต่อเติมด้วย `_inherit` แล้วเรียก `super()` เสมอ เพื่อไม่ทำลายงานเดิมของ Odoo
- ค่าตั้งต้นที่ต้องเขียนตอนติดตั้ง เขียนใน hook และตรวจก่อนสร้างทุกครั้ง เพื่อให้รันซ้ำได้
- สิทธิ์ที่ให้ผู้ใช้เป็นการตัดสินใจของคน ไม่ใช่ผลข้างเคียงของโค้ด ให้เขียนเหตุผลไว้ในคอมเมนต์ข้างบรรทัดเสมอ แบบที่ไฟล์นี้ทำ
