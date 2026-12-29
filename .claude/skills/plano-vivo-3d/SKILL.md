---
name: plano-vivo-3d
description: Reconstruye en Plano Vivo el interior de una imagen tal cual, o crea muebles a medida, combinando Claude Code con 3D Builds. Úsala siempre que el usuario pase una foto o render de un ambiente, pida copiar un diseño, diseñar un interior o modelar un mueble para Plano Vivo.
---

# Imagen → Plano Vivo, con 3D Builds

La meta: visto desde la misma cámara, el 3D se confunde con la imagen. Copia lo que se ve; no rediseñes.

## 1. Leer la imagen

Mira la imagen completa y luego sus zonas ampliadas. Anota horizonte, puntos de fuga, altura de cámara, medidas conocidas para la escala (puerta 2,05 m, mesón 0,90 m, asiento 0,45 m), color real de cada superficie y **todos** los objetos, también los pequeños.

Si es un plano 2D y no una foto, no uses esta skill para los muros: la app ya los reconoce con «Construir en 3D».

## 2. Repartir el trabajo

| Qué | Cómo |
|---|---|
| Cuarto, aberturas, cámara, posiciones | `escena.json` |
| Objeto corriente | `catalogo` (ids en `dist/furniture3d.mjs`) |
| Objeto de formas simples, decoración, molduras | `a_medida` con `piezas` |
| Mueble protagonista o con curvas, uniones o detalles propios | 3D Builds → `malla` |

Usa 3D Builds en cada diseño que tenga al menos un mueble con forma propia. No sirve para muros ni distribuciones: es para objetos.

## 3. Modelar en 3D Builds

3D Builds es un tipo de artifact de claude.ai. Búscalo con `list_types` del servidor `claude-artifacts` y sigue las instrucciones que devuelve. Si esa herramienta no está en la sesión, dilo al usuario y construye el mueble con `piezas`; no finjas haberlo usado.

Al modelar para Plano Vivo:
- Tamaño real, Z hacia arriba, frente hacia -Y. Medidas tomadas de la imagen.
- Una pieza por material (tela, madera, metal), para que cada una lleve su color.
- Exporta un STL por material, sin mover el origen entre ellos. Máximo 20 000 triángulos por mueble.

## 4. Escribir la escena

El formato está en `dist/scene3d.mjs` (`sceneSchema`) y hay un ejemplo en `fixtures/escena-sala.json`. Para espacios grandes o con muchas piezas repetidas (locales, vestíbulos, centros comerciales) escribe un generador como `tools/escenas/centro-comercial.mjs`: calcula la posición de cada cosa a partir de los píxeles de la imagen y dibuja curvas, vidrieras y escaleras con funciones. Un mueble de 3D Builds se referencia así:

```json
{ "nombre": "Sillón curvo", "catalogo": "a_medida", "x": 1.2, "z": 2.8, "rot": 225, "elevacion": 0,
  "ancho": 0.9, "fondo": 0.85, "alto": 0.78, "piezas": [],
  "malla": [
    { "archivo": "sillon-tela.stl", "color": "#c8742c", "acabado": "tela" },
    { "archivo": "sillon-patas.stl", "color": "#8a5a37", "acabado": "madera" }
  ] }
```

```bash
node tools/escena.mjs escena.json proyecto.json
```

Atiende los avisos de medidas: suelen ser un STL en otra unidad o mal orientado.

## 5. Comparar y corregir

Sirve `dist/` en local, abre el proyecto y mira la vista desde la cámara de la imagen (botón «Vista de la imagen»). Ponla junto a la original y compara por zonas: encuadre, cuarto, posición, tamaño, forma, color, objetos que faltan. Corrige la cámara y el cuarto antes que los muebles. Mide también el color medio de las mismas zonas en las dos imágenes: a ojo se escapan los tonos. Repite hasta que no quede ninguna diferencia clara, y entrega diciendo cuáles quedan.
