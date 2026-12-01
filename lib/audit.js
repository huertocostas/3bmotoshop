// Registro de movimientos del panel: quién hizo qué y cuándo. Se guarda en KV (binding DATA) como
// log:<clave que ordena de más nuevo a más viejo>, por un año. Los cambios del catálogo guardan el antes y el
// después de cada campo, para poder deshacerlos.
import { money } from "./shop.js";
import { TALLES, UNICO } from "./catalog-store.js";

const TTL = 365 * 24 * 3600;
const MAX = 500; // cambios guardados por movimiento

/** Guarda un movimiento. No rompe la acción si el registro falla. */
export async function logAction(env, session, action, lines, extra = {}) {
  if (!env.DATA) return null;
  const at = Date.now();
  const key = `log:${String(9999999999999 - at).padStart(13, "0")}:${Math.random().toString(36).slice(2, 8)}`;
  const entry = { key, at: new Date(at).toISOString(), user: session.user, role: session.role, action, lines: lines.slice(0, MAX), ...extra };
  try { await env.DATA.put(key, JSON.stringify(entry), { expirationTtl: TTL }); } catch (e) { console.error("log", e); }
  return entry;
}

export async function getLog(env, key) {
  if (!env.DATA || !/^log:\d{13}:[a-z0-9]+$/.test(String(key))) return null;
  return env.DATA.get(key, "json");
}

/** Movimientos del más nuevo al más viejo. Filtra por usuario si se pide. */
export async function listLog(env, { limit = 50, cursor, user } = {}) {
  const out = [];
  let next = cursor || undefined, done = false;
  // Con filtro de usuario se recorren varias páginas hasta juntar `limit` movimientos.
  for (let pages = 0; out.length < limit && !done && pages < 10; pages++) {
    const r = await env.DATA.list({ prefix: "log:", cursor: next, limit: 100 });
    const vals = await Promise.all(r.keys.map((k) => env.DATA.get(k.name, "json")));
    for (const v of vals) if (v && (!user || v.user === user)) out.push(v);
    done = r.list_complete; next = r.cursor;
  }
  return { items: out.slice(0, limit), cursor: done ? null : next };
}

const stockOf = (p) => p.stock || {};
const keysOf = (p) => (p.sizes === null ? [UNICO] : TALLES);
const q = (s) => `"${s}"`;

/**
 * Diferencias entre dos catálogos { brands, products }. Devuelve { lines, changes }:
 * lines = texto para mostrar; changes = lo necesario para deshacer.
 */
export function diffCatalog(before, after) {
  const lines = [], changes = [];
  const prev = new Map(before.products.map((p) => [p.id, p]));
  const next = new Map(after.products.map((p) => [p.id, p]));
  for (const a of after.products) {
    const b = prev.get(a.id);
    if (!b) { changes.push({ type: "add", id: a.id }); lines.push(`Agregó ${q(a.name)} (${a.brand}, ${money(a.price)})`); continue; }
    const fields = {};
    for (const f of ["name", "brand", "categoria", "desc", "price", "img", "active"]) {
      const bv = f === "active" ? b.active !== false : b[f] ?? "", av = f === "active" ? a.active !== false : a[f] ?? "";
      if (bv !== av) fields[f] = [bv, av];
    }
    const st = {};
    for (const t of new Set([...keysOf(b), ...keysOf(a)])) {
      const bv = stockOf(b)[t] || 0, av = stockOf(a)[t] || 0;
      if (bv !== av) st[t] = [bv, av];
    }
    if (Object.keys(st).length) fields.stock = st;
    if (!Object.keys(fields).length) continue;
    changes.push({ type: "edit", id: a.id, fields });
    const n = q(b.name);
    if (fields.name) lines.push(`Nombre: ${q(fields.name[0])} → ${q(fields.name[1])}`);
    if (fields.price) lines.push(`Precio de ${n}: ${money(fields.price[0])} → ${money(fields.price[1])}`);
    if (fields.active) lines.push(`${n}: ${fields.active[1] ? "se mostró en la página" : "se ocultó de la página"}`);
    if (fields.stock) lines.push(`Stock de ${n}: ` + Object.entries(fields.stock).map(([t, [x, y]]) => `${t === UNICO ? "unidades" : t} ${x} → ${y}`).join(", "));
    if (fields.brand) lines.push(`Marca de ${n}: ${fields.brand[0]} → ${fields.brand[1]}`);
    if (fields.categoria) lines.push(`Categoría de ${n}: ${fields.categoria[0]} → ${fields.categoria[1]}`);
    if (fields.desc) lines.push(`Descripción de ${n} cambiada`);
    if (fields.img) lines.push(`Foto de ${n} cambiada`);
  }
  for (const b of before.products) {
    if (next.has(b.id)) continue;
    const { pid, ...product } = b; // pid es interno de la base
    changes.push({ type: "del", id: b.id, product });
    lines.push(`Borró ${q(b.name)}`);
  }
  const sameSet = before.brands.length === after.brands.length && before.brands.every((x) => after.brands.includes(x));
  if (sameSet && before.brands.join("|") !== after.brands.join("|")) {
    changes.push({ type: "brands", before: before.brands.slice(), after: after.brands.slice() });
    lines.push("Cambió el orden de las marcas");
  }
  return { lines, changes: changes.slice(0, MAX) };
}

/**
 * Aplica al catálogo actual lo contrario de `changes`. Solo revierte un campo si sigue con el valor que dejó
 * ese movimiento: si alguien lo volvió a cambiar después, lo saltea y lo informa en `skipped`.
 */
export function undoChanges(current, changes) {
  const products = current.products.map((p) => ({ ...p, stock: { ...(p.stock || {}) } }));
  const byId = new Map(products.map((p) => [p.id, p]));
  let brands = current.brands.slice();
  const skipped = [];
  for (const ch of changes) {
    if (ch.type === "edit") {
      const p = byId.get(ch.id);
      if (!p) { skipped.push(`El producto ya no existe (${ch.id})`); continue; }
      for (const [f, v] of Object.entries(ch.fields)) {
        if (f === "stock") {
          for (const [t, [b, a]] of Object.entries(v)) {
            if ((p.stock[t] || 0) === a) p.stock[t] = b; else skipped.push(`Stock ${t} de "${p.name}" cambió después`);
          }
          continue;
        }
        const cur = f === "active" ? p.active !== false : p[f] ?? "";
        if (cur === v[1]) p[f] = v[0]; else skipped.push(`${f} de "${p.name}" cambió después`);
      }
    } else if (ch.type === "add") {
      const i = products.findIndex((p) => p.id === ch.id);
      if (i >= 0) { products.splice(i, 1); byId.delete(ch.id); }
    } else if (ch.type === "del") {
      if (!byId.has(ch.id)) { products.push({ ...ch.product }); byId.set(ch.id, products[products.length - 1]); if (!brands.includes(ch.product.brand)) brands.push(ch.product.brand); }
      else skipped.push(`"${ch.product.name}" ya estaba de vuelta`);
    } else if (ch.type === "brands") {
      if (brands.join("|") === ch.after.join("|")) brands = ch.before.slice(); else skipped.push("El orden de las marcas cambió después");
    }
  }
  for (const p of products) if (p.sizes !== null) p.sizes = TALLES.filter((t) => (p.stock[t] || 0) > 0);
  return { catalog: { brands, products }, skipped };
}
