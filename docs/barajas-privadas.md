# Barajas de una instancia privada

Crea una carpeta por paquete dentro de `custom-assets/decks/`. Git y el contexto de construcción de Docker excluyen todo `custom-assets/`.

```text
custom-assets/
  decks/
    mi-baraja/
      manifest.json
      faces/
        AS.webp
        JOKER.png
        JOKER-S.png
      contrast/
        AS.webp
      backs/
        azul.webp
        azul-contraste.webp
```

```json
{
  "id": "mi-baraja",
  "name": "Mi baraja",
  "aspect_ratio": [7, 10],
  "back": "backs/azul.webp",
  "faces": {"AS": "faces/AS.webp", "JOKER": "faces/JOKER.png"},
  "contrast": {"AS": "contrast/AS.webp"},
  "jokers": {"S": "faces/JOKER-S.png"},
  "backs": {"blue": "backs/azul.webp"},
  "contrast_backs": {"blue": "backs/azul-contraste.webp"}
}
```

- `id` debe coincidir con la carpeta. Admite minúsculas ASCII, dígitos y guiones, con un máximo de 40 caracteres. El nombre será visible en **Ajustes → Cartas → Baraja**.
- Las claves de `faces` y `contrast` son rango seguido de palo. Usa `A`, `2`–`10`, `J`, `Q`, `K` y los palos `H` (corazones), `S` (picas), `D` (diamantes) y `C` (tréboles). `JOKER` define el comodín genérico. `jokers` admite artes separados con claves `H`, `S`, `D`, `C`.
- Los colores admitidos son `red`, `blue`, `orange` y `green`. `back` sirve como reverso general cuando el paquete carece del color elegido.
- Los nombres de archivo pueden variar y se resuelven por el manifiesto. Usa WebP o PNG reales, de proporción uniforme, hasta 4096 px por lado y 4 MiB por archivo. Colócalos en la raíz del paquete o en `faces/`, `contrast/` o `backs/`. Las caras ausentes aparecen como cartas de texto. La vista de juego usa la proporción declarada, limitada a un ancho entre el 58 % y el 80 % de la altura. La imagen conserva su forma dentro del marco y su canal alfa define el contorno de selección. Usa un fondo transparente alrededor del dibujo para que se aprecie su silueta.
- Los archivos de licencia pueden quedar junto al manifiesto. La aplicación solo sirve las imágenes referenciadas y validadas cuando el modo privado está activo.

## Activar

Desde la raíz del repositorio, crea `custom-assets/decks/` y ejecuta:

```sh
BIND_IP=127.0.0.1 docker compose -f compose.yaml -f compose.private.yaml up -d --build --wait
```

Si juegas con invitados por LAN, liga la aplicación a la interfaz privada correspondiente. Cualquier persona con acceso HTTP a esa instancia puede descargar los paquetes activos. Usa recursos que puedas compartir con esos jugadores y restringe el acceso a la instancia. El montaje es de solo lectura. Recarga el navegador después de cambiar un paquete.

Para volver al modo estándar, ejecuta `docker compose -f compose.yaml up -d --wait` con las opciones habituales de puerto y red. La base de datos se conserva.
