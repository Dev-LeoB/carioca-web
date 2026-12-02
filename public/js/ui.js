export const $ = id => document.getElementById(id);
export function element(tag, text = '', className = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
}
export function button(text, action, disabled = false, className = '') {
    const node = element('button', text, className);
    node.type = 'button';
    node.disabled = disabled;
    node.onclick = action;
    return node;
}
export function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
}
export function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
export const defaults = {
    version:1, theme:'system', size:'normal', contrast:false, motion:'system', sound:false,
    volume:.6, vibration:false, confirm:false, double:true, delay:300, order:'manual',
    text:'normal', guides:true, deck:'default', back:'green', handButtons:false, adjacentSpacing:1.5,
};
export let preferences = {...defaults};
const saved = read('carioca-preferences', {});
if (saved?.version === 1) preferences = {...defaults,...saved};
const options = {
    handButtons:['Flechas de la mano',true],
    adjacentSpacing:['Separación al seleccionar',[1,2,.1]],
    theme:['Tema',{system:'Sistema',dark:'Oscuro',light:'Claro'}],
    size:['Tamaño de cartas',{small:'Pequeño',normal:'Normal',large:'Grande'}],
    contrast:['Cartas de alto contraste',true],
    back:['Color del reverso',{green:'Verde',red:'Rojo',blue:'Azul',orange:'Naranja'}],
    motion:['Animaciones',{system:'Sistema',full:'Completas',reduced:'Reducidas',off:'Desactivadas'}],
    sound:['Sonidos',true], volume:['Volumen',[0,1,.05]], vibration:['Vibración',true],
    confirm:['Confirmar descarte',true], double:['Doble toque o clic',true],
    delay:['Tolerancia de doble toque (ms)',[250,500,10]],
    order:['Orden de la mano',{manual:'Manual',rank:'Por valor',suit:'Por palo'}],
    text:['Texto',{normal:'Normal',large:'Ampliado'}], guides:['Guías de jugadas',true],
};
export function control(label, value, spec) {
    const wrap = element('label', label);
    let input;
    if (spec === true) {
        input = element('input');
        input.type = 'checkbox';
        input.checked = value;
    } else if (Array.isArray(spec)) {
        input = element('input');
        input.type = 'number';
        [input.min,input.max,input.step] = spec;
        input.value = value ?? '';
    } else {
        input = element('select');
        for (const [id, text] of Object.entries(spec)) input.append(new Option(text,id));
        input.value = value;
    }
    wrap.append(input);
    return [wrap,input];
}
export function preferenceEditor(decks, refresh) {
    if (preferences.deck === 'contrast') { preferences.deck = 'default'; preferences.contrast = true; }
    if (!Object.hasOwn(decks,preferences.deck)) preferences.deck = 'default';
    const apply = () => {
        const root = document.documentElement;
        for (const key of ['theme','size','motion','text']) root.dataset[key] = preferences[key];
        const [width,height] = packages[preferences.deck]?.aspect_ratio ?? [7,10];
        const ratio = Math.min(.8,Math.max(.58,width/height));
        root.style.setProperty('--card-ratio',ratio);
        store('carioca-preferences',preferences);
        refresh();
    };
    const render = () => {
        const all = {...options, deck:['Baraja',decks]};
        const categories = {
            'Apariencia':['theme','size','text','deck','back','contrast'],
            'Controles':['order','handButtons','adjacentSpacing','confirm','double','delay','guides'],
            'Animación y sonido':['motion','sound','volume','vibration'],
        };
        $('preferences').replaceChildren(...Object.entries(categories).map(([title,keys],index) => {
            const section = element('details','','settings-category');
            section.name = 'settings-category';
            section.open = index === 0;
            section.append(element('summary',title));
            for (const key of keys) {
                const [label,spec] = all[key];
                const [wrap,input] = control(label,preferences[key],spec);
                input.onchange = () => {
                    if (!input.checkValidity() || (Array.isArray(spec) && !Number.isFinite(input.valueAsNumber))) return;
                    preferences[key] = spec === true ? input.checked : Array.isArray(spec) ? input.valueAsNumber : input.value;
                    apply();
                };
                section.append(wrap);
            }
            return section;
        }));
    };
    $('reset').onclick = () => { preferences = {...defaults}; render(); apply(); };
    render();
    apply();
}
export const ranks = ['A','2','3','4','5','6','7','8','9','10','J','Q','K','JOKER'];
const symbols = {H:'♥',D:'♦',C:'♣',S:'♠','':'★'};
const suits = {H:'corazones',D:'diamantes',C:'tréboles',S:'picas'};
export const cardName = card => card.rank === 'JOKER' ? 'Joker' : `${card.rank} de ${suits[card.suit]}${card.wild ? ', comodín' : ''}`;
const packages = Object.create(null);
export async function getDecks() {
    const response = await fetch('/decks.php');
    Object.assign(packages,await response.json());
    return {...Object.fromEntries(Object.entries(packages).map(([id, pack]) => [id,pack.name]))};
}
export function backImage() {
    const pack = packages[preferences.deck] ?? packages.default;
    const builtin = packages.default;
    const color = preferences.back;
    if (preferences.contrast) {
        const alt = pack?.contrast_backs?.[color] ?? (pack === builtin ? builtin?.contrast_backs?.[color] : null);
        if (alt) return alt;
    }
    return pack?.backs?.[color] ?? (pack === builtin ? null : pack?.back)
        ?? (preferences.contrast ? builtin?.contrast_backs?.[color] : null)
        ?? builtin?.backs?.[color] ?? pack?.back ?? builtin?.back;
}
export function paintCard(node, card, back = false) {
    node.classList.remove('red','blue','green','has-art');
    node.replaceChildren();
    if (!card && !back) return;
    const pack = packages[preferences.deck] ?? packages.default;
    node.dataset.deck = preferences.deck;
    const contrast = preferences.contrast;
    const key = card && card.rank + card.suit;
    const joker = card?.rank === 'JOKER' ? 'HSDC'[(card.id-1)%4] : null;
    const path = back ? backImage() : (contrast ? pack?.contrast?.[key] : null)
        ?? (joker ? pack?.jokers?.[joker] : null) ?? pack?.faces?.[key];
    if (card) {
        const color = {H:'red',D:contrast ? 'blue' : 'red',C:contrast ? 'green' : '',S:''}[card.suit];
        if (color) node.classList.add(color);
        node.append(element('span',card.rank === 'JOKER' ? '★' : card.rank+symbols[card.suit],'index'));
        node.append(element('span',symbols[card.suit],'symbol'));
    } else {
        node.append(element('span','♠','symbol'));
    }
    if (path) {
        const img = element('img');
        img.alt = '';
        img.draggable = false;
        img.onload = () => {
            if (img.parentNode === node) node.classList.add('has-art');
        };
        img.onerror = () => img.remove();
        node.append(img);
        img.src = path;
    }
}
export function cardNode(card, tag = 'button') {
    const node = element(tag,'','card');
    if (tag === 'button') node.type = 'button';
    node.setAttribute('aria-label',cardName(card));
    paintCard(node,card);
    return node;
}
