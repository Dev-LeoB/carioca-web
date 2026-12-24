# Publicar Carioca mediante HTTPS

El navegador se conecta por HTTPS al proxy. El proxy termina TLS y conecta con Apache por HTTP en el equipo local o por una VPN. Mantén el puerto de Apache fuera de Internet.

`COOKIE_SECURE=1` marca las cookies con [Secure](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#secure). Los navegadores hacen una excepción para `localhost`. **`REQUIRE_HTTPS=1`** activa también las cookies seguras y devuelve **403** si la petición no llega por HTTPS desde el proxy configurado. La comprobación de salud interna de Docker sigue disponible. Configura la redirección de HTTP a HTTPS en el proxy si la necesitas.

## Cloudflare Quick Tunnel en el mismo equipo

En `.env` usa lo siguiente y elige una clave de creación de salas.

```dotenv
BIND_IP=127.0.0.1
PORT=8080
REQUIRE_HTTPS=1
TRUSTED_CF_PROXY=host
TRUSTED_PROXY=
PUBLIC_HOST=
```

```sh
docker compose up -d --build --wait
cloudflared tunnel --url http://127.0.0.1:8080
```

Comparte la URL HTTPS que imprime el conector. `host` resuelve la puerta de enlace de la red Docker local al iniciar. Solo necesitas identificar el equipo donde se ejecuta `cloudflared`. Este modo requiere `BIND_IP=127.0.0.1` y confía en los procesos de ese equipo. Si Docker usa otra red, indica la IP exacta del conector que recibe Apache.

El [túnel rápido](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) genera un nombre temporal y está pensado para pruebas. Para una instalación estable usa un túnel con nombre, fija `PUBLIC_HOST` al dominio, exige HTTPS y excluye `/api/*`, `/decks.php`, `/sounds.php*` y `/private-card.php*` de cualquier regla de caché. Los límites por IP usan [CF-Connecting-IP](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip) solo desde el conector de confianza.

## Proxy propio local o en una VPS

Ejemplo con el juego en `10.8.0.2` y la VPS en `10.8.0.1`, ambos dentro de la VPN. Ajusta las IP y permite el puerto 8080 solo desde la VPS por esa red.

```dotenv
BIND_IP=10.8.0.2
PORT=8080
REQUIRE_HTTPS=1
TRUSTED_PROXY=10.8.0.1
TRUSTED_CF_PROXY=
PUBLIC_HOST=cartas.ejemplo.org
```

En el servidor HTTPS de [Nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_set_header), sobrescribe las cabeceras con los datos de la conexión recibida.

```nginx
location / {
    proxy_pass http://10.8.0.2:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Real-IP $remote_addr;
}
```

Para Nginx en el mismo equipo cambia `BIND_IP` a `127.0.0.1`, `TRUSTED_PROXY` a `host` y `proxy_pass` a `http://127.0.0.1:8080`. Aplica los cambios con `docker compose up -d --wait`.

Elige un solo proxy de confianza. El servidor exige el valor exacto `https` en `X-Forwarded-Proto` y usa una sola IP válida para los límites. Ignora las listas de `X-Forwarded-For`. Si falta la IP del visitante, se comparte el límite del proxy.

## Comprobación

La URL pública debe cargar la mesa y `/api/health` debe devolver `{"ok":true}`. Una petición HTTP directa al puerto de la aplicación debe devolver 403. Sin SSO cualquier visitante puede iniciar sesión. Usa `CREATE_ROOM_KEY`, ajusta los cupos y limita el tráfico también en el proxy.
