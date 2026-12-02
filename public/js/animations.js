import {$} from './ui.js';

export function animateEvent(event, view) {
    if (!view?.game) return;
    const local = !event.player || event.player === view.you;
    const area = local ? $('hand') : [...$('opponents').children].find(node => node.dataset.player === event.player);
    const deck = $('deck');
    const discard = $('discard');
    const groups = local ? $('own-melds') : $('public-melds');
    const targets = {
        draw: [$(event.source ?? 'deck'), area],
        discard: [area, discard],
        start: [deck, area],
        round_started: [deck, area],
        meld: [area, groups],
        add_to_meld: [area, groups.childElementCount ? groups : $('public-melds')],
    };
    const [from, to] = targets[event.type] ?? [];
    if (!from || !to || !from.getClientRects().length || !to.getClientRects().length) return;
    const origin = from.getBoundingClientRect();
    const destination = to.getBoundingClientRect();
    const back = deck.querySelector('img');
    const token = document.createElement(back ? 'img' : 'span');
    token.className = 'flying-card';
    token.setAttribute('aria-hidden','true');
    if (back) {
        token.src = back.src;
        token.alt = '';
    } else {
        token.textContent = '♠';
    }
    const x = origin.left + origin.width/2;
    const y = origin.top + origin.height/2;
    const dx = destination.left + destination.width/2 - x;
    const dy = destination.top + destination.height/2 - y;
    token.style.left = x+'px';
    token.style.top = y+'px';
    document.querySelector('.flying-card')?.remove();
    document.body.append(token);
    token.animate([
        {transform:'translate(-50%,-50%) rotate(-10deg) scale(.8)',opacity:.92},
        {transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) rotate(5deg) scale(.65)`,opacity:0},
    ],{duration:310,easing:'ease-out'}).finished.then(() => token.remove(), () => token.remove());
}
