<?php
declare(strict_types=1);

final class Game
{
    public static function connected(array $player, int $now): bool
    {
        return !$player['left'] && $now - $player['seen'] < 8;
    }

    public static function start(array &$room, int $now): void
    {
        check($room['status'] === 'waiting', 'La partida ya comenzó.', 409);
        $ids = array_keys($room['players']);
        check(count($ids) >= 2 && count($ids) <= $room['rules']['capacity'], 'La sala necesita al menos dos jugadores.');
        foreach ($room['players'] as $player) {
            check(self::connected($player, $now), 'Espera a que todos los jugadores estén conectados.');
        }
        $room['rules'] = Rules::config($room['rules']);
        $room['status'] = 'playing';
        $room['game'] = ['round'=>-1,'order'=>$ids,'results'=>[],'dealer'=>count($ids)-1];
        self::deal($room, $now);
    }

    private static function deal(array &$room, int $now): void
    {
        $game = &$room['game'];
        $order = $game['order'];
        $roster = array_values(array_filter($order, fn($id) => self::connected($room['players'][$id], $now)));
        $deck = Rules::deck($room['rules'], count($roster));
        $game['hands'] = $game['melds'] = $game['opened'] = $game['out'] = [];
        $game['serial'] = 0;
        foreach ($order as $id) {
            if (in_array($id, $roster, true)) {
                $game['hands'][$id] = array_splice($deck, -12);
            } else {
                $game['out'][$id] = true;
            }
        }
        $game['discard'] = [array_pop($deck)];
        $game['deck'] = $deck;
        $game['dealer'] = ($game['dealer']+1) % count($order);
        $game['turn'] = self::next($game, $order[$game['dealer']]);
        $game['drawn'] = null;
        $game['phase'] = 'awaiting_draw';
        $game['round']++;
        $game['dealId'] = ident();
    }

    private static function next(array $game, string $current): string
    {
        $index = array_search($current, $game['order'], true);
        $count = count($game['order']);
        for ($i = 1; $i <= $count; $i++) {
            $id = $game['order'][($index-$i+$count)%$count];
            if (!isset($game['out'][$id])) {
                return $id;
            }
        }
        return $current;
    }

    private static function finish(array &$room, ?string $winner, string $reason, int $now, int $bonus = 0): void
    {
        $game = &$room['game'];
        $scores = [];
        foreach ($game['order'] as $id) {
            $value = Rules::score($game['hands'][$id] ?? [], $room['rules']);
            $scores[$id] = match (true) {
                $id === $winner => -$bonus,
                isset($game['out'][$id]) => max($value, $room['rules']['penalty']),
                default => $value,
            };
        }
        $game['results'][] = compact('winner','reason','scores');
        $game['phase'] = 'round_finished';
        $game['finishedAt'] = $now;
        if ($game['round']+1 === count($room['rules']['rounds'])) {
            $room['status'] = 'finished';
        }
    }

    public static function tick(array &$room, int $now): bool
    {
        if ($room['status'] !== 'playing' || $room['game']['phase'] === 'round_finished') {
            return false;
        }
        $game = &$room['game'];
        $changed = false;
        foreach ($game['order'] as $id) {
            $player = $room['players'][$id];
            if (!isset($game['out'][$id]) && ($player['left'] || $now - $player['seen'] >= 8+$room['rules']['seconds'])) {
                $game['out'][$id] = true;
                $changed = true;
            }
        }
        if (!$changed) {
            return false;
        }
        $active = array_values(array_diff($game['order'], array_keys($game['out'])));
        if (count($active) === 1) {
            self::finish($room, $active[0], 'abandono', $now);
        } elseif (!$active) {
            self::finish($room, null, 'sin jugadores activos', $now);
        } elseif (isset($game['out'][$game['turn']])) {
            $game['turn'] = self::next($game, $game['turn']);
            $game['serial']++;
            $game['phase'] = 'awaiting_draw';
            $game['drawn'] = null;
        }
        return true;
    }

