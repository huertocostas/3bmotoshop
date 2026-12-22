// GET /p/<nombre>-<id> — link propio de cada producto: el inicio con la ficha del producto abierta,
// y título, descripción, foto y datos de producto propios para Google y para la vista previa en WhatsApp.
import { getCatalog, isSellable, lista } from "../../lib/catalog-store.js";
import { productPath, imgUrl } from "../../lib/render.js";
import { money } from "../../lib/shop.js";
import { onRequestGet as home } from "../index.js";

export async function onRequestGet(ctx) {
  const { request, env, params } = ctx;
  const url = new URL(request.url);
  const id = String(params.slug).split("-").pop();
  let p;
  try { p = (await getCatalog(env)).products.find((x) => x.id === id); } catch {}
  if (!p) return Response.redirect(url.origin + "/#catalogo", 302); // producto borrado o pausado (sin stock sigue con su link)
  const path = productPath(p);
  if (url.pathname !== path) return Response.redirect(url.origin + path, 301); // cambió el nombre: link canónico

  const res = await home({ ...ctx, request: new Request(url.origin + "/", request) });
  if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return res; // incluye modo suspendido

  const full = url.origin + path;
  const title = `${p.name} · ${money(lista(p.price))} · 3B Moto Shop`;
  const desc = `${p.name}${p.desc ? ": " + p.desc : ""}. ${money(lista(p.price))}${p.sizes?.length ? ", talles " + p.sizes.join(", ") : ""}. Comprá online o retiralo en Av. Moreno Sur 652, Santiago del Estero.`;
  // La vista previa de WhatsApp no siempre muestra WebP: las fotos del catálogo tienen copia JPG (img/p/*-480.jpg).
  // shortcut: las fotos subidas desde el panel (media/) no tienen JPG y van en WebP; generarlo al subir si la vista previa falla.
  const img = !p.img ? url.origin + "/og.jpg" : url.origin + imgUrl(p, 480, "jpg");
  const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.desc || undefined, image: img, url: full,
    brand: { "@type": "Brand", name: p.brand === "Accesorios" ? "3B Moto Shop" : p.brand.split(" ")[0] },
    offers: { "@type": "Offer", price: lista(p.price), priceCurrency: "ARS", availability: `https://schema.org/${isSellable(p) ? "InStock" : "OutOfStock"}`, url: full,
      seller: { "@type": "Organization", name: "3B Moto Shop" } } }).replace(/</g, "\\u003c");
  const set = (v) => ({ element(el) { el.setAttribute("content", v); } });
  return new HTMLRewriter()
    .on("title", { element(el) { el.setInnerContent(title); } })
    .on('meta[name="description"]', set(desc))
    .on('link[rel="canonical"]', { element(el) { el.setAttribute("href", full); } })
    .on('meta[property="og:type"]', set("product"))
    .on('meta[property="og:title"], meta[name="twitter:title"]', set(title))
    .on('meta[property="og:description"], meta[name="twitter:description"]', set(desc))
    .on('meta[property="og:url"]', set(full))
    .on('meta[property="og:image"], meta[name="twitter:image"]', set(img))
    .on('meta[property="og:image:width"]', { element(el) { if (p.img?.startsWith("img/p/")) el.setAttribute("content", "480"); else el.remove(); } })
    .on('meta[property="og:image:height"]', { element(el) { if (p.img?.startsWith("img/p/")) el.setAttribute("content", "600"); else el.remove(); } })
    .on('meta[property="og:image:alt"]', set(p.name))
    .on("head", { element(el) { el.append(`<script type="application/ld+json">${ld}</script>`, { html: true }); } })
    .transform(res);
}
