// GET /api/admin/catalog — catálogo completo para editar. PUT — guarda el catálogo (con control de versión).
// El rol "local" (dueño del local) solo puede cambiar disponibilidad, stock y precio: el resto se ignora.
// Cada guardado queda en el registro de movimientos con el antes y el después.
import { getSession, sameOrigin } from "../../../lib/auth.js";
import { getCatalog, saveCatalog, localEdits, cleanCatalog } from "../../../lib/catalog-store.js";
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
    const input = s.role === "admin" ? body.catalog : localEdits(current, body.catalog);
    const saved = await saveCatalog(env, input, body.version);
    const { lines, changes } = diffCatalog(current, cleanCatalog({ ...input, dolar: current.dolar ?? null }));
    if (lines.length) await logAction(env, s, "catalogo", lines, { changes, version: saved.version });
    return json({ ok: true, version: saved.version, updatedAt: saved.updatedAt });
  } catch (e) {
    return json({ error: e.message }, e.status || 400);
  }
}
