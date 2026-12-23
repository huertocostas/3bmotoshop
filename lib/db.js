// Acceso a la base D1 con el esquema de gestion_cascos (migrations/0001) y las tablas de la web (migrations/0002).
// Cada modelo del catálogo web = una fila de web_modelos + una fila de productos por talle (codigo '<modelo>-<talle>').
// Las escrituras van en un solo batch de D1, que se aplica entero o nada (transacción).

const UNICO = "Único";
const talleCode = (t) => (t === UNICO ? "U" : t);
const modeloOf = (codigo) => codigo.slice(0, codigo.lastIndexOf("-"));
const TALLE_ORDER = ["XS", "S", "M", "L", "XL", "XXL", "3XL", UNICO];

export async function dbGetCatalog(db) {
  const [rows, modelos, cfg] = await db.batch([
    db.prepare(`SELECT p.id_producto, p.codigo, p.nombre, p.talle, p.precio_venta, p.stock, m.nombre AS marca, c.nombre AS categoria
                FROM productos p JOIN marcas m ON m.id_marca = p.id_marca JOIN categorias c ON c.id_categoria = p.id_categoria`),
    db.prepare("SELECT modelo, descripcion, img, activo, fotos, precio_usd, precio_may, precio_may_usd, precio_v2, precio_v2_usd FROM web_modelos"),
    db.prepare("SELECT clave, valor FROM web_config"),
  ]);
  const conf = Object.fromEntries(cfg.results.map((r) => [r.clave, r.valor]));
  const byModelo = new Map();
  for (const r of rows.results) {
    const k = modeloOf(r.codigo);
    if (!byModelo.has(k)) byModelo.set(k, []);
    byModelo.get(k).push(r);
  }
  const products = [];
  for (const m of modelos.results) {
    const rs = (byModelo.get(m.modelo) || []).sort((a, b) => TALLE_ORDER.indexOf(a.talle) - TALLE_ORDER.indexOf(b.talle));
    if (!rs.length) continue;
    const stock = {}, pid = {};
    for (const r of rs) { stock[r.talle] = r.stock; pid[r.talle] = r.id_producto; }
    const unico = UNICO in stock;
    products.push({
      id: m.modelo, brand: rs[0].marca, categoria: rs[0].categoria, name: rs[0].nombre, desc: m.descripcion, price: Number(rs[0].precio_venta), usd: m.precio_usd ?? null, may: m.precio_may ?? null, mayUsd: m.precio_may_usd ?? null, v2: m.precio_v2 ?? null, v2Usd: m.precio_v2_usd ?? null,
      img: m.img, fotos: JSON.parse(m.fotos || "[]"), active: m.activo === 1, sizes: unico ? null : rs.filter((r) => r.stock > 0).map((r) => r.talle), stock, pid,
    });
  }
  let order = [];
  try { order = JSON.parse(conf.orden_marcas || "[]"); } catch {}
  const brands = [...new Set([...order, ...products.map((p) => p.brand)])].filter((b) => products.some((p) => p.brand === b));
  const dolar = conf.dolar ? Number(conf.dolar) : null;
  return { mayMinimo: Number(conf.may_minimo || 6), dolar, dolarFecha: dolar ? conf.dolar_fecha || null : null, version: Number(conf.version || 1), updatedAt: conf.actualizado ? conf.actualizado.replace(" ", "T") + "Z" : null, brands, products };
}

