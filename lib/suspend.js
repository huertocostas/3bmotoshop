// Modo suspendido (falta de pago del contrato): lo prende y apaga solo el administrador desde el panel.
// Con el modo prendido: la portada muestra "en pausa", no se aceptan compras ni consultas mayoristas,
// y los usuarios del local no pueden entrar al panel. Legales, arrepentimiento y avisos de Mercado Pago siguen andando.
const KEY = "sys:suspendido";

/** { at, by } si el sitio está suspendido, o null. */
export async function getSuspended(env) {
  try { return (await env.DATA?.get(KEY, "json")) || null; } catch { return null; }
}

export async function setSuspended(env, on, by) {
  if (on) await env.DATA.put(KEY, JSON.stringify({ at: new Date().toISOString(), by }));
  else await env.DATA.delete(KEY);
}

export const PAUSA_MSG = "La tienda online está en pausa por unos días. Escribinos por WhatsApp al 385 622-9058 y te atendemos.";
