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
export function read(key, fallback, perTab = false) {
    try { return JSON.parse((perTab ? sessionStorage : localStorage).getItem(key)) ?? fallback; }
    catch { return fallback; }
}
export function store(key, value, perTab = false) {
    try { (perTab ? sessionStorage : localStorage).setItem(key, JSON.stringify(value)); } catch {}
}
export const defaults = {
    version:1, theme:'system', size:'normal', contrast:false, motion:'system', sound:false,
    volume:.6, musicVolume:.35, vibration:false, confirm:false, double:true, delay:300,
    text:'normal', guides:true, deck:'default', back:'green', handButtons:false, adjacentSpacing:1.5,
};
export let preferences = {...defaults};
const saved = read('carioca-preferences', {});
if (saved?.version === 1) {
    for (const [key,initial] of Object.entries(defaults)) {
        if (typeof saved[key] === typeof initial) preferences[key] = saved[key];
    }
    if (['rank','suit'].includes(saved.order) && !read('carioca-sort',null)) store('carioca-sort',saved.order);
}
const options = {
    handButtons:['Flechas para recorrer y mover cartas',true],
    adjacentSpacing:['Espacio entre cartas al seleccionar',[1,2,.1]],
    theme:['Tema',{system:'Del sistema',dark:'Oscuro',light:'Claro'}],
    size:['Tamaño de las cartas',{small:'Pequeño',normal:'Normal',large:'Grande'}],
    contrast:['Cartas de alto contraste',true],
    back:['Color del reverso',{green:'Verde',red:'Rojo',blue:'Azul',orange:'Naranja'}],
    motion:['Animaciones',{system:'Del sistema',full:'Completas',reduced:'Reducidas',off:'Desactivadas'}],
    sound:['Efectos de sonido',true], volume:['Volumen de los efectos',[0,1,.05]],
    musicVolume:['Volumen de la música',[0,1,.05]], vibration:['Vibrar en tu turno',true],
    confirm:['Preguntar antes de descartar',true], double:['Robar o jugar con doble toque o clic',true],
    delay:['Tiempo entre toques',[250,500,10]],
    text:['Tamaño del texto',{normal:'Normal',large:'Grande'}], guides:['Resaltar jugadas posibles',true],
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
export function preferenceEditor(decks, hasMusic, refresh) {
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
    const categories = {
        'Cartas':['deck','back','contrast','size','adjacentSpacing'],
        'Juego':['guides','confirm','handButtons','double','delay'],
        'Interfaz':['theme','text','motion','vibration','sound','volume'],
    };
    if (hasMusic) categories.Interfaz.push('musicVolume');
    const percent = value => Math.round(value*100)+' %';
    const formats = {
        adjacentSpacing:value => value.toFixed(1).replace('.',',')+'×',
        volume:percent, musicVolume:percent,
        delay:value => value+' ms',
    };
    let active = 'Cartas';
    const render = () => {
        const all = {...options, deck:['Baraja',decks]};
        const tabs = element('div','','settings-tabs');
        tabs.setAttribute('role','group');
        tabs.setAttribute('aria-label','Categorías');
        const section = element('div','','settings-category');
        const controls = {};
        const preview = element('div','','deck-preview');
        preview.setAttribute('aria-hidden','true');
        function sync() {
            if (controls.volume) controls.volume.disabled = !preferences.sound;
            if (controls.delay) controls.delay.disabled = !preferences.double;
            if (controls.deck) {
                controls.contrast.disabled = !supportsContrast();
                controls.contrast.checked = highContrast();
                controls.contrast.closest('label').title = controls.contrast.disabled ? 'Esta baraja no incluye caras de alto contraste.' : '';
                const back = element('span','','card');
                paintCard(back,null,true);
                preview.replaceChildren(cardNode({rank:'Q',suit:'D'},'span'), cardNode({rank:'A',suit:'C'},'span'),back);
            }
        }
        for (const name of Object.keys(categories)) {
            const tab = button(name,() => {
                active = name;
                render();
                $('preferences').querySelector('[aria-pressed=true]').focus();
            });
            tab.setAttribute('aria-pressed',String(name === active));
            tabs.append(tab);
        }
        if (active === 'Cartas') section.append(preview);
        for (const key of categories[active]) {
            const [label,spec] = all[key];
            const [wrap,input] = control(label,preferences[key],spec);
            controls[key] = input;
            input.id = 'pref-'+key;
            if (spec === true) input.setAttribute('role','switch');
            const format = formats[key];
            if (format) {
                input.type = 'range';
                const value = element('span',format(preferences[key]));
                value.setAttribute('aria-hidden','true');
                wrap.className = 'range-setting';
                wrap.replaceChildren(element('span',label),value,input);
                const update = () => {
                    value.textContent = format(input.valueAsNumber);
                    input.setAttribute('aria-valuetext',value.textContent);
                };
                input.oninput = update;
                update();
            }
            input.onchange = () => {
                preferences[key] = spec === true ? input.checked : format ? input.valueAsNumber : input.value;
                apply();
                sync();
            };
            section.append(wrap);
        }
        sync();
        $('preferences').replaceChildren(tabs,section);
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
// Alternate backs alone do not distinguish the suits. Keep the user's
// preference when switching to a pack without alternate faces.
function supportsContrast() {
    return Object.keys(packages[preferences.deck]?.contrast ?? {}).some(key => key !== 'JOKER');
}
export const highContrast = () => preferences.contrast && supportsContrast();

export function backImage() {
    const pack = packages[preferences.deck] ?? packages.default;
    const builtin = packages.default;
    const color = preferences.back;
    if (highContrast()) {
        const alt = pack?.contrast_backs?.[color] ?? (pack === builtin ? builtin?.contrast_backs?.[color] : null);
        if (alt) return alt;
    }
    return pack?.backs?.[color] ?? (pack === builtin ? null : pack?.back)
        ?? (highContrast() ? builtin?.contrast_backs?.[color] : null)
        ?? builtin?.backs?.[color] ?? pack?.back ?? builtin?.back;
}
export function paintCard(node, card, back = false) {
    node.classList.remove('red','blue','green','has-art');
    node.replaceChildren();
    if (!card && !back) return;
    const pack = packages[preferences.deck] ?? packages.default;
    node.dataset.deck = preferences.deck;
    const contrast = highContrast();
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
