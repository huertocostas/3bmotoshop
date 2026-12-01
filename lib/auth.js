// Sesión del panel de administración: cookie firmada (HMAC) con el rol de quien entró.
// ADMIN_PASSWORD = "admin" (todo: cargar, editar y borrar productos, precios, fotos y marcas).
// LOCAL_PASSWORD = "local" (el dueño del local: solo activa o pausa productos y cambia precios y stock por talle).
const COOKIE = "3b_admin";
const ROLES = ["admin", "local"];
// La sesión dura 2 horas como máximo y se cierra al cerrar el navegador.
const HOURS = 2;
const enc = new TextEncoder();

async function key(env) {
  // Cambiar cualquiera de las dos contraseñas cierra todas las sesiones.
  return crypto.subtle.importKey("raw", enc.encode("3b-session-v3:" + env.ADMIN_PASSWORD + "\n" + (env.LOCAL_PASSWORD || "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function makeCookie(env, role) {
  if (!ROLES.includes(role)) throw new Error("rol inválido");
  const exp = Date.now() + HOURS * 3600000;
  const sig = b64(await crypto.subtle.sign("HMAC", await key(env), enc.encode(`${exp}.${role}`)));
  return `${COOKIE}=${exp}.${role}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

/** Rol de la sesión ("admin" o "local"), o false si no hay sesión válida. */
export async function isAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const m = (request.headers.get("cookie") || "").match(new RegExp(`${COOKIE}=(\\d+)\\.(admin|local)\\.([\\w-]+)`));
  if (!m || Number(m[1]) < Date.now() || Number(m[1]) > Date.now() + HOURS * 3600000) return false;
  const expected = b64(await crypto.subtle.sign("HMAC", await key(env), enc.encode(`${m[1]}.${m[2]}`)));
  return timingSafeEqual(expected, m[3]) ? m[2] : false;
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Devuelve el rol de la contraseña ("admin" o "local") o false. */
export async function checkPassword(env, given) {
  if (!env.ADMIN_PASSWORD) return false;
  // Compara hashes para que el tiempo no dependa de cuántas letras coinciden.
  const h = async (s) => b64(await crypto.subtle.digest("SHA-256", enc.encode(String(s))));
  const g = await h(given);
  if (timingSafeEqual(g, await h(env.ADMIN_PASSWORD))) return "admin";
  if (env.LOCAL_PASSWORD && timingSafeEqual(g, await h(env.LOCAL_PASSWORD))) return "local";
  return false;
}

/** Limita intentos de login por IP: 8 cada 15 minutos. */
export async function tooManyAttempts(env, ip) {
  if (!env.DATA) return false;
  const k = `rl:${ip}`;
  const n = Number(await env.DATA.get(k)) || 0;
  if (n >= 8) return true;
  await env.DATA.put(k, String(n + 1), { expirationTtl: 900 });
  return false;
}

/** Las peticiones de escritura del panel deben venir de la misma página (header propio + cookie SameSite). */
export const sameOrigin = (request) => request.headers.get("x-admin") === "1";
