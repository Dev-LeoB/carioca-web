import {$, element, button, control, ranks} from './ui.js';
const types = {trio:'Trío',run:'Escala',royal:'Escala real'};
export function describe(groups) {
    const counts = Object.groupBy ? Object.groupBy(groups, value => value) : groups.reduce((map,key) => ((map[key] ??= []).push(key),map),{});
    return Object.entries(counts).map(([type,list]) => type === 'royal' ? types[type] : `${list.length} ${list.length === 1 ? types[type].toLowerCase() : type === 'trio' ? 'tríos' : 'escalas'}`).join(' + ');
}
function section(title) {
    const node = element('details');
    node.append(element('summary',title));
    return node;
}
export function editRules(rules, catalog, save) {
    const draft = structuredClone(rules);
    const container = $('rule-fields');
    container.replaceChildren();
    function field(destination, object, key, label, spec) {
        const [labelNode,input] = control(label,object[key],spec);
        destination.append(labelNode);
        input.onchange = () => {
            object[key] = spec === true ? input.checked : Array.isArray(spec) ? (input.value === '' ? null : input.valueAsNumber) : (Number.isNaN(+input.value) ? input.value : +input.value);
        };
    }
    const lobby = section('Jugadores');
    lobby.open = true;
    field(lobby,draft,'capacity','Máximo de jugadores',[2,6,1]);
    field(lobby,draft,'seconds','Plazo para reconectarse (s)',[10,900,1]);
    field(lobby,draft,'penalty','Puntos mínimos por abandono',[0,1000,1]);
    field(lobby,draft,'guides','Permitir sugerencias de jugadas',true);
    const mods = section('Comodines, escalas y descartes');
    for (const [key,[title,initial,values]] of Object.entries(catalog)) {
        field(mods,draft.modifiers,key,title,typeof initial === 'boolean' ? true : Object.fromEntries(values.map(value => [value,String(value)])));
    }
    const custom = section('Barajas y jokers');
    field(custom,draft,'copies','Barajas (vacío para elegir según jugadores)',[1,4,1]);
    field(custom,draft,'jokers','Jokers (vacío para elegir según barajas)',[0,8,1]);
    const board = section('Rondas');
    const showRounds = () => {
        board.replaceChildren(element('summary','Rondas · '+draft.rounds.length));
        draft.rounds.forEach((groups, index) => {
            const row = element('fieldset');
            row.append(element('legend','Ronda '+(index+1)));
            groups.forEach((group, groupIndex) => {
                field(row,groups,groupIndex,'Combinación '+(groupIndex+1),types);
            });
            row.append(
                button('Añadir grupo', () => { groups.push('trio'); showRounds(); },groups.length >= 4),
                button('Quitar grupo', () => { groups.pop(); showRounds(); },groups.length < 2),
                button('Subir ronda', () => {
                    [draft.rounds[index-1],draft.rounds[index]] = [groups,draft.rounds[index-1]];
                    showRounds();
                },index === 0),
                button('Quitar ronda', () => { draft.rounds.splice(index,1); showRounds(); },draft.rounds.length < 2),
            );
            board.append(row);
        });
        board.append(button('Añadir ronda', () => { draft.rounds.push(['trio']); showRounds(); },draft.rounds.length >= 30));
    };
    showRounds();
    const points = section('Puntos por carta');
    for (const rank of ranks) field(points,draft.scores,rank,rank,[0,100,1]);
    container.append(lobby,board,custom,mods,points);
    container.scrollTop = 0;
    $('editor-error').textContent = '';
    $('rule-form').onsubmit = async event => {
        event.preventDefault();
        const submit = event.submitter;
        submit.disabled = true;
        try { await save(draft); $('editor').close(); }
        catch (error) { $('editor-error').textContent = error.message; }
        finally { submit.disabled = false; }
    };
    $('editor').showModal();
}
