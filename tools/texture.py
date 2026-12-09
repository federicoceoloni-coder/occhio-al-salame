"""Ricava dalle foto scontornate le texture per i modelli procedurali → public/tex/."""
from pathlib import Path
from PIL import Image
import numpy as np

radice = Path(__file__).resolve().parent.parent
src = radice / "foto" / "scontornate"
out = radice / "public" / "tex"

# --- salame: rettangolo centrale tutto opaco, ruotato (x = giro, y = lunghezza) ---
s = Image.open(src / "salame.png")
a = np.array(s.getchannel("A")) > 250
W, H = s.size
x0, x1 = int(W * 0.10), int(W * 0.90)
righe = np.where(a[:, x0:x1].all(axis=1))[0]
y0, y1 = righe.min(), righe.max()
corpo = s.crop((x0, y0, x1, y1)).convert("RGB")
print("salame corpo", (x0, y0, x1, y1), "di", s.size)
corpo.rotate(90, expand=True).resize((256, 1024), Image.LANCZOS).save(out / "salame.webp", quality=86, method=6)

# --- formaggio: faccia superiore (ellisse → quadrato) e crosta laterale ---
f = Image.open(src / "formaggio.png")
W, H = f.size
print("formaggio", f.size)
# Coordinate lette dalla foto scontornata (1359x867): ellisse della faccia superiore e fascia frontale.
f.crop((60, 12, 1320, 245)).convert("RGB").resize((512, 512), Image.LANCZOS).save(out / "formaggio_sopra.webp", quality=84, method=6)
f.crop((240, 340, 1120, 800)).convert("RGB").resize((1024, 512), Image.LANCZOS).save(out / "formaggio_lato.webp", quality=84, method=6)
