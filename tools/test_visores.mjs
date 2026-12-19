// Self-check de la opción "2 visores": node tools/test_visores.mjs
import assert from "node:assert/strict";
import { cleanCatalog } from "../lib/catalog-store.js";
import { priceOrder, priceMayOrder } from "../lib/shop.js";

const p = { id: "abc", brand: "LS2 COSMOS", name: "LS2 Cosmos test", price: 100000, may: 80000, v2: 120000, sizes: ["M"], stock: { M: 2 } };
const c = cleanCatalog({ brands: ["LS2 COSMOS"], products: [p] });
assert.equal(c.products[0].v2, 120000);
assert.equal(cleanCatalog({ brands: [], products: [{ ...p, v2: "" }] }).products[0].v2, null);
assert.equal(cleanCatalog({ brands: [], products: [{ ...p, v2Usd: 100 }], dolar: 1300 }).products[0].v2, 130000);
const cat = { products: [{ ...c.products[0], pid: { M: 7 } }], mayMinimo: 1 };
const cust = { name: "Ana Perez", phone: "3851234567" };
const o = priceOrder({ items: [{ id: "abc", qty: 1, talle: "M", visores: 2 }, { id: "abc", qty: 1, talle: "M" }], customer: cust }, cat);
assert.deepEqual(o.lines.map((l) => [l.unit, l.visores]), [[120000, 2], [100000, 1]]);
assert.equal(o.total, 220000);
assert.match(o.lines[0].title, /con 2 visores/);
// Mismo stock: 2 con 2 visores + 1 con 1 visor supera las 2 unidades del talle M.
assert.throws(() => priceOrder({ items: [{ id: "abc", qty: 2, talle: "M", visores: 2 }, { id: "abc", qty: 1, talle: "M" }], customer: cust }, cat), /quedan 2/);
const m = priceMayOrder({ items: [{ id: "abc", qty: 1, talle: "M", visores: 2 }] }, cat, { nombre: "Ana Perez", telefono: "3851234567", doc: "30111222" });
assert.equal(m.lines[0].unit, 100000); // 80000 + (120000 - 100000)
const sin = { products: [{ ...cat.products[0], v2: null }] };
assert.equal(priceOrder({ items: [{ id: "abc", qty: 1, talle: "M", visores: 2 }], customer: cust }, sin).lines[0].unit, 100000);
console.log("visores ok");