    public static function legal(array $room, string $id, array $ids, bool $hints = false): array
    {
        $game = $room['game'];
        $hand = $game['hands'][$id] ?? [];
        $rules = $room['rules']['modifiers'];
        if ($game['phase'] === 'round_finished' || isset($game['out'][$id])) {
            return ['complete'=>[], 'partial'=>[], 'add'=>[]];
        }
        if (isset($game['opened'][$id])) {
            $add = [];
            if ($game['opened'][$id] < $game['serial']) {
                foreach ($hand as $card) {
                    foreach ($game['melds'] as $group) {
                        if (self::addition($group, $card, $rules)) {
                            $add[] = ['card'=>$card['id'],'group'=>$group['id']];
                        }
                    }
                }
            }
            return ['complete'=>[], 'partial'=>[], 'add'=>$add];
        }
        $contract = $room['rules']['rounds'][$game['round']];
        $needed = array_sum(array_map(fn($type) => Rules::SIZES[$type], $contract));
        if ($hints) {
            return Rules::partitions($hand, $contract, $rules, 1) + ['add'=>[]];
        }
        check(count($ids) === $needed, "Selecciona exactamente $needed cartas.");
        $cards = self::cards($hand, $ids);
        $partitions = Rules::partitions($cards, $contract, $rules);
        check((bool)$partitions['complete'], 'Las cartas seleccionadas no cumplen el contrato de esta ronda.');
        return $partitions + ['add'=>[]];
    }

    private static function cards(array $hand, array $ids): array
    {
        check(array_is_list($ids) && count($ids) <= 13, 'Selección inválida.');
        $byId = array_column($hand, null, 'id');
        $cards = [];
        foreach ($ids as $id) {
            check(is_int($id) && isset($byId[$id]), 'La carta no está en tu mano o está repetida.');
            $cards[] = $byId[$id];
            unset($byId[$id]);
        }
        return $cards;
    }

    private static function addition(array $group, array $card, array $rules): ?array
    {
        $extended = Rules::group([...$group['cards'], $card], $group['type'], $rules, $group);
        if ($extended) {
            return $extended + ['recovered'=>null];
        }
        if (!$rules['allowJokerRecovery'] || $card['wild']) {
            return null;
        }
        foreach ($group['cards'] as $index => $wild) {
            if (($group['assignments'][$wild['id']] ?? null) !== $card['rank']) {
                continue;
            }
            $replacement = $group['cards'];
            $replacement[$index] = $card;
            $result = Rules::group($replacement, $group['type'], $rules, $group);
            if ($result) {
                return $result + ['recovered'=>$wild];
            }
        }
        return null;
    }

    private static function rested(array &$game, string $id, array $used): void
    {
        $game['hands'][$id] = array_values(array_filter($game['hands'][$id], fn($card) => !in_array($card['id'], $used, true)));
    }

