// POST /api/mayorista/registro — solicitud de cuenta mayorista. Queda 'pendiente' hasta que el dueño la acepta en el panel.
// PUT: el cliente cambia su contraseña con el código que le da el dueño desde el panel, y conserva su estado.
import { json, notifyAdmin } from "../../../lib/shop.js";
import { mayHash, mayNewSv, mayCodeHash, tooManyAttempts } from "../../../lib/auth.js";
import { getSuspended, PAUSA_MSG } from "../../../lib/suspend.js";

export async function onRequestPost({ request, env, waitUntil }) {
  if (await getSuspended(env)) return json({ error: PAUSA_MSG }, 503);
  if (!env.DB || !env.ADMIN_PASSWORD) return json({ error: "El registro mayorista todavía no está disponible. Escribinos por WhatsApp." }, 503);
  const b = await request.json().catch(() => null);
  if (!b || b.website) return json({ error: "Pedido inválido." }, 400); // campo trampa anti-bots
  if (b.accept !== true) return json({ error: "Aceptá los términos y la política de privacidad para seguir." }, 400);
  if (await tooManyAttempts(env, "may:" + (request.headers.get("cf-connecting-ip") || "x"))) return json({ error: "Demasiados intentos. Probá en 15 minutos." }, 429);
  const nombre = String(b.nombre || "").trim().replace(/\s+/g, " ").slice(0, 120);
  const doc = String(b.doc || "").replace(/\D/g, "");
  const tel = String(b.telefono || "").replace(/[^\d+]/g, "").slice(0, 20);
  const pass = String(b.password || "");
  if (nombre.split(" ").length < 2) return json({ error: "Escribí tu nombre y apellido, o el nombre del comercio." }, 400);
  if (!/^(\d{7,8}|\d{11})$/.test(doc)) return json({ error: "Escribí tu DNI (7 u 8 números) o tu CUIT (11 números), sin puntos ni guiones." }, 400);
  if (tel.replace(/\D/g, "").length < 8) return json({ error: "Escribí un teléfono válido." }, 400);
  if (pass.length < 6 || pass.length > 100) return json({ error: "La contraseña tiene que tener al menos 6 caracteres." }, 400);

  // Si el documento ya tiene cuenta no se toca nada y se responde lo mismo: así nadie averigua qué DNI están registrados.
  const { salt, hash } = await mayHash(pass);
  const r = await env.DB.prepare("INSERT INTO web_mayoristas (doc, nombre, telefono, salt, hash, sv) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (doc) DO NOTHING").bind(doc, nombre, tel, salt, hash, mayNewSv()).run();
  if (r.meta.changes) waitUntil(notifyAdmin(env, `🧾 *Solicitud mayorista*\n${nombre} · ${doc.length === 11 ? "CUIT" : "DNI"} ${doc} · ${tel}\nAceptala o rechazala en el panel, pestaña Mayoristas.`));
  return json({ ok: true });
}

// PUT { doc, codigo, password } — contraseña nueva con el código de un solo uso que le dio el local.
export async function onRequestPut({ request, env }) {
  if (!env.DB || !env.ADMIN_PASSWORD) return json({ error: "La compra mayorista todavía no está disponible." }, 503);
  if (await tooManyAttempts(env, "mayc:" + (request.headers.get("cf-connecting-ip") || "x"))) return json({ error: "Demasiados intentos. Probá en 15 minutos." }, 429);
  const b = await request.json().catch(() => null);
  const doc = String(b?.doc || "").replace(/\D/g, ""), pass = String(b?.password || "");
  if (pass.length < 6 || pass.length > 100) return json({ error: "La contraseña tiene que tener al menos 6 caracteres." }, 400);
  const { salt, hash } = await mayHash(pass);
  const r = await env.DB.prepare("UPDATE web_mayoristas SET salt = ?3, hash = ?4, sv = ?5, codigo = NULL, codigo_hasta = NULL WHERE doc = ?1 AND codigo = ?2 AND codigo_hasta > ?6")
    .bind(doc, await mayCodeHash(b?.codigo), salt, hash, mayNewSv(), Math.floor(Date.now() / 1000)).run();
  return r.meta.changes ? json({ ok: true }) : json({ error: "El documento o el código no coinciden, o el código ya venció. Pedile otro al local." }, 400);
}
