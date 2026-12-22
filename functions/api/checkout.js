// POST /api/checkout — crea el pago en Mercado Pago o registra una reserva para pagar en efectivo.
// Con la base D1, cada pedido queda como venta 'pendiente' (clientes / ventas / detalle_ventas).
import { getMayorista, tooManyAttempts } from "../../lib/auth.js";
import { aplicarPromo, priceMayOrder, priceOrder, orderId, nextOpening, notifyAdmin, summary, money, json, SHOP } from "../../lib/shop.js";
import { getCatalog, lista } from "../../lib/catalog-store.js";
import { dbCreateSale, dbSetSaleState, saleCode } from "../../lib/db.js";
import { getSuspended, PAUSA_MSG } from "../../lib/suspend.js";

export async function onRequestPost({ request, env, waitUntil }) {
  if (await getSuspended(env)) return json({ error: PAUSA_MSG }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Pedido inválido." }, 400); }
  if (body.website) return json({ error: "Pedido inválido." }, 400); // campo trampa anti-bots
  if (body.accept !== true) return json({ error: "Aceptá los términos y la política de privacidad para seguir." }, 400);

  if (body.mayorista === true) return mayorista({ request, env, waitUntil, body });

  let order;
  try { order = priceOrder(body, await getCatalog(env)); } catch (e) { return json({ error: e.message }, 400); }
  const method = body.method === "efectivo" || body.method === "transferencia" ? body.method : "mp";
  if (method === "mp" && !env.MP_ACCESS_TOKEN) return json({ error: "El pago con Mercado Pago todavía no está configurado." }, 503);
  // Se cuenta recién acá: equivocarse en el formulario no gasta intentos. 15 porque varios celulares pueden compartir la misma IP.
  if (await tooManyAttempts(env, "ped:" + (request.headers.get("cf-connecting-ip") || "x"), 15)) return json({ error: "Hiciste muchos pedidos seguidos. Probá en 15 minutos o escribinos por WhatsApp." }, 429);
  if (method === "mp") { // Mercado Pago paga el precio de lista; transferencia y efectivo, el del panel.
    order.lines.forEach((l) => { l.unit = lista(l.unit); });
    order.total = order.lines.reduce((s, l) => s + l.unit * l.qty, 0);
  } else aplicarPromo(order); // la promo 2 x $300.000 es solo con efectivo o transferencia

  let ventaId = null;
  if (env.DB) {
    // Transferencia: como en mayoristas, metodo 'efectivo' (pago fuera de la web) y pago = 'transferencia'.
    try { ventaId = await dbCreateSale(env.DB, order, method === "mp" ? "mp" : "efectivo", method === "transferencia" ? { pago: "transferencia" } : undefined); }
    catch (e) { console.error("venta", e); return json({ error: "No se pudo registrar el pedido. Probá de nuevo o escribinos por WhatsApp." }, 500); }
  }
  const id = ventaId ? saleCode(ventaId) : orderId();
  const origin = new URL(request.url).origin;

  if (method === "efectivo") {
    const when = nextOpening();
    const text = `🛵 *Reserva para pagar en efectivo* ${id}\n${summary(order)}\n${when.text}`;
    waitUntil(notifyAdmin(env, text));
    return json({ ok: true, method: "efectivo", id, total: money(order.total), when: when.text, address: SHOP.address,
      whatsappText: `Hola! Hice la reserva ${id} en la web para pagar en efectivo.\n${summary(order)}` });
  }
  if (method === "transferencia") {
    waitUntil(notifyAdmin(env, `💸 *Pedido para pagar por transferencia* ${id}\n${summary(order)}\nEl cliente tiene que mandar el comprobante por WhatsApp. Cuando lo veas acreditado, marcá la venta como pagada en el panel.`));
    return json({ ok: true, method: "transferencia", id, total: money(order.total), alias: SHOP.alias, titular: SHOP.titular,
      whatsappText: `Hola! Hice el pedido ${id} en la web y transferí ${money(order.total)} al alias ${SHOP.alias}. Te mando el comprobante.\n${summary(order)}` });
  }

  const pref = {
    items: order.lines.map((l) => ({ id: l.id, title: `${l.title}${l.talle ? ` · talle ${l.talle}` : ""}`.slice(0, 250),
      quantity: l.qty, unit_price: l.unit, currency_id: "ARS", category_id: "fashion",
      picture_url: l.img ? `${origin}/${l.img.replace(/^\//, "")}` : undefined })),
    payer: { name: order.customer.nombre, surname: order.customer.apellido },
    external_reference: id,
    statement_descriptor: "3B MOTO SHOP",
    back_urls: { success: `${origin}/?pago=ok&pedido=${id}`, pending: `${origin}/?pago=pendiente&pedido=${id}`, failure: `${origin}/?pago=error&pedido=${id}` },
    auto_return: "approved",
    notification_url: `${origin}/api/mp-webhook`,
    // Tarjeta de crédito/débito y dinero en cuenta de Mercado Pago. El efectivo se paga en el local, no en Rapipago/Pago Fácil.
    // Solo compradores con cuenta de Mercado Pago (sin pago como invitado): baja el riesgo de fraude y contracargos.
    purpose: "wallet_purchase",
    payment_methods: { excluded_payment_types: [{ id: "ticket" }, { id: "atm" }], installments: 12 },
    metadata: { order_id: id, customer_name: order.customer.name, customer_phone: order.customer.phone, delivery: order.delivery,
      lines: order.lines.map((l) => `${l.qty}x ${l.title}${l.talle ? ` (talle ${l.talle})` : ""} ${money(l.unit * l.qty)}`).join(" | ") },
  };

  const r = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: { authorization: `Bearer ${env.MP_ACCESS_TOKEN}`, "content-type": "application/json", "x-idempotency-key": id + "-" + Date.now() },
    body: JSON.stringify(pref),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (ventaId) waitUntil(dbSetSaleState(env.DB, ventaId, "cancelada", { onlyFromPending: true }).catch(() => {}));
    return json({ error: "Mercado Pago no respondió. Probá de nuevo en un rato o escribinos por WhatsApp.", detail: data?.message }, 502);
  }

  const url = env.MP_ACCESS_TOKEN.startsWith("TEST-") ? data.sandbox_init_point : data.init_point;
  return json({ ok: true, method: "mp", id, url });
}

