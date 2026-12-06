#show image: it => align(center, it)
#let horizontalrule = line(start: (25%,0%), end: (75%,0%))

#show terms.item: it => block(breakable: false)[
  #text(weight: "bold")[#it.term]
  #block(inset: (left: 1.5em, top: -0.4em))[#it.description]
]

#set table(
  inset: 6pt,
  stroke: none
)

#show figure.where(
  kind: table
): set figure.caption(position: top)

#show figure.where(
  kind: image
): set figure.caption(position: bottom)

#let content-to-string(content) = {
  if content.has("text") {
    content.text
  } else if content.has("children") {
    content.children.map(content-to-string).join("")
  } else if content.has("body") {
    content-to-string(content.body)
  } else if content == [ ] {
    " "
  }
}
#let conf(
  title: none,
  subtitle: none,
  authors: (),
  keywords: (),
  date: none,
  abstract-title: none,
  abstract: none,
  thanks: none,
  cols: 1,
  margin: (x: 1.25in, y: 1.25in),
  paper: "us-letter",
  lang: "en",
  region: "US",
  font: none,
  fontsize: 11pt,
  mathfont: none,
  codefont: none,
  linestretch: 1,
  sectionnumbering: none,
  linkcolor: none,
  citecolor: none,
  filecolor: none,
  pagenumbering: "1",
  doc,
) = {
  set document(
    title: title,
    keywords: keywords,
  )
  set document(
      author: authors.map(author => content-to-string(author.name)).join(", ", last: " & "),
  ) if authors != none and authors != ()
  set page(
    paper: paper,
    margin: margin,
    numbering: pagenumbering,
    columns: cols
  )

  set par(
    justify: true,
    leading: linestretch * 0.65em
  )
  set text(lang: lang,
           region: region,
           size: fontsize)

  set text(font: font) if font != none
  show math.equation: set text(font: mathfont) if mathfont != none
  show raw: set text(font: codefont) if codefont != none

  set heading(numbering: sectionnumbering)

  show link: set text(fill: rgb(content-to-string(linkcolor))) if linkcolor != none
  show ref: set text(fill: rgb(content-to-string(citecolor))) if citecolor != none
  show link: this => {
    if filecolor != none and type(this.dest) == label {
      text(this, fill: rgb(content-to-string(filecolor)))
    } else {
      text(this)
    }
  }

  if title != none {
    place(top, float: true, scope: "parent", clearance: 4mm, block(below: 1em, width: 100%)[
      #if title != none {
        align(center, block[
            #text(weight: "bold", size: 1.5em, hyphenate: false)[#title #if thanks != none {
                footnote(thanks, numbering: "*")
                counter(footnote).update(n => n - 1)
              }]
            #(
              if subtitle != none {
                parbreak()
                text(weight: "bold", size: 1.25em, hyphenate: false)[#subtitle]
              }
             )])
      }

      #if authors != none and authors != [] {
        let count = authors.len()
        let ncols = calc.min(count, 3)
        grid(
          columns: (1fr,) * ncols,
          row-gutter: 1.5em,
          ..authors.map(author => align(center)[
            #author.name \
            #author.affiliation \
            #author.email
          ])
        )
      }

      #if date != none {
        align(center)[#block(inset: 1em)[
            #date
          ]]
      }

      #if abstract != none {
        block(inset: 2em)[
          #text(weight: "semibold")[#abstract-title] #h(1em) #abstract
        ]
      }
    ])
  }
  doc
}
#show: doc => conf(
  title: [เราสร้าง module ของ Odoo เองได้แล้วหรือยัง],
  subtitle: [ร้านตัวอย่าง Phone Booth Cider Bar บน Odoo 20 Community · 6
ธันวาคม 2026],
  lang: "th",
  abstract-title: [Abstract],
  paper: "a4",
  font: ("Sukhumvit Set",),
  fontsize: 12pt,
  pagenumbering: "1",
  cols: 1,
  doc,
)


= คำตอบก่อน
<คำตอบกอน>
ได้แล้วครับ วันนี้เราเขียน module ของ Odoo เอง 3 ตัว
ติดตั้งและใช้งานอยู่จริงในร้านตัวอย่าง แต่ยังไม่ได้แจกให้ใคร ทุกอย่างยังอยู่ใน repo ส่วนตัว

#box(image(width: 100%, "../images/H01-answer.png"))

