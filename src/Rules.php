<?php
declare(strict_types=1);

final class Rules
{
    public const RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
    public const SUITS = ['H','S','D','C'];
    public const STANDARD = [
        ['trio','trio'], ['trio','run'], ['run','run'], ['trio','trio','trio'],
        ['trio','trio','run'], ['trio','run','run'], ['run','run','run'],
        ['trio','trio','trio','trio'], ['royal'],
    ];
    public const SIZES = ['trio'=>3, 'run'=>4, 'royal'=>13];
    public const MODIFIERS = [
        'groupJokers'=>['Comodines por grupo', 1, [0,1,2,3]],
        'totalJokers'=>['Comodines por bajada', 2, [0,1,2,3,4,5,6]],
        'redTwos'=>['Usar los dos rojos como comodines', false, [false,true]],
        'royalWild'=>['Comodines en escala real', false, [false,true]],
        'wrapAce'=>['Permitir escalas con K, A y 2', true, [false,true]],
        'recycle'=>['Reciclar descartes al agotar el mazo', false, [false,true]],
        'drawDiscardAfterMeld'=>['Robar del descarte después de bajar', true, [false,true]],
        'blockRoyalReturn'=>['En la escala real, impedir devolver la carta tomada del descarte', true, [false,true]],
        'instantBonus'=>['Puntos de descuento por cerrar al bajar', 0, [0,10]],
        'allowJokerRecovery'=>['Recuperar comodines en mesa', false, [false,true]],
        'allowWildDiscard'=>['Permitir descarte de comodines', false, [false,true]],
    ];

    public static function config(array $input = []): array
    {
        $capacity = $input['capacity'] ?? 4;
        $seconds = $input['seconds'] ?? 180;
        $guides = $input['guides'] ?? true;
        $copies = $input['copies'] ?? null;
        $jokers = $input['jokers'] ?? null;
        $penalty = $input['penalty'] ?? 100;
        check(is_int($capacity) && $capacity >= 2 && $capacity <= 6, 'Capacidad entre 2 y 6.');
        check(is_int($seconds) && $seconds >= 10 && $seconds <= 900, 'Reconexión entre 10 y 900 segundos.');
        check(is_bool($guides), 'Preferencia de guías inválida.');
        check($copies === null || (is_int($copies) && $copies >= 1 && $copies <= 4), 'Usa de una a cuatro barajas.');
        check($jokers === null || (is_int($jokers) && $jokers >= 0 && $jokers <= 8), 'Cantidad de jokers entre 0 y 8.');
        check(is_int($penalty) && $penalty >= 0 && $penalty <= 1000, 'Penalización entre 0 y 1000.');
        $rounds = $input['rounds'] ?? self::STANDARD;
        check(is_array($rounds) && array_is_list($rounds) && count($rounds) >= 1 && count($rounds) <= 30, 'Usa de 1 a 30 rondas.');
        foreach ($rounds as $groups) {
            check(is_array($groups) && array_is_list($groups) && count($groups) >= 1 && count($groups) <= 4, 'Contrato inválido.');
            $size = 0;
            foreach ($groups as $group) {
                check(is_string($group) && isset(self::SIZES[$group]), 'Tipo de combinación inválido.');
                $size += self::SIZES[$group];
            }
            check($size <= 13, 'El contrato exige más de 13 cartas.');
        }
        $scores = ['JOKER'=>30];
        foreach (self::RANKS as $rank) {
            $scores[$rank] = $rank === 'A' ? 20 : (is_numeric($rank) ? (int)$rank : 10);
        }
        $overrides = $input['scores'] ?? [];
        check(is_array($overrides), 'Puntuación inválida.');
        foreach ($overrides as $rank => $score) {
            check(isset($scores[$rank]) && is_int($score) && $score >= 0 && $score <= 100, 'Puntaje por carta fuera de rango.');
            $scores[$rank] = $score;
        }
        $modifiers = $input['modifiers'] ?? [];
        check(is_array($modifiers), 'Reglas adicionales inválidas.');
        foreach ($modifiers as $key => $value) {
            check(isset(self::MODIFIERS[$key]) && in_array($value, self::MODIFIERS[$key][2], true), 'Regla adicional inválida.');
        }
        foreach (self::MODIFIERS as $key => [, $default]) {
            $modifiers[$key] ??= $default;
        }
        check($copies === null || $copies * 52 + ($jokers ?? min(4, $copies * 2)) >= $capacity * 12 + 2, 'El mazo no alcanza para repartir y robar.');
        if ($modifiers['royalWild']) {
            check($modifiers['groupJokers'] > 0 && $modifiers['totalJokers'] > 0 && ($jokers !== 0 || $modifiers['redTwos']), 'La escala real con comodines requiere comodines disponibles y límites positivos.');
        }
        return compact('capacity','seconds','guides','copies','jokers','penalty','rounds','scores','modifiers') + ['profile'=>'chile-v1','schema_version'=>1];
    }

    public static function deck(array $rules, int $players): array
    {
        $copies = $rules['copies'] ?? match (true) { $players === 2 => 1, $players <= 4 => 2, default => 3 };
        $jokers = $rules['jokers'] ?? min(4, $copies * 2);
        $cards = [];
        for ($copy = 0; $copy < $copies; $copy++) {
            foreach (self::SUITS as $suit) {
                foreach (self::RANKS as $rank) {
                    $wild = $rules['modifiers']['redTwos'] && $rank === '2' && in_array($suit, ['H','D'], true);
                    $cards[] = ['id'=>count($cards)+1,'rank'=>$rank,'suit'=>$suit,'wild'=>$wild];
                }
            }
        }
        for ($j = 0; $j < $jokers; $j++) {
            $cards[] = ['id'=>count($cards)+1,'rank'=>'JOKER','suit'=>'','wild'=>true];
        }
        return self::shuffle($cards);
    }

