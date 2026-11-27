# Kryptonite

Web app que esconde un mensaje cifrado dentro de una imagen y lo revela en otro dispositivo.

## Decisiones aprobadas
- Nombre: **Kryptonite**. Repositorio: https://github.com/m2aq/kryptonite. La carpeta local sigue siendo `imagen_secreta`. La interfaz no muestra el nombre.
- Solo mensajes de texto (sin archivos).
- La app genera la imagen (arte abstracto aleatorio); no se suben fotos.
- Todo ocurre en el navegador: no hay servidor que reciba ni guarde nada. La imagen se descarga.
- Estilo: Bóveda (oscuro con acentos verdes).
- La interfaz no explica nada: sin título, descripciones, pasos ni avisos, y no dice "Imagen secreta". Errores cortos.
- Intro m2aq al abrir: ruido de píxeles y letras que se "descifran"; breve y se salta con un toque. El footer m2aq se conserva.
- Logo: `img/logo.png`, entregado por el usuario (cristal verde en píxeles; convertido de WebP sin pérdida). Se usa en la vista previa del enlace y como iconos. No redibujarlo.

## Técnica
- `js/nucleo.js`: Deflate → PBKDF2-SHA256 → AES-256-GCM → dispersión (AES-CTR) → LSB en canales RGB. La sal va en las primeras 128 ranuras.
- Cambiar este formato impide leer imágenes ya generadas.
- Salida siempre en PNG; recomprimirla o editarla destruye el mensaje.
