#!/usr/bin/env python3
"""99-appendix.md: the full source of the app, read from git HEAD of erp-oracle (no checkout change).
Ports are masked (:<port>) and nothing that names a machine is included (book rule: no ports, hosts, keys)."""
import re, subprocess, pathlib
REPO = pathlib.Path("/opt/Code/github.com/laris-co/erp-oracle")
LAB = "ψ/lab/"
GROUPS = [
 ("pb_ai_native: ประตูให้ AI (MCP, OAuth, รั้ว, บันทึก)", "cat-lab-ltd/addons/pb_ai_native"),
 ("pb_ledger: ภาษีไทย ใบแจ้งหนี้ รั้วรับเงิน", "cat-lab-ltd/addons/pb_ledger"),
 ("pb_shipping: ขนส่งและเส้นทางพัสดุ", "cat-lab-ltd/addons/pb_shipping"),
 ("ข้อมูลสมมติของร้าน", "cat-lab-ltd/seed"),
 ("แอป: ui-kit", ["cat-lab-ltd/ui-kit/index.html", "cat-lab-ltd/ui-kit/topbar.js", "cat-lab-ltd/ui-kit/app.js", "cat-lab-ltd/ui-kit/src/catlab.css"]),
 ("ประตูหน้า: nginx", ["odoo20-sme-demo/ui.nginx.conf"]),
 ("sme_demo: ร้านอาหารตัวอย่าง (อีกห้องทดลอง)", "odoo20-sme-demo/addons/sme_demo"),
 ("สคริปต์ติดตั้งและทดสอบ", ["odoo20-sme-demo/odoo/Dockerfile", "odoo20-sme-demo/odoo/odoo.conf.template",
   "odoo20-sme-demo/scripts/_env.sh", "odoo20-sme-demo/scripts/setup.sh", "odoo20-sme-demo/scripts/install.sh",
   "odoo20-sme-demo/scripts/test.sh", "odoo20-sme-demo/scripts/backup.sh", "odoo20-sme-demo/scripts/restore-drill.sh"]),
]
LANG = {".py": "python", ".js": "js", ".html": "html", ".css": "css", ".xml": "xml", ".csv": "text", ".sh": "bash",
        ".conf": "nginx", ".template": "ini"}
def files(spec):
    if isinstance(spec, list): return spec
    out = subprocess.run(["git", "-c", "core.quotepath=false", "-C", str(REPO), "ls-files", LAB + spec], capture_output=True, text=True).stdout.split("\n")
    return sorted(f[len(LAB):] for f in out if f and not f.endswith((".png", ".jpg")))
def show(rel):
    return subprocess.run(["git", "-C", str(REPO), "show", "HEAD:" + LAB + rel], capture_output=True, text=True).stdout
head = subprocess.run(["git", "-C", str(REPO), "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
md = ["# ภาคผนวก: โค้ดเต็ม", "",
      f"โค้ดทุกไฟล์ในภาคนี้ดึงตรงจาก git ของ erp-oracle ที่ commit `{head}` ไม่ได้พิมพ์ใหม่ เลข port ถูกแทนด้วย `<port>` ตามกฎของเล่ม", ""]
total = 0
for title, spec in GROUPS:
    md += [f"## {title}", ""]
    for rel in files(spec):
        src = show(rel)
        if not src: continue
        src = re.sub(r"(?<=:)\d{4,5}\b", "<port>", src)
        src = re.sub(r"(?<=port )\d{4,5}\b", "<port>", src)
        n = src.count("\n"); total += n
        ext = pathlib.Path(rel).suffix or pathlib.Path(rel).name
        lang = LANG.get(ext, "text" if rel.endswith("Dockerfile") is False else "dockerfile")
        md += [f"### `{rel}` ({n} บรรทัด)", "", f"```{lang}", src.rstrip("\n"), "```", ""]
md.insert(4, f"รวม {total:,} บรรทัด")
md.insert(5, "")
pathlib.Path(__file__).resolve().parent.parent.joinpath("99-appendix.md").write_text("\n".join(md) + "\n")
print("appendix lines", total)
