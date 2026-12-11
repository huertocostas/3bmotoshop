// POST /api/admin/venta-local { id, talle, qty, precio, pago, mayorista } — venta hecha en el local, para que cuente en
// las estadísticas y descuente el stock. Queda como venta pagada del cliente genérico "Venta en el local".
import { getSession, sameOrigin } from "../../../lib/auth.js";
import { json, money } from "../../../lib/shop.js";
import { getCatalog, UNICO, TALLES } from "../../../lib/catalog-store.js";
import { dbCreateSale, dbSetSaleState, saleCode } from "../../../lib/db.js";
import { logAction } from "../../../lib/audit.js";

const PAGOS = ["efectivo", "transferencia", "tarjeta", "mercadopago"];

export async function onRequestPost({ request, env }) {
  const s = sameOrigin(request) && (await getSession(request, env));
  if (!s) return json({ error: "Iniciá sesión." }, 401);
  if (!env.DB) return json({ error: "La base de datos todavía no está conectada." }, 503);
  const b = await request.json().catch(() => ({}));
  const p = (await getCatalog(env)).products.find((x) => x.id === String(b.id));
  if (!p) return json({ error: "Elegí un producto." }, 400);
  const talle = p.sizes === null ? UNICO : String(b.talle || "").toUpperCase();
  if (p.sizes !== null && !TALLES.includes(talle)) return json({ error: "Elegí el talle." }, 400);
  const qty = Math.round(Number(b.qty)), precio = Math.round(Number(b.precio));
  if (!(qty >= 1 && qty <= 99)) return json({ error: "Poné una cantidad entre 1 y 99." }, 400);
  if (!(precio > 0 && precio <= 100000000)) return json({ error: "Poné el precio unitario." }, 400);
  const pago = PAGOS.includes(b.pago) ? b.pago : "efectivo";
  const pid = p.pid?.[talle];
  if (!pid) return json({ error: "Ese talle no está cargado para este producto." }, 400);
  const order = { lines: [{ pid, qty, unit: precio }], total: qty * precio, delivery: "retiro",
    customer: { dni: "LOCAL", nombre: "Venta", apellido: "en el local", phone: null } };
  try {
    const id = await dbCreateSale(env.DB, order, "efectivo", { mayorista: b.mayorista === true, pago, canal: "local" });
    await dbSetSaleState(env.DB, id, "pagada"); // descuenta el stock
    await logAction(env, s, "venta", [`Venta en el local ${saleCode(id)}: ${qty}× ${p.name}${talle !== UNICO ? ` talle ${talle}` : ""} a ${money(precio)} (${pago})`]);
    return json({ ok: true, id: saleCode(id) });
  } catch (e) {
    console.error("venta local", e);
    return json({ error: "No se pudo registrar la venta." }, 500);
  }
}
