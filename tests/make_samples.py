"""Sample files for the tests: normal, rotated, scanned, locked, form, broken, photos."""
import sys, io, subprocess
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from PIL import Image, ImageDraw, ImageFilter
import random
o = sys.argv[1]
def pdf(name, n, label):
    c = canvas.Canvas(f"{o}/{name}", pagesize=(595, 842))
    for i in range(1, n + 1):
        c.setFont("Helvetica-Bold", 30); c.drawString(60, 760, f"{label} page {i}")
        c.setFont("Helvetica", 13)
        for k in range(24): c.drawString(60, 710 - k * 24, f"Line {k+1} of the sample text on page {i}, invoice total 1,250.00")
        c.showPage()
    c.save()
pdf("alpha.pdf", 5, "Alpha"); pdf("beta.pdf", 3, "Beta")
for r in (90, 180, 270):
    pdf("t.pdf", 2, f"Turned{r}"); subprocess.run(["qpdf", f"--rotate=+{r}", f"{o}/t.pdf", f"{o}/rot{r}.pdf"], check=True)
random.seed(1)
def photo(w, h):
    im = Image.effect_noise((w // 6, h // 6), 60).resize((w, h)).convert("RGB")
    d = ImageDraw.Draw(im)
    for _ in range(60):
        x, y = random.randrange(w), random.randrange(h); d.ellipse((x, y, x + w // 8, y + w // 8), fill=tuple(random.randrange(256) for _ in range(3)))
    return im.filter(ImageFilter.GaussianBlur(1))
a = photo(3000, 2000); a.save(f"{o}/photo1.jpg", quality=95); photo(1600, 2200).save(f"{o}/photo2.jpg", quality=95)
ex = Image.Exif(); ex[0x0112] = 6; a.resize((900, 600)).save(f"{o}/phone.jpg", quality=90, exif=ex)
Image.new("RGBA", (600, 300), (20, 80, 200, 120)).save(f"{o}/clear.png")
from reportlab import rl_config
for name, a85 in (("scan.pdf", 0), ("scan85.pdf", 1)):
  rl_config.useA85 = a85; c = canvas.Canvas(f"{o}/{name}", pagesize=(595, 842))
  for i in range(2):
    c.drawImage(f"{o}/photo2.jpg", 30, 60, 535, 735); c.setFont("Helvetica", 14); c.drawString(60, 30, f"Real text under scan {i+1}"); c.showPage()
  c.save()
c = canvas.Canvas(f"{o}/form.pdf", pagesize=(595, 842)); f = c.acroForm
c.drawString(60, 740, "Name"); f.textfield(name="full_name", x=160, y=730, width=250, height=24)
c.drawString(60, 690, "I agree"); f.checkbox(name="agree", x=160, y=685, size=20)
c.drawString(60, 640, "Country"); f.choice(name="country", x=160, y=630, width=150, height=24, value="UAE", options=["UAE", "UK", "USA"]); c.save()
subprocess.run(["qpdf", "--encrypt", "open123", "open123", "256", "--", f"{o}/alpha.pdf", f"{o}/locked.pdf"], check=True)
b = open(f"{o}/alpha.pdf", "rb").read(); open(f"{o}/broken.pdf", "wb").write(b"%PDF-1.4\nnot really a pdf " + b[:300])
open(f"{o}/fake.docx", "wb").write(b"PK\x03\x04 sample")
s = Image.new("RGB", (900, 400), (235, 232, 225)); d = ImageDraw.Draw(s); d.line([(100, 250), (250, 100), (330, 280), (480, 120), (600, 260), (780, 180)], fill=(25, 30, 60), width=9); s.save(f"{o}/sig.jpg")
