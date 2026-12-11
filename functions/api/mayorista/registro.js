// POST /api/mayorista/registro — solicitud de cuenta mayorista. Queda 'pendiente' hasta que el dueño la acepta en el panel.
// Si el dueño le borró la contraseña a un cliente (hash ''), con el mismo documento elige una nueva y conserva su estado.
import { json, notifyAdmin } from "../../../lib/shop.js";
import { mayHash, mayNewSv, tooManyAttempts } from "../../../lib/auth.js";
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

  const prev = await env.DB.prepare("SELECT id, estado, hash FROM web_mayoristas WHERE doc = ?1").bind(doc).first();
  const { salt, hash } = await mayHash(pass);
  if (prev && prev.hash) {
    if (prev.estado === "rechazado") return json({ error: "Tu solicitud no fue aceptada. Si querés, escribinos por WhatsApp mayorista." }, 409);
    return json({ error: prev.estado === "aceptado" ? "Ya tenés cuenta mayorista: entrá con tu documento y contraseña." : "Ya tenemos tu solicitud. Te avisamos por WhatsApp cuando esté aceptada." }, 409);
  }
  if (prev) {
    await env.DB.prepare("UPDATE web_mayoristas SET nombre = ?2, telefono = ?3, salt = ?4, hash = ?5, sv = ?6 WHERE id = ?1").bind(prev.id, nombre, tel, salt, hash, mayNewSv()).run();
    return json({ ok: true, estado: prev.estado });
  }
  await env.DB.prepare("INSERT INTO web_mayoristas (doc, nombre, telefono, salt, hash, sv) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(doc, nombre, tel, salt, hash, mayNewSv()).run();
  waitUntil(notifyAdmin(env, `🧾 *Solicitud mayorista*\n${nombre} · ${doc.length === 11 ? "CUIT" : "DNI"} ${doc} · ${tel}\nAceptala o rechazala en el panel, pestaña Mayoristas.`));
  return json({ ok: true, estado: "pendiente" });
}