/** Guarda el catálogo del panel. `clean` viene de cleanCatalog(); `current` es lo que había. */
export async function dbSaveCatalog(db, clean, current) {
  const modelos = clean.products.map((p) => ({ id: p.id, desc: p.desc, img: p.img, fotos: JSON.stringify(p.fotos), usd: p.usd, may: p.may, mayUsd: p.mayUsd, v2: p.v2, v2Usd: p.v2Usd, activo: p.active ? 1 : 0 }));
  const filas = clean.products.flatMap((p) => Object.entries(p.stock).map(([t, n]) => ({
    codigo: `${p.id}-${talleCode(t)}`, nombre: p.name, marca: p.brand, categoria: p.categoria, talle: t, precio: p.price, stock: n,
  })));
  const version = Number(current.version || 1) + 1;
  const now = new Date().toISOString();
  const J = (x) => JSON.stringify(x);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO marcas (nombre) SELECT value FROM json_each(?1)").bind(J(clean.brands)),
    db.prepare("INSERT OR IGNORE INTO categorias (nombre) SELECT DISTINCT value FROM json_each(?1)").bind(J(clean.products.map((p) => p.categoria))),
    db.prepare(`INSERT INTO web_modelos (modelo, descripcion, img, activo, fotos, precio_usd, precio_may, precio_may_usd, precio_v2, precio_v2_usd)
                SELECT value->>'$.id', value->>'$.desc', value->>'$.img', value->>'$.activo', value->>'$.fotos', value->>'$.usd', value->>'$.may', value->>'$.mayUsd', value->>'$.v2', value->>'$.v2Usd' FROM json_each(?1) WHERE true
                ON CONFLICT (modelo) DO UPDATE SET descripcion = excluded.descripcion, img = excluded.img, activo = excluded.activo, fotos = excluded.fotos,
                  precio_usd = excluded.precio_usd, precio_may = excluded.precio_may, precio_may_usd = excluded.precio_may_usd,
                  precio_v2 = excluded.precio_v2, precio_v2_usd = excluded.precio_v2_usd`).bind(J(modelos)),
    db.prepare("DELETE FROM web_modelos WHERE modelo NOT IN (SELECT value->>'$.id' FROM json_each(?1))").bind(J(modelos)),
    db.prepare(`INSERT INTO productos (codigo, nombre, id_marca, id_categoria, talle, precio_venta, stock)
                SELECT value->>'$.codigo', value->>'$.nombre',
                       (SELECT id_marca FROM marcas WHERE nombre = value->>'$.marca'),
                       (SELECT id_categoria FROM categorias WHERE nombre = value->>'$.categoria'),
                       value->>'$.talle', value->>'$.precio', value->>'$.stock'
                FROM json_each(?1) WHERE true
                ON CONFLICT (codigo) DO UPDATE SET nombre = excluded.nombre, id_marca = excluded.id_marca, id_categoria = excluded.id_categoria,
                  precio_venta = excluded.precio_venta, stock = excluded.stock`).bind(J(filas)),
    // Filas que ya no están en el catálogo: se borran, salvo las que tienen ventas (quedan con stock 0 para el historial).
    db.prepare(`DELETE FROM productos WHERE codigo NOT IN (SELECT value->>'$.codigo' FROM json_each(?1))
                AND id_producto NOT IN (SELECT id_producto FROM detalle_ventas)`).bind(J(filas)),
    db.prepare("UPDATE productos SET stock = 0 WHERE stock <> 0 AND codigo NOT IN (SELECT value->>'$.codigo' FROM json_each(?1))").bind(J(filas)),
    db.prepare("DELETE FROM marcas WHERE id_marca NOT IN (SELECT id_marca FROM productos)"),
    db.prepare("INSERT OR REPLACE INTO web_config (clave, valor) VALUES ('version', ?1), ('actualizado', ?2), ('orden_marcas', ?3)")
      .bind(String(version), now.slice(0, 19).replace("T", " "), J(clean.brands)),
    ...(clean.dolar ? [db.prepare("INSERT OR REPLACE INTO web_config (clave, valor) VALUES ('dolar', ?1), ('dolar_fecha', ?2)").bind(String(clean.dolar), clean.dolarFecha || "")] : []),
  ]);
  return { version, updatedAt: now };
}

// ---------- Ventas ----------

export const saleCode = (id) => "3B-" + String(id).padStart(4, "0");
export const saleId = (code) => { const m = /^3B-(\d+)$/.exec(String(code || "")); return m ? Number(m[1]) : null; };

