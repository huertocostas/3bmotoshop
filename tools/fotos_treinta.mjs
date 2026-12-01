// Baja la galería de fotos de cada producto desde el catálogo de Treinta y genera lib/fotos.js.
// Uso (desde site/): node tools/fotos_treinta.mjs <treinta.json> <carpeta-temporal>
// treinta.json = [{id, name, urls:[...]}] (sale de leer cada página de producto de Treinta).
// Fotos: public/img/g/<8 chars>-960.webp y -480.webp, sin recortar (la tarjeta usa img/p, recortada).
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const [, , src, tmp] = process.argv;
const FF = process.env.FFMPEG || "ffmpeg";
const treinta = JSON.parse(fs.readFileSync(src, "utf8"));
const live = await (await fetch("https://3bmotoshop.pages.dev/")).text();
// id del producto e id de su foto actual, de cada tarjeta publicada
const ours = [...live.matchAll(/<article class="prod"><div class="prod__img"[^>]*>(?:<img src="\/?(?:img\/p|media)\/([0-9a-z]+)-[^>]*>)?[\s\S]*?data-id="([0-9a-z]+)"/g)].map((m) => ({ img: m[1] || "", id: m[2] }));
const key = (u) => path.basename(u).slice(0, 8);
fs.mkdirSync(tmp, { recursive: true });
fs.mkdirSync("public/img/g", { recursive: true });

const out = {}, miss = [];
for (const p of ours) {
  const t = treinta.find((t) => t.urls.some((u) => key(u) === p.id || key(u) === p.img));
  if (!t || t.urls.length < 2) { miss.push(p.id); continue; }
  out[p.id] = t.urls.map((u) => {
    const k = key(u), raw = path.join(tmp, path.basename(u));
    if (!fs.existsSync(`public/img/g/${k}-960.webp`)) {
      if (!fs.existsSync(raw)) execFileSync("curl", ["-sfL", "-o", raw, u]);
      for (const w of [960, 480]) execFileSync(FF, ["-v", "error", "-y", "-i", raw, "-vf", `scale='min(${w},iw)':-2`, "-c:v", "libwebp", "-quality", "80", `public/img/g/${k}-${w}.webp`]);
    }
    return k;
  });
}
fs.writeFileSync("lib/fotos.js", "// Galería de cada producto (generado por tools/fotos_treinta.mjs). La primera es la principal de Treinta.\nexport default " + JSON.stringify(out) + ";\n");
console.log("con galería:", Object.keys(out).length, "de", ours.length, "| sin galería:", miss.join(" "));
