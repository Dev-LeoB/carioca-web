<?php
declare(strict_types=1);

final class Rooms
{
    public const AVATARS = ['♠','♥','♦','♣','★','☾','☀','✿','🦊','🐱','🐶','🐸','🐻','🐼','🦉','🐧','🦋','🌵','🍀','🍉','🎲','🚀','👻','🤖'];

    private static function guest(array $data, string $token): array
    {
        $name = $data['name'] ?? '';
        $icon = $data['icon'] ?? '';
        check(is_string($name) && preg_match('/^[\p{L}\p{M}\p{N}\p{Zs}_.-]{1,24}$/uD', trim($name)), 'Usa un nombre de 1 a 24 letras o números.');
        check(in_array($icon, self::AVATARS, true), 'Icono inválido.');
        return ['name'=>trim($name),'icon'=>$icon,'token'=>hash('sha256',$token),'seen'=>time(),'left'=>false];
    }

    public static function create(array $data, string $token): array
    {
        $key = (string)getenv('CREATE_ROOM_KEY');
        check($key === '' || (is_string($data['key'] ?? null) && hash_equals($key,$data['key'])), 'Clave de creación incorrecta.', 403);
        $player = self::guest($data, $token);
        return transaction(function () use ($player) {
            query("SELECT resource FROM capacity_locks WHERE resource='rooms' FOR UPDATE");
            $count = query('SELECT COUNT(*) FROM rooms')->fetchColumn();
            check($count < Access::limit('MAX_ROOMS'), 'No quedan salas disponibles. Intenta más tarde.', 503);
            return self::reserve($player);
        });
    }

    private static function reserve(array $player): array
    {
        $id = ident();
        $host = ident();
        $room = ['status'=>'waiting','host'=>$host,'players'=>[$host=>$player],'rules'=>Rules::config(),'game'=>null];
        $occupancy = query('SELECT CHAR_LENGTH(code) AS length, COUNT(*) AS total FROM rooms GROUP BY length')->fetchAll(PDO::FETCH_KEY_PAIR);
        $length = Access::limit('ROOM_CODE_LENGTH');
        while ($length < 9 && ($occupancy[$length] ?? 0) >= (10 ** $length)*0.7) {
            $length++;
        }
        for ($i = 0; $i < 12; $i++) {
            $code = str_pad((string)random_int(0, 10 ** $length-1), $length, '0', STR_PAD_LEFT);
            try {
                query('INSERT INTO rooms (id,code,updated_at,state) VALUES (?,?,?,?)', [$id,$code,time(),json($room)]);
                return self::view($room, $host, ['id'=>$id,'code'=>$code,'version'=>1]);
            } catch (PDOException $error) {
                if (($error->errorInfo[1] ?? null) !== 1062) {
                    throw $error;
                }
            }
        }
        throw new GameError('No se pudo reservar código. Reintenta.', 503);
    }

    public static function join(array $data, string $token): array
    {
        $code = $data['code'] ?? '';
        check(is_string($code) && preg_match('/^\d{4,9}$/D', $code), 'Código de sala inválido.');
        $player = self::guest($data, $token);
        return transaction(function () use ($code,$player,$token) {
            $row = self::lock($code, true);
            $room = self::read($row);
            $id = self::member($room, $token);
            if ($id === null) {
                check($room['status'] === 'waiting', 'La partida ya empezó.', 409);
                check(count($room['players']) < $room['rules']['capacity'], 'Sala llena.', 409);
                $id = ident();
                $room['players'][$id] = $player;
                self::save($row, $room, ['type'=>'player_joined','player'=>$id]);
            }
            return self::view($room, $id, $row);
        });
    }

    private static function lock(string $key, bool $code = false): array
    {
        $row = query($code ? 'SELECT * FROM rooms WHERE code=? FOR UPDATE' : 'SELECT * FROM rooms WHERE id=? FOR UPDATE', [$key])->fetch(PDO::FETCH_ASSOC);
        check((bool)$row, 'Sala no encontrada o caducada.', 404);
        return $row;
    }

    private static function read(array $row): array
    {
        return json_decode($row['state'], true, flags: JSON_THROW_ON_ERROR);
    }

    private static function member(array $room, string $token): ?string
    {
        if ($token === '') {
            return null;
        }
        $hash = hash('sha256', $token);
        foreach ($room['players'] as $id => $player) {
            if (!$player['left'] && hash_equals($player['token'], $hash)) {
                return $id;
            }
        }
        return null;
    }

