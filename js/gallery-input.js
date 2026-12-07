export function bindGalleryInput({ els, getLevel, onStep, onCloseDrawing, onOpenDrawing, onSelectRank, onDestroy }) {
    let start = null;
    let swiped = false;
    let swipeTimer = 0;

    const onPrev = () => onStep(-1);
    const onNext = () => onStep(1);
    const onThumbClick = event => {
        const button = event.target.closest("[data-rank]");
        if (button) onSelectRank(Number(button.dataset.rank));
    };
    const onKeyDown = event => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "ArrowRight") onStep(1);
        else if (event.key === "ArrowLeft") onStep(-1);
        else if (event.key === "Escape" && getLevel() === "photos") onCloseDrawing();
        else return;
        event.preventDefault();
    };
    const onPointerDown = event => {
        if (event.target.closest(".gallery__controls, .back-link")) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        start = { x: event.clientX, y: event.clientY };
        swiped = false;
    };
    const onPointerUp = event => {
        if (!start) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        start = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            swiped = true;
            clearTimeout(swipeTimer);
            swipeTimer = setTimeout(() => { swiped = false; }, 60);
            onStep(dx < 0 ? 1 : -1);
        }
    };
    const onPointerCancel = () => { start = null; };
    const onOpenClick = () => { if (!swiped) onOpenDrawing(); };
    const onPageHide = () => {
        clearTimeout(swipeTimer);
        onDestroy();
    };

    els.prev.addEventListener("click", onPrev);
    els.next.addEventListener("click", onNext);
    els.back.addEventListener("click", onCloseDrawing);
    els.thumbs.addEventListener("click", onThumbClick);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerCancel);
    els.open.addEventListener("click", onOpenClick);
    window.addEventListener("pagehide", onPageHide);

    return () => {
        clearTimeout(swipeTimer);
        els.prev.removeEventListener("click", onPrev);
        els.next.removeEventListener("click", onNext);
        els.back.removeEventListener("click", onCloseDrawing);
        els.thumbs.removeEventListener("click", onThumbClick);
        document.removeEventListener("keydown", onKeyDown);
        document.removeEventListener("pointerdown", onPointerDown);
        document.removeEventListener("pointerup", onPointerUp);
        document.removeEventListener("pointercancel", onPointerCancel);
        els.open.removeEventListener("click", onOpenClick);
        window.removeEventListener("pagehide", onPageHide);
    };
}