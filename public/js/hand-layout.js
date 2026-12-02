export function handLayout(hand, motion) {
    let layoutKey = '';
    let hovered = -1;
    const animations = new WeakMap();

    function wave(index) {
        if (index === hovered) return;
        hovered = index;
        [...hand.children].forEach((node,i) => {
            const distance = index < 0 ? 3 : Math.min(3,Math.abs(index-i));
            node.dataset.wave = distance;
        });
    }

    function positions() {
        return new Map([...hand.children].map(node => [node,{left:node.offsetLeft,width:node.offsetWidth}]));
    }

    function arrange(before) {
        const nodes = [...hand.children];
        if (!nodes.length || !hand.clientWidth) {
            layoutKey = '';
            return;
        }
        const inspected = nodes.findIndex(node => node.classList.contains('inspected'));
        const sample = nodes.find(node => !node.classList.contains('inspected'));
        const width = sample?.offsetWidth ?? nodes[0].offsetWidth/1.2;
        const key = [hand.clientWidth,width,inspected,...nodes.map(node => node.dataset.card)].join(':');
        if (key === layoutKey) return;
        layoutKey = key;
        wave(-1);
        const count = nodes.length;
        const edge = 8;
        const maxStep = width*1.04;
        const step = Math.max(width*.26,Math.min(maxStep,(hand.clientWidth-2*edge-width)/Math.max(1,count-1)));
        const expandedStep = Math.min(maxStep,step*2.5);
        const widths = nodes.map((node,i) => Math.round(width*(i === inspected ? 1.2 : 1)));
        const advances = nodes.slice(1).map((node,i) => {
            if (inspected < 0) return step;
            if (i === inspected) return widths[i]+4;
            if (i === inspected-1) return Math.min(width*.94,expandedStep);
            if (i === inspected+1) return expandedStep;
            return step;
        });
        const total = widths.at(-1)+advances.reduce((sum,value) => sum+value,0);
        const start = Math.max(edge,(hand.clientWidth-total)/2);

        const from = before ?? positions();
        hand.style.setProperty('--hand-start',start+'px');
        for (let i = 1; i < count; i++) {
            nodes[i].style.setProperty('--card-margin',(advances[i-1]-widths[i-1])+'px');
        }

        for (const node of nodes) {
            animations.get(node)?.cancel();
            if (!motion() || !from.has(node)) continue;
            const prior = from.get(node);
            const shift = prior.left-node.offsetLeft;
            const scale = prior.width/node.offsetWidth;
            if (shift || scale !== 1) animations.set(node,node.animate([
                {translate:shift+'px 0',scale}, {translate:'0px 0',scale:1},
            ],{duration:230,easing:'cubic-bezier(.2,.75,.25,1)'}));
        }
    }

    hand.addEventListener('pointermove',event => {
        if (event.pointerType !== 'mouse' || event.buttons || hand.classList.contains('has-inspection')) {
            wave(-1);
            return;
        }
        const x = event.clientX-hand.getBoundingClientRect().left+hand.scrollLeft;
        const index = [...hand.children].findLastIndex(node => node.offsetLeft <= x);
        const node = hand.children[index];
        const y = event.clientY-hand.getBoundingClientRect().top;
        wave(node && x <= node.offsetLeft+node.offsetWidth && y >= node.offsetTop-15 && y <= node.offsetTop+node.offsetHeight ? index : -1);
    });
    hand.addEventListener('pointerleave',() => wave(-1));
    hand.addEventListener('pointerdown',() => wave(-1));
    return {arrange,positions};
}
