// Una sola dirección pública: pages.dev y www redirigen a 3bmotoshop.com.ar. /api/ queda afuera para no cortar webhooks de Mercado Pago ya en curso.
const HOME = "3bmotoshop.com.ar";
// Protecciones para todas las respuestas: HTTPS siempre, nadie puede mostrar la página adentro de otra, y nada de plugins ni <base> ajenos.
const SEGURIDAD = {
  "strict-transport-security": "max-age=31536000",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};
export const onRequest = async ({ request, next }) => {
  const url = new URL(request.url);
  if ((url.hostname === "3bmotoshop.pages.dev" || url.hostname === "www." + HOME) && !url.pathname.startsWith("/api/"))
    return Response.redirect(`https://${HOME}${url.pathname}${url.search}`, 301);
  const r = await next(), res = new Response(r.body, r);
  for (const k in SEGURIDAD) res.headers.set(k, SEGURIDAD[k]);
  return res;
};