/** Registra la venta como 'pendiente' (cliente, venta y detalle juntos). Devuelve el id_venta. */
export async function dbCreateSale(db, order, metodo, { mayorista = false, pago = null, canal = "web" } = {}) {
  const c = order.customer;
  const det = order.lines.map((l) => ({ pid: l.pid, qty: l.qty, unit: l.unit }));
  // detalle_ventas no tiene dónde decir "2 visores": va como nota de la venta, para el panel.
  const nota = order.lines.filter((l) => l.visores === 2).map((l) => `${l.qty}x ${l.name}${l.talle ? ` (${l.talle})` : ""} con 2 visores`).join("; ") || null;
  const res = await db.batch([
    db.prepare(`INSERT INTO clientes (dni, nombre, apellido, telefono) VALUES (?1, ?2, ?3, ?4)
                ON CONFLICT (dni) DO UPDATE SET nombre = excluded.nombre, apellido = excluded.apellido, telefono = excluded.telefono`)
      .bind(c.dni, c.nombre, c.apellido, c.phone),
    db.prepare("INSERT INTO ventas (id_cliente, total, estado) VALUES ((SELECT id_cliente FROM clientes WHERE dni = ?1), ?2, 'pendiente')").bind(c.dni, order.total),
    db.prepare(`INSERT INTO detalle_ventas (id_venta, id_producto, cantidad, precio_unitario)
                SELECT (SELECT max(id_venta) FROM ventas), value->>'$.pid', value->>'$.qty', value->>'$.unit' FROM json_each(?1)`).bind(JSON.stringify(det)),
    db.prepare("INSERT INTO web_ventas (id_venta, metodo, entrega, mayorista, pago, canal, nota) VALUES ((SELECT max(id_venta) FROM ventas), ?1, ?2, ?3, ?4, ?5, ?6)").bind(metodo, order.delivery, mayorista ? 1 : 0, pago, canal, nota),
    db.prepare("SELECT max(id_venta) AS id FROM ventas"),
  ]);
  return res[4].results[0].id;
}

const bump = (db) => db.prepare("UPDATE web_config SET valor = CAST(valor AS INTEGER) + 1 WHERE clave = 'version'");
const qtyOf = "coalesce((SELECT sum(d.cantidad) FROM detalle_ventas d WHERE d.id_venta = ?1 AND d.id_producto = productos.id_producto), 0)";
const inSale = "id_producto IN (SELECT id_producto FROM detalle_ventas WHERE id_venta = ?1)";

/**
 * Cambia el estado de una venta. 'pagada' descuenta el stock; pasar de 'pagada' a 'cancelada' lo devuelve;
 * una venta pendiente que se cancela no toca el stock. Todo en un batch. Devuelve true si cambió algo.
 * onlyFromPending: para el webhook de Mercado Pago (un pago rechazado solo cancela si seguía pendiente).
 */
export async function dbSetSaleState(db, id, estado, { pagoMp = null, onlyFromPending = false } = {}) {
  let res;
  if (estado === "pagada") {
    res = await db.batch([
      db.prepare(`UPDATE productos SET stock = max(0, stock - ${qtyOf}) WHERE ${inSale}
                  AND (SELECT estado FROM ventas WHERE id_venta = ?1) <> 'pagada'`).bind(id),
      db.prepare("UPDATE ventas SET estado = 'pagada' WHERE id_venta = ?1 AND estado <> 'pagada'").bind(id),
      db.prepare("UPDATE web_ventas SET pago_mp = coalesce(?2, pago_mp) WHERE id_venta = ?1").bind(id, pagoMp),
      bump(db),
    ]);
  } else if (estado === "cancelada") {
    const from = onlyFromPending ? "('pendiente')" : "('pendiente', 'pagada')";
    res = await db.batch([
      db.prepare(`UPDATE productos SET stock = stock + ${qtyOf} WHERE ${inSale}
                  AND (SELECT estado FROM ventas WHERE id_venta = ?1) = 'pagada' AND ?2 = 0`).bind(id, onlyFromPending ? 1 : 0),
      db.prepare(`UPDATE ventas SET estado = 'cancelada' WHERE id_venta = ?1 AND estado IN ${from}`).bind(id),
      db.prepare("UPDATE web_ventas SET pago_mp = coalesce(?2, pago_mp) WHERE id_venta = ?1").bind(id, pagoMp),
      bump(db),
    ]);
  } else throw new Error("Estado inválido.");
  return res[1].meta.changes > 0;
}

export async function dbGetSale(db, id) {
  return db.prepare("SELECT id_venta, total, estado FROM ventas WHERE id_venta = ?1").bind(id).first();
}

