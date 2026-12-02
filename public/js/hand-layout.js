export function handLayout(hand, motion, spacing) {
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
        const key = [hand.clientWidth,width,inspected,factor,...nodes.map(node => node.dataset.card)].join(':');
        if (key === layoutKey) return;
        layoutKey = key;
        wave(-1);
        const edge = 8;
        const available = hand.clientWidth-2*edge;
        const maxStep = width*1.04;
        const grace = hand.clientWidth >= 700 ? Math.min(26,width*.16) : 0;
        const normalStep = Math.min(maxStep,Math.max(width*.26,(available-2*grace-width)/Math.max(1,nodes.length-1)));
        const widths = nodes.map((node,i) => i === inspected ? parseFloat(getComputedStyle(node).width) : width);

        const from = before ?? positions();
        const previousScroll = hand.scrollLeft;
        const prior = from.get(nodes[inspected]);
        const pointer = pointerX === undefined ? null : pointerX-hand.getBoundingClientRect().left;
        const priorLeft = prior ? prior.left-previousScroll : 0;
        const desiredLeft = pointer === null || !prior ? priorLeft :
            Math.min(Math.max(priorLeft,pointer-widths[inspected]+4),pointer-4);

        function distribute(leftStep, rightStep = leftStep) {
            const advances = widths.slice(0,-1).map((cardWidth,i) => {
                if (inspected < 0) return leftStep;
                if (i === inspected) return cardWidth+4;
                if (i === inspected-1) return Math.min(width*.94,leftStep*factor);
                if (i === inspected+1) return Math.min(maxStep,rightStep*factor);
                return i < inspected ? leftStep : rightStep;
            });
            const left = inspected < 0 ? 0 : advances.slice(0,inspected).reduce((sum,value) => sum+value,0);
            const total = widths.at(-1)+advances.reduce((sum,value) => sum+value,0);
            return {advances,total,left,right:total-left};
        }

        const fitsWidth = total => total <= available+.01;
        const normalFits = fitsWidth(width+normalStep*(nodes.length-1));
        const minStep = width*(normalFits ? .13 : .18);
        function fit(limit, measure) {
            let low = minStep, high = maxStep;
            for (let i = 0; i < 16; i++) {
                const middle = (low+high)/2;
                if (measure(middle) <= limit) low = middle;
                else high = middle;
            }
            return low;
        }

        let placement = distribute(normalStep);
        if (inspected >= 0 && !fitsWidth(placement.total)) {
            placement = distribute(fit(available,step => distribute(step).total));
        }
        if (prior && fitsWidth(placement.total)) {
            const minimum = distribute(minStep);
            const leftBudget = Math.max(minimum.left,Math.min(available-minimum.right,desiredLeft-edge));
            const rightBudget = available-leftBudget;
            placement = distribute(
                fit(leftBudget,step => distribute(step,minStep).left),
                fit(rightBudget,step => distribute(minStep,step).right),
            );
        }

        const {advances,total,left} = placement;
        let start = Math.max(edge,(hand.clientWidth-total)/2);
        const fits = fitsWidth(total);
        let targetScroll = fits ? 0 : previousScroll;
        if (prior) {
            start = Math.max(edge,Math.min(Math.max(edge,hand.clientWidth-edge-total),desiredLeft-left));
            if (!fits) {
                const lastVisibleLeft = Math.max(edge,hand.clientWidth-edge-widths[inspected]);
                targetScroll = start+left-Math.max(edge,Math.min(lastVisibleLeft,desiredLeft));
            }
        }

        hand.dataset.fits = String(fits);
        hand.style.setProperty('--hand-start',start+'px');
        for (let i = 1; i < nodes.length; i++) {
            nodes[i].style.setProperty('--card-margin',(advances[i-1]-widths[i-1])+'px');
        }
        hand.scrollLeft = targetScroll;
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
    return {arrange,positions};
}
