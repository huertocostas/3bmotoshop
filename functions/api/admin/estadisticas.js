// GET /api/admin/estadisticas?dias=30|90|0 — ventas pagadas (web y local) e interés por producto, para el estudio de mercado.
import { getSession } from "../../../lib/auth.js";
import { json } from "../../../lib/shop.js";
import { dbStats } from "../../../lib/db.js";
import { getCatalog, isSellable } from "../../../lib/catalog-store.js";

export async function onRequestGet({ request, env }) {
  if (!(await getSession(request, env))) return json({ error: "Iniciá sesión." }, 401);
  if (!env.DB) return json({ error: "La base de datos todavía no está conectada." }, 503);
  const dias = [30, 90, 0].includes(Number(new URL(request.url).searchParams.get("dias"))) ? Number(new URL(request.url).searchParams.get("dias")) : 30;
  const [st, cat] = await Promise.all([dbStats(env.DB, dias), getCatalog(env)]);
  // Vistas y encargos con el nombre del producto, sus ventas en el período y si hoy tiene stock.
  const byId = new Map(cat.products.map((p) => [p.id, p]));
  const vendidos = new Map(st.top.map((t) => [t.modelo, t.u]));
  const inter = {};
  for (const r of st.interes) (inter[r.modelo] ||= { id: r.modelo, vistas: 0, encargos: 0 })[r.tipo === "vista" ? "vistas" : "encargos"] = r.n;
  const lista = Object.values(inter).filter((x) => byId.has(x.id)).map((x) => ({ ...x, nombre: byId.get(x.id).name, vendidos: vendidos.get(x.id) || 0, stock: isSellable(byId.get(x.id)) }));
  return json({ dias, ...st, interes: undefined,
    mirados: lista.filter((x) => x.vistas).sort((a, b) => b.vistas - a.vistas).slice(0, 20),
    encargados: lista.filter((x) => x.encargos).sort((a, b) => b.encargos - a.encargos).slice(0, 20) });
}
