import {$, element, button, read, store, preferences, preferenceEditor, getDecks, cardNode, cardName, paintCard, backImage, ranks} from './ui.js';
import {request, actionId} from './network.js';
import {gestures} from './drag.js';
import {handLayout} from './hand-layout.js';
import {animateEvent} from './animations.js';
import {describe, editRules} from './rules-editor.js';

let avatar = '♠';
let state, catalog, busy = false, polling = false, timer, lastAction, alertTimer, failures = 0;
let selection = new Set(), single = null, multiple = false, lastMarked = null, source = null, destination = null;
let preview = [], validation = '', validationKey = '', hintKey = '', hints, cue, cards = new Map(), order = [];
const sortButtons = document.querySelectorAll('[data-sort]');
let sortMethod = read('carioca-sort',null);
if (!['rank','suit'].includes(sortMethod)) sortMethod = null;
let manualOrder = false;
let tableKey = '', lobbyKey = '', lastResult = '', gestureCancels = [];
let recentCards = new Set(), playTimer;
const mkpath = route => 'rooms/'+state.id+'/'+route;
const current = () => state?.status === 'playing' && state.game.turn === state.you && !state.players.find(p => p.id === state.you).out;
const playable = () => current() && state.game.phase === 'playing' && !busy;
const canDraw = () => current() && state.game.phase === 'awaiting_draw' && !busy;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const motion = () => preferences.motion === 'full' || (preferences.motion === 'system' && !reduced.matches);
const layout = handLayout($('hand'),motion,() => preferences.adjacentSpacing);
let audioManifest = {}, audioVolume = 1, audioUnlocked = false;
fetch('/assets/sounds/manifest.json').then(r => r.json()).then(manifest => {
    audioManifest = manifest.events;
    audioVolume = manifest.volume;
}).catch(() => {});

