// /api/admin/mayoristas — clientes mayoristas y compra mínima (administrador y usuarios del local).
// GET: lista y mínimo. POST { id, accion }: aceptar | rechazar | baja | clave (borra la contraseña y devuelve un código de un solo uso, por 48 h, para que elija otra). PUT { minimo }.
import { getSession, sameOrigin, mayNewSv, mayNewCode, mayCodeHash } from "../../../lib/auth.js";
import { logAction } from "../../../lib/audit.js";
import { json } from "../../../lib/shop.js";

async function auth(request, env, write) {
  if (write && !sameOrigin(request)) return null;
  return getSession(request, env);
}

export async function onRequestGet({ request, env }) {
  const s = await auth(request, env, false);
  if (!s) return json({ error: "Iniciá sesión." }, 401);
  if (!env.DB) return json({ error: "Falta la base de datos." }, 503);
  const [lista, min] = await env.DB.batch([
    env.DB.prepare("SELECT id, doc, nombre, telefono, estado, fecha, hash = '' AS sinClave FROM web_mayoristas ORDER BY estado = 'pendiente' DESC, id DESC LIMIT 500"),
    env.DB.prepare("SELECT valor FROM web_config WHERE clave = 'may_minimo'"),
  ]);
  return json({ mayoristas: lista.results, minimo: Number(min.results[0]?.valor || 6) });
}

const ACC = {
  aceptar: ["UPDATE web_mayoristas SET estado = 'aceptado' WHERE id = ?1", "aceptó"],
  rechazar: ["UPDATE web_mayoristas SET estado = 'rechazado', sv = ?2 WHERE id = ?1", "rechazó"],
  baja: ["UPDATE web_mayoristas SET estado = 'rechazado', sv = ?2 WHERE id = ?1", "dio de baja"],
  clave: ["UPDATE web_mayoristas SET hash = '', sv = ?2, codigo = ?3, codigo_hasta = ?4 WHERE id = ?1", "borró la contraseña de"],
};

export async function onRequestPost({ request, env }) {
  const s = await auth(request, env, true);
  if (!s) return json({ error: "Iniciá sesión." }, 401);
  const b = await request.json().catch(() => ({}));
  const a = ACC[b.accion], id = Number(b.id);
  if (!a || !Number.isInteger(id)) return json({ error: "Pedido inválido." }, 400);
  const rec = await env.DB.prepare("SELECT nombre, doc FROM web_mayoristas WHERE id = ?1").bind(id).first();
  if (!rec) return json({ error: "Ese cliente ya no existe." }, 404);
  const q = env.DB.prepare(a[0]);
  const codigo = b.accion === "clave" ? mayNewCode() : undefined;
  await (codigo ? q.bind(id, mayNewSv(), await mayCodeHash(codigo), Math.floor(Date.now() / 1000) + 48 * 3600) : a[0].includes("?2") ? q.bind(id, mayNewSv()) : q.bind(id)).run();
  await logAction(env, s, "mayorista", [`Mayoristas: ${a[1]} a ${rec.nombre} (${rec.doc})`]);
  return json({ ok: true, codigo });
}

export async function onRequestPut({ request, env }) {
  const s = await auth(request, env, true);
  if (!s) return json({ error: "Iniciá sesión." }, 401);
  const b = await request.json().catch(() => ({}));
  const n = Math.round(Number(b.minimo));
  if (!(n >= 1 && n <= 500)) return json({ error: "Poné una cantidad de cascos entre 1 y 500." }, 400);
  await env.DB.prepare("INSERT OR REPLACE INTO web_config (clave, valor) VALUES ('may_minimo', ?1)").bind(String(n)).run();
  await logAction(env, s, "mayorista", [`Mayoristas: compra mínima ${n} cascos`]);
  return json({ ok: true, minimo: n });
}
