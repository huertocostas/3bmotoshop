// POST /api/arrepentimiento — botón de arrepentimiento (Disposición 954/2025): sin registro ni otro trámite.
// Devuelve en el acto el código de gestión (mismo medio, dentro de las 24 h), lo guarda en KV y avisa al local por Telegram.
import { json, notifyAdmin } from "../../lib/shop.js";
import { tooManyAttempts } from "../../lib/auth.js";

const clip = (v, n) => String(v || "").trim().replace(/\s+/g, " ").slice(0, n);

export function arrCode() {
  const b = crypto.getRandomValues(new Uint8Array(4));
  return "ARR-" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export async function onRequestPost({ request, env, waitUntil }) {
  const body = await request.json().catch(() => null);
  if (!body || body.website) return json({ error: "Pedido inválido." }, 400); // campo trampa anti-bots
  const name = clip(body.name, 120), contact = clip(body.contact, 120);
  const order = clip(body.order, 20), detail = clip(body.detail, 500);
  if (name.length < 2) return json({ error: "Escribí tu nombre." }, 400);
  if (contact.length < 6) return json({ error: "Dejanos un teléfono o email para contactarte." }, 400);

  if (await tooManyAttempts(env, "arr:" + (request.headers.get("cf-connecting-ip") || "x"), 5)) return json({ error: "Ya recibimos varias solicitudes tuyas. Probá en 15 minutos o escribinos por WhatsApp." }, 429);

  const code = arrCode();
  const at = new Date().toISOString();
  if (env.DATA) {
    // Se guarda sin vencimiento: es el registro de la solicitud.
    try { await env.DATA.put(`arr:${code}`, JSON.stringify({ code, at, name, contact, order, detail })); }
    catch (e) { console.error("arrepentimiento", e); }
  }
  waitUntil(notifyAdmin(env, `↩️ *Botón de arrepentimiento* ${code}\nCliente: ${name} · ${contact}${order ? `\nPedido: ${order}` : ""}${detail ? `\n${detail}` : ""}\nHay que contactarlo y gestionar la devolución.`));
  return json({ ok: true, code });
}
