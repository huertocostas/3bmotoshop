// node tools/test_seguridad.mjs — límites, "Salir" y código mayorista contra una base D1 vacía en memoria. No toca datos reales.
import assert from "node:assert";
import { getPlatformProxy } from "wrangler";
import { readFileSync } from "node:fs";
import { saveUser, makeCookie, getSession, tooManyAttempts } from "../lib/auth.js";
import * as login from "../functions/api/admin/login.js";
import * as mays from "../functions/api/admin/mayoristas.js";
import * as reg from "../functions/api/mayorista/registro.js";
import * as ses from "../functions/api/mayorista/sesion.js";
import * as arr from "../functions/api/arrepentimiento.js";

const { env: { DB }, dispose } = await getPlatformProxy({ persist: false });
try {
  const sql = (f) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8").replace(/--.*$/gm, "");
  await DB.prepare("CREATE TABLE web_config (clave TEXT PRIMARY KEY, valor TEXT)").run();
  for (const q of (sql("0007_mayoristas.sql") + sql("0010_seguridad.sql")).split(";").map((x) => x.trim()).filter((x) => x && !/ALTER TABLE web_(modelos|ventas)/.test(x))) await DB.prepare(q).run();
  const kv = new Map();
  const env = { DB, ADMIN_PASSWORD: "solo-prueba", DATA: { get: async (k, t) => (kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
  let ip = 0;
  const call = async (fn, { body, cookie, from = "ip" + ip++ } = {}) => {
    const r = await fn({ env, waitUntil() {}, request: new Request("https://x/", { method: "POST", headers: { "x-admin": "1", "cf-connecting-ip": from, ...(cookie && { cookie }) }, body: JSON.stringify(body || {}) }) });
    return { status: r.status, cookie: r.headers.get("set-cookie")?.split(";")[0], ...(await r.json()) };
  };
  const conCookie = (cookie) => new Request("https://x/", { headers: { cookie } });

  // Límite exacto, aun con pedidos al mismo tiempo
  assert.equal((await Promise.all(Array.from({ length: 20 }, () => tooManyAttempts(env, "a", 5)))).filter((x) => !x).length, 5);
  await DB.prepare("UPDATE web_limites SET hasta = 1").run();
  assert.equal(await tooManyAttempts(env, "a", 5), false); // pasados los 15 minutos vuelve a empezar

  // "Salir" anula la cookie copiada, sin tocar otra sesión del mismo usuario
  const u = await saveUser(env, "dueno", "clave-prueba");
  const c1 = (await makeCookie(env, { role: "local", user: "dueno", sv: u.sv })).split(";")[0];
  await new Promise((r) => setTimeout(r, 5));
  const c2 = (await makeCookie(env, { role: "local", user: "dueno", sv: u.sv })).split(";")[0];
  await call(login.onRequestDelete, { cookie: c1 });
  assert.equal(await getSession(conCookie(c1), env), null);
  assert.equal((await getSession(conCookie(c2), env)).user, "dueno");

  // Registro: la misma respuesta con un documento nuevo o ya registrado, y sin pisar la cuenta
  const alta = { nombre: "Ana Prueba", doc: "11222333", telefono: "3850000000", password: "primera", accept: true };
  const r1 = await call(reg.onRequestPost, { body: alta }), r2 = await call(reg.onRequestPost, { body: { ...alta, password: "intrusa" } });
  assert.deepEqual([r1.status, r1.ok, r2.status, r2.ok, Object.keys(r1).join()], [200, true, 200, true, Object.keys(r2).join()]);
  await call(mays.onRequestPost, { cookie: c2, body: { id: 1, accion: "aceptar" } });
  const entrar = (password) => call(ses.onRequestPost, { body: { doc: alta.doc, password } });
  assert.equal((await entrar("intrusa")).status, 401);
  const m1 = await entrar("primera"); assert.equal(m1.status, 200);
  const activa = async (cookie) => (await (await ses.onRequestGet({ env, request: conCookie(cookie) })).json()).ok;
  assert.equal(await activa(m1.cookie), true);
  await call(ses.onRequestDelete, { cookie: m1.cookie });
  assert.equal(await activa(m1.cookie), false);

  // Cambio de contraseña: solo con el código, una vez y antes de que venza
  const { codigo } = await call(mays.onRequestPost, { cookie: c2, body: { id: 1, accion: "clave" } });
  assert.match(codigo, /^[A-Z2-9]{8}$/);
  const cambiar = (cod, password) => call(reg.onRequestPut, { body: { doc: alta.doc, codigo: cod, password } });
  assert.equal((await entrar("primera")).status, 401);
  await call(reg.onRequestPost, { body: { ...alta, password: "intrusa" } });
  assert.equal((await entrar("intrusa")).status, 401); // antes alcanzaba con saber el DNI
  assert.equal((await cambiar("AAAAAAAA", "intrusa")).status, 400);
  assert.equal((await cambiar("", "intrusa")).status, 400);
  assert.equal((await cambiar(codigo.toLowerCase(), "segunda")).status, 200);
  assert.equal((await cambiar(codigo, "tercera")).status, 400);
  assert.equal((await entrar("segunda")).status, 200);
  const otro = await call(mays.onRequestPost, { cookie: c2, body: { id: 1, accion: "clave" } });
  await DB.prepare("UPDATE web_mayoristas SET codigo_hasta = 1").run();
  assert.equal((await cambiar(otro.codigo, "vencida")).status, 400);

  // Arrepentimiento: 5 por conexión
  const st = []; for (let i = 0; i < 6; i++) st.push((await call(arr.onRequestPost, { from: "z", body: { name: "Ana", contact: "3850000000" } })).status);
  assert.deepEqual(st, [200, 200, 200, 200, 200, 429]);
  console.log("seguridad ok");
} finally { await dispose(); }
