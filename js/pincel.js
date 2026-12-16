/* ==========================================================================
   pincel.js — Pinta los diseños de la loza en un canvas 2D.

   Aquí no hay imágenes: cada garza, flor y pluma es una función que traza
   curvas. El resultado se usa después como textura de las piezas 3D.

   Medidas: 1 unidad = 10 cm de la pieza real. Así un trazo de 0.02 siempre
   mide 2 mm, sea en un tibor o en una taza.
   ========================================================================== */
(function () {
  'use strict';

  const TAU = Math.PI * 2;

  /* Colores minerales: cobalto (azules), antimonio (amarillo), cobre (verde),
     hierro (naranja) y manganeso (negro). */
  const PALETAS = {
    azul:         { nombre: 'Azul tradicional', fino: '#14267a', medio: '#2a4fbd', aguada: '#7d9fe8', a1: '#2a4fbd', a2: '#7d9fe8' },
    azulamarillo: { nombre: 'Azul y amarillo',  fino: '#14267a', medio: '#2a4fbd', aguada: '#7d9fe8', a1: '#f0ab14', a2: '#f6cd62' },
    policromo:    { nombre: 'Policromo',        fino: '#17256b', medio: '#2f56c0', aguada: '#e8842f', a1: '#f0ab14', a2: '#3d9a63' },
    verde:        { nombre: 'Verde y negro',    fino: '#1b2623', medio: '#2b8458', aguada: '#86c79f', a1: '#f0ab14', a2: '#86c79f' }
  };

  const BLANCO = '#f5f2e8'; // blanco lechoso del esmalte de estaño

  /* Azar con semilla: el mismo número siempre da el mismo dibujo. */
  function azar(semilla) {
    let s = semilla | 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Curva Catmull-Rom: pasa por todos los puntos que le des. */
  function suavizar(pts, pasos) {
    if (pts.length < 3) {
      const [a, b] = pts, r = [];
      for (let i = 0; i <= pasos; i++) r.push([a[0] + (b[0] - a[0]) * i / pasos, a[1] + (b[1] - a[1]) * i / pasos]);
      return r;
    }
    const r = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      for (let j = 0; j < pasos; j++) {
        const t = j / pasos, t2 = t * t, t3 = t2 * t;
        r.push([0, 1].map(k => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
          (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    r.push(pts[pts.length - 1]);
    return r;
  }

  class Pincel {
    constructor(ctx, paleta, semilla = 7) {
      this.c = ctx;
      this.p = paleta;
      this.r = azar(semilla);
    }

    /* Dibuja algo en otra posición sin afectar lo demás. */
    en(x, y, giro, escala, fn) {
      const c = this.c;
      c.save();
      c.translate(x, y);
      if (giro) c.rotate(giro);
      if (Array.isArray(escala)) c.scale(escala[0], escala[1]);
      else if (escala !== 1) c.scale(escala, escala);
      fn();
      c.restore();
    }

    /* Un trazo de pincel real: entra, engorda con la carga y sale en punta. */
    trazo(pts, ancho, color = this.p.fino, { entra = 0.35, sale = 0.15, alfa = 1 } = {}) {
      const P = suavizar(pts, 9), n = P.length, c = this.c, izq = [], der = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1), a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
        let dx = b[0] - a[0], dy = b[1] - a[1];
        const m = Math.hypot(dx, dy) || 1;
        const carga = Math.min(1, entra + (1 - entra) * Math.sin(Math.min(1, t / 0.3) * Math.PI / 2)) *
                      Math.min(1, sale + (1 - sale) * Math.sin(Math.min(1, (1 - t) / 0.45) * Math.PI / 2));
        const w = ancho / 2 * carga * (0.94 + this.r() * 0.12);
        dx /= m; dy /= m;
        izq.push([P[i][0] - dy * w, P[i][1] + dx * w]);
        der.push([P[i][0] + dy * w, P[i][1] - dx * w]);
      }
      c.globalAlpha = alfa;
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(izq[0][0], izq[0][1]);
      for (let i = 1; i < n; i++) c.lineTo(izq[i][0], izq[i][1]);
      for (let i = n - 1; i >= 0; i--) c.lineTo(der[i][0], der[i][1]);
      c.closePath();
      c.fill();
      // la pintura se junta en la punta donde arranca el pincel
      if (entra > 0.6) this.punto(P[0][0], P[0][1], ancho / 2 * entra * 0.98, color, alfa);
      c.globalAlpha = 1;
    }

    punto(x, y, r, color = this.p.fino, alfa = 1) {
      const c = this.c;
      c.globalAlpha = alfa;
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x, y, r * (0.95 + this.r() * 0.1), r, 0, 0, TAU);
      c.fill();
      c.globalAlpha = 1;
    }

    /* Aguada: color diluido que se oscurece en la orilla al secarse. */
    mancha(d, color, { alfa = 0.85, contorno = 0, orilla = 0.03 } = {}) {
      const c = this.c, forma = d instanceof Path2D ? d : new Path2D(d);
      c.save();
      c.globalAlpha = alfa;
      c.fillStyle = color;
      c.fill(forma);
      c.clip(forma);
      c.globalAlpha = 0.28;
      c.strokeStyle = color;
      c.lineWidth = orilla * 2;
      c.stroke(forma);
      c.globalCompositeOperation = 'multiply';
      c.globalAlpha = 0.3;
      c.lineWidth = orilla;
      c.stroke(forma);
      c.restore();
      if (contorno) this.linea(forma, contorno);
    }

    /* Contorno fino ("perfilado"). */
    linea(d, ancho, color = this.p.fino) {
      const c = this.c;
      c.strokeStyle = color;
      c.lineWidth = ancho;
      c.lineJoin = c.lineCap = 'round';
      c.stroke(d instanceof Path2D ? d : new Path2D(d));
    }

    /* ---------- Vocabulario de motivos ---------- */

    coma(x, y, giro, largo, ancho, color = this.p.medio, lado = 1) {
      this.en(x, y, giro, 1, () => this.trazo(
        [[0, 0], [largo * 0.45, -largo * 0.17 * lado], [largo, largo * 0.06 * lado]],
        ancho, color, { entra: 0.85, sale: 0.03 }));
    }

    triada(x, y, e = 1) {
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + i * TAU / 3;
        this.punto(x + Math.cos(a) * 0.028 * e, y + Math.sin(a) * 0.028 * e, 0.0145 * e);
      }
    }

    hoja(largo, ancho, color = this.p.a2) {
      const l = largo, w = ancho;
      const todo = `M0,0 C${l * 0.25},${-w * 1.05} ${l * 0.72},${-w * 0.85} ${l},${w * 0.05} C${l * 0.7},${w * 0.75} ${l * 0.3},${w * 0.85} 0,0Z`;
      const sombra = `M0,0 C${l * 0.3},${w * 0.1} ${l * 0.7},${w * 0.02} ${l},${w * 0.05} C${l * 0.7},${w * 0.75} ${l * 0.3},${w * 0.85} 0,0Z`;
      this.mancha(todo, color, { alfa: 0.8, orilla: 0.012 });
      this.mancha(sombra, color === this.p.a2 && color !== this.p.aguada ? color : this.p.medio, { alfa: 0.75, orilla: 0.01 });
      this.linea(todo, 0.013);
      this.trazo([[0, 0], [l * 0.5, -w * 0.02], [l * 0.92, w * 0.04]], 0.014);
    }

    flor(r, n = 8, { petalo = this.p.aguada, punta = this.p.medio, centro = this.p.a1 } = {}) {
      const a = Math.tan(Math.PI / n) * r * 1.02;
      const forma = new Path2D(`M0,0 C${-a * 0.5},${-r * 0.32} ${-a * 1.25},${-r * 0.78} ${-a * 0.55},${-r * 0.97} Q${-a * 0.12},${-r * 1.04} 0,${-r * 0.9} Q${a * 0.12},${-r * 1.04} ${a * 0.55},${-r * 0.97} C${a * 1.25},${-r * 0.78} ${a * 0.5},${-r * 0.32} 0,0Z`);
      for (let i = 0; i < n; i++) this.en(0, 0, i * TAU / n + (this.r() - 0.5) * 0.05, 1, () => {
        this.mancha(forma, petalo, { alfa: 0.82, orilla: r * 0.06 });
        this.c.save();
        this.c.clip(forma);
        this.trazo([[-a * 0.85, -r * 0.8], [0, -r * 0.96], [a * 0.85, -r * 0.8]], r * 0.24, punta, { entra: 0.5, sale: 0.5, alfa: 0.92 });
        this.trazo([[0, -r * 0.34], [0, -r * 0.7]], r * 0.05);
        this.trazo([[-a * 0.2, -r * 0.38], [-a * 0.34, -r * 0.62]], r * 0.035);
        this.trazo([[a * 0.2, -r * 0.38], [a * 0.34, -r * 0.62]], r * 0.035);
        this.c.restore();
        this.linea(forma, Math.max(0.012, r * 0.05));
      });
      const disco = new Path2D();
      disco.arc(0, 0, r * 0.3, 0, TAU);
      this.c.fillStyle = BLANCO;
      this.c.fill(disco);
      this.mancha(disco, centro, { alfa: 0.95, contorno: r * 0.055, orilla: r * 0.05 });
      for (let i = 0; i < 6; i++) this.punto(Math.cos(i * TAU / 6) * r * 0.16, Math.sin(i * TAU / 6) * r * 0.16, r * 0.035);
      this.punto(0, 0, r * 0.05);
    }

    capullo(r) {
      const d = `M0,0 C${-r * 0.75},${-r * 0.2} ${-r * 0.6},${-r * 0.95} 0,${-r * 1.15} C${r * 0.6},${-r * 0.95} ${r * 0.75},${-r * 0.2} 0,0Z`;
      this.mancha(d, this.p.a1, { alfa: 0.9, contorno: r * 0.09, orilla: r * 0.08 });
      this.trazo([[0, -r * 0.1], [-r * 0.08, -r * 0.5], [0, -r * 0.95]], r * 0.09);
      this.coma(0, 0, Math.PI * 1.08, r * 0.62, r * 0.26, this.p.medio, -1);
      this.coma(0, 0, -Math.PI * 0.08, r * 0.62, r * 0.26, this.p.medio, 1);
    }

    /* La garza del taller. Origen en la pata; mide 1 de alto y mira a la derecha. */
    garza() {
      const F = this.p.fino, M = this.p.medio;
      // patas
      this.trazo([[-0.05, -0.34], [-0.035, -0.19], [-0.055, 0]], 0.02, F, { entra: 1, sale: 0.8 });
      this.trazo([[0.015, -0.33], [0.105, -0.215], [0.01, -0.15]], 0.018, F, { entra: 1, sale: 0.5 });
      for (const d of [-0.075, 0.02, 0.085]) this.trazo([[-0.055, -0.004], [-0.055 + d, 0.014]], 0.014, F);
      this.punto(-0.036, -0.18, 0.016); this.punto(0.1, -0.215, 0.015);
      // cola
      for (let i = 0; i < 4; i++) this.trazo([[-0.2, -0.42 + i * 0.025], [-0.36, -0.34 + i * 0.03], [-0.5 + i * 0.045, -0.24 + i * 0.02]], 0.04, i % 2 ? this.p.a2 : M, { entra: 0.7, sale: 0.05 });
      // cuerpo
      const cuerpo = new Path2D('M0.125,-0.565 C0.17,-0.44 0.06,-0.315 -0.09,-0.32 C-0.22,-0.325 -0.31,-0.345 -0.43,-0.285 C-0.35,-0.42 -0.25,-0.53 -0.11,-0.595 C-0.01,-0.64 0.09,-0.65 0.125,-0.565Z');
      this.mancha(cuerpo, this.p.aguada, { alfa: 0.55, orilla: 0.03 });
      this.c.save();
      this.c.clip(cuerpo);
      for (let i = 0; i < 5; i++) this.trazo([[0.06 - i * 0.075, -0.585 + i * 0.03], [-0.04 - i * 0.08, -0.47 + i * 0.02], [-0.2 - i * 0.07, -0.385 + i * 0.012]], 0.055, M, { entra: 0.8, sale: 0.05, alfa: 0.95 });
      for (let i = 0; i < 4; i++) this.trazo([[0.02 - i * 0.075, -0.545 + i * 0.03], [-0.07 - i * 0.08, -0.45 + i * 0.02], [-0.2 - i * 0.07, -0.375 + i * 0.012]], 0.013, F);
      this.c.restore();
      this.linea(cuerpo, 0.016);
      // cuello en S
      const cuello = [[0.07, -0.55], [0.165, -0.66], [0.095, -0.78], [0.065, -0.885], [0.15, -0.955]];
      this.trazo(cuello, 0.088, F, { entra: 1, sale: 0.72 });
      this.trazo(cuello, 0.056, BLANCO, { entra: 1, sale: 0.7 });
      this.trazo([[0.115, -0.6], [0.15, -0.66], [0.085, -0.78], [0.058, -0.87]], 0.024, M, { entra: 0.6, sale: 0.2, alfa: 0.85 });
      // cabeza, pico, penacho
      this.trazo([[0.115, -0.99], [0.0, -1.015], [-0.09, -0.965]], 0.024, F, { entra: 0.8, sale: 0.02 });
      this.trazo([[0.11, -0.975], [0.01, -0.975], [-0.055, -0.92]], 0.018, M, { entra: 0.8, sale: 0.02 });
      const cabeza = 'M0.085,-0.955 C0.09,-1.01 0.17,-1.02 0.225,-0.975 C0.2,-0.925 0.1,-0.91 0.085,-0.955Z';
      this.c.fillStyle = BLANCO; this.c.fill(new Path2D(cabeza));
      this.mancha(cabeza, this.p.aguada, { alfa: 0.45, contorno: 0.016, orilla: 0.012 });
      this.mancha('M0.212,-0.99 L0.43,-0.928 L0.205,-0.948Z', this.p.a1, { alfa: 0.95, contorno: 0.013, orilla: 0.008 });
      this.punto(0.163, -0.972, 0.013);
    }

    mata(h) { // planta que acompaña a la garza
      this.trazo([[0, 0], [0.03 * h, -h * 0.45], [-0.02 * h, -h * 0.78]], 0.022, this.p.fino, { entra: 1, sale: 0.6 });
      [[0.18, 1], [0.3, -1], [0.45, 1], [0.58, -1]].forEach(([t, l]) =>
        this.en(0.02 * h, -h * t, l > 0 ? -0.55 : Math.PI + 0.55, [1, l], () => this.hoja(h * (0.36 - t * 0.2), h * 0.075)));
      this.en(-0.02 * h, -h * 0.82, 0, 1, () => this.flor(h * 0.19, 7));
      this.coma(0, 0, -0.25, h * 0.24, 0.04); this.coma(0, 0, Math.PI + 0.25, h * 0.24, 0.04, this.p.medio, -1);
    }

    palma(h, pares = 6) { // pluma compuesta: el "plumeado"
      for (let i = pares; i >= 0; i--) {
        const t = i / pares, y = -h * (0.04 + t * 0.66), l = h * (0.4 - t * 0.17), a = 0.35 + t * 0.62, w = h * 0.085;
        const col = i % 3 === 1 ? this.p.a1 : i % 3 === 2 ? this.p.a2 : this.p.medio;
        this.coma(0, y, -a, l, w, col, 1);
        this.coma(0, y, Math.PI + a, l, w, col, -1);
        this.trazo([[0.01 * h, y], [Math.cos(a) * l * 0.5, y - Math.sin(a) * l * 0.5 - l * 0.12]], 0.012);
        this.trazo([[-0.01 * h, y], [-Math.cos(a) * l * 0.5, y - Math.sin(a) * l * 0.5 - l * 0.12]], 0.012);
      }
      this.trazo([[0, 0.02 * h], [0, -h * 0.72]], 0.024, this.p.fino, { entra: 1, sale: 0.4 });
      this.en(0, -h * 0.72, 0, 1, () => this.capullo(h * 0.2));
    }

    estrella(r, relleno = this.p.medio) { // estrella de ocho puntas, herencia mudéjar
      let d = '';
      for (let i = 0; i < 16; i++) {
        const R = i % 2 ? r * 0.765 : r, a = i * TAU / 16;
        d += (i ? 'L' : 'M') + Math.sin(a) * R + ',' + -Math.cos(a) * R;
      }
      this.mancha(d + 'Z', relleno, { alfa: 0.92, contorno: 0.018, orilla: 0.025 });
      const d2 = new Path2D(); d2.arc(0, 0, r * 0.6, 0, TAU);
      this.c.fillStyle = BLANCO; this.c.fill(d2);
      this.linea(d2, 0.014);
      this.flor(r * 0.5, 8);
    }

    ondas(w, h, color = this.p.medio) { // un arco de cenefa con su gota
      this.trazo([[-w / 2, -h * 0.4], [-w * 0.26, h * 0.3], [0, h * 0.5], [w * 0.26, h * 0.3], [w / 2, -h * 0.4]], h * 0.2, color, { entra: 0.6, sale: 0.6 });
      this.trazo([[-w * 0.36, -h * 0.42], [-w * 0.16, h * 0.02], [0, h * 0.14], [w * 0.16, h * 0.02], [w * 0.36, -h * 0.42]], h * 0.06);
      this.punto(0, -h * 0.2, h * 0.14, this.p.a1);
      this.punto(w / 2, h * 0.32, h * 0.08);
    }

    rombo(w, h, solo) {
      const d = `M${-w * 0.42},0 Q${-w * 0.12},${-h * 0.14} 0,${-h * 0.44} Q${w * 0.12},${-h * 0.14} ${w * 0.42},0 Q${w * 0.12},${h * 0.14} 0,${h * 0.44} Q${-w * 0.12},${h * 0.14} ${-w * 0.42},0Z`;
      this.mancha(d, this.p.a1, { alfa: 0.88, contorno: 0.014, orilla: 0.015 });
      this.punto(0, 0, h * 0.09);
      if (solo) return;
      for (const s of [-1, 1]) {
        this.coma(w / 2, s * h * 0.08, s * 0.9, h * 0.4, h * 0.14, this.p.medio, s);
        this.coma(w / 2, s * h * 0.08, Math.PI - s * 0.9, h * 0.4, h * 0.14, this.p.medio, -s);
      }
      this.punto(w / 2, 0, h * 0.07);
    }

    petalo(w, h) { // panel de loto que sube desde el pie
      const d = `M${-w * 0.46},${h * 0.5} C${-w * 0.5},${-h * 0.1} ${-w * 0.3},${-h * 0.38} 0,${-h * 0.5} C${w * 0.3},${-h * 0.38} ${w * 0.5},${-h * 0.1} ${w * 0.46},${h * 0.5}`;
      this.mancha(d + 'Z', this.p.aguada, { alfa: 0.42, orilla: 0.02 });
      this.linea(d, 0.017);
      this.trazo([[0, h * 0.5], [0, -h * 0.22]], w * 0.26, this.p.medio, { entra: 0.95, sale: 0.05 });
      this.trazo([[-w * 0.28, h * 0.48], [-w * 0.27, h * 0.05], [-w * 0.1, -h * 0.26]], 0.015);
      this.trazo([[w * 0.28, h * 0.48], [w * 0.27, h * 0.05], [w * 0.1, -h * 0.26]], 0.015);
      this.punto(w / 2, -h * 0.28, 0.026, this.p.a1);
    }

    cordon(w, h) { // trenza de comas
      this.trazo([[-w * 0.5, h * 0.3], [-w * 0.05, h * 0.16], [w * 0.1, -h * 0.16], [w * 0.5, -h * 0.3]], h * 0.4, this.p.medio, { entra: 0.2, sale: 0.2 });
      this.trazo([[-w * 0.36, h * 0.42], [w * 0.06, h * 0.22], [w * 0.22, -h * 0.1]], 0.012);
    }

    /* Cartela con el nombre de la familia. Devuelve el ancho que ocupó. */
    cartela(texto, alto, anchoMax) {
      const c = this.c;
      let t = alto * 0.52;
      c.font = `600 ${100}px "Sansita Swashed", "Georgia", serif`; // se mide grande y se escala
      const m = c.measureText(texto).width / 100;
      t = Math.min(t, (anchoMax - alto * 0.7) / m);
      const w = m * t + alto * 0.75, h = alto, r = h * 0.5;
      const marco = e => {
        const p = new Path2D(), W = w / 2 + e, H = h / 2 + e * 0.6;
        p.moveTo(-W + r * 0.5, -H);
        p.quadraticCurveTo(0, -H - h * 0.1, W - r * 0.5, -H);
        p.quadraticCurveTo(W - r * 0.35, -H * 0.45, W, 0);
        p.quadraticCurveTo(W - r * 0.35, H * 0.45, W - r * 0.5, H);
        p.quadraticCurveTo(0, H + h * 0.1, -W + r * 0.5, H);
        p.quadraticCurveTo(-W + r * 0.35, H * 0.45, -W, 0);
        p.quadraticCurveTo(-W + r * 0.35, -H * 0.45, -W + r * 0.5, -H);
        p.closePath();
        return p;
      };
      const afuera = marco(0.09);
      c.save(); c.globalCompositeOperation = 'destination-out'; c.fill(marco(0.12)); c.restore();
      this.mancha(afuera, this.p.a1, { alfa: 0.9, contorno: 0.018, orilla: 0.03 });
      c.save(); c.globalCompositeOperation = 'destination-out'; c.fill(marco(0)); c.restore();
      this.linea(marco(0), 0.02);
      c.save();
      c.scale(t / 100, t / 100);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = this.p.fino;
      c.fillText(texto, 0, 6);
      c.restore();
      for (const s of [-1, 1]) this.coma(s * (w / 2 + 0.1), 0, s > 0 ? 0 : Math.PI, 0.2, 0.06, this.p.medio, s);
      return w;
    }
  }

  /* ==========================================================================
     Superficies: traducen "décima parte de la pieza" a pixeles del canvas.
     ========================================================================== */

  function lienzo(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  /* Superficie torneada: el canvas da la vuelta completa a la pieza. */
  class Cilindrica {
    constructor(ctx, W, H, largo, radio) { Object.assign(this, { ctx, W, H, largo, radio }); }

    /* Repite un motivo n veces alrededor. s0 y s1 van de 0 (pie) a 1 (labio). */
    franja(s0, s1, n, fn) {
      const { ctx, W, H, largo } = this, s = (s0 + s1) / 2, r = this.radio(s);
      const ex = W / (TAU * r), ey = H / largo, w = TAU * r / n, h = (s1 - s0) * largo;
      for (let i = -1; i <= n; i++) { // los extremos se repiten para que no haya costura
        ctx.save();
        ctx.translate((i + 0.5) / n * W, H * (1 - s));
        ctx.scale(ex, ey);
        fn(w, h, (i + n) % n);
        ctx.restore();
      }
    }

    cuantos(s, ancho, par) {
      const n = Math.max(3, Math.round(TAU * this.radio(s) / ancho));
      return par ? Math.max(4, Math.round(n / 2) * 2) : n;
    }

    /* Línea que se pinta girando la pieza en la torneta: nunca sale perfecta. */
    anillo(s, grosor, color, r) {
      const { ctx, W, H, largo } = this, y = H * (1 - s), g = grosor * H / largo / 2;
      const f1 = r() * 6, f2 = r() * 6;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i <= 80; i++) ctx.lineTo(i / 80 * W, y - g * (1 + 0.18 * Math.sin(i / 80 * TAU * 3 + f1)) + g * 0.2 * Math.sin(i / 80 * TAU + f2));
      for (let i = 80; i >= 0; i--) ctx.lineTo(i / 80 * W, y + g * (1 + 0.18 * Math.sin(i / 80 * TAU * 2 + f2)) + g * 0.2 * Math.sin(i / 80 * TAU + f2));
      ctx.fill();
    }
  }

  /* Pinta la panza de una pieza torneada según el diseño elegido. */
  const PANZA = {
    garzas(p, sup, s0, s1, hueco) {
      const h = (s1 - s0) * sup.largo, n = sup.cuantos((s0 + s1) / 2, h * 0.72, true);
      sup.franja(s0, s1, n * 3, (w, H, i) => { // suelo con pasto
        p.trazo([[-w * 0.55, H * 0.45], [0, H * 0.465], [w * 0.55, H * 0.45]], 0.028, p.p.medio, { entra: 0.8, sale: 0.8 });
        if (i % 2) p.coma(0, H * 0.45, -1.9, H * 0.1, 0.028, p.p.a2); else p.coma(0, H * 0.45, -1.2, H * 0.12, 0.028, p.p.medio, -1);
      });
      sup.franja(s0, s1, n, (w, H, i) => {
        if (hueco && alCentro(i, n)) return;
        p.en(0, H * 0.44, 0, 1, () => {
          if (i % 2) p.en(H * 0.02, 0, 0, H * 0.9, () => p.garza());
          else p.mata(H * 0.8);
        });
        p.triada(w * 0.5, -H * 0.36, H * 0.75);
        if (i % 2) { p.triada(-w * 0.3, -H * 0.3, H * 0.6); p.triada(w * 0.34, -H * 0.05, H * 0.5); }
      });
    },

    flores(p, sup, s0, s1, hueco) {
      const h = (s1 - s0) * sup.largo, n = sup.cuantos((s0 + s1) / 2, h * 0.82, true);
      const A = 0.2;
      sup.franja(s0, s1, n, (w, H, i) => { // guía que sube y baja
        const s = i % 2 ? 1 : -1, pts = [];
        for (let k = 0; k <= 8; k++) { const x = -w / 2 + w * k / 8; pts.push([x, s * H * A * Math.cos(x / w * Math.PI) * 1.6 - 0]); }
        p.trazo(pts, 0.032, p.p.fino, { entra: 1, sale: 1 });
        [[-0.36, 0.5, 1], [0.36, Math.PI - 0.5, -1]].forEach(([x, a, l]) =>
          p.en(x * w, s * H * A * 0.75, s > 0 ? a : -a, [1, l * s], () => p.hoja(H * 0.27, H * 0.075)));
        for (const l of [-1, 1]) { // zarcillos
          p.trazo([[l * w * 0.2, s * H * 0.26], [l * w * 0.38, s * H * 0.43], [l * w * 0.5, s * H * 0.36], [l * w * 0.44, s * H * 0.28]], 0.022, p.p.medio, { entra: 0.8, sale: 0.3 });
          p.punto(l * w * 0.44, s * H * 0.285, 0.022, p.p.a1);
        }
      });
      sup.franja(s0, s1, n, (w, H, i) => {
        if (hueco && alCentro(i, n)) return;
        const s = i % 2 ? 1 : -1;
        p.en(0, -s * H * 0.16, 0, 1, () => {
          p.trazo([[0, 0], [0, s * H * 0.42]], 0.026, p.p.fino, { entra: 1, sale: 1 });
          p.flor(H * 0.29, 9, i % 4 < 2 ? {} : { petalo: p.p.a1, punta: p.p.aguada, centro: p.p.medio });
        });
        p.triada(w * 0.31, -s * H * 0.38, H * 0.7); p.triada(-w * 0.31, -s * H * 0.38, H * 0.7);
      });
    },

    plumas(p, sup, s0, s1, hueco) {
      const h = (s1 - s0) * sup.largo, n = sup.cuantos((s0 + s1) / 2, h * 0.56, true);
      sup.franja(s0, s1, n, (w, H, i) => {
        if (hueco && alCentro(i, n)) return;
        p.en(0, i % 2 ? H * 0.46 : -H * 0.46, i % 2 ? 0 : Math.PI, 1, () => p.palma(H * 0.93, 7));
      });
    },

    estrella(p, sup, s0, s1, hueco) {
      const h = (s1 - s0) * sup.largo, filas = h > 1.1 ? 2 : 1, lado = h / filas, n = sup.cuantos((s0 + s1) / 2, lado);
      for (let f = 0; f < filas; f++) {
        const a = s0 + (s1 - s0) * f / filas, b = s0 + (s1 - s0) * (f + 1) / filas;
        sup.franja(a, b, n, (w, H, i) => {
          if (hueco && alCentro(i, n)) return;
          const k = Math.min(w, H);
          p.estrella(k * 0.46);
          p.en(w / 2, -H / 2, Math.PI / 4, 1, () => cruz(p, k * 0.22));
          if (f === 0) p.en(w / 2, H / 2, Math.PI / 4, 1, () => cruz(p, k * 0.22));
          p.punto(w / 2, 0, k * 0.03); p.punto(w / 2 , H * 0.1, k * 0.018); p.punto(w / 2, -H * 0.1, k * 0.018);
        });
      }
    }
  };

  /* ¿La celda i está al frente de la pieza? Ahí se deja lugar para el nombre. */
  const alCentro = (i, n) => Math.abs((i + 0.5) / n - 0.5) < 1 / n;

  function cruz(p, r) {
    for (let i = 0; i < 4; i++) p.en(0, 0, i * TAU / 4, 1, () => {
      p.mancha(`M0,0 C${-r * 0.42},${-r * 0.5} ${-r * 0.2},${-r} 0,${-r * 1.05} C${r * 0.2},${-r} ${r * 0.42},${-r * 0.5} 0,0Z`, p.p.a1, { alfa: 0.9, contorno: 0.013, orilla: 0.012 });
    });
    p.punto(0, 0, r * 0.16);
  }

  /* Dónde va cada franja en cada forma (0 = pie, 1 = labio). */
  const ZONAS = {
    tibor:   { pie: 0.035, falda: [0.075, 0.215], panza: [0.245, 0.665], hombro: [0.69, 0.79], cuello: [0.86, 0.965] },
    florero: { pie: 0.035, falda: [0.07, 0.2],    panza: [0.235, 0.62],  hombro: [0.645, 0.72], cuello: [0.77, 0.95] },
    taza:    { pie: 0.07,  falda: null,           panza: [0.17, 0.8],    hombro: null,          cuello: [0.85, 0.97] },
    tazon:   { pie: 0.06,  falda: null,           panza: [0.2, 0.83],    hombro: null,          cuello: [0.87, 0.98] }
  };

  function pintarCuerpo(p, sup, forma, diseno, nombre) {
    const z = ZONAS[forma], F = p.p.fino, M = p.p.medio, r = p.r;
    const doble = (s, color = M) => { sup.anillo(s, 0.05, color, r); sup.anillo(s + 0.045 / sup.largo, 0.014, F, r); };
    sup.anillo(z.pie + 0.028 / sup.largo, 0.035, F, r);
    if (z.falda) {
      sup.franja(z.falda[0], z.falda[1], sup.cuantos(z.falda[0], forma === 'tibor' ? 0.36 : 0.26), (w, h) => p.petalo(w, h));
      sup.anillo(z.falda[0] - 0.01 / sup.largo, 0.022, F, r);
    }
    doble(z.panza[0] - 0.05 / sup.largo);
    PANZA[diseno](p, sup, z.panza[0] + 0.02, z.panza[1] - 0.01, !!nombre);
    doble(z.panza[1] + 0.02 / sup.largo);
    if (z.hombro) {
      const [a, b] = z.hombro;
      sup.franja(a, b, sup.cuantos(a, 0.42), (w, h) => p.rombo(w, h));
      sup.anillo(b + 0.02 / sup.largo, 0.03, M, r);
      sup.anillo(b + 0.055 / sup.largo, 0.012, F, r);
    }
    const [c0, c1] = z.cuello;
    if (c1 - c0 > 0.08 && z.hombro) sup.franja(c0, c1, sup.cuantos(c0, 0.3), (w, h) => p.ondas(w, h * 0.8));
    else sup.franja(c0, c1, sup.cuantos(c0, 0.2), (w, h) => p.cordon(w, h));
    sup.anillo(0.992, 0.05, M, r);

    if (nombre) {
      const s = (z.panza[0] + z.panza[1]) / 2, R = sup.radio(s), hp = (z.panza[1] - z.panza[0]) * sup.largo, alto = Math.min(0.56, hp * 0.5);
      sup.franja(s - 0.05, s + 0.05, 1, () => {
        for (const v of [-1, 1]) p.en(0, v * alto * 0.5, 0, [1, -v], () => { // ramo arriba y abajo de la cartela
          const k = (hp - alto) / 2;
          p.en(0, 0, 0, 1, () => p.capullo(k * 0.62));
          for (const l of [-1, 1]) { p.en(0, -k * 0.08, 0, [l, 1], () => { p.en(0, 0, -0.5, 1, () => p.hoja(k * 0.95, k * 0.26)); p.coma(k * 0.2, 0, -0.16, k * 1.1, k * 0.2, p.p.medio); }); }
        });
        p.cartela(nombre, alto, Math.min(R * 2, 2.1));
      });
    }
  }

  /* Plato y fondo de tazón: se pinta en redondo. R = radio pintado. */
  function pintarDisco(p, R, diseno, nombre, soloFondo) {
    const F = p.p.fino, M = p.p.medio;
    const aro = (r, g, col) => { const d = new Path2D(); d.arc(0, 0, r, 0, TAU); p.linea(d, g, col); };
    const corona = (r0, r1, n, fn) => { for (let i = 0; i < n; i++) p.en(0, 0, i * TAU / n, 1, () => p.en(0, -(r0 + r1) / 2, 0, 1, () => fn(TAU * (r0 + r1) / 2 / n, r1 - r0, i))); };
    if (soloFondo) {
      aro(R * 0.33, 0.02, F);
      p.flor(R * 0.24, 8);
      corona(R * 0.8, R * 0.94, Math.round(TAU * R * 0.87 / 0.24), (w, h) => p.ondas(w, h));
      aro(R * 0.965, 0.045, M); aro(R * 0.775, 0.014, F);
      return;
    }
    aro(R * 0.968, 0.06, M); aro(R * 0.93, 0.014, F);
    const n = { garzas: 14, flores: 10, plumas: 18, estrella: 12 }[diseno];
    corona(R * 0.655, R * 0.905, n, (w, h, i) => {
      if (diseno === 'garzas') { i % 2 ? p.en(0, h * 0.02, 0, 1, () => p.flor(h * 0.42, 8)) : p.rombo(w * 1.3, h * 0.8, true); p.triada(w / 2, -h * 0.34, 0.7); p.triada(w / 2, h * 0.36, 0.7); }
      if (diseno === 'flores') {
        p.trazo([[-w / 2, h * 0.1], [-w * 0.2, h * 0.34], [w * 0.2, -h * 0.28], [w / 2, h * 0.1]], 0.02, F, { entra: 1, sale: 1 });
        i % 2 ? p.en(0, -h * 0.02, 0, 1, () => p.flor(h * 0.4, 8, { petalo: p.p.a1, punta: p.p.aguada, centro: M })) : p.en(0, h * 0.4, 0, 1, () => p.capullo(h * 0.62));
        p.en(-w * 0.34, h * 0.2, -0.9, 1, () => p.hoja(h * 0.5, h * 0.13)); p.en(w * 0.34, -h * 0.08, 0.7, 1, () => p.hoja(h * 0.42, h * 0.12));
      }
      if (diseno === 'plumas') p.en(0, h * 0.5, 0, 1, () => p.palma(h * 1.02, 4));
      if (diseno === 'estrella') { p.estrella(h * 0.44); p.en(w / 2, 0, 0, 1, () => cruz(p, h * 0.2)); }
    });
    aro(R * 0.63, 0.035, M); aro(R * 0.603, 0.013, F);
    corona(R * 0.535, R * 0.595, Math.round(TAU * R * 0.56 / 0.17), (w, h) => p.cordon(w, h));
    aro(R * 0.525, 0.013, F);
    if (diseno === 'garzas') {
      p.en(R * 0.02, R * 0.36, 0, R * 0.76, () => p.garza());
      p.en(-R * 0.3, R * 0.34, 0, 1, () => p.mata(R * 0.42)); p.en(R * 0.31, R * 0.34, 0, 1, () => p.mata(R * 0.36));
      p.trazo([[-R * 0.38, R * 0.355], [0, R * 0.375], [R * 0.38, R * 0.35]], 0.03, M);
      [[-0.3, -0.24], [-0.14, -0.38], [0.36, -0.02], [0.3, -0.32]].forEach(([x, y]) => p.triada(x * R, y * R, 0.9));
    } else if (diseno === 'flores') {
      for (let i = 0; i < 6; i++) p.en(0, 0, i * TAU / 6, 1, () => { p.en(0, -R * 0.22, -Math.PI / 2, 1, () => p.hoja(R * 0.27, R * 0.07)); p.en(R * 0.02, -R * 0.2, 0.52, 1, () => p.en(0, -R * 0.06, 0, 1, () => p.capullo(R * 0.12))); });
      p.flor(R * 0.25, 10);
    } else if (diseno === 'plumas') {
      for (let i = 0; i < 8; i++) p.en(0, 0, i * TAU / 8, 1, () => p.en(0, -R * 0.12, 0, 1, () => p.palma(R * 0.38, 5)));
      p.flor(R * 0.15, 8);
    } else {
      for (let i = 0; i < 8; i++) p.en(0, 0, i * TAU / 8, 1, () => p.en(0, -R * 0.43, 0, 1, () => cruz(p, R * 0.065)));
      p.estrella(R * 0.36);
    }
    if (nombre) p.en(0, R * 0.79, 0, 1, () => p.cartela(nombre, R * 0.22, R * 1.25));
  }

  /* Azulejo de 1 × 1. Cuatro juntos completan el dibujo de las esquinas. */
  function pintarAzulejo(p, diseno, nombre) {
    const F = p.p.fino, M = p.p.medio;
    p.linea('M-.485,-.485H.485V.485H-.485Z', 0.014);
    const esquinas = fn => { for (let i = 0; i < 4; i++) p.en(0, 0, i * TAU / 4, 1, () => p.en(-0.5, -0.5, 0, 1, fn)); };
    if (diseno === 'estrella') {
      esquinas(() => {
        const d = new Path2D(); d.moveTo(0, 0); d.arc(0, 0, 0.27, 0, TAU / 4); d.closePath();
        p.mancha(d, p.p.a1, { alfa: 0.95, contorno: 0.018, orilla: 0.03 });
        for (let k = 0; k < 3; k++) p.coma(0.02, 0.02, 0.25 + k * 0.53, 0.2, 0.05, M);
      });
      for (let i = 0; i < 4; i++) p.en(0, 0, i * TAU / 4, 1, () => { p.en(0, -0.5, Math.PI, 1, () => p.capullo(0.09)); });
      p.estrella(0.41);
    } else if (diseno === 'flores') {
      esquinas(() => { p.en(0.06, 0.06, Math.PI / 4, 1, () => p.hoja(0.27, 0.085)); p.punto(0, 0, 0.1, p.p.a1); p.coma(0.07, 0.0, 0.18, 0.28, 0.05); p.coma(0.0, 0.07, Math.PI / 2 - 0.18, 0.28, 0.05, M, -1); });
      p.flor(0.33, 8);
    } else if (diseno === 'plumas') {
      esquinas(() => { p.punto(0, 0, 0.13, M); p.punto(0, 0, 0.07, p.p.a1); for (let k = 0; k < 5; k++) p.coma(Math.cos(0.1 + k * 0.34) * 0.15, Math.sin(0.1 + k * 0.34) * 0.15, 0.1 + k * 0.34, k === 2 ? 0.12 : 0.25, 0.07, k % 2 ? p.p.a1 : M); });
      for (let i = 0; i < 4; i++) p.en(0, 0, i * TAU / 4 + TAU / 8, 1, () => p.palma(0.37, 4));
      for (let i = 0; i < 4; i++) p.en(0, 0, i * TAU / 4, 1, () => p.en(0, -0.1, 0, 1, () => p.palma(0.36, 4)));
      p.flor(0.12, 8);
    } else {
      esquinas(() => { p.coma(0.05, 0.05, 0.12, 0.34, 0.06); p.coma(0.05, 0.05, Math.PI / 2 - 0.12, 0.34, 0.06, M, -1); p.coma(0.07, 0.07, Math.PI / 4, 0.16, 0.05, p.p.a1); p.punto(0.05, 0.05, 0.04, p.p.a1); });
      const m = new Path2D(); m.arc(0, 0, 0.385, 0, TAU);
      p.linea(m, 0.03, M);
      const m2 = new Path2D(); m2.arc(0, 0, 0.36, 0, TAU); p.linea(m2, 0.011);
      if (!nombre) { p.en(-0.01, 0.29, 0, 0.62, () => p.garza()); p.trazo([[-0.2, 0.295], [0, 0.305], [0.2, 0.29]], 0.02, M); p.triada(0.2, -0.05, 0.8); p.triada(-0.2, -0.16, 0.8); }
    }
    if (nombre) p.cartela(nombre, 0.24, 0.84);
  }

  /* ==========================================================================
     Horneado de texturas: color + relieve.
     Relieve: rojo = altura, verde = pintura, azul = dónde hay esmalte.
     ========================================================================== */

  function componer(pintura, semilla, marcarBarro, textura, torno = textura) {
    const W = pintura.width, H = pintura.height, r = azar(semilla);
    const color = lienzo(W, H), c = color.getContext('2d');
    c.fillStyle = BLANCO; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) { // el esmalte nunca es parejo
      const x = r() * W, y = r() * H, R = (0.08 + r() * 0.2) * W, g = c.createRadialGradient(x, y, 0, x, y, R);
      const tono = r() > 0.5 ? '255,252,240' : '226,226,214';
      g.addColorStop(0, `rgba(${tono},.35)`); g.addColorStop(1, `rgba(${tono},0)`);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
    if (textura) { // craquelado: grietas finísimas del esmalte
      c.strokeStyle = 'rgba(120,96,70,.13)'; c.lineWidth = Math.max(0.6, W / 2600);
      for (let i = 0; i < 90; i++) {
        let x = r() * W, y = r() * H, a = r() * TAU;
        c.beginPath(); c.moveTo(x, y);
        for (let k = 0; k < 7; k++) { a += (r() - 0.5) * 1.2; x += Math.cos(a) * W * 0.014; y += Math.sin(a) * W * 0.014; c.lineTo(x, y); }
        c.stroke();
      }
      c.fillStyle = 'rgba(92,58,36,.5)'; // puntitos de barro que asoman
      for (let i = 0; i < 46; i++) { c.beginPath(); c.arc(r() * W, r() * H, W * (0.0003 + r() * 0.0007), 0, TAU); c.fill(); }
    }
    c.globalCompositeOperation = 'multiply';
    c.drawImage(pintura, 0, 0);

    const rel = lienzo(W, H), g = rel.getContext('2d');
    g.fillStyle = 'rgb(110,0,255)'; g.fillRect(0, 0, W, H);
    const tinte = (col, modo) => {
      const t = lienzo(W, H), x = t.getContext('2d');
      x.drawImage(pintura, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, W, H);
      g.globalCompositeOperation = modo; g.drawImage(t, 0, 0); g.globalCompositeOperation = 'source-over';
    };
    if (torno) for (let y = 0; y < H; y += Math.max(2, H / 260)) { // huellas de los dedos en el torno
      const k = Math.sin(y / H * 95) * 5 + Math.sin(y / H * 41 + 2) * 7 + (r() - 0.5) * 3;
      g.fillStyle = `rgb(${Math.round(110 + k)},0,255)`; g.fillRect(0, y, W, Math.max(2, H / 260) + 1);
    }
    tinte('#00ff00', 'lighter');
    if (marcarBarro) { g.globalCompositeOperation = 'multiply'; g.fillStyle = '#ffff00'; marcarBarro(g, W, H, r); }
    return { color, relieve: rel };
  }

  const API = {
    PALETAS, BLANCO, azar, suavizar, Pincel, Cilindrica, ZONAS, lienzo,

    /* Textura que envuelve una pieza torneada. */
    texturaCuerpo({ forma, diseno, paleta, nombre = '', largo, radio, ancho = 2048 }) {
      let rm = 0; for (let i = 0; i < 20; i++) rm = Math.max(rm, radio(i / 19));
      const W = ancho, H = Math.min(ancho, Math.round(W * largo / (TAU * rm)));
      const cv = lienzo(W, H), ctx = cv.getContext('2d');
      const p = new Pincel(ctx, PALETAS[paleta], 11), sup = new Cilindrica(ctx, W, H, largo, radio);
      pintarCuerpo(p, sup, forma, diseno, nombre);
      const pie = ZONAS[forma].pie;
      return componer(cv, 5, (g, w, h, r) => { // el pie queda sin esmalte
        g.beginPath(); g.moveTo(0, h);
        const f = r() * 6;
        for (let i = 0; i <= 60; i++) { const a = i / 60 * TAU; g.lineTo(i / 60 * w, h * (1 - pie * (0.82 + 0.1 * Math.sin(a * 3 + f) + 0.07 * Math.sin(a * 7)))); }
        g.lineTo(w, h); g.fill();
      }, true);
    },

    texturaTapa({ diseno, paleta, ancho = 1024 }) {
      const cv = lienzo(ancho, ancho), ctx = cv.getContext('2d'), p = new Pincel(ctx, PALETAS[paleta], 23);
      ctx.translate(ancho / 2, ancho / 2); ctx.scale(ancho / 2, ancho / 2);
      const aro = (r, g, col) => { const d = new Path2D(); d.arc(0, 0, r, 0, TAU); p.linea(d, g, col); };
      aro(0.93, 0.07, p.p.medio); aro(0.87, 0.016, p.p.fino);
      const n = diseno === 'plumas' ? 12 : 9;
      for (let i = 0; i < n; i++) p.en(0, 0, i * TAU / n, 1, () => p.en(0, -0.67, 0, 1, () => i % 3 && diseno !== 'plumas' ? p.flor(0.14, 7) : p.rombo(0.4, 0.3)));
      aro(0.49, 0.04, p.p.medio); aro(0.455, 0.013, p.p.fino);
      aro(0.34, 0.09, p.p.a1);
      for (let i = 0; i < 8; i++) p.en(0, 0, i * TAU / 8, 1, () => p.trazo([[0, -0.02], [0, -0.24]], 0.07, p.p.medio, { entra: 0.2, sale: 0.5 }));
      p.punto(0, 0, 0.06, p.p.a1);
      return componer(cv, 9, null, true, false);
    },

    texturaDisco({ diseno, paleta, nombre = '', radio, ancho = 2048, soloFondo = false, vacio = false }) {
      const cv = lienzo(ancho, ancho), ctx = cv.getContext('2d');
      ctx.translate(ancho / 2, ancho / 2); ctx.scale(ancho / 2 / radio, ancho / 2 / radio);
      if (!vacio) pintarDisco(new Pincel(ctx, PALETAS[paleta], 31), radio, diseno, nombre, soloFondo);
      return componer(cv, 13, null, false);
    },

    texturaReverso({ paleta, ancho = 1024 }) { // comas sueltas por detrás del plato, como se acostumbra
      const cv = lienzo(ancho, ancho), ctx = cv.getContext('2d'), p = new Pincel(ctx, PALETAS[paleta], 3);
      ctx.translate(ancho / 2, ancho / 2); ctx.scale(ancho / 2, ancho / 2);
      for (let i = 0; i < 10; i++) p.en(0, 0, i * TAU / 10, 1, () => { p.coma(-0.1, -0.78, 0.2, 0.24, 0.06); p.triada(0.22, -0.76, 1.2); });
      return componer(cv, 13, null, false);
    },

    texturaAsa({ paleta, ancho = 512 }) {
      const cv = lienzo(ancho, ancho / 2), ctx = cv.getContext('2d'), p = new Pincel(ctx, PALETAS[paleta], 17);
      ctx.scale(ancho / 2, ancho / 2); // 2 de largo × 1 de vuelta
      for (let i = 0; i < 11; i++) p.trazo([[0.16 + i * 0.168, 0.22], [0.13 + i * 0.168, 0.5], [0.16 + i * 0.168, 0.78]], 0.07 - Math.abs(i - 5) * 0.004, p.p.medio);
      return componer(cv, 19, null, false);
    },

    texturaAzulejo({ diseno, paleta, nombre = '', ancho = 1024 }) {
      const cv = lienzo(ancho, ancho), ctx = cv.getContext('2d');
      ctx.translate(ancho / 2, ancho / 2); ctx.scale(ancho, ancho);
      pintarAzulejo(new Pincel(ctx, PALETAS[paleta], 41), diseno, nombre);
      return componer(cv, 29, null, true, false);
    },

    /* Azulejo plano para usar como fondo en CSS (cenefas). */
    azulejoPlano(opciones) { return API.texturaAzulejo(opciones).color; }
  };

  window.Pincel = API;
})();