    private static function save(array &$row, array $room, ?array $event): void
    {
        if ($event !== null) {
            $row['version']++;
            query('INSERT INTO events VALUES (?,?,?)', [$row['id'],$row['version'],json($event)]);
            if ($row['version'] % 64 === 0) {
                query('DELETE FROM actions WHERE room_id=? AND version<?', [$row['id'],max(0,$row['version']-256)]);
                query('DELETE FROM events WHERE room_id=? AND version<?', [$row['id'],max(0,$row['version']-256)]);
            }
        }
        $row['updated_at'] = time();
        query('UPDATE rooms SET version=?, updated_at=?, state=? WHERE id=?', [$row['version'],$row['updated_at'],json($room),$row['id']]);
    }

    private static function view(array $room, string $id, array $row): array
    {
        $game = $room['game'];
        $players = [];
        $now = time();
        foreach ($room['players'] as $pid => $player) {
            $connected = Game::connected($player, $now);
            $out = isset($game['out'][$pid]);
            $players[] = [
                'id'=>$pid,'name'=>$player['name'],'icon'=>$player['icon'],'connected'=>$connected,'out'=>$out,
                'remaining'=>$out ? 0 : count($game['hands'][$pid] ?? []),
                'seconds'=>$connected || $out ? null : max(0, $player['seen']+8+$room['rules']['seconds']-$now),
            ];
        }
        if ($game) {
            $game = [
                'dealId'=>$game['dealId'] ?? null,
                'round'=>$game['round'], 'phase'=>$game['phase'], 'turn'=>$game['turn'], 'results'=>$game['results'],
                'dealer'=>$game['order'][$game['dealer']], 'order'=>$game['order'],
                'hand'=>isset($game['out'][$id]) ? [] : ($game['hands'][$id] ?? []), 'melds'=>$game['melds'],
                'deckCount'=>count($game['deck']), 'discard'=>$game['discard'] ? end($game['discard']) : null,
                'opened'=>isset($game['opened'][$id]),
                'canAdd'=>($game['opened'][$id] ?? PHP_INT_MAX) < $game['serial'],
            ];
        }
        return [
            'id'=>$row['id'],'code'=>$row['code'],'version'=>(int)$row['version'],'status'=>$room['status'],
            'host'=>$room['host'],'players'=>$players,'you'=>$id,'game'=>$game,'rules'=>$room['rules'],
        ];
    }

