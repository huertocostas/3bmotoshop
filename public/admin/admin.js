// Panel de administración del catálogo de 3B Moto Shop.
(function () {
  var TALLES = ["XS", "S", "M", "L", "XL", "XXL", "3XL"], UNICO = "Único", CATS = ["Integral", "Modular", "Cross", "Accesorios"];
  var app = document.getElementById("app");
  var sys = null, cat = null, orig = [], version = 0, dirty = false, query = "", saving = false, tab = "cat", report = null, mays = null, stats = null, statsDias = 30, stockF = "todos", mayCod = null;
  // "admin": todo. "local" (dueño del local): solo disponibilidad, precio y stock; el servidor ignora el resto.
  var role = "admin", me = "", users = null, mlog = null, mlogUser = "", mlogBusy = false;
  var SV = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var I = { edit: SV + '<path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>', up: SV + '<path d="m18 15-6-6-6 6"/></svg>',
    down: SV + '<path d="m6 9 6 6 6-6"/></svg>', x: SV + '<path d="M18 6 6 18M6 6l12 12"/></svg>', plus: SV + '<path d="M12 5v14M5 12h14"/></svg>',
    trash: SV + '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>' };

  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function money(n) { return "$ " + Math.round(n).toLocaleString("es-AR"); }
  function api(path, opts) {
    opts = opts || {}; opts.headers = Object.assign({ "x-admin": "1" }, opts.headers || {});
    if (opts.json !== undefined) { opts.body = JSON.stringify(opts.json); opts.headers["content-type"] = "application/json"; delete opts.json; }
    return fetch(path, opts).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); });
  }
  function toast(msg) {
    var t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3200);
  }
  function thumb(p) { return p.img ? (p.img.indexOf("media/") === 0 ? "/" : "/") + p.img + "-320.webp" : ""; }
  function markDirty() { dirty = true; status(); }
  function status() {
    var s = document.getElementById("status"), b = document.getElementById("save");
    if (!s) return;
    s.className = "status" + (dirty ? " dirty" : " ok");
    s.textContent = saving ? "Guardando…" : dirty ? "Cambios sin guardar" : "Todo guardado";
    b.disabled = !dirty || saving;
  }
  window.addEventListener("beforeunload", function (e) { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

  // ---------- Login ----------
  function showLogin(msg) {
    app.innerHTML = '<div class="login"><form id="lf"><img src="/img/logo-88.webp" alt="3B Moto Shop" width="196" height="44"><h1 style="font-size:var(--fs-xl)">Panel de catálogo</h1>' +
      '<label>Usuario<input type="text" name="user" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus></label>' +
      '<label>Contraseña<input type="password" name="pw" autocomplete="current-password" required></label>' +
      '<button class="btn" type="submit">Entrar</button><p class="err" id="lerr" role="alert">' + esc(msg || "") + "</p></form></div>";
    document.getElementById("lf").addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = e.target.querySelector("button"); btn.disabled = true;
      api("/api/admin/login", { method: "POST", json: { user: e.target.user.value, password: e.target.pw.value } }).then(function (r) {
        btn.disabled = false;
        if (r.ok) load(); else document.getElementById("lerr").textContent = r.error || "No se pudo entrar.";
      });
    });
  }

  function load() {
    api("/api/admin/catalog").then(function (r) {
      if (r._status === 401) return showLogin();
      if (!r.products) return showLogin(r.error || "No se pudo cargar el catálogo.");
      cat = { brands: r.brands.slice(), products: r.products.map(function (p) { return Object.assign({}, p); }), dolar: r.dolar || null, dolarFecha: r.dolarFecha || null };
      orig = JSON.parse(JSON.stringify(r.products)); // cómo estaba al cargar: para saber qué cambió el dueño
      version = r.version; role = r.role || "admin"; me = r.user || ""; if (role !== "admin" && tab === "users") tab = "cat"; dirty = false; render();
    });
  }

  // El 3XL es solo de los LS2 Cosmos (o de un producto que ya lo tenga cargado). Misma regla en lib/catalog-store.js.
  function tallesDe(p) { return TALLES.filter(function (t) { return t !== "3XL" || /cosmos/i.test(p.brand) || (p.stock || {})[t] > 0; }); }
  function stockText(p) {
    var st = p.stock || {};
    if (p.sizes === null) { var n = st[UNICO] || 0; return n ? n + (n === 1 ? " unidad" : " unidades") : "Sin stock"; }
    var parts = TALLES.filter(function (t) { return st[t] > 0; }).map(function (t) { return t + " " + st[t]; });
    return parts.length ? "Stock: " + parts.join(" · ") : "Sin stock";
  }
  function header() {
    var b = '<header class="top"><div class="wrap"><img src="/img/logo-88.webp" alt="3B Moto Shop" width="151" height="34"><nav class="tabs" aria-label="Secciones">';
    // El administrador ve todo y además Usuarios (y la pausa); el local no ve Usuarios.
    return b +'<button type="button" data-tab="cat"' + (tab === "cat" ? ' aria-current="page"' : "") + '>Catálogo</button>' +
      '<button type="button" data-tab="stock"' + (tab === "stock" ? ' aria-current="page"' : "") + ">Stock</button>" +
      '<button type="button" data-tab="ventas"' + (tab === "ventas" ? ' aria-current="page"' : "") + ">Ventas</button>" +
      '<button type="button" data-tab="stats"' + (tab === "stats" ? ' aria-current="page"' : "") + ">Estadísticas</button>" +
      '<button type="button" data-tab="mays"' + (tab === "mays" ? ' aria-current="page"' : "") + ">Mayoristas</button>" +
      (role === "admin" ? '<button type="button" data-tab="users"' + (tab === "users" ? ' aria-current="page"' : "") + ">Usuarios</button>" : "") + "</nav><span class=\"sp\"></span>" +
      (tab === "cat" || tab === "stock" ? '<span id="status" class="status"></span><button class="btn" id="save" type="button">Guardar cambios</button>' : "") + "</div></header>";
  }

  // ---------- Lista ----------
  function render() {
    if (tab === "stock") return renderStock();
    if (tab === "ventas") return renderVentas();
    if (tab === "users") return renderUsers();
    if (tab === "mays") return renderMays();
    if (tab === "stats") return renderStats();
    var q = query.trim().toLowerCase();
    var html = header() + '<main class="wrap">' +
      '<div class="bar"><input type="search" id="q" placeholder="Buscar producto…" value="' + esc(query) + '" aria-label="Buscar producto">' +
      '<button class="btn btn--ghost" id="add" type="button">' + I.plus + 'Agregar producto</button>' + '</div>' + dolarBox() +
      '<p class="help">Cambiá precios y prendé o apagá cada producto acá mismo, o tocá el lápiz para editar todo (fotos, stock por talle, marca, categoría). Para sumar uno nuevo, tocá <b>Agregar producto</b>. El precio que pongas acá es el de transferencia y efectivo: en la página se muestra con un 8% más, que es lo que se paga con Mercado Pago.' +
      " Cada venta pagada descuenta el stock sola. Después tocá <b>Guardar cambios</b>: se ve en la página al instante. " +
      '<a href="/#catalogo" target="_blank" rel="noopener" style="color:var(--cyan)">Ver página</a> · ' + (me ? "Entraste como <b>" + esc(me) + "</b> · " : "") + '<a href="#" id="logout" style="color:var(--muted)">Salir</a></p>';
    var shown = 0;
    cat.brands.forEach(function (b, bi) {
      var items = cat.products.filter(function (p) { return p.brand === b && (!q || (p.name + " " + p.brand + " " + (p.desc || "")).toLowerCase().indexOf(q) >= 0); });
      if (!items.length) return;
      shown += items.length;
      var total = cat.products.filter(function (p) { return p.brand === b; }).length;
      html += '<section class="group"><div class="group__head"><h2>' + esc(b) + "<small>" + total + (total === 1 ? " producto" : " productos") + "</small></h2>" +
        (q ? "" : '<button class="ico" data-mv="' + bi + '" data-d="-1" aria-label="Subir marca ' + esc(b) + '"' + (bi === 0 ? " disabled" : "") + '>' + I.up + '</button><button class="ico" data-mv="' + bi + '" data-d="1" aria-label="Bajar marca ' + esc(b) + '"' + (bi === cat.brands.length - 1 ? " disabled" : "") + ">" + I.down + "</button>" +
          '<button class="ico" data-rn="' + bi + '" aria-label="Renombrar marca ' + esc(b) + '">' + I.edit + '</button>') + "</div>";
      items.sort(function (a, c) { return a.price - c.price; }).forEach(function (p) {
        var sizes = stockText(p);
        html += '<div class="row' + (p.active === false ? " off" : "") + '">' +
          (p.img ? '<img src="' + thumb(p) + '" alt="" loading="lazy" width="56" height="70">' : '<div class="noimg"></div>') +
          '<div class="info"><div class="nm">' + esc(p.name) + '</div><div class="meta">' + esc(sizes) + "</div></div>" +
          (cat.dolar ? '<label class="price usd"><span>US$</span><input type="text" inputmode="decimal" value="' + fmtU(p.usd) + '" data-usd="' + esc(p.id) + '" aria-label="Precio en dólares de ' + esc(p.name) + '"><small data-ars="' + esc(p.id) + '">' + money(p.price) + "</small></label>"
            : '<label class="price"><span>$</span><input type="text" inputmode="numeric" value="' + fmtN(p.price) + '" data-price="' + esc(p.id) + '" aria-label="Precio de ' + esc(p.name) + '"></label>') +
          (cat.dolar ? '<label class="price usd may"><span>May. US$</span><input type="text" inputmode="decimal" value="' + fmtU(p.mayUsd) + '" data-mayusd="' + esc(p.id) + '" aria-label="Precio mayorista en dólares de ' + esc(p.name) + '"><small data-mayars="' + esc(p.id) + '">' + (p.may ? money(p.may) : "sin precio mayorista") + "</small></label>"
            : '<label class="price may"><span>May. $</span><input type="text" inputmode="numeric" value="' + (p.may ? fmtN(p.may) : "") + '" data-may="' + esc(p.id) + '" aria-label="Precio mayorista de ' + esc(p.name) + '"></label>') +
          '<label class="sw" title="Disponible en la página"><input type="checkbox" data-act="' + esc(p.id) + '"' + (p.active !== false ? " checked" : "") + ' aria-label="Disponible: ' + esc(p.name) + '"><span></span></label>' +
          '<span class="acts"><button class="ico edit" data-ed="' + esc(p.id) + '" aria-label="Editar ' + esc(p.name) + '">' + I.edit + '</button>' +
          '<button class="ico del" data-del="' + esc(p.id) + '" aria-label="Borrar ' + esc(p.name) + '" title="Borrar producto">' + I.trash + '</button></span></div>';
      });
      html += "</section>";
    });
    if (!shown) html += '<p class="empty">' + (q ? "No hay productos que coincidan." : "Todavía no hay productos. Agregá el primero.") + "</p>";
    html += '<div style="height:60px"></div></main><dialog id="dlg"></dialog>';
    app.innerHTML = html;
    status();
  }

  // ---------- Stock ----------
  function unidades(p) { return Object.keys(p.stock || {}).reduce(function (n, t) { return n + (p.stock[t] || 0); }, 0); }
  function uText(n) { return n ? n + (n === 1 ? " unidad" : " unidades") : "Sin stock"; }
  var STOCKF = { todos: ["Todos", function () { return true; }], cero: ["Sin stock", function (n) { return !n; }], pocos: ["Quedan 1 o 2", function (n) { return n > 0 && n < 3; }] };
  function stockChips() {
    return Object.keys(STOCKF).map(function (k) {
      return '<button type="button" class="chip" data-stockf="' + k + '" aria-pressed="' + (stockF === k) + '">' + STOCKF[k][0] + " (" + cat.products.filter(function (p) { return STOCKF[k][1](unidades(p)); }).length + ")</button>";
    }).join("");
  }
  function stockTotal(items) { return uText(items.reduce(function (n, p) { return n + unidades(p); }, 0)); }
  function renderStock() {
    var q = query.trim().toLowerCase(), shown = 0;
    var html = header() + '<main class="wrap"><div class="bar"><input type="search" id="q" placeholder="Buscar producto…" value="' + esc(query) + '" aria-label="Buscar producto"></div>' +
      '<div class="chips" id="schips">' + stockChips() + '</div><p class="help" style="margin-top:12px">Escribí cuántas unidades hay de cada talle y tocá <b>Guardar cambios</b>. Las ventas pagadas de la web y las que cargás como venta en el local se descuentan solas. En total: <b id="stot">' + stockTotal(cat.products) + "</b>.</p>";
    cat.brands.forEach(function (b, bi) {
      var all = cat.products.filter(function (p) { return p.brand === b; });
      var items = all.filter(function (p) { return STOCKF[stockF][1](unidades(p)) && (!q || (p.name + " " + p.brand).toLowerCase().indexOf(q) >= 0); });
      if (!items.length) return;
      shown += items.length;
      html += '<section class="group"><div class="group__head"><h2>' + esc(b) + '<small data-sbrand="' + bi + '">' + stockTotal(all) + "</small></h2></div>";
      items.sort(function (a, c) { return a.name.localeCompare(c.name, "es"); }).forEach(function (p) {
        html += '<div class="srow' + (p.active === false ? " off" : "") + '">' + (p.img ? '<img src="' + thumb(p) + '" alt="" loading="lazy" width="48" height="60">' : '<div class="noimg"></div>') +
          '<div><div class="nm">' + esc(p.name) + '</div><div class="meta"><span data-stot="' + esc(p.id) + '">' + uText(unidades(p)) + "</span>" + (p.active === false ? " · apagado en la página" : "") + '</div></div><div class="stalles">' +
          (p.sizes === null ? [UNICO] : tallesDe(p)).map(function (t) {
            var n = (p.stock || {})[t] || 0;
            return '<label' + (n ? "" : ' class="cero"') + "><span>" + (t === UNICO ? "Unid." : t) + '</span><input type="text" inputmode="numeric" maxlength="4" value="' + n + '" data-stock="' + esc(p.id) + '" data-talle="' + t + '" aria-label="' + esc(p.name) + (t === UNICO ? ", unidades" : ", talle " + t) + '"></label>';
          }).join("") + "</div></div>";
      });
      html += "</section>";
    });
    if (!shown) html += '<p class="empty">No hay productos que coincidan.</p>';
    app.innerHTML = html + '<div style="height:60px"></div></main><dialog id="dlg"></dialog>';
    status();
  }
  // Actualiza los totales sin redibujar la lista, para no perder el foco ni hacer saltar la fila mientras se carga.
  function setStock(el) {
    var p = find(el.dataset.stock), n = digits(el.value);
    p.stock = Object.assign({}, p.stock); p.stock[el.dataset.talle] = n;
    if (p.sizes !== null) p.sizes = TALLES.filter(function (t) { return p.stock[t] > 0; });
    el.parentNode.classList.toggle("cero", !n);
    app.querySelector('[data-stot="' + p.id + '"]').textContent = uText(unidades(p));
    app.querySelector('[data-sbrand="' + cat.brands.indexOf(p.brand) + '"]').textContent = stockTotal(cat.products.filter(function (x) { return x.brand === p.brand; }));
    document.getElementById("stot").textContent = stockTotal(cat.products);
    document.getElementById("schips").innerHTML = stockChips();
    markDirty();
  }

  // ---------- Venta en el local ----------
  var PAGO = { efectivo: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta", mercadopago: "Mercado Pago" };
  function ventaLocal() {
    var dlg = document.getElementById("dlg");
    var opts = cat.brands.map(function (b) {
      return '<optgroup label="' + esc(b) + '">' + cat.products.filter(function (p) { return p.brand === b; }).map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + "</option>"; }).join("") + "</optgroup>";
    }).join("");
    dlg.innerHTML = '<form method="dialog" id="vf"><div class="mhead"><h3 style="font-size:var(--fs-lg)">Venta en el local</h3><button class="ico" value="cancel" aria-label="Cerrar">' + I.x + '</button></div><div class="mbody">' +
      '<p class="help" style="margin:0">Cargá lo que vendiste en el local: cuenta en las estadísticas y descuenta el stock.</p>' +
      '<label>Producto<select name="id" required><option value="">Elegí el producto</option>' + opts + "</select></label>" +
      '<div class="two"><label id="vtw">Talle<select name="talle"></select></label><label>Cantidad<input type="number" name="qty" min="1" max="99" value="1" inputmode="numeric"></label></div>' +
      '<label class="check"><input type="checkbox" name="may"> Venta mayorista</label>' +
      '<div class="two"><label>Precio por unidad ($)<input type="text" name="precio" inputmode="numeric" data-money></label><label>Pago<select name="pago">' +
      Object.keys(PAGO).map(function (k) { return '<option value="' + k + '">' + PAGO[k] + "</option>"; }).join("") + "</select></label></div>" +
      '<p class="err" id="verr" role="alert"></p></div><div class="mfoot"><span></span><span style="display:flex;gap:12px"><button class="btn btn--ghost" value="cancel">Cancelar</button><button class="btn" type="button" id="vok">Registrar venta</button></span></div></form>';
    var f = document.getElementById("vf");
    function sync() {
      var p = find(f.id.value), st = p ? p.stock || {} : {};
      document.getElementById("vtw").hidden = !p || p.sizes === null;
      f.talle.innerHTML = (p ? tallesDe(p) : []).map(function (t) { return '<option value="' + t + '">' + t + " (stock " + (st[t] || 0) + ")</option>"; }).join("");
      var conStock = TALLES.filter(function (t) { return st[t] > 0; })[0]; if (conStock) f.talle.value = conStock;
      var pr = p ? (f.may.checked && p.may ? p.may : p.price) : 0;
      f.precio.value = pr ? fmtN(pr) : "";
    }
    f.id.addEventListener("change", sync); f.may.addEventListener("change", sync); sync();
    document.getElementById("vok").addEventListener("click", function () {
      var err = document.getElementById("verr"), b = this;
      if (!f.id.value) return (err.textContent = "Elegí el producto.");
      b.disabled = true; err.textContent = "";
      api("/api/admin/venta-local", { method: "POST", json: { id: f.id.value, talle: f.talle.value, qty: +f.qty.value, precio: digits(f.precio.value), pago: f.pago.value, mayorista: f.may.checked } }).then(function (r) {
        if (!r.ok) { b.disabled = false; return (err.textContent = r.error || "No se pudo registrar."); }
        dlg.close(); toast("Venta " + r.id + " registrada ✓ Stock descontado."); report = null; stats = null; render(); if (!dirty) load();
      });
    });
    dlg.showModal();
  }

  // ---------- Estadísticas ----------
  function barras(rows, label, fmt) {
    if (!rows.length) return '<p class="meta">Sin datos en este período.</p>';
    var max = Math.max.apply(null, rows.map(function (r) { return r.u; }).concat(1));
    return '<div class="tbl dias rank">' + rows.map(function (r) {
      return "<div><span>" + esc(label(r)) + '</span><i style="width:' + Math.round(r.u / max * 100) + '%"></i><b>' + r.u + ' u.</b><small class="meta">' + money(r.plata) + "</small></div>";
    }).join("") + "</div>";
  }
  var CANAL = { "web|0": "Web minorista", "web|1": "Web mayorista", "local|0": "Local minorista", "local|1": "Local mayorista" };
  function renderStats() {
    var html = header() + '<main class="wrap">';
    if (!stats) {
      app.innerHTML = html + '<p class="empty">Cargando estadísticas…</p></main><dialog id="dlg"></dialog>';
      api("/api/admin/estadisticas?dias=" + statsDias).then(function (r) {
        if (r._status === 401) return showLogin();
        stats = r.total ? r : { error: r.error || "No se pudieron cargar las estadísticas." }; if (tab === "stats") render();
      });
      return;
    }
    if (stats.error) { app.innerHTML = html + '<p class="empty">' + esc(stats.error) + "</p></main>"; return; }
    var t = stats.total || {};
    html += '<div class="bar"><div class="chips">' + [[30, "Últimos 30 días"], [90, "Últimos 3 meses"], [0, "Todo"]].map(function (x) {
      return '<button type="button" class="chip" data-sdias="' + x[0] + '" aria-pressed="' + (statsDias === x[0]) + '">' + x[1] + "</button>"; }).join("") +
      '</div><span class="sp"></span><button class="btn btn--ghost" type="button" id="vlocal">' + I.plus + "Registrar venta en el local</button></div>" +
      '<p class="help">Cuentan las ventas pagadas de la web y las que cargás como venta en el local. Lo vendido en el local sin cargar no aparece.</p>' +
      '<div class="stats"><div><span>Ventas</span><b>' + (t.ventas || 0) + '</b></div><div><span>Unidades</span><b>' + (t.u || 0) + '</b></div><div><span>Facturado</span><b>' + money(t.plata || 0) + "</b></div>" +
      '<div><span>Promedio por venta</span><b>' + money(t.ventas ? t.plata / t.ventas : 0) + "</b></div></div>";
    html += '<section class="group"><div class="group__head"><h2>Más vendidos<small>por unidades</small></h2></div>' + barras(stats.top, function (r) { return r.nombre; }) + "</section>";
    html += '<div class="cols"><section class="group"><div class="group__head"><h2>Por marca</h2></div>' + barras(stats.marcas, function (r) { return r.nombre; }) + "</section>" +
      '<section class="group"><div class="group__head"><h2>Por talle</h2></div>' + barras(stats.talles, function (r) { return r.nombre === UNICO ? "Sin talle" : r.nombre; }) + "</section>" +
      '<section class="group"><div class="group__head"><h2>Por tipo</h2></div>' + barras(stats.tipos, function (r) { return r.nombre === "Modular" ? "Rebatible" : r.nombre; }) + "</section>" +
      '<section class="group"><div class="group__head"><h2>Dónde se vende</h2></div>' + barras(stats.canales, function (r) { return CANAL[r.nombre] || r.nombre; }) + "</section></div>";
    html += '<section class="group"><div class="group__head"><h2>Más mirados<small>fichas abiertas en la página · y cuántos se vendieron</small></h2></div>' +
      (stats.mirados.length ? '<div class="tbl">' + stats.mirados.map(function (m) { return "<div><span>" + esc(m.nombre) + '</span><span class="meta">' + m.vendidos + " vendidos</span><b>" + m.vistas + "</b></div>"; }).join("") + "</div>"
        : '<p class="meta">Todavía no hay datos. Se empiezan a contar desde que se publica esta versión.</p>') + "</section>";
    html += '<section class="group"><div class="group__head"><h2>Más encargados<small>"Encargalo" en productos sin stock</small></h2></div>' +
      (stats.encargados.length ? '<div class="tbl">' + stats.encargados.map(function (m) { return "<div><span>" + esc(m.nombre) + '</span><span class="meta">' + (m.stock ? "hoy con stock" : "sin stock") + "</span><b>" + m.encargos + "</b></div>"; }).join("") + "</div>"
        : '<p class="meta">Nadie pidió un producto sin stock en este período.</p>') + "</section>";
    app.innerHTML = html + '<div style="height:60px"></div></main><dialog id="dlg"></dialog>';
  }

  // ---------- Mayoristas ----------
  function renderMays() {
    var html = header() + '<main class="wrap">';
    if (!mays) {
      app.innerHTML = html + '<p class="empty">Cargando mayoristas…</p></main>';
      api("/api/admin/mayoristas").then(function (r) {
        if (r._status === 401) return showLogin();
        mays = r.mayoristas ? r : { error: r.error || "No se pudieron cargar los mayoristas." }; if (tab === "mays") render();
      });
      return;
    }
    if (mays.error) { app.innerHTML = html + '<p class="empty">' + esc(mays.error) + "</p></main>"; return; }
    html += '<p class="help">Los clientes se registran desde la página como mayoristas. Hasta que no los aceptes acá, ven los precios mayoristas pero no pueden comprar a ese precio. ' +
      "Los pedidos mayoristas llegan a la pestaña Ventas para pagar en efectivo o por transferencia.</p>" +
      '<div class="dolar"><label>Compra mínima mayorista<span class="dolar__in"><input type="number" id="minIn" min="1" max="500" step="1" inputmode="numeric" value="' + mays.minimo + '" style="padding-left:12px"></span></label>' +
      '<span class="cascos">cascos por pedido</span><button class="btn" type="button" id="minOk">Guardar mínimo</button></div>';
    var grupos = [["pendiente", "Solicitudes pendientes", "No hay solicitudes nuevas."], ["aceptado", "Aceptados", "Todavía no aceptaste a ningún mayorista."], ["rechazado", "Rechazados o dados de baja", ""]];
    grupos.forEach(function (g) {
      var xs = mays.mayoristas.filter(function (m) { return m.estado === g[0]; });
      if (!xs.length && !g[2]) return;
      html += '<section class="group"><div class="group__head"><h2>' + g[1] + "<small>" + xs.length + "</small></h2></div>" + (xs.length ? "" : '<p class="meta">' + g[2] + "</p>");
      xs.forEach(function (m) {
        var tel = String(m.telefono).replace(/\D/g, ""), wa = "https://wa.me/" + (tel.indexOf("54") === 0 ? tel : "54" + tel);
        var btns = m.estado === "pendiente" ? '<button class="btn" data-macc="aceptar" data-id="' + m.id + '">Aceptar</button><button class="btn btn--ghost" data-macc="rechazar" data-id="' + m.id + '">Rechazar</button>'
          : m.estado === "aceptado" ? '<button class="btn btn--ghost" data-macc="clave" data-id="' + m.id + '">Cambiar contraseña</button><button class="btn btn--ghost" data-macc="baja" data-id="' + m.id + '">Dar de baja</button>'
          : '<button class="btn btn--ghost" data-macc="aceptar" data-id="' + m.id + '">Aceptar igual</button>';
        html += '<div class="mrow"><div class="info"><div class="nm">' + esc(m.nombre) + '</div><div class="meta">' + (String(m.doc).length === 11 ? "CUIT " : "DNI ") + esc(m.doc) +
          ' · <a href="' + wa + '" target="_blank" rel="noopener" style="color:var(--cyan)">' + esc(m.telefono) + "</a> · " + esc(String(m.fecha).slice(0, 10).split("-").reverse().join("/")) +
          (m.sinClave ? " · sin contraseña: tocá Cambiar contraseña y pasale el código" : "") + '</div>' +
          (mayCod && mayCod.id === m.id ? '<p class="mcod">Código: <b>' + esc(mayCod.codigo) + '</b>. Sirve una sola vez, por 48 horas. <a href="' + wa + "?text=" + encodeURIComponent("Hola! Para elegir tu contraseña mayorista nueva entrá a https://3bmotoshop.com.ar, activá \"Comprar como mayorista\" en el carrito y tocá \"Tengo un código\". Tu código es " + mayCod.codigo + " (vence en 48 horas).") + '" target="_blank" rel="noopener">Enviarlo por WhatsApp</a></p>' : "") + '</div><div class="macts">' + btns + "</div></div>";
      });
      html += "</section>";
    });
    app.innerHTML = html + '<div style="height:60px"></div></main>';
  }
  var MCONF = { rechazar: "¿Rechazar esta solicitud?", baja: "¿Dar de baja a este mayorista? Ya no va a poder comprar a precio mayorista.", clave: "¿Cambiar su contraseña? La de ahora deja de servir y te damos un código para pasarle, así elige una nueva (sigue aceptado)." };
  function mayAccion(b) {
    var acc = b.dataset.macc; if (MCONF[acc] && !confirm(MCONF[acc])) return;
    b.disabled = true;
    api("/api/admin/mayoristas", { method: "POST", json: { id: +b.dataset.id, accion: acc } }).then(function (r) {
      if (!r.ok) { b.disabled = false; return alert(r.error || "No se pudo."); }
      mayCod = r.codigo ? { id: +b.dataset.id, codigo: r.codigo } : null;
      toast(acc === "clave" ? "Pasale el código al cliente." : acc === "aceptar" ? "Aceptado ✓ Avisale por WhatsApp que ya puede comprar." : "Listo ✓"); mays = null; render();
    });
  }
  function saveMinimo() {
    var n = +document.getElementById("minIn").value;
    api("/api/admin/mayoristas", { method: "PUT", json: { minimo: n } }).then(function (r) {
      if (!r.ok) return alert(r.error || "No se pudo guardar.");
      mays.minimo = r.minimo; toast("Compra mínima: " + r.minimo + " cascos ✓");
    });
  }

  // ---------- Dólar del día ----------
  // Con dólar cargado, cada producto se carga en dólares y el precio en pesos lo calcula el servidor (redondeado a la centena).
  function hoyAR() { return new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Cordoba" }); }
  function pesos(usd, dolar) { return Math.round((usd * dolar) / 100) * 100; }
  function fmtU(n) { return n ? Number(n).toLocaleString("es-AR", { maximumFractionDigits: 2 }) : ""; }
  // "241,50" o "241.5" = 241,5; "1.200" o "1.200,50" = mil doscientos
  function usdNum(v) {
    v = String(v).trim().replace(/[^\d.,]/g, "");
    if (v.indexOf(",") >= 0) v = v.replace(/\./g, "").replace(",", ".");
    else if (!/^\d+\.\d{1,2}$/.test(v)) v = v.replace(/\./g, "");
    return Math.round(Number(v) * 100) / 100 || 0;
  }
  function dolarBox() {
    var msg = !cat.dolar ? "Todavía no cargaste el dólar. Al cargarlo, cada producto pasa a tener su precio en dólares calculado con el precio de hoy, así que la página no cambia ese día."
      : cat.dolarFecha === hoyAR() ? "Cargado hoy. Los precios en pesos se calculan solos con este valor."
      : "Es del " + (cat.dolarFecha ? cat.dolarFecha.split("-").reverse().slice(0, 2).join("/") : "—") + ". Cargá el de hoy para que los precios estén al día.";
    var warn = cat.dolar && cat.dolarFecha !== hoyAR();
    return '<div class="dolar' + (warn ? " warn" : "") + '"><label>Dólar de hoy<span class="dolar__in"><span>$</span><input type="text" id="dolarIn" inputmode="decimal" value="' + fmtU(cat.dolar) + '" aria-describedby="dolarMsg"></span></label>' +
      '<button class="btn" type="button" id="dolarOk">Actualizar precios</button><p id="dolarMsg">' + esc(msg) + "</p></div>";
  }
  function saveDolar() {
    if (dirty) return alert("Primero tocá Guardar cambios, y después actualizá el dólar.");
    var v = usdNum(document.getElementById("dolarIn").value);
    if (!(v >= 100)) return alert("Poné el valor del dólar en pesos, por ejemplo 1.200.");
    var b = document.getElementById("dolarOk"); b.disabled = true; b.textContent = "Actualizando…";
    api("/api/admin/dolar", { method: "POST", json: { dolar: v } }).then(function (r) {
      if (r.ok) { toast("Dólar actualizado: precios recalculados ✓"); return load(); }
      b.disabled = false; b.textContent = "Actualizar precios"; alert(r.error || "No se pudo actualizar.");
    }).catch(function () { b.disabled = false; b.textContent = "Actualizar precios"; alert("Sin conexión. Probá de nuevo."); });
  }

  // Precios con puntos de miles mientras se escriben, para no comerse un cero.
  function fmtN(n) { return Number(n).toLocaleString("es-AR"); }
  function digits(v) { return Number(String(v).replace(/\D/g, "")) || 0; }
  function liveFmt(el) {
    var before = el.value.slice(0, el.selectionStart).replace(/\D/g, "").length;
    var d = el.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
    el.value = d ? fmtN(d) : "";
    var i = 0; for (var c = 0; i < el.value.length && c < before; i++) if (/\d/.test(el.value[i])) c++;
    el.setSelectionRange(i, i);
  }
  document.addEventListener("input", function (e) { if (e.target.hasAttribute && e.target.hasAttribute("data-money")) liveFmt(e.target); });
  app.addEventListener("input", function (e) {
    var t = e.target;
    if (t.id === "q") { query = t.value; var pos = t.selectionStart; render(); var n = document.getElementById("q"); n.focus(); n.setSelectionRange(pos, pos); return; }
    if (t.dataset.stock) return setStock(t);
    if (t.dataset.price) { liveFmt(t); var p = find(t.dataset.price); p.price = digits(t.value); markDirty(); }
    if (t.dataset.may) { liveFmt(t); var pm = find(t.dataset.may); pm.may = digits(t.value) || null; markDirty(); }
    if (t.dataset.mayusd) { var mu = find(t.dataset.mayusd); mu.mayUsd = usdNum(t.value) || null; mu.may = mu.mayUsd ? pesos(mu.mayUsd, cat.dolar) : null; app.querySelector('[data-mayars="' + t.dataset.mayusd + '"]').textContent = mu.may ? money(mu.may) : "sin precio mayorista"; markDirty(); }
    if (t.dataset.usd) { var u = find(t.dataset.usd); u.usd = usdNum(t.value) || null; if (u.usd) u.price = pesos(u.usd, cat.dolar); app.querySelector('[data-ars="' + t.dataset.usd + '"]').textContent = money(u.price); markDirty(); }
  });
  app.addEventListener("focusin", function (e) { if (e.target.dataset.stock) e.target.select(); });
  app.addEventListener("change", function (e) {
    var t = e.target;
    if (t.dataset.stock) t.value = digits(t.value); // vacío = 0
    if (t.dataset.act) { find(t.dataset.act).active = t.checked; t.closest(".row").classList.toggle("off", !t.checked); markDirty(); }
  });
  app.addEventListener("click", function (e) {
    var t = e.target.closest("button, a"); if (!t) return;
    if (t.dataset.tab) { if (t.dataset.tab !== tab) { tab = t.dataset.tab; if (tab === "ventas") report = null; if (tab === "mays") { mays = null; mayCod = null; } if (tab === "stats") stats = null; if (tab === "users") { users = null; mlog = null; } if (tab === "stock" && !dirty) return load(); render(); } return; }
    if (t.dataset.stockf) { stockF = t.dataset.stockf; return render(); }
    if (t.dataset.undo) return undoMove(t.dataset.undo, t);
    if (t.id === "dolarOk") return saveDolar();
    if (t.dataset.macc) return mayAccion(t);
    if (t.id === "minOk") return saveMinimo();
    if (t.dataset.sdias) { statsDias = +t.dataset.sdias; stats = null; return render(); }
    if (t.id === "vlocal") return ventaLocal();
    if (t.id === "mmore") return loadLog(true);
    if (t.dataset.upw) return userPassword(t.dataset.upw);
    if (t.dataset.udel) return userDelete(t.dataset.udel, t);
    if (t.dataset.sys) return toggleSys(t.dataset.sys === "1", t);
    if (t.dataset.venta) return setVenta(+t.dataset.venta, t.dataset.estado, t);
    if (t.dataset.cons) {
      t.disabled = true;
      return api("/api/admin/ventas", { method: "POST", json: { consulta: +t.dataset.cons, estado: t.dataset.estado } }).then(function (r) {
        if (!r.ok) { t.disabled = false; return alert(r.error || "No se pudo cambiar."); }
        report = null; render();
      });
    }
    if (t.id === "save") return save();
    if (t.id === "add") return edit(null);
    if (t.id === "logout") { e.preventDefault(); if (dirty && !confirm("Tenés cambios sin guardar. ¿Salir igual?")) return; dirty = false; api("/api/admin/login", { method: "DELETE" }).then(function () { showLogin(); }); return; }
    if (t.dataset.ed) return edit(t.dataset.ed);
    if (t.dataset.del) {
      var dp = cat.products.find(function (x) { return x.id === t.dataset.del; }); if (!dp) return;
      if (!confirm('¿Borrar "' + dp.name + '" del catálogo? Se borra de la página cuando toques Guardar cambios. Si solo no lo tenés, mejor apagalo y sale como No disponible.')) return;
      cat.products = cat.products.filter(function (x) { return x !== dp; }); markDirty(); render(); toast("Producto borrado. Acordate de guardar."); return;
    }
    if (t.dataset.mv) { var i = +t.dataset.mv, j = i + +t.dataset.d, b = cat.brands; var x = b[i]; b[i] = b[j]; b[j] = x; markDirty(); render(); return; }
    if (t.dataset.rn) {
      var old = cat.brands[+t.dataset.rn], nn = (prompt("Nuevo nombre para la marca " + old + ":", old) || "").trim();
      if (!nn || nn === old) return;
      if (cat.brands.indexOf(nn) >= 0) return alert("Ya existe una marca con ese nombre.");
      cat.brands[+t.dataset.rn] = nn; cat.products.forEach(function (p) { if (p.brand === old) p.brand = nn; }); markDirty(); render();
    }
  });
  function find(id) { return cat.products.filter(function (p) { return p.id === id; })[0]; }

  // ---------- Ventas (tablas ventas / detalle_ventas y vistas del esquema) ----------
  var ESTADO = { pendiente: "Pendiente", pagada: "Pagada", cancelada: "Cancelada" };
  function fecha(s) { var d = new Date(String(s).replace(" ", "T") + "Z"); return d.toLocaleString("es-AR", { timeZone: "America/Argentina/Cordoba", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }); }
  function renderVentas() {
    var html = header() + '<main class="wrap">';
    if (!report) {
      app.innerHTML = html + '<p class="empty">Cargando ventas…</p></main>';
      api("/api/admin/ventas").then(function (r) {
        if (r._status === 401) return showLogin();
        report = r.ventas ? r : { error: r.error || "No se pudieron cargar las ventas." }; if (tab === "ventas") render();
      });
      return;
    }
    if (report.error) { app.innerHTML = html + '<p class="empty">' + esc(report.error) + "</p></main>"; return; }
    html += '<div class="bar"><button class="btn" type="button" id="vlocal">' + I.plus + 'Registrar venta en el local</button></div>';
    html += '<p class="help">Los pagos con Mercado Pago se marcan solos. Las reservas en efectivo marcalas como pagadas cuando las cobres, y las transferencias cuando te llegue el comprobante y veas la plata acreditada en tu cuenta: ahí se descuenta el stock. Cancelar una venta pagada devuelve el stock.</p>';
    var vi = report.visitas;
    if (vi) {
      var max = Math.max.apply(null, vi.dias.map(function (x) { return x.n; }).concat(1));
      html += '<section class="group"><div class="group__head"><h2>Visitas a la página<small>una por persona por visita</small></h2></div><div class="stats">' +
        [["Hoy", vi.hoy], ["Ayer", vi.ayer], ["Últimos 7 días", vi.semana], ["Últimos 30 días", vi.mes]].map(function (x) { return "<div><span>" + x[0] + "</span><b>" + x[1].toLocaleString("es-AR") + "</b></div>"; }).join("") +
        '</div><details class="bajo"><summary class="meta">Ver día por día</summary><div class="tbl dias">' + vi.dias.map(function (x) {
          var d = new Date(x.dia + "T12:00:00Z").toLocaleDateString("es-AR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "numeric" });
          return "<div><span>" + d + '</span><i style="width:' + Math.round(x.n / max * 100) + '%"></i><b>' + x.n + "</b></div>";
        }).join("") + "</div></details></section>";
    }
    var cons = report.consultas || [], nuevas = cons.filter(function (q) { return q.estado === "nueva"; }).length;
    html += '<section class="group"><div class="group__head"><h2>Consultas mayoristas<small>' + (nuevas ? nuevas + (nuevas === 1 ? " sin responder" : " sin responder") : "todas respondidas") + "</small></h2></div>";
    if (!cons.length) html += '<p class="empty">Todavía no hay consultas.</p>';
    cons.forEach(function (q) {
      var tel = String(q.telefono || "").replace(/\D/g, ""); if (tel && tel.indexOf("54") !== 0) tel = "549" + tel.replace(/^0/, "");
      var nom = String(q.cliente).split(" ")[0];
      var reply = "https://wa.me/" + tel + "?text=" + encodeURIComponent("Hola " + nom + "! Te escribimos de 3B Moto Shop por tu consulta mayorista " + q.codigo + ".\n");
      html += '<div class="venta"><div class="vh"><b>' + esc(q.codigo) + '</b><span class="badge ' + (q.estado === "nueva" ? "pendiente" : "pagada") + '">' + (q.estado === "nueva" ? "Sin responder" : "Respondida") + '</span><span class="meta">' + fecha(q.fecha) + "</span></div>" +
        '<div class="vb"><div style="white-space:pre-line">' + esc(q.detalle) + '</div><div class="meta">' + esc(q.cliente) + " · DNI " + esc(q.dni) + " · " + esc(q.telefono || "") + (q.ciudad ? " · " + esc(q.ciudad) : "") + "</div></div>" +
        '<div class="va">' + (tel ? '<a class="btn" href="' + esc(reply) + '" target="_blank" rel="noopener">Responder por WhatsApp</a>' : "") +
        '<button class="btn btn--ghost" type="button" data-cons="' + q.id_consulta + '" data-estado="' + (q.estado === "nueva" ? "respondida" : "nueva") + '">' + (q.estado === "nueva" ? "Marcar respondida" : "Marcar sin responder") + "</button></div></div>";
    });
    html += "</section>";
    html += '<section class="group"><div class="group__head"><h2>Últimas ventas<small>' + report.ventas.length + "</small></h2></div>";
    if (!report.ventas.length) html += '<p class="empty">Todavía no hay ventas.</p>';
    report.ventas.forEach(function (v) {
      var items = v.items.map(function (i) { return i.cantidad + "× " + esc(i.nombre) + (i.talle && i.talle !== UNICO ? " · " + esc(i.talle) : ""); }).join("<br>");
      var acts = (v.estado !== "pagada" ? '<button class="btn" type="button" data-venta="' + v.id_venta + '" data-estado="pagada">Marcar pagada</button>' : "") +
        (v.estado !== "cancelada" ? '<button class="btn btn--ghost" type="button" data-venta="' + v.id_venta + '" data-estado="cancelada">Cancelar</button>' : "");
      if (v.nota) items += '<br><b>' + esc(v.nota) + "</b>";
      html += '<div class="venta"><div class="vh"><b>' + esc(v.codigo) + '</b><span class="badge ' + v.estado + '">' + ESTADO[v.estado] + '</span><span class="meta">' + fecha(v.fecha_venta) + " · " +
        (v.canal === "local" ? "En el local" + (v.mayorista ? " · Mayorista" : "") + " · " + (PAGO[v.pago] || "Efectivo") : (v.mayorista ? "Mayorista · " + (v.pago === "transferencia" ? "Transferencia" : "Efectivo") : v.pago === "transferencia" ? "Transferencia" : v.metodo === "efectivo" ? "Efectivo" : "Mercado Pago") + " · " + (v.entrega === "envio" ? "Envío" : "Retiro")) + '</span><b class="tot">' + money(v.total) + "</b></div>" +
        '<div class="vb"><div>' + items + '</div><div class="meta">' + esc(v.cliente) + (/^\d/.test(v.dni) ? " · DNI " + esc(v.dni) : "") + (v.telefono ? ' · <a href="https://wa.me/' + esc(String(v.telefono).replace(/\D/g, "")) + '" target="_blank" rel="noopener">' + esc(v.telefono) + "</a>" : "") + (v.pago_mp ? " · Pago MP #" + esc(v.pago_mp) : "") + "</div></div>" +
        '<div class="va">' + acts + "</div></div>";
    });
    html += "</section>";
    var ceros = report.stockBajo.filter(function (s) { return !s.stock; }).length;
    html += '<section class="group"><details class="bajo"><summary class="group__head"><h2>Stock bajo<small>' + ceros + " talles sin stock · " + (report.stockBajo.length - ceros) + " con 1 unidad</small></h2></summary>" +
      (report.stockBajo.length ? '<div class="tbl">' + report.stockBajo.map(function (s) { return "<div><span>" + esc(s.nombre) + '</span><span class="meta">' + esc(s.talle) + '</span><b class="' + (s.stock ? "" : "cero") + '">' + s.stock + "</b></div>"; }).join("") + "</div>" : '<p class="empty">Nada para reponer.</p>') + "</details></section>";
    if (report.top.length) html += '<section class="group"><div class="group__head"><h2>Más vendidos</h2></div><div class="tbl">' + report.top.map(function (t) { return "<div><span>" + esc(t.casco) + '</span><span class="meta">' + t.unidades_vendidas + " u.</span><b>" + money(t.ingresos) + "</b></div>"; }).join("") + "</div></section>";
    if (report.clientes.length) html += '<section class="group"><div class="group__head"><h2>Mejores clientes</h2></div><div class="tbl">' + report.clientes.map(function (c) { return "<div><span>" + esc(c.cliente) + '</span><span class="meta">' + c.compras_realizadas + (c.compras_realizadas === 1 ? " compra" : " compras") + "</span><b>" + money(c.total_gastado) + "</b></div>"; }).join("") + "</div></section>";
    app.innerHTML = html + '<div style="height:60px"></div></main><dialog id="dlg"></dialog>';
  }
  function setVenta(id, estado, btn) {
    var v = report.ventas.filter(function (x) { return x.id_venta === id; })[0];
    var msg = estado === "pagada" ? "¿Marcar " + v.codigo + " como pagada? Se descuenta el stock." : "¿Cancelar " + v.codigo + "?" + (v.estado === "pagada" ? " Se devuelve el stock." : "");
    if (!confirm(msg)) return;
    btn.disabled = true;
    api("/api/admin/ventas", { method: "POST", json: { id: id, estado: estado } }).then(function (r) {
      if (!r.ok) { btn.disabled = false; return alert(r.error || "No se pudo cambiar."); }
      toast(estado === "pagada" ? "Venta pagada. Stock descontado." : "Venta cancelada.");
      report = null; render();
      if (!dirty) load(); // el stock cambió: recarga el catálogo (si no hay cambios sin guardar)
    });
  }

  // ---------- Usuarios (solo el administrador) ----------
  function renderUsers() {
    var html = header() + '<main class="wrap">';
    if (!users) {
      app.innerHTML = html + '<p class="empty">Cargando usuarios…</p></main>';
      api("/api/admin/users").then(function (r) {
        if (r._status === 401) return showLogin();
        users = r.users ? r : { error: r.error || "No se pudieron cargar los usuarios." }; if (tab === "users") render();
      });
      return;
    }
    if (users.error) { app.innerHTML = html + '<p class="empty">' + esc(users.error) + "</p></main>"; return; }
    html += '<p class="help">Vos sos el administrador (<b>' + esc(users.admin) + "</b>): manejás los usuarios y sos el único que puede poner la página en pausa. " +
      "Los usuarios que crees acá manejan todo lo demás: cargar productos y fotos, prenderlos o apagarlos, precios y stock por talle, ventas, mayoristas y estadísticas. " + '<a href="/#catalogo" target="_blank" rel="noopener" style="color:var(--cyan)">Ver página</a> · ' + '<a href="#" id="logout" style="color:var(--muted)">Salir</a></p>';
    html += sysHtml();
    html += '<section class="group"><div class="group__head"><h2>Nuevo usuario</h2></div>' +
      '<form id="uf" style="display:grid;gap:12px;max-width:560px"><div class="two"><label>Usuario<input type="text" name="user" maxlength="24" autocomplete="off" autocapitalize="none" spellcheck="false" required placeholder="por ejemplo, dueno"></label>' +
      '<label>Contraseña<input type="password" name="pw" minlength="8" autocomplete="new-password" required placeholder="Mínimo 8 caracteres"></label></div>' +
      '<div><button class="btn" type="submit">' + I.plus + 'Crear usuario</button></div><p class="err" id="uerr" role="alert"></p></form></section>';
    html += '<section class="group"><div class="group__head"><h2>Usuarios del local<small>' + users.users.length + "</small></h2></div>";
    if (!users.users.length) html += '<p class="empty">Todavía no creaste ningún usuario.</p>';
    users.users.forEach(function (u) {
      html += '<div class="venta"><div class="vh"><b>' + esc(u.user) + '</b><span class="meta">Encargado del local · creado ' + esc(fecha(String(u.created).replace("T", " ").slice(0, 19))) + "</span></div>" +
        '<div class="va"><button class="btn btn--ghost" type="button" data-upw="' + esc(u.user) + '">Cambiar contraseña</button>' +
        '<button class="btn btn--danger" type="button" data-udel="' + esc(u.user) + '">Borrar</button></div></div>';
    });
    html += "</section>" + logHtml();
    app.innerHTML = html + '<div style="height:60px"></div></main><dialog id="dlg"></dialog>';
    if (!mlog && !mlogBusy) loadLog(false);
    if (!sys) loadSys();
    document.getElementById("mfilter").addEventListener("change", function (e) { mlogUser = e.target.value; mlog = null; render(); });
    document.getElementById("uf").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, err = document.getElementById("uerr"), btn = f.querySelector("button"); err.textContent = ""; btn.disabled = true;
      api("/api/admin/users", { method: "POST", json: { user: f.user.value, password: f.pw.value } }).then(function (r) {
        btn.disabled = false;
        if (!r.ok) { err.textContent = r.error || "No se pudo crear."; return; }
        toast("Usuario creado. Pasale el usuario y la contraseña al dueño."); users = null; render();
      });
    });
  }
  // Movimientos: qué hizo cada usuario, con el antes y el después. Los cambios del catálogo se pueden deshacer.
  var MOV = { sistema: "Página", catalogo: "Catálogo", venta: "Venta", consulta: "Consulta", usuario: "Usuarios", login: "Ingreso", deshacer: "Deshacer" };
  function logHtml() {
    var names = [users.admin].concat(users.users.map(function (u) { return u.user; }));
    var h = '<section class="group"><div class="group__head"><h2>Movimientos</h2><select id="mfilter" aria-label="Filtrar por usuario" style="width:auto">' +
      '<option value="">Todos</option>' + names.map(function (n) { return '<option value="' + esc(n) + '"' + (n === mlogUser ? " selected" : "") + ">" + esc(n) + "</option>"; }).join("") + "</select></div>" +
      '<p class="help">Cada cambio queda registrado con quién lo hizo y el valor anterior. Si alguien se equivocó en el catálogo, tocá <b>Deshacer</b>: vuelve a como estaba, salvo lo que se haya cambiado de nuevo después.</p>';
    if (!mlog) return h + '<p class="empty">Cargando movimientos…</p></section>';
    if (mlog.error) return h + '<p class="empty">' + esc(mlog.error) + "</p></section>";
    if (!mlog.items.length) h += '<p class="empty">Todavía no hay movimientos.</p>';
    mlog.items.forEach(function (m) {
      var lines = m.lines.map(esc), body = lines.slice(0, 6).join("<br>");
      if (lines.length > 6) body += "<details><summary style=\"cursor:pointer;color:var(--muted)\">Ver " + (lines.length - 6) + " más</summary>" + lines.slice(6).join("<br>") + "</details>";
      h += '<div class="venta"><div class="vh"><b>' + esc(m.user) + '</b><span class="meta">' + (MOV[m.action] || esc(m.action)) + " · " + fecha(String(m.at).replace("T", " ").slice(0, 19)) + "</span></div>" +
        '<div class="vb"><div>' + body + "</div></div>" +
        (m.undoable ? '<div class="va"><button class="btn btn--ghost" type="button" data-undo="' + esc(m.key) + '">Deshacer</button></div>' : "") +
        (m.undoneBy ? '<div class="meta">Deshecho por ' + esc(m.undoneBy) + "</div>" : "") + "</div>";
    });
    if (mlog.cursor) h += '<div style="padding:12px 0"><button class="btn btn--ghost" type="button" id="mmore">Ver más</button></div>';
    return h + "</section>";
  }
  // Modo suspendido: la página muestra "volvemos pronto", no hay compras y los usuarios del local no entran al panel.
  function sysHtml() {
    var h = '<section class="group"><div class="group__head"><h2>Estado de la página</h2></div>';
    if (!sys) return h + '<p class="empty">Cargando…</p></section>';
    if (sys.error) return h + '<p class="empty">' + esc(sys.error) + "</p></section>";
    if (sys.suspended) return h + '<div class="venta"><div class="vh"><b>Suspendida</b><span class="badge cancelada">En pausa</span><span class="meta">desde ' + esc(fecha(String(sys.at).replace("T", " ").slice(0, 19))) + "</span></div>" +
      '<div class="vb"><div>La página muestra "Volvemos pronto", no se aceptan compras ni consultas, y los usuarios del local no pueden entrar al panel. Las páginas legales y el botón de arrepentimiento siguen andando.</div></div>' +
      '<div class="va"><button class="btn" type="button" data-sys="0">Reactivar la página</button></div></div></section>';
    return h + '<div class="venta"><div class="vh"><b>Activa</b><span class="badge pagada">Funcionando</span></div>' +
      '<div class="vb"><div>Si el pago del mes no llegó después del día 15, podés poner la página en pausa. Se reactiva con un toque cuando se regularice el pago.</div></div>' +
      '<div class="va"><button class="btn btn--danger" type="button" data-sys="1">Poner la página en pausa</button></div></div></section>';
  }
  function loadSys() {
    api("/api/admin/sistema").then(function (r) {
      if (r._status === 401) return showLogin();
      sys = typeof r.suspended === "boolean" ? r : { error: r.error || "No se pudo leer el estado de la página." };
      if (tab === "users") render();
    });
  }
  function toggleSys(on, btn) {
    if (on && !confirm("¿Poner la página en pausa? Los clientes van a ver \"Volvemos pronto\" y no van a poder comprar, y el dueño no va a poder entrar al panel.")) return;
    btn.disabled = true;
    api("/api/admin/sistema", { method: "POST", json: { suspended: on } }).then(function (r) {
      btn.disabled = false;
      if (!r.ok) return alert(r.error || "No se pudo cambiar el estado.");
      toast(on ? "Página en pausa." : "Página reactivada."); sys = null; mlog = null; render();
    });
  }
  function loadLog(more) {
    var url = "/api/admin/log?user=" + encodeURIComponent(mlogUser) + (more && mlog && mlog.cursor ? "&cursor=" + encodeURIComponent(mlog.cursor) : "");
    mlogBusy = true;
    api(url).then(function (r) {
      mlogBusy = false;
      if (r._status === 401) return showLogin();
      if (!r.items) { mlog = { error: r.error || "No se pudieron cargar los movimientos.", items: [] }; }
      else mlog = { items: (more && mlog ? mlog.items : []).concat(r.items), cursor: r.cursor };
      if (tab === "users") render();
    });
  }
  function undoMove(key, btn) {
    if (dirty) return alert("Primero guardá o descartá los cambios del catálogo.");
    if (!confirm("¿Deshacer este cambio? El catálogo vuelve a como estaba antes.")) return;
    btn.disabled = true;
    api("/api/admin/log", { method: "POST", json: { undo: key } }).then(function (r) {
      if (!r.ok) { btn.disabled = false; return alert(r.error || "No se pudo deshacer."); }
      toast(r.skipped && r.skipped.length ? "Deshecho. Algunas cosas no se revirtieron porque se cambiaron después." : "Cambio deshecho.");
      mlog = null; load();
    });
  }
  function userPassword(name) {
    var dlg = document.getElementById("dlg");
    dlg.innerHTML = '<form method="dialog" id="pf"><div class="mhead"><h3 style="font-size:var(--fs-lg)">Nueva contraseña para ' + esc(name) + '</h3><button class="ico" value="cancel" aria-label="Cerrar">' + I.x + '</button></div>' +
      '<div class="mbody"><label>Contraseña nueva<input type="password" name="pw" minlength="8" autocomplete="new-password" required placeholder="Mínimo 8 caracteres"></label>' +
      '<p class="help" style="margin:0">Se cierran las sesiones abiertas de ese usuario.</p><p class="err" id="perr" role="alert"></p></div>' +
      '<div class="mfoot"><span></span><span style="display:flex;gap:12px"><button class="btn btn--ghost" value="cancel">Cancelar</button><button class="btn" type="button" id="pok">Guardar</button></span></div></form>';
    var f = document.getElementById("pf");
    document.getElementById("pok").addEventListener("click", function () {
      var b = this; b.disabled = true;
      api("/api/admin/users", { method: "PUT", json: { user: name, password: f.pw.value } }).then(function (r) {
        b.disabled = false;
        if (!r.ok) { document.getElementById("perr").textContent = r.error || "No se pudo cambiar."; return; }
        dlg.close(); toast("Contraseña cambiada.");
      });
    });
    dlg.showModal(); f.pw.focus();
  }
  function userDelete(name, btn) {
    if (!confirm("¿Borrar el usuario " + name + "? No va a poder entrar más al panel.")) return;
    btn.disabled = true;
    api("/api/admin/users", { method: "DELETE", json: { user: name } }).then(function (r) {
      if (!r.ok) { btn.disabled = false; return alert(r.error || "No se pudo borrar."); }
      toast("Usuario borrado."); users = null; render();
    });
  }

  // ---------- Editar / agregar ----------
  function edit(id) {
    var isNew = !id;
    var p = isNew ? { id: "p" + Date.now().toString(36), brand: cat.brands[0] || "", categoria: "Integral", name: "", desc: "", price: 0, img: "", sizes: [], stock: {}, active: true } : Object.assign({}, find(id));
    p.fotos = (p.fotos || []).slice();
    var st = p.stock || {};
    var cats = CATS.concat(cat.products.map(function (x) { return x.categoria; })).filter(function (c, i, a) { return c && a.indexOf(c) === i; });
    var dlg = document.getElementById("dlg");
    var opts = cat.brands.map(function (b) { return "<option" + (b === p.brand ? " selected" : "") + ">" + esc(b) + "</option>"; }).join("") + '<option value="__new">+ Nueva marca…</option>';
    dlg.innerHTML = '<form method="dialog" id="ef"><div class="mhead"><h3 style="font-size:var(--fs-lg)">' + (isNew ? "Nuevo producto" : "Editar producto") + '</h3><button class="ico" value="cancel" aria-label="Cerrar">' + I.x + '</button></div><div class="mbody">' +
      '<div class="photo">' + (p.img ? '<img id="pimg" src="' + thumb(p) + '" alt="">' : '<div class="noimg" id="pimg"></div>') +
      '<label>Foto principal<input type="file" id="pfile" accept="image/*"><small id="pmsg">Se recorta y achica sola (formato vertical).</small></label></div>' +
      '<div class="xfotos"><p>Más fotos (hasta 4)</p><div id="xf"></div><label class="btn btn--ghost" id="xadd">Agregar fotos<input type="file" id="xfile" accept="image/*" multiple hidden></label><small id="xmsg"></small></div>' +
      '<div class="two"><label>Marca<select name="brand">' + opts + '</select></label>' + (cat.dolar ? '<label>Precio (US$)<input type="text" name="usd" inputmode="decimal" required value="' + fmtU(p.usd) + '"></label>' : '<label>Precio ($)<input type="text" name="price" inputmode="numeric" required data-money value="' + (p.price ? fmtN(p.price) : "") + '"></label>') + '</div>' +
      '<label>' + (cat.dolar ? 'Precio mayorista (US$)<input type="text" name="mayusd" inputmode="decimal" value="' + fmtU(p.mayUsd) + '">' : 'Precio mayorista ($)<input type="text" name="may" inputmode="numeric" data-money value="' + (p.may ? fmtN(p.may) : "") + '">') + '<small style="color:var(--muted)">Vacío = sin precio mayorista</small></label>' +
      '<label>' + (cat.dolar ? 'Precio con 2 visores (US$)<input type="text" name="v2usd" inputmode="decimal" value="' + fmtU(p.v2Usd) + '">' : 'Precio con 2 visores ($)<input type="text" name="v2" inputmode="numeric" data-money value="' + (p.v2 ? fmtN(p.v2) : "") + '">') + '<small style="color:var(--muted)">Para cascos que se venden con 1 o 2 visores, como los LS2 Cosmos. Es el mismo stock. Vacío = solo con 1 visor</small></label>' +
      '<label id="nbw" hidden>Nombre de la nueva marca<input type="text" name="newbrand" maxlength="40"></label>' +
      '<label>Categoría<select name="categoria">' + cats.map(function (c) { return "<option" + (c === p.categoria ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("") + "</select></label>" +
      '<label>Nombre<input type="text" name="name" maxlength="100" required value="' + esc(p.name) + '"></label>' +
      '<label>Descripción<textarea name="desc" maxlength="300">' + esc(p.desc) + "</textarea></label>" +
      '<fieldset style="border:0;padding:0;margin:0;display:grid;gap:12px"><legend style="color:var(--muted);font-size:var(--fs-sm);margin-bottom:8px">Stock: unidades por talle (0 = no hay)</legend>' +
      '<div class="sizes" id="sizes">' + TALLES.map(function (t) { return '<label class="qty"><span>' + t + '</span><input type="number" name="sz_' + t + '" min="0" max="9999" step="1" inputmode="numeric" value="' + (st[t] || 0) + '"></label>'; }).join("") + "</div>" +
      '<label class="check"><input type="checkbox" name="nosize"' + (p.sizes === null ? " checked" : "") + "> Este producto no usa talle (por ejemplo, antiparras)</label>" +
      '<label class="qty" id="unico"><span>Unidades</span><input type="number" name="sz_unico" min="0" max="9999" step="1" inputmode="numeric" value="' + (st[UNICO] || 0) + '"></label></fieldset>' +
      '<label class="check"><input type="checkbox" name="active"' + (p.active !== false ? " checked" : "") + "> Disponible (si lo apagás, sale en la página como No disponible)</label>" +
      '<p class="err" id="eerr" role="alert"></p></div><div class="mfoot">' + '<span></span>' +
      '<span style="display:flex;gap:12px"><button class="btn btn--ghost" value="cancel">Cancelar</button><button class="btn" type="button" id="ok">Listo</button></span></div></form>';
    var f = document.getElementById("ef");
    function syncSizes() { document.getElementById("sizes").hidden = f.nosize.checked; document.getElementById("unico").hidden = !f.nosize.checked;
      f.sz_3XL.parentNode.hidden = !/cosmos/i.test(f.brand.value === "__new" ? f.newbrand.value : f.brand.value) && !(+f.sz_3XL.value > 0); }
    syncSizes(); f.nosize.addEventListener("change", syncSizes);
    f.brand.addEventListener("change", function () { document.getElementById("nbw").hidden = f.brand.value !== "__new"; syncSizes(); }); f.newbrand.addEventListener("input", syncSizes);
    document.getElementById("pfile").addEventListener("change", function (e) {
      var file = e.target.files[0]; if (!file) return;
      var msg = document.getElementById("pmsg"); msg.textContent = "Procesando y subiendo foto…";
      upload(file).then(function (img) {
        p.img = img; var el = document.getElementById("pimg");
        var n = document.createElement("img"); n.id = "pimg"; n.src = thumb(p); n.alt = ""; el.replaceWith(n);
        msg.textContent = "Foto lista. Tocá Listo y después Guardar cambios.";
      }).catch(function (err) { msg.textContent = err.message || "No se pudo subir la foto."; });
    });
    function drawX() {
      document.getElementById("xf").innerHTML = p.fotos.map(function (f, i) { return '<span><img src="/' + f + '-320.webp" alt="Foto ' + (i + 2) + '"><button type="button" class="ico" data-xdel="' + i + '" aria-label="Quitar foto ' + (i + 2) + '">' + I.x + "</button></span>"; }).join("");
      document.getElementById("xadd").hidden = p.fotos.length >= 4;
    }
    drawX();
    document.getElementById("xf").addEventListener("click", function (e) { var b = e.target.closest("[data-xdel]"); if (b) { p.fotos.splice(+b.getAttribute("data-xdel"), 1); drawX(); } });
    document.getElementById("xfile").addEventListener("change", function (e) {
      var files = Array.prototype.slice.call(e.target.files, 0, 4 - p.fotos.length), msg = document.getElementById("xmsg"); e.target.value = "";
      if (!files.length) return;
      msg.textContent = "Subiendo " + files.length + (files.length > 1 ? " fotos…" : " foto…");
      files.reduce(function (pr, file) { return pr.then(function () { return upload(file).then(function (img) { p.fotos.push(img); drawX(); }); }); }, Promise.resolve())
        .then(function () { msg.textContent = "Fotos listas. Tocá Listo y después Guardar cambios."; })
        .catch(function (err) { msg.textContent = err.message || "No se pudo subir la foto."; });
    });
    document.getElementById("ok").addEventListener("click", function () {
      var err = document.getElementById("eerr");
      var brand = f.brand.value === "__new" ? f.newbrand.value.trim() : f.brand.value;
      if (!brand) return (err.textContent = "Elegí o escribí una marca.");
      if (!f.name.value.trim()) return (err.textContent = "Escribí el nombre del producto.");
      if (cat.dolar) { p.usd = usdNum(f.usd.value); if (!(p.usd > 0)) return (err.textContent = "Poné el precio en dólares."); }
      var price = cat.dolar ? pesos(p.usd, cat.dolar) : digits(f.price.value);
      if (!(price > 0)) return (err.textContent = "Poné un precio válido.");
      p.brand = brand; p.name = f.name.value.trim(); p.desc = f.desc.value.trim(); p.price = price; p.active = f.active.checked;
      p.categoria = f.categoria.value;
      if (cat.dolar) { p.mayUsd = usdNum(f.mayusd.value) || null; p.may = p.mayUsd ? pesos(p.mayUsd, cat.dolar) : null; } else p.may = digits(f.may.value) || null;
      if (cat.dolar) { p.v2Usd = usdNum(f.v2usd.value) || null; p.v2 = p.v2Usd ? pesos(p.v2Usd, cat.dolar) : null; } else p.v2 = digits(f.v2.value) || null;
      var n = function (el) { return Math.max(0, Math.min(9999, Math.round(Number(el.value) || 0))); };
      if (f.nosize.checked) { p.stock = {}; p.stock[UNICO] = n(f.sz_unico); p.sizes = null; }
      else { p.stock = {}; TALLES.forEach(function (t) { p.stock[t] = n(f["sz_" + t]); }); p.sizes = TALLES.filter(function (t) { return p.stock[t] > 0; }); }
      if (cat.brands.indexOf(brand) < 0) cat.brands.push(brand);
      if (isNew) cat.products.push(p); else Object.assign(find(p.id), p);
      dlg.close(); markDirty(); render();
      toast(isNew ? "Producto agregado. Acordate de guardar." : "Cambios listos. Acordate de guardar.");
    });
    dlg.showModal();
  }

  // Recorta la foto a 4:5 y la achica en el navegador; sube dos tamaños.
  function upload(file) {
    if (!/^image\//.test(file.type)) return Promise.reject(new Error("El archivo no es una imagen."));
    return loadImage(file).then(function (img) {
      return Promise.all([shrink(img, 480, 600), shrink(img, 320, 400)]);
    }).then(function (b) {
      var fd = new FormData(); fd.append("w480", b[0], "a"); fd.append("w320", b[1], "b");
      return fetch("/api/admin/image", { method: "POST", body: fd, headers: { "x-admin": "1" } }).then(function (r) { return r.json(); });
    }).then(function (r) { if (!r.ok) throw new Error(r.error || "No se pudo subir."); return r.img; });
  }
  function loadImage(file) {
    if (window.createImageBitmap) return createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () { return viaTag(file); });
    return viaTag(file);
  }
  function viaTag(file) {
    return new Promise(function (ok, ko) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ko(new Error("No se pudo leer la foto.")); }; i.src = URL.createObjectURL(file); });
  }
  function shrink(img, w, h) {
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var iw = img.width, ih = img.height, s = Math.max(w / iw, h / ih), dw = iw * s, dh = ih * s;
    var x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    return new Promise(function (ok) {
      c.toBlob(function (b) {
        if (b && b.type === "image/webp") return ok(b);
        c.toBlob(function (j) { ok(j); }, "image/jpeg", 0.82); // Safari no genera WebP: usa JPEG
      }, "image/webp", 0.8);
    });
  }

  // Si el catálogo cambió en el servidor mientras se editaba (una venta que descontó stock, otro usuario), se toma lo nuevo
  // y se le vuelven a aplicar solo los campos que cambió el dueño acá, en vez de pedirle que recargue y pierda lo que cargó.
  function rebase(local, base, fresh) {
    var same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
    var byId = function (list) { var m = {}; list.forEach(function (p) { m[p.id] = p; }); return m; };
    var o = byId(base), f = byId(fresh), l = byId(local);
    var out = local.map(function (p) {
      if (!o[p.id] || !f[p.id]) return p; // nuevo acá, o borrado en el servidor: queda como está acá
      var q = Object.assign({}, f[p.id]);
      Object.keys(p).forEach(function (k) { if (k !== "stock" && k !== "sizes" && !same(p[k], o[p.id][k])) q[k] = p[k]; });
      // El stock se junta talle por talle: si cambió el L acá y se vendió un M, quedan los dos cambios.
      if ((p.sizes === null) !== (f[p.id].sizes === null)) { q.stock = p.stock; q.sizes = p.sizes; return q; }
      q.stock = Object.assign({}, f[p.id].stock);
      Object.keys(p.stock || {}).forEach(function (t) { if ((p.stock[t] || 0) !== ((o[p.id].stock || {})[t] || 0)) q.stock[t] = p.stock[t]; });
      if (q.sizes !== null) q.sizes = TALLES.filter(function (t) { return q.stock[t] > 0; });
      return q;
    });
    return out.concat(fresh.filter(function (p) { return !o[p.id] && !l[p.id]; })); // agregados por otro usuario
  }
  function save(retried) {
    saving = true; status();
    api("/api/admin/catalog", { method: "PUT", json: { version: version, catalog: cat } }).then(function (r) {
      saving = false;
      if (r.ok) { version = r.version; orig = JSON.parse(JSON.stringify(cat.products)); dirty = false; status(); toast("Guardado ✓ Ya se ve en la página."); return; }
      if (r._status === 409 && !retried) return api("/api/admin/catalog").then(function (n) {
        if (!n.products) { status(); return alert(r.error); }
        cat.products = rebase(cat.products, orig, n.products); orig = JSON.parse(JSON.stringify(n.products));
        cat.dolar = n.dolar || null; cat.dolarFecha = n.dolarFecha || null; version = n.version; render(); save(true);
      });
      if (r._status === 401) { status(); return alert("Se cerró la sesión. Copiá tus cambios y volvé a entrar."); }
      status(); alert(r.error || "No se pudo guardar.");
    }).catch(function () { saving = false; status(); alert("Sin conexión. Probá de nuevo."); });
  }

  api("/api/admin/login").then(function (r) {
    if (!r.configured) return showLogin("Falta configurar la contraseña (ADMIN_PASSWORD) en Cloudflare.");
    if (r.admin) load(); else showLogin();
  });
})();
