// /api/mayorista/sesion — GET: cliente mayorista conectado y compra mínima. POST { doc, password }: entrar. DELETE: salir.
import { json } from "../../../lib/shop.js";
import { getMayorista, mayCheck, makeMayCookie, clearMayCookie, closeMaySession, tooManyAttempts } from "../../../lib/auth.js";

const minimo = async (env) => Number((await env.DB.prepare("SELECT valor FROM web_config WHERE clave = 'may_minimo'").first())?.valor || 6);

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false });
  const m = await getMayorista(request, env);
  // La compra mínima no es secreta: se muestra antes de registrarse.
  return json(m ? { ok: true, nombre: m.nombre, minimo: await minimo(env) } : { ok: false, minimo: await minimo(env) });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB || !env.ADMIN_PASSWORD) return json({ error: "La compra mayorista todavía no está disponible." }, 503);
  if (await tooManyAttempts(env, "mayl:" + (request.headers.get("cf-connecting-ip") || "x"))) return json({ error: "Demasiados intentos. Probá en 15 minutos." }, 429);
  const b = await request.json().catch(() => ({}));
  const doc = String(b.doc || "").replace(/\D/g, "");
  const rec = /^\d{7,11}$/.test(doc) ? await env.DB.prepare("SELECT id, nombre, salt, hash, sv, estado FROM web_mayoristas WHERE doc = ?1").bind(doc).first() : null;
  if (!(await mayCheck(rec, String(b.password || "")))) return json({ error: "Documento o contraseña incorrectos." }, 401);
  if (rec.estado === "pendiente") return json({ error: "Tu solicitud todavía está pendiente. Te avisamos por WhatsApp cuando el local la acepte." }, 403);
  if (rec.estado !== "aceptado") return json({ error: "Tu cuenta mayorista no está activa. Escribinos por WhatsApp mayorista." }, 403);
  const res = json({ ok: true, nombre: rec.nombre, minimo: await minimo(env) });
  res.headers.append("set-cookie", await makeMayCookie(env, rec));
  return res;
}

export async function onRequestDelete({ request, env }) {
  await closeMaySession(request, env);
  const res = json({ ok: true });
  res.headers.append("set-cookie", clearMayCookie());
  return res;
}