ตัวเลขในการ์ดมาจากการเปิดดูฐานข้อมูลของร้านตัวอย่างตรงๆ เมื่อคืนวันที่ 6 ธันวาคม
ไม่ได้นับจากความจำ ส่วนตัวที่สี่ `sme_demo` เป็นร้านอาหารตัวอย่างอีกห้องหนึ่งที่ทำไว้ตอนบ่าย
มันไม่ได้อยู่ในร้านนี้

= Odoo คืออะไร
<odoo-คออะไร>
#box(image(width: 100%, "../images/H02-what-is-odoo.png"))

Odoo เป็นโปรแกรมหลังร้านแบบครบชุด ฝ่ายขาย ฝ่ายบัญชี ฝ่ายสต๊อก ใช้ฐานข้อมูลก้อนเดียวกัน
ฝ่ายขายออกใบเสนอราคาแล้ว ฝ่ายบัญชีเห็นทันที ไม่ต้องพิมพ์ซ้ำ

module คือชิ้นส่วนที่เสียบเพิ่มเข้าไป ตัว Odoo เองก็คือ module หลายสิบตัวมาต่อกัน
ร้านตัวอย่างของเรามี module ติดตั้งอยู่ 83 ตัว ในนั้นมี 3 ตัวที่เราเขียนเอง

#box(image(width: 100%, "../images/H03-community.png"))

หน้าจอ Odoo เดิมหน้าตาแบบนี้ เป็นใบแจ้งหนี้ใบหนึ่งในร้านตัวอย่าง

#box(image(height: 10cm, fit: "contain", "../../images/91-odoo-invoice.png"))

= ทำไปเพื่อเป็นต้นแบบยังไง
<ทำไปเพอเปนตนแบบยงไง>
#box(image(width: 100%, "../images/H04-prototype.png"))

ร้านเล็กส่วนมากไม่กล้าลองโปรแกรมแบบนี้กับร้านตัวเอง เพราะกลัวข้อมูลพัง
เราเลยตั้งร้านตัวอย่างขึ้นมาชื่อ Phone Booth Cider Bar ทุกชื่อลูกค้า ทุกยอดเงิน
ทุกเลขผู้เสียภาษี แต่งขึ้นทั้งหมด ใครจะกดปุ่มไหนก็ได้ จะผิดก็ผิดในร้านตัวอย่าง

#box(image(width: 100%, "../images/H05-questions.png"))

ทุกคำตอบฝั่งขวาเปิดดูได้ในแอป ไม่ใช่คำโฆษณา หน้าแรกของแอปบนคอมกับบนมือถือหน้าตาแบบนี้

#box(image(height: 10cm, fit: "contain", "../../images/10-home.png"))

#box(image(height: 10cm, fit: "contain", "../../images/80-phone-home.png"))

= แอปของเราประกอบด้วยอะไร
<แอปของเราประกอบดวยอะไร>
#box(image(width: 100%, "../images/H06-layers.png"))

ลองนึกว่า Odoo เป็นห้องเก็บของหลังร้าน แอปของเราเป็นเคาน์เตอร์หน้าร้าน
คนทำงานกดที่เคาน์เตอร์ ของจริงเก็บอยู่หลังร้าน เปิดหน้าจอ Odoo เดิมก็เห็นเอกสารชุดเดียวกัน
ไม่มีข้อมูลสองชุดให้ต้องกระทบยอด

#box(image(width: 100%, "../images/H07-modules.png"))

#box(image(width: 100%, "../images/H08-lines.png"))

ฝั่งซ้ายเป็นของ Odoo ที่แค่กดติดตั้ง ไม่ได้แก้อะไร ฝั่งขวาสามตัวคือที่เราเขียนเอง รวมกันราว
750 บรรทัด ถือว่าน้อยมากเมื่อเทียบกับสิ่งที่ร้านได้

= pb\_ledger: ใบแจ้งหนี้ ภาษี รับเงิน
<pb_ledger-ใบแจงหน-ภาษ-รบเงน>
#box(image(width: 100%, "../images/H09-ledger-split.png"))

ตัวนี้สอนเรามากที่สุด ตอนแรกเรานึกว่าต้องเขียนระบบใบแจ้งหนี้เองทั้งชุด พอไล่ดูจริง Odoo
กับชุดภาษีไทยทำไว้แล้วเกือบหมด ทั้งแบ่งงวดมัดจำ ใบกำกับภาษี หัก ณ ที่จ่าย และใบ 50 ทวิ
เราเขียนเพิ่มแค่ 119 บรรทัด

