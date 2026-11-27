(function () {
  'use strict';

  const LADO = 1080;
  const $ = (id) => document.getElementById(id);
  let urlImagen = null;
  let archivoGenerado = null;
  let ocupado = false;

  /* ---------- Intro: breve y se salta con un toque ---------- */
  (function iniciarIntro() {
    const intro = $('intro');
    const letras = [...intro.querySelectorAll('.intro-marca b')];
    const led = intro.querySelector('.sello-led');
    const finales = letras.map((l) => l.textContent);
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lienzo = $('intro-ruido');
    const ctx = lienzo.getContext('2d');
    const imagen = ctx.createImageData(lienzo.width, lienzo.height);
    const SIGNOS = '01#$%&@?*+=<>/';
    const inicio = performance.now();
    let reloj = null;

    function cuadro() {
      const t = performance.now() - inicio;
      const calma = Math.max(.18, 1 - t / 2200); // el ruido se va apagando
      for (let i = 0; i < imagen.data.length; i += 4) {
        const v = Math.random() < .16 * calma + .02 ? Math.random() * 150 * calma + 30 : 0;
        imagen.data[i] = 5;
        imagen.data[i + 1] = 8 + v;
        imagen.data[i + 2] = 7 + v * .45;
        imagen.data[i + 3] = 255;
      }
      ctx.putImageData(imagen, 0, 0);
      letras.forEach((letra, n) => {
        const lista = t >= 1100 + n * 280;
        letra.textContent = lista ? finales[n] : SIGNOS[Math.floor(Math.random() * SIGNOS.length)];
        letra.classList.toggle('fija', lista);
      });
      led.classList.toggle('encendido', t >= 2150);
    }

    function cerrar() {
      if (intro.classList.contains('intro-fuera')) return;
      clearInterval(reloj);
      intro.classList.add('intro-fuera');
      setTimeout(() => intro.remove(), 500);
    }

    if (quieto) {
      letras.forEach((l) => l.classList.add('fija'));
      led.classList.add('encendido');
    } else {
      cuadro();
      reloj = setInterval(cuadro, 70);
    }
    intro.addEventListener('click', cerrar);
    intro.addEventListener('keydown', cerrar);
    setTimeout(cerrar, quieto ? 1000 : 3100);
  })();

  /* ---------- Pestañas ---------- */
  const pestanas = [...document.querySelectorAll('[role="tab"]')];
  pestanas.forEach((tab) => tab.addEventListener('click', () => {
    pestanas.forEach((otra) => {
      const activa = otra === tab;
      otra.setAttribute('aria-selected', String(activa));
      $(otra.getAttribute('aria-controls')).hidden = !activa;
    });
  }));

  document.querySelectorAll('[data-ver]').forEach((casilla) => casilla.addEventListener('change', () => {
    casilla.dataset.ver.split(' ').forEach((id) => { $(id).type = casilla.checked ? 'text' : 'password'; });
  }));

  function estado(id, texto, esError) {
    $(id).textContent = texto;
    $(id).classList.toggle('error', Boolean(esError));
  }

  /* ---------- Arte abstracto aleatorio ---------- */
  function aleatorio() {
    return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
  }

  function generarArte(ctx) {
    const entre = (a, b) => a + aleatorio() * (b - a);
    const base = entre(0, 360);
    const color = (giro, sat, luz, alfa = 1) => `hsla(${(base + giro) % 360}, ${sat}%, ${luz}%, ${alfa})`;

    const fondo = ctx.createLinearGradient(0, 0, entre(0, LADO), LADO);
    fondo.addColorStop(0, color(0, 55, 22));
    fondo.addColorStop(1, color(entre(40, 140), 60, 48));
    ctx.fillStyle = fondo;
    ctx.fillRect(0, 0, LADO, LADO);

    for (let i = 0; i < 14; i++) {
      const x = entre(0, LADO);
      const y = entre(0, LADO);
      const radio = entre(120, 520);
      const giro = entre(-60, 200);
      const mancha = ctx.createRadialGradient(x, y, 0, x, y, radio);
      mancha.addColorStop(0, color(giro, 75, entre(35, 70), 0.75));
      mancha.addColorStop(1, color(giro, 75, 50, 0));
      ctx.fillStyle = mancha;
      ctx.fillRect(0, 0, LADO, LADO);
    }

    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.moveTo(-50, entre(0, LADO));
      ctx.bezierCurveTo(entre(0, LADO), entre(0, LADO), entre(0, LADO), entre(0, LADO), LADO + 50, entre(0, LADO));
      ctx.strokeStyle = color(entre(0, 220), 80, 75, entre(0.12, 0.4));
      ctx.lineWidth = entre(1, 26);
      ctx.stroke();
    }

    /* Grano: disimula los cambios del bit menos significativo */
    const datos = ctx.getImageData(0, 0, LADO, LADO);
    const px = datos.data;
    const ruido = new Uint8Array(LADO * LADO);
    for (let i = 0; i < ruido.length; i += 65536) {
      crypto.getRandomValues(ruido.subarray(i, i + 65536));
    }
    for (let i = 0; i < ruido.length; i++) {
      const grano = (ruido[i] % 13) - 6;
      px[i * 4] += grano;
      px[i * 4 + 1] += grano;
      px[i * 4 + 2] += grano;
      px[i * 4 + 3] = 255;
    }
    return datos;
  }

  function crearLienzo(ancho, alto) {
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext('2d', { willReadFrequently: true });
    return { lienzo, ctx };
  }

  /* ---------- Ocultar ---------- */
  $('form-ocultar').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (ocupado) return;
    const clave = $('clave-ocultar').value;
    if (clave !== $('clave-repetir').value) {
      estado('estado-ocultar', 'Las contraseñas no coinciden.', true);
      return;
    }
    ocupado = true;
    const boton = evento.target.querySelector('[type="submit"]');
    boton.disabled = true;
    document.activeElement.blur();
    $('resultado-ocultar').hidden = true;
    estado('estado-ocultar', 'Generando…');

    try {
      const { lienzo, ctx } = crearLienzo(LADO, LADO);
      const datos = generarArte(ctx);
      await Nucleo.ocultar(datos.data, $('mensaje').value, clave);
      ctx.putImageData(datos, 0, 0);
      const blob = await new Promise((r) => lienzo.toBlob(r, 'image/png'));
      if (!blob) throw new Error('El navegador no pudo crear la imagen.');

      if (urlImagen) URL.revokeObjectURL(urlImagen);
      urlImagen = URL.createObjectURL(blob);
      const nombre = 'imagen-' + Date.now().toString(36) + '.png';
      archivoGenerado = new File([blob], nombre, { type: 'image/png' });
      $('vista-generada').src = urlImagen;
      $('descargar').href = urlImagen;
      $('descargar').download = nombre;
      $('compartir').hidden = !(navigator.canShare && navigator.canShare({ files: [archivoGenerado] }));
      $('resultado-ocultar').hidden = false;
      $('mensaje').value = '';
      $('clave-ocultar').value = '';
      $('clave-repetir').value = '';
      estado('estado-ocultar', '');
    } catch (error) {
      estado('estado-ocultar', error.message, true);
    } finally {
      ocupado = false;
      boton.disabled = false;
    }
  });

  $('compartir').addEventListener('click', async () => {
    try {
      await navigator.share({ files: [archivoGenerado] });
    } catch (e) {
      if (e.name !== 'AbortError') estado('estado-ocultar', 'No se pudo compartir. Usa Descargar PNG.', true);
    }
  });

  /* ---------- Revelar ---------- */
  function mostrarMensaje(texto) {
    const caja = $('mensaje-revelado');
    caja.classList.remove('entrando');
    void caja.offsetWidth;
    caja.classList.add('entrando');
    caja.textContent = texto;
  }

  function limpiarRevelado() {
    $('mensaje-revelado').textContent = '';
    $('resultado-revelar').hidden = true;
    estado('estado-revelar', '');
  }

  async function leerPixeles(archivo) {
    const mapa = await createImageBitmap(archivo, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    if (mapa.width * mapa.height > 16000000) throw new Error('La imagen es demasiado grande.');
    const { ctx } = crearLienzo(mapa.width, mapa.height);
    ctx.drawImage(mapa, 0, 0);
    mapa.close();
    return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;
  }

  $('form-revelar').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (ocupado) return;
    ocupado = true;
    const boton = evento.target.querySelector('[type="submit"]');
    boton.disabled = true;
    document.activeElement.blur();
    limpiarRevelado();
    estado('estado-revelar', 'Abriendo…');

    try {
      const pixeles = await leerPixeles($('archivo').files[0]);
      const texto = await Nucleo.revelar(pixeles, $('clave-revelar').value);
      $('resultado-revelar').hidden = false;
      mostrarMensaje(texto);
      $('clave-revelar').value = '';
      estado('estado-revelar', '');
    } catch (error) {
      estado('estado-revelar', error.message, true);
    } finally {
      ocupado = false;
      boton.disabled = false;
    }
  });

  $('limpiar').addEventListener('click', () => {
    limpiarRevelado();
    $('form-revelar').reset();
    $('clave-revelar').type = 'password';
  });

  $('anio').textContent = new Date().getFullYear();

  if (!window.crypto || !crypto.subtle || !window.CompressionStream) {
    document.querySelectorAll('.principal').forEach((b) => { b.disabled = true; });
    estado('estado-ocultar', 'Navegador no compatible.', true);
  }
})();
