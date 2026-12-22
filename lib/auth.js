import { getSuspended } from "./suspend.js";
// Usuarios y sesión del panel de administración. La sesión es una cookie firmada (HMAC) con el rol y el usuario.
// - Administrador: usuario ADMIN_USER (por defecto "admin") con la contraseña del secreto ADMIN_PASSWORD.
//   En el panel solo maneja usuarios, el registro de movimientos y la pausa de la página (solo él puede pausarla).
// - Usuarios del local (rol "local"): los crea el administrador desde el panel y se guardan en KV (user:<nombre>),
//   con la contraseña en PBKDF2. Manejan el catálogo (productos, fotos, precios, stock), ventas, mayoristas y estadísticas.
const COOKIE = "3b_admin";
// La sesión dura 2 horas como máximo y se cierra al cerrar el navegador.
const HOURS = 2;
const enc = new TextEncoder();
const NAME = /^[a-z0-9_-]{3,24}$/;
const ITER = 100000; // máximo de PBKDF2 que permite Cloudflare Workers

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hex = (buf) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h) => new Uint8Array(String(h).match(/../g).map((x) => parseInt(x, 16)));
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

export const adminUser = (env) => String(env.ADMIN_USER || "admin").trim().toLowerCase();
export const cleanUser = (u) => String(u || "").trim().toLowerCase();
export const validUser = (u) => NAME.test(u);

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function key(env) {
  // Cambiar ADMIN_PASSWORD cierra todas las sesiones.
  return crypto.subtle.importKey("raw", enc.encode("3b-session-v4:" + env.ADMIN_PASSWORD), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function pbkdf2(password, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(String(password)), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER }, k, 256));
}

// ---------- Usuarios del local (KV) ----------
export async function getUser(env, user) {
  if (!env.DATA || !validUser(user)) return null;
  return env.DATA.get(`user:${user}`, "json");
}

/** Crea o reemplaza la contraseña de un usuario del local. Cambiarla cierra sus sesiones (sv nuevo). */
export async function saveUser(env, user, password, created) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const rec = { user, role: "local", salt: hex(salt), hash: await pbkdf2(password, salt), sv: randHex(6), created: created || new Date().toISOString() };
  await env.DATA.put(`user:${user}`, JSON.stringify(rec));
  return rec;
}
export const deleteUser = (env, user) => env.DATA.delete(`user:${user}`);

