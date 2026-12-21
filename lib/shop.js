// Lógica compartida de 3B Moto Shop para las funciones de Cloudflare Pages.
import { TALLES, UNICO, isSellable } from "./catalog-store.js";
export { TALLES };
const imgPath = (p) => `${p.img}-480.webp`;

export const SHOP = {
  name: "3B Moto Shop",
  address: "Av. Moreno Sur 652 (mercado El Morterito), Santiago del Estero",
  whatsapp: "543856229058",
  whatsappMayorista: "543854117240",
  alias: "3bmotoshop", // alias para transferencias (minorista y mayorista)
  titular: "Joaquin Matias Fernandez Garcia", // titular de la cuenta del alias
};

// Horario: lunes a sábado 9–13 y 18–22. Domingo cerrado. Hora de Argentina (UTC-3, sin horario de verano).
const SLOTS = [[9 * 60, 13 * 60], [18 * 60, 22 * 60]];
const OPEN_DAYS = [1, 2, 3, 4, 5, 6];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function arNow(date = new Date()) {
  const t = new Date(date.getTime() - 3 * 3600 * 1000); // reloj de Argentina leído con getUTC*
  return { day: t.getUTCDay(), min: t.getUTCHours() * 60 + t.getUTCMinutes(), d: t };
}
const hhmm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;

/** Devuelve si está abierto ahora o cuándo abre la próxima vez, con un texto listo para mostrar. */
export function nextOpening(date = new Date()) {
  const { day, min, d } = arNow(date);
  if (OPEN_DAYS.includes(day)) {
    for (const [a, b] of SLOTS) {
      // Abierto, salvo que falte menos de media hora para cerrar: ahí conviene ofrecer el próximo turno.
      if (min >= a && min < b && b - min >= 30) return { openNow: true, text: `Estamos abiertos ahora hasta las ${hhmm(b)} h.` };
      if (min < a) return { openNow: false, text: `Te esperamos hoy a partir de las ${hhmm(a)} h.` };
    }
  }
  for (let k = 1; k <= 7; k++) {
    const dd = (day + k) % 7;
    if (!OPEN_DAYS.includes(dd)) continue;
    const f = new Date(d.getTime() + k * 86400000);
    const fecha = `${f.getUTCDate()}/${f.getUTCMonth() + 1}`;
    const cuando = k === 1 ? `mañana ${DIAS[dd]} ${fecha}` : `el ${DIAS[dd]} ${fecha}`;
    return { openNow: false, text: `Te esperamos ${cuando} a partir de las ${hhmm(SLOTS[0][0])} h.` };
  }
}

export const money = (n) => "$ " + Math.round(n).toLocaleString("es-AR");

export function orderId() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const r = crypto.getRandomValues(new Uint8Array(6));
  return "3B-" + Array.from(r, (x) => a[x % a.length]).join("");
}

/** Valida el pedido contra el catálogo guardado (los precios del navegador nunca se usan). */
export function priceOrder(body, catalog, maxQty = 10) {
  const byId = new Map(catalog.products.map((p) => [p.id, p]));
  const items = Array.isArray(body?.items) ? body.items.slice(0, 20) : [];
  if (!items.length) throw new Error("El carrito está vacío.");
  const lines = items.map((it) => {
    const p = byId.get(String(it.id));
    if (!p) throw new Error("Un producto del carrito ya no está disponible. Actualizá la página.");
    if (!isSellable(p)) throw new Error(`"${p.name}" está sin stock. Sacalo del carrito.`);
    const qty = Math.max(1, Math.min(maxQty, parseInt(it.qty, 10) || 1));
    let talle = null;
    if (p.sizes !== null) {
      talle = String(it.talle || "").toUpperCase();
      if (!TALLES.includes(talle)) throw new Error(`Elegí el talle de "${p.name}".`);
      if (!p.sizes.includes(talle)) throw new Error(`No hay talle ${talle} de "${p.name}". Elegí otro.`);
    }
    const key = talle || UNICO;
    const visores = Number(it.visores) === 2 && p.v2 ? 2 : 1; // con 2 visores: mismo stock, precio p.v2
    return { id: p.id, pid: p.pid ? p.pid[key] : null, stock: p.stock ? p.stock[key] : null, title: visores === 2 ? `${p.name} con 2 visores` : p.name, name: p.name, visores,
      brand: p.brand, unit: visores === 2 ? p.v2 : p.price, qty, talle, img: p.img ? imgPath(p) : "" };
  });
  // Mismo producto y talle en dos renglones: se suman para controlar el stock.
  const want = {};
  for (const l of lines) {
    const k = l.id + "|" + l.talle; want[k] = (want[k] || 0) + l.qty;
    if (l.stock != null && want[k] > l.stock) throw new Error(`De "${l.title}"${l.talle ? ` talle ${l.talle}` : ""} ${l.stock === 1 ? "queda 1" : `quedan ${l.stock}`}. Cambiá la cantidad.`);
  }
  const c = body?.customer || {};
  const name = String(c.name || "").trim().replace(/\s+/g, " ").slice(0, 120);
  const phone = String(c.phone || "").replace(/[^\d+]/g, "").slice(0, 20);
  const [nombre, ...rest] = name.split(" ");
  if (name.length < 2) throw new Error("Escribí tu nombre.");
  if (!rest.length) throw new Error("Escribí tu nombre y apellido.");
  // En la compra minorista no se pide DNI. clientes.dni es obligatorio y único, así que el cliente
  // minorista se identifica por teléfono: 'T' + números del teléfono (nunca coincide con un DNI real).
  const dni = "T" + phone.replace(/\D/g, "").slice(-14);
  if (phone.replace(/\D/g, "").length < 8) throw new Error("Escribí un teléfono válido.");
  const delivery = body?.delivery === "envio" ? "envio" : "retiro";
  const total = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  return { lines, total, customer: { name, phone, dni, nombre: nombre.slice(0, 80), apellido: rest.join(" ").slice(0, 80) }, delivery };
}

