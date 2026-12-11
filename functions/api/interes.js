// POST /api/interes { id, tipo } — cuenta una ficha abierta ('vista') o un "Encargalo" ('encargo') para las estadísticas.
// No guarda nada de quién fue: solo un número por producto y por día. El navegador manda uno por producto por visita.
// shortcut: sin límite por IP; alguien podría inflar los números a mano. Si pasa, sumar tooManyAttempts como en el login.
import { dbAddInteres } from "../../lib/db.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return new Response(null, { status: 204 });
  const b = await request.json().catch(() => ({}));
  const id = String(b.id || ""), tipo = b.tipo === "encargo" ? "encargo" : "vista";
  if (/^[a-z0-9]{1,24}$/i.test(id)) { try { await dbAddInteres(env.DB, id, tipo); } catch (e) { console.error("interes", e); } }
  return new Response(null, { status: 204 });
}