function notify(message = '') {
    $('message').textContent = message;
    clearTimeout(alertTimer);
    if (message) alertTimer = setTimeout(() => { $('message').textContent = ''; },5500);
}
function sound(type) {
    if (!preferences.sound || !audioUnlocked || !audioManifest[type]) return;
    const audio = new Audio('/assets/sounds/'+audioManifest[type]);
    audio.volume = Math.max(0,Math.min(1,preferences.volume*audioVolume));
    audio.play().catch(() => {});
}
function feedback(events) {
    const event = events.at(-1);
    if (!event) return;
    sound(event.type);
    if (preferences.vibration && current()) navigator.vibrate?.(30);
    if (motion()) animateEvent(event,state);
    else if (preferences.motion === 'reduced') $('hand-label').animate([{opacity:.8},{opacity:1}],{duration:120});
}
function clearSelection() {
    selection.clear();
    single = lastMarked = source = destination = lastAction = null;
    multiple = false;
    validationKey = validation = '';
    preview = [];
}
function ingest(view, events = []) {
    if (state && view.id === state.id && view.version < state.version) return;
    const old = state?.game, updated = view.game;
    const sameRound = state?.id === view.id && old?.round === updated?.round && old?.dealId === updated?.dealId;
    if (!sameRound || old?.turn !== updated?.turn || old?.phase !== updated?.phase) {
        gestureCancels.forEach(cancel => cancel());
        for (const item of cards.values()) item.cancel();
        clearSelection();
    }
    if (!sameRound) {
        if (state?.id === view.id && old?.phase === 'round_finished' && updated?.round > old.round) $('scores').close();
        clearRecentPlay();
        for (const item of cards.values()) item.cancel();
        cards.clear();
        $('hand').replaceChildren();
        const saved = read('carioca-hand',{},true);
        manualOrder = !!updated?.dealId && saved.deal === updated.dealId && Array.isArray(saved.order);
        order = manualOrder ? [...new Set(saved.order)] : [];
        tableKey = hintKey = '';
    }
    const ids = new Set(updated?.hand.map(card => card.id));
    selection = new Set([...selection].filter(id => ids.has(id)));
    if (!ids.has(single)) single = null;
    state = view;
    if (current() && updated.phase === 'awaiting_draw' && source === null) source = 'deck';
    const played = sameRound && old && updated ? recordPlay(old,updated,events) : null;
    render();
    if (played) revealPlay(played);
    updateBoardOverflow();
    if (updated?.phase === 'round_finished') {
        const key = view.id + ':' + updated.round + ':' + updated.results.length;
        if (lastResult !== key) {
            lastResult = key;
            if (!document.querySelector('dialog[open]')) $('scores').showModal();
        }
    } else {
        lastResult = '';
    }
    requestHints();
}
function schedule() {
    clearTimeout(timer);
    if (!state) return;
    const base = document.hidden ? 2800 : state.status === 'playing' ? 750 : 1600;
    timer = setTimeout(poll,Math.min(10000,base * (2 ** Math.min(failures,3)))+Math.random()*140);
}
async function poll() {
    if (!state || polling || busy) { schedule(); return; }
    polling = true;
    const id = state.id;
    try {
        const next = await request(mkpath('events?after='+state.version));
        if (state?.id !== id || busy) return;
        const hadFailure = failures > 0;
        failures = 0;
        ingest(next.state,next.reset ? [] : next.events);
        if (hadFailure) notify('Conexión recuperada.');
        if (!next.reset && !hadFailure && !document.hidden) feedback(next.events);
    } catch (error) {
        if (error.status === 401) {
            closeRoom();
            showSessionError(error.message);
        } else if (error.status === 403 || error.status === 404) {
            closeRoom();
            notify(error.message);
        } else if (++failures === 1) {
            notify('Se perdió la conexión. Reconectando…');
        }
    } finally {
        polling = false;
        schedule();
    }
}
async function mutate(route, payload = {}, type) {
    if (busy || !state) return;
    busy = true;
    renderActions();
    try {
        const view = await request(mkpath(route), {
            action_id:actionId(), expected_version:state.version, type, payload,
        },true);
        if (view.confirmDiscard) {
            ingest(view);
            if (window.confirm('¿Descartar '+cardName(state.game.hand.find(card => card.id === payload.card))+' y terminar el turno?')) {
                busy = false;
                return await mutate('actions',{card:payload.card},'discard');
            }
            return;
        }
        if (route === 'leave') closeRoom();
        else {
            clearSelection();
            ingest(view,view.event ? [view.event] : []);
            feedback([view.event ?? {type:type === 'next_round' ? 'round_started' : type ?? route,source:payload.source}]);
        }
    } finally {
        busy = false;
        if (state?.game) renderSelection();
        if ($('scores').open) renderScores();
        schedule();
    }
}
const perform = (route,payload,type) => mutate(route,payload,type).catch(error => {
    notify(error.message);
    sound('error');
    if (error.status === 409) poll();
});
function closeRoom() {
    state = undefined;
    store('carioca-hand',null,true);
    clearRecentPlay();
    clearSelection();
    hints = null;
    hintKey = tableKey = lobbyKey = lastResult = '';
    for (const item of cards.values()) item.cancel();
    cards.clear();
    $('hand').replaceChildren();
    order = [];
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    render();
    schedule();
}
function selectCard(id, pointer, event) {
    if (busy) return;
    if (multiple) {
        if (selection.has(id)) selection.delete(id);
        else selection.add(id);
        lastMarked = [...selection].at(-1) ?? null;
        validate();
    } else {
        if (pointer !== 'keyboard' && lastAction?.card && performance.now()-lastAction.time <= preferences.delay &&
            Math.hypot(event.clientX-lastAction.x,event.clientY-lastAction.y) < 12) {
            id = lastAction.card;
        }
        if (pointer !== 'keyboard' && isDouble('c'+id) && single === id && playable()) {
            perform('actions',{card:id,confirm_discard:preferences.confirm},'quick_play');
            return;
        }
        if (pointer !== 'keyboard' && lastAction) Object.assign(lastAction,{card:id,x:event.clientX,y:event.clientY});
        else lastAction = null;
        single = id;
        destination = null;
    }
    renderSelection(pointer === 'keyboard' ? undefined : event.clientX);
}
function isDouble(id) {
    const time = performance.now();
    const double = preferences.double && lastAction?.id === id && time-lastAction.time <= preferences.delay;
    lastAction = double ? null : {id,time};
    return double;
}
function pickPile(id, pointer) {
    if (!canDraw() || (id === 'discard' && !discardAvailable())) return;
    if (pointer !== 'keyboard' && source === id && isDouble(id)) draw(id);
    else {
        isDoubleFirst(id);
        source = id;
        renderSelection();
    }
}
function isDoubleFirst(id) { lastAction = {id,time:performance.now()}; }
function draw(id) { if (canDraw()) perform('actions',{source:id},'draw'); }
function discard(id) {
    if (!playable() || multiple) return;
    const card = state.game.hand.find(item => item.id === id);
    if (!card) return;
    if (card.wild && !state.rules.modifiers.allowWildDiscard) { notify('No puedes descartar un comodín.'); return; }
    if (!preferences.confirm || window.confirm('¿Descartar '+cardName(card)+' y terminar el turno?')) {
        perform('actions',{card:id},'discard');
    }
}
const discardAvailable = () => !!state.game.discard && (!state.game.opened || state.rules.modifiers.drawDiscardAfterMeld);
for (const button of sortButtons) {
    button.onclick = () => {
        sortMethod = button.dataset.sort;
        manualOrder = false;
        lastAction = null;
        store('carioca-sort',sortMethod);
        store('carioca-hand',null,true);
        renderHand();
        renderSelection();
    };
}
function reorder(id,target,after = false) {
    if (id === target || !order.includes(id)) return;
    const next = order.filter(card => card !== id);
    const index = next.indexOf(target);
    if (index < 0) return;
    next.splice(index+(after ? 1 : 0),0,id);
    if (next.every((value,index) => value === order[index])) return;
    manualOrder = true;
    lastAction = null;
    order = next;
    store('carioca-hand',{deal:state.game.dealId,order},true);
    renderHand();
    renderSelection();
    cards.get(id)?.node.focus({preventScroll:true});
}
function add(card,group) {
    if (playable() && !multiple && state.game.canAdd) perform('actions',{card,group},'add_to_meld');
}
function cardDrop(id,target) {
    const hand = target?.closest('#hand .card');
    const group = target?.closest('[data-group]');
    if (hand) reorder(id,Number(hand.dataset.card),order.indexOf(id)<order.indexOf(Number(hand.dataset.card)));
    else if (target?.closest('#discard')) discard(id);
    else if (group) add(id,group.dataset.group);
}
function renderHand(repaint = false) {
    const hand = state.game.hand;
    const live = new Set(hand.map(card => card.id));
    for (const [id,item] of cards) {
        if (!live.has(id)) { item.cancel(); item.node.remove(); cards.delete(id); }
    }
    const previous = order;
    order = [...previous.filter(id => live.has(id)),...hand.map(c => c.id).filter(id => !previous.includes(id))];
    const byId = new Map(hand.map(card => [card.id,card]));
    if (manualOrder) {
        const saved = {deal:state.game.dealId,order};
        if (previous.length !== order.length || previous.some((id,i) => id !== order[i])) store('carioca-hand',saved,true);
    } else if (sortMethod) order.sort((a,b) => {
        const x = byId.get(a), y = byId.get(b);
        const rank = ranks.indexOf(x.rank)-ranks.indexOf(y.rank);
        const suit = x.suit.localeCompare(y.suit);
        return sortMethod === 'rank' ? rank || suit : suit || rank;
    });
    const container = $('hand');
    const before = layout.positions();
    for (const button of sortButtons) {
        button.setAttribute('aria-pressed',String(!manualOrder && sortMethod === button.dataset.sort));
    }
    order.forEach((id,index) => {
        let item = cards.get(id);
        const card = byId.get(id);
        if (!item) {
            const node = cardNode(card);
            node.dataset.card = id;
            item = {node,cancel:gestures(node,(pointer,event) => selectCard(id,pointer,event),target => cardDrop(id,target),container)};
            cards.set(id,item);
        } else if (repaint) {
            paintCard(item.node,card);
        }
        if (container.children[index] !== item.node) container.insertBefore(item.node,container.children[index] ?? null);
    });
    layout.arrange(before);
    const label = `Tu mano · ${hand.length}`;
    if ($('hand-label').textContent !== label) $('hand-label').textContent = label;
    revealHandScroll();
}
function renderSelection(pointerX) {
    const hand = $('hand');
    const focus = cards.get(single)?.node;
    const before = layout.positions();
    for (const [id,{node}] of cards) {
        const selected = multiple ? selection.has(id) : single === id;
        node.classList.toggle('selected',selected);
        node.setAttribute('aria-pressed',selected);
        node.classList.toggle('inspected',node === focus);
        node.classList.toggle('lifted',multiple && selected);
        node.classList.toggle('hint',!!hints?.ids.has(id));
    }
    hand.classList.toggle('has-inspection',Boolean(focus));
    layout.arrange(before,pointerX);
    revealHandScroll();
    for (const id of ['deck','discard']) {
        $(id).classList.toggle('selected',source === id);
        $(id).disabled = !canDraw() || (id === 'discard' && !discardAvailable());
    }
    for (const group of document.querySelectorAll('[data-group]')) group.classList.toggle('selected',group.dataset.group === destination);
    const pos = order.indexOf(multiple ? lastMarked : single);
    $('move-left').disabled = pos < 1;
    $('move-right').disabled = pos < 0 || pos >= order.length-1;
    renderActions();
}
function cancelMultiple() {
    single = null;
    multiple = false;
    selection.clear();
    lastMarked = null;
    preview = [];
    validation = validationKey = '';
    renderSelection();
}
async function validate() {
    const ids = [...selection];
    const needed = state.rules.rounds[state.game.round].reduce((size,type) => size + {trio:3,run:4,royal:13}[type],0);
    preview = [];
    const key = state.id+':'+state.version+':'+ids.join(',');
    if (state.game.opened) return;
    validationKey = key;
    if (ids.length !== needed) {
        validation = `Cartas para bajar · ${ids.length} de ${needed}`;
        return;
    }
    validation = 'Comprobando combinación…';
    try {
        const result = await request(mkpath('preview'),{cards:ids});
        if (validationKey !== key) return;
        preview = result.complete;
        validation = preview.length ? 'Contrato completo.' : 'La selección no completa el contrato.';
    } catch (error) {
        if (validationKey !== key) return;
        validation = error.message;
    }
    $('partition').replaceChildren(...preview.map((groups,index) => new Option(groups.map(group => group.cards.map(card => card.rank+(group.assignments[card.id] ? '→'+group.assignments[card.id] : '')).join(' ')).join(' / '),index)));
    renderActions();
}
function requestHints() {
    const game = state?.game;
    const enabled = game && state.rules.guides && preferences.guides && state.status === 'playing' && game.phase !== 'round_finished';
    if (!enabled) { hintKey = ''; hints = null; if (game) renderSelection(); return; }
    const key = JSON.stringify([state.id,game.round,game.hand.map(c => c.id),game.melds,game.phase,game.turn,game.canAdd]);
    if (hintKey === key) return;
    hintKey = key;
    hints = null;
    renderSelection();
    request(mkpath('hints'),{}).then(data => {
        if (hintKey !== key) return;
        const group = data.complete[0] ?? data.partial;
        hints = {
            ids:new Set([...group.flatMap(item => item.cards.map(card => card.id)),...data.add.map(item => item.card)]),
            text:data.complete.length ? 'Guía: contrato completo' : group.length ? 'Guía: grupos posibles' : data.add.length ? 'Guía: cartas que puedes agregar' : '',
        };
        renderSelection();
    }).catch(() => { if (hintKey === key) hintKey = ''; });
}
function renderActions() {
    if (!state?.game || $('table').hidden) return;
    const container = $('actions');
    const game = state.game;
    const actions = [];
    let note = '';
    const roundOver = game.phase === 'round_finished';
    const multi = multiple
        ? ['Cancelar bajada',cancelMultiple,busy]
        : ['Preparar bajada',() => {
            multiple = true;
            lastMarked = null;
            single = destination = lastAction = null;
            validate();
            renderSelection();
        },busy || roundOver || game.opened || !game.hand.length];
    actions.push(multi);
    if (roundOver) {
        actions.push(['Ver resultados',() => $('scores').showModal(),false,'primary']);
    } else if (multiple) {
        actions.push(['Bajar jugada',() => perform('actions',{cards:[...selection],choice:Number($('partition').value || 0)},'meld'),!playable() || !preview.length || game.opened,'primary']);
        note = current() && game.phase === 'awaiting_draw' ? 'Cancela la bajada para robar.' :
            validation || 'Toca las cartas que quieras bajar.';
    } else if (current() && game.phase === 'awaiting_draw') {
        actions.push(['Robar carta',() => draw(source),!source || busy,'primary']);
        note = source === 'deck' ? 'Mazo seleccionado. Puedes elegir el descarte.' : 'Selecciona el mazo o el descarte.';
    } else if (current()) {
        actions.push(destination
            ? ['Agregar',() => add(single,destination),busy,'primary']
            : ['Terminar turno',() => discard(single),!single || busy,'primary']);
        note = destination ? 'Pulsa Agregar o elige otra carta para cambiar la selección.' :
            game.canAdd ? 'Selecciona carta y grupo para agregarla, o descarta.' : 'Selecciona una carta para descartar.';
    } else {
        actions.push(['Esperando turno',null,true,'primary']);
    }
    if (!multiple && !destination && hints?.text) note += (note ? ' · ' : '') + hints.text + (playable() ? '.' : ' (fuera de fase).');
    $('choice').hidden = !multiple || preview.length < 2;
    if ($('action-note').textContent !== note) $('action-note').textContent = note;
    actions.forEach(([label,action,disabled,style],index) => {
        const old = container.children[index];
        const node = old ?? button(label,action);
        node.textContent = label;
        node.onclick = action;
        node.disabled = Boolean(disabled);
        node.className = style ?? '';
        if (index === 0) node.setAttribute('aria-pressed',String(multiple));
        if (!old) container.append(node);
    });
    while (container.children.length > actions.length) container.lastChild.remove();
}
function renderGroups() {
    const game = state.game;
    const sections = new Map();
    for (const group of game.melds) {
        const owner = state.players.find(p => p.id === group.owner);
        const node = button('',() => {
            if (playable() && game.canAdd && single && !multiple && destination !== group.id) {
                destination = group.id;
                renderSelection();
                return;
            }
            $('group-cards').replaceChildren(...group.cards.map(card => {
                const visual = cardNode(card,'span');
                if (group.assignments[card.id]) visual.append(element('span','→'+group.assignments[card.id],'assignment'));
                return visual;
            }));
            $('group-detail').showModal();
        },false,'group');
        node.dataset.group = group.id;
        node.setAttribute('aria-label',`${describe([group.type])} de ${owner.name}: ${group.cards.map(cardName).join(', ')}`);
        const firstNatural = group.cards.findIndex(card => !card.wild);
        node.append(...group.cards.map((card,index) => {
            const visual = cardNode(card,'span');
            visual.dataset.playedCard = card.id;
            visual.classList.toggle('recent-card',recentCards.has(card.id));
            const representative = group.type === 'trio' ? index === Math.max(0,firstNatural) :
                index === 0 || index === group.cards.length-1;
            visual.classList.toggle('meld-representative',representative);
            return visual;
        }));
        node.append(element('span',String(group.cards.length),'meld-size'));
        if (!sections.has(group.owner)) {
            const section = element('section','','meld-player');
            const title = element('h2',group.owner === state.you ? 'Tus bajadas' : owner.name);
            const row = element('div','','meld-player-groups');
            section.append(title,row);
            sections.set(group.owner,{section,row});
        }
        sections.get(group.owner).row.append(node);
    }
    $('own-melds').replaceChildren(...[sections.get(state.you)?.section].filter(Boolean));
    $('public-melds').replaceChildren(...game.order.filter(id => id !== state.you && sections.has(id)).map(id => sections.get(id).section));
}
function renderTable(repaint) {
    const game = state.game;
    const round = 'Ronda '+(game.round+1)+' de '+state.rules.rounds.length;
    const contract = describe(state.rules.rounds[game.round]);
    const player = state.players.find(p => p.id === game.turn);
    const phase = game.phase === 'round_finished' ? 'Ronda terminada' : !player.connected ? `Esperando a ${player.name} · ${player.seconds ?? 0} s` : game.turn === state.you ? (game.phase === 'awaiting_draw' ? 'Tu turno · roba una carta' : 'Tu turno · juega o descarta') : 'Turno de '+player.name;
    if ($('round-label').textContent !== round) $('round-label').textContent = round;
    if ($('contract').textContent !== contract) $('contract').textContent = contract;
    if ($('turn-label').textContent !== phase) $('turn-label').textContent = phase;
    const active = game.phase !== 'round_finished';
    $('table').classList.toggle('your-turn',active && game.turn === state.you);
    $('turn-label').classList.toggle('live-turn',active);
    const me = state.players.find(p => p.id === state.you);
    if ($('hand-avatar').textContent !== me.icon) $('hand-avatar').textContent = me.icon;
    const key = JSON.stringify([state.id,state.version,state.players,preferences.deck,preferences.contrast]);
    if (repaint || tableKey !== key) {
        const order = game.order;
        const own = order.indexOf(state.you);
        const positions = {
            1:['middle'], 2:['left','right'], 3:['left','middle','right'],
            4:['left','top-left','middle','right'], 5:['left','top-left','middle','top-right','right'],
        }[order.length-1];
        const rivals = Array.from({length:order.length-1},(_,index) => state.players.find(p => p.id === order[(own-index-1+order.length)%order.length]));
        $('opponents').replaceChildren(...rivals.map((p,index) => {
            const node = element('div','',active && p.id === game.turn ? 'rival current' : 'rival');
            node.dataset.edge = positions[index];
            node.dataset.player = p.id;
            const back = backImage();
            const fan = element('span','','backs');
            if (back) {
                for (let i = 0; i < Math.min(p.remaining,3); i++) {
                    const image = element('img');
                    image.src = back;
                    image.alt = '';
                    fan.append(image);
                }
            }
            const count = element('small',p.out ? 'Fuera de ronda' : String(p.remaining));
            if (!p.out) {
                count.setAttribute('aria-label',p.remaining+' cartas'+(p.connected ? '' : ' · '+p.seconds+' segundos'));
                count.append(element('span',' cartas','count-unit'));
                if (!p.connected) count.append(' · '+p.seconds+' s');
            }
            node.append(element('span',p.icon,'avatar'),element('strong',p.name),fan,count);
            if (active && p.id === game.turn) node.append(element('span','En turno','turn-tag'));
            return node;
        }));
        if (repaint || !tableKey || cue?.version !== state.version) {
            paintCard($('deck'),null,game.deckCount > 0);
            paintCard($('discard'),game.discard);
            $('discard').classList.toggle('recent-card',recentCards.has(game.discard?.id));
            $('discard').setAttribute('aria-label',game.discard ? 'Descarte · '+cardName(game.discard) : 'Descarte vacío');
            $('deck-label').textContent = 'Mazo · '+game.deckCount;
            renderGroups();
            cue = {version:state.version};
        }
        tableKey = key;
    }
    renderHand(repaint);
    renderSelection();
}
function renderLobby() {
    const key = JSON.stringify([state.id,state.version,state.players.map(p => [p.id,p.connected])]);
    if (lobbyKey === key) return;
    lobbyKey = key;
    const isHost = state.host === state.you;
    $('room-code').textContent = state.code;
    $('capacity').textContent = `· ${state.players.length}/${state.rules.capacity}`;
    $('players').replaceChildren(...state.players.map(p => {
        const row = element('li');
        row.append(element('span',p.icon,'avatar'),element('strong',p.name+(p.id === state.host ? ' · anfitrión' : '')),element('span',p.connected ? 'En línea' : 'Ausente'));
        if (isHost && p.id !== state.you) row.append(button('Delegar',() => perform('transfer',{player:p.id})),button('Expulsar', () => {
            if (confirm('¿Expulsar a '+p.name+'?')) perform('kick',{player:p.id});
        }));
        return row;
    }));
    $('start').hidden = $('room-settings').hidden = !isHost;
    $('start').disabled = state.players.length < 2 || state.players.some(p => !p.connected);
    const rules = state.rules;
    const modifiers = Object.entries(catalog ?? {}).filter(([id,[,initial]]) => rules.modifiers[id] !== initial).map(([id,[label]]) => label+': '+(typeof rules.modifiers[id] === 'boolean' ? (rules.modifiers[id] ? 'Sí' : 'No') : rules.modifiers[id]));
    $('rule-summary').textContent = rules.rounds.map(describe).join(' · ') + '. Reconexión de '+rules.seconds+' s.' + (modifiers.length ? ' '+modifiers.join(' · ') : '');
}
function renderScores() {
    const game = state.game;
    const scores = game.results;
    const latest = scores.at(-1);
    const ranking = state.players.map(p => ({
        ...p, total:scores.reduce((sum,r) => sum+r.scores[p.id],0), wins:scores.filter(r => r.winner === p.id).length,
    })).sort((a,b) => a.total-b.total || b.wins-a.wins);
    $('scores-title').textContent = state.status === 'finished' ? 'Resultados finales' : 'Puntuaciones';
    const winner = latest && state.players.find(p => p.id === latest.winner);
    $('result-label').textContent = state.status === 'finished' ? 'Primer lugar · '+ranking.filter(p => p.total === ranking[0].total && p.wins === ranking[0].wins).map(p => p.name).join(', ') : latest ? (winner ? winner.name+' ganó la ronda' : 'Ronda sin ganador')+' · '+latest.reason : 'Primera ronda en curso.';
    const table = element('table');
    const head = element('tr');
    for (const title of ['Jugador',...scores.map((_,i) => 'R'+(i+1)),'Total','Ganadas']) {
        const cell = element('th',title);
        cell.scope = 'col';
        head.append(cell);
    }
    const header = element('thead');
    header.append(head);
    const body = element('tbody');
    for (const p of ranking) {
        const row = element('tr');
        const name = element('th',p.icon+' '+p.name);
        name.scope = 'row';
        row.append(name,...[...scores.map(score => score.scores[p.id]),p.total,p.wins].map(value => element('td',String(value))));
        body.append(row);
    }
    table.append(header,body);
    $('score-list').replaceChildren(table);
    const readyForNext = state.status === 'playing' && game.phase === 'round_finished';
    $('next-round').hidden = !readyForNext || state.host !== state.you;
    $('next-round').disabled = busy || state.players.filter(p => p.connected).length < 2;
    $('round-wait').hidden = !readyForNext || state.host === state.you;
    $('rematch').hidden = state.status !== 'finished' || (state.host !== state.you && state.players.find(p => p.id === state.host).connected);
}
function render(repaint = false) {
    const lobby = state?.status === 'waiting';
    $('menu').hidden = Boolean(state);
    $('lobby').hidden = !lobby;
    $('table').hidden = !state || lobby;
    $('leave-button').hidden = !state;
    $('score-button').hidden = $('table').hidden;
    if (lobby) renderLobby();
    else if (state?.game) {
        renderTable(repaint);
        if ($('scores').open || state.game.phase === 'round_finished') renderScores();
    }
}
async function enter(mode) {
    if (busy || $('create').disabled || !$('name').reportValidity()) return;
    const profile = {name:$('name').value.trim(),icon:avatar};
    if (mode === 'create' && !$('create-key').hidden) profile.key = $('create-key').value;
    if (mode === 'join') {
        profile.code = $('code').value.trim();
        if (!/^\d{4,9}$/.test(profile.code)) { notify('Escribe un código de 4 a 9 dígitos.'); return; }
    }
    busy = true;
    $('create').disabled = $('join').disabled = true;
    try {
        const room = await request(mode === 'join' ? 'rooms/join' : 'rooms',profile);
        $('create-key').value = '';
        store('carioca-profile',{name:profile.name,icon:profile.icon});
        ingest(room);
    } catch (error) {
        if (error.status === 401) showSessionError(error.message);
        else notify(error.message);
    } finally {
        busy = false;
        $('create').disabled = $('join').disabled = !$('session-error').hidden;
        renderSelection();
        schedule();
    }
}

