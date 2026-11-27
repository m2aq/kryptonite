/* Núcleo: compresión → PBKDF2 → AES-256-GCM → dispersión → LSB */
(function (global) {
  'use strict';

  const VERSION = 1;
  const ITERACIONES = 600000;
  const BYTES_SAL = 16;
  const BYTES_IV = 12;
  const BYTES_LARGO = 4;
  const RANURAS_SAL = BYTES_SAL * 8;
  const MAX_BYTES_TEXTO = 100000;
  const ERROR_REVELAR = 'No se pudo abrir.';

  const codificador = new TextEncoder();
  const decodificador = new TextDecoder('utf-8', { fatal: true });
  const DATOS_EXTRA = codificador.encode('v' + VERSION);

  async function transformar(bytes, flujo, limite) {
    const lector = new Blob([bytes]).stream().pipeThrough(flujo).getReader();
    const partes = [];
    let total = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      total += value.length;
      if (limite && total > limite) {
        await lector.cancel();
        throw new Error(ERROR_REVELAR);
      }
      partes.push(value);
    }
    const salida = new Uint8Array(total);
    let pos = 0;
    for (const parte of partes) {
      salida.set(parte, pos);
      pos += parte.length;
    }
    return salida;
  }

  async function derivarLlaves(clave, sal) {
    const base = await crypto.subtle.importKey(
      'raw', codificador.encode(clave.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITERACIONES }, base, 512));
    const cifrado = await crypto.subtle.importKey(
      'raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    const dispersion = await crypto.subtle.importKey(
      'raw', bits.slice(32), 'AES-CTR', false, ['encrypt']);
    return { cifrado, dispersion };
  }

  /* Generador seudoaleatorio con llave secreta (flujo AES-CTR) */
  function crearAzar(llave) {
    let bloque = 0;
    let reserva = new Uint32Array(0);
    let indice = 0;

    async function rellenar() {
      const contador = new Uint8Array(16);
      new DataView(contador.buffer).setUint32(8, bloque++);
      const flujo = await crypto.subtle.encrypt(
        { name: 'AES-CTR', counter: contador, length: 32 }, llave, new Uint8Array(65536));
      reserva = new Uint32Array(flujo);
      indice = 0;
    }

    return {
      async entero(maximo) {
        const tope = 4294967296 - (4294967296 % maximo);
        for (;;) {
          if (indice >= reserva.length) await rellenar();
          const valor = reserva[indice++];
          if (valor < tope) return valor % maximo;
        }
      }
    };
  }

  /* Orden secreto y sin repeticiones de las ranuras (Fisher-Yates parcial) */
  function crearDispersor(azar, total) {
    const cambios = new Map();
    let usadas = 0;
    return async function siguientes(cantidad) {
      const lista = new Uint32Array(cantidad);
      for (let n = 0; n < cantidad; n++) {
        const i = usadas++;
        const j = i + await azar.entero(total - i);
        const valorJ = cambios.has(j) ? cambios.get(j) : j;
        const valorI = cambios.has(i) ? cambios.get(i) : i;
        cambios.set(j, valorI);
        lista[n] = valorJ + RANURAS_SAL;
      }
      return lista;
    };
  }

  /* Ranura = canal R, G o B; el canal alfa no se toca */
  const posicion = (ranura) => ((ranura / 3) | 0) * 4 + (ranura % 3);

  function escribirBits(pixeles, ranuras, bytes) {
    for (let b = 0; b < bytes.length * 8; b++) {
      const bit = (bytes[b >> 3] >> (7 - (b & 7))) & 1;
      const p = posicion(ranuras[b]);
      pixeles[p] = (pixeles[p] & 0xFE) | bit;
    }
  }

  function leerBits(pixeles, ranuras) {
    const bytes = new Uint8Array(ranuras.length / 8);
    for (let b = 0; b < ranuras.length; b++) {
      bytes[b >> 3] |= (pixeles[posicion(ranuras[b])] & 1) << (7 - (b & 7));
    }
    return bytes;
  }

  const ranurasSal = () => Uint32Array.from({ length: RANURAS_SAL }, (_, i) => i);

  async function mascaraLargo(azar, bytes) {
    const salida = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) salida[i] = bytes[i] ^ await azar.entero(256);
    return salida;
  }

  async function ocultar(pixeles, mensaje, clave, avisar = async () => {}) {
    const texto = codificador.encode(mensaje);
    if (texto.length > MAX_BYTES_TEXTO) throw new Error('El mensaje es demasiado largo.');

    await avisar(0);
    const comprimido = await transformar(texto, new CompressionStream('deflate-raw'));

    await avisar(1);
    const sal = crypto.getRandomValues(new Uint8Array(BYTES_SAL));
    const llaves = await derivarLlaves(clave, sal);

    await avisar(2);
    const iv = crypto.getRandomValues(new Uint8Array(BYTES_IV));
    const cifrado = new Uint8Array(await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: DATOS_EXTRA }, llaves.cifrado, comprimido));

    await avisar(3);
    const total = (pixeles.length / 4) * 3 - RANURAS_SAL;
    const carga = new Uint8Array(BYTES_IV + cifrado.length);
    carga.set(iv);
    carga.set(cifrado, BYTES_IV);
    if ((BYTES_LARGO + carga.length) * 8 > total) throw new Error('El mensaje no cabe en la imagen.');

    const azar = crearAzar(llaves.dispersion);
    const largo = new Uint8Array(BYTES_LARGO);
    new DataView(largo.buffer).setUint32(0, carga.length);
    const largoOculto = await mascaraLargo(azar, largo);
    const dispersor = crearDispersor(azar, total);
    const ranurasLargo = await dispersor(BYTES_LARGO * 8);
    const ranurasCarga = await dispersor(carga.length * 8);

    await avisar(4);
    escribirBits(pixeles, ranurasSal(), sal);
    escribirBits(pixeles, ranurasLargo, largoOculto);
    escribirBits(pixeles, ranurasCarga, carga);
  }

  async function revelar(pixeles, clave, avisar = async () => {}) {
    const total = (pixeles.length / 4) * 3 - RANURAS_SAL;
    if (total < (BYTES_LARGO + BYTES_IV + 16) * 8) throw new Error(ERROR_REVELAR);

    await avisar(0);
    const sal = leerBits(pixeles, ranurasSal());

    await avisar(1);
    const llaves = await derivarLlaves(clave, sal);

    await avisar(2);
    const azar = crearAzar(llaves.dispersion);
    const mascara = await mascaraLargo(azar, new Uint8Array(BYTES_LARGO));
    const dispersor = crearDispersor(azar, total);
    const largoOculto = leerBits(pixeles, await dispersor(BYTES_LARGO * 8));
    const largo = new Uint8Array(largoOculto.map((v, i) => v ^ mascara[i]));
    const bytesCarga = new DataView(largo.buffer).getUint32(0);
    const maximo = Math.min((total >> 3) - BYTES_LARGO, MAX_BYTES_TEXTO + 1024);
    if (bytesCarga < BYTES_IV + 16 || bytesCarga > maximo) throw new Error(ERROR_REVELAR);
    const carga = leerBits(pixeles, await dispersor(bytesCarga * 8));

    await avisar(3);
    let comprimido;
    try {
      comprimido = new Uint8Array(await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: carga.slice(0, BYTES_IV), additionalData: DATOS_EXTRA },
        llaves.cifrado, carga.slice(BYTES_IV)));
    } catch (e) {
      throw new Error(ERROR_REVELAR);
    }

    await avisar(4);
    const texto = await transformar(comprimido, new DecompressionStream('deflate-raw'), MAX_BYTES_TEXTO);
    return decodificador.decode(texto);
  }

  const api = { ocultar, revelar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Nucleo = api;
})(this);
