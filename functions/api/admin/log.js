// /api/admin/log — registro de movimientos del panel (solo el administrador).
// GET ?user=&cursor= : lista del más nuevo al más viejo. POST { undo: key } : deshace un cambio del catálogo.
import { getSession, sameOrigin, cleanUser } from "../../../lib/auth.js";
import { getCatalog, saveCatalog, cleanCatalog } from "../../../lib/catalog-store.js";
import { listLog, getLog, logAction, diffCatalog, undoChanges } from "../../../lib/audit.js";
import { json } from "../../../lib/shop.js";

async function admin(request, env, write) {
  if (write && !sameOrigin(request)) return { res: json({ error: "Iniciá sesión." }, 401) };
  const s = await getSession(request, env);
  if (!s) return { res: json({ error: "Iniciá sesión." }, 401) };
  if (s.role !== "admin") return { res: json({ error: "Solo el administrador ve los movimientos." }, 403) };
  if (!env.DATA) return { res: json({ error: "Falta configurar el almacenamiento (KV)." }, 503) };
  return { s };
}

export async function onRequestGet({ request, env }) {
  const g = await admin(request, env, false); if (g.res) return g.res;
  const u = new URL(request.url);
  const user = u.searchParams.get("user") ? cleanUser(u.searchParams.get("user")) : undefined;
  const { items, cursor } = await listLog(env, { user, cursor: u.searchParams.get("cursor") || undefined });
  // `changes` es para deshacer: no hace falta mandarlo al navegador.
  return json({ items: items.map(({ changes, ...e }) => ({ ...e, undoable: !!changes?.length && !e.undoneBy })), cursor });
}

export async function onRequestPost({ request, env }) {
  const g = await admin(request, env, true); if (g.res) return g.res;
  const body = await request.json().catch(() => ({}));
  const entry = await getLog(env, body.undo);
  if (!entry || !entry.changes?.length) return json({ error: "Ese movimiento no se puede deshacer." }, 400);
  if (entry.undoneBy) return json({ error: "Ese movimiento ya se deshizo." }, 409);
  try {
    const current = await getCatalog(env);
    const { catalog, skipped } = undoChanges(current, entry.changes);
    const saved = await saveCatalog(env, catalog, current.version || 1);
    const { lines, changes } = diffCatalog(current, cleanCatalog(catalog));
    const when = new Date(entry.at).toLocaleString("es-AR", { timeZone: "America/Argentina/Cordoba", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
    const done = await logAction(env, g.s, "deshacer", [`Deshizo un cambio de ${entry.user} del ${when}`, ...lines, ...skipped.map((x) => `No se revirtió: ${x}`)], { changes, version: saved.version, undoes: entry.key });
    await env.DATA.put(entry.key, JSON.stringify({ ...entry, undoneBy: g.s.user, undoneAt: done?.at }), { expirationTtl: 365 * 24 * 3600 });
    return json({ ok: true, version: saved.version, reverted: lines.length, skipped });
  } catch (e) {
    return json({ error: e.message }, e.status || 400);
  }
}
