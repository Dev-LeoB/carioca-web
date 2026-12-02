export function handLayout(hand, motion, spacing) {
    const compact = matchMedia('(max-width:700px), (pointer:coarse)');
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

    function arrange(before, pointerX) {
        const nodes = [...hand.children];
        if (!nodes.length || !hand.clientWidth) {
            layoutKey = '';
            return;
        }
        const inspected = nodes.findIndex(node => node.classList.contains('inspected'));
        const sample = nodes.find(node => !node.classList.contains('inspected'));
        const width = parseFloat(getComputedStyle(sample ?? nodes[0]).width)/(sample ? 1 : 1.2);
        const factor = Math.max(1,Math.min(2,Number(spacing()) || 1.5));
        const key = [hand.clientWidth,width,inspected,factor,compact.matches,...nodes.map(node => node.dataset.card)].join(':');
        if (key === layoutKey) return;
        wave(-1);
        const edge = 8;
        const available = hand.clientWidth-2*edge;
        const maxStep = width*1.04;
        const gap = 4;
        const count = nodes.length;
        const enlarged = width*1.2;
        const from = before ?? positions();
        const previousScroll = hand.scrollLeft;
        const prior = from.get(nodes[inspected]);

        function distribute(step, focus) {
            const advances = Array.from({length:count-1}, (_,i) => {
                if (focus < 0) return step;
                if (i === focus) return enlarged-width+Math.min(maxStep,step*factor);
                if (i === focus-1 || i === focus+1) return Math.min(maxStep,step*factor);
                return step;
            });
            const left = focus < 0 ? 0 : advances.slice(0,focus).reduce((sum,value) => sum+value,0);
            const total = (focus === count-1 ? enlarged : width)+advances.reduce((sum,value) => sum+value,0);
            return {advances,total,left};
        }

        const minimumDesktopStep = width*.34;
        function fitsDesktop(step) {
            const normal = distribute(step,-1).total;
            const roomOnEachSide = (available-gap-normal)/2;
            return nodes.every((node,i) => {
                const expanded = distribute(step,i);
                const leftExtra = expanded.left-i*step;
                const rightExtra = expanded.total-normal-leftExtra;
                return Math.max(leftExtra,rightExtra) <= roomOnEachSide;
            });
        }
        const desktop = !compact.matches && fitsDesktop(minimumDesktopStep);
        let step = width*.56;
        if (desktop) {
            let low = minimumDesktopStep, high = maxStep;
            for (let i = 0; i < 12; i++) {
                const middle = (low+high)/2;
                if (fitsDesktop(middle)) low = middle;
                else high = middle;
            }
            step = low;
        }

        const {advances,total,left} = distribute(step,inspected);
        const fits = total <= available+.01;
        const centered = Math.max(edge,(hand.clientWidth-total)/2);
        let start = centered;
        let targetScroll = fits ? 0 : previousScroll;
        if (desktop && inspected >= 0) {
            const defaultPosition = (hand.clientWidth-distribute(step,-1).total)/2+inspected*step;
            start = Math.max(edge,Math.min(hand.clientWidth-edge-total,defaultPosition-left));
        } else if (prior && !fits) {
            const priorLeft = prior.left-previousScroll;
            const pointer = pointerX === undefined ? null : pointerX-hand.getBoundingClientRect().left;
            const desired = pointer === null ? priorLeft : Math.max(pointer-enlarged+8,Math.min(priorLeft,pointer-8));
            const preview = Math.min(24,step*.5);
            const minLeft = edge+(inspected > 0 ? preview : 0);
            const maxLeft = hand.clientWidth-edge-enlarged-(inspected < count-1 ? preview : 0);
            const destination = Math.max(minLeft,Math.min(maxLeft,desired));
            targetScroll = start+left-destination;
        }

        const contentWidth = fits ? hand.clientWidth : Math.ceil(start+total+edge);
        hand.dataset.fits = String(fits);
        hand.dataset.overflow = String(contentWidth-hand.clientWidth);
        hand.style.setProperty('--hand-start',start+'px');
        hand.style.setProperty('--hand-end',(contentWidth-1)+'px');
        for (let i = 1; i < nodes.length; i++) {
            const priorWidth = i-1 === inspected ? enlarged : width;
            nodes[i].style.setProperty('--card-margin',(advances[i-1]-priorWidth)+'px');
        }
        layoutKey = key;
        hand.scrollLeft = Math.min(targetScroll,contentWidth-hand.clientWidth);
        const scrollDelta = hand.scrollLeft-previousScroll;

        for (const node of nodes) {
            animations.get(node)?.cancel();
            if (!motion() || !from.has(node)) continue;
            const prior = from.get(node);
            const shift = prior.left-node.offsetLeft+scrollDelta;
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
    compact.addEventListener('change',() => arrange());
    return {arrange,positions};
}
