"""Scontorna le foto in foto/ → public/img/*.png (trasparenti, ritagliate). Uso: python3 tools/scontorna.py [modello]"""
import sys
from pathlib import Path
from PIL import Image
from rembg import remove, new_session

radice = Path(__file__).resolve().parent.parent
sessione = new_session(sys.argv[1] if len(sys.argv) > 1 else "isnet-general-use")
for nome in ("salame", "formaggio"):
    img = Image.open(radice / "foto" / f"{nome}.webp").convert("RGB")
    out = remove(img, session=sessione, post_process_mask=True)
    out = out.crop(out.getchannel("A").point(lambda a: 255 if a > 16 else 0).getbbox())
    out.save(radice / "foto" / "scontornate" / f"{nome}.png", optimize=True)
    print(nome, out.size)
