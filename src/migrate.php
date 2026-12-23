<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';

Access::validateConfig();
foreach (glob(__DIR__.'/../migrations/*.sql') as $file) {
    foreach (explode(';', file_get_contents($file)) as $sql) {
        if (trim($sql) !== '') {
            db()->exec($sql);
        }
    }
}
