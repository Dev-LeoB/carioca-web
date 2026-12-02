<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';

while (true) {
    try {
        Rooms::sweep();
    } catch (Throwable $error) {
        error_log('Carioca worker: '.get_class($error));
    }
    sleep(3);
}
