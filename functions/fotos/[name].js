// GET /fotos/<nombre-del-casco>-<foto>-<ancho>.<webp|jpg> — la foto del catálogo con el nombre del casco en la URL (para Google Imágenes).
// Sirve el archivo real de /img/p/<foto>-<ancho>.<ext>; el nombre se ignora, así que cambiarlo en el panel no rompe nada.
export async function onRequestGet({ request, params, env }) {
  const m = /-([0-9a-f]{8})-(320|480)\.(webp|jpg)$/.exec(String(params.name || ""));
  if (!m) return new Response("No encontrado", { status: 404 });
  const res = await env.ASSETS.fetch(new URL(`/img/p/${m[1]}-${m[2]}.${m[3]}`, request.url));
  if (!res.ok) return new Response("No encontrado", { status: 404 });
  return new Response(res.body, { headers: { "content-type": m[3] === "jpg" ? "image/jpeg" : "image/webp", "cache-control": "public, max-age=31536000, immutable" } });
}
