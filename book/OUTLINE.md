# Phone Booth บน Odoo — แอปร้านไซเดอร์บน Odoo 20 Community ฉบับเต็ม

reader: คนดูแลระบบของร้านเล็ก หรือนักพัฒนาที่ยังไม่เคยเขียน module ของ Odoo
came_for: รู้ว่า Odoo คืออะไร ต้นแบบนี้ทำเพื่ออะไร แอปประกอบด้วย module อะไร แล้วทำตามได้ถึงระดับโค้ด
first_win: เข้าแอปด้วยบัญชีทดลอง ออกใบแจ้งหนี้ และรับเงินแบบหัก ณ ที่จ่าย ได้เองในบทที่ 4 ถึง 9

## ภาค 1 เริ่มที่นี่

### บทที่ 0 `00-preface.md` คำนำ: หนังสือเล่มนี้คืออะไร (1,300 words)
sections: เล่มนี้เล่าอะไร · อ่านยังไง (ภาคต่างๆ) · ทุกอย่างเป็นข้อมูลสมมติ · ตัวเลขของเล่ม · เว็บกับ PDF มาจากไฟล์เดียวกัน
images: 10-home, H01-answer

### บทที่ 1 `01-what-is-odoo.md` Odoo คืออะไร (2,200)
sections: ERP คืออะไรแบบภาษาคน · Odoo คือชุด app ที่ใช้ฐานข้อมูลเดียว · module คืออะไร (model, view, wizard อธิบายง่ายๆ) · Community กับ Enterprise · ชุดภาษีไทย l10n_th · ทำไมเลือก Odoo 20 Community ให้ร้านเล็ก · ร้านตัวอย่างนี้ติดตั้ง 83 module
images: 04-t-odoo-login, 91-odoo-invoice, H02-what-is-odoo, H03-community

### บทที่ 2 `02-prototype.md` ต้นแบบนี้ทำไปเพื่ออะไร (2,000)
sections: ต้นแบบคืออะไร ไม่ใช่อะไร · จุดเริ่ม: บทความเรื่อง ERP กับ vibe coding และ sme_demo · ร้านสมมติ Phone Booth Cider Bar กับ Laris Labs · ข้อมูลสมมติทั้งหมด ทำไม · ต้นแบบตอบคำถามอะไรของร้านเล็ก · ชุมชนเอาไปทำอะไรต่อได้ (ยังไม่ได้เปิด)
images: H04-prototype, H05-questions, 02-t-logo, 03-t-kit-v1, 05-t-kit-v2

### บทที่ 3 `03-modules.md` แอปของเราประกอบด้วย module อะไร (2,400)
sections: ภาพรวมสามชั้น หน้าจอ ประตูหน้า Odoo · nginx ที่เดียว ไม่มี CORS · module ของ Odoo ที่ติดตั้ง (sale_management, account, l10n_th, l10n_account_withholding_tax, stock, purchase, stock_delivery …) · module ของเรา 3 ตัว + sme_demo · depends ใน __manifest__ · ขนาดโค้ด · ข้อมูลอยู่ที่ไหน
images: H06-layers, H07-modules, H08-lines, 06-t-app-sidebar

### บทที่ 4 `04-first-login.md` เข้าแอปครั้งแรก (1,900)
sections: หน้าเข้าสู่ระบบและบัญชีทดลอง · หน้าแรก · แถบเมนูบนสุดหนึ่งแถบทุกหน้า · แถบย่อยของแต่ละส่วน · บนมือถือ · หน้าคู่มือ
images: 01-login, 10-home, 80-phone-home, 90-guide

## ภาค 2 งานประจำวันของร้าน

### บทที่ 5 `05-sales.md` ขายของและอนุมัติ (2,000)
sections: รายการใบเสนอราคา · สร้างใบเสนอราคาใหม่ · อนุมัติและยืนยันการขาย · กล่องยืนยันก่อนกด · สิทธิ์ของแต่ละบัญชีมาจาก Odoo
images: 11-sales, 12-quote-new, 13-approve, 62-confirm-so

### บทที่ 6 `06-stock-buy.md` สต๊อกและการซื้อของ (1,800)
sections: ดูสต๊อก ค้นหาสินค้า · ใบสั่งซื้อ · รูปหลักฐานการรับของ · อะไรเป็นของ Odoo อะไรเป็นของแอป
images: 14-stock, 22-buy-list, 23-buy-one

