<?php
declare(strict_types=1);
require __DIR__.'/../src/DeckAssets.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
echo json_encode((object)DeckAssets::catalog(), JSON_INVALID_UTF8_SUBSTITUTE);