    public static function act(array &$room, string $id, string $type, array $payload, int $now): array
    {
        $game = &$room['game'];
        if ($type === 'next_round') {
            check($room['host'] === $id, 'Solo el anfitrión puede iniciar la siguiente ronda.', 403);
            check($room['status'] === 'playing' && $game['phase'] === 'round_finished', 'La ronda sigue en curso.', 409);
            check(count(array_filter($room['players'], fn($player) => self::connected($player, $now))) >= 2, 'Se necesitan dos jugadores conectados.');
            self::deal($room, $now);
            return ['type'=>'round_started'];
        }
        check($room['status'] === 'playing' && $game['phase'] !== 'round_finished', 'No hay una ronda activa.', 409);
        check($game['turn'] === $id && !isset($game['out'][$id]), 'No es tu turno.', 403);
        $rules = $room['rules']['modifiers'];
        $event = ['type'=>$type, 'player'=>$id];
        $contract = $room['rules']['rounds'][$game['round']];
        if ($type === 'draw') {
            check($game['phase'] === 'awaiting_draw', 'Ya robaste una carta.', 409);
            $source = $payload['source'] ?? null;
            check(in_array($source, ['deck','discard'], true), 'Elige un origen válido.');
            check($source !== 'discard' || !isset($game['opened'][$id]) || $rules['drawDiscardAfterMeld'], 'No puedes robar del descarte después de bajar.');
            if (!$game['deck'] && $rules['recycle'] && count($game['discard']) > 1) {
                $top = array_pop($game['discard']);
                $game['deck'] = Rules::shuffle($game['discard']);
                $game['discard'] = [$top];
            }
            if (!$game['deck'] && $source === 'deck') {
                self::finish($room, null, 'mazo agotado', $now);
                return ['type'=>'round_finished'];
            }
            check((bool)$game[$source], 'No quedan cartas en ese origen.');
            $card = array_pop($game[$source]);
            $game['hands'][$id][] = $card;
            $game['phase'] = 'playing';
            $game['drawn'] = ['source'=>$source,'card'=>$card['id']];
            return $event + ['source'=>$source];
        }
        check($game['phase'] === 'playing', 'Primero roba una carta.', 409);
        $confirmDiscard = false;
        if ($type === 'quick_play') {
            [$card] = self::cards($game['hands'][$id], [$payload['card'] ?? null]);
            if (($game['opened'][$id] ?? PHP_INT_MAX) < $game['serial']) {
                foreach ($game['melds'] as $group) {
                    if (self::addition($group, $card, $rules)) {
                        return self::act($room, $id, 'add_to_meld', ['card'=>$card['id'], 'group'=>$group['id']], $now);
                    }
                }
            }
            $confirmDiscard = ($payload['confirm_discard'] ?? false) === true;
            $type = $event['type'] = 'discard';
        }
        $bonus = 0;
        if ($type === 'meld') {
            check(!isset($game['opened'][$id]), 'Ya hiciste la bajada inicial.');
            $ids = $payload['cards'] ?? null;
            check(is_array($ids), 'Selección inválida.');
            $legal = self::legal($room, $id, $ids);
            $choice = $payload['choice'] ?? 0;
            check(is_int($choice) && isset($legal['complete'][$choice]), 'Agrupación inválida.');
            foreach ($legal['complete'][$choice] as $group) {
                $game['melds'][] = $group + ['id'=>ident(),'owner'=>$id];
            }
            self::rested($game, $id, $ids);
            $game['opened'][$id] = $game['serial'];
            $bonus = $rules['instantBonus'];
        } elseif ($type === 'add_to_meld') {
            check(($game['opened'][$id] ?? PHP_INT_MAX) < $game['serial'], 'Puedes agregar en un turno posterior a tu bajada.');
            [$card] = self::cards($game['hands'][$id], [$payload['card'] ?? null]);
            $index = array_search($payload['group'] ?? null, array_column($game['melds'], 'id'), true);
            check($index !== false, 'Grupo desconocido.');
            $group = $game['melds'][$index];
            $added = self::addition($group, $card, $rules);
            check($added !== null, 'La carta no encaja en esta combinación.');
            $recovered = $added['recovered'];
            unset($added['recovered']);
            $game['melds'][$index] = $added + ['id'=>$group['id'],'owner'=>$group['owner']];
            self::rested($game, $id, [$card['id']]);
            if ($recovered) {
                $game['hands'][$id][] = $recovered;
            }
        } elseif ($type === 'discard') {
            [$card] = self::cards($game['hands'][$id], [$payload['card'] ?? null]);
            check(!$card['wild'] || $rules['allowWildDiscard'], 'No puedes descartar un comodín.');
            check(count($game['hands'][$id]) !== 1 || isset($game['opened'][$id]), 'Completa el contrato antes de cerrar.');
            check(!($contract === ['royal'] && $rules['blockRoyalReturn'] && $game['drawn'] === ['source'=>'discard','card'=>$card['id']]), 'No puedes devolver el robo del descarte en la ronda real.');
            if ($confirmDiscard) {
                return ['type'=>'confirm_discard', 'player'=>$id];
            }
            self::rested($game, $id, [$card['id']]);
            $game['discard'][] = $card;
            $event['card'] = $card;
            $game['turn'] = self::next($game, $id);
            $game['serial']++;
            $game['phase'] = 'awaiting_draw';
            $game['drawn'] = null;
        } else {
            throw new GameError('Acción desconocida.', 400);
        }
        if (!$game['hands'][$id]) {
            self::finish($room, $id, 'mano vacía', $now, $bonus);
        }
        return $event;
    }
}
