<?php
declare(strict_types=1);
require __DIR__.'/../../src/bootstrap.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
try {
    $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
    $method = $_SERVER['REQUEST_METHOD'];
    $token = Rooms::token();
    if ($method === 'GET' && $path === '/api/health') {
        query('SELECT id FROM rooms LIMIT 1');
        $result = ['ok'=>true];
    } elseif ($method === 'GET' && $path === '/api/session') {
        if ($token === '') {
            $token = bin2hex(random_bytes(32));
            Rooms::cookie('carioca_guest',$token,time()+86400*30);
        }
        $active = $_COOKIE['carioca_room'] ?? '';
        $result = ['csrf'=>Rooms::csrf($token),'room'=>preg_match('/^[a-f0-9]{32}$/D',$active) ? $active : null,'modifiers'=>Rules::MODIFIERS,'avatars'=>Rooms::AVATARS];
    } else {
        check($token !== '', 'Abre una sesión de invitado.', 401);
        $data = [];
        if ($method === 'POST') {
            check(hash_equals(Rooms::csrf($token),$_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''), 'Sesión o protección CSRF inválida.', 403);
            check(strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE'] ?? '')[0])) === 'application/json', 'Usa JSON.', 415);
            $body = file_get_contents('php://input', length: 32769);
            check(strlen($body) <= 32768, 'Solicitud demasiado grande.', 413);
            $data = json_decode($body,true,32,JSON_THROW_ON_ERROR);
            check(is_array($data), 'Objeto JSON inválido.', 400);
            Rooms::rate('mutation',$token,120,60);
        }
        if ($method === 'POST' && in_array($path,['/api/rooms','/api/rooms/join'],true)) {
            Rooms::rate($path,$_SERVER['REMOTE_ADDR'],30,60);
            $result = $path === '/api/rooms' ? Rooms::create($data,$token) : Rooms::join($data,$token);
            Rooms::cookie('carioca_room',$result['id'],time()+86400*30);
        } elseif (preg_match('~^/api/(rooms|games)/([a-f0-9]{32})(?:/([a-z_]+))?$~D',$path,$matches)) {
            [, $resource,$id] = $matches;
            $route = $matches[3] ?? 'state';
            $allowed = $method === 'GET' ? ['state','events'] : ($method === 'POST' ? ['start','leave','settings','kick','transfer','rematch','actions','preview','hints'] : []);
            check(in_array($route,$allowed,true), 'Método o ruta desconocida.', 405);
            if ($method === 'GET') {
                $data = $_GET;
            }
            $result = Rooms::access($id,$token,$route,$data);
            if ($route === 'leave') {
                Rooms::cookie('carioca_room','',1);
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
