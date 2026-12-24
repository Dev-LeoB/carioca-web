<?php
declare(strict_types=1);

foreach (file('/proc/net/route', FILE_IGNORE_NEW_LINES) ?: [] as $line) {
    $fields = preg_split('/\s+/', trim($line));
    if (($fields[1] ?? '') === '00000000' && preg_match('/^[0-9A-F]{8}$/iD', $fields[2] ?? '') && hexdec($fields[2]) > 0) {
        echo inet_ntop(pack('V', hexdec($fields[2])));
        exit;
    }
}
throw new RuntimeException('No se encontró la puerta de enlace de Docker. Configura la IP del proxy explícitamente.');
