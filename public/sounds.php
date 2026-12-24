<?php
declare(strict_types=1);
require __DIR__.'/../src/AudioAssets.php';

header('Cache-Control: private, no-store');
if (!in_array($_SERVER['REQUEST_METHOD'], ['GET','HEAD'], true)) {
    header('Allow: GET, HEAD');
    http_response_code(405);
    exit;
}
if (!isset($_GET['event'])) {
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(AudioAssets::catalog(), JSON_THROW_ON_ERROR);
    exit;
}
$event = $_GET['event'];
$track = is_string($event) ? AudioAssets::track($event) : null;
if (!$track) {
    http_response_code(404);
    exit;
}
$size = $track['size'];
$start = 0;
$end = $size-1;
header('Accept-Ranges: bytes');
if (isset($_SERVER['HTTP_RANGE'])) {
    $range = AudioAssets::byteRange($_SERVER['HTTP_RANGE'], $size);
    if (!$range) {
        header("Content-Range: bytes */$size", true, 416);
        exit;
    }
    [$start,$end] = $range;
    header("Content-Range: bytes $start-$end/$size", true, 206);
}
header('Content-Type: '.$track['mime']);
header('Content-Length: '.($end-$start+1));
if ($_SERVER['REQUEST_METHOD'] !== 'HEAD') {
    $input = fopen($track['file'], 'rb');
    stream_copy_to_stream($input, fopen('php://output','wb'), $end-$start+1, $start);
}
