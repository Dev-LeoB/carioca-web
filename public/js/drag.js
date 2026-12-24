const holdMs = 350;
const threshold = 8;

export function gestures(node, activate, dropped, scroller = null) {
    let gesture;
    let ignoreClick = false;

    function cancel() {
        if (!gesture) return;
        const {id, frame, timer, ghost, mark} = gesture;
        gesture = null;
        clearTimeout(timer);
        if (frame) cancelAnimationFrame(frame);
        ghost?.remove();
        mark?.classList.remove('insertion');
        if (node.hasPointerCapture(id)) node.releasePointerCapture(id);
        node.classList.remove('grab-ready');
        scroller?.classList.remove('panning');
    }

    node.addEventListener('pointerdown', event => {
        if (event.button !== 0 || gesture || !dropped) return;
        ignoreClick = false;
        gesture = {id:event.pointerId,x:event.clientX,y:event.clientY,scroll:scroller?.scrollLeft, mode:scroller ? 'pending' : 'drag'};
        if (scroller) gesture.timer = setTimeout(() => {
            if (gesture?.mode !== 'pending') return;
            gesture.mode = 'held';
            ignoreClick = true;
            node.classList.add('grab-ready');
        },holdMs);
        node.setPointerCapture(event.pointerId);
    });
    node.addEventListener('pointermove', event => {
        const drag = gesture;
        if (!drag || drag.id !== event.pointerId) return;
        const dx = event.clientX-drag.x;
        const dy = event.clientY-drag.y;
        if (!drag.ghost && drag.mode !== 'pan' && Math.hypot(dx,dy) < threshold) return;
        if (drag.mode === 'pending') {
            clearTimeout(drag.timer);
            drag.mode = dy < 0 && -dy > Math.abs(dx) ? 'drag' : 'pan';
            ignoreClick = true;
            if (drag.mode === 'pan') scroller.classList.add('panning');
        }
        if (drag.mode === 'pan') {
            scroller.scrollLeft = drag.scroll-dx;
            return;
        }
        if (!drag.ghost) {
            drag.ghost = node.cloneNode(true);
            drag.ghost.removeAttribute('id');
            drag.ghost.classList.add('drag-ghost');
            drag.ghost.setAttribute('aria-hidden','true');
            document.body.append(drag.ghost);
        }
        const {clientX:x,clientY:y} = event;
        if (drag.frame) cancelAnimationFrame(drag.frame);
        drag.frame = requestAnimationFrame(function position() {
            if (scroller) {
                const rect = scroller.getBoundingClientRect();
                const edge = Math.min(36,rect.width/8);
                if (y >= rect.top && y <= rect.bottom) {
                    const shift = x < rect.left+edge ? -12 : x > rect.right-edge ? 12 : 0;
                    const prior = scroller.scrollLeft;
                    scroller.scrollLeft += shift;
                    if (scroller.scrollLeft !== prior) drag.frame = requestAnimationFrame(position);
                }
            }
            drag.ghost.style.left = x+'px';
            drag.ghost.style.top = y+'px';
            const target = document.elementFromPoint(x,y)?.closest('#hand .card');
            if (drag.mark !== target) {
                drag.mark?.classList.remove('insertion');
                target?.classList.add('insertion');
                drag.mark = target;
            }
        });
    });
    node.addEventListener('pointerup', event => {
        if (!gesture || gesture.id !== event.pointerId) return;
        const wasDragging = Boolean(gesture.ghost);
        const target = wasDragging ? document.elementFromPoint(event.clientX,event.clientY) : null;
        ignoreClick ||= wasDragging;
        cancel();
        if (wasDragging) dropped(target);
    });
    node.addEventListener('pointercancel',cancel);
    node.addEventListener('lostpointercapture',cancel);
    node.addEventListener('contextmenu',event => { if (scroller && gesture) event.preventDefault(); });
    node.addEventListener('click', event => {
        if (ignoreClick && event.detail !== 0) { ignoreClick = false; return; }
        activate(event.pointerType || (event.detail ? 'mouse' : 'keyboard'),event);
    });
    return cancel;
}
