// Arma el HTML de la sección #catalogo a partir del catálogo guardado (mismo marcado que tools/build_catalog.py).
import { isSellable, guessCategoria, TALLES, lista } from "./catalog-store.js";
import FOTOS from "./fotos.js";

const WA = "543856229058";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (n) => "$ " + Math.round(n).toLocaleString("es-AR");
export const slug = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2z"/></svg>';

// Link propio de cada producto: /p/<nombre>-<id>. El id manda; el nombre es solo para que se lea lindo.
export const productPath = (p) => `/p/${slug(p.name)}-${p.id}`;

// Fotos del catálogo con el nombre del casco en la URL (functions/fotos); las subidas desde el panel quedan en /media.
export const imgUrl = (p, w, ext = "webp") => (!p.img ? "" : p.img.startsWith("img/p/") ? `/fotos/${slug(p.name)}-${p.img.slice(6)}-${w}.${ext}` : `/${p.img}-${w}.webp`);

// Buscador y filtros del catálogo (los aplica el script de public/index.html sobre los data-* de cada tarjeta).
const CAT_LABEL = { Integral: "Integral", Modular: "Rebatible", Cross: "Cross", Accesorios: "Accesorios" };
function finder(items) {
  const cats = Object.keys(CAT_LABEL).filter((c) => items.some((p) => (p.categoria || guessCategoria(p)) === c));
  const talles = TALLES.filter((t) => items.some((p) => p.sizes?.includes(t)));
  return `<div class="finder" role="search" aria-label="Buscar en el catálogo">
      <input type="search" id="fQ" placeholder="Buscar modelo, marca o color" aria-label="Buscar modelo, marca o color" autocomplete="off">
      <div class="finder__row">
        <div class="chips" role="group" aria-label="Tipo"><button type="button" data-fcat="" aria-pressed="true">Todos</button>${cats.map((c) => `<button type="button" data-fcat="${c}" aria-pressed="false">${CAT_LABEL[c]}</button>`).join("")}</div>
        <select id="fTalle" aria-label="Talle"><option value="">Cualquier talle</option>${talles.map((t) => `<option>${t}</option>`).join("")}</select>
        <select id="fPrecio" aria-label="Precio"><option value="">Cualquier precio</option>${[150000, 200000, 250000].map((n) => `<option value="${n}">Hasta ${money(n)}</option>`).join("")}</select>
      </div>
      <p class="finder__res" id="fRes" aria-live="polite"></p>
    </div>`;
}

