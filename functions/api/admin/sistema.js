// /api/admin/sistema — modo suspendido de la página (solo el administrador).
// GET: { suspended, at, by }. POST { suspended: true|false }: lo prende o lo apaga y queda en Movimientos.
import { getSession, sameOrigin } from "../../../lib/auth.js";
import { getSuspended, setSuspended } from "../../../lib/suspend.js";
import { logAction } from "../../../lib/audit.js";
import { json } from "../../../lib/shop.js";

async function admin(request, env, write) {
  if (write && !sameOrigin(request)) return { res: json({ error: "Iniciá sesión." }, 401) };
  const s = await getSession(request, env);
  if (!s) return { res: json({ error: "Iniciá sesión." }, 401) };
  if (s.role !== "admin") return { res: json({ error: "Solo el administrador maneja el estado de la página." }, 403) };
  if (!env.DATA) return { res: json({ error: "Falta configurar el almacenamiento (KV)." }, 503) };
  return { s };
}

export async function onRequestGet({ request, env }) {
  const g = await admin(request, env, false); if (g.res) return g.res;
  const r = await getSuspended(env);
  return json({ suspended: !!r, at: r?.at || null, by: r?.by || null });
}

export async function onRequestPost({ request, env }) {
  const g = await admin(request, env, true); if (g.res) return g.res;
  const body = await request.json().catch(() => ({}));
  if (typeof body.suspended !== "boolean") return json({ error: "Pedido inválido." }, 400);
  await setSuspended(env, body.suspended, g.s.user);
  await logAction(env, g.s, "sistema", [body.suspended ? "Suspendió la página (modo en pausa)" : "Reactivó la página"]);
  return json({ ok: true, suspended: body.suspended });
}
