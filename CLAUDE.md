# Plano Vivo

- Habla con el usuario en español. El código y sus comentarios van en inglés; los textos de la interfaz, en español.
- `dist/` es el código fuente y lo publicado: no hay compilación. Pruebas: `node test.mjs`. Formato: el comando de `.github/workflows/pages.yml`.
- Hay `wrangler.jsonc`: este proyecto se publica con Wrangler. Antes de publicar, `npm install --prefix worker`.

## Diseño de interiores: Claude Code + 3D Builds

Para copiar una imagen, crear un interior o modelar un mueble, usa siempre la skill `plano-vivo-3d`. Claude Code reconstruye el espacio y las piezas; los muebles con diseño propio se modelan en 3D Builds y se traen como malla.
