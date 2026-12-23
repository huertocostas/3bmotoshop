// node tools/test_stock_rebase.mjs — una venta que entra mientras se edita el stock no se pisa.
import assert from "node:assert";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../public/admin/admin.js", import.meta.url), "utf8");
const fn = src.match(/ {2}function rebase\([\s\S]*?\n {2}\}/)[0];
const rebase = new Function('var TALLES = ["XS","S","M","L","XL","XXL","3XL"];' + fn + "; return rebase;")();
const p = (stock, x = {}) => [{ id: "a", price: 10, stock, sizes: Object.keys(stock).filter((t) => stock[t] > 0), ...x }];
let r = rebase(p({ M: 1, L: 5 }), p({ M: 1, L: 2 }), p({ M: 0, L: 2 }))[0];
assert.deepEqual([r.stock, r.sizes], [{ M: 0, L: 5 }, ["L"]]); // cambió L acá, se vendió M
r = rebase(p({ M: 1 }, { price: 20 }), p({ M: 1 }), p({ M: 0 }))[0];
assert.deepEqual([r.price, r.stock.M], [20, 0]); // cambió el precio, se vendió M
r = rebase(p({ "Único": 4 }, { sizes: null }), p({ "Único": 1 }, { sizes: null }), p({ "Único": 1 }, { sizes: null }))[0];
assert.deepEqual([r.stock["Único"], r.sizes], [4, null]);
console.log("ok");
