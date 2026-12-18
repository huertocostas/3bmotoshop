# 3B Moto Shop — sitio web

Sitio de una página para **3B Moto Shop**, casa de cascos certificados y accesorios para moto en Santiago del Estero (Av. Moreno Sur 652, mercado El Morterito).

- `public/` — sitio estático (HTML/CSS/JS, imágenes, video).
- `functions/api/` — funciones de Cloudflare Pages: `checkout` (Mercado Pago o reserva en efectivo) y `mp-webhook` (aviso de pagos aprobados).
- Legales: `public/legal.html` (términos, privacidad, devoluciones, cookies) y `public/arrepentimiento.html` + `functions/api/arrepentimiento.js` (botón de arrepentimiento, Disposición 954/2025: da el código de gestión al instante, lo guarda en KV como `arr:<código>` y avisa por Telegram). Compra y consulta mayorista piden aceptar términos y privacidad (el servidor lo exige). El mapa de Google solo se carga con consentimiento (aviso de cookies, se cambia desde el pie).
- `lib/` — lógica compartida (horarios, precios del servidor, aviso por Telegram). `lib/catalog.js` se genera solo.
- `public/admin/` — **panel** en `/admin`: catálogo (precios, fotos, stock por talle, marcas, categorías) y **ventas** (marcar pagada/cancelada, stock bajo, más vendidos).
- `tools/` — catálogo inicial (`catalogo.json` + `build_catalog.py`), que genera `lib/seed.js` y la versión estática de respaldo. Solo se usa si el catálogo de KV está vacío.

## Variables de entorno (Cloudflare Pages → Settings → Variables and Secrets)
- `MP_ACCESS_TOKEN` — Access Token de Mercado Pago (de prueba o de producción).
- `ADMIN_PASSWORD` — contraseña del administrador del panel `/admin` (acceso completo: cargar y borrar productos, precios, fotos, marcas, y manejar usuarios). Cambiarla cierra todas las sesiones abiertas.
- `ADMIN_USER` — opcional, nombre de usuario del administrador (por defecto `admin`).
- Usuarios del local: los crea el administrador en la pestaña **Usuarios** del panel (se guardan en KV como `user:<nombre>`, contraseña con PBKDF2). Solo pueden prender o apagar productos, cambiar precios y stock por talle, y manejar ventas; el servidor ignora cualquier otro cambio. Borrar un usuario o cambiarle la contraseña cierra sus sesiones al instante.
- Movimientos (`lib/audit.js`, `/api/admin/log`): cada ingreso, guardado del catálogo (con antes y después por campo), cambio de ventas y consultas, y alta o baja de usuarios queda en KV como `log:<orden>` por un año. Solo el administrador los ve, en la pestaña Usuarios, y puede deshacer un cambio del catálogo (no pisa lo que se haya vuelto a cambiar después).
- Modo suspendido (`lib/suspend.js`, `/api/admin/sistema`, `public/pausa.html`): el administrador lo prende desde la pestaña Usuarios (falta de pago). Mientras está prendido, la portada responde 503 con "Volvemos pronto", checkout y mayorista rechazan pedidos y los usuarios del local no entran al panel. Legales, arrepentimiento y el webhook de Mercado Pago siguen andando. Se guarda en KV como `sys:suspendido`.
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` — opcional, para recibir cada venta, reserva y consulta mayorista en Telegram. El token lo da @BotFather al crear el bot; el chat id sale de mandarle un mensaje al bot y abrir `https://api.telegram.org/bot<TOKEN>/getUpdates` (campo `chat.id`).

Los bindings están en `wrangler.toml`: `DB` (D1) y `DATA` (KV, fotos subidas desde el panel y límite de intentos de login).

## Base de datos (Cloudflare D1, esquema gestion_cascos)
- `migrations/0001_gestion_cascos.sql` — el esquema de [gestion-cascos](https://github.com/huertocostas/gestion-cascos) pasado a SQLite: marcas, categorias, productos, clientes, ventas, detalle_ventas y las vistas vw_detalle_ventas, vw_stock_bajo, vw_clientes_frecuentes, vw_top_cascos. Sin los datos de ejemplo.
- `migrations/0002_tienda_web.sql` — tablas aparte para lo que la web necesita: `web_modelos` (descripción, foto y visible de cada tarjeta), `web_ventas` (forma de pago, entrega, n.º de pago MP) y `web_config` (versión del catálogo, orden de marcas).
- Cada tarjeta del catálogo es un **modelo**; en `productos` hay **una fila por talle** con su stock (`codigo` = `<modelo>-<talle>`, los que no usan talle: talle `Único`, código `<modelo>-U`).
- Cada compra crea cliente (por DNI), venta `pendiente` y su detalle. Mercado Pago aprobado → `pagada` y descuenta stock en un solo batch; rechazado → `cancelada` sin tocar stock. Las reservas en efectivo se marcan pagadas desde el panel.
- Visitas: la página avisa a `/api/visita` una vez por visita (sin cookies, `sessionStorage`), se suman por día en `web_visitas` (`migrations/0004`, la tabla también se crea sola) y se ven en la pestaña Ventas del panel.
- La compra minorista no pide DNI: el cliente se guarda con `dni` = `T` + su teléfono. El DNI real solo se pide en la **consulta mayorista** (`migrations/0003`, tabla `web_consultas`), que queda en el panel y se manda al WhatsApp mayorista para responderla.
- Sin el binding `DB` el sitio sigue funcionando con el catálogo de KV.
- Aplicar migraciones: `npx wrangler d1 migrations apply gestion_cascos --remote`. Carga inicial desde KV: `node tools/catalog_to_sql.mjs catalogo-kv.json > carga.sql`.

## Desarrollo local
`npm install` y `npm run dev` (Wrangler). Variables locales en `.dev.vars`.

Publicado en https://3bmotoshop.com.ar (dominio en NIC a nombre del desarrollador, delegado a Cloudflare; 3bmotoshop.pages.dev redirige ahí) — cada push a `main` se publica solo.
