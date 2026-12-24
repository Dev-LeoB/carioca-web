#!/bin/sh
set -eu

# Resolve the Linux bridge gateway once, before both PHP and Apache read it.
if [ "${TRUSTED_CF_PROXY:-}" = host ] || [ "${TRUSTED_PROXY:-}" = host ]; then
    if [ "${BIND_IP:-}" != 127.0.0.1 ]; then
        echo "El modo host requiere BIND_IP=127.0.0.1." >&2
        exit 1
    fi
    gateway=$(php /var/www/gateway.php)
    if [ "${TRUSTED_CF_PROXY:-}" = host ]; then export TRUSTED_CF_PROXY="$gateway"; fi
    if [ "${TRUSTED_PROXY:-}" = host ]; then export TRUSTED_PROXY="$gateway"; fi
fi
php /var/www/src/migrate.php
exec docker-php-entrypoint "$@"