// Los productos sin stock o apagados en el panel siguen en la página como "No disponible", con botón para pedirlos por WhatsApp.
const listed = () => true;
// Galería de la ficha: si el producto tiene fotos extra del panel, la principal más esas; si no, la de Treinta (lib/fotos.js),
// salvo que el panel haya cambiado la foto principal. Las rutas con "/" son de la web (img/p, media); las otras, claves de Treinta.
const gallery = (p) => (p.fotos?.length ? [p.img, ...p.fotos].filter(Boolean) : FOTOS[p.id] && !p.img.startsWith("media/") ? FOTOS[p.id] : null);
export function renderCatalog(cat, siteUrl) {
  const sellable = cat.products.filter(isSellable), shown = cat.products.filter(listed);
  const blocks = [], ld = [];
  for (const brand of cat.brands) {
    const items = shown.filter((p) => p.brand === brand).sort((a, b) => isSellable(b) - isSellable(a) || a.price - b.price || a.name.localeCompare(b.name));
    if (!items.length) continue;
    const onSale = items.filter(isSellable);
    const s = slug(brand);
    const cards = items.map((p) => {
      const off = !isSellable(p);
      const msg = off ? `Hola! Vi en la web el ${p.name} como no disponible. ¿Lo pueden conseguir? Mi talle es: ` : `Hola! Me interesa el ${p.name} (${money(lista(p.price))}) que vi en la web. ¿Hay stock?`;
      const wa = `https://wa.me/${WA}?text=${encodeURIComponent(msg)}`;
      const img = p.img
        ? `<img src="${imgUrl(p, 480)}" srcset="${imgUrl(p, 320)} 320w, ${imgUrl(p, 480)} 480w" sizes="(max-width:700px) 46vw, (max-width:1020px) 30vw, 280px" width="480" height="600" loading="lazy" decoding="async" alt="${esc(p.name)}">`
        : "";
      ld.push({ "@type": "Product", name: p.name, brand: { "@type": "Brand", name: brand === "Accesorios" ? "3B Moto Shop" : brand.split(" ")[0] },
        image: p.img ? `${siteUrl}/${imgUrl(p, 480).replace(/^\//, "")}` : undefined, url: siteUrl + productPath(p), description: p.desc || undefined,
        offers: { "@type": "Offer", price: lista(p.price), priceCurrency: "ARS", availability: `https://schema.org/${off ? "OutOfStock" : "InStock"}` } });
      return `<article class="prod${off ? " prod--off" : ""}" data-id="${esc(p.id)}"${p.may ? ` data-pmay="${p.may}"` : ""} data-cat="${esc(p.categoria || guessCategoria(p))}" data-price="${lista(p.price)}" data-base="${p.price}"${p.v2 ? ` data-v2="${p.v2}"` : ""}><div class="prod__img" role="button" tabindex="0" aria-label="Ver fotos de ${esc(p.name)}"${gallery(p) ? ` data-fotos="${esc(gallery(p).join(","))}"` : ""}>${img}${off ? `<span class="off-badge">No disponible</span>` : ""}</div><div class="prod__body"><h4><a href="${productPath(p)}">${esc(p.name)}</a></h4>${p.desc ? `<p>${esc(p.desc)}</p>` : ""}` +
        (!off && p.sizes && p.sizes.length ? `<div class="sz" role="group" aria-label="Elegí talle">${p.sizes.map((t) => `<button type="button" aria-pressed="false">${esc(t)}</button>`).join("")}</div>` : "") +
        (!off && p.v2 ? `<div class="vis" role="group" aria-label="Elegí visores"><button type="button" aria-pressed="true" data-vis="1">1 visor</button><button type="button" aria-pressed="false" data-vis="2">2 visores</button></div>` : "") +
        `<div class="prod__foot"><div class="pr"><span class="price">${money(p.price)}</span> <span class="price-tag">transferencia o efectivo</span><span class="price-alt">Con tarjeta ${money(lista(p.price))}</span></div>${p.may ? `<span class="price-may">Mayorista ${money(p.may)}</span>` : ""}<div class="prod__act">` +
        (off ? `<a class="pedir" href="${esc(wa)}" target="_blank" rel="noopener" aria-label="Encargar por WhatsApp: ${esc(p.name)}">Encargalo</a></div></div></div></article>` :
        `<button class="add" type="button" data-id="${esc(p.id)}" data-sizes="${p.sizes === null ? "" : p.sizes.join(",")}" aria-label="Agregar ${esc(p.name)}">Agregar</button>` +
        `<a class="ask" href="${esc(wa)}" target="_blank" rel="noopener" aria-label="Consultar por WhatsApp: ${esc(p.name)}" title="Consultar por WhatsApp">${WA_ICON}</a></div></div></div></article>`);
    }).join("");
    const n = items.length;
    // Cada marca es una fila de fotos que se desliza de costado; las flechas van a los costados de la fila y solo se ven en compu, al pasar el mouse.
    blocks.push(`<section class="brand" id="m-${s}" aria-label="${esc(brand)}"><div class="brand__head"><h3>${esc(brand)}</h3><p class="mono">${n} ${n === 1 ? "modelo" : "modelos"}${onSale.length ? ` · desde ${money(onSale[0].price)}` : ""}</p></div><div class="brow"><button type="button" class="rarr prev" data-row="-1" aria-label="Ver anteriores de ${esc(brand)}">‹</button><div class="grid">${cards}</div><button type="button" class="rarr next" data-row="1" aria-label="Ver más de ${esc(brand)}">›</button></div></section>`);
  }
  const fecha = cat.updatedAt ? new Date(cat.updatedAt).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Cordoba" }) : null;
  const ldjson = JSON.stringify({ "@context": "https://schema.org", "@type": "ItemList", name: "Catálogo 3B Moto Shop",
    itemListElement: ld.map((item, i) => ({ "@type": "ListItem", position: i + 1, item })) }).replace(/</g, "\\u003c");
  return `<section class="sec" id="catalogo" style="padding-top:0">
  <div class="wrap">
    <div class="sec__head rv">
      <h2>Catálogo</h2>
    </div>
    <p class="cat-hint"><span class="cuotas">Deslizá cada marca para ver todos los modelos. Cuotas con Mercado Pago.</span></p>
    ${finder(shown)}
    <div class="brands-list">${blocks.join("")}</div>
    <p class="finder__none" id="fNone" hidden>No encontramos productos con esos filtros. <a href="https://wa.me/${WA}" target="_blank" rel="noopener">Consultanos por WhatsApp</a>, puede que lo tengamos en el local.</p>
    <p class="cat-note">Precios${fecha ? ` actualizados al ${fecha}` : ""}. Pueden cambiar sin aviso: consultá stock y talle por WhatsApp antes de comprar.</p>
  </div>
  <script type="application/ld+json">${ldjson}</script>
</section>`;
}
