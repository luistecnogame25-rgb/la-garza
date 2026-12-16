/* ==========================================================================
   calendario.js — Calendario propio para elegir el día de entrega.

   Reemplaza al del navegador, que se ve distinto en cada equipo y no sabe qué
   días abre el taller. Aquí los días cerrados y los que no alcanzan no se
   pueden elegir. Con teclado: flechas, Inicio, Fin, RePág, AvPág, Enter y Esc.
   ========================================================================== */
(function () {
  'use strict';

  const dia = (a, m, d) => new Date(a, m, d, 12); // a mediodía: el cambio de horario no recorre la fecha
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const deIso = t => { const [a, m, d] = t.split('-').map(Number); return dia(a, m - 1, d); };
  const mover = (d, n) => dia(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const mesDe = d => d.getFullYear() * 12 + d.getMonth();
  const MESES_ADELANTE = 12;

  class Calendario {
    /* desde(): primer día posible. permite(d): ¿se puede ese día? nota(d): texto de abajo. */
    constructor({ boton, panel, desde, permite, nota, alElegir }) {
      Object.assign(this, { boton, panel, desde, permite, nota, alElegir, valor: '' });
      panel.innerHTML = `
        <div class="cal-cinta" aria-hidden="true"></div>
        <div class="cal-mes">
          <button type="button" data-mes="-1" aria-label="Mes anterior"><svg aria-hidden="true"><use href="#i-antes"/></svg></button>
          <p id="cal-titulo" aria-live="polite"></p>
          <button type="button" data-mes="1" aria-label="Mes siguiente"><svg aria-hidden="true"><use href="#i-despues"/></svg></button>
        </div>
        <table role="grid" aria-labelledby="cal-titulo">
          <thead><tr>${['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'].map(n => `<th scope="col" abbr="${n}">${n.slice(0, 3)}</th>`).join('')}</tr></thead>
          <tbody></tbody>
        </table>
        <p class="cal-nota"></p>`;
      this.cuerpo = panel.querySelector('tbody');
      boton.addEventListener('click', () => panel.hidden ? this.abrir() : this.cerrar());
      panel.addEventListener('click', e => this.clic(e));
      panel.addEventListener('keydown', e => this.tecla(e));
      for (const ev of ['pointermove', 'focusin']) panel.addEventListener(ev, e => { const b = e.target.closest('[data-dia]'); if (b) this.explicar(deIso(b.dataset.dia)); });
      panel.addEventListener('pointerleave', () => this.explicar());
      document.addEventListener('pointerdown', e => { if (!panel.hidden && !panel.contains(e.target) && !boton.contains(e.target)) this.cerrar(false); });
      panel.addEventListener('focusout', e => { if (e.relatedTarget && !panel.contains(e.relatedTarget) && e.relatedTarget !== boton) this.cerrar(false); });
    }

    sirve(d) { return iso(d) >= iso(this.desde()) && this.permite(d); }

    abrir() {
      this.foco = this.valor && this.sirve(deIso(this.valor)) ? deIso(this.valor) : this.desde();
      this.panel.hidden = false;
      this.boton.setAttribute('aria-expanded', 'true');
      this.pintar(true);
      this.panel.scrollIntoView({ block: 'nearest' });
    }
    cerrar(regresar = true) {
      this.panel.hidden = true;
      this.boton.setAttribute('aria-expanded', 'false');
      if (regresar) this.boton.focus({ preventScroll: true });
    }
    explicar(d) { this.panel.querySelector('.cal-nota').textContent = this.nota(d && this.sirve(d) ? d : null); }

    pintar(enfocar) {
      const f = this.foco, uno = dia(f.getFullYear(), f.getMonth(), 1), vacios = (uno.getDay() + 6) % 7; // la semana empieza en lunes
      const total = dia(f.getFullYear(), f.getMonth() + 1, 0).getDate(), celdas = [];
      for (let i = 0; i < vacios; i++) celdas.push('<td></td>');
      for (let n = 1; n <= total; n++) {
        const d = dia(f.getFullYear(), f.getMonth(), n), t = iso(d), si = this.sirve(d), puesto = t === this.valor;
        celdas.push(`<td role="gridcell" aria-selected="${puesto}"><button type="button" data-dia="${t}" tabindex="${t === iso(f) ? 0 : -1}"${si ? '' : ' aria-disabled="true"'} aria-label="${d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}${si ? '' : ', no disponible'}">${n}</button></td>`);
      }
      while (celdas.length % 7) celdas.push('<td></td>');
      let filas = '';
      for (let i = 0; i < celdas.length; i += 7) filas += `<tr>${celdas.slice(i, i + 7).join('')}</tr>`;
      this.cuerpo.innerHTML = filas;
      const titulo = uno.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
      this.panel.querySelector('#cal-titulo').textContent = titulo[0].toUpperCase() + titulo.slice(1);
      const hoy = mesDe(this.desde());
      this.panel.querySelector('[data-mes="-1"]').disabled = mesDe(f) <= hoy;
      this.panel.querySelector('[data-mes="1"]').disabled = mesDe(f) >= hoy + MESES_ADELANTE;
      this.explicar();
      if (enfocar) this.cuerpo.querySelector('[tabindex="0"]').focus({ preventScroll: true });
    }

    ir(d, enfocar) { // nunca antes del primer día posible ni más allá del límite
      const min = this.desde(), max = dia(min.getFullYear(), min.getMonth() + MESES_ADELANTE + 1, 0);
      this.foco = iso(d) < iso(min) ? min : iso(d) > iso(max) ? max : d;
      this.pintar(enfocar);
    }
    otroMes(n) {
      const f = this.foco, ultimo = dia(f.getFullYear(), f.getMonth() + n + 1, 0).getDate();
      return dia(f.getFullYear(), f.getMonth() + n, Math.min(f.getDate(), ultimo));
    }

    clic(e) {
      const m = e.target.closest('[data-mes]'), b = e.target.closest('[data-dia]');
      if (m) { this.ir(this.otroMes(+m.dataset.mes)); if (m.disabled) this.cuerpo.querySelector('[tabindex="0"]').focus({ preventScroll: true }); return; }
      if (!b || b.getAttribute('aria-disabled')) return;
      this.valor = b.dataset.dia;
      this.cerrar();
      this.alElegir(this.valor);
    }
    tecla(e) {
      if (e.key === 'Escape') { e.stopPropagation(); return this.cerrar(); }
      if (!e.target.closest('[data-dia]')) return;
      const f = this.foco, s = (f.getDay() + 6) % 7;
      const a = { ArrowLeft: () => mover(f, -1), ArrowRight: () => mover(f, 1), ArrowUp: () => mover(f, -7), ArrowDown: () => mover(f, 7), Home: () => mover(f, -s), End: () => mover(f, 6 - s), PageUp: () => this.otroMes(-1), PageDown: () => this.otroMes(1) }[e.key];
      if (a) { e.preventDefault(); this.ir(a(), true); }
    }
  }
  Object.assign(Calendario, { iso, deIso, mover });
  window.Calendario = Calendario;
})();
