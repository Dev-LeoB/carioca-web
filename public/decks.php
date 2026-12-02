<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
$packs = [];
foreach (glob(__DIR__.'/assets/cards/*/manifest.json') as $file) {
    $id = basename(dirname($file));
    $pack = json_decode(file_get_contents($file), true);
    if (!preg_match('/^[a-z0-9-]+$/D', $id) || ($pack['id'] ?? null) !== $id || !is_string($pack['name'] ?? null)) {
        continue;
    }
    $aspect = $pack['aspect_ratio'] ?? [];
    if (!is_array($aspect) || count($aspect) !== 2 || !is_int($aspect[0] ?? null) || !is_int($aspect[1] ?? null) || min($aspect) < 1) {
        continue;
    }
    $asset = function (mixed $path) use ($file, $id, $aspect): ?string {
        if (!is_string($path) || !preg_match('~^(?:faces/)?[a-zA-Z0-9_-]+\.(?:webp|png)$~D', $path)) {
            return null;
        }
        $location = dirname($file).'/'.$path;
        $real = realpath($location);
        if ($real === false || !str_starts_with($real, dirname($file).'/') || !is_file($real)) {
            return null;
        }
        $size = @getimagesize($real);
        return $size && $size[0]*$aspect[1] === $size[1]*$aspect[0] ? "/assets/cards/$id/$path" : null;
    };
    $faces = [];
    foreach (($pack['faces'] ?? []) as $key => $path) {
        if (preg_match('/^(?:(?:A|[2-9]|10|J|Q|K)[HSDC]|JOKER)$/D', (string)$key) && ($url = $asset($path))) {
            $faces[$key] = $url;
        }
    }
    $packs[$id] = ['name'=>$pack['name'],'back'=>$asset($pack['back'] ?? null),'faces'=>(object)$faces];
}
echo json_encode((object)$packs, JSON_INVALID_UTF8_SUBSTITUTE);