    public static function shuffle(array $cards): array
    {
        for ($i = count($cards)-1; $i > 0; $i--) {
            $j = random_int(0, $i);
            [$cards[$i], $cards[$j]] = [$cards[$j], $cards[$i]];
        }
        return $cards;
    }

    public static function group(array $cards, string $type, array $rules, ?array $fixed = null): ?array
    {
        $count = count($cards);
        $wild = array_values(array_filter($cards, fn($card) => $card['wild']));
        $natural = array_values(array_filter($cards, fn($card) => !$card['wild']));
        if ($count < self::SIZES[$type] || !$natural || ($type === 'royal' && ($count !== 13 || ($wild && !$rules['royalWild'])))) {
            return null;
        }
        if ($type === 'trio') {
            $rank = $natural[0]['rank'];
            foreach ($natural as $card) {
                if ($card['rank'] !== $rank) {
                    return null;
                }
            }
            if ($fixed && $fixed['rank'] !== $rank) {
                return null;
            }
            $assignments = [];
            foreach ($wild as $card) {
                $assignments[$card['id']] = $rank;
            }
            return ['type'=>$type,'cards'=>$cards,'rank'=>$rank,'assignments'=>$assignments];
        }
        if ($count > 13) {
            return null;
        }
        $suit = $natural[0]['suit'];
        $byRank = [];
        foreach ($natural as $card) {
            if ($card['suit'] !== $suit || isset($byRank[$card['rank']])) {
                return null;
            }
            $byRank[$card['rank']] = $card;
        }
        $fixedWild = [];
        foreach (($fixed['assignments'] ?? []) as $id => $rank) {
            foreach ($wild as $card) {
                if ($card['id'] === (int)$id) {
                    if (isset($byRank[$rank])) {
                        return null;
                    }
                    $fixedWild[$rank] = $card;
                }
            }
        }
        $free = array_values(array_filter($wild, fn($card) => !isset($fixed['assignments'][$card['id']])));
        for ($start = 0; $start < 13; $start++) {
            if (!$rules['wrapAce'] && $start + $count > 14) {
                break;
            }
            $ordered = [];
            $assignments = [];
            $next = 0;
            $gap = 3;
            for ($i = 0; $i < $count; $i++) {
                $rank = self::RANKS[($start + $i) % 13];
                $card = $byRank[$rank] ?? $fixedWild[$rank] ?? $free[$next++] ?? null;
                if ($card === null) {
                    break;
                }
                if ($card['wild']) {
                    if ($fixed && $gap < 3) {
                        break;
                    }
                    $assignments[$card['id']] = $rank;
                    $gap = 0;
                } else {
                    $gap++;
                }
                $ordered[] = $card;
            }
            if (count($ordered) === $count) {
                return ['type'=>$type,'cards'=>$ordered,'suit'=>$suit,'assignments'=>$assignments];
            }
        }
        return null;
    }

    private static function subsets(array $cards, int $size, int $offset = 0, array $picked = []): Generator
    {
        if ($size === 0) {
            yield $picked;
            return;
        }
        for ($i = $offset; $i <= count($cards)-$size; $i++) {
            yield from self::subsets($cards, $size-1, $i+1, [...$picked, $cards[$i]]);
        }
    }

    public static function partitions(array $cards, array $contract, array $rules, int $limit = 4): array
    {
        usort($contract, fn($a, $b) => self::SIZES[$b] <=> self::SIZES[$a]);
        $needed = array_sum(array_map(fn($type) => self::SIZES[$type], $contract));
        $partial = [];
        $found = [];
        $candidates = [];
        $budget = 9000;
        foreach (array_unique($contract) as $type) {
            $candidates[$type] = [];
            foreach (self::subsets($cards, self::SIZES[$type]) as $subset) {
                if (--$budget < 0) {
                    break;
                }
                $wild = count(array_filter($subset, fn($card) => $card['wild']));
                if ($wild > min($rules['groupJokers'], $rules['totalJokers'])) {
                    continue;
                }
                $group = self::group($subset, $type, $rules);
                if ($group) {
                    $candidates[$type][] = $group;
                    if (count($partial) < 3) {
                        $partial[] = $group;
                    }
                }
            }
        }
        $steps = 15000;
        $walk = function (int $depth, array $used, array $ranks, array $groups, int $wild, int $previous) use (&$walk, &$found, &$steps, $contract, $rules, $candidates, $limit): void {
            if ($depth === count($contract)) {
                $found[] = $groups;
                return;
            }
            $type = $contract[$depth];
            $start = $depth > 0 && $type === $contract[$depth-1] ? $previous+1 : 0;
            for ($i = $start; $i < count($candidates[$type]); $i++) {
                if (--$steps <= 0 || count($found) >= $limit) {
                    return;
                }
                $group = $candidates[$type][$i];
                $ids = array_column($group['cards'], 'id');
                $cost = count($group['assignments']);
                $rank = $group['rank'] ?? null;
                if (array_intersect($ids, $used) || $wild+$cost > $rules['totalJokers'] || ($rank && in_array($rank, $ranks, true))) {
                    continue;
                }
                $walk($depth+1, [...$used,...$ids], [...$ranks,$rank], [...$groups,$group], $wild+$cost, $i);
            }
        };
        if (count($cards) >= $needed) {
            $walk(0, [], [], [], 0, -1);
        }
        return ['complete'=>$found, 'partial'=>$partial];
    }

    public static function score(array $cards, array $rules): int
    {
        return array_sum(array_map(fn($card) => $rules['scores'][$card['rank']], $cards));
    }
}