export async function listUsers(env) {
  const out = [];
  let cursor;
  do {
    const r = await env.DATA.list({ prefix: "user:", cursor });
    for (const k of r.keys) { const v = await env.DATA.get(k.name, "json"); if (v) out.push({ user: v.user, role: v.role, created: v.created }); }
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return out.sort((a, b) => a.user.localeCompare(b.user));
}

/** Valida usuario y contraseña. Devuelve { role, user, sv } o null. */
export async function login(env, userIn, password) {
  if (!env.ADMIN_PASSWORD) return null;
  const user = cleanUser(userIn);
  const h = async (s) => b64(await crypto.subtle.digest("SHA-256", enc.encode(String(s))));
  if (user === adminUser(env)) {
    // Compara hashes para que el tiempo no dependa de cuántas letras coinciden.
    return timingSafeEqual(await h(password), await h(env.ADMIN_PASSWORD)) ? { role: "admin", user, sv: "0" } : null;
  }
  const rec = await getUser(env, user);
  // Si el usuario no existe igual se calcula un hash, para no delatar qué usuarios existen por el tiempo de respuesta.
  const got = await pbkdf2(password, rec ? unhex(rec.salt) : new Uint8Array(16));
  return rec && timingSafeEqual(got, rec.hash) ? { role: "local", user, sv: rec.sv } : null; // desde KV nunca sale un admin
}

// ---------- Sesión ----------
export async function makeCookie(env, s) {
  if (!["admin", "local"].includes(s.role) || !validUser(s.user) || !/^[0-9a-f]+$/.test(s.sv)) throw new Error("sesión inválida");
  const exp = Date.now() + HOURS * 3600000;
  const body = `${exp}.${s.role}.${s.user}.${s.sv}`;
  const sig = b64(await crypto.subtle.sign("HMAC", await key(env), enc.encode(body)));
  return `${COOKIE}=${body}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

/** { role, user } de la sesión, o null. Un usuario borrado o con contraseña nueva pierde la sesión al instante. */
export async function getSession(request, env) {
  if (!env.ADMIN_PASSWORD) return null;
  const m = (request.headers.get("cookie") || "").match(new RegExp(`${COOKIE}=((\\d+)\\.(admin|local)\\.([a-z0-9_-]{3,24})\\.([0-9a-f]+))\\.([\\w-]+)`));
  if (!m) return null;
  const [, body, exp, role, user, sv, sig] = m;
  if (Number(exp) < Date.now() || Number(exp) > Date.now() + HOURS * 3600000) return null;
  const expected = b64(await crypto.subtle.sign("HMAC", await key(env), enc.encode(body)));
  if (!timingSafeEqual(expected, sig) || (await cerrada(env, sig))) return null;
  if (role === "admin") return user === adminUser(env) ? { role, user } : null;
  const rec = await getUser(env, user);
  if (!rec || rec.sv !== sv) return null;
  return (await getSuspended(env)) ? null : { role, user }; // modo suspendido: los usuarios del local no entran
}

// "Salir" anota la firma de la cookie hasta que venza: una copia de esa cookie deja de servir.
const segs = () => Math.floor(Date.now() / 1000);
async function cerrada(env, sig) {
  return !!(env.DB && (await env.DB.prepare("SELECT 1 FROM web_sesiones_cerradas WHERE firma = ?1").bind(sig).first()));
}
async function cerrar(request, env, cookie) {
  const m = (request.headers.get("cookie") || "").match(new RegExp(`${cookie}=(\\d+)\\.[^;]*\\.([\\w-]+)`));
  if (!m || !env.DB) return;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM web_sesiones_cerradas WHERE hasta <= ?1").bind(segs()),
    env.DB.prepare("INSERT OR IGNORE INTO web_sesiones_cerradas (firma, hasta) VALUES (?1, ?2)").bind(m[2], Math.ceil(Number(m[1]) / 1000)),
  ]);
}
export async function closeSession(request, env) { if (await getSession(request, env)) await cerrar(request, env, COOKIE); }
export async function closeMaySession(request, env) { if (await getMayorista(request, env)) await cerrar(request, env, MAY_COOKIE); }

/** Rol de la sesión ("admin" o "local"), o false si no hay sesión válida. */
export async function isAdmin(request, env) {
  const s = await getSession(request, env);
  return s ? s.role : false;
}

/** Limita por IP: `max` intentos cada 15 minutos. Cuenta en D1, que es exacto; KV (sin base) puede tardar un minuto en ver los intentos. */
export async function tooManyAttempts(env, ip, max = 8) {
  if (env.DB) {
    try {
      const [, r] = await env.DB.batch([
        env.DB.prepare("DELETE FROM web_limites WHERE hasta <= ?1").bind(segs()),
        env.DB.prepare("INSERT INTO web_limites (clave, n, hasta) VALUES (?1, 1, ?2) ON CONFLICT (clave) DO UPDATE SET n = n + 1 RETURNING n").bind(ip, segs() + 900),
      ]);
      return r.results[0].n > max;
    } catch (e) { console.error("limite", e); }
  }
  if (!env.DATA) return false;
  const k = `rl:${ip}`;
  const n = Number(await env.DATA.get(k)) || 0;
  if (n >= max) return true;
  await env.DATA.put(k, String(n + 1), { expirationTtl: 900 });
  return false;
}

// ---------- Clientes mayoristas (D1, tabla web_mayoristas) ----------
// Sesión aparte del panel: cookie "3b_may" firmada con otra clave, 30 días. sv cambia al dar de baja o cambiar la contraseña.
const MAY_COOKIE = "3b_may", MAY_DAYS = 30;
async function mayKey(env) {
  return crypto.subtle.importKey("raw", enc.encode("3b-mayorista-v1:" + env.ADMIN_PASSWORD), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
export async function mayHash(password, saltHex) {
  const salt = saltHex ? unhex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: await pbkdf2(password, salt) };
}
export const mayNewSv = () => randHex(6);
/** Código de un solo uso para que un mayorista cambie su contraseña: lo genera el dueño y se guarda solo el hash. */
export function mayNewCode() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 letras: sin sesgo al usar el resto
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => a[x % 32]).join("");
}
export const mayCodeHash = async (code) => hex(await crypto.subtle.digest("SHA-256", enc.encode("3b-codigo:" + String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""))));
/** Compara la contraseña con el hash guardado. Sin registro igual calcula un hash (mismo tiempo de respuesta). */
export async function mayCheck(rec, password) {
  const got = await pbkdf2(password, rec && rec.salt ? unhex(rec.salt) : new Uint8Array(16));
  return !!(rec && rec.hash && timingSafeEqual(got, rec.hash));
}
export async function makeMayCookie(env, rec) {
  const exp = Date.now() + MAY_DAYS * 86400000;
  const body = `${exp}.${rec.id}.${rec.sv}`;
  const sig = b64(await crypto.subtle.sign("HMAC", await mayKey(env), enc.encode(body)));
  return `${MAY_COOKIE}=${body}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAY_DAYS * 86400}`;
}
export const clearMayCookie = () => `${MAY_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
/** Cliente mayorista aceptado de la cookie, o null. */
export async function getMayorista(request, env) {
  if (!env.ADMIN_PASSWORD || !env.DB) return null;
  const m = (request.headers.get("cookie") || "").match(new RegExp(`${MAY_COOKIE}=((\\d+)\\.(\\d+)\\.([0-9a-f]+))\\.([\\w-]+)`));
  if (!m) return null;
  const [, body, exp, id, sv, sig] = m;
  if (Number(exp) < Date.now()) return null;
  const expected = b64(await crypto.subtle.sign("HMAC", await mayKey(env), enc.encode(body)));
  if (!timingSafeEqual(expected, sig) || (await cerrada(env, sig))) return null;
  const rec = await env.DB.prepare("SELECT id, doc, nombre, telefono, sv, estado FROM web_mayoristas WHERE id = ?1").bind(Number(id)).first();
  return rec && rec.sv === sv && rec.estado === "aceptado" ? rec : null;
}

/** Las peticiones de escritura del panel deben venir de la misma página (header propio + cookie SameSite). */
export const sameOrigin = (request) => request.headers.get("x-admin") === "1";
