# Carioca

Carioca chilena para 2 a 6 jugadores. PHP 8.4 valida las jugadas, MariaDB guarda las partidas y el navegador sincroniza la mesa por HTTP.

## Arranque

Ejecuta estos comandos desde la raíz del repositorio con Docker Compose instalado.

```sh
cp .env.example .env
# Cambia las dos contraseñas antes de inicializar la base.
docker compose up -d --build --wait
```

Abre [localhost:8080](http://localhost:8080). Para probar con dos jugadores usa ventanas con cookies independientes. Crea una sala, comparte el código y ajusta las rondas, comodines y puntajes antes de empezar.

**Preparar bajada** permite marcar y desmarcar cartas con un toque. **Bajar jugada** confirma los grupos. **Por valor** y **Por palo** ordenan la mano y los próximos robos. Mantén pulsada una carta y arrástrala para dejar el orden manual hasta que vuelvas a ordenar o empiece otro reparto.

## Configuración

Edita `.env` y aplica los cambios con `docker compose up -d --wait`. La base de datos solo se publica en la red interna. Cambiar las contraseñas en el archivo no actualiza un volumen ya inicializado.

| Variable | Valor inicial | Uso |
| --- | --- | --- |
| `BIND_IP`, `PORT` | `127.0.0.1`, `8080` | Para jugar por LAN, indica la IP privada del servidor. |
| `DB_PASSWORD`, `DB_ROOT_PASSWORD` | Desarrollo local | Contraseñas distintas para el usuario de la aplicación y el administrador. |
| `COOKIE_SECURE` | `0` | Usa `1` si el navegador se conecta por HTTPS. |
| `TRUSTED_CF_PROXY` | Vacío | IP exacta del proxy inmediato autorizado a enviar `CF-Connecting-IP`. |
| `CREATE_ROOM_KEY` | Vacío | Clave opcional para crear salas. Los invitados solo necesitan el código. |
| `ROOM_CODE_LENGTH` | `8` | Longitud inicial del código, de 4 a 9 dígitos. |
| `MAX_SESSIONS`, `SESSION_IDLE_MINUTES` | `100`, `30` | Sesiones simultáneas y minutos de inactividad antes de liberar el cupo. Abrir la página inicia una sesión. |
| `MAX_ROOMS`, `ROOM_IDLE_HOURS` | `32`, `24` | Salas almacenadas y horas sin actividad hasta eliminarlas. |
| `SESSIONS_PER_MINUTE`, `ROOMS_PER_MINUTE`, `JOINS_PER_MINUTE` | `20`, `5`, `20` | Intentos por IP de abrir sesión, crear sala y unirse, respectivamente. |
| `ACTIONS_PER_MINUTE`, `READS_PER_MINUTE` | `120`, `240` | Solicitudes POST y GET por sesión. Mantén al menos 100 lecturas para la sincronización. |
| `PRIVATE_DECKS` | Desactivado | [El Compose privado](docs/barajas-privadas.md) lo activa y monta las barajas. Todo visitante puede descargar las imágenes habilitadas. |

## Cloudflare Tunnel sin SSO

Si `cloudflared` corre en el host, apunta el túnel a `http://127.0.0.1:8080`, conserva el enlace local, exige HTTPS, activa `COOKIE_SECURE=1` y excluye `/api/*` de la caché. Define una clave de creación y limita las solicitudes en Cloudflare. Cualquiera con acceso al sitio puede abrir una sesión.

Configura `TRUSTED_CF_PROXY` solo si el origen está aislado y conoces la IP que Apache ve para el conector. Sin esa opción los usuarios del túnel comparten los límites por IP. Consulta las [precauciones de Cloudflare sobre cabeceras de visitante](https://developers.cloudflare.com/fundamentals/reference/http-headers/#trust-visitor-ip-headers).

## Verificación

```sh
docker compose ps
docker compose exec -T app php < tests/rules.php
python3 tests/api.py
docker compose stop
```

Las pruebas usan la configuración local inicial y crean salas de prueba. `docker compose stop` conserva el volumen. Las migraciones se aplican al arrancar. Al actualizar desde una versión sin registro de sesiones, termina las partidas antes de reiniciar.

Consulta las [licencias de los recursos](THIRD_PARTY_NOTICES.md). Para contribuir, abre una rama desde `develop` y dirige allí el pull request. Reserva `main` para versiones verificadas.
