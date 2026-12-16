# La Garza: sitio de ejemplo para el equipo

Página de muestra para un negocio local ficticio, un taller de loza poblana. Sirve de referencia de cómo debe quedar un sitio que entregamos a un cliente.

## Cómo correrlo

1. Abre la carpeta en VS Code e instala la extensión **Live Server**.
2. Clic derecho en `index.html` y elige **Open with Live Server**.

Con doble clic no funciona: el navegador no deja leer los JSON desde el disco.

Para publicarlo gratis en GitHub: **Settings > Pages**, elige **Deploy from a branch**, rama `main`, carpeta `/ (root)` y guarda. Queda en https://luistecnogame25-rgb.github.io/la-garza/

Si lo publicas en otra dirección, cámbiala en `index.html` (`og:url`, `og:image` y `canonical`), `robots.txt` y `sitemap.xml`. Sin eso, WhatsApp no muestra la vista previa.

## Qué hay en cada archivo

| Archivo | Qué hace |
|---|---|
| `datos/negocio.json` | Teléfono, WhatsApp, horario, dirección y mapa |
| `datos/productos.json` | Catálogo, precios y opciones del personalizador |
| `index.html` | Textos y secciones |
| `css/estilos.css` | Colores, letras y acomodo en cada pantalla |
| `js/pincel.js` | Dibuja garzas, flores y cenefas en un canvas 2D |
| `js/piezas.js` | Modela las piezas y el material (barro, esmalte, brillo) |
| `js/escenas.js` | Luces, cámaras y movimiento |
| `js/calendario.js` | Calendario para elegir el día de entrega |
| `js/tienda.js` | Catálogo, carrito, horario, validación y WhatsApp |

## Cambios comunes

- **Un precio o un producto:** edita `datos/productos.json`.
- **El horario:** edita `datos/negocio.json`. Un día cerrado se pone en `null`.
- **El WhatsApp que recibe los pedidos:** está en `"whatsapp"`, con 52 y los 10 dígitos, sin espacios. Cámbialo por el del cliente antes de entregar el sitio. Vacío, WhatsApp deja elegir el contacto.
- **Los colores:** están al inicio de `css/estilos.css`.

Si cambias el horario o el teléfono, cámbialos también en el bloque JSON-LD de `index.html`. Google lee ese bloque, no el JSON.

## Decisiones que conviene entender

1. **Un solo contexto WebGL.** Hay once vistas 3D, pero todas se dibujan en el mismo motor y se copian a su canvas. Once motores tirarían un celular.
2. **Nada se redibuja si no cambió.** El 3D solo trabaja cuando algo se mueve y está en pantalla.
3. **Cero modelos y cero fotos.** Las formas son perfiles que giran, como en el torno, y los dibujos son curvas.
4. **La hora es la del taller.** Alguien en Tijuana ve bien si está abierto en Puebla.
5. **El calendario conoce el negocio.** No deja elegir días cerrados ni fechas antes de que esté lista la pieza que más tarda.
6. **El mensaje se revisa antes de enviarse.** La página nunca dice "pedido enviado", porque no puede saberlo.
7. **Sin 3D también funciona.** Si el equipo no tiene WebGL, salen los mismos dibujos en plano.

## Antes de usarlo con un cliente real

- El taller, los precios, el teléfono y el horario son inventados.
- «Talavera» es una denominación de origen. Solo úsala si el taller está certificado.

## Para practicar

Intenta estos cambios sin ayuda y explica qué tocaste:

1. Agrega un producto nuevo al catálogo.
2. Haz que el sábado cierre a las 2 p. m.
3. Agrega una quinta paleta de colores al personalizador.
4. Cambia la silueta del florero en `PERFILES` (`js/piezas.js`).

## De dónde salieron los datos del oficio

- Proceso, dos barros: https://elementos.buap.mx/directus/storage/uploads//00000005932.pdf
- Esmalte y óxidos: https://www.culturatlaxcala.com.mx/Lineamientos_TalaveraSPM2023.pdf
- Primera quema, 850 °C: https://mymodernmet.com/es/ceramica-talavera/
- Segunda quema, 1,050 °C: BUAP, caracterización de colorantes de la Talavera Poblana
- Denominación de origen: https://www.wipo.int/wipolex/es/legislation/details/9321
