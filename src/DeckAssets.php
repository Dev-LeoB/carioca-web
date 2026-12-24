<?php
declare(strict_types=1);

final class DeckAssets
{
    private const MAPS = [
        'faces'=>'/^(?:(?:A|[2-9]|10|J|Q|K)[HSDC]|JOKER)$/D',
        'contrast'=>'/^(?:(?:A|[2-9]|10|J|Q|K)[HSDC]|JOKER)$/D',
        'jokers'=>'/^[HSDC]$/D',
        'backs'=>'/^(?:red|blue|orange|green)$/D',
        'contrast_backs'=>'/^(?:red|blue|orange|green)$/D',
    ];

    public static function catalog(): array
    {
        $directory = __DIR__.'/../public/assets/cards';
        $packs = self::discover($directory);
        if (getenv('PRIVATE_DECKS') === '1') {
            foreach (self::discover('/var/www/custom-decks') as $id => $pack) {
                $packs['private-'.$id] = $pack;
            }
        }
        $catalog = [];
        foreach ($packs as $publicId => $pack) {
            $url = fn(string $path) => $pack['private']
                ? '/private-card.php?'.http_build_query(['pack'=>$pack['id'], 'asset'=>$path])
                : '/assets/cards/'.$pack['id'].'/'.$path;
            $entry = ['name'=>$pack['name'], 'aspect_ratio'=>$pack['aspect'], 'back'=>$pack['back'] ? $url($pack['back']) : null];
            foreach (self::MAPS as $section => $pattern) {
                $entry[$section] = (object)array_map($url, $pack[$section]);
            }
            $catalog[$publicId] = $entry;
        }
        return $catalog;
    }

    public static function privateImage(string $id, string $path): ?array
    {
        if (getenv('PRIVATE_DECKS') !== '1') {
            return null;
        }
        $pack = self::load('/var/www/custom-decks', $id, true);
        if ($pack === null) {
            return null;
        }
        foreach (['back', ...array_keys(self::MAPS)] as $section) {
            if (in_array($path, (array)$pack[$section], true)) {
                return self::image($pack['directory'], $path, $pack['aspect']);
            }
        }
        return null;
    }

    private static function discover(string $root): array
    {
        $packs = [];
        foreach (glob($root.'/*/manifest.json') ?: [] as $manifest) {
            $id = basename(dirname($manifest));
            $pack = self::load($root, $id, $root === '/var/www/custom-decks');
            if ($pack !== null) {
                $packs[$id] = $pack;
            }
        }
        return $packs;
    }

    private static function load(string $root, string $id, bool $private): ?array
    {
        $base = realpath($root);
        if ($base === false || !preg_match('/^[a-z0-9][a-z0-9-]{0,39}$/D', $id) || (!$private && str_starts_with($id,'private-'))) {
            return null;
        }
        $directory = $base.'/'.$id;
        $manifest = $directory.'/manifest.json';
        if (realpath($directory) !== $directory || !is_file($manifest) || realpath($manifest) !== $manifest || filesize($manifest) > 65536) {
            return null;
        }
        $pack = json_decode(file_get_contents($manifest), true);
        $aspect = $pack['aspect_ratio'] ?? [];
        if (($pack['id'] ?? null) !== $id || !is_string($pack['name'] ?? null) || $pack['name'] === '' ||
            !is_array($aspect) || !array_is_list($aspect) || count($aspect) !== 2 ||
            !is_int($aspect[0]) || !is_int($aspect[1]) || min($aspect) < 1 || max($aspect) > 4096) {
            return null;
        }
        $back = self::image($directory, $pack['back'] ?? null, $aspect) ? $pack['back'] : null;
        $result = compact('directory','id','aspect','back','private') + ['name'=>$pack['name']];
        foreach (self::MAPS as $section => $pattern) {
            $result[$section] = [];
            foreach ((array)($pack[$section] ?? []) as $key => $path) {
                if (preg_match($pattern, (string)$key) && self::image($directory, $path, $aspect)) {
                    $result[$section][$key] = $path;
                }
            }
        }
        return $result;
    }

    private static function image(string $directory, mixed $path, array $aspect): ?array
    {
        if (!is_string($path) || !preg_match('~^(?:(?:faces|backs|contrast)/)?[a-zA-Z0-9_-]+\.(?:webp|png)$~D', $path)) {
            return null;
        }
        $file = $directory.'/'.$path;
        if (!is_file($file) || realpath($file) !== $file || filesize($file) > 4*1024*1024) {
            return null;
        }
        $size = @getimagesize($file);
        $mime = str_ends_with($path,'.png') ? 'image/png' : 'image/webp';
        return $size && $size['mime'] === $mime && max($size[0],$size[1]) <= 4096 &&
            $size[0]*$aspect[1] === $size[1]*$aspect[0] ? [$file,$mime] : null;
    }
}