for (const id of ['settings','help']) $(id+'-button').onclick = () => $(id).showModal();
$('score-button').onclick = () => { renderScores(); $('scores').showModal(); };
$('leave-button').onclick = () => { if (confirm('¿Salir de la sala?')) perform('leave'); };
$('start').onclick = () => perform('start');
$('next-round').onclick = () => { $('next-round').disabled = true; perform('actions',{},'next_round'); };
$('rematch').onclick = () => { $('scores').close(); perform('rematch'); };
$('room-settings').onclick = () => editRules(state.rules,catalog, data => mutate('settings',data));
document.querySelector('[data-close]').onclick = () => $('editor').close();
$('copy-code').onclick = async () => {
    try { await navigator.clipboard.writeText(state.code); notify('Código copiado.'); }
    catch {
        const range = document.createRange();
        range.selectNodeContents($('room-code'));
        const selected = window.getSelection();
        selected.removeAllRanges();
        selected.addRange(range);
        notify('Código seleccionado. Puedes copiarlo.');
    }
};
$('profile').onsubmit = event => { event.preventDefault(); enter(event.submitter === $('join') ? 'join' : 'create'); };
$('code').onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); enter('join'); } };
for (const [id,direction] of [['scroll-left',-1],['scroll-right',1]]) {
    $(id).onclick = () => $('hand').scrollBy({left:direction*$('hand').clientWidth*.75,behavior:motion() ? 'smooth' : 'instant'});
}
const revealHandScroll = () => {
    const hand = $('hand');
    const overflow = hand.childElementCount ? Number(hand.dataset.overflow ?? 0) : 0;
    const showScroll = hand.dataset.fits === 'false' && overflow > 0;
    const indicator = $('hand-scroll-indicator');
    indicator.hidden = !showScroll;
    if (showScroll) {
        const thumb = Math.max(10,100*hand.clientWidth/(hand.clientWidth+overflow));
        const position = Math.max(0,Math.min(1,hand.scrollLeft/overflow))*(100-thumb);
        indicator.style.setProperty('--scroll-thumb',thumb+'%');
        indicator.style.setProperty('--scroll-position',position+'%');
    }
    $('hand-buttons').hidden = !preferences.handButtons;
    $('scroll-left').hidden = $('scroll-right').hidden = !showScroll;
    $('scroll-left').disabled = hand.scrollLeft <= 1;
    $('scroll-right').disabled = hand.scrollLeft >= overflow-1;
};
$('hand').addEventListener('scroll',revealHandScroll,{passive:true});
new ResizeObserver(() => { layout.arrange(); revealHandScroll(); }).observe($('hand'));
for (const [id,direction] of [['move-left',-1],['move-right',1]]) {
    $(id).onclick = () => {
        const card = multiple ? lastMarked : single;
        reorder(card,order[order.indexOf(card)+direction],direction > 0);
    };
}
for (const id of ['deck','discard']) gestureCancels.push(gestures($(id),pointer=>pickPile(id,pointer),target => {
    if (target?.closest('.hand-zone') && (id === 'deck' || discardAvailable())) draw(id);
}));
$('hand').onkeydown = event => {
    const node = event.target.closest('[data-card]');
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const forward = event.key === 'ArrowRight';
    if (node) (forward ? node.nextElementSibling : node.previousElementSibling)?.focus();
    else $('hand').scrollBy({left:(forward ? 1 : -1)*$('hand').clientWidth*.6,behavior:motion() ? 'smooth' : 'instant'});
};
document.addEventListener('keydown',event => {
    if (event.key === 'Escape' && state?.game && !document.querySelector('dialog[open]')) {
        clearSelection();
        if (canDraw()) source = 'deck';
        renderSelection();
    }
});
$('table').addEventListener('click',event => {
    if (!event.target.closest('button,select,label,#hand') && (single || source)) {
        clearSelection();
        if (canDraw()) source = 'deck';
        renderSelection();
    }
});
$('group-detail').onclick = event => { if (event.target === $('group-detail')) $('group-detail').close(); };
window.addEventListener('orientationchange',() => {
    gestureCancels.forEach(cancel => cancel());
    for (const {cancel} of cards.values()) cancel();
});
document.addEventListener('pointerdown',() => { audioUnlocked = true; },{once:true});
document.addEventListener('keydown',() => { audioUnlocked = true; },{once:true});
document.addEventListener('visibilitychange',() => { if (!document.hidden) poll(); });

