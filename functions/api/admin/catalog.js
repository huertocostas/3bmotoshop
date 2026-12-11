// GET /api/admin/catalog — catálogo completo para editar. PUT — guarda el catálogo (con control de versión).
// Los usuarios del local manejan todo el catálogo (productos, fotos, precios, stock). El administrador maneja usuarios y la pausa.
// Cada guardado queda en el registro de movimientos con el antes y el después.
import { getSession, sameOrigin } from "../../../lib/auth.js";
import { getCatalog, saveCatalog, cleanCatalog } from "../../../lib/catalog-store.js";
import { logAction, diffCatalog } from "../../../lib/audit.js";
import { json } from "../../../lib/shop.js";

export async function onRequestGet({ request, env }) {
  const s = await getSession(request, env);
  if (!s) return json({ error: "Iniciá sesión." }, 401);
  const c = await getCatalog(env);
  return json({ ...c, version: c.version || 1, role: s.role, user: s.user });
}

export async function onRequestPut({ request, env }) {
  const s = sameOrigin(request) && (await getSession(request, env));
  if (!s) return json({ error: "Iniciá sesión." }, 401);
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: "Pedido inválido." }, 400);
  try {
    const current = await getCatalog(env);
    const input = body.catalog;
    // Los usuarios del local no borran productos: los apagan ("Mostrar en la página").
    const sent = new Set((Array.isArray(input?.products) ? input.products : []).map((p) => String(p?.id)));
    const falta = s.role !== "admin" && current.products.find((p) => !sent.has(p.id));
    if (falta) return json({ error: `No se pueden borrar productos: apagá "${falta.name}" para sacarlo de la página.` }, 403);
    const saved = await saveCatalog(env, input, body.version);
    const { lines, changes } = diffCatalog(current, cleanCatalog({ ...input, dolar: current.dolar ?? null }));
    if (lines.length) await logAction(env, s, "catalogo", lines, { changes, version: saved.version });
    return json({ ok: true, version: saved.version, updatedAt: saved.updatedAt });
  } catch (e) {
    return json({ error: e.message }, e.status || 400);
  }
}
