// GET /api/admin/ventas — visitas, ventas, stock bajo y más vendidos (vistas de gestion_cascos).
// POST { id, estado } — marca una venta como 'pagada' (descuenta stock) o 'cancelada' (si estaba pagada, lo devuelve).
// Cada cambio queda en el registro de movimientos.
import { getSession, sameOrigin } from "../../../lib/auth.js";
import { json, money } from "../../../lib/shop.js";
import { dbAdminReport, dbSetSaleState, dbSetConsulta, dbGetSale, saleCode, dbVisitStats } from "../../../lib/db.js";
import { logAction } from "../../../lib/audit.js";

export async function onRequestGet({ request, env }) {
  if (!(await getSession(request, env))) return json({ error: "Iniciá sesión." }, 401);
  if (!env.DB) return json({ error: "La base de datos todavía no está conectada." }, 503);
  const [report, visitas] = await Promise.all([dbAdminReport(env.DB), dbVisitStats(env.DB).catch(() => null)]);
  return json({ ...report, visitas });
}

export async function onRequestPost({ request, env }) {
  const s = sameOrigin(request) && (await getSession(request, env));
  if (!s) return json({ error: "Iniciá sesión." }, 401);
  if (!env.DB) return json({ error: "La base de datos todavía no está conectada." }, 503);
  const body = await request.json().catch(() => ({}));
  if (body.consulta) { // consulta mayorista: marcar respondida o volver a nueva
    const cid = parseInt(body.consulta, 10);
    if (!cid || !["nueva", "respondida"].includes(body.estado)) return json({ error: "Pedido inválido." }, 400);
    const changed = await dbSetConsulta(env.DB, cid, body.estado);
    if (changed) await logAction(env, s, "consulta", [`Consulta mayorista M-${String(cid).padStart(4, "0")}: ${body.estado === "respondida" ? "marcada como respondida" : "marcada como sin responder"}`]);
    return json({ ok: true, changed });
  }
  const id = parseInt(body.id, 10);
  if (!id || !["pagada", "cancelada"].includes(body.estado)) return json({ error: "Pedido inválido." }, 400);
  const before = await dbGetSale(env.DB, id);
  const changed = await dbSetSaleState(env.DB, id, body.estado);
  if (changed) {
    const extra = body.estado === "pagada" ? " (se descontó el stock)" : before?.estado === "pagada" ? " (se devolvió el stock)" : "";
    await logAction(env, s, "venta", [`Venta ${saleCode(id)}${before ? ` de ${money(before.total)}` : ""}: ${before?.estado || "?"} → ${body.estado}${extra}`]);
  }
  return json({ ok: true, changed });
}