function showSessionError(message) {
    $('session-error').hidden = false;
    $('session-error').querySelector('p').textContent = message;
    $('create').disabled = $('join').disabled = true;
}
$('retry-session').onclick = () => location.reload();

async function boot() {
    const profile = read('carioca-profile',{});
    $('name').value = profile.name ?? '';
    const decks = await getDecks().catch(() => ({default:'Pixel art'}));
    preferenceEditor(decks,() => { if (state?.game) { render(true); requestHints(); } });
    try {
        const session = await request('session');
        $('create').disabled = $('join').disabled = false;
        $('create-key').hidden = document.querySelector('label[for=create-key]').hidden = !session.requiresKey;
        catalog = session.modifiers;
        setupAvatars(session.avatars,profile.icon);
        if (session.room) {
            ingest(await request('rooms/'+session.room));
            schedule();
        }
    } catch (error) {
        if (!catalog) showSessionError(error.message);
        else if (![403,404].includes(error.status)) notify(error.message);
    }
}
boot();

function setupAvatars(icons, saved) {
    const panel = $('avatars');
    const trigger = $('avatar-button');
    function show(open, restoreFocus = false) {
        panel.hidden = !open;
        trigger.setAttribute('aria-expanded',String(open));
        if (open) panel.querySelector('[aria-pressed=true]')?.focus();
        else if (restoreFocus) trigger.focus();
    }
    function choose(icon) {
        avatar = icon;
        trigger.textContent = icon;
        for (const item of panel.children) item.setAttribute('aria-pressed',String(item.textContent === icon));
    }
    panel.replaceChildren(...icons.map(icon => {
        const item = button(icon,() => { choose(icon); show(false,true); },false,'avatar');
        item.setAttribute('aria-label','Avatar '+icon);
        return item;
    }));
    choose(icons.includes(saved) ? saved : icons[Math.floor(Math.random()*icons.length)]);
    trigger.onclick = () => show(panel.hidden);
    $('profile').addEventListener('keydown',event => {
        if (event.key === 'Escape' && !panel.hidden) show(false,true);
    });
    document.addEventListener('pointerdown',event => {
        if (!panel.hidden && !panel.contains(event.target) && !trigger.contains(event.target)) show(false);
    });
}

