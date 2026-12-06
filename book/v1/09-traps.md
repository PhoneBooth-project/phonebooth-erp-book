# กับดักของ Odoo 20 ที่เจอจริง

ทุกข้อในบทนี้เจอในวันเดียวกัน ทุกข้อมีข้อความ error จริงและวิธีแก้ที่ใช้อยู่ในโค้ด

| เจออะไร | ข้อความ / อาการ | แก้ยังไง |
|---|---|---|
| สิทธิ์ใน `ir.access.csv` | ติดตั้งไม่ผ่านเมื่อเขียน `rwc` | ต้องเป็นตัวย่อยของ `crud` ตามลำดับ เช่น `r`, `cru` |
| แนบไฟล์ผ่าน RPC | `_check_contents should handle that` | ส่ง base64 ทาง `raw` ไม่ใช่ `datas` |
| `read_group` | เงียบ ไม่มีผล | นับเองจาก `search_read` |
| ไม่มี `res.bank` แล้ว | `KeyError: 'res.bank'` ตอนติดตั้ง | ชื่อธนาคารอยู่บน `res.partner.bank` (`bank_name`, `account_number`, `holder_name`) |
| บัญชีธนาคารของบริษัท | "The bank account of your company is not trusted" ตอนออกใบ | ตั้ง `allow_out_payment` ผ่าน `with_context(install_mode=True)` เพราะแม้แต่ superuser ก็ไม่ได้รับอนุญาตโดยตรง |
| ใบลดหนี้จาก RPC | "Missing required field journal_id" | ส่ง `journal_id` ของใบเดิมและ `move_ids` ไปให้ wizard เอง |
| เงินดาวน์ของออเดอร์คนอื่น | ไม่มีสิทธิ์ "สร้าง" `sale.order.line` | พนักงานได้กลุ่ม "Sales: all documents" |
| แก้ข้อมูลลูกค้า | "อุ๊ย! ... ชนะใจผู้ดูแลระบบ" | พนักงานได้กลุ่ม Contact Creation และแอปแปลงข้อความเป็นบรรทัดเดียว |
| พิมพ์ PDF จากแอป | 404 | nginx ส่ง `/report` ต่อให้ Odoo |
| สถานะพัสดุไม่เปลี่ยน | จุดอัตโนมัติกับจุดที่พิมพ์เองเวลาชนกันในนาทีเดียว | ตัดเวลาจุดอัตโนมัติให้ลงนาทีพอดี |
| ทัวร์ของ Odoo 20 | พังตอน login ครั้งแรก | seed ปิดทัวร์ให้ผู้ใช้ทุกคน |
| `res.users` | `groups_id` ไม่มีแล้ว | ใช้ `group_ids` |

## ทดลองก่อน แล้ว rollback

ก่อนเขียน `pb_ledger` ได้ลองทั้งเส้นทางใน `odoo shell` แล้วไม่ commit: สร้างเงื่อนไขชำระ ตั้ง VAT ยืนยันออเดอร์ ออกเงินดาวน์ ออกใบ รับเงิน พอเห็นว่า Odoo ทำได้ครบ ก็รู้ทันทีว่า addon ต้องมีแค่ช่องว่างที่เหลือ โค้ดของ `pb_ledger` จึงสั้น: หนึ่งฟิลด์ สองการ override การคิดภาษี สองรั้ว และ hook ตั้งค่า
