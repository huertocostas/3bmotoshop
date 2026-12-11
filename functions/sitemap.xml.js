// GET /sitemap.xml — páginas fijas + el link propio de cada producto a la venta, para Google.
import { getCatalog } from "../lib/catalog-store.js";
import { productPath } from "../lib/render.js";

export async function onRequestGet({ request, env }) {
  const o = new URL(request.url).origin;
  let cat = null;
  try { cat = await getCatalog(env); } catch {}
  const dia = (cat?.updatedAt ? new Date(cat.updatedAt) : new Date()).toISOString().slice(0, 10);
  const urls = ["/", "/legal", "/arrepentimiento"].map((p) => [o + p, dia])
    .concat((cat?.products || []).filter((p) => p.active !== false).map((p) => [o + productPath(p), dia]));
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map(([u, d]) => `<url><loc>${u}</loc><lastmod>${d}</lastmod></url>`).join("") + "</urlset>";
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
