// POST /api/admin/login { user, password } — inicia sesión en el panel. DELETE cierra sesión. GET dice si hay sesión.
import { login, makeCookie, clearCookie, closeSession, getSession, tooManyAttempts, sameOrigin } from "../../../lib/auth.js";
import { json } from "../../../lib/shop.js";
import { logAction } from "../../../lib/audit.js";
import { getSuspended } from "../../../lib/suspend.js";

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Pedido inválido." }, 400);
  if (!env.ADMIN_PASSWORD) return json({ error: "Falta configurar ADMIN_PASSWORD en Cloudflare." }, 503);
  const ip = request.headers.get("cf-connecting-ip") || "local";
  if (await tooManyAttempts(env, ip)) return json({ error: "Demasiados intentos. Probá de nuevo en 15 minutos." }, 429);
  const body = await request.json().catch(() => ({}));
  const s = await login(env, body.user, body.password);
  if (!s) return json({ error: "Usuario o contraseña incorrectos." }, 401);
  if (s.role !== "admin" && (await getSuspended(env))) return json({ error: "El sistema está suspendido hasta que se regularice el pago del mes. Comunicate con el administrador." }, 403);
  await logAction(env, s, "login", ["Entró al panel"]);
  const res = json({ ok: true, role: s.role, user: s.user });
  res.headers.append("set-cookie", await makeCookie(env, s));
  return res;
}

export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Pedido inválido." }, 400);
  await closeSession(request, env);
  const res = json({ ok: true });
  res.headers.append("set-cookie", clearCookie());
  return res;
}

export async function onRequestGet({ request, env }) {
  const s = await getSession(request, env);
  return json({ admin: !!s, role: s?.role || null, user: s?.user || null, configured: !!env.ADMIN_PASSWORD, storage: !!env.DATA });
}
