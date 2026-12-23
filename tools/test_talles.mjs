// node tools/test_talles.mjs — el 3XL es solo de LS2 Cosmos y no se pierde si ya estaba cargado.
import assert from "node:assert";
import { cleanCatalog } from "../lib/catalog-store.js";
import { renderCatalog } from "../lib/render.js";
const p = (id, brand, stock) => ({ id, brand, name: `${brand} ${id}`, price: 1000, stock, sizes: [], categoria: "Integral" });
const cat = cleanCatalog({ brands: [], products: [p("a", "LS2 COSMOS", { XXL: 1, "3XL": 2 }), p("b", "FXX", { M: 1 }), p("c", "HRO", { "3XL": 1 }), p("d", "LS2 COSMOS", { M: 1 })] });
const [a, b, c, d] = cat.products;
assert.deepEqual(a.sizes, ["XXL", "3XL"]);
assert(!("3XL" in b.stock)); // las otras marcas no suman el talle
assert.equal(c.stock["3XL"], 1);
assert.equal(d.stock["3XL"], 0);
const html = renderCatalog(cat, "https://x");
assert(html.includes('data-sizes="XXL,3XL"') && html.includes("<option>3XL</option>"));
console.log("ok");
