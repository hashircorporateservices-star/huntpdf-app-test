"""Checks the files the iPhone app saved. python3 tests/ios_files.py <app data folder>"""
import sys, os, glob, io
from pypdf import PdfReader
from PIL import Image
F = {os.path.basename(p): p for p in glob.glob(sys.argv[1] + "/**/HuntPDF/*", recursive=True) if os.path.isfile(p)}; bad = 0
print(len(F), "files saved on the device")
for n, p in sorted(F.items()):
    try:
        if n.endswith(".pdf"):
            r = PdfReader(p); lock = r.is_encrypted
            if lock: assert r.decrypt("wrong") == 0 and r.decrypt("secret1"), "password"
            info = f"{len(r.pages)} pages" + (", opens only with its password" if lock else "")
        elif n.endswith((".jpg", ".png", ".webp")): i = Image.open(p); i.load(); info = f"{i.format} {i.size}"
        else: info = {b"PK": "Office file"}.get(open(p, "rb").read(2), "other")
        print("  ok", n, os.path.getsize(p), info)
    except Exception as e: bad += 1; print("  BAD", n, repr(e)[:200])
sys.exit(bad > 0 or len(F) < 10)
