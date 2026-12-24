<?php
declare(strict_types=1);
require __DIR__.'/../src/DeckAssets.php';

header('Cache-Control: private, no-store');
$id = $_GET['pack'] ?? null;
$path = $_GET['asset'] ?? null;
$image = is_string($id) && is_string($path) ? DeckAssets::privateImage($id, $path) : null;
if ($image === null) {
    http_response_code(404);
    exit;
}
[$file,$mime] = $image;
header('Content-Type: '.$mime);
readfile($file);
