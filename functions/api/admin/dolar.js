// POST /api/admin/dolar { dolar } — el dueño carga el dólar del día y se recalculan los precios en pesos de todos los productos.
// Lo pueden usar el administrador y los usuarios del local.
import { getSession, sameOrigin } from "../../../lib/auth.js";
import { getCatalog, saveCatalog } from "../../../lib/catalog-store.js";
import { logAction } from "../../../lib/audit.js";
import { json, money } from "../../../lib/shop.js";

export async function onRequestPost({ request, env }) {
  const s = sameOrigin(request) && (await getSession(request, env));
  if (!s) return json({ error: "Iniciá sesión." }, 401);
  const body = await request.json().catch(() => null);
  const dolar = Math.round(Number(body?.dolar) * 100) / 100;
  if (!(dolar >= 100 && dolar <= 100000)) return json({ error: "Poné un valor de dólar válido, por ejemplo 1.200." }, 400);
  try {
    const cur = await getCatalog(env);
    // La primera vez, cada producto sin precio en dólares lo toma de su precio actual: ese día la página no cambia.
    const toUsd = (n) => Math.round((n / dolar) * 100) / 100;
    const products = cur.products.map((p) => ({ ...p, usd: p.usd || toUsd(p.price), mayUsd: p.mayUsd || (p.may ? toUsd(p.may) : null), v2Usd: p.v2Usd || (p.v2 ? toUsd(p.v2) : null) }));
    const dolarFecha = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Cordoba" });
    const saved = await saveCatalog(env, { ...cur, products }, cur.version, { dolar, dolarFecha });
    await logAction(env, s, "dolar", [`Dólar: ${cur.dolar ? money(cur.dolar) : "sin cargar"} → ${money(dolar)}. Precios en pesos recalculados.`], { version: saved.version });
    return json({ ok: true, version: saved.version, dolar, dolarFecha });
  } catch (e) {
    return json({ error: e.message }, e.status || 400);
  }
}
