# ARRA Oracle: MCP, OAuth และรั้ว

ARRA Oracle คือ AI ที่ทำงานใน Odoo ได้ด้วยตัวเอง ผ่านประตู MCP ที่อยู่ใน Odoo เลย (addon `pb_ai_native`) ไม่มีเซิร์ฟเวอร์อีกตัวมาคั่นกลาง

## ประตู MCP

`POST /mcp` เป็น MCP แบบ stateless: หนึ่ง JSON-RPC เข้า หนึ่งคำตอบออก มีเครื่องมือห้าตัว

| เครื่องมือ | ทำอะไร | เขียนไหม |
|---|---|---|
| `stock_levels` | สต็อกทุกตัวกับจุดสั่งซื้อ ระดับ ok / low / out | ไม่ |
| `sales_summary` | จำนวนและยอดขายตามสถานะ ในช่วงวันที่ | ไม่ |
| `order_lookup` | ออเดอร์หนึ่งใบ: ใครสร้าง ส่งของหรือยัง | ไม่ |
| `pending_approvals` | งานที่รอคนยืนยันและอนุมัติ | ไม่ |
| `draft_quotation` | สร้างใบเสนอราคา **ร่าง** | ร่างอย่างเดียว |

เครื่องมืออ่านรันใน savepoint ที่ rollback ทุกครั้ง ต่อให้มีโค้ดเผลอเขียน ก็ไม่มีอะไรติดลงฐานข้อมูล

## OAuth 2.1: คนกดอนุญาตเอง

Claude หรือแอปอื่นต่อเข้ามาด้วย OAuth 2.1: ค้นพบประตูจาก `/.well-known/oauth-*`, ลงทะเบียนแอป (`/oauth/register`), ให้คน login และกดอนุญาต แล้วแลก code เป็น token ด้วย PKCE code ใช้ได้ครั้งเดียว ทดสอบแล้วว่า PKCE ผิดถูกปฏิเสธ

## รั้ว: ร่างได้ ยืนยันไม่ได้

บัญชีในกลุ่ม "ARRA Oracle (drafts only)" ร่างได้ แต่ขั้นที่ย้อนกลับเงียบๆ ไม่ได้ต้องเป็นคน รั้วอยู่ที่เมธอดของ model ดังนั้นไม่ว่าจะเข้าทาง web client, แอป, JSON-RPC หรือ MCP ก็เจอกฎเดียวกัน

```
 sale.order.action_confirm                       ยืนยันขาย
 purchase.order.button_confirm                   อนุมัติซื้อ
 account.move.action_post                        ลงบัญชี / ออกใบแจ้งหนี้
 stock.picking.button_validate                   ตัดสต็อก / รับของ
 account.payment.register.action_create_payments รับเงิน            (เพิ่มในวันเดียวกัน กับ pb_ledger)
 account.move.reversal.refund_moves              ออกใบลดหนี้        (เพิ่มในวันเดียวกัน กับ pb_ledger)
```

```python
def refuse_ai(env, step):
    if env.user.has_group(AI_GROUP):
        raise UserError(_("ARRA Oracle can only prepare drafts. %s needs a person.", step))
```

## บันทึก: ใครทำอะไร เมื่อไร

ทุกการเรียกผ่าน MCP ทั้งที่สำเร็จและที่ถูกปฏิเสธ Odoo เขียนลง `pb.mcp.call`: บัญชี เครื่องมือ อาร์กิวเมนต์ ผล และเวลาที่ใช้ แอปแก้หรือลบไม่ได้

![หน้าบันทึก](images/30-log.png)

*หน้า "บันทึก": การเรียกผ่าน MCP ด้านบน ประวัติใบขายและใบซื้อจาก chatter ของ Odoo ด้านล่าง ป้ายบอทบอกว่าแถวไหนเป็น AI*

## ช่องโหว่ที่ยังเปิดอยู่ และแบบที่จะปิด

วันนี้ OAuth ออก token ให้ **บัญชีของคน** ที่กดอนุญาต AI จึงทำงานในนามคนนั้นเต็มสิทธิ์ ข้ามรั้วได้ และระบบไม่ได้จดว่า AI ทำแทนใคร แบบที่คุยกันไว้:

```
 หัวหน้า (manager)          hr.employee.parent_id
        │ ดูแล
 สมชาย (คน)                 login จริง เป็นคนยืนยัน
        │ เป็นเจ้าของ 1 : 1
 สมชาย Oracle (บอท)         res.users ในกลุ่ม drafts only, oracle_owner_id = สมชาย

 Claude ──/oauth/authorize──► สมชาย login ──กดอนุญาต──► หา/สร้าง "สมชาย Oracle"
                                                          token ออกให้ Oracle ไม่ใช่สมชาย

 ทุกรายการจำสองชื่อ:   create_uid = สมชาย Oracle   on_behalf_of = สมชาย
 ยืนยัน:               Oracle ──X── ถูกรั้วปฏิเสธ   สมชาย หรือ หัวหน้า ──► ผ่าน
```

- ชื่อบัญชีเป็น `<ชื่อคน> Oracle` login `oracle.<login ของคน>` ติดป้ายบอททุกที่
- เจ้าของคือคนที่ login อยู่เท่านั้น ห้ามเลือกเอง ไม่งั้นสวมรอยได้ ชื่อเล่นตั้งได้ ("ผู้ช่วยบัญชี · Oracle ของสมชาย")
- สิทธิ์ไม่เกินเจ้าของ และร่างได้อย่างเดียว เจ้าของถูกปิดบัญชี Oracle ก็ปิดตาม
