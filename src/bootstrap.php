<?php
declare(strict_types=1);

final class GameError extends RuntimeException {}

function check(bool $ok, string $message, int $status = 422): void
{
    if (!$ok) {
        throw new GameError($message, $status);
    }
}

function db(): PDO
{
    static $db;
    return $db ??= new PDO(
        'mysql:host=db;dbname=carioca;charset=utf8mb4', 'carioca',
        getenv('DB_PASSWORD') ?: 'carioca-local-db',
        [PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
}

function json(mixed $value): string
{
    return json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
}

function query(string $sql, array $parameters = []): PDOStatement
{
    $statement = db()->prepare($sql);
    $statement->execute($parameters);
    return $statement;
}

function ident(): string
{
    return bin2hex(random_bytes(16));
}

function transaction(callable $operation): mixed
{
    db()->beginTransaction();
    try {
        $result = $operation();
        db()->commit();
        return $result;
    } catch (Throwable $error) {
        db()->rollBack();
        throw $error;
    }
}

require __DIR__.'/Access.php';
require __DIR__.'/Rules.php';
require __DIR__.'/Game.php';
require __DIR__.'/Rooms.php';