    public static function access(string $key, string $token, string $route, array $data): array
    {
        return transaction(function () use ($key,$token,$route,$data) {
            $row = self::lock($key);
            $room = self::read($row);
            $id = self::member($room,$token);
            check($id !== null, 'Tu sesión no pertenece a esta sala.', 403);
            $now = time();
            if (Game::tick($room,$now)) {
                self::save($row,$room,['type'=>'absence']);
            }
            if ($room['players'][$id]['seen'] !== $now) {
                $room['players'][$id]['seen'] = $now;
                self::save($row,$room,null);
            }
            if ($route === 'state' || $route === 'events') {
                $after = max(0, (int)($data['after'] ?? 0));
                $events = [];
                if ($route === 'events') {
                    $rows = query('SELECT version,event FROM events WHERE room_id=? AND version>? ORDER BY version LIMIT 64', [$key,$after])->fetchAll(PDO::FETCH_ASSOC);
                    foreach ($rows as $item) {
                        $events[] = ['version'=>(int)$item['version']] + json_decode($item['event'], true, flags: JSON_THROW_ON_ERROR);
                    }
                }
                $view = self::view($room,$id,$row);
                return $route === 'events' ? ['state'=>$view,'events'=>$events,'reset'=>$after < $view['version'] && (count($events) !== $view['version']-$after || $events[0]['version'] !== $after+1)] : $view;
            }
            if ($route === 'preview' || $route === 'hints') {
                check($room['game'] !== null, 'Aún no empieza la partida.', 409);
                $cards = $data['cards'] ?? [];
                check(is_array($cards), 'Selección inválida.');
                check($route !== 'hints' || $room['rules']['guides'], 'La sala desactivó las guías.', 403);
                return Game::legal($room,$id,$cards,$route === 'hints');
            }
            $actionId = $data['action_id'] ?? '';
            check(is_string($actionId) && preg_match('/^[\w-]{16,64}$/D', $actionId), 'Identificador de acción inválido.', 400);
            $fingerprint = hash('sha256', json([$route,$data]));
            $prior = query('SELECT fingerprint,version FROM actions WHERE room_id=? AND player_id=? AND action_id=?', [$key,$id,$actionId])->fetch(PDO::FETCH_ASSOC);
            if ($prior) {
                check(hash_equals($prior['fingerprint'],$fingerprint), 'El identificador ya corresponde a otra acción.', 409);
                return self::view($room,$id,$row) + ['appliedVersion'=>(int)$prior['version']];
            }
            check(($data['expected_version'] ?? null) === (int)$row['version'], 'El estado cambió. Actualiza y reintenta.', 409);
            $payload = $data['payload'] ?? [];
            check(is_array($payload), 'Datos inválidos.', 400);
            $event = ['type'=>$route,'player'=>$id];
            switch ($route) {
                case 'leave':
                    if ($room['status'] === 'waiting') {
                        unset($room['players'][$id]);
                        if (!$room['players']) {
                            query('DELETE FROM rooms WHERE id=?', [$key]);
                            return ['left'=>true];
                        }
                        if ($room['host'] === $id) {
                            $room['host'] = array_key_first($room['players']);
                        }
                    } else {
                        $room['players'][$id]['left'] = true;
                        if (!array_filter($room['players'], fn($player) => !$player['left'])) {
                            query('DELETE FROM rooms WHERE id=?', [$key]);
                            return ['left'=>true];
                        }
                        Game::tick($room,$now);
                    }
                    break;
                case 'settings':
                case 'start':
                case 'kick':
                case 'transfer':
                    check($room['host'] === $id, 'Solo el anfitrión puede hacerlo.', 403);
                    check($room['status'] === 'waiting', 'La configuración está congelada.', 409);
                    if ($route === 'settings') {
                        $rules = Rules::config($payload);
                        check($rules['capacity'] >= count($room['players']), 'La capacidad es menor que el número de jugadores.');
                        $room['rules'] = $rules;
                    } elseif ($route === 'start') {
                        Game::start($room,$now);
                    } else {
                        $target = $payload['player'] ?? '';
                        check(is_string($target) && $target !== $id && isset($room['players'][$target]), 'Jugador inválido.');
                        if ($route === 'kick') {
                            unset($room['players'][$target]);
                        } else {
                            $room['host'] = $target;
                        }
                    }
                    break;
                case 'rematch':
                    check($room['status'] === 'finished' && ($room['host'] === $id || !Game::connected($room['players'][$room['host']], $now)), 'El anfitrión puede abrir otra partida.', 403);
                    $room['players'] = array_filter($room['players'], fn($p) => !$p['left']);
                    $room['host'] = $id;
                    $room['status'] = 'waiting';
                    $room['game'] = null;
                    break;
                case 'actions':
                    $type = $data['type'] ?? '';
                    check(is_string($type), 'Acción inválida.', 400);
                    $event = Game::act($room,$id,$type,$payload,$now);
                    break;
                default:
                    throw new GameError('Ruta desconocida.', 404);
            }
            if ($event['type'] === 'confirm_discard') {
                return self::view($room,$id,$row) + ['confirmDiscard'=>true];
            }
            self::save($row,$room,$event);
            query('INSERT INTO actions VALUES (?,?,?,?,?)', [$key,$id,$actionId,$fingerprint,$row['version']]);
            return $route === 'leave' ? ['left'=>true] : self::view($room,$id,$row) + ['appliedVersion'=>(int)$row['version'],'event'=>$event];
        });
    }

    public static function sweep(): void
    {
        $now = time();
        query('DELETE FROM rate_limits WHERE expires < ?', [$now]);
        query('DELETE FROM guest_sessions WHERE expires <= ?', [$now]);
        query('DELETE FROM rooms WHERE updated_at < ?', [$now-3600*Access::limit('ROOM_IDLE_HOURS')]);
        $rooms = query("SELECT id FROM rooms WHERE JSON_VALUE(state, '$.status') IN ('playing','waiting')")->fetchAll(PDO::FETCH_COLUMN);
        foreach ($rooms as $key) {
            transaction(function () use ($key,$now) {
                $row = self::lock($key);
                $room = self::read($row);
                if (Game::tick($room,$now)) {
                    self::save($row,$room,['type'=>'absence']);
                }
                if ($room['status'] === 'waiting' && $now - $room['players'][$room['host']]['seen'] >= $room['rules']['seconds']+8) {
                    foreach ($room['players'] as $id => $player) {
                        if (Game::connected($player,$now)) {
                            $room['host'] = $id;
                            self::save($row,$room,['type'=>'transfer','player'=>$id]);
                            break;
                        }
                    }
                }
            });
        }
    }
}