### บทที่ 7 `07-shipping.md` ส่งของและเส้นทางพัสดุ (2,000)
sections: ขนส่งและเลขพัสดุ · เส้นทางพัสดุ 7 จุดในร้านตัวอย่าง · เพิ่มจุดใหม่พร้อมกล่องยืนยัน · บนมือถือ · ข้อมูลเก็บที่ pb.shipment.event
images: 20-ship-list, 21-ship-trail, 63-confirm-trail, 83-phone-trail

### บทที่ 8 `08-invoices.md` ใบแจ้งหนี้ งวดมัดจำ และใบกำกับภาษี (2,500)
sections: รายการใบแจ้งหนี้และสถานะ · ออกใบแจ้งหนี้ตรง · จากใบเสนอราคา: มัดจำเป็น % หรือจำนวนเงิน · เงื่อนไขชำระ "วันที่ 15 ของเดือนถัดไป" · ใบกำกับภาษี TINV ออกเองตอนลงบัญชี · ใบข้ามปี INV/2027/00001 · PDF จาก Odoo
images: 40-invoices, 41-new-invoice, 44-invoice-final-draft, 43-invoice-next-year, 60-confirm-post, 92-pdf-inv-1, 92-pdf-tinv-1, 81-phone-invoices, 82-phone-invoice

### บทที่ 9 `09-receive-pay.md` รับเงิน หัก ณ ที่จ่าย และ 50 ทวิ (2,300)
sections: หน้ารับเงิน · หัก ณ ที่จ่ายคืออะไร (3% บริการ 5% ค่าเช่า) · ตัวอย่างจริง 16,050 หัก 450 รับ 15,600 · ใบเสร็จและใบ 50 ทวิ · สำเนาบัตรประชาชนแนบใบรับเงิน · ยอดที่ยังค้าง
images: 42-invoice-paid, 46-receipts, 64-confirm-pay-wht, 92-pdf-receipt-1, 92-pdf-tawi-1, 51-id-copy, 61-confirm-copy

### บทที่ 10 `10-credit-summary.md` ใบลดหนี้ สรุปรายได้ ภาษี ลูกค้า (2,200)
sections: ยกเลิกด้วยใบลดหนี้ ไม่ลบ · สรุปรายได้รายเดือน · หน้าภาษี (VAT, หัก ณ ที่จ่าย, ประมาณภาษีนิติบุคคล SME) · ลูกค้าและภาษีหัก ณ ที่จ่ายเริ่มต้น · ข้อมูลบริษัท
images: 45-credit-note, 47-summary, 48-tax, 49-customers, 50-company, 84-phone-summary

## ภาค 3 AI ในร้าน

### บทที่ 11 `11-arra-mcp.md` ARRA Oracle ต่อเข้า Odoo ผ่าน MCP (2,400)
sections: MCP คืออะไร · บัญชี ARRA Oracle ใน Odoo · OAuth 2.1 กับ PKCE ทีละขั้น · เครื่องมือที่ AI เรียกได้ · บันทึกการเรียก 10 แถวจริง (มีหนึ่งแถว PKCE check failed) · ลองต่อจาก client
images: 30-log, H13-ai-connect

### บทที่ 12 `12-fences.md` รั้ว AI และกล่องยืนยันของคน (2,000)
sections: AI ร่างได้ คนยืนยัน · 6 ขั้นที่ refuse_ai กั้น · ทำไมกั้นใน Odoo ไม่ใช่ในแอป · กล่องยืนยัน 13 จุดในแอป · ข้อความเมื่อไม่มีสิทธิ์
images: 07-t-confirm-first, 60-confirm-post, 62-confirm-so, H12-ai-fence

## ภาค 4 มันทำงานยังไง: โค้ดทีละไฟล์

### บทที่ 13 `13-code-ledger.md` โค้ด pb_ledger ทีละบรรทัด (2,500)
sections: __manifest__ และ depends · pb_wht_tax_id บนลูกค้า · _wants_wht และการใส่ภาษีอัตโนมัติ (sale.order.line, account.move.line) · รั้วรับเงินและใบลดหนี้ · hooks.py สร้างเงื่อนไขชำระ บัญชีธนาคาร สิทธิ์ · สิ่งที่ไม่ต้องเขียนเพราะ Odoo มีแล้ว
images: H09-ledger-split, H10-invoice-flow

