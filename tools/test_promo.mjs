// Self-check de la promo 2 cascos por $300.000 (FXX y HRO): node tools/test_promo.mjs
import assert from "node:assert/strict";
import { aplicarPromo } from "../lib/shop.js";

const L = (brand, unit, qty, talle = "M") => ({ brand, unit, qty, talle, title: brand });
const run = (...lines) => aplicarPromo({ lines, total: 0 });

assert.equal(run(L("FXX", 177000, 2)).total, 300000);
assert.equal(run(L("FXX", 177000, 1), L("HRO", 197700, 1)).total, 300000);
assert.equal(run(L("HRO", 197700, 2)).total, 300000);
// 3 cascos: el par son los 2 más caros (HRO); el FXX va a precio normal, en su renglón.
const t = run(L("FXX", 177000, 1), L("HRO", 197700, 2));
assert.equal(t.total, 477000);
// 3 del mismo modelo: el renglón se parte en 2 en promo + 1 normal.
const s = run(L("FXX", 177000, 3));
assert.deepEqual(s.lines.map((l) => [l.qty, l.unit]), [[2, 150000], [1, 177000]]);
assert.equal(s.total, 477000);
// Solo uno, otra marca, o accesorio sin talle: sin promo.
assert.equal(run(L("FXX", 177000, 1)).total, 177000);
assert.equal(run(L("FXX", 177000, 1), L("LS2 COSMOS", 289600, 1)).total, 466600);
assert.equal(run(L("FXX", 177000, 1), L("FXX", 29900, 1, null)).total, 206900);
// FXX rebatible no entra; HRO rebatible sí.
assert.equal(aplicarPromo({ lines: [{ ...L("FXX", 177000, 1) }, { ...L("FXX", 179100, 1), name: "FXX rebatible negro mate" }] }).total, 356100);
assert.equal(aplicarPromo({ lines: [{ ...L("FXX", 177000, 1) }, { ...L("HRO", 197700, 1), name: "HRO casco rebatible rojo azul" }] }).total, 300000);
// Un par que ya sale menos de $300.000 queda como está.
assert.equal(run(L("FXX", 140000, 2)).total, 280000);
console.log("promo ok");