/** Pedido mayorista: mismo control que priceOrder, con precio mayorista, compra mínima y los datos de la cuenta aceptada. */
export function priceMayOrder(body, catalog, cuenta) {
  const order = priceOrder({ ...body, customer: { name: cuenta.nombre, phone: cuenta.telefono } }, catalog, 99);
  const byId = new Map(catalog.products.map((p) => [p.id, p]));
  for (const l of order.lines) {
    const p = byId.get(l.id);
    if (!p.may) throw new Error(`"${p.name}" no tiene precio mayorista todavía. Sacalo del pedido o consultanos.`);
    l.unit = p.may + (l.visores === 2 ? p.v2 - p.price : 0); // el visor extra suma lo mismo que en el precio minorista
  }
  order.total = order.lines.reduce((s, l) => s + l.unit * l.qty, 0);
  // shortcut: solo cuentan los cascos (productos con talle); los accesorios no suman al mínimo. Si el dueño quiere contarlos, sacar el filtro.
  const n = order.lines.reduce((s, l) => s + (byId.get(l.id).sizes !== null ? l.qty : 0), 0), min = catalog.mayMinimo || 1;
  if (n < min) throw new Error(`La compra mayorista mínima es de ${min} cascos (los accesorios no cuentan). Llevás ${n}.`);
  order.customer.dni = cuenta.doc;
  return order;
}

// Promo "2 cascos por $300.000" en FXX y HRO (combinables), solo con efectivo o transferencia. Para sacarla: PROMO = null
// (y el cartel en public/index.html y PROMO en public/cart.js).
export const PROMO = { marcas: ["FXX", "HRO"], par: 300000 };
// Los FXX rebatibles no entran en la promo (los HRO rebatibles sí).
const enPromoOk = (l) => PROMO.marcas.includes(l.brand) && !(l.brand === "FXX" && /rebatible/i.test(l.name || l.title));

/** Arma pares con los cascos de la promo, de los más caros a los más baratos: cada casco en par queda a la mitad del precio del par. */
export function aplicarPromo(order) {
  if (!PROMO) return order;
  const units = [];
  order.lines.forEach((l, i) => { if (l.talle && enPromoOk(l)) for (let k = 0; k < l.qty; k++) units.push({ i, unit: l.unit }); });
  units.sort((a, b) => b.unit - a.unit);
  const enPromo = order.lines.map(() => 0), mitad = PROMO.par / 2;
  for (let k = 0; k + 1 < units.length; k += 2) {
    if (units[k].unit + units[k + 1].unit <= PROMO.par) break; // ese par ya sale menos sin la promo
    enPromo[units[k].i]++; enPromo[units[k + 1].i]++;
  }
  order.lines = order.lines.flatMap((l, i) => {
    const n = enPromo[i];
    if (!n) return [l];
    const promo = { ...l, qty: n, unit: mitad, title: `${l.title} (promo 2 x ${money(PROMO.par)})` };
    return n === l.qty ? [promo] : [promo, { ...l, qty: l.qty - n }];
  });
  order.total = order.lines.reduce((s, l) => s + l.unit * l.qty, 0);
  return order;
}

export function summary(o) {
  const items = o.lines.map((l) => `• ${l.qty}x ${l.title}${l.talle ? ` (talle ${l.talle})` : ""} — ${money(l.unit * l.qty)}`).join("\n");
  const entrega = o.delivery === "envio" ? "Envío (coordinar costo)" : "Retiro en el local";
  return `${items}\n*Total: ${money(o.total)}*\nCliente: ${o.customer.name} · ${o.customer.phone}\nEntrega: ${entrega}`;
}

/** Aviso al administrador con el bot de Telegram. Si no está configurado, no hace nada. */
export async function notifyAdmin(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  const send = (body) => fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, ...body }),
  });
  try {
    // *negrita* en Markdown; si un nombre trae un _ o * suelto Telegram lo rechaza, y se manda como texto plano.
    const r = await send({ text, parse_mode: "Markdown" });
    return r.ok || (await send({ text: text.replaceAll("*", "") })).ok;
  } catch { return false; }
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
