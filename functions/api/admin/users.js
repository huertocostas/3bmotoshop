// /api/admin/users — solo el administrador. Usuarios del local (rol "local"): solo prenden o apagan productos,
// cambian precios y stock, y manejan ventas.
// GET: lista. POST { user, password }: crea. PUT { user, password }: cambia la contraseña (cierra sus sesiones). DELETE { user }: borra.
import { getSession, sameOrigin, adminUser, cleanUser, validUser, getUser, saveUser, deleteUser, listUsers } from "../../../lib/auth.js";
import { json } from "../../../lib/shop.js";
import { logAction } from "../../../lib/audit.js";

/** Devuelve { s } con la sesión del admin, o { res } con la respuesta de error. */
async function guard(request, env, write) {
  if (write && !sameOrigin(request)) return { res: json({ error: "Iniciá sesión." }, 401) };
  const s = await getSession(request, env);
  if (!s) return { res: json({ error: "Iniciá sesión." }, 401) };
  if (s.role !== "admin") return { res: json({ error: "Solo el administrador maneja los usuarios." }, 403) };
  if (!env.DATA) return { res: json({ error: "Falta configurar el almacenamiento (KV)." }, 503) };
  return { s };
}
const pwError = (p) => (typeof p !== "string" || p.length < 8 ? "La contraseña tiene que tener al menos 8 caracteres." : p.length > 200 ? "La contraseña es muy larga." : null);

export async function onRequestGet({ request, env }) {
  const g = await guard(request, env, false); if (g.res) return g.res;
  return json({ admin: adminUser(env), users: await listUsers(env) });
}

export async function onRequestPost({ request, env }) {
  const g = await guard(request, env, true); if (g.res) return g.res;
  const body = await request.json().catch(() => ({}));
  const user = cleanUser(body.user);
  if (!validUser(user)) return json({ error: "El usuario tiene que tener de 3 a 24 letras minúsculas, números, - o _ (sin espacios)." }, 400);
  if (user === adminUser(env)) return json({ error: "Ese nombre es el del administrador." }, 400);
  const e = pwError(body.password); if (e) return json({ error: e }, 400);
  if (await getUser(env, user)) return json({ error: "Ya existe un usuario con ese nombre." }, 409);
  await saveUser(env, user, body.password);
  await logAction(env, g.s, "usuario", [`Creó el usuario ${user}`]);
  return json({ ok: true });
}

export async function onRequestPut({ request, env }) {
  const g = await guard(request, env, true); if (g.res) return g.res;
  const body = await request.json().catch(() => ({}));
  const user = cleanUser(body.user);
  const rec = await getUser(env, user);
  if (!rec) return json({ error: "No existe ese usuario." }, 404);
  const e = pwError(body.password); if (e) return json({ error: e }, 400);
  await saveUser(env, user, body.password, rec.created);
  await logAction(env, g.s, "usuario", [`Cambió la contraseña de ${user}`]);
  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  const g = await guard(request, env, true); if (g.res) return g.res;
  const body = await request.json().catch(() => ({}));
  const user = cleanUser(body.user);
  if (!(await getUser(env, user))) return json({ error: "No existe ese usuario." }, 404);
  await deleteUser(env, user);
  await logAction(env, g.s, "usuario", [`Borró el usuario ${user}`]);
  return json({ ok: true });
}
