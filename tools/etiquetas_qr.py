"""Etiquetas con QR para el local: una de la pagina en general y una por cada marca y precio.

Uso: python tools/etiquetas_qr.py <carpeta de salida>   (necesita `pip install segno`)
Lee los productos de la pagina publicada, asi las etiquetas salen con lo que hay hoy.
Los productos de la misma marca y mismo precio comparten QR, que abre la marca; el que tiene un precio unico abre su ficha.
No llevan precio a proposito: el QR muestra el precio actualizado y la etiqueta no queda vieja.
"""
import html, re, sys, urllib.request
from pathlib import Path
import segno

SITE = "https://3bmotoshop.com.ar"
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)

# Cloudflare rechaza el user-agent por defecto de Python
req = urllib.request.Request(SITE + "/", headers={"User-Agent": "Mozilla/5.0 etiquetas-3b"})
page = urllib.request.urlopen(req, timeout=30).read().decode("utf-8")
labels = [("3B Moto Shop", "Catálogo completo", "Todos los cascos y accesorios", SITE + "/")]
total = 0
for brand_html in re.split(r'(?=<section class="brand")', page)[1:]:
    anchor, brand = map(html.unescape, re.search(r'id="(m-[^"]+)" aria-label="([^"]*)"', brand_html).groups())
    groups = {}
    for card in re.findall(r'<article class="prod.*?</article>', brand_html, re.S):
        pid, price = re.search(r'data-id="([^"]+)"', card)[1], int(re.search(r'data-base="(\d+)"', card)[1])
        name = html.unescape(re.search(r"<h4><a[^>]*>([^<]*)", card)[1])
        groups.setdefault(price, []).append((re.sub(rf"^{re.escape(brand)}\s+", "", name, flags=re.I), pid))
        total += 1
    for price, items in sorted(groups.items()):
        names = [n for n, _ in items]
        rest = [n for p, g in groups.items() if p != price for n, _ in g]
        if len(items) == 1:
            labels.append((brand, names[0], "", f"{SITE}/#p-{items[0][1]}"))
        elif not rest:
            labels.append((brand, "Todos los modelos", "", f"{SITE}/#{anchor}"))
        elif len(rest) < len(names):
            labels.append((brand, "Todos los modelos", "Menos: " + " / ".join(rest), f"{SITE}/#{anchor}"))
        else:
            labels.append((brand, " / ".join(names), "", f"{SITE}/#{anchor}"))
assert total == page.count('<article class="prod') > 0, "Quedaron productos sin etiqueta"


def qr_svg(url):
    return segno.make(url, error="m").svg_inline(border=0, dark="#000", omitsize=True)


cells = "".join(
    f'<div class="lab"><div class="qr">{qr_svg(url)}</div>'
    f'<div class="tx"><p class="br">{html.escape(brand)}</p><p class="nm">{html.escape(name)}</p>'
    + (f'<p class="nt">{html.escape(note)}</p>' if note else "")
    + '<p class="sc">Escaneá y mirá fotos, talles y precio</p><p class="ft">3bmotoshop.com.ar</p></div></div>'
    for brand, name, note, url in labels
)
doc = f"""<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><title>Etiquetas QR 3B Moto Shop</title>
<style>
@page{{size:A4;margin:8mm 7mm}}
*{{box-sizing:border-box}}
body{{margin:0;font-family:"Segoe UI",system-ui,sans-serif;color:#111}}
.sheet{{display:grid;grid-template-columns:repeat(2,1fr)}}
.lab{{height:56mm;padding:5mm;display:flex;gap:5mm;align-items:center;border:.2mm dashed #bbb;break-inside:avoid;overflow:hidden}}
.qr{{flex:none;width:44mm;height:44mm}}
.qr svg{{display:block;width:100%;height:100%}}
.tx{{min-width:0}}
.tx p{{margin:0}}
.br{{font-size:5.2mm;font-weight:700;line-height:1.1}}
.nm{{font-size:3.7mm;font-weight:600;line-height:1.2;margin-top:1.2mm!important}}
.nt{{font-size:2.6mm;line-height:1.25;color:#555;margin-top:1mm!important}}
.sc{{font-size:3mm;color:#333;margin-top:2mm!important}}
.ft{{font-size:2.8mm;font-weight:600;color:#555;margin-top:1.2mm!important}}
</style></head><body><div class="sheet">{cells}</div></body></html>"""
(out / "Etiquetas QR 3B Moto Shop.html").write_text(doc, encoding="utf-8")
print(f"{len(labels)} etiquetas para {total} productos")
for l in labels:
    print(" | ".join(l))
