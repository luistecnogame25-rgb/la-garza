/* ==========================================================================
   piezas.js — Modela las piezas en 3D con Three.js.

   Cada pieza nace de un perfil (la silueta cortada a la mitad) que se hace
   girar, igual que en el torno. No se descarga ningún modelo: todo son puntos
   [radio, altura] en decímetros.
   ========================================================================== */
(function () {
  'use strict';
  if (!window.THREE) return; // sin la librería 3D, la página usa dibujos planos (ver tienda.js)

  const TAU = Math.PI * 2;
  const P = window.Pincel;

  /* ---------- Perfiles: [radio, altura]. 'afuera' va del pie al labio. ---------- */
  const PERFILES = {
    tibor: {
      afuera: [[0.80, 0], [0.84, 0.05], [0.83, 0.16], [0.86, 0.36], [1.0, 0.8], [1.2, 1.35], [1.36, 1.95], [1.38, 2.4], [1.24, 2.85], [0.98, 3.12], [0.78, 3.24], [0.7, 3.36], [0.69, 3.55], [0.72, 3.68], [0.76, 3.74]],
      adentro: [[0.73, 3.78], [0.67, 3.74], [0.62, 3.5], [0.64, 3.3], [0.9, 3.05], [1.2, 2.7], [1.28, 2.2], [1.1, 1.3], [0.8, 0.5], [0.4, 0.26], [0, 0.24]],
      alto: 4.62
    },
    florero: {
      afuera: [[0.46, 0], [0.5, 0.04], [0.49, 0.12], [0.52, 0.3], [0.66, 0.66], [0.8, 1.08], [0.8, 1.42], [0.64, 1.78], [0.4, 2.08], [0.3, 2.34], [0.3, 2.62], [0.36, 2.84], [0.5, 3.02]],
      adentro: [[0.5, 3.06], [0.45, 3.03], [0.31, 2.83], [0.24, 2.6], [0.24, 2.34], [0.35, 2.08], [0.58, 1.74], [0.72, 1.4], [0.7, 1.06], [0.5, 0.5], [0.3, 0.26], [0, 0.22]],
      alto: 3.06
    },
    taza: {
      afuera: [[0.31, 0], [0.335, 0.025], [0.33, 0.075], [0.38, 0.13], [0.43, 0.24], [0.45, 0.42], [0.45, 0.62], [0.45, 0.8], [0.465, 0.93]],
      adentro: [[0.455, 0.955], [0.435, 0.94], [0.415, 0.8], [0.415, 0.6], [0.41, 0.4], [0.37, 0.22], [0.26, 0.14], [0, 0.12]],
      alto: 0.96
    },
    tazon: {
      afuera: [[0.36, 0], [0.39, 0.03], [0.38, 0.09], [0.48, 0.15], [0.66, 0.3], [0.78, 0.5], [0.83, 0.68], [0.86, 0.78]],
      adentro: [[0.85, 0.81], [0.825, 0.79], [0.79, 0.67], [0.735, 0.5], [0.61, 0.32], [0.4, 0.2], [0.2, 0.165], [0, 0.16]],
      alto: 0.81
    },
    plato: {
      cara: [[0, 0.075], [0.4, 0.078], [0.75, 0.085], [0.9, 0.12], [1.0, 0.19], [1.12, 0.235], [1.35, 0.29], [1.5, 0.335], [1.54, 0.335]],
      reverso: [[1.54, 0.335], [1.555, 0.31], [1.52, 0.285], [1.34, 0.235], [1.1, 0.17], [0.96, 0.08], [0.9, 0.0], [0.84, 0.0], [0.82, 0.03], [0.5, 0.035], [0, 0.035]],
      alto: 0.335
    },
    tapa: {
      afuera: [[0.9, 0], [0.925, 0.03], [0.915, 0.075], [0.84, 0.14], [0.66, 0.27], [0.42, 0.37], [0.2, 0.43], [0.135, 0.48], [0.13, 0.54], [0.185, 0.6], [0.215, 0.68], [0.18, 0.78], [0.08, 0.84], [0, 0.85]]
    }
  };

  /* Reparte n puntos a la misma distancia sobre el perfil ya suavizado. */
  function muestrear(puntos, n) {
    const c = P.suavizar(puntos, 14), d = [0];
    for (let i = 1; i < c.length; i++) d.push(d[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]));
    const largo = d[d.length - 1], r = [];
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = largo * i / (n - 1);
      while (j < d.length - 2 && d[j + 1] < s) j++;
      const t = (s - d[j]) / (d[j + 1] - d[j] || 1);
      r.push([Math.max(0, c[j][0] + (c[j + 1][0] - c[j][0]) * t), c[j][1] + (c[j + 1][1] - c[j][1]) * t]);
    }
    return { pts: r, largo };
  }

  /* Gira un perfil y arma la malla. uv: 'vuelta' envuelve, 'disco' proyecta en redondo. */
  function tornear({ pts, largo }, { uv = 'vuelta', giros = 120, sombra = () => 1, pulso = 1 } = {}) {
    const n = pts.length, pos = [], uvs = [], idx = [], giro = [], luz = [];
    for (let i = 0; i < n; i++) for (let j = 0; j <= giros; j++) {
      const u = j / giros, a = u * TAU, [r0, y] = pts[i], s = i / (n - 1);
      const r = r0 * (1 + pulso * (0.0028 * Math.sin(a * 2 + y) + 0.0016 * Math.sin(a * 3 + y * 2.2 + 1))); // pulso de la mano
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
      if (uv === 'vuelta') uvs.push(u, s);
      else { const q = (uv === 'disco' ? s : 1 - s) * 0.5; uvs.push(0.5 + Math.sin(a) * q, 0.5 - Math.cos(a) * q); }
      giro.push(u); luz.push(sombra(s, y));
    }
    const f = giros + 1;
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < giros; j++) {
      const a = i * f + j, b = a + 1, c = a + f, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute('aGiro', new THREE.Float32BufferAttribute(giro, 1));
    g.setAttribute('aLuz', new THREE.Float32BufferAttribute(luz, 1));
    g.setIndex(idx);
    g.userData = { n, giros, largo, pts };
    alisar(g);
    return g;
  }

  /* Normales suaves, cosiendo la primera y la última columna. */
  function alisar(g) {
    g.computeVertexNormals();
    const { n, giros } = g.userData, N = g.attributes.normal, f = giros + 1, v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = i * f, b = a + giros;
      v.fromBufferAttribute(N, a).add(w.fromBufferAttribute(N, b)).normalize();
      N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
    }
    N.needsUpdate = true;
  }

  /* Asa: una tira de barro que se adelgaza al centro y se ensancha donde se pega. */
  function modelarAsa(puntos, ancho, grueso) {
    const curva = new THREE.CatmullRomCurve3(puntos.map(p => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal');
    const N = 56, M = 22, pos = [], uv = [], idx = [], giro = [], luz = [], z = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i <= N; i++) {
      const t = i / N, c = curva.getPointAt(t), tg = curva.getTangentAt(t), nor = new THREE.Vector3().crossVectors(z, tg).normalize();
      const pegue = Math.pow(Math.abs(t * 2 - 1), 5), a = ancho * (1 + pegue * 0.75), b = grueso * (1 + pegue * 0.9);
      for (let j = 0; j <= M; j++) {
        const f = j / M * TAU, cs = Math.cos(f), sn = Math.sin(f);
        const canal = 1 - 0.16 * Math.exp(-Math.pow((f - Math.PI / 2) / 0.5, 2)); // surco del pulgar
        pos.push(c.x + nor.x * sn * b * canal, c.y + nor.y * sn * b * canal, cs * a);
        uv.push(t, j / M); giro.push(0.5 + t * 0.2); luz.push(1 - pegue * 0.25);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aGiro', new THREE.Float32BufferAttribute(giro, 1));
    g.setAttribute('aLuz', new THREE.Float32BufferAttribute(luz, 1));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  /* Azulejo: losa de barro con el esmalte abombado, que se adelgaza en las orillas. */
  function modelarAzulejo(lado, grueso) {
    const N = 30, pos = [], uv = [], idx = [], giro = [], luz = [], h = lado / 2;
    const orilla = k => { const t = k / N * 2 - 1; return Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.6)); }; // más puntos en la orilla
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = orilla(j), y = orilla(i), e = Math.max(Math.abs(x), Math.abs(y));
      const cae = e > 0.93 ? Math.pow((e - 0.93) / 0.07, 2) * 0.03 * lado : 0;
      pos.push(x * h, y * h, grueso / 2 + 0.008 * Math.sin(x * 2.1 + 0.6) * Math.cos(y * 1.7) * lado - cae);
      uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5); giro.push((x + y + 2) / 4); luz.push(1);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j; idx.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aGiro', new THREE.Float32BufferAttribute(giro, 1));
    g.setAttribute('aLuz', new THREE.Float32BufferAttribute(luz, 1));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  /* ==========================================================================
     Material de loza. Un solo shader cubre toda la vida de la pieza:
     barro mojado → barro cocido → esmalte crudo → pintura → brillo del horno.
     ========================================================================== */
  const RUIDO = `
    float hz(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
    float ruido(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
      return mix(mix(mix(hz(i),hz(i+vec3(1,0,0)),f.x),mix(hz(i+vec3(0,1,0)),hz(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hz(i+vec3(0,0,1)),hz(i+vec3(1,0,1)),f.x),mix(hz(i+vec3(0,1,1)),hz(i+vec3(1,1,1)),f.x),f.y),f.z);}`;

  const BLANCA = (() => { // textura mínima para lo que aún no se pinta
    let t;
    return () => {
      if (!t) {
        t = { c: new THREE.DataTexture(new Uint8Array([245, 242, 232, 255]), 1, 1), r: new THREE.DataTexture(new Uint8Array([110, 0, 255, 255]), 1, 1) };
        t.c.colorSpace = THREE.SRGBColorSpace; t.c.needsUpdate = t.r.needsUpdate = true;
      }
      return t;
    };
  })();

  function materialLoza(estado, { alto = 1, lado = THREE.FrontSide, relieve = 1 } = {}) {
    const b = BLANCA();
    const u = {
      tColor: { value: b.c }, tRel: { value: b.r }, uAlto: { value: alto }, uRel: { value: relieve },
      uGlaze: estado.esmalte, uPinta: estado.pintura, uBrillo: estado.brillo, uHumedo: estado.humedo, uCalor: estado.calor, uBase: estado.base
    };
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, side: lado });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aGiro; attribute float aLuz; varying float vGiro, vLuz; varying vec2 vU; varying vec3 vO;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vGiro = aGiro; vLuz = aLuz; vU = uv; vO = position;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D tColor, tRel; uniform float uAlto, uRel, uGlaze, uPinta, uBrillo, uHumedo, uCalor, uBase;
          varying float vGiro, vLuz; varying vec2 vU; varying vec3 vO; float gCapa, gPinta, gN;
          ${RUIDO}
          float altura(vec2 uv){ vec4 t = texture2D(tRel, uv); return (t.r - .43) * mix(.05, .016, gCapa) * uRel + t.g * gPinta * .005; }`)
        .replace('#include <map_fragment>', `
          float n1 = ruido(vO * 2.6), n2 = ruido(vO * 21.), n3 = ruido(vO * 70.);
          gN = n3;
          float nivel = (vO.y + uBase) / uAlto;
          gCapa = smoothstep(.3, .62, texture2D(tRel, vU).b + (n2 - .5) * .22);
          gCapa *= 1. - smoothstep(uGlaze * 1.16 - .1, uGlaze * 1.16 - .07, nivel + (n1 - .5) * .07);
          gPinta = 1. - smoothstep(uPinta * 1.2 - .08, uPinta * 1.2 - .06, vGiro + (n1 - .5) * .12 + (n2 - .5) * .05);
          vec3 barro = mix(vec3(.50, .185, .075), vec3(.62, .27, .125), n1) * (.82 + .3 * n2) * (.9 + .2 * n3);
          barro = mix(barro, vec3(.175, .092, .058) * (.8 + .4 * n1), uHumedo);
          vec3 blanco = vec3(.72, .70, .635) * (.965 + .05 * n1);
          vec3 capa = mix(blanco, texture2D(tColor, vU).rgb * .8, gPinta);
          vec3 cruda = mix(vec3(dot(capa, vec3(.3, .5, .2))), capa, .5) * .9 + .035; // sin quemar, los óxidos se ven apagados
          capa = mix(cruda, capa, uBrillo);
          diffuseColor.rgb *= mix(barro, capa, gCapa) * vLuz * (1. - .88 * uCalor);`)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = mix(mix(.93, .3 + .2 * n2, uHumedo), mix(.82, .075 + .05 * n1, uBrillo), gCapa);`)
        .replace('#include <normal_fragment_maps>', `{
          vec2 dx = dFdx(vU), dy = dFdy(vU); float h0 = altura(vU);
          vec2 dH = vec2(altura(vU + dx) - h0, altura(vU + dy) - h0) + (1. - gCapa) * .0012 * vec2(dFdx(n3), dFdy(n3));
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), R1 = cross(sy, normal), R2 = cross(normal, sx);
          float det = dot(sx, R1) * faceDirection;
          normal = normalize(abs(det) * normal - sign(det) * (dH.x * R1 + dH.y * R2));
        }`)
        .replace('#include <emissivemap_fragment>', `
          totalEmissiveRadiance += vec3(1.25, .2, .012) * uCalor * (.5 + .7 * n1) * (.8 + .3 * gPinta * texture2D(tRel, vU).g) * (.75 + .25 * vLuz);`);
    };
    m.userData.u = u;
    return m;
  }

  function aTextura(canvas, color, repite) {
    const t = new THREE.CanvasTexture(canvas);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repite) t.wrapS = THREE.RepeatWrapping;
    return t;
  }

  function vestir(malla, tex, repite) {
    const u = malla.material.userData.u;
    for (const k of ['tColor', 'tRel']) if (u[k].value.isCanvasTexture) u[k].value.dispose();
    u.tColor.value = aTextura(tex.color, true, repite);
    u.tRel.value = aTextura(tex.relieve, false, repite);
  }

  const terminada = () => ({ esmalte: { value: 1 }, pintura: { value: 1 }, brillo: { value: 1 }, humedo: { value: 0 }, calor: { value: 0 }, base: { value: 0 } });

  /* ==========================================================================
     Pieza: arma las mallas de una forma y sabe pintarse con cualquier diseño.
     ========================================================================== */
  class Pieza extends THREE.Group {
    constructor(forma, { estado = terminada(), detalle = 120 } = {}) {
      super();
      this.forma = forma;
      this.estado = estado;
      this.mallas = {};
      const poner = (nombre, geo, op = {}) => {
        const m = new THREE.Mesh(geo, materialLoza(op.estado || estado, op));
        m.castShadow = m.receiveShadow = true;
        m.name = nombre;
        this.mallas[nombre] = m;
        this.add(m);
        return m;
      };

      if (forma === 'azulejo') {
        this.alto = 1.1;
        const grupo = new THREE.Group();
        const cara = poner('cara', modelarAzulejo(1.1, 0.11), { alto: 1.1 }), g = 0.055;
        const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(1.085, 1.085, 0.082), materialBarro());
        cuerpo.position.z = -0.012; cuerpo.castShadow = cuerpo.receiveShadow = true;
        grupo.add(cara, cuerpo);
        grupo.position.set(0, 0.55, g);
        this.add(grupo);
        return;
      }

      if (forma === 'plato') {
        // la cara va del labio al centro y el reverso al revés: así las normales miran hacia afuera
        const cara = muestrear([...PERFILES.plato.cara].reverse(), 60), rev = muestrear([...PERFILES.plato.reverso].reverse(), 60);
        this.alto = 3.1;
        this.radioCara = cara.largo;
        const g = new THREE.Group();
        g.add(poner('cara', tornear(cara, { uv: 'discoInverso', giros: 144, pulso: 2 }), { alto: 0.4 }),
              poner('reverso', tornear(rev, { uv: 'disco', giros: 144, pulso: 2 }), { alto: 0.4 }));
        this.plato = g;
        this.add(g);
        this.parar();
        return;
      }

      const pf = PERFILES[forma], fuera = muestrear(pf.afuera, 110), dentro = muestrear([pf.afuera[pf.afuera.length - 1], ...pf.adentro], 64); // el labio une las dos paredes
      this.alto = pf.alto;
      this.perfil = fuera;
      this.radioDentro = dentro.largo;
      poner('cuerpo', tornear(fuera, { giros: detalle, sombra: s => 0.72 + 0.28 * Math.min(1, s / 0.05) }), { alto: pf.alto });
      const prof = pf.alto, hondo = forma === 'tazon' ? 0.3 : 0.72;
      poner('fondo', tornear(dentro, { uv: 'discoInverso', giros: detalle, sombra: (s, y) => 1 - hondo * Math.pow(Math.max(0, 1 - y / prof), 0.7) * Math.min(1, s * 5) }), { alto: pf.alto });

      const base = new THREE.Mesh(new THREE.CircleGeometry(pf.afuera[0][0], 48), materialBarro());
      base.rotation.x = Math.PI / 2; base.position.y = 0.004;
      this.add(base);

      if (forma === 'taza') poner('asa', modelarAsa([[0.425, 0.77], [0.56, 0.84], [0.74, 0.78], [0.8, 0.58], [0.72, 0.36], [0.56, 0.24], [0.42, 0.22]], 0.082, 0.042), { alto: pf.alto });
      if (forma === 'tibor') {
        const t = poner('tapa', tornear(muestrear(PERFILES.tapa.afuera, 70), { uv: 'discoInverso', giros: 96 }), { alto: pf.alto, estado: { ...estado, base: { value: 3.78 } } });
        t.position.y = 3.775;
      }
    }

    /* El plato se exhibe parado en su atril, o acostado. */
    parar(si = true) {
      if (!this.plato) return;
      this.plato.rotation.x = si ? Math.PI / 2 - 0.2 : 0;
      this.plato.position.set(0, si ? 1.6 : 0, si ? -0.2 : 0);
      if (!this.atril) { this.atril = hacerAtril(); this.add(this.atril); }
      this.atril.visible = si;
      this.alto = si ? 3.15 : 0.34;
    }

    pintar({ diseno, paleta, nombre = '', ancho = 2048 }) {
      const m = this.mallas, forma = this.forma, medio = Math.max(512, ancho / 2);
      if (forma === 'azulejo') { vestir(m.cara, P.texturaAzulejo({ diseno, paleta, nombre, ancho: medio })); return this; }
      if (forma === 'plato') {
        vestir(m.cara, P.texturaDisco({ diseno, paleta, nombre, radio: this.radioCara, ancho: Math.min(2048, ancho) }));
        vestir(m.reverso, P.texturaReverso({ paleta, ancho: medio }));
        return this;
      }
      const pts = this.perfil.pts, radio = s => Math.max(0.1, pts[Math.round(Math.min(1, Math.max(0, s)) * (pts.length - 1))][0]);
      vestir(m.cuerpo, P.texturaCuerpo({ forma, diseno, paleta, nombre, largo: this.perfil.largo, radio, ancho }), true);
      vestir(m.fondo, P.texturaDisco({ diseno, paleta, radio: this.radioDentro, ancho: medio, soloFondo: forma === 'tazon', vacio: forma !== 'tazon' }));
      if (m.asa) vestir(m.asa, P.texturaAsa({ paleta }));
      if (m.tapa) vestir(m.tapa, P.texturaTapa({ diseno, paleta, ancho: medio }));
      return this;
    }

    soltar() { // libera memoria de la tarjeta de video
      this.traverse(o => {
        if (!o.isMesh) return;
        o.geometry.dispose();
        const u = o.material.userData.u;
        if (u) for (const k of ['tColor', 'tRel']) if (u[k].value.isCanvasTexture) u[k].value.dispose();
        o.material.dispose();
      });
    }
  }

  function materialBarro(color = 0xb5673a) { return new THREE.MeshStandardMaterial({ color, roughness: 0.95 }); }

  /* Atril de madera para el plato: dos patas con tope y un travesaño. */
  function hacerAtril() {
    const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0x5a3720, roughness: 0.6 });
    const f = new THREE.Shape();
    f.moveTo(0.62, 0); f.lineTo(0.62, 0.3); f.quadraticCurveTo(0.6, 0.36, 0.53, 0.33); f.lineTo(0.5, 0.16);
    f.lineTo(0.1, 0.14); f.quadraticCurveTo(-0.02, 0.16, -0.1, 0.5); f.lineTo(-0.36, 1.55);
    f.quadraticCurveTo(-0.42, 1.62, -0.48, 1.55); f.lineTo(-0.3, 0.3); f.lineTo(-0.42, 0); f.closePath();
    const geo = new THREE.ExtrudeGeometry(f, { depth: 0.07, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 2, curveSegments: 8 });
    for (const x of [-0.5, 0.43]) { const m = new THREE.Mesh(geo, mat); m.rotation.y = -Math.PI / 2; m.position.x = x + 0.07; m.castShadow = m.receiveShadow = true; g.add(m); }
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 12), mat);
    t.rotation.z = Math.PI / 2; t.position.set(0, 0.09, -0.2); t.castShadow = true; g.add(t);
    return g;
  }

  /* ---------- Alcatraz: la flor del florero de la portada ---------- */
  function alcatraz() {
    const g = new THREE.Group(), N = 44, M = 26, pos = [], idx = [], col = [];
    for (let i = 0; i <= M; i++) for (let j = 0; j <= N; j++) {
      const v = i / M, a = (j / N - 0.5) * TAU * 1.1; // la hoja se enrolla y se traslapa
      const punta = Math.exp(-Math.pow(a / 0.62, 2));
      const r = 0.05 + 0.1 * v + 0.42 * Math.pow(v, 3.2) * (0.72 + 0.35 * punta);
      const y = 1.05 * v * (0.72 + 0.28 * Math.cos(a * 0.8)) + 0.34 * punta * Math.pow(v, 4) - 0.18 * Math.pow(v, 7) * (1 - punta);
      const riza = 0.03 * Math.sin(a * 5) * Math.pow(v, 6);
      pos.push(Math.sin(a) * (r + riza), y, Math.cos(a) * (r + riza) + punta * 0.22 * Math.pow(v, 5));
      const b = Math.max(0, 1 - v * 3.4); col.push(0.95 - 0.42 * b, 0.94 - 0.14 * b, 0.88 - 0.6 * b);
    }
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + 1, c = a + N + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const hoja = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }));
    const pistilo = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.5, 6, 14), new THREE.MeshStandardMaterial({ color: 0xf0a80c, roughness: 0.85 }));
    pistilo.position.y = 0.52;
    for (const m of [hoja, pistilo]) { m.castShadow = m.receiveShadow = true; g.add(m); }
    return g;
  }

  function tallo(puntos, radio = 0.042) {
    const c = new THREE.CatmullRomCurve3(puntos.map(p => new THREE.Vector3(...p)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(c, 40, radio, 10), new THREE.MeshStandardMaterial({ color: 0x4f7d37, roughness: 0.5 }));
    m.castShadow = m.receiveShadow = true;
    m.userData.punta = { p: c.getPointAt(1), t: c.getTangentAt(1) };
    return m;
  }

  window.Piezas = { PERFILES, Pieza, tornear, muestrear, alisar, materialLoza, materialBarro, modelarAzulejo, vestir, terminada, alcatraz, tallo, aTextura };
})();
