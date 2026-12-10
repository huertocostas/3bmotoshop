"""Etiquetas con QR para cada casco del local: el QR abre la ficha del producto en la pagina.

Uso: python tools/etiquetas_qr.py <carpeta de salida>   (necesita `pip install segno`)
Lee los productos de la pagina publicada, asi las etiquetas salen con lo que hay hoy.
No llevan precio a proposito: el QR muestra el precio actualizado y la etiqueta no queda vieja.
"""
import html, re, sys, urllib.request
from pathlib import Path
import segno

SITE = "https://3bmotoshop.pages.dev"
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)

# Cloudflare rechaza el user-agent por defecto de Python
req = urllib.request.Request(SITE + "/", headers={"User-Agent": "Mozilla/5.0 etiquetas-3b"})
page = urllib.request.urlopen(req, timeout=30).read().decode("utf-8")
items = []
for brand_html in re.split(r'(?=<section class="brand")', page)[1:]:
    brand = html.unescape(re.search(r"<h3[^>]*>([^<]*)</h3>", brand_html).group(1))
    for name, pid in re.findall(r'<h4>([^<]*)</h4>.*?<button class="add" type="button" data-id="([^"]+)"', brand_html, re.S):
        items.append((brand, html.unescape(name), pid))
assert items, "No encontre productos en la pagina"


def qr_svg(url):
    svg = segno.make(url, error="m").svg_inline(scale=4, border=0, dark="#000")
    return re.sub(r'width="\d+" height="\d+"', 'width="100%" height="100%"', svg, count=1)


labels = "".join(
    f'<div class="lab"><div class="qr">{qr_svg(f"{SITE}/#p-{pid}")}</div>'
    f'<div class="tx"><p class="br">{html.escape(brand)}</p><p class="nm">{html.escape(name)}</p>'
    f'<p class="sc">Escaneá y mirá fotos, talles y precio</p><p class="ft">3B Moto Shop</p></div></div>'
    for brand, name, pid in items
)
doc = f"""<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><title>Etiquetas QR 3B Moto Shop</title>
<style>
@page{{size:A4;margin:10mm 7mm}}
*{{box-sizing:border-box}}
body{{margin:0;font-family:"Segoe UI",system-ui,sans-serif;color:#111}}
.sheet{{display:grid;grid-template-columns:repeat(3,1fr)}}
.lab{{height:39mm;padding:3mm;display:flex;gap:3mm;align-items:center;border:.2mm dashed #bbb;break-inside:avoid;overflow:hidden}}
.qr{{flex:none;width:31mm;height:31mm}}
.tx{{min-width:0}}
.tx p{{margin:0}}
.br{{font-size:2.6mm;font-weight:700;letter-spacing:.03em;color:#555}}
.nm{{font-size:3.4mm;font-weight:600;line-height:1.2;margin-top:.8mm!important}}
.sc{{font-size:2.5mm;color:#333;margin-top:1.5mm!important}}
.ft{{font-size:2.3mm;color:#777;margin-top:1mm!important}}
</style></head><body><div class="sheet">{labels}</div></body></html>"""
(out / "Etiquetas QR 3B Moto Shop.html").write_text(doc, encoding="utf-8")
print(f"{len(items)} etiquetas")
