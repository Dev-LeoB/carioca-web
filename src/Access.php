<?php
declare(strict_types=1);

final class Access
{
    private const LIMITS = [
        // Default, minimum and maximum accepted at startup.
        'MAX_SESSIONS' => [100, 1, 100000],
        'SESSION_IDLE_MINUTES' => [30, 1, 43200],
        'MAX_ROOMS' => [32, 1, 10000],
        'ROOM_IDLE_HOURS' => [24, 1, 720],
        'ROOM_CODE_LENGTH' => [8, 4, 9],
        'SESSIONS_PER_MINUTE' => [20, 1, 10000],
        'ROOMS_PER_MINUTE' => [5, 1, 10000],
        'JOINS_PER_MINUTE' => [20, 1, 10000],
        'ACTIONS_PER_MINUTE' => [120, 1, 10000],
        'READS_PER_MINUTE' => [240, 100, 10000],
    ];

    public static function limit(string $name): int
    {
        [$default, $min, $max] = self::LIMITS[$name];
        $raw = getenv($name);
        if ($raw === false) return $default;
        $value = filter_var($raw, FILTER_VALIDATE_INT, ['options'=>['min_range'=>$min,'max_range'=>$max]]);
        if ($value === false) throw new RuntimeException("$name debe estar entre $min y $max.");
        return $value;
    }

    public static function validateConfig(): void
    {
        foreach (self::LIMITS as $name => $_) self::limit($name);
        $proxies = array_filter([(string)getenv('TRUSTED_CF_PROXY'), (string)getenv('TRUSTED_PROXY')], 'strlen');
        if (count($proxies) > 1) {
            throw new RuntimeException('Elige TRUSTED_CF_PROXY o TRUSTED_PROXY, solo uno.');
        }
        foreach ($proxies as $proxy) {
            if (!filter_var($proxy, FILTER_VALIDATE_IP)) {
                throw new RuntimeException('El proxy debe tener una IP válida.');
            }
        }
        foreach (['COOKIE_SECURE','REQUIRE_HTTPS'] as $flag) {
            if (!in_array((string)getenv($flag), ['', '0', '1'], true)) {
                throw new RuntimeException("$flag debe ser 0 o 1.");
            }
        }
        if (getenv('REQUIRE_HTTPS') === '1' && !$proxies) {
            throw new RuntimeException('Esta imagen sirve HTTP. Configura un proxy para exigir HTTPS.');
        }
        $host = (string)getenv('PUBLIC_HOST');
        if ($host !== '' && !filter_var($host, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME)) {
            throw new RuntimeException('PUBLIC_HOST debe contener solo el nombre de dominio.');
        }
    }

    private static function clientHeader(): ?string
    {
        $peer = $_SERVER['REMOTE_ADDR'];
        if ($peer === getenv('TRUSTED_CF_PROXY')) return 'HTTP_CF_CONNECTING_IP';
        if ($peer === getenv('TRUSTED_PROXY')) return 'HTTP_X_REAL_IP';
        return null;
    }

    public static function address(): string
    {
        $header = self::clientHeader();
        $client = $header ? ($_SERVER[$header] ?? '') : '';
        return filter_var($client, FILTER_VALIDATE_IP) ? inet_ntop(inet_pton($client)) : $_SERVER['REMOTE_ADDR'];
    }

    public static function secure(): bool
    {
        return getenv('COOKIE_SECURE') === '1' || getenv('REQUIRE_HTTPS') === '1' ||
            ($_SERVER['HTTPS'] ?? '') === 'on' ||
            (self::clientHeader() !== null && ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    }

    public static function rate(string $scope, string $key, string $setting): void
    {
        $now = time();
        $bucket = hash('sha256', $scope.'|'.$key.'|'.intdiv($now, 60));
        query('INSERT INTO rate_limits VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE hits=hits+1', [$bucket,$now+60]);
        if ((int)query('SELECT hits FROM rate_limits WHERE bucket=?', [$bucket])->fetchColumn() > self::limit($setting)) {
            header('Retry-After: '.(60-$now%60));
            throw new GameError('Demasiadas solicitudes. Intenta en un minuto.', 429);
        }
    }

    public static function csrf(string $token): string
    {
        return hash_hmac('sha256', 'carioca-csrf-v1', $token);
    }

    public static function cookie(string $name, string $value, int $expires): void
    {
        setcookie($name, $value, [
            'expires'=>$expires, 'path'=>'/', 'httponly'=>true, 'samesite'=>'Strict',
            'secure'=>self::secure(),
        ]);
    }

    public static function token(): string
    {
        $token = $_COOKIE['carioca_guest'] ?? '';
        if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/D', $token)) return '';
        $hash = hash('sha256',$token);
        $now = time();
        $expires = query('SELECT expires FROM guest_sessions WHERE token_hash=?',[$hash])->fetchColumn();
        if ($expires <= $now) return '';
        $next = $now + self::limit('SESSION_IDLE_MINUTES')*60;
        if ($next - $expires >= 5) {
            query('UPDATE guest_sessions SET expires=? WHERE token_hash=? AND expires=?',[$next,$hash,$expires]);
        }
        return $token;
    }

    public static function issue(): string
    {
        self::rate('session',self::address(),'SESSIONS_PER_MINUTE');
        $token = bin2hex(random_bytes(32));
        transaction(function () use ($token) {
            // Serialize admissions only. Polls and actions never acquire this lock.
            query("SELECT resource FROM capacity_locks WHERE resource='sessions' FOR UPDATE");
            $now = time();
            $active = query('SELECT COUNT(*) FROM guest_sessions WHERE expires>?',[$now])->fetchColumn();
            check($active < self::limit('MAX_SESSIONS'), 'No quedan sesiones disponibles. Vuelve a intentarlo más tarde.',503);
            query('INSERT INTO guest_sessions VALUES (?,?)',[hash('sha256',$token),$now+self::limit('SESSION_IDLE_MINUTES')*60]);
        });
        self::cookie('carioca_guest',$token,time()+86400*30);
        return $token;
    }
}
