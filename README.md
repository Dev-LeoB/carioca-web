# Carioca

Juego multijugador de Carioca en español para 2 a 6 personas. PHP sirve la página y valida las reglas. MariaDB conserva las salas y partidas. El navegador usa módulos JavaScript y polling por HTTP.

## Arranque local

```sh
docker compose up -d --build --wait
```

Abre http://localhost:8080. Entre dispositivos de la misma LAN, abre `http://IP-DEL-SERVIDOR:8080` y comparte el código de la sala. La base de datos solo escucha dentro de la red de Compose. Copia `.env.example` a `.env` antes del primer arranque para elegir contraseñas y puerto. Utiliza `BIND_IP=127.0.0.1` para limitar el servicio al equipo local. Las credenciales predeterminadas están destinadas al entorno local.

Para un dominio remoto, configura un túnel nombrado o un proxy HTTPS hacia el servicio, habilita `COOKIE_SECURE=1` y desactiva caché para `/api/`. Usa un único origen durante la partida para reanudar con la cookie del navegador. El túnel y su control de acceso se configuran en el entorno de destino.

## Partida

Crea una sala, comparte el código y modifica sus reglas antes de iniciarla. En tu turno selecciona el mazo o el descarte y confirma el robo. Usa selección múltiple para preparar el contrato. El botón Terminar turno descarta la carta seleccionada y avanza el turno. Puedes arrastrar cartas o usar los controles de teclado. Los ajustes se guardan en el navegador.

El perfil inicial usa las nueve rondas chilenas. Las decisiones configurables incluyen escalas circulares, límites de comodines, reciclaje, recuperación y puntuación. Las salas aplican las reglas que el anfitrión guardó al iniciar. El worker revisa ausencias cada tres segundos. La desconexión se detecta tras 8 segundos y abre el plazo de reconexión configurado, 180 segundos por defecto. El abandono aplica al menos 100 puntos por ronda con los valores iniciales. Las salas caducan tras 24 horas sin actividad.

## Verificación y operación

```sh
docker compose exec -T app php < tests/rules.php
python3 tests/api.py
docker compose ps
docker compose logs --tail=30 app worker
docker compose stop
```

`docker compose stop` conserva el volumen. Para respaldar los datos, exporta la base `carioca` con `mariadb-dump` usando credenciales del entorno. Restaura el SQL con el cliente `mariadb` sobre una base de prueba antes de usar la copia en producción.

## Assets y ramas

Los paquetes públicos se descubren desde `public/assets/cards/*/manifest.json`. Usa imágenes WebP o PNG de proporción uniforme y conserva licencia y origen. Las caras que falten se dibujan con índices y símbolos HTML. Los originales, notas de trabajo y recursos privados se excluyen del repositorio y del contexto Docker. Consulta [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) y la [guía de barajas privadas](docs/barajas-privadas.md).

Abre una rama de trabajo desde `develop`, valida el cambio e intégralo mediante pull request a `develop`. Promueve a `main` tras verificar esa integración.
