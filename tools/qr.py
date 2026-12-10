"""Genera il QR (PNG ad alta risoluzione) e il foglio A5 da stampare, poi verifica che il QR decodifichi l'URL giusto."""
import json
from pathlib import Path
import qrcode
from qrcode.constants import ERROR_CORRECT_H
from reportlab.lib.pagesizes import A5
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor
from reportlab.pdfgen import canvas

radice = Path(__file__).resolve().parent.parent
url = json.loads((radice / "config" / "deploy.json").read_text())["sito"]
titolo = json.loads((radice / "config" / "pubblico.json").read_text())["titolo"]
out = radice / "stampa"

qr = qrcode.QRCode(error_correction=ERROR_CORRECT_H, box_size=40, border=4)
qr.add_data(url)
qr.make(fit=True)
png = out / "qr.png"
qr.make_image(fill_color="black", back_color="white").save(png)

L, H = A5
c = canvas.Canvas(str(out / "qr-A5.pdf"), pagesize=A5)
c.setTitle(titolo)
rosso, scuro = HexColor("#8f1f1a"), HexColor("#2a1410")
c.setFillColor(rosso)
c.rect(0, H - 9 * mm, L, 9 * mm, stroke=0, fill=1)
c.rect(0, 0, L, 9 * mm, stroke=0, fill=1)
c.setFillColor(scuro)
c.setFont("Times-Bold", 38)
c.drawCentredString(L / 2, H - 30 * mm, titolo)
c.setFont("Times-Italic", 17)
c.drawCentredString(L / 2, H - 39 * mm, "…e al formaggio")
lato = 96 * mm
c.drawImage(str(png), (L - lato) / 2, H - 143 * mm, lato, lato)
c.setFillColor(rosso)
c.setFont("Times-Bold", 27)
c.drawCentredString(L / 2, H - 157 * mm, "Inquadra, stima, vinci")
c.setFillColor(scuro)
c.setFont("Helvetica", 9.5)
c.drawCentredString(L / 2, H - 168 * mm, "Se il QR non funziona, scrivi questo indirizzo nel browser:")
c.setFont("Courier-Bold", 9.5)
c.drawCentredString(L / 2, H - 174 * mm, url)
logo = radice / "public" / "logo.jpg"
c.drawImage(str(logo), (L - 34 * mm) / 2, 12 * mm, 34 * mm, 17.8 * mm, preserveAspectRatio=True)
c.save()

# verifica: decodifico sia il PNG sia il QR dentro al PDF renderizzato
import cv2, fitz
det = cv2.QRCodeDetector()
letto_png = det.detectAndDecode(cv2.imread(str(png)))[0]
pagina = fitz.open(str(out / "qr-A5.pdf"))[0]
anteprima = Path("/tmp") / "qr_anteprima.png"
pagina.get_pixmap(dpi=200).save(str(anteprima))
letto_pdf = det.detectAndDecode(cv2.imread(str(anteprima)))[0]
print("URL atteso :", url)
print("dal PNG    :", letto_png, "OK" if letto_png == url else "ERRORE")
print("dal PDF    :", letto_pdf, "OK" if letto_pdf == url else "ERRORE")
assert letto_png == url and letto_pdf == url