for (const node of document.querySelectorAll('.nav-button')) {
    let timer, held = false;
    const clear = () => clearTimeout(timer);
    node.addEventListener('pointerdown',event => {
        if (event.button !== 0) return;
        held = false;
        node.classList.remove('show-tooltip');
        timer = setTimeout(() => { held = true; node.classList.add('show-tooltip'); },450);
    });
    node.addEventListener('pointerup',clear);
    node.addEventListener('pointercancel',clear);
    node.addEventListener('pointerleave',clear);
    node.addEventListener('contextmenu',event => { if (held) event.preventDefault(); });
    node.addEventListener('click',event => {
        if (held && event.detail) {
            held = false;
            event.stopImmediatePropagation();
            setTimeout(() => node.classList.remove('show-tooltip'),1300);
        }
    },true);
}

function clearRecentPlay() {
    clearTimeout(playTimer);
    recentCards.clear();
    $('last-play').hidden = true;
    document.querySelectorAll('.recent-card').forEach(node => node.classList.remove('recent-card'));
}

function recordPlay(previous, next, events) {
    const oldCards = new Set(previous.melds.flatMap(group => group.cards.map(card => card.id)));
    const added = next.melds.flatMap(group => group.cards.filter(card => !oldCards.has(card.id)));
    const event = events.findLast(item => added.length ? ['meld','add_to_meld'].includes(item.type) : item.type === 'discard');
    const discarded = event?.type === 'discard' ? event.card : null;
    const played = discarded ? [discarded] : added;
    if (!played.length) return null;

    clearRecentPlay();
    recentCards = new Set(played.map(card => card.id));
    const player = state.players.find(item => item.id === (event?.player ?? previous.turn));
    const actor = player?.id === state.you ? (discarded ? 'Descartaste' : 'Jugaste') :
        (player?.name ?? 'Jugador') + (discarded ? ' descartó' : ' jugó');
    const brief = played.slice(0,4).map(card => card.rank === 'JOKER' ? 'Joker' : card.rank+({H:'♥',D:'♦',C:'♣',S:'♠'}[card.suit]));
    const remaining = played.length-brief.length;
    const label = $('last-play');
    label.textContent = actor+' · '+brief.join(' ') + (remaining ? ' +'+remaining : '');
    label.hidden = false;
    playTimer = setTimeout(() => { clearRecentPlay(); updateBoardOverflow(); },6500);
    return {discarded:Boolean(discarded), cards:recentCards};
}