/** Guarda una consulta mayorista (cliente con DNI + consulta). Devuelve el id_consulta. */
export async function dbCreateConsulta(db, c, detalle) {
  const res = await db.batch([
    db.prepare(`INSERT INTO clientes (dni, nombre, apellido, telefono, ciudad) VALUES (?1, ?2, ?3, ?4, ?5)
                ON CONFLICT (dni) DO UPDATE SET nombre = excluded.nombre, apellido = excluded.apellido, telefono = excluded.telefono,
                  ciudad = coalesce(excluded.ciudad, clientes.ciudad)`).bind(c.dni, c.nombre, c.apellido, c.phone, c.ciudad || null),
    db.prepare("INSERT INTO web_consultas (id_cliente, detalle) VALUES ((SELECT id_cliente FROM clientes WHERE dni = ?1), ?2)").bind(c.dni, detalle),
    db.prepare("SELECT max(id_consulta) AS id FROM web_consultas"),
  ]);
  return res[2].results[0].id;
}

export async function dbSetConsulta(db, id, estado) {
  const r = await db.prepare("UPDATE web_consultas SET estado = ?2 WHERE id_consulta = ?1").bind(id, estado).run();
  return r.meta.changes > 0;
}

/** Datos para la pestaña Ventas del panel: últimas ventas, stock bajo y más vendidos (vistas del esquema). */
export async function dbAdminReport(db) {
  const [consultas, ventas, items, bajo, top, clientes] = await db.batch([
    db.prepare(`SELECT q.id_consulta, q.fecha, q.detalle, q.estado, c.nombre || ' ' || c.apellido AS cliente, c.dni, c.telefono, c.ciudad
                FROM web_consultas q JOIN clientes c ON c.id_cliente = q.id_cliente ORDER BY q.id_consulta DESC LIMIT 50`),
    db.prepare(`SELECT v.id_venta, v.fecha_venta, v.total, v.estado, c.nombre || ' ' || c.apellido AS cliente, c.dni, c.telefono,
                       w.metodo, w.entrega, w.pago_mp, w.mayorista, w.pago, w.canal, w.nota
                FROM ventas v JOIN clientes c ON c.id_cliente = v.id_cliente LEFT JOIN web_ventas w ON w.id_venta = v.id_venta
                ORDER BY v.id_venta DESC LIMIT 100`),
    db.prepare(`SELECT d.id_venta, p.nombre, p.talle, d.cantidad, d.precio_unitario FROM detalle_ventas d
                JOIN productos p ON p.id_producto = d.id_producto
                WHERE d.id_venta IN (SELECT id_venta FROM ventas ORDER BY id_venta DESC LIMIT 100)`),
    db.prepare(`SELECT s.codigo, s.nombre, s.talle, s.stock FROM vw_stock_bajo s
                JOIN web_modelos w ON s.codigo LIKE w.modelo || '-%' AND w.activo = 1 WHERE s.stock <= 1`),
    // Igual que vw_top_cascos pero solo con ventas pagadas (la vista del esquema cuenta también pendientes y canceladas).
    db.prepare(`SELECT p.nombre AS casco, sum(d.cantidad) AS unidades_vendidas, sum(d.cantidad * d.precio_unitario) AS ingresos
                FROM detalle_ventas d JOIN ventas v ON v.id_venta = d.id_venta AND v.estado = 'pagada'
                JOIN productos p ON p.id_producto = d.id_producto
                GROUP BY p.nombre ORDER BY unidades_vendidas DESC LIMIT 10`),
    db.prepare("SELECT * FROM vw_clientes_frecuentes WHERE compras_realizadas > 0 LIMIT 10"),
  ]);
  const byVenta = {};
  for (const it of items.results) (byVenta[it.id_venta] ||= []).push(it);
  return {
    ventas: ventas.results.map((v) => ({ ...v, codigo: saleCode(v.id_venta), items: byVenta[v.id_venta] || [] })),
    stockBajo: bajo.results, top: top.results, clientes: clientes.results,
    consultas: consultas.results.map((q) => ({ ...q, codigo: "M-" + String(q.id_consulta).padStart(4, "0") })),
  };
}

// Visitas por día (hora de Argentina). La tabla se crea sola la primera vez (migrations/0004 hace lo mismo).
const VISITAS_SQL = "CREATE TABLE IF NOT EXISTS web_visitas (dia TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0)";
export const diaAR = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Cordoba" });

