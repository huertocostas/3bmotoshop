// GET / — sirve index.html con la sección de catálogo armada desde el catálogo editable (KV).
// Si el catálogo no se puede leer, queda la versión estática que ya trae index.html.
import { getCatalog } from "../lib/catalog-store.js";
import { renderCatalog } from "../lib/render.js";
import { getSuspended } from "../lib/suspend.js";

export async function onRequestGet({ request, env }) {
  if (await getSuspended(env)) { // modo suspendido: página de "volvemos pronto" (503 = temporal para los buscadores)
    const p = await env.ASSETS.fetch(new URL("/pausa", request.url));
    return new Response(p.body, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "86400" } });
  }
  // Sin If-None-Match ni ETag del archivo fijo: si no, un "304 sin cambios" dejaría precios y stock viejos a quien vuelve.
  const res = await env.ASSETS.fetch(new URL("/", request.url));
  if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return res;
  let html;
  try { html = renderCatalog(await getCatalog(env), new URL(request.url).origin); } catch { return res; }
  const out = new HTMLRewriter().on("section#catalogo", { element(el) { el.replace(html, { html: true }); } }).transform(res);
  const h = new Headers(out.headers);
  h.set("cache-control", "no-cache"); h.delete("etag");
  return new Response(out.body, { status: out.status, headers: h });
}