function revealPlay(play) {
    const board = $('felt');
    const lastCard = [...board.querySelectorAll('[data-played-card]')].find(node => play.cards.has(Number(node.dataset.playedCard)));
    const target = play.discarded ? $('discard') : lastCard?.getClientRects().length ? lastCard : lastCard?.closest('.group');
    if (!target) return;
    (lastCard ?? target).classList.add('recent-card');
    const area = board.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    const shift = rect.top < area.top ? rect.top-area.top-8 : rect.bottom > area.bottom ? rect.bottom-area.bottom+8 : 0;
    if (shift) board.scrollBy({top:shift,behavior:motion() ? 'smooth' : 'instant'});
    const row = target.closest('.groups');
    if (row) {
        const strip = row.getBoundingClientRect();
        const lateral = rect.left < strip.left ? rect.left-strip.left-5 : rect.right > strip.right ? rect.right-strip.right+5 : 0;
        if (lateral) row.scrollBy({left:lateral,behavior:motion() ? 'smooth' : 'instant'});
    }
}

function updateBoardOverflow() {
    const board = $('felt');
    const below = board.scrollHeight-board.scrollTop-board.clientHeight > 5;
    $('board-more').hidden = !board.clientHeight || !below;
}

const board = $('felt');
board.addEventListener('scroll',updateBoardOverflow,{passive:true});
new ResizeObserver(updateBoardOverflow).observe(board);
$('board-more').onclick = () => {
    board.scrollBy({top:board.clientHeight*.8,behavior:motion() ? 'smooth' : 'instant'});
    board.focus({preventScroll:true});
};

const optionsToggle = $('options-toggle');
function tableOptions(open, focus = false) {
    const top = document.querySelector('.top');
    top.classList.toggle('show-table-options',open);
    optionsToggle.setAttribute('aria-expanded',String(open));
    if (focus) (open ? $('score-button') : optionsToggle).focus();
}
optionsToggle.onclick = () => tableOptions(optionsToggle.getAttribute('aria-expanded') === 'false',true);
for (const id of ['scores','help','settings']) $(id).addEventListener('close',() => {
    if (optionsToggle.getClientRects().length && document.activeElement === document.body) optionsToggle.focus();
});
$('table-options').addEventListener('click',event => {
    if (event.target.closest('button')) tableOptions(false);
});
document.addEventListener('pointerdown',event => {
    if (!event.target.closest('.top,#options-toggle')) tableOptions(false);
});
document.addEventListener('keydown',event => {
    if (event.key === 'Escape' && optionsToggle.getAttribute('aria-expanded') === 'true') tableOptions(false,true);
});