async function withVisitas(db, fn) {
  try { return await fn(); } catch (e) {
    if (!/no such table/i.test(String(e?.message))) throw e;
    await db.prepare(VISITAS_SQL).run();
    return fn();
  }
}

export function dbAddVisit(db, dia = diaAR()) {
  return withVisitas(db, () => db.prepare("INSERT INTO web_visitas (dia, n) VALUES (?1, 1) ON CONFLICT(dia) DO UPDATE SET n = n + 1").bind(dia).run());
}

// { hoy, ayer, semana, mes, dias: [{ dia, n }] de los últimos 14 días, del más nuevo al más viejo }
export async function dbVisitStats(db, now = new Date()) {
  const day = (k) => diaAR(new Date(now.getTime() - k * 864e5));
  const { results } = await withVisitas(db, () => db.prepare("SELECT dia, n FROM web_visitas WHERE dia >= ?1").bind(day(29)).all());
  const by = Object.fromEntries(results.map((r) => [r.dia, r.n]));
  const sum = (k) => Array.from({ length: k }, (_, i) => by[day(i)] || 0).reduce((a, b) => a + b, 0);
  return { hoy: by[day(0)] || 0, ayer: by[day(1)] || 0, semana: sum(7), mes: sum(30), dias: Array.from({ length: 14 }, (_, i) => ({ dia: day(i), n: by[day(i)] || 0 })) };
}

// ---------- Estadísticas ----------

/** Suma una vista de ficha o un "Encargalo" de un modelo que existe. */
export function dbAddInteres(db, modelo, tipo, dia = diaAR()) {
  return db.prepare(`INSERT INTO web_interes (dia, modelo, tipo, n) SELECT ?1, ?2, ?3, 1 WHERE EXISTS (SELECT 1 FROM web_modelos WHERE modelo = ?2)
                     ON CONFLICT (dia, modelo, tipo) DO UPDATE SET n = n + 1`).bind(dia, modelo, tipo).run();
}

/** Ventas pagadas (web y local) e interés de los últimos `dias` días (0 = todo). */
export async function dbStats(db, dias) {
  const desde = dias ? new Date(Date.now() - dias * 86400000).toISOString().slice(0, 19).replace("T", " ") : "0";
  const desdeDia = dias ? diaAR(new Date(Date.now() - dias * 86400000)) : "0";
  const base = `FROM detalle_ventas d JOIN ventas v ON v.id_venta = d.id_venta AND v.estado = 'pagada' AND v.fecha_venta >= ?1
                JOIN productos p ON p.id_producto = d.id_producto LEFT JOIN web_ventas w ON w.id_venta = v.id_venta`;
  const sum = "sum(d.cantidad) AS u, sum(d.cantidad * d.precio_unitario) AS plata";
  const q = (sql) => db.prepare(sql).bind(desde);
  const [tot, top, marcas, talles, tipos, canales, interes] = await db.batch([
    q(`SELECT count(DISTINCT v.id_venta) AS ventas, ${sum} ${base}`),
    q(`SELECT substr(p.codigo, 1, instr(p.codigo, '-') - 1) AS modelo, p.nombre, ${sum} ${base} GROUP BY modelo ORDER BY u DESC, plata DESC LIMIT 20`),
    q(`SELECT m.nombre, ${sum} ${base} JOIN marcas m ON m.id_marca = p.id_marca GROUP BY m.nombre ORDER BY u DESC`),
    q(`SELECT p.talle AS nombre, ${sum} ${base} GROUP BY p.talle ORDER BY u DESC`),
    q(`SELECT c.nombre, ${sum} ${base} JOIN categorias c ON c.id_categoria = p.id_categoria GROUP BY c.nombre ORDER BY u DESC`),
    q(`SELECT (CASE WHEN w.canal = 'local' THEN 'local' ELSE 'web' END) || '|' || coalesce(w.mayorista, 0) AS nombre, ${sum} ${base} GROUP BY nombre ORDER BY u DESC`),
    db.prepare("SELECT modelo, tipo, sum(n) AS n FROM web_interes WHERE dia >= ?1 GROUP BY modelo, tipo").bind(desdeDia),
  ]);
  return { total: tot.results[0], top: top.results, marcas: marcas.results, talles: talles.results, tipos: tipos.results, canales: canales.results, interes: interes.results };
}