// Pedido mayorista: solo clientes aceptados, a precio mayorista, desde la compra mínima, pago en efectivo o transferencia.
// Queda como venta 'pendiente' (mayorista = 1) y el dueño la confirma desde el panel cuando cobra.
async function mayorista({ request, env, waitUntil, body }) {
  const cuenta = await getMayorista(request, env);
  if (!cuenta) return json({ error: "Entrá con tu cuenta mayorista para comprar a precio mayorista." }, 401);
  let order;
  try { order = priceMayOrder(body, await getCatalog(env), cuenta); } catch (e) { return json({ error: e.message }, 400); }
  const pago = body.method === "transferencia" ? "transferencia" : "efectivo";
  let ventaId;
  try { ventaId = await dbCreateSale(env.DB, order, "efectivo", { mayorista: true, pago }); }
  catch (e) { console.error("venta mayorista", e); return json({ error: "No se pudo registrar el pedido. Escribinos por WhatsApp mayorista." }, 500); }
  const id = saleCode(ventaId);
  const pagoTxt = pago === "transferencia" ? "Transferencia" : "Efectivo";
  waitUntil(notifyAdmin(env, `📦 *Pedido mayorista* ${id}
${summary(order)}
Pago: ${pagoTxt}`));
  return json({ ok: true, method: "mayorista", id, total: money(order.total), pago: pagoTxt, whatsapp: SHOP.whatsappMayorista, alias: pago === "transferencia" ? SHOP.alias : null, titular: pago === "transferencia" ? SHOP.titular : null,
    whatsappText: `Hola! Hice el pedido mayorista ${id} en la web (pago: ${pagoTxt.toLowerCase()}${pago === "transferencia" ? `, alias ${SHOP.alias}; te mando el comprobante` : ""}).
${summary(order)}` });
}
