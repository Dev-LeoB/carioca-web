<?php
declare(strict_types=1);
$root = is_file(__DIR__.'/../src/bootstrap.php') ? dirname(__DIR__) : getcwd();
require $root.'/src/bootstrap.php';

function verify(bool $assertion): void
{
    if (!$assertion) {
        throw new RuntimeException('Failed assertion: '.debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS, 1)[0]['line']);
    }
}
function card(int $id, string $rank, string $suit = 'H', bool $wild = false): array
{
    return compact('id','rank','suit','wild');
}

$base = Rules::config();
$mods = $base['modifiers'];
verify(count(Rules::deck($base, 2)) === 54 && count(Rules::deck($base, 6)) === 160);
$run = [card(1,'Q'),card(2,'K'),card(3,'A'),card(4,'2')];
verify(Rules::group($run, 'run', $mods) !== null);
verify(Rules::group($run, 'run', ['wrapAce'=>false]+$mods) === null);
$trios = [
    card(1,'7'),card(2,'7','S'),card(3,'7','D'),card(4,'7','C'),
    card(5,'JOKER','',true),card(6,'JOKER','',true),
];
verify(Rules::partitions($trios, ['trio','trio'], $mods)['complete'] === []);
$trios[3] = card(4,'8');
$trios[4] = card(5,'8','S');
$grouping = Rules::partitions($trios, ['trio','trio'], $mods)['complete'][0];
verify(count($grouping) === 2);
verify(($grouping[1]['assignments'][6] ?? $grouping[0]['assignments'][6]) === '8');
$royal = [];
foreach (Rules::RANKS as $index => $rank) {
    $royal[] = card($index+1,$rank);
}
$room = [
    'status'=>'playing', 'rules'=>Rules::config(['rounds'=>[['royal']]]),
    'game'=>[
        'round'=>0,'phase'=>'playing','turn'=>'a','order'=>['a','b'],'out'=>[],'serial'=>0,
        'hands'=>['a'=>$royal,'b'=>[card(14,'A','C')]],'melds'=>[],'opened'=>[],'results'=>[],
    ],
];
Game::act($room,'a','meld',['cards'=>array_column($royal,'id')],100);
verify($room['status'] === 'finished' && $room['game']['phase'] === 'round_finished');
verify($room['game']['results'] === [['winner'=>'a','reason'=>'mano vacía','scores'=>['a'=>0,'b'=>20]]]);
echo "Rules: unique cards, circular runs, wild assignments, distinct trios and automatic empty-hand finish\n";
