/* ==========================================================================
   escenas.js — Luces, cámaras y las cuatro vistas 3D del sitio.

   Solo hay UN contexto WebGL para toda la página. Cada vista dibuja ahí y
   copia el resultado a su propio canvas 2D. Así un celular modesto no tiene
   que cargar con varias tarjetas de video virtuales a la vez.
   Además, nada se redibuja si no cambió: la batería lo agradece.
   ========================================================================== */
(function () {
  'use strict';
  if (!window.Piezas) { window.Escenas = { disponible: () => false }; return; }

  const { Pieza, alcatraz, tallo, muestrear, alisar, PERFILES } = window.Piezas;
  const P = window.Pincel, TAU = Math.PI * 2;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');
  const movil = Math.min(screen.width, innerWidth) < 760;
  const suave = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
  const entre = (a, b, t) => a + (b - a) * t;
  const rampa = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

  /* ---------- Motor compartido ---------- */
  const motor = { gl: null, escala: 1, vistas: [], pedido: 0, ultimo: 0, lentos: 0 };

  function encender() {
    if (motor.gl) return motor.gl;
    // Mapeo de tono "neutral": conserva el azul cobalto sin volverlo morado.
    THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
      'vec3 CustomToneMapping( vec3 color ) { return color; }',
      `vec3 CustomToneMapping( vec3 color ) {
        color *= toneMappingExposure;
        float x = min(color.r, min(color.g, color.b)), o = x < .08 ? x - 6.25 * x * x : .04;
        color -= o; float p = max(color.r, max(color.g, color.b));
        if (p < .76) return color;
        float d = .24, np = 1. - d * d / (p + d - .76); color *= np / p;
        return mix(color, vec3(np), 1. - 1. / (.15 * (p - np) + 1.));
      }`);
    const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    gl.setPixelRatio(1);
    gl.toneMapping = THREE.CustomToneMapping;
    gl.toneMappingExposure = 0.86;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    gl.setClearColor(0, 0);
    gl.domElement.addEventListener('webglcontextrestored', () => motor.vistas.forEach(v => v.cambiar()));
    motor.gl = gl;
    motor.tam = [0, 0];
    return gl;
  }

  function latido(t) {
    motor.pedido = 0;
    const dt = Math.min(0.1, (t - motor.ultimo) / 1000 || 0.016);
    if (motor.ultimo && t - motor.ultimo < 400) { // si el equipo va lento, bajamos resolución
      motor.lentos = t - motor.ultimo > 48 ? motor.lentos + 1 : Math.max(0, motor.lentos - 1);
      if (motor.lentos > 10 && motor.escala > 0.55) { motor.escala *= 0.8; motor.lentos = 0; motor.vistas.forEach(v => v.medir()); }
    }
    motor.ultimo = t;
    let sigue = false, preparo = false;
    for (const v of motor.vistas) {
      if (!v.visible) continue;
      if (v.paso && v.paso(dt)) { v.sucia = true; sigue = true; }
      if (!v.sucia) continue;
      if (v.pesada && !v.armada) { // pintar una pieza cuesta: máximo una por cuadro
        if (preparo) { sigue = true; continue; }
        preparo = v.armada = true;
      }
      v.dibujar();
    }
    if (sigue) pedir(); else motor.ultimo = 0;
  }
  function pedir() { if (!motor.pedido) motor.pedido = requestAnimationFrame(latido); }

  class Vista {
    constructor(canvas, { escena, camara, encuadrar, paso, antes, topePixeles = 2 }) {
      Object.assign(this, { canvas, escena, camara, encuadrar, paso, antes, topePixeles });
      this.ctx = canvas.getContext('2d');
      this.sucia = true;
      this.visible = false;
      new ResizeObserver(() => this.medir()).observe(canvas);
      new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (this.visible) pedir(); }, { rootMargin: '120px' }).observe(canvas);
      motor.vistas.push(this);
    }
    medir() {
      const r = this.canvas.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, this.topePixeles) * motor.escala;
      const w = Math.max(2, Math.round(r.width * k)), h = Math.max(2, Math.round(r.height * k));
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
      this.encuadrar(this.camara, r.width / r.height || 1);
      this.camara.updateMatrixWorld();
      this.cambiar();
    }
    cambiar() { this.sucia = true; if (this.visible) pedir(); }
    dibujar() {
      const gl = encender(), w = this.canvas.width, h = this.canvas.height;
      if (w < 3) return;
      if (w > motor.tam[0] || h > motor.tam[1]) { motor.tam = [Math.max(w, motor.tam[0]), Math.max(h, motor.tam[1])]; gl.setSize(motor.tam[0], motor.tam[1], false); }
      if (this.antes) this.antes();
      const y = 0;
      gl.setViewport(0, y, w, h); gl.setScissor(0, y, w, h); gl.setScissorTest(true);
      gl.clear();
      gl.render(this.escena, this.camara);
      this.ctx.clearRect(0, 0, w, h);
      this.ctx.drawImage(gl.domElement, 0, motor.tam[1] - h, w, h, 0, 0, w, h);
      this.sucia = false;
      this.canvas.dataset.lista = '1';
    }
  }

  /* Cuarto virtual que solo se ve reflejado en el esmalte: ventana con
     travesaños, pared, piso y techo. De ahí sale el brillo realista. */
  function entorno({ pared, piso, techo, ventana = 46 }) {
    const gl = encender(), s = new THREE.Scene();
    const plano = (col, w, h, pos, mira) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...col), side: THREE.DoubleSide }));
      m.position.set(...pos); m.lookAt(...(mira || [0, 0, 0])); s.add(m);
    };
    const cuarto = new THREE.Mesh(new THREE.BoxGeometry(20, 14, 20), [pared, pared, techo, piso, pared, pared].map(c => new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.BackSide })));
    s.add(cuarto);
    const v = ventana;
    for (const x of [-0.95, 0.95]) for (const y of [-1.75, 0, 1.75]) { // seis vidrios
      const g = new THREE.Group(); s.add(g);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v * 0.97, v * 0.9), side: THREE.DoubleSide }));
      g.position.set(-6.6, 4.6, 6.4); g.lookAt(0, 0, 0); m.position.set(x, y, 0); g.add(m);
    }
    plano([1.5, 1.5, 1.6], 5, 8, [9, 2, 3]);     // rebote lateral
    plano([0.9, 0.9, 1], 10, 3, [0, 6.5, -4]);   // luz alta de atrás
    const pm = new THREE.PMREMGenerator(gl), t = pm.fromScene(s, 0.012).texture;
    pm.dispose();
    return t;
  }

  function sol(escena, { pos, fuerza, color = 0xfff1da, area, mapa = 2048, radio = 4, centro = [0, 0, 0] }) {
    const l = new THREE.DirectionalLight(color, fuerza);
    l.position.set(...pos); l.target.position.set(...centro);
    l.castShadow = true;
    Object.assign(l.shadow.camera, { left: -area, right: area, top: area, bottom: -area, near: 1, far: 60 });
    l.shadow.mapSize.set(mapa, mapa);
    l.shadow.radius = radio; l.shadow.bias = -0.0006; l.shadow.normalBias = 0.025;
    escena.add(l, l.target);
    return l;
  }

  /* Sombra suave donde la pieza toca la mesa. */
  let texContacto;
  function contacto(radio, fuerza = 0.6, color = '#050a24') {
    if (!texContacto) {
      const c = P.lienzo(128, 128), x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.82)'); g.addColorStop(0.72, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      texContacto = new THREE.CanvasTexture(c);
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(radio * 3.1, radio * 3.1), new THREE.MeshBasicMaterial({ map: texContacto, color, transparent: true, opacity: fuerza, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.006; m.renderOrder = 1;
    return m;
  }

  function pisoDeSombra(fuerza = 0.28, color = 0x0a1440) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: fuerza, color }));
    m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
    return m;
  }

  /* Arrastrar para girar, con inercia. En celular, deslizar hacia arriba sigue
     moviendo la página: solo el gesto horizontal gira la pieza. */
  function girable(canvas, vista, elegir) {
    let activa = null, x0 = 0, vel = 0, mueve = false;
    canvas.style.touchAction = 'pan-y';
    canvas.addEventListener('pointerdown', e => { activa = elegir(e); if (!activa) return; x0 = e.clientX; vel = 0; mueve = true; canvas.setPointerCapture(e.pointerId); canvas.classList.add('agarrada'); });
    canvas.addEventListener('pointermove', e => {
      if (!mueve) { if (e.pointerType === 'mouse') canvas.style.cursor = elegir(e) ? 'grab' : ''; return; }
      const d = (e.clientX - x0) * 0.011; x0 = e.clientX; vel = d; activa.rotation.y += d; activa.userData.tocada = true; vista.cambiar();
    });
    const fin = () => { mueve = false; canvas.classList.remove('agarrada'); vista.cambiar(); };
    canvas.addEventListener('pointerup', fin); canvas.addEventListener('pointercancel', fin);
    return dt => { // inercia
      if (mueve || !activa || Math.abs(vel) < 0.0006) return false;
      vel *= Math.pow(0.03, dt); activa.rotation.y += vel; return true;
    };
  }

  const turno = (fn, ms = 0) => new Promise(r => setTimeout(() => r(fn && fn()), ms));
  const calidad = movil ? 1024 : 2048;

  /* ==========================================================================
     1. Portada: repisa de un patio poblano con sol de ventana
     ========================================================================== */
  function portada(canvas) {
    const escena = new THREE.Scene(), camara = new THREE.PerspectiveCamera(24, 1, 1, 80);
    escena.environment = entorno({ pared: [0.13, 0.2, 0.46], piso: [0.14, 0.2, 0.42], techo: [0.5, 0.53, 0.6], ventana: 60 });

    // muro encalado: color parejo, textura de brocha
    const cal = P.lienzo(1024, 1024), x = cal.getContext('2d'), r = P.azar(4);
    x.fillStyle = '#808080'; x.fillRect(0, 0, 1024, 1024);
    x.filter = 'blur(3px)';
    for (let i = 0; i < 900; i++) { // brochazos; se repiten en las orillas para que el patrón no muestre costura
      const g = r() > 0.5 ? 255 : 0, a = r() * 1024, b = r() * 1024, t = (r() - 0.5) * 1.4 + (r() > 0.5 ? 0 : 1.5), l = 30 + r() * 110;
      x.strokeStyle = `rgba(${g},${g},${g},${0.03 + r() * 0.06})`; x.lineWidth = 3 + r() * 18;
      const dx = Math.cos(t) * l, dy = Math.sin(t) * l;
      for (const u of [0, -1024]) for (const v of [0, -1024]) { if ((u && a < 830) || (v && b < 830)) continue; x.beginPath(); x.moveTo(a + u, b + v); x.quadraticCurveTo(a + u + dx / 2 + 10, b + v + dy / 2, a + u + dx, b + v + dy); x.stroke(); }
      if (b < 160 && dy < 0) { x.beginPath(); x.moveTo(a, b + 1024); x.quadraticCurveTo(a + dx / 2 + 10, b + 1024 + dy / 2, a + dx, b + 1024 + dy); x.stroke(); }
    }
    const bache = new THREE.CanvasTexture(cal); bache.wrapS = bache.wrapT = THREE.RepeatWrapping; bache.repeat.set(7, 4); bache.anisotropy = 4;
    const azul = new THREE.MeshStandardMaterial({ color: 0x284db6, roughness: 0.92, bumpMap: bache, bumpScale: 2.4, envMapIntensity: 0.75 });
    const muro = new THREE.Mesh(new THREE.PlaneGeometry(56, 32), azul);
    muro.position.set(0, 12, -2); muro.receiveShadow = true; escena.add(muro);

    const losa = new THREE.Shape(); // repisa con la arista redondeada por el uso
    losa.moveTo(-2.05, 0); losa.lineTo(1.86, 0); losa.quadraticCurveTo(2, 0, 2, -0.14); losa.lineTo(2, -3); losa.lineTo(-2.05, -3);
    const gl = new THREE.ExtrudeGeometry(losa, { depth: 56, bevelEnabled: false, curveSegments: 8 });
    const matRepisa = azul.clone(); matRepisa.bumpMap = bache.clone(); matRepisa.bumpMap.repeat.set(0.12, 0.12); matRepisa.roughness = 0.75;
    const repisa = new THREE.Mesh(gl, matRepisa);
    repisa.rotation.y = -Math.PI / 2; repisa.position.x = 28; repisa.receiveShadow = true; repisa.castShadow = true; escena.add(repisa);

    // cenefa de azulejo al frente: cada losa con su pequeña imperfección
    const { modelarAzulejo, materialLoza, terminada, vestir } = window.Piezas;
    const matAz = materialLoza(terminada(), { alto: 1 });
    const N = 52, L = 0.9, cenefa = new THREE.InstancedMesh(modelarAzulejo(L * 0.975, 0.09), matAz, N), o = new THREE.Object3D();
    for (let i = 0; i < N; i++) {
      o.position.set((i - N / 2) * L, -0.72, 2.03 + r() * 0.012); o.rotation.set((r() - 0.5) * 0.022, (r() - 0.5) * 0.026, (r() - 0.5) * 0.012 + Math.floor(r() * 4) * Math.PI / 2); o.updateMatrix();
      cenefa.setMatrixAt(i, o.matrix); const k = 0.93 + r() * 0.07; cenefa.setColorAt(i, new THREE.Color(k, k, k * (0.97 + r() * 0.03)));
    }
    cenefa.receiveShadow = true; escena.add(cenefa);
    const junta = new THREE.Mesh(new THREE.PlaneGeometry(56, 0.96), new THREE.MeshStandardMaterial({ color: 0xcfc7b4, roughness: 1 }));
    junta.position.set(0, -0.72, 2.006); junta.receiveShadow = true; escena.add(junta);
    vestir(cenefa, P.texturaAzulejo({ diseno: 'estrella', paleta: 'azulamarillo', ancho: 512 }));

    // ventana con arco y follaje: no se ve, solo proyecta su sombra
    const luz = sol(escena, { pos: [-13, 12.5, 17], fuerza: 2.35, area: 15, mapa: movil ? 2048 : 4096, radio: 5, centro: [2.2, 1, -1] });
    luz.shadow.autoUpdate = false; // la sombra del muro casi nunca cambia; ver 'antes' más abajo
    const marco = new THREE.Shape();
    marco.moveTo(-30, -30); marco.lineTo(30, -30); marco.lineTo(30, 30); marco.lineTo(-30, 30); marco.closePath();
    const vano = new THREE.Path(); vano.moveTo(-3.4, -5.4); vano.lineTo(3.4, -5.4); vano.lineTo(3.4, 2.1); vano.absarc(0, 2.1, 3.4, 0, Math.PI, false); vano.closePath();
    marco.holes.push(vano);
    const oculto = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    const ventana = new THREE.Group();
    const pared = new THREE.Mesh(new THREE.ShapeGeometry(marco, 32), oculto); ventana.add(pared);
    for (const [w, h, px, py] of [[0.2, 12, 0, 0], [7, 0.17, 0, -3], [7, 0.17, 0, -0.5], [7, 0.22, 0, 2.1]]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), oculto); b.position.set(px, py, 0.01); ventana.add(b); }
    for (let i = 0; i < 46; i++) { // bugambilia que se asoma por la esquina
      const s = new THREE.Shape(), k = 0.28 + r() * 0.3; s.moveTo(0, 0); s.quadraticCurveTo(k * 0.7, k * 0.6, 0, k * 1.9); s.quadraticCurveTo(-k * 0.7, k * 0.6, 0, 0);
      const h = new THREE.Mesh(new THREE.ShapeGeometry(s, 5), oculto), a = r(); h.position.set(3.9 - a * 3.3 * r() - r() * 0.5, 5.3 - r() * 3.4 * (1 - a * 0.7), 0.3 + r() * 1.5); h.rotation.z = r() * TAU; ventana.add(h);
    }
    ventana.traverse(m => { m.castShadow = true; m.frustumCulled = false; });
    ventana.position.copy(luz.position).lerp(luz.target.position, 0.22); ventana.lookAt(luz.position); escena.add(ventana);

    // piezas
    const nueva = () => ({ esmalte: { value: 0 }, pintura: { value: 0 }, brillo: { value: 0 }, humedo: { value: 0 }, calor: { value: 0 }, base: { value: 0 } });
    const lista = [
      { forma: 'tibor',   x: 2.95, z: -0.35, y: 0.0,  diseno: 'garzas',   paleta: 'azul' },
      { forma: 'florero', x: 0.72, z: -0.7,  y: 0.35, diseno: 'flores',   paleta: 'policromo' },
      { forma: 'plato',   x: 5.35, z: -0.85, y: -0.16, diseno: 'flores',  paleta: 'azulamarillo', e: 0.94 },
      { forma: 'tazon',   x: 1.55, z: 1.0,   y: 0.5,  diseno: 'estrella', paleta: 'azulamarillo', e: 1.05 },
      { forma: 'taza',    x: 4.62, z: 0.95,  y: 0.55, diseno: 'plumas',   paleta: 'azul', e: 1.12 }
    ];
    for (const d of lista) {
      const p = d.pieza = new Pieza(d.forma, { estado: nueva(), detalle: movil ? 88 : 128 });
      d.frente = (d.forma === 'plato' ? 0 : Math.PI) + d.y;
      p.position.set(d.x, 0, d.z); p.scale.setScalar(d.e || 1); p.rotation.y = d.frente; p.userData.d = d;
      escena.add(p);
      const c = contacto(d.forma === 'plato' ? 0.75 : PERFILES[d.forma].afuera[0][0] * (d.e || 1), 0.75); c.position.set(d.x, 0.006, d.z); escena.add(c);
    }
    const flores = new THREE.Group(); // alcatraces en el florero
    [[[0, 2.2, 0], [-0.05, 3.0, 0.02], [-0.5, 3.62, 0.16]], [[0.03, 2.2, 0], [0.1, 3.0, 0.02], [0.36, 3.36, 0.22]], [[0, 2.2, 0], [0.0, 3.1, -0.06], [-0.02, 3.72, -0.12]]].forEach((c, i) => {
      const t = tallo(c), f = alcatraz(), { p, t: dir } = t.userData.punta;
      f.position.copy(p); f.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); f.rotateY(Math.PI + [0.75, -0.7, 0.2][i]); f.scale.setScalar([0.84, 0.7, 0.92][i]);
      flores.add(t, f);
    });
    flores.position.set(0.72, 0, -0.7); escena.add(flores);

    // dos azulejos recargados, uno sobre otro
    for (const [diseno, paleta, x, z, ry, rz, inc] of [['estrella', 'azulamarillo', 6.62, 0.42, -0.5, 0.05, -0.2], ['garzas', 'azul', 6.2, 0.95, -0.28, -0.03, -0.3]]) {
      const az = new Pieza('azulejo').pintar({ diseno, paleta, ancho: 1024 });
      az.scale.setScalar(0.94); az.position.set(x, 0.02, z); az.rotation.set(inc, ry, rz, 'YXZ'); escena.add(az);
      const s = contacto(0.42, 0.55); s.position.set(x, 0.006, z); escena.add(s);
    }

    let reloj = -1;
    const rayo = new THREE.Raycaster(), raton = new THREE.Vector2();
    const elegir = e => {
      const b = canvas.getBoundingClientRect(); raton.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2);
      rayo.setFromCamera(raton, camara);
      const h = rayo.intersectObjects(lista.map(d => d.pieza), true)[0]; let n = h && h.object;
      while (n && !n.userData.d) n = n.parent;
      return n || null;
    };
    const vista = new Vista(canvas, {
      escena, camara, topePixeles: movil ? 1.75 : 2,
      antes() { if (reloj < 0 || !luz.shadow.map) luz.shadow.needsUpdate = true; },
      encuadrar(c, a) {
        const ancha = a > 1.12; // en pantalla ancha el texto va a la izquierda; en angosta, arriba
        const W = ancha ? Math.max(12.5, 6.75 * a) : Math.max(6.9, 10.4 * a), H = W / a;
        c.aspect = a; c.position.set(ancha ? 3.45 - 0.195 * W : 3.4, 2.9, H / 2 / Math.tan(12 * Math.PI / 180)); c.rotation.set(-0.045, 0, 0);
        c.updateProjectionMatrix(); c.updateMatrixWorld();
        const abajo = new THREE.Vector3(c.position.x, -1.16, 2.05).project(c); // el borde inferior siempre cae bajo la cenefa
        c.projectionMatrix.elements[9] += abajo.y + 1;
        c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      },
      paso(dt) {
        let vivo = inercia(dt);
        if (reloj >= 0) {
          reloj += dt; vivo = true; let fin = true;
          lista.forEach((d, i) => {
            const t = reloj - i * 0.28, e = d.pieza.estado;
            e.esmalte.value = suave(rampa(t, 0.1, 1.0)); e.pintura.value = rampa(t, 0.95, 2.7); e.brillo.value = suave(rampa(t, 2.5, 3.2));
            if (!d.pieza.userData.tocada) d.pieza.rotation.y = d.frente - (1 - suave(rampa(t, 0.1, 3.1))) * (d.forma === 'plato' ? 0 : 2.4);
            if (t < 3.3) fin = false;
          });
          if (fin) reloj = -1;
        }
        return vivo;
      }
    });
    const inercia = girable(canvas, vista, elegir);

    (async () => { // se pintan una por una para no congelar la página
      for (const d of lista) await turno(() => d.pieza.pintar({ ...d, ancho: d.forma === 'tibor' || d.forma === 'plato' ? calidad : calidad / 2 }));
      if (quieto.matches) { lista.forEach(d => { const e = d.pieza.estado; e.esmalte.value = e.pintura.value = e.brillo.value = 1; }); vista.cambiar(); }
      else { reloj = 0; vista.cambiar(); }
      vista.lista = true;
    })();
    vista.terminar = () => { reloj = -1; lista.forEach(d => { const e = d.pieza.estado; e.esmalte.value = e.pintura.value = e.brillo.value = 1; d.pieza.rotation.y = d.frente; }); vista.cambiar(); };
    return vista;
  }

  /* ==========================================================================
     2. Estudio: fondo transparente para catálogo y personalizador
     ========================================================================== */
  function escenaEstudio({ fuerza = 0.2, piso = [0.5, 0.49, 0.47], pared = [0.36, 0.36, 0.37] } = {}) {
    const escena = new THREE.Scene();
    escena.environment = entorno({ pared, piso, techo: [0.8, 0.8, 0.8], ventana: 44 });
    sol(escena, { pos: [-2.9, 11, 6.8], fuerza: 1.3, area: 5.5, mapa: 1024, radio: 7, centro: [0, 1, 0] });
    escena.add(pisoDeSombra(fuerza));
    return escena;
  }

  /* Acomoda la cámara para que la pieza quepa con aire, sea alta o ancha. */
  const ANCHOS = { tibor: 2.8, florero: 1.7, taza: 1.35, tazon: 1.75, plato: 3.15, azulejo: 1.2 };
  function encuadrarPieza(c, a, forma, aire = 1.2) {
    const alto = forma === 'plato' ? 3.15 : forma === 'azulejo' ? 1.15 : PERFILES[forma].alto, ancho = ANCHOS[forma];
    const H = Math.max(alto * aire, ancho * aire / a), d = H / 2 / Math.tan(11 * Math.PI / 180), baja = forma === 'taza' || forma === 'tazon' ? 0.3 : 0.16;
    c.fov = 22; c.aspect = a;
    c.position.set(0, alto / 2 + Math.sin(baja) * d, Math.cos(baja) * d);
    c.lookAt(0, alto / 2 - alto * 0.015, 0); c.near = 0.5; c.far = 60;
    c.updateProjectionMatrix();
  }

  let vitrina;
  function tarjeta(canvas, { forma, diseno, paleta }) {
    if (!vitrina) vitrina = { escena: escenaEstudio(), actual: null };
    const marco = new THREE.Group(); marco.visible = false; vitrina.escena.add(marco);
    let pieza = null;
    const frente = (forma === 'plato' || forma === 'azulejo' ? 0 : Math.PI) + (forma === 'taza' ? -0.45 : forma === 'plato' ? -0.22 : forma === 'azulejo' ? -0.3 : 0.2);
    const armar = () => {
      if (pieza) return;
      pieza = new Pieza(forma, { detalle: 88 }).pintar({ diseno, paleta, ancho: 1024 });
      if (forma === 'azulejo') { pieza.rotation.x = -0.12; }
      pieza.rotation.y = frente;
      marco.add(pieza, contacto(forma === 'plato' ? 0.8 : forma === 'azulejo' ? 0.42 : PERFILES[forma].afuera[0][0], 0.4, '#0a1440'));
    };
    const vista = new Vista(canvas, {
      escena: vitrina.escena, camara: new THREE.PerspectiveCamera(22, 1, 0.5, 60),
      encuadrar: (c, a) => encuadrarPieza(c, a, forma, forma === 'taza' || forma === 'tazon' || forma === 'azulejo' ? 1.55 : 1.22),
      antes() { armar(); if (vitrina.actual && vitrina.actual !== marco) vitrina.actual.visible = false; marco.visible = true; vitrina.actual = marco; },
      paso: dt => inercia(dt)
    });
    const inercia = girable(canvas, vista, () => pieza);
    vista.pesada = true;
    return vista;
  }

  /* ==========================================================================
     3. Personalizador: la pieza se vuelve a pintar frente al cliente
     ========================================================================== */
  function personalizador(canvas) {
    const escena = escenaEstudio({ fuerza: 0.24, piso: [0.62, 0.42, 0.1], pared: [0.46, 0.4, 0.27] });
    const torneta = new THREE.Group();
    const madera = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.55 });
    const disco = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.46, 0.14, 72), madera), eje = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.62, 0.2, 40), madera);
    disco.position.y = -0.07; eje.position.y = -0.24; for (const m of [disco, eje]) { m.castShadow = m.receiveShadow = true; torneta.add(m); }
    escena.add(torneta);
    escena.children.find(o => o.material && o.material.isShadowMaterial).position.y = -0.34;
    const sueloC = contacto(1.15, 0.42, '#5a3200'); sueloC.position.y = -0.335; escena.add(sueloC);
    const giro = new THREE.Group(); escena.add(giro);
    const sombraPie = contacto(1, 0.5, '#1d0f05'); escena.add(sombraPie);

    let pieza = null, forma = null, reloj = -1, acerca = 1, turnoActual = 0, anterior = '';
    const vista = new Vista(canvas, {
      escena, camara: new THREE.PerspectiveCamera(22, 1, 0.5, 60),
      encuadrar(c, a) {
        if (!forma) return;
        encuadrarPieza(c, a, forma, (forma === 'taza' || forma === 'tazon' || forma === 'azulejo' ? 1.75 : 1.28) / acerca);
      },
      paso(dt) {
        let vivo = inercia(dt);
        if (reloj >= 0 && pieza) {
          reloj += dt; vivo = true;
          const t = rampa(reloj, 0, 1.5);
          pieza.estado.pintura.value = t;
          const base = pieza.userData.frente;
          if (!giro.userData.tocada) giro.rotation.y = pieza.userData.vuelta ? -(1 - suave(rampa(reloj, 0, 1.75))) * TAU * 0.85 : 0;
          if (reloj > 1.8) reloj = -1;
          pieza.rotation.y = base;
        }
        torneta.rotation.y = giro.rotation.y;
        return vivo;
      }
    });
    const inercia = girable(canvas, vista, () => giro);

    vista.mostrar = async op => {
      const firma = JSON.stringify(op); if (firma === anterior) return; anterior = firma;
      const yo = ++turnoActual;
      if (document.fonts && op.nombre) await document.fonts.load('600 40px "Sansita Swashed"').catch(() => {});
      if (yo !== turnoActual) return;
      if (op.forma !== forma) {
        if (pieza) { giro.remove(pieza); pieza.soltar(); }
        forma = op.forma;
        pieza = new Pieza(forma, { detalle: movil ? 96 : 144 });
        pieza.userData.frente = forma === 'plato' || forma === 'azulejo' ? 0 : Math.PI + (forma === 'taza' ? -0.35 : 0);
        pieza.userData.vuelta = !(forma === 'plato' || forma === 'azulejo');
        pieza.rotation.y = pieza.userData.frente;
        if (forma === 'azulejo') pieza.rotation.x = -0.1;
        giro.add(pieza);
        torneta.scale.set(...({ tibor: [0.82, 1, 0.82], florero: [0.6, 1, 0.6], taza: [0.42, 0.5, 0.42], tazon: [0.5, 0.5, 0.5], plato: [0.85, 1, 0.85], azulejo: [0.5, 0.5, 0.5] })[forma]);
        const k = torneta.scale.y; escena.children.find(o => o.material && o.material.isShadowMaterial).position.y = -0.34 * k; sueloC.position.y = -0.335 * k; sueloC.scale.setScalar(torneta.scale.x);
        sombraPie.scale.setScalar(forma === 'plato' ? 0.75 : forma === 'azulejo' ? 0.4 : PERFILES[forma].afuera[0][0]);
        giro.rotation.y = 0;
      }
      pieza.pintar({ ...op, ancho: calidad });
      giro.userData.tocada = false;
      if (quieto.matches) pieza.estado.pintura.value = 1; else { pieza.estado.pintura.value = 0; reloj = 0; }
      vista.medir();
    };
    vista.girar = d => { giro.userData.tocada = true; giro.rotation.y += d; torneta.rotation.y = giro.rotation.y; vista.cambiar(); };
    vista.zoom = z => { acerca = z; vista.medir(); };
    vista.terminar = () => { reloj = -1; if (pieza) pieza.estado.pintura.value = 1; giro.rotation.y = 0; vista.cambiar(); };
    return vista;
  }

  /* ==========================================================================
     4. El oficio: un bulto de barro que se vuelve florero
     t va de 0 a 5 y lo mueve el scroll.
     ========================================================================== */
  function oficio(canvas) {
    const escena = escenaEstudio({ fuerza: 0.5, piso: [0.1, 0.13, 0.36], pared: [0.2, 0.25, 0.5] });
    const A = [
      { f: [[0.42, 0], [0.8, 0.04], [1.02, 0.28], [1.03, 0.6], [0.86, 0.94], [0.55, 1.12], [0.3, 1.1]], d: [[0.27, 1.08], [0.22, 1.03], [0.17, 0.98], [0.1, 0.95], [0, 0.94]] },
      { f: [[0.46, 0], [0.62, 0.04], [0.63, 0.2], [0.62, 0.9], [0.6, 1.7], [0.59, 2.2], [0.62, 2.38]], d: [[0.6, 2.41], [0.55, 2.37], [0.5, 1.8], [0.51, 0.9], [0.48, 0.42], [0.3, 0.26], [0, 0.24]] },
      { f: PERFILES.florero.afuera, d: PERFILES.florero.adentro }
    ].map(x => ({ f: muestrear(x.f, 110).pts, d: muestrear([x.f[x.f.length - 1], ...x.d], 64).pts }));
    const estado = { esmalte: { value: 0 }, pintura: { value: 0 }, brillo: { value: 0 }, humedo: { value: 1 }, calor: { value: 0 }, base: { value: 0 } };
    const pieza = new Pieza('florero', { estado, detalle: movil ? 72 : 96 });
    const G = movil ? 72 : 96;
    escena.add(pieza);

    const plato = new THREE.Group(), hierro = new THREE.MeshStandardMaterial({ color: 0x6a5f52, roughness: 0.36, metalness: 0.7 });
    const d1 = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.1, 72), hierro); d1.position.y = -0.05;
    const d2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.5, 32), hierro); d2.position.y = -0.34;
    for (const r of [0.75, 1.05, 1.3]) { const a = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 6, 90), new THREE.MeshStandardMaterial({ color: 0x3a352e, roughness: 0.8 })); a.rotation.x = Math.PI / 2; plato.add(a); }
    for (const m of [d1, d2]) { m.castShadow = m.receiveShadow = true; } plato.add(d1, d2); escena.add(plato);
    escena.children.find(o => o.material && o.material.isShadowMaterial).position.y = -0.6;
    const pie = contacto(0.62, 0.65, '#0a0603'); escena.add(pie);

    const brasa = new THREE.PointLight(0xff6a1a, 0, 12); brasa.position.set(0, 1.4, 2.6); escena.add(brasa);
    function moldear(k, bamboleo, fase) { // k: 0 bulto, 1 cilindro, 2 florero
      const a = A[Math.min(1, Math.floor(k))], b = A[Math.min(1, Math.floor(k)) + 1], t = suave(k - Math.min(1, Math.floor(k)));
      for (const [malla, q] of [[pieza.mallas.cuerpo, 'f'], [pieza.mallas.fondo, 'd']]) {
        const pos = malla.geometry.attributes.position, n = a[q].length;
        for (let i = 0; i < n; i++) {
          const r = entre(a[q][i][0], b[q][i][0], t), y = entre(a[q][i][1], b[q][i][1], t);
          for (let j = 0; j <= G; j++) {
            const an = j / G * TAU, rr = r * (1 + 0.003 * Math.sin(an * 2 + y)), w = bamboleo * y;
            pos.setXYZ(i * (G + 1) + j, Math.sin(an) * rr + w * Math.sin(fase), y, Math.cos(an) * rr + w * Math.cos(fase));
          }
        }
        pos.needsUpdate = true; alisar(malla.geometry); malla.geometry.computeBoundingSphere();
      }
    }

    let meta = 0, t = -1, giro = Math.PI, formaK = -1;
    const aplicar = dt => {
      const k = rampa(t, 0, 0.35) + rampa(t, 0.35, 0.95);
      const torno = rampa(t, 0.02, 0.15) * (1 - rampa(t, 0.95, 1.15)), pinta = rampa(t, 3.1, 3.3) * (1 - rampa(t, 3.9, 4.05));
      if (Math.abs(k - formaK) > 0.0004 || (torno > 0 && k < 2)) { formaK = k; moldear(k, 0.014 * torno * (1 - rampa(t, 0.6, 0.95)), giro * 1.0); }
      estado.humedo.value = 1 - suave(rampa(t, 1.15, 1.75));
      const h1 = rampa(t, 1.3, 1.65) * (1 - rampa(t, 1.75, 2.0)), h2 = rampa(t, 4.1, 4.45) * (1 - rampa(t, 4.6, 4.95));
      const calor = suave(Math.max(h1, h2));
      estado.calor.value = calor * 0.95; brasa.intensity = calor * 26; canvas.parentElement.style.setProperty('--calor', calor.toFixed(3)); // el resplandor es CSS
      estado.esmalte.value = suave(rampa(t, 2.15, 2.9));
      estado.pintura.value = rampa(t, 3.05, 3.95);
      estado.brillo.value = suave(rampa(t, 4.45, 4.85));
      const vel = torno * 7 + pinta * 0.5;
      if (vel) giro += vel * dt; else { const f = Math.PI + Math.round((giro - Math.PI) / TAU) * TAU; giro += (f - giro) * Math.min(1, dt * 3.5); }
      pieza.rotation.y = giro; plato.rotation.y = giro;
      const fijo = Math.abs(((giro - Math.PI) % TAU)) < 0.002 || Math.abs(Math.abs((giro - Math.PI) % TAU) - TAU) < 0.002;
      return (vel > 0.01 && !quieto.matches) || !fijo;
    };
    const vista = new Vista(canvas, {
      escena, camara: new THREE.PerspectiveCamera(22, 1, 0.5, 60),
      encuadrar(c, a) { const H = Math.max(5, 3.7 / a), d = H / 2 / Math.tan(11 * Math.PI / 180); c.aspect = a; c.position.set(0, 1.22 + Math.sin(0.2) * d, Math.cos(0.2) * d); c.lookAt(0, 1.22, 0); c.updateProjectionMatrix(); },
      paso(dt) {
        const antes = t;
        t = t < 0 || quieto.matches ? meta : t + (meta - t) * Math.min(1, dt * 4.2);
        if (Math.abs(meta - t) < 0.0015) t = meta;
        const sigue = aplicar(quieto.matches ? 1 : dt);
        return t !== antes || (sigue && !quieto.matches);
      }
    });
    turno(() => { pieza.pintar({ diseno: 'garzas', paleta: 'azulamarillo', ancho: movil ? 1024 : 2048 }); vista.cambiar(); }, 900);
    vista.ir = v => { meta = Math.min(5, Math.max(0, v)); vista.cambiar(); };
    vista.saltar = v => { meta = t = v; giro = Math.PI; aplicar(0.0001); vista.cambiar(); };
    return vista;
  }

  window.Escenas = { portada, tarjeta, personalizador, oficio, motor, disponible() { try { return !!encender(); } catch (e) { return false; } } };
})();
