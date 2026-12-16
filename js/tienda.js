/* ==========================================================================
   tienda.js — Todo lo que no es 3D: catálogo, personalizador, horario,
   carrito y mensaje de WhatsApp.

   Los precios, horarios y textos del negocio viven en datos/*.json. Para
   cambiar un precio no hay que tocar este archivo.
   ========================================================================== */
(async function () {
  'use strict';

  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const pesos = n => '$' + Math.round(n).toLocaleString('es-MX');
  const limpio = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ---------- Datos ---------- */
  async function cargar(nombre) {
    const incrustado = document.getElementById('datos-' + nombre); // versión de un solo archivo
    if (incrustado) return JSON.parse(incrustado.textContent);
    const r = await fetch(`datos/${nombre}.json`);
    if (!r.ok) throw new Error(`No se pudo leer datos/${nombre}.json (${r.status})`);
    return r.json();
  }
  let negocio, productos;
  try { [negocio, productos] = await Promise.all([cargar('negocio'), cargar('productos')]); }
  catch (e) {
    $('#muro').innerHTML = '<li><div class="dato"><p>No se cargó el catálogo. Si abriste el archivo con doble clic, usa Live Server: el navegador no deja leer JSON desde el disco.</p></div></li>';
    console.error(e); return;
  }
  const { catalogo, personalizar: ops } = productos;

  /* ---------- WhatsApp ---------- */
  // Sin número, wa.me deja elegir el contacto. Con número, abre el chat del negocio.
  const enlaceWhats = texto => `https://wa.me/${negocio.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;
  $('#flotante').href = enlaceWhats('Hola, vi su página y quiero preguntar por una pieza.');

  /* ---------- Horario: se calcula con la hora del taller, no la del visitante ---------- */
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const hora12 = h => { const [a, b] = h.split(':').map(Number); return `${a % 12 || 12}${b ? ':' + String(b).padStart(2, '0') : ''} ${a < 12 ? 'a. m.' : 'p. m.'}`; };

  function ahoraEnTaller(fecha = new Date()) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: negocio.zonaHoraria, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(fecha).map(x => [x.type, x.value]));
    return { dia: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), hora: `${p.hour}:${p.minute}` };
  }
  function estadoDelTaller({ dia, hora }) {
    const hoy = negocio.horario[DIAS[dia]];
    if (hoy && hora >= hoy[0] && hora < hoy[1]) return { abierto: true, texto: 'Abierto', extra: `hasta las ${hora12(hoy[1])}` };
    if (hoy && hora < hoy[0]) return { abierto: false, texto: 'Cerrado', extra: `abre hoy a las ${hora12(hoy[0])}` };
    for (let i = 1; i <= 7; i++) { const d = DIAS[(dia + i) % 7], h = negocio.horario[d]; if (h) return { abierto: false, texto: 'Cerrado', extra: `abre ${i === 1 ? 'mañana' : 'el ' + d} a las ${hora12(h[0])}` }; }
    return { abierto: false, texto: 'Cerrado', extra: '' };
  }
  function pintarHorario() {
    const t = ahoraEnTaller(), e = estadoDelTaller(t), el = $('#estado');
    const html = `<span>${e.texto}<em style="font-style:normal"> ${e.extra}</em></span>`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.classList.toggle('abierto', e.abierto);
    $('#semana').innerHTML = [1, 2, 3, 4, 5, 6, 0].map(i => {
      const h = negocio.horario[DIAS[i]], n = DIAS[i][0].toUpperCase() + DIAS[i].slice(1);
      return `<li${i === t.dia ? ' class="hoy" aria-current="date"' : ''}><b>${n}</b><span>${h ? `${hora12(h[0])} <br>a ${hora12(h[1])}` : 'Cerrado'}</span></li>`;
    }).join('');
  }
  pintarHorario(); setInterval(pintarHorario, 30000);

  $('#direccion').textContent = negocio.direccion;
  $('#mapa').href = negocio.mapa;
  $('#tel').textContent = negocio.telefono; $('#tel').href = 'tel:+52' + negocio.telefono.replace(/\D/g, '');
  if (negocio.mapaEmbed) $('#mapa-embed').innerHTML = `<iframe title="Mapa del taller" loading="lazy" src="${limpio(negocio.mapaEmbed)}"></iframe>`;

  /* ---------- Menú en celular ---------- */
  const menu = $('#menu'), nav = $('#nav');
  const abrirMenu = si => { nav.classList.toggle('abierto', si); menu.setAttribute('aria-expanded', si); };
  menu.onclick = () => abrirMenu(!nav.classList.contains('abierto'));
  nav.onclick = e => { if (e.target.closest('a')) abrirMenu(false); };
  addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('abierto')) { abrirMenu(false); menu.focus(); } });

  let relojAviso;
  function avisar(t) { const a = $('#aviso'); a.textContent = t; a.classList.add('ver'); clearTimeout(relojAviso); relojAviso = setTimeout(() => a.classList.remove('ver'), 2600); }

  /* ---------- Carrito ---------- */
  const LLAVE = 'garza-pedido';
  let carrito = [];
  try { const g = JSON.parse(localStorage.getItem(LLAVE)); if (Array.isArray(g)) carrito = g.filter(x => x && x.clave && x.precio > 0 && x.cantidad > 0); } catch (e) { /* sin memoria: se empieza vacío */ }
  const guardar = () => { try { localStorage.setItem(LLAVE, JSON.stringify(carrito)); } catch (e) { /* modo privado */ } };

  function agregar(pieza) {
    const ya = carrito.find(x => x.clave === pieza.clave);
    if (ya) ya.cantidad++; else carrito.push({ ...pieza, cantidad: 1 });
    pintarCarrito(); avisar(`${pieza.titulo} se agregó a tu pedido`);
  }
  const total = () => carrito.reduce((s, x) => s + x.precio * x.cantidad, 0);
  const semanas = () => Math.max(0, ...carrito.map(x => x.semanas));

  function pintarCarrito() {
    guardar();
    $('#cuenta').textContent = carrito.reduce((s, x) => s + x.cantidad, 0);
    $('.ir-pedido').setAttribute('aria-label', `Mi pedido, ${$('#cuenta').textContent} piezas`);
    $('#lineas').innerHTML = carrito.length ? carrito.map((x, i) => `
      <li><div><h3>${limpio(x.titulo)}</h3><p>${limpio(x.detalle)}</p></div><p class="cifra">${pesos(x.precio * x.cantidad)}</p>
        <p>Lista en ${x.semanas} semanas</p>
        <div class="cantidad"><button type="button" data-i="${i}" data-d="-1" aria-label="Quitar una: ${limpio(x.titulo)}"><svg aria-hidden="true"><use href="#i-menos"/></svg></button><b>${x.cantidad}</b><button type="button" data-i="${i}" data-d="1" aria-label="Agregar otra: ${limpio(x.titulo)}"><svg aria-hidden="true"><use href="#i-mas"/></svg></button></div></li>`).join('')
      : '<li class="vacio"><p>Todavía no hay piezas aquí. Agrega una del catálogo o diseña la tuya.</p><div class="acciones"><a class="boton azul" href="#disena">Diseñar mi pieza</a><a class="boton linea" href="#piezas">Ver el catálogo</a></div></li>';
    $('#total').innerHTML = carrito.length ? `<span>Total, sin envío</span><strong>${pesos(total())} MXN</strong>` : '';
    revisarFecha();
    $('#mensaje').hidden = true;
  }
  $('#lineas').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const i = +b.dataset.i, d = b.dataset.d; carrito[i].cantidad += +d; if (carrito[i].cantidad < 1) carrito.splice(i, 1);
    pintarCarrito(); ($(`#lineas button[data-i="${i}"][data-d="${d}"]`) || $('#lineas a, #lineas button')).focus({ preventScroll: true });
  };

  /* ---------- Día de entrega ---------- */
  const forma = $('#forma'), entrega = () => forma.elements.entrega.value;
  function marcar(id, texto) { // muestra u oculta el error de un campo
    const c = $('#f-' + id); $('#e-' + id).textContent = texto || ''; c.classList.toggle('mal', !!texto);
    if (c.matches('input')) texto ? c.setAttribute('aria-invalid', 'true') : c.removeAttribute('aria-invalid');
    return texto ? c : null;
  }
  const { deIso, mover } = window.Calendario;
  const larga = d => d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const corta = d => d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
  const horarioDe = d => negocio.horario[DIAS[d.getDay()]];
  const recoge = () => entrega() === 'taller';
  const cerrados = DIAS.filter(d => !negocio.horario[d]);

  function primerDia() { // hoy + las semanas de la pieza que más tarda; si cae en día cerrado, el siguiente
    let d = new Date(); d = mover(d, semanas() * 7);
    for (let i = 0; i < 7 && recoge() && !horarioDe(d); i++) d = mover(d, 1);
    return d;
  }
  const calendario = new window.Calendario({
    boton: $('#f-fecha'), panel: $('#cal'), desde: primerDia,
    permite: d => !recoge() || !!horarioDe(d),
    nota: d => {
      if (!carrito.length) return 'Agrega una pieza para saber desde cuándo está lista.';
      if (d && recoge()) { const h = horarioDe(d); return `${corta(d)}: te esperamos de ${hora12(h[0])} a ${hora12(h[1])}`; }
      if (d) return corta(d);
      if (!recoge()) return `Listo para enviarse desde el ${corta(primerDia())}.`;
      return `Listo desde el ${corta(primerDia())}.${cerrados.length ? ` Cerramos: ${cerrados.join(' y ')}.` : ''}`;
    },
    alElegir: () => { $('#mensaje').hidden = true; revisarFecha(); }
  });

  function problemaDeFecha() {
    const f = calendario.valor; if (!f) return 'Elige un día.';
    if (f < window.Calendario.iso(primerDia())) return `Ese día no alcanza: tu pedido tarda ${semanas()} semanas. Elige desde el ${corta(primerDia())}.`;
    return recoge() && !horarioDe(deIso(f)) ? `El ${DIAS[deIso(f).getDay()]} no abrimos. Elige otro día para recoger.` : '';
  }
  /* Se vuelve a revisar cada vez que cambia el carrito, la entrega o el día. */
  function revisarFecha() {
    const f = calendario.valor, d = f && deIso(f), h = d && recoge() && horarioDe(d);
    $('#l-fecha').textContent = recoge() ? '¿Qué día pasas por tu pedido?' : '¿Qué día lo necesitas?';
    $('#v-fecha').textContent = f ? larga(d) : 'Elige el día'; $('#f-fecha').classList.toggle('puesta', !!f);
    marcar('fecha', f && carrito.length ? problemaDeFecha() : '');
    $('#a-fecha').textContent = h && !$('#e-fecha').textContent ? `Te esperamos de ${hora12(h[0])} a ${hora12(h[1])}` : !f && carrito.length ? `Lo más pronto: ${corta(primerDia())}.` : '';
  }

  /* ---------- Formulario ---------- */
  forma.addEventListener('change', e => { if (e.target.name === 'entrega') { $('#campo-ciudad').hidden = recoge(); revisarFecha(); } });

  function validar() {
    const malos = [
      marcar('nombre', $('#f-nombre').value.trim() ? '' : 'Escribe tu nombre para que el taller sepa quién pide.'),
      marcar('ciudad', entrega() === 'envio' && !$('#f-ciudad').value.trim() ? 'Escribe la ciudad para cotizar el envío.' : ''),
      marcar('fecha', problemaDeFecha())
    ].filter(Boolean);
    $('#e-pedido').textContent = carrito.length ? '' : 'Agrega al menos una pieza antes de revisar el mensaje.';
    if (malos[0]) malos[0].focus();
    return carrito.length && !malos.length;
  }
  forma.addEventListener('input', e => { if (e.target.hasAttribute('aria-invalid')) marcar(e.target.id.slice(2), ''); $('#mensaje').hidden = true; });

  forma.addEventListener('submit', e => {
    e.preventDefault();
    if (!validar()) { $('#mensaje').hidden = true; return; }
    const notas = $('#f-notas').value.trim();
    const texto = [
      `Hola, soy ${$('#f-nombre').value.trim()}. Quiero hacer este pedido:`, '',
      ...carrito.map(x => `• ${x.cantidad} × ${x.titulo} (${x.detalle}): ${pesos(x.precio * x.cantidad)}`), '',
      `Total: ${pesos(total())} MXN, sin envío`,
      entrega() === 'envio' ? `Entrega: envío a ${$('#f-ciudad').value.trim()}` : 'Entrega: recojo en el taller',
      `${recoge() ? 'Paso por él' : 'Lo necesito'} el ${larga(deIso(calendario.valor))}`,
      ...(notas ? [`Notas: ${notas}`] : [])
    ].join('\n');
    $('#texto').textContent = texto; $('#abrir').href = enlaceWhats(texto);
    $('#mensaje').hidden = false; $('#mensaje').focus({ preventScroll: true }); $('#mensaje').scrollIntoView({ block: 'center' });
  });
  $('#copiar').onclick = async () => {
    try { await navigator.clipboard.writeText($('#texto').textContent); avisar('Mensaje copiado'); }
    catch (e) { const s = getSelection(), r = document.createRange(); r.selectNodeContents($('#texto')); s.removeAllRanges(); s.addRange(r); avisar('Selecciónalo y cópialo con Ctrl + C'); }
  };

  /* ---------- Catálogo ---------- */
  const tiene3D = window.Escenas.disponible();
  const nombreDiseno = x => `${ops.disenos[x.diseno].nombre.toLowerCase()}, ${ops.paletas[x.paleta].nombre.toLowerCase()}`;
  $('#muro').innerHTML = catalogo.map(x => `
    <li class="f-${limpio(x.fondo)}" data-uso="${limpio(x.uso)}">
      <canvas data-id="${limpio(x.id)}" role="img" aria-label="${limpio(x.nombre)}, ${limpio(nombreDiseno(x))}"></canvas>
      <div class="dato"><h3>${limpio(x.nombre)}</h3><p>${limpio(x.medidas)}</p><strong>${pesos(x.precio)}</strong>
      <button data-id="${limpio(x.id)}" aria-label="Agregar ${limpio(x.nombre)} al pedido"><svg aria-hidden="true"><use href="#i-mas"/></svg></button></div>
    </li>`).join('') + '<li class="invita" data-uso="todas"><h3>¿Quieres otra combinación? Elige la pieza, el dibujo y los colores</h3><a class="boton amarillo" href="#disena">Diseñar mi pieza</a></li>';
  $('#muro').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const x = catalogo.find(p => p.id === b.dataset.id);
    agregar({ clave: x.id, titulo: x.nombre, detalle: `${x.medidas}; ${nombreDiseno(x)}`, precio: x.precio, semanas: x.semanas });
  };
  $('#filtros').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    $$('#filtros button').forEach(o => o.setAttribute('aria-pressed', o === b));
    $$('#muro li').forEach(li => { li.hidden = b.dataset.uso && li.dataset.uso !== 'todas' && li.dataset.uso !== b.dataset.uso; li.style.display = li.hidden ? 'none' : ''; });
  };

  /* ---------- Personalizador ---------- */
  const PAL = window.Pincel.PALETAS;
  const eleccion = { forma: 'tibor', diseno: 'flores', paleta: 'policromo', nombre: 'Familia Robles' };
  const radios = (grupo, obj, dibujo) => Object.entries(obj).map(([k, v]) => `<label><input type="radio" name="${grupo}" value="${k}"${eleccion[grupo] === k ? ' checked' : ''}>${dibujo(k, v)}</label>`).join('');
  $('#o-forma').innerHTML = radios('forma', ops.formas, (k, v) => `<span>${limpio(v.nombre)}</span>`);
  $('#o-diseno').innerHTML = radios('diseno', ops.disenos, (k, v) => `<canvas width="220" height="220" data-d="${k}" aria-hidden="true"></canvas>${limpio(v.nombre)}`);
  $('#o-paleta').innerHTML = radios('paleta', ops.paletas, (k, v) => `<span><i>${[...new Set([PAL[k].fino, PAL[k].medio, PAL[k].a1, PAL[k].a2])].slice(0, 4).map(c => `<b style="background:${c}"></b>`).join('')}</i>${limpio(v.nombre)}</span>`);
  const campoNombre = $('#o-nombre'); campoNombre.maxLength = ops.letrasMaximas; campoNombre.value = eleccion.nombre;

  const muestras = () => $$('#o-diseno canvas').forEach(c => c.getContext('2d').drawImage(window.Pincel.azulejoPlano({ diseno: c.dataset.d, paleta: eleccion.paleta, ancho: 440 }), 0, 0, 220, 220));
  function cotizar() {
    const f = ops.formas[eleccion.forma], p = f.precio * ops.paletas[eleccion.paleta].factor + (eleccion.nombre ? ops.nombrePintado : 0);
    return { precio: Math.round(p / 5) * 5, semanas: f.semanas, medidas: f.medidas, titulo: f.nombre };
  }
  let vista3, espera;
  function pintarPrecio() {
    const c = cotizar(), quedan = ops.letrasMaximas - campoNombre.value.length;
    $('#o-precio').textContent = pesos(c.precio); $('#o-datos').textContent = `${c.medidas}. Lista en ${c.semanas} semanas.`;
    $('#o-quedan').textContent = `Se pinta sobre la pieza, +${pesos(ops.nombrePintado)}. Te quedan ${quedan} letras.`;
  }
  function actualizar(ya) {
    pintarPrecio(); clearTimeout(espera);
    espera = setTimeout(() => vista3 ? vista3.mostrar({ ...eleccion }) : plano($('#c-disena'), eleccion), ya ? 0 : 350);
  }
  $('#opciones').addEventListener('input', e => {
    if (e.target === campoNombre) { eleccion.nombre = campoNombre.value.trim(); actualizar(); }
    else { eleccion[e.target.name] = e.target.value; if (e.target.name === 'paleta') muestras(); actualizar(true); }
  });
  $('#opciones').addEventListener('submit', e => {
    e.preventDefault(); const c = cotizar();
    agregar({ clave: JSON.stringify(eleccion), titulo: `${c.titulo} a tu gusto`, detalle: `${c.medidas}; ${nombreDiseno(eleccion)}${eleccion.nombre ? `; dice «${eleccion.nombre}»` : ''}`, precio: c.precio, semanas: c.semanas });
  });

  /* Sin WebGL se muestran los mismos dibujos, pero planos. */
  function plano(c, { forma, diseno, paleta, nombre = '' }, [px, py, tam] = [0.5, 0.5, 0.78]) {
    const r = c.getBoundingClientRect(), k = devicePixelRatio || 1; c.width = r.width * k; c.height = r.height * k;
    const l = Math.min(c.width, c.height) * tam, x = c.getContext('2d'), redondo = forma !== 'azulejo';
    const t = redondo ? window.Pincel.texturaDisco({ diseno, paleta, nombre, radio: 1.55, ancho: 900 }).color : window.Pincel.azulejoPlano({ diseno, paleta, nombre, ancho: 900 });
    x.translate(c.width * px, c.height * py); if (redondo) { x.beginPath(); x.arc(0, 0, l / 2, 0, 7); x.clip(); } x.drawImage(t, -l / 2, -l / 2, l, l);
  }

  pintarCarrito(); muestras();
  const cenefa = window.Pincel.azulejoPlano({ diseno: 'estrella', paleta: 'azulamarillo', ancho: 336 });
  document.documentElement.style.setProperty('--azulejo', `url(${cenefa.toDataURL('image/png')})`); // cenefa del pie y del calendario

  if (!tiene3D) {
    document.body.classList.add('sin3d');
    plano($('#c-portada'), { forma: 'plato', diseno: 'garzas', paleta: 'azulamarillo' }, innerWidth > 900 ? [0.74, 0.47, 0.8] : [0.5, 0.72, 0.84]);
    $$('#muro canvas').forEach(c => plano(c, catalogo.find(x => x.id === c.dataset.id)));
    plano($('#c-oficio'), { forma: 'plato', diseno: 'flores', paleta: 'policromo' });
    actualizar(true); return;
  }

  /* ---------- 3D ---------- */
  const E = window.Escenas, vistas = window.Garza = { motor: E.motor };
  vistas.portada = E.portada($('#c-portada'));
  vistas.tarjetas = $$('#muro canvas').map(c => E.tarjeta(c, catalogo.find(x => x.id === c.dataset.id)));
  vista3 = vistas.disena = E.personalizador($('#c-disena'));
  vistas.oficio = E.oficio($('#c-oficio'));

  // el personalizador se pinta cuando el visitante llega a él, para que vea el pincel trabajar
  new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); actualizar(true); } }, { threshold: 0.25 }).observe($('#c-disena'));
  pintarPrecio();
  $('#g-izq').onclick = () => vista3.girar(-0.5); $('#g-der').onclick = () => vista3.girar(0.5);
  $('#zoom').oninput = e => vista3.zoom(+e.target.value);
  $('#c-disena').onkeydown = e => { const d = { ArrowLeft: -0.2, ArrowRight: 0.2 }[e.key]; if (d) { e.preventDefault(); vista3.girar(d); } };

  /* El scroll decide en qué paso del oficio va la pieza. */
  const pasos = $$('#pasos li');
  let paso = -1, esperando = false;
  function avanzar() {
    esperando = false;
    const foco = innerHeight * (innerWidth <= 760 ? 0.68 : 0.54), c = pasos.map(p => { const r = p.getBoundingClientRect(); return innerWidth <= 760 ? r.top + 60 : r.top + r.height / 2; });
    let t = 0;
    if (foco >= c[c.length - 1]) t = c.length - 1; else for (let i = 0; i < c.length - 1; i++) if (foco >= c[i] && foco < c[i + 1]) t = i + (foco - c[i]) / (c[i + 1] - c[i]);
    vistas.oficio.ir(t);
    const n = Math.round(t); if (n !== paso) { paso = n; pasos.forEach((p, i) => p.classList.toggle('ahora', i === n)); }
  }
  addEventListener('scroll', () => { if (!esperando) { esperando = true; requestAnimationFrame(avanzar); } }, { passive: true });
  addEventListener('resize', avanzar); avanzar();
})();
