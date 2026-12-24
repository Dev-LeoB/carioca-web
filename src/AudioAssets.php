<?php
declare(strict_types=1);

final class AudioAssets
{
    private const ROOT = '/var/www/custom-audio';
    private const TYPES = ['mp3'=>'audio/mpeg', 'ogg'=>'audio/ogg'];

    private static function builtin(): array
    {
        return json_decode(file_get_contents(__DIR__.'/../public/assets/sounds/manifest.json'), true, flags: JSON_THROW_ON_ERROR);
    }

    private static function custom(): array
    {
        $manifest = self::ROOT.'/manifest.json';
        if (getenv('CUSTOM_AUDIO') !== '1' || realpath($manifest) !== $manifest ||
            !is_file($manifest) || !is_readable($manifest) || filesize($manifest) > 16384) {
            return [];
        }
        $data = json_decode(file_get_contents($manifest), true, 8);
        return is_array($data) ? $data : [];
    }

    private static function file(mixed $path, bool $music): ?array
    {
        $directory = $music ? 'music/' : 'effects/';
        if (!is_string($path) || !str_starts_with($path, $directory) ||
            !preg_match('~^(?:music|effects)/[A-Za-z0-9_-]{1,100}\.(mp3|ogg)$~D', $path, $match)) {
            return null;
        }
        $file = self::ROOT.'/'.$path;
        if (realpath($file) !== $file || !is_file($file) || !is_readable($file)) return null;
        $size = filesize($file);
        if (!$size || $size > ($music ? 32 : 2)*1024*1024) return null;
        $mime = self::TYPES[$match[1]];
        if ((new finfo(FILEINFO_MIME_TYPE))->file($file) !== $mime) return null;
        return compact('file','size','mime');
    }

    public static function catalog(): array
    {
        $base = self::builtin();
        $custom = self::custom();
        $events = [];
        foreach ($base['events'] as $event => $filename) {
            $events[$event] = self::file($custom['events'][$event] ?? null, false)
                ? '/sounds.php?event='.$event : '/assets/sounds/'.$filename;
        }
        $music = self::file($custom['music'] ?? null, true) ? '/sounds.php?event=music' : null;
        return ['events'=>$events, 'volume'=>$base['volume'], 'music'=>$music];
    }

    public static function track(string $event): ?array
    {
        $custom = self::custom();
        if ($event === 'music') return self::file($custom['music'] ?? null, true);
        if (!isset(self::builtin()['events'][$event])) return null;
        return self::file($custom['events'][$event] ?? null, false);
    }

    // Browsers can probe the start of a track, seek or request its last bytes.
    public static function byteRange(string $header, int $size): ?array
    {
        if (!preg_match('/^bytes=(\d*)-(\d*)$/D', $header, $match)) return null;
        if ($match[1] === '') {
            $start = max(0, $size - (int)$match[2]);
            $end = $size-1;
        } else {
            $start = (int)$match[1];
            $end = $match[2] === '' ? $size-1 : min($size-1, (int)$match[2]);
        }
        return $start <= $end ? [$start,$end] : null;
    }
}
