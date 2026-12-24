<?php
declare(strict_types=1);
require __DIR__.'/../../src/bootstrap.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
try {
    $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
    $method = $_SERVER['REQUEST_METHOD'];
    $site = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'none';
    check(in_array($site,['none','same-origin'],true), 'La API solo acepta solicitudes del mismo origen.',403);
    $token = $path === '/api/health' ? '' : Access::token();
    if ($method === 'GET' && $token !== '') Access::rate('read',$token,'READS_PER_MINUTE');
    if ($method === 'GET' && $path === '/api/health') {
        query('SELECT id FROM rooms LIMIT 1');
        $result = ['ok'=>true];
    } elseif ($method === 'GET' && $path === '/api/session') {
        if ($token === '') {
            $token = Access::issue();
        }
        $active = $_COOKIE['carioca_room'] ?? '';
        $result = [
            'requiresKey'=>(string)getenv('CREATE_ROOM_KEY') !== '',
            'csrf'=>Access::csrf($token),
            'room'=>is_string($active) && preg_match('/^[a-f0-9]{32}$/D',$active) ? $active : null,
            'modifiers'=>Rules::MODIFIERS,
            'avatars'=>Rooms::AVATARS,
        ];
    } else {
        check($token !== '', 'Tu sesión caducó. Recarga la página para volver a entrar.', 401);
        $data = [];
        if ($method === 'POST') {
            Access::rate('mutation',$token,'ACTIONS_PER_MINUTE');
            check(hash_equals(Access::csrf($token),$_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''), 'Sesión o protección CSRF inválida.', 403);
            check(strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE'] ?? '')[0])) === 'application/json', 'Usa JSON.', 415);
            check((int)($_SERVER['CONTENT_LENGTH'] ?? 0) <= 32768, 'Solicitud demasiado grande.', 413);
            $body = file_get_contents('php://input', length: 32769);
            check(strlen($body) <= 32768, 'Solicitud demasiado grande.', 413);
            $data = json_decode($body,true,32,JSON_THROW_ON_ERROR);
            check(is_array($data), 'Objeto JSON inválido.', 400);
        }
        if ($method === 'POST' && in_array($path,['/api/rooms','/api/rooms/join'],true)) {
            Access::rate($path,Access::address(),$path === '/api/rooms' ? 'ROOMS_PER_MINUTE' : 'JOINS_PER_MINUTE');
            $result = $path === '/api/rooms' ? Rooms::create($data,$token) : Rooms::join($data,$token);
            Access::cookie('carioca_room',$result['id'],time()+86400*30);
        } elseif (preg_match('~^/api/(rooms|games)/([a-f0-9]{32})(?:/([a-z_]+))?$~D',$path,$matches)) {
            $id = $matches[2];
            $route = $matches[3] ?? 'state';
            $allowed = $method === 'GET' ? ['state','events'] : ($method === 'POST' ? ['start','leave','settings','kick','transfer','rematch','actions','preview','hints'] : []);
            check(in_array($route,$allowed,true), 'Método o ruta desconocida.', 405);
            if ($method === 'GET') {
                $data = $_GET;
            }
            $result = Rooms::access($id,$token,$route,$data);
            if ($route === 'leave') {
                Access::cookie('carioca_room','',1);
            }
        } else {
            throw new GameError('Ruta desconocida.',404);
        }
    }
    echo json($result);
} catch (GameError $error) {
    http_response_code($error->getCode());
    echo json(['error'=>$error->getMessage()]);
} catch (JsonException $error) {
    http_response_code(400);
    echo json(['error'=>'JSON inválido.']);
} catch (Throwable $error) {
    error_log('Carioca API: '.get_class($error).' at '.$error->getFile().':'.$error->getLine());
    http_response_code(500);
    echo json(['error'=>'Error interno. Reintenta en un momento.']);
}
