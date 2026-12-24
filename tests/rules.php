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

$quick = [
    'status'=>'playing',
    'rules'=>Rules::config(['rounds'=>[['trio']], 'guides'=>false]),
    'game'=>[
        'round'=>0, 'phase'=>'playing', 'turn'=>'a', 'order'=>['a','b'], 'out'=>[], 'serial'=>2,
        'hands'=>['a'=>[card(4,'5','C'),card(5,'9'),card(6,'A')], 'b'=>[card(7,'J')]],
        'opened'=>['a'=>0], 'discard'=>[], 'drawn'=>null, 'results'=>[],
        'melds'=>[
            Rules::group([card(1,'5'),card(2,'5','S'),card(3,'5','D')], 'trio', $mods) + ['id'=>'first','owner'=>'b'],
            Rules::group([card(8,'5'),card(9,'5','S'),card(10,'5','D')], 'trio', $mods) + ['id'=>'second','owner'=>'a'],
        ],
    ],
];
$event = Game::act($quick,'a','quick_play',['card'=>4,'confirm_discard'=>true],100);
verify($event['type'] === 'add_to_meld');
verify(count($quick['game']['melds'][0]['cards']) === 4 && count($quick['game']['melds'][1]['cards']) === 3);
verify($quick['game']['turn'] === 'a' && $quick['game']['discard'] === []);
$before = $quick;
$event = Game::act($quick,'a','quick_play',['card'=>5,'confirm_discard'=>true],100);
verify($event['type'] === 'confirm_discard' && $quick === $before);
$event = Game::act($quick,'a','quick_play',['card'=>5],100);
verify($event['type'] === 'discard' && $quick['game']['turn'] === 'b' && $quick['game']['discard'][0]['id'] === 5);
echo "Quick play: compatible groups are preferred, discard confirmation and turn change verified\n";

$_SERVER['REMOTE_ADDR'] = '192.0.2.1';
$_SERVER['HTTP_CF_CONNECTING_IP'] = '192.0.2.2';
putenv('TRUSTED_CF_PROXY=');
putenv('TRUSTED_PROXY=');
putenv('COOKIE_SECURE=0');
putenv('REQUIRE_HTTPS=0');
$_SERVER['HTTP_X_FORWARDED_PROTO'] = 'https';
verify(!Access::secure());
verify(Access::address() === '192.0.2.1');
putenv('TRUSTED_CF_PROXY=192.0.2.1');
verify(Access::address() === '192.0.2.2');
$_SERVER['HTTP_CF_CONNECTING_IP'] = 'invalid';
verify(Access::address() === '192.0.2.1');
putenv('TRUSTED_CF_PROXY=');
putenv('TRUSTED_PROXY=192.0.2.1');
$_SERVER['HTTP_X_REAL_IP'] = '192.0.2.3';
verify(Access::secure() && Access::address() === '192.0.2.3');
$_SERVER['REMOTE_ADDR'] = '192.0.2.5';
verify(!Access::secure() && Access::address() === '192.0.2.5');
putenv('MAX_SESSIONS=0');
try {
    Access::validateConfig();
    verify(false);
} catch (RuntimeException $error) {
    verify(str_contains($error->getMessage(), 'MAX_SESSIONS'));
}
echo "Access: trusted proxy boundaries and invalid configuration\n";

require $root.'/src/AudioAssets.php';
verify(AudioAssets::byteRange('bytes=0-1', 100) === [0,1]);
verify(AudioAssets::byteRange('bytes=50-', 100) === [50,99]);
verify(AudioAssets::byteRange('bytes=-10', 100) === [90,99]);
verify(AudioAssets::byteRange('bytes=90-120', 100) === [90,99]);
verify(AudioAssets::byteRange('bytes=100-', 100) === null);
verify(AudioAssets::byteRange('bytes=7-3', 100) === null);
verify(AudioAssets::byteRange('bytes=-', 100) === null);
echo "Audio: valid and unsatisfiable byte ranges\n";
