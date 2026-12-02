export function gestures(node, activate, dropped) {
    let gesture;
    let ignoreClick = false;
    function cancel() {
        if (!gesture) return;
        if (gesture.frame) cancelAnimationFrame(gesture.frame);
        gesture.ghost?.remove();
        gesture.mark?.classList.remove('insertion');
        gesture = null;
    }
    node.addEventListener('pointerdown', event => {
        if (event.button !== 0 || gesture || !dropped) return;
        ignoreClick = false;
        gesture = {id:event.pointerId,x:event.clientX,y:event.clientY};
        node.setPointerCapture(event.pointerId);
    });
    node.addEventListener('pointermove', event => {
        const drag = gesture;
        if (!drag || drag.id !== event.pointerId) return;
        if (!drag.ghost && Math.hypot(event.clientX-drag.x,event.clientY-drag.y) < 10) return;
        const point = {x:event.clientX,y:event.clientY};
        if (!drag.ghost) {
            drag.ghost = node.cloneNode(true);
            drag.ghost.removeAttribute('id');
            drag.ghost.classList.add('drag-ghost');
            drag.ghost.setAttribute('aria-hidden','true');
            document.body.append(drag.ghost);
        }
        if (drag.frame) cancelAnimationFrame(drag.frame);
        drag.frame = requestAnimationFrame(() => {
            drag.ghost.style.left = `${point.x-drag.ghost.offsetWidth/2}px`;
            drag.ghost.style.top = `${point.y-drag.ghost.offsetHeight/2}px`;
            const target = document.elementFromPoint(point.x,point.y)?.closest('#hand .card');
            if (drag.mark !== target) {
                drag.mark?.classList.remove('insertion');
                target?.classList.add('insertion');
                drag.mark = target;
            }
        });
    });
    node.addEventListener('pointerup', event => {
        if (!gesture || gesture.id !== event.pointerId) return;
        if (gesture.ghost) {
            ignoreClick = true;
            const target = document.elementFromPoint(event.clientX,event.clientY);
            cancel();
            dropped(target);
        } else {
            cancel();
        }
    });
    node.addEventListener('pointercancel',cancel);
    node.addEventListener('lostpointercapture',cancel);
    node.addEventListener('click', event => {
        if (ignoreClick && event.detail !== 0) { ignoreClick = false; return; }
        activate(event.pointerType || (event.detail ? 'mouse' : 'keyboard'));
    });
    return cancel;
}
