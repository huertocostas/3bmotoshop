// Carrito y checkout de 3B Moto Shop.
(function () {
  var d = document, KEY = "3b-cart", WA = "543856229058";
  var TALLES = ["XS", "S", "M", "L", "XL", "XXL"];
  var cart = load();
  var state = { view: "cart", customer: { name: "", dni: "", phone: "" }, delivery: "retiro", method: "mp", error: "", busy: false, result: null, may: false, accept: false, maypago: "efectivo" };
  var drawer = d.getElementById("drawer"), body = d.getElementById("drawerBody"), foot = d.getElementById("drawerFoot");
  var count = d.getElementById("cartCount"), openBtn = d.getElementById("cartOpen"), lastFocus = null;
  var title = d.getElementById("drawerTitle");
  // Mayorista: cuenta aceptada por el dueño (null = no entró). mayView: "login" | "registro" | "enviado".
  var mayUser = null, mayMin = 0, mayView = "login", mayForm = { nombre: "", doc: "", telefono: "", password: "", codigo: "" };
  fetch("/api/mayorista/sesion").then(function (r) { return r.json(); }).then(function (j) { mayMin = j.minimo || 0; if (j.ok) mayUser = j; if (drawer.classList.contains("is-open")) render(); }).catch(function () {});

  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} }
  function money(n) { return "$ " + Math.round(n).toLocaleString("es-AR"); }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  // l.price es el precio del panel. Con Mercado Pago se paga el de lista (+8%); con transferencia o efectivo, el del panel.
  function lista(n) { return Math.round(n * 1.08 / 100) * 100; }
  // Con 2 visores (l.vis === 2) el precio del panel es l.v2; el stock es el mismo.
  function base(l) { return l.vis === 2 && l.v2 ? l.v2 : l.price; }
  function unit(l) { return state.method === "mp" ? lista(base(l)) : base(l); }
  // Promo 2 cascos por $300.000 en FXX y HRO, solo con efectivo o transferencia (misma cuenta que aplicarPromo en lib/shop.js).
  var PROMO = { marcas: ["FXX", "HRO"], par: 300000 };
  function promoDesc() {
    var u = [];
    cart.forEach(function (l) {
      if (!l.brand) { var c = d.querySelector('.prod[data-id="' + l.id + '"]'), b = c && c.closest(".brand"); l.brand = b ? b.querySelector("h3").textContent : ""; } // carritos de antes de la promo
      // los FXX rebatibles no entran en la promo
      if (l.s && PROMO.marcas.indexOf(l.brand) >= 0 && !(l.brand === "FXX" && /rebatible/i.test(l.name))) for (var k = 0; k < l.qty; k++) u.push(base(l)); });
    u.sort(function (a, b) { return b - a; });
    for (var k = 0, d = 0; k + 1 < u.length && u[k] + u[k + 1] > PROMO.par; k += 2) d += u[k] + u[k + 1] - PROMO.par;
    return d;
  }
  function total() { return cart.reduce(function (s, l) { return s + unit(l) * l.qty; }, 0) - (state.method === "mp" ? 0 : promoDesc()); }
  function ahorro() { return cart.reduce(function (s, l) { return s + (lista(base(l)) - base(l)) * l.qty; }, 0); }
  function units() { return cart.reduce(function (s, l) { return s + l.qty; }, 0); }

  function badge() {
    var n = units(); count.textContent = n; count.hidden = !n;
    openBtn.setAttribute("aria-label", n ? "Abrir carrito, " + n + " productos" : "Abrir carrito");
  }

  // Contorno de cabeza de cada talle (misma tabla que la guía de talles de la portada)
  var CM = { XS: "53 a 54", S: "55 a 56", M: "57 a 58", L: "59 a 60", XL: "61 a 62", XXL: "63 a 64", "3XL": "65 a 66" };
  function cmText(t) { return t && CM[t] ? "Talle " + t + ": contorno de cabeza de " + CM[t] + " cm" : "Elegí un talle para ver a cuántos centímetros equivale"; }
  // Talles de cada casco: tocar uno lo elige (y lo marca también en la ficha abierta)
  d.addEventListener("click", function (ev) {
    var t = ev.target.closest(".sz button"); if (!t) return;
    var card = t.closest(".prod") || fichaCard; if (!card) return;
    var on = t.getAttribute("aria-pressed") !== "true", txt = t.textContent;
    [card.querySelector(".sz"), sheet.open && sheet.querySelector(".sz")].forEach(function (g) {
      if (g) g.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", on && b.textContent === txt ? "true" : "false"); });
    });
    var cm = sheet.open && sheet.querySelector(".ficha__cm"); if (cm) cm.textContent = cmText(on ? txt : "");
  });
  // 1 o 2 visores: siempre queda uno elegido; en la ficha el precio cambia con la opción.
  d.addEventListener("click", function (ev) {
    var t = ev.target.closest(".vis button"); if (!t) return;
    var card = t.closest(".prod") || fichaCard; if (!card) return;
    var v = t.getAttribute("data-vis");
    [card.querySelector(".vis"), sheet.open && sheet.querySelector(".vis")].forEach(function (g) {
      if (g) g.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-vis") === v ? "true" : "false"); });
    });
    if (sheet.open) fichaPrice(card);
  });
  function visOf(card) { var b = card.querySelector('.vis [aria-pressed="true"]'); return b && b.getAttribute("data-vis") === "2" ? 2 : 1; }
  function fichaPrice(card) {
    var p = visOf(card) === 2 ? +card.getAttribute("data-v2") : +card.getAttribute("data-base"), a = sheet.querySelector(".price"), b = sheet.querySelector(".price-alt");
    if (!p) return;
    if (a) a.textContent = money(p);
    if (b) b.textContent = "Con tarjeta " + money(lista(p));
  }

  // Botones "Agregar" del catálogo
  d.addEventListener("click", function (ev) {
    var b = ev.target.closest(".add"); if (!b) return;
    var card = b.closest(".prod"), id = b.getAttribute("data-id");
    var price = +card.getAttribute("data-base") || parseInt(card.querySelector(".price").textContent.replace(/\D/g, ""), 10);
    var sz = b.getAttribute("data-sizes") || "", needsSize = sz !== "";
    var pick = card.querySelector('.sz [aria-pressed="true"]'), talle = pick ? pick.textContent : "", vis = visOf(card), v2 = +card.getAttribute("data-v2") || 0;
    var ex = cart.find(function (l) { return l.id === id && l.talle === talle && (l.vis || 1) === vis; });
    if (ex) ex.qty = Math.min(10, ex.qty + 1);
    else cart.push({ key: id + "-" + Date.now(), id: id, name: card.querySelector("h4").textContent, thumb: (card.querySelector(".prod__img img") || {}).getAttribute ? card.querySelector(".prod__img img").getAttribute("srcset").split(" ")[0] : "", price: price, may: +card.getAttribute("data-pmay") || 0, qty: 1, s: needsSize, sizes: needsSize ? sz.split(",") : [], talle: talle, v2: v2, vis: vis, brand: (card.closest(".brand") && card.closest(".brand").querySelector("h3").textContent) || "" });
    save(); badge();
    b.classList.add("is-added"); b.textContent = "Agregado";
    setTimeout(function () { b.classList.remove("is-added"); b.textContent = "Agregar"; }, 1400);
    openBtn.classList.remove("bump"); void openBtn.offsetWidth; openBtn.classList.add("bump");
    open();
  });

  function open(keep) { lastFocus = d.activeElement; if (keep !== true && state.view !== "cart") state.view = "cart"; render(); drawer.classList.add("is-open"); drawer.setAttribute("aria-hidden", "false"); d.body.style.overflow = "hidden"; setTimeout(function () { drawer.querySelector(".x").focus(); }, 50); }
  function close() { drawer.classList.remove("is-open"); drawer.setAttribute("aria-hidden", "true"); d.body.style.overflow = ""; if (lastFocus) lastFocus.focus(); }
  openBtn.addEventListener("click", function () { open(); });
  drawer.addEventListener("click", function (ev) { if (ev.target.closest("[data-close]")) close(); });
  d.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && drawer.classList.contains("is-open")) close(); });

  // Interruptor "Comprar como mayorista": cambia el carrito a precio mayorista (con cuenta aceptada por el local).
  function maySwitch() {
    return '<label class="mayswitch"><input type="checkbox" id="maySw"' + (state.may ? " checked" : "") + '><span class="tg" aria-hidden="true"></span>' +
      "<span><b>Comprar como mayorista</b><small>Para comercios y revendedores, con cuenta aprobada</small></span></label>";
  }
  function mayPrice(l) {
    var c = d.querySelector('.prod[data-id="' + l.id + '"]'), m = l.may || (c ? +c.getAttribute("data-pmay") || 0 : 0);
    return m && l.vis === 2 && l.v2 ? m + l.v2 - l.price : m; // el visor extra suma lo mismo que en el precio minorista
  }
  function linesHtml() {
    return cart.map(function (l, i) {
      var sel = l.s ? '<select data-i="' + i + '" class="' + (l.talle ? "" : "need") + '" aria-label="Talle de ' + esc(l.name) + '"><option value="">Elegí talle</option>' +
        (l.sizes && l.sizes.length ? l.sizes : TALLES).map(function (t) { return '<option' + (l.talle === t ? " selected" : "") + ">" + t + "</option>"; }).join("") + "</select>" : "";
      if (l.v2) sel += '<select data-vis="' + i + '" aria-label="Visores de ' + esc(l.name) + '"><option value="1">1 visor</option><option value="2"' + (l.vis === 2 ? " selected" : "") + ">2 visores</option></select>";
      return '<div class="line"><img src="' + esc((l.thumb || "img/p/" + l.id + "-320.webp").replace(/^(?!\/|https?:)/, "/")) + '" alt="" width="64" height="80"><div><h4>' + esc(l.name) + '</h4><div class="lp">' + (state.may ? (mayPrice(l) ? money(mayPrice(l)) + ' <span class="tachado">' + money(lista(base(l))) + "</span>" : '<span class="err">Sin precio mayorista</span>') : money(unit(l))) + "</div>" + sel + "</div>" +
        '<div class="qty"><button type="button" data-q="-1" data-i="' + i + '" aria-label="Quitar uno">−</button><span>' + l.qty + '</span><button type="button" data-q="1" data-i="' + i + '" aria-label="Agregar uno">+</button></div></div>';
    }).join("");
  }
  function render() {
    var mayDone = state.view === "done" && state.result && state.result.method === "mayorista";
    title.textContent = (state.view !== "done" && state.may) || mayDone ? "Precio mayorista" : "Tu pedido";
    if (state.view === "done") return renderDone();
    if (state.may) return renderMay();
    if (!cart.length) {
      body.innerHTML = '<p class="empty">Tu carrito está vacío.<br>Elegí un casco del catálogo.</p>' + maySwitch();
      foot.innerHTML = '<a class="btn btn--ghost pay" href="#catalogo" data-close>Ver catálogo</a>';
      return;
    }
    var h = linesHtml();
    h += '<p class="note" style="font-size:var(--fs-sm);margin-top:12px">¿No sabés tu talle? <a href="#tipos" data-close style="color:var(--accent)">Mirá la guía de talles</a>. Confirmamos stock por WhatsApp.</p>';
    h += maySwitch();
    h += '<form class="form" id="coForm" novalidate>' +
      '<label>Nombre y apellido<input name="name" autocomplete="name" required value="' + esc(state.customer.name) + '"></label>' +
      '<label>Teléfono / WhatsApp<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="385 ..." value="' + esc(state.customer.phone) + '"></label>' +
      '<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<fieldset class="opts"><legend>Entrega</legend>' +
      opt("delivery", "retiro", "Retiro en el local", "Av. Moreno Sur 652, El Morterito") +
      opt("delivery", "envio", "Envío a domicilio", "A todo el país. El costo se coordina por WhatsApp") + "</fieldset>" +
      '<fieldset class="opts"><legend>Forma de pago</legend>' +
      opt("method", "mp", "Mercado Pago", "Entrando con tu cuenta de Mercado Pago: tarjeta en cuotas o dinero en cuenta") +
      opt("method", "transferencia", "Transferencia", "Transferís al alias 3bmotoshop y nos mandás el comprobante por WhatsApp") +
      opt("method", "efectivo", "Efectivo en el local", "Reservás ahora y pagás cuando pasás a buscarlo") + "</fieldset>" + accept() + "</form>";
    body.innerHTML = h;
    var label = { mp: "Pagar con Mercado Pago", transferencia: "Hacer el pedido", efectivo: "Reservar y pagar en el local" }[state.method];
    foot.innerHTML = '<div class="total"><span>Total</span><b>' + money(total()) + "</b></div>" +
      '<p class="ahorro">' + (state.method === "mp" ? "Con transferencia o efectivo: " + money(total() - ahorro() - promoDesc()) + (promoDesc() ? " (con la promo 2 cascos por $ 300.000)" : "")
        : "Descuento por transferencia o efectivo: −" + money(ahorro()) + (promoDesc() ? "<br>Promo 2 cascos por $ 300.000: −" + money(promoDesc()) : "")) + "</p>" +
      '<button class="btn pay" type="button" id="payBtn"' + (state.busy ? " disabled" : "") + ">" + (state.busy ? "Procesando…" : label) + "</button>" +
      (state.error ? '<p class="err" role="alert">' + esc(state.error) + "</p>" : "");
    d.getElementById("payBtn").addEventListener("click", submit);
  }
  function field(label, name, attrs) { return "<label>" + label + '<input name="' + name + '" ' + attrs + ' value="' + esc(mayForm[name] || "") + '"></label>'; }
  function renderMay() {
    var err = state.error ? '<p class="err" role="alert">' + esc(state.error) + "</p>" : "";
    if (!mayUser) {
      var tabs = '<div class="maytabs" role="tablist"><button type="button" role="tab" data-mv="login" aria-selected="' + (mayView === "login") + '">Ya tengo cuenta</button><button type="button" role="tab" data-mv="registro" aria-selected="' + (mayView !== "login") + '">Registrarme</button></div>';
      if (mayView === "clave") {
        body.innerHTML = maySwitch() + '<p class="maynote">Escribí el código que te pasó el local y elegí tu contraseña nueva.</p>' + tabs + '<form class="form" id="mayForm" novalidate>' +
          field("DNI o CUIT", "doc", 'inputmode="numeric" autocomplete="username" maxlength="13" placeholder="Sin puntos ni guiones"') +
          field("Código", "codigo", 'autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="12"') +
          field("Contraseña nueva", "password", 'type="password" autocomplete="new-password" maxlength="100" placeholder="Al menos 6 caracteres"') + "</form>";
        foot.innerHTML = '<button class="btn pay" type="button" id="mayBtn"' + (state.busy ? " disabled" : "") + ">" + (state.busy ? "Guardando…" : "Guardar contraseña") + "</button>" + err;
        d.getElementById("mayBtn").addEventListener("click", sendClave); return;
      }
      if (mayView === "enviado") {
        body.innerHTML = maySwitch() + '<div class="done"><p class="big">Solicitud enviada</p><p>El local revisa tu solicitud y te avisa por WhatsApp cuando esté aceptada. Después entrás con tu documento y tu contraseña para comprar a precio mayorista.</p><p>Si ya tenías cuenta con ese documento, entrá con tu contraseña de siempre.</p></div>';
        foot.innerHTML = '<button class="btn btn--ghost pay" type="button" data-mv="login">Ya me aceptaron: entrar</button>'; return;
      }
      var reg = mayView === "registro";
      body.innerHTML = maySwitch() + '<p class="maynote">Los precios mayoristas se ven en cada casco. Para comprar a ese precio necesitás una cuenta aprobada por el local' + (mayMin ? ", y la compra mínima es de <b>" + mayMin + " cascos</b> por pedido." : ".") + "</p>" + tabs +
        '<form class="form" id="mayForm" novalidate>' + (reg ? field("Nombre y apellido o comercio", "nombre", 'autocomplete="name" maxlength="120"') : "") +
        field("DNI o CUIT", "doc", 'inputmode="numeric" autocomplete="username" maxlength="13" placeholder="Sin puntos ni guiones"') +
        (reg ? field("Teléfono / WhatsApp", "telefono", 'type="tel" inputmode="tel" autocomplete="tel" placeholder="385 ..."') : "") +
        field(reg ? "Elegí una contraseña" : "Contraseña", "password", 'type="password" autocomplete="' + (reg ? "new-password" : "current-password") + '" maxlength="100"' + (reg ? ' placeholder="Al menos 6 caracteres"' : "")) +
        '<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' + (reg ? accept() : '<p class="maynote">¿Olvidaste tu contraseña? Pedile un código al local por WhatsApp. <a href="#" data-mv="clave">Tengo un código</a></p>') + "</form>";
      foot.innerHTML = '<button class="btn pay" type="button" id="mayBtn"' + (state.busy ? " disabled" : "") + ">" + (state.busy ? "Enviando…" : reg ? "Enviar solicitud" : "Entrar") + "</button>" + err;
      d.getElementById("mayBtn").addEventListener("click", reg ? sendRegistro : sendLogin);
      return;
    }
    // Solo los cascos (líneas con talle) cuentan para la compra mínima.
    var n = cart.reduce(function (s, l) { return s + (l.s ? l.qty : 0); }, 0), min = mayUser.minimo || 1, falta = Math.max(0, min - n);
    var tot = cart.reduce(function (s, l) { return s + mayPrice(l) * l.qty; }, 0);
    body.innerHTML = maySwitch() + '<p class="maynote">Hola, <b>' + esc(mayUser.nombre) + '</b>. Estás comprando a precio mayorista. <a href="#" id="maySalir">Salir</a></p>' +
      (cart.length ? linesHtml() : '<p class="empty">Tu carrito está vacío.<br>Agregá cascos del catálogo.</p>') +
      '<p class="maymin' + (falta ? " falta" : "") + '">Compra mínima: ' + min + " cascos (los accesorios no cuentan). " + (falta ? (falta === 1 ? "Te falta 1 casco." : "Te faltan " + falta + " cascos.") : "Ya llegaste al mínimo.") + "</p>" +
      '<form class="form" id="mayForm" novalidate><fieldset class="opts"><legend>Entrega</legend>' +
      opt("delivery", "retiro", "Retiro en el local", "Av. Moreno Sur 652, El Morterito") + opt("delivery", "envio", "Envío", "A todo el país. El costo se coordina por WhatsApp") + "</fieldset>" +
      '<fieldset class="opts"><legend>Forma de pago</legend>' + optMay("efectivo", "Efectivo", "Pagás al retirar o al coordinar la entrega") + optMay("transferencia", "Transferencia", "Te pasamos los datos por WhatsApp") + "</fieldset>" + accept() + "</form>";
    foot.innerHTML = '<div class="total"><span>Total mayorista</span><b>' + money(tot) + "</b></div>" +
      '<button class="btn pay" type="button" id="mayBtn"' + (state.busy || falta || !cart.length ? " disabled" : "") + ">" + (state.busy ? "Enviando…" : "Confirmar pedido mayorista") + "</button>" + err;
    d.getElementById("mayBtn").addEventListener("click", sendMayOrder);
  }
  function optMay(val, t, sub) {
    return '<label class="opt"><input type="radio" name="maypago" value="' + val + '"' + (state.maypago === val ? " checked" : "") + "><span>" + t + "</span><small>" + sub + "</small></label>";
  }
  function post(url, data, method) {
    return fetch(url, { method: method || "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok && j.ok, j: j }; }); });
  }
  function fail(msg) { state.busy = false; state.error = msg; render(); }
  function sendLogin() {
    state.error = ""; state.busy = true; render();
    post("/api/mayorista/sesion", { doc: mayForm.doc, password: mayForm.password }).then(function (r) {
      if (!r.ok) return fail(r.j.error || "No se pudo entrar.");
      state.busy = false; mayUser = r.j; mayForm.password = ""; render();
    }).catch(function () { fail("Sin conexión. Probá de nuevo."); });
  }
  function sendClave() {
    state.error = ""; state.busy = true; render();
    post("/api/mayorista/registro", { doc: mayForm.doc, codigo: mayForm.codigo, password: mayForm.password }, "PUT").then(function (r) {
      if (!r.ok) return fail(r.j.error || "No se pudo cambiar la contraseña.");
      mayForm.codigo = ""; mayView = "login"; sendLogin();
    }).catch(function () { fail("Sin conexión. Probá de nuevo."); });
  }
  function sendRegistro() {
    state.error = "";
    if (!state.accept) return fail(NEED_ACCEPT);
    state.busy = true; render();
    var hp = d.querySelector('#mayForm [name="website"]');
    post("/api/mayorista/registro", { nombre: mayForm.nombre, doc: mayForm.doc, telefono: mayForm.telefono, password: mayForm.password, accept: true, website: hp ? hp.value : "" }).then(function (r) {
      if (!r.ok) return fail(r.j.error || "No se pudo enviar la solicitud.");
      state.busy = false; mayForm.password = ""; mayView = "enviado"; render();
    }).catch(function () { fail("Sin conexión. Probá de nuevo."); });
  }
  function sendMayOrder() {
    state.error = "";
    var miss = cart.find(function (l) { return l.s && !l.talle; });
    if (miss) return fail('Elegí el talle de "' + miss.name + '".');
    if (!state.accept) return fail(NEED_ACCEPT);
    state.busy = true; render();
    post("/api/checkout", { mayorista: true, items: cart.map(function (l) { return { id: l.id, qty: l.qty, talle: l.talle, visores: l.vis || 1 }; }), delivery: state.delivery, method: state.maypago, accept: true }).then(function (r) {
      if (!r.ok) { if (r.j.error && /Entrá con tu cuenta/.test(r.j.error)) mayUser = null; return fail(r.j.error || "No se pudo enviar el pedido."); }
      state.busy = false; state.result = r.j; state.view = "done"; cart = []; save(); badge(); render();
    }).catch(function () { fail("Sin conexión. Probá de nuevo."); });
  }
  d.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-may]"); if (!b) return;
    ev.preventDefault(); state.may = true; state.view = "cart"; state.error = "";
    if (drawer.classList.contains("is-open")) render(); else open(true);
  });
  drawer.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-mv]"); if (t) { ev.preventDefault(); mayView = t.getAttribute("data-mv"); state.error = ""; return render(); }
    if (ev.target.id === "maySalir") { ev.preventDefault(); fetch("/api/mayorista/sesion", { method: "DELETE" }); mayUser = null; mayView = "login"; render(); }
  });
  d.addEventListener("change", function (ev) {
    if (ev.target.id !== "maySw") return;
    state.may = ev.target.checked; state.error = ""; render();
    var sw = d.getElementById("maySw"); if (sw) sw.focus();
  });

  // Consentimiento para usar los datos (Ley 25.326): obligatorio en los dos formularios.
  function accept() {
    return '<label class="acc"><input type="checkbox" name="accept"' + (state.accept ? " checked" : "") + '> <span>Acepto los <a href="/legal#terminos" target="_blank" rel="noopener">términos y condiciones</a> y la <a href="/legal#privacidad" target="_blank" rel="noopener">política de privacidad</a>, y que usen mis datos para gestionar este pedido.</span></label>';
  }
  var NEED_ACCEPT = "Aceptá los términos y la política de privacidad para seguir.";
  function opt(name, val, title, sub) {
    return '<label class="opt"><input type="radio" name="' + name + '" value="' + val + '"' + (state[name] === val ? " checked" : "") + "><span>" + title + "</span><small>" + sub + "</small></label>";
  }

  body.addEventListener("click", function (ev) {
    var q = ev.target.closest("[data-q]"); if (!q) return;
    var i = +q.getAttribute("data-i"); cart[i].qty += +q.getAttribute("data-q");
    if (cart[i].qty < 1) cart.splice(i, 1); else cart[i].qty = Math.min(state.may ? 99 : 10, cart[i].qty);
    save(); badge(); render();
  });
  body.addEventListener("change", function (ev) {
    var t = ev.target;
    if (t.matches("select[data-i]")) { cart[+t.getAttribute("data-i")].talle = t.value; t.classList.toggle("need", !t.value); save(); }
    if (t.matches("select[data-vis]")) { cart[+t.getAttribute("data-vis")].vis = +t.value; save(); render(); }
    if (t.name === "delivery" || t.name === "method" || t.name === "maypago") { state[t.name] = t.value; render(); }
    if (t.name === "accept") state.accept = t.checked;
  });
  body.addEventListener("input", function (ev) { var t = ev.target; if (t.name === "name" || t.name === "phone" || t.name === "dni") state.customer[t.name] = t.value; if (t.form && t.form.id === "mayForm" && t.name in mayForm) mayForm[t.name] = t.value; });

  function submit() {
    state.error = "";
    var miss = cart.find(function (l) { return l.s && !l.talle; });
    if (miss) { state.error = 'Elegí el talle de "' + miss.name + '".'; return render(); }
    if (state.customer.name.trim().split(/\s+/).length < 2) { state.error = "Escribí tu nombre y apellido."; return render(); }
    if (state.customer.phone.replace(/\D/g, "").length < 8) { state.error = "Escribí un teléfono válido."; return render(); }
    if (!state.accept) { state.error = NEED_ACCEPT; return render(); }
    state.busy = true; render();
    var hp = d.querySelector('#coForm [name="website"]');
    fetch("/api/checkout", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: cart.map(function (l) { return { id: l.id, qty: l.qty, talle: l.talle, visores: l.vis || 1 }; }), customer: state.customer, delivery: state.delivery, method: state.method, accept: true, website: hp ? hp.value : "" })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        state.busy = false;
        if (!res.ok || !res.j.ok) { state.error = (res.j && res.j.error) || "No se pudo procesar el pedido."; return render(); }
        if (res.j.method === "mp") { location.href = res.j.url; return; }
        state.result = res.j; state.view = "done"; cart = []; save(); badge(); render();
      })
      .catch(function () { state.busy = false; state.error = "Sin conexión. Probá de nuevo."; render(); });
  }

  function aliasBox(a, t) {
    return a ? '<p class="alias">Alias <strong>' + esc(a) + '</strong> <button type="button" class="btn btn--ghost" data-copy="' + esc(a) + '">Copiar</button></p>' + (t ? '<p class="titular">A nombre de ' + esc(t) + "</p>" : "") : "";
  }
  d.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-copy]"); if (!b) return;
    (navigator.clipboard ? navigator.clipboard.writeText(b.getAttribute("data-copy")) : Promise.reject()).then(function () { b.textContent = "Copiado"; }, function () { b.textContent = "Mantené apretado para copiar"; });
  });
  function renderDone() {
    var r = state.result || {};
    if (r.method === "mayorista") {
      body.innerHTML = '<div class="done"><p class="mono kicker" style="justify-content:center">Pedido mayorista enviado</p><p class="big">Total ' + esc(r.total) + "</p>" +
        "<p>Pago: " + esc(r.pago) + ". Te escribimos por WhatsApp para confirmar stock y coordinar el pago y la entrega.</p>" + (r.alias ? aliasBox(r.alias, r.titular) + "<p>Cuando transfieras, mandanos el comprobante por WhatsApp.</p>" : "") + (r.id ? '<span class="code">' + esc(r.id) + "</span>" : "") + "</div>";
      foot.innerHTML = '<a class="btn pay" href="https://wa.me/' + esc(r.whatsapp) + "?text=" + encodeURIComponent(r.whatsappText || "") + '" target="_blank" rel="noopener">Avisar por WhatsApp</a>' +
        '<button class="btn btn--ghost pay" type="button" id="mayBack">Volver al carrito</button>';
      d.getElementById("mayBack").addEventListener("click", function () { state.view = "cart"; render(); });
      return;
    }
    var wa = "https://wa.me/" + WA + "?text=" + encodeURIComponent(r.whatsappText || "");
    if (r.method === "efectivo") {
      body.innerHTML = '<div class="done"><p class="mono kicker" style="justify-content:center">Reserva confirmada</p><p class="big">' + esc(r.when) + "</p>" +
        "<p>Pasá por <strong>" + esc(r.address) + "</strong> y pagás en efectivo al retirar.</p><p>Total: <strong>" + esc(r.total) + "</strong></p>" +
        '<span class="code">' + esc(r.id) + '</span><p style="font-size:var(--fs-sm)">Mostrá este número de pedido en el local.</p></div>';
      foot.innerHTML = '<a class="btn pay" href="' + wa + '" target="_blank" rel="noopener">Avisar por WhatsApp</a>';
      return;
    }
    if (r.method === "transferencia") {
      body.innerHTML = '<div class="done"><p class="mono kicker" style="justify-content:center">Pedido recibido</p><p class="big">Transferí ' + esc(r.total) + "</p>" + aliasBox(r.alias, r.titular) +
        "<p>Después mandanos el <strong>comprobante</strong> por WhatsApp con tu número de pedido. Cuando confirmemos el pago, preparamos tu pedido para el retiro o el envío.</p>" +
        '<span class="code">' + esc(r.id) + "</span></div>";
      foot.innerHTML = '<a class="btn pay" href="' + wa + '" target="_blank" rel="noopener">Enviar comprobante por WhatsApp</a>';
      return;
    }
    var map = { ok: ["Pago aprobado", "Ya recibimos tu pago. Te escribimos por WhatsApp para coordinar el retiro o el envío."],
      pendiente: ["Pago pendiente", "Mercado Pago está procesando el pago. Te avisamos apenas se acredite."],
      error: ["No se pudo completar el pago", "No se hizo ningún cobro. Podés intentar de nuevo o elegir pagar en efectivo en el local."] };
    var m = map[r.status] || map.error;
    body.innerHTML = '<div class="done"><p class="big">' + m[0] + "</p><p>" + m[1] + "</p>" + (r.id ? '<span class="code">' + esc(r.id) + "</span>" : "") + "</div>";
    foot.innerHTML = r.status === "error" ? '<button class="btn pay" type="button" id="retry">Volver al carrito</button>' :
      '<a class="btn pay" href="https://wa.me/' + WA + "?text=" + encodeURIComponent("Hola! Pagué el pedido " + (r.id || "") + " con Mercado Pago en la web.") + '" target="_blank" rel="noopener">Escribir por WhatsApp</a>';
    var rb = d.getElementById("retry"); if (rb) rb.addEventListener("click", function () { state.view = "cart"; render(); });
  }

  // Vuelta desde Mercado Pago: ?pago=ok|pendiente|error&pedido=...
  var qs = new URLSearchParams(location.search), pago = qs.get("pago");
  if (pago) {
    if (pago === "ok") { cart = []; save(); }
    state.result = { method: "mp", status: pago, id: qs.get("pedido") || qs.get("external_reference") };
    state.view = "done";
    history.replaceState(null, "", location.pathname + "#catalogo");
    badge(); open(true);
  } else badge();

  // Estadísticas del dueño: una ficha abierta o un "Encargalo" por producto y por visita. No se manda nada de quién es.
  function ping(id, tipo) {
    var k = "3b-i-" + tipo + "-" + id;
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch (e) {}
    var data = JSON.stringify({ id: id, tipo: tipo });
    try { if (navigator.sendBeacon && navigator.sendBeacon("/api/interes", new Blob([data], { type: "application/json" }))) return; } catch (e) {}
    fetch("/api/interes", { method: "POST", headers: { "content-type": "application/json" }, body: data, keepalive: true }).catch(function () {});
  }
  d.addEventListener("click", function (ev) {
    var e = ev.target.closest(".pedir, [data-encargo]"); if (!e) return;
    var c = e.closest(".prod") || fichaCard; if (c) ping(c.getAttribute("data-id"), "encargo");
  });

  // Página de producto: tocar la foto o el nombre abre la galería de fotos con precio, talles, descripción y "Agregar al carrito".
  var sheet = d.createElement("dialog"); sheet.className = "ficha"; d.body.appendChild(sheet);
  var fichaCard = null;
  function ficha(card, noPush) {
    fichaCard = card;
    var box = card.querySelector(".prod__img"), img = box.querySelector("img"), name = card.querySelector("h4").textContent;
    var desc = card.querySelector(".prod__body p"), sz = card.querySelector(".sz"), vis = card.querySelector(".vis"), ask = card.querySelector(".ask");
    var brand = card.closest(".brand"), id = card.getAttribute("data-id"), off = card.classList.contains("prod--off");
    var fotos = (box.getAttribute("data-fotos") || "").split(",").filter(Boolean).map(function (k) {
      if (k.indexOf("/") > 0) return { src: "/" + k + "-480.webp", set: "", th: "/" + k + "-320.webp" }; // foto de la web (img/p o media del panel)
      return { src: "/img/g/" + k + "-960.webp", set: "/img/g/" + k + "-480.webp 480w, /img/g/" + k + "-960.webp 960w", th: "/img/g/" + k + "-480.webp" };
    });
    if (!fotos.length && img) fotos = [{ src: img.getAttribute("src"), set: "", th: img.getAttribute("src") }];
    var alt = function (i) { return esc(name) + (fotos.length > 1 ? ", foto " + (i + 1) + " de " + fotos.length : ""); };
    sheet.innerHTML = '<button class="x" type="button" data-fx aria-label="Cerrar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>' +
      '<div class="ficha__gal"><div class="ficha__main" tabindex="0" aria-label="Fotos de ' + esc(name) + '">' + fotos.map(function (f, i) {
        return '<img src="' + esc(f.src) + '"' + (f.set ? ' srcset="' + esc(f.set) + '" sizes="(max-width:860px) 100vw, 560px"' : "") + ' alt="' + alt(i) + '"' + (i ? ' loading="lazy"' : "") + ">";
      }).join("") + "</div>" +
      (fotos.length > 1 ? '<div class="ficha__thumbs">' + fotos.map(function (f, i) {
        return '<button type="button" data-th="' + i + '" aria-label="Ver foto ' + (i + 1) + '"' + (i ? "" : ' aria-current="true"') + '><img src="' + esc(f.th) + '" alt="" loading="lazy"></button>';
      }).join("") + "</div>" : "") + "</div>" +
      '<div class="ficha__body">' + (brand ? '<p class="kicker">' + esc(brand.querySelector("h3").textContent) + "</p>" : "") + "<h3>" + esc(name) + "</h3>" +
      '<span class="price">' + esc(card.querySelector(".price").textContent) + "</span>" + (card.querySelector(".price-tag") ? ' <span class="price-tag">' + esc(card.querySelector(".price-tag").textContent) + "</span>" : "") +
      (card.querySelector(".price-alt") ? '<span class="price-alt">' + esc(card.querySelector(".price-alt").textContent) + "</span>" : "") +
      (card.querySelector(".price-may") ? '<span class="price-may">' + esc(card.querySelector(".price-may").textContent) + " · comprando con cuenta mayorista</span>" : "") +
      (sz ? '<div class="ficha__sz"><p>Talles</p>' + sz.outerHTML + '<p class="ficha__cm" aria-live="polite">' + cmText((sz.querySelector('[aria-pressed="true"]') || {}).textContent) + "</p></div>" : "") +
      (vis ? '<div class="ficha__sz"><p>Visores</p>' + vis.outerHTML + "</div>" : "") +
      (off ? '<p class="off-tag">No disponible por ahora. Escribinos y te avisamos cuando entre o si lo podemos conseguir.</p><div class="ficha__foot"><a class="btn" data-encargo href="' + esc(card.querySelector(".pedir").href) + '" target="_blank" rel="noopener">Encargalo por WhatsApp</a></div>' :
      '<div class="ficha__foot"><button class="btn" type="button" data-fadd>Agregar al carrito</button>' +
      (ask ? '<a class="btn btn--ghost" href="' + esc(ask.href) + '" target="_blank" rel="noopener">Consultar por WhatsApp</a>' : "") + "</div>") +
      (desc ? '<div class="ficha__desc"><h4>Descripción</h4><p>' + esc(desc.textContent) + "</p></div>" : "") + "</div>";
    var main = sheet.querySelector(".ficha__main");
    main.addEventListener("scroll", function () {
      var i = Math.round(main.scrollLeft / main.clientWidth);
      sheet.querySelectorAll("[data-th]").forEach(function (b) { b.toggleAttribute("aria-current", +b.getAttribute("data-th") === i); });
    }, { passive: true });
    if (!sheet.open) sheet.showModal();
    if (vis) fichaPrice(card);
    ping(id, "vista");
    sheet.scrollTop = 0;
    // El botón Atrás del celular cierra la página del producto, y el enlace con #p-<id> se puede compartir
    var path = "/p/" + name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + id;
    if (!noPush && location.pathname !== path) history.pushState({ ficha: 1 }, "", path);
    // La ficha crece desde la foto que se tocó (origen de la animación = centro de la foto, relativo a la ficha)
    var from = (card.querySelector(".prod__img") || card).getBoundingClientRect(), to = sheet.getBoundingClientRect();
    sheet.style.setProperty("--fx", (from.left + from.width / 2 - to.left) + "px");
    sheet.style.setProperty("--fy", (from.top + from.height / 2 - to.top) + "px");
  }
  d.addEventListener("click", function (ev) {
    var hit = !ev.target.closest(".add, .ask, .pedir, .sz") && ev.target.closest(".prod");
    if (hit) { ev.preventDefault(); return ficha(hit); }
  });
  d.addEventListener("keydown", function (ev) {
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches && ev.target.matches(".prod__img")) { ev.preventDefault(); ficha(ev.target.closest(".prod")); }
  });
  sheet.addEventListener("click", function (ev) {
    if (ev.target === sheet || ev.target.closest("[data-fx]")) return sheet.close(); // tocar afuera o la X cierra
    var th = ev.target.closest("[data-th]"), main = sheet.querySelector(".ficha__main");
    if (th) return main.scrollTo({ left: th.getAttribute("data-th") * main.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (ev.target.closest("[data-fadd]")) { sheet.close(); fichaCard.querySelector(".add").click(); }
  });
  sheet.addEventListener("close", function () {
    if (/^\/p\//.test(location.pathname) || /^#p-/.test(location.hash)) { if (history.state && history.state.ficha) history.back(); else history.replaceState(null, "", "/"); }
  });
  function fromHash() {
    // /p/<nombre>-<id> es el link propio del producto; #p-<id> queda por las etiquetas QR ya impresas
    var m = /^\/p\/.*-([0-9a-z]+)\/?$/.exec(location.pathname) || /^#p-([0-9a-z]+)$/.exec(location.hash), b = m && d.querySelector('.prod[data-id="' + m[1] + '"]');
    if (b) ficha(b, true); else if (sheet.open) sheet.close();
  }
  window.addEventListener("popstate", fromHash);
  fromHash();
})();
