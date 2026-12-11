"""Biglietto da visita (85x55 mm) con il QR, più un foglio A4 con 10 biglietti e segni di taglio. Verifica il QR."""
import json, warnings
from pathlib import Path
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor
from reportlab.pdfgen import canvas

radice = Path(__file__).resolve().parent.parent
url = json.loads((radice / "config" / "deploy.json").read_text())["sito"]
titolo = json.loads((radice / "config" / "pubblico.json").read_text())["titolo"]
out = radice / "stampa"
qr = str(out / "qr.png")
logo = str(radice / "public" / "logo.jpg")
L, H = 85 * mm, 55 * mm
ROSSO, SCURO = HexColor("#8f1f1a"), HexColor("#2a1410")


def biglietto(c, x, y):
    """Disegna un biglietto con l'angolo in basso a sinistra in (x, y)."""
    c.setFillColor(ROSSO)
    c.rect(x, y + H - 3 * mm, L, 3 * mm, stroke=0, fill=1)
    c.rect(x, y, L, 3 * mm, stroke=0, fill=1)
    lato = 38 * mm
    c.drawImage(qr, x + 4 * mm, y + (H - lato) / 2, lato, lato)
    cx = x + 4 * mm + lato + (L - lato - 5 * mm) / 2  # centro della colonna di testo
    c.setFillColor(SCURO)
    c.setFont("Times-Bold", 13)
    c.drawCentredString(cx, y + H - 11.5 * mm, "Occhio al Salame…")
    c.setFont("Times-BoldItalic", 12)
    c.drawCentredString(cx, y + H - 16.8 * mm, "…e al formaggio!")
    c.setFillColor(ROSSO)
    c.setFont("Times-Bold", 12.5)
    for i, riga in enumerate(["Inquadra", "il QR Code", "per giocare!"]):
        c.drawCentredString(cx, y + H - 25 * mm - i * 5.2 * mm, riga)
    c.drawImage(logo, cx - 11 * mm, y + 5 * mm, 22 * mm, 11.5 * mm, preserveAspectRatio=True)


# 1) biglietto singolo, pagina grande quanto il biglietto
c = canvas.Canvas(str(out / "biglietto-qr.pdf"), pagesize=(L, H))
c.setTitle(titolo + " - biglietto")
biglietto(c, 0, 0)
c.save()

# 2) foglio A4 con 10 biglietti (2 colonne x 5 righe) e segni di taglio
W4, H4 = A4
c = canvas.Canvas(str(out / "biglietti-qr-A4.pdf"), pagesize=A4)
c.setTitle(titolo + " - 10 biglietti")
x0, y0 = (W4 - 2 * L) / 2, (H4 - 5 * H) / 2
for r in range(5):
    for k in range(2):
        biglietto(c, x0 + k * L, y0 + r * H)
c.setStrokeColor(HexColor("#999999"))
c.setLineWidth(0.3)
for k in range(3):  # segni verticali sopra e sotto
    x = x0 + k * L
    c.line(x, y0 - 6 * mm, x, y0 - 1.5 * mm)
    c.line(x, y0 + 5 * H + 1.5 * mm, x, y0 + 5 * H + 6 * mm)
for r in range(6):  # segni orizzontali a sinistra e a destra
    y = y0 + r * H
    c.line(x0 - 6 * mm, y, x0 - 1.5 * mm, y)
    c.line(x0 + 2 * L + 1.5 * mm, y, x0 + 2 * L + 6 * mm, y)
c.save()

# verifica: il QR del biglietto, renderizzato alla dimensione di stampa, decodifica l'URL giusto
warnings.simplefilter("ignore")
import cv2, fitz
det = cv2.QRCodeDetector()
for nome in ("biglietto-qr.pdf", "biglietti-qr-A4.pdf"):
    png = Path("/tmp") / (nome + ".png")
    fitz.open(str(out / nome))[0].get_pixmap(dpi=300).save(str(png))
    img = cv2.imread(str(png))
    if nome.startswith("biglietti"):  # nel foglio controllo il primo biglietto in alto a sinistra
        h, w = img.shape[:2]
        img = img[int(h * 0.02):int(h * 0.26), int(w * 0.08):int(w * 0.5)]
    letto = det.detectAndDecode(img)[0]
    print(nome, "→", letto, "OK" if letto == url else "ERRORE")
    assert letto == url
