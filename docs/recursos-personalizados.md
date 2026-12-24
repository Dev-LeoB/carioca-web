# Recursos personalizados

Cada instalación puede añadir barajas, reemplazar efectos y ofrecer una pista de fondo. Los cambios afectan a todas sus salas. El jugador elige la baraja y el volumen en su navegador.

## Instalación

1. Desde la raíz del proyecto, crea las dos carpetas de montaje, aunque solo vayas a utilizar una.

   ```sh
   mkdir -p custom-assets/decks custom-assets/audio
   ```

2. Copia los archivos según los ejemplos de esta guía. Los nombres distinguen mayúsculas y minúsculas. Los dos manifiestos son opcionales e independientes.
3. Arranca la instancia con los montajes de solo lectura.

   ```sh
   docker compose -f compose.yaml -f compose.custom.yaml up -d --build --wait
   ```

4. Recarga la página después de modificar archivos. Comprueba las barajas reconocidas en `/decks.php` y los sonidos en `/sounds.php`. Para volver a los recursos integrados, ejecuta `docker compose -f compose.yaml up -d --wait`.

Git y la imagen Docker excluyen `custom-assets/`. Cualquier visitante de la instancia puede descargar los recursos habilitados. Usa archivos que tengas permiso para compartir. Guarda las licencias junto al manifiesto. El modo anterior `compose.private.yaml` sigue disponible para montar solo barajas.

## Estructura de ejemplo

```text
custom-assets/
├── decks/
│   └── mi-baraja/
│       ├── manifest.json
│       ├── faces/
│       │   ├── AS.webp
│       │   ├── QD.webp
│       │   ├── JOKER.png
│       │   └── JOKER-S.png
│       ├── contrast/
│       │   └── QD.webp
│       └── backs/
│           ├── azul.webp
│           └── azul-contraste.webp
└── audio/
    ├── manifest.json
    ├── effects/
    │   ├── robar.mp3
    │   └── descartar.ogg
    └── music/
        └── sala.mp3
```

## Barajas

Crea una subcarpeta por baraja. En `custom-assets/decks/mi-baraja/manifest.json`, el campo `id` debe coincidir con la carpeta. Usa de 1 a 40 caracteres en minúsculas ASCII, dígitos y guiones, empezando por letra o número. El campo `name` aparece en **Ajustes → Cartas → Baraja**.

```json
{
  "id": "mi-baraja",
  "name": "Mi baraja",
  "aspect_ratio": [7, 10],
  "back": "backs/azul.webp",
  "faces": {"AS": "faces/AS.webp", "QD": "faces/QD.webp", "JOKER": "faces/JOKER.png"},
  "contrast": {"QD": "contrast/QD.webp"},
  "jokers": {"S": "faces/JOKER-S.png"},
  "backs": {"blue": "backs/azul.webp"},
  "contrast_backs": {"blue": "backs/azul-contraste.webp"}
}
```

| Campo | Claves y comportamiento |
| --- | --- |
| `aspect_ratio` | Ancho y alto en enteros de 1 a 4096. Todas las imágenes deben respetar exactamente esa proporción. |
| `faces` | Rango `A`, `2`–`10`, `J`, `Q` o `K` seguido de `H` (corazones), `S` (picas), `D` (diamantes) o `C` (tréboles). `JOKER` es el comodín genérico. Las caras ausentes se dibujan con texto y símbolos. |
| `contrast` | Variantes con las mismas claves. El interruptor se habilita si hay al menos una cara válida de un palo. Los reversos y el joker por sí solos no lo habilitan. Las cartas sin variante conservan su diseño normal. |
| `jokers` | Opcional. Variantes del comodín con claves `H`, `S`, `D`, `C`. |
| `back`, `backs`, `contrast_backs` | Reverso general y variantes por color con claves `red`, `blue`, `orange`, `green`. |

Usa PNG o WebP con transparencia alrededor de la silueta, hasta 4 MiB y 4096 px por lado. El marco de juego limita el ancho al 58–80 % de la altura y conserva la proporción del dibujo. El manifiesto admite hasta 64 KiB. Los archivos pueden estar en la raíz del paquete o en `faces/`, `backs/` y `contrast/`. Para una baraja completa, toma como referencia el [manifiesto de Pixel art](../public/assets/cards/default/manifest.json).

## Efectos y música

Coloca un único manifiesto en `custom-assets/audio/manifest.json`. Puedes incluir solo `music`, solo `events` o ambos.

```json
{
  "music": "music/sala.mp3",
  "events": {
    "draw": "effects/robar.mp3",
    "discard": "effects/descartar.ogg"
  }
}
```

| Evento | Cuándo suena |
| --- | --- |
| `start`, `round_started` | Comienza la partida o una nueva ronda. |
| `draw`, `discard` | Al robar o descartar. |
| `meld`, `add_to_meld` | Al bajar grupos o agregar una carta a la mesa. |
| `absence`, `error` | Una ausencia cambia la partida o falla una acción. |

Usa MP3 u Ogg de audio compatibles con los navegadores de tus jugadores. Se admiten 2 MiB por efecto, 32 MiB para la pista y 16 KiB para el manifiesto. Los efectos omitidos o rechazados conservan el sonido integrado. Sin una pista válida el botón de música se oculta.

La música empieza silenciada. Pulsa **♫** en la sala o en la mesa para activarla o pausarla. Se repite mientras la sala está visible y se detiene al salir. El navegador recuerda la elección. En **Ajustes → Interfaz** puedes cambiar el volumen de la música y el de los efectos por separado.

Para imágenes y audio usa nombres de archivo con letras ASCII, números, guiones y guiones bajos, con la extensión en minúsculas. Las rutas son relativas a su manifiesto. Se descartan enlaces simbólicos, URLs y archivos que no coincidan con el formato declarado.
