// Una sola dirección pública: pages.dev y www redirigen a 3bmotoshop.com.ar. /api/ queda afuera para no cortar webhooks de Mercado Pago ya en curso.
const HOME = "3bmotoshop.com.ar";
export const onRequest = ({ request, next }) => {
  const url = new URL(request.url);
  if ((url.hostname === "3bmotoshop.pages.dev" || url.hostname === "www." + HOME) && !url.pathname.startsWith("/api/"))
    return Response.redirect(`https://${HOME}${url.pathname}${url.search}`, 301);
  return next();
};
