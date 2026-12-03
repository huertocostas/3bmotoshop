// POST /api/visita — suma una visita al día de hoy. Lo llama la página una vez por visita, sin cookies ni datos personales.
// shortcut: cualquiera puede inflar el número mandando POSTs; si importa, limitar por IP en KV.
import { dbAddVisit } from "../../lib/db.js";

export async function onRequestPost({ request, env }) {
  const ua = request.headers.get("user-agent") || "";
  if (env.DB && ua && !/bot|crawl|spider|slurp|preview|headless|lighthouse/i.test(ua)) {
    try { await dbAddVisit(env.DB); } catch (e) { console.error("visita", e); }
  }
  return new Response(null, { status: 204 });
}