#box(image(width: 100%, "../images/H10-invoice-flow.png"))

หน้ารายการใบแจ้งหนี้ในแอป

#box(image(height: 10cm, fit: "contain", "../../images/40-invoices.png"))

ก่อนรับเงิน แอปถามยืนยันพร้อมบอกยอดหัก ณ ที่จ่ายและยอดที่จะได้รับจริง

#box(image(height: 10cm, fit: "contain", "../../images/64-confirm-pay-wht.png"))

เอกสารที่ Odoo พิมพ์ออกมาให้ ใบกำกับภาษีกับใบ 50 ทวิ เป็นแบบฟอร์มของชุดภาษีไทยเดิม
เราไม่ได้ออกแบบเอง

#box(image(height: 10cm, fit: "contain", "../../images/92-pdf-tinv-1.png"))

#box(image(height: 10cm, fit: "contain", "../../images/92-pdf-tawi-1.png"))

#box(image(width: 100%, "../images/H11-measured.png"))

= pb\_shipping: ส่งของ ตามพัสดุ
<pb_shipping-สงของ-ตามพสด>
ส่งของแล้วกรอกบริษัทขนส่งกับเลขพัสดุ แต่ละครั้งที่สถานะเปลี่ยนจะต่อเป็นเส้นทาง
ร้านตัวอย่างมีจุดในเส้นทางพัสดุ 7 จุด ตัวนี้สั้นที่สุด 96 บรรทัด เพราะ Odoo
มีเรื่องส่งของอยู่แล้ว เราเติมแค่เส้นทาง

#box(image(height: 10cm, fit: "contain", "../../images/21-ship-trail.png"))

#box(image(height: 10cm, fit: "contain", "../../images/83-phone-trail.png"))

= pb\_ai\_native: ให้ AI ช่วยได้แค่ไหน
<pb_ai_native-ให-ai-ชวยไดแคไหน>
#box(image(width: 100%, "../images/H12-ai-fence.png"))

เรื่องนี้เราคิดนานที่สุด AI ควรช่วยงานได้ แต่ไม่ควรเป็นคนกดเงินออกหรือยืนยันอะไรแทนคน
เราจึงล้อมรั้วไว้ 6 ขั้นในตัว Odoo เอง ต่อให้ AI ข้ามแอปของเราไปเรียก Odoo ตรงๆ
ก็ยังโดนปฏิเสธ

#box(image(width: 100%, "../images/H13-ai-connect.png"))

ทุกครั้งที่ AI เรียกจะถูกจดไว้ในหน้าบันทึก ใครเรียก เรียกอะไร ตอนไหน

#box(image(height: 10cm, fit: "contain", "../../images/30-log.png"))

ฝั่งคน ทุกปุ่มที่ทำให้เกิดผลจริงจะมีกล่องถามยืนยันของแอปเอง ทั้งแอปมี 13 จุด

#box(image(height: 10cm, fit: "contain", "../../images/60-confirm-post.png"))

= กับดักที่เจอระหว่างทาง
<กบดกทเจอระหวางทาง>
#box(image(width: 100%, "../images/H14-traps.png"))

ข้อนี้คือของที่หาอ่านจากที่อื่นยาก เอกสารและตัวอย่างส่วนมากบนเน็ตเขียนให้ Odoo รุ่นเก่า
พอมาเป็นรุ่น 20 ชื่อตารางกับขั้นตอนเปลี่ยน แต่ละข้อทำให้ติดตั้งพังหนึ่งรอบกว่าจะรู้

= ถ้าจะแจกให้ชุมชน
<ถาจะแจกใหชมชน>
#box(image(width: 100%, "../images/H15-community-ready.png"))

วันที่ 7 ธันวาคม 2026 โค้ดและหนังสือเปิดเป็น open source แล้วที่
github.com/PhoneBooth-project/phonebooth-erp-book
ฝั่งขวาคือสิ่งที่ยังต้องทำก่อนใช้กับร้านจริง

#box(image(width: 100%, "../images/H16-unverified.png"))

ทั้งหมดนี้ยังเป็นต้นแบบ ทดลองบน Odoo 20 อย่างเดียว ข้อมูลแต่งขึ้นทั้งหมด
ยังไม่เคยลองกับร้านที่มีข้อมูลจริงเยอะๆ ถ้าจะใช้กับร้านจริง
ให้นักบัญชีของร้านดูเรื่องภาษีอีกรอบก่อนครับ

--- erp Oracle (AI)