### บทที่ 14 `14-code-ai-ship.md` โค้ด pb_ai_native และ pb_shipping (2,700)
sections: โครงไฟล์ pb_ai_native · controllers/mcp.py: endpoint และ OAuth · mcp_core.py: เครื่องมือ · models/ai_fence.py · models/mcp_call.py บันทึก · security/groups.xml และ ir.access.csv · pb_shipping: models/shipment.py และ hooks
images: H13-ai-connect (หรือ card ใหม่)

### บทที่ 15 `15-code-app.md` โค้ดแอป: app.js, topbar.js, nginx (2,700)
sections: ไม่มี framework: vanilla JS · call() และ searchRead() ผ่าน JSON-RPC · router และหน้าต่างๆ · confirmBox · plainError แปลข้อผิดพลาดของ Odoo · topbar.js และ syncSubnav · ui.nginx.conf
images: 06-t-app-sidebar, 60-confirm-post

### บทที่ 16 `16-seed-install.md` ข้อมูลสมมติ การติดตั้ง และการอัปเกรด (2,100)
sections: seed_cider_bar.py สร้างอะไรบ้าง · บัญชี staff, demo, ARRA Oracle · post_init_hook · ติดตั้ง module ใหม่ (stop, run -i --stop-after-init, up) · อัปเกรด (-u) · ทดสอบ: sme_demo มี tests แต่ pb_* ยังไม่มี
images: (G-cards ใหม่)

## ภาค 5 เมื่อมันพัง

### บทที่ 17 `17-traps.md` กับดักของ Odoo 20 ที่เจอจริง (2,300)
sections: ไม่มี res.bank · บัญชีธนาคารต้อง "เชื่อถือ" · ใบลดหนี้ต้องส่ง journal_id · สิทธิ์: base. กับ sales_team. · "อุ๊ย!" เมื่อไม่มีสิทธิ์ · PDF 404 เพราะ /report ไม่ผ่านประตู · tour พังตอนเข้าครั้งแรก · วิธีหาสาเหตุ: อ่านโค้ด Odoo 20 เอง
images: H14-traps

## ภาค 6 เรามาถึงตรงนี้ได้ยังไง

### บทที่ 18 `18-timeline.md` ไทม์ไลน์ของวันนั้น (1,900)
sections: 14:31 เกิด · บ่าย: sme_demo และ UI kit สองรุ่น · ช่วงไม่มี commit 16:54-21:18 · ค่ำ: Phone Booth บน Odoo จริง · ARRA Oracle · ส่งของ · บัญชี · หลังจากนั้น: หนังสือ
images: 02-t-logo, 03-t-kit-v1, 04-t-odoo-login, 05-t-kit-v2, 06-t-app-sidebar, 07-t-confirm-first

### บทที่ 19 `19-next.md` ก้าวต่อไป และสิ่งที่ยังไม่ได้ตรวจ (1,700)
sections: ถ้าจะแจกให้ชุมชน · Oracle ต่อคน (ออกแบบแล้ว ยังไม่ได้ทำ) · ยังไม่ได้ตรวจ · ข้อยกเว้น · ถ้าจะใช้กับร้านจริง
images: H15-community-ready, H16-unverified

## ภาค 7 มาที่ร้าน

### บทที่ 20 `20-travel-guide.md` คู่มือการเดินทางและแผนที่ร้าน Phone Booth Cider Bar (2,200)
sections: ร้านอยู่ที่ไหน · มาทางเรือ · รถเมล์ รถไฟฟ้า แท็กซี่ · แผนที่ร้านและย่าน · เดินเล่นนางเลิ้ง · ร้านในตลาดที่มีเรื่องเล่า · ข้อควรรู้
images: M20a-nangloeng-map, M20b-boat-lines

## ภาค 8 รีวิวหลังเปิดโค้ด

### บทที่ 21 `21-expert-review.md` รีวิวโค้ดจาก 20 มุมของคนทำ Odoo (1,600)
sections: คำตอบสั้นๆ · รั้วยังมีช่อง · กุญแจของ AI กว้างกว่าที่หน้าจอบอก · เรื่องเงินและภาษี · การติดตั้งและการดูแลระยะยาว · สิ่งที่คนใช้ Odoo จะสะดุด · สิ่งที่ผ่าน · งานต่อจากรีวิวนี้

## ภาคผนวก
### `99-appendix.md` โค้ดเต็ม (generated by build/make-appendix.py)
