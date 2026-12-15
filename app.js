const canv = document.getElementById('canvas');
const paper = document.getElementById('paper');
const clearboard = document.getElementById('clearboard');
const undoButton = document.getElementById('undo');
const redoButton = document.getElementById('redo');
const pwidth = document.getElementById('pwidth');
const colorInput = document.getElementById('pstroke');
const colorSwatch = document.getElementById('color-swatch');
const board = document.getElementById('board');
const items = document.getElementById('items');
const moveItemsButton = document.getElementById('moveitems');
const panModeButton = document.getElementById('panmode');

const maxHistoryEntries = 30;
const worldScale = 10;
const panMargin = 80;
const ctx = canv.getContext('2d');
let viewportWidth = 0;
let viewportHeight = 0;
let worldWidth = 0;
let worldHeight = 0;
let panX = 0;
let panY = 0;
let panInitialized = false;
let drawing = false;
let currentStroke = null;
let movingItem = null;
let resizingItem = null;
let resizeStart = null;
let moveOffsetX = 0;
let moveOffsetY = 0;
let moveItems = false;
let panMode = false;
let activeTouchPointers = new Map();
let panGesture = null;
let singlePanGesture = null;
let multiTouchActive = false;
let nativeMultiTouchActive = false;
let nativePanGesture = null;
let pendingTouch = null;
let strokes = [];
let history = [];
let historyIndex = -1;
let restoringHistory = false;
const rotationCounts = new WeakMap();
const rotationAnimations = new WeakMap();
let lastPointer = { x: 0, y: 0 };

function resizeCanvas() {
    const bounds = board.getBoundingClientRect();
    const nextViewportWidth = bounds.width;
    const nextViewportHeight = bounds.height;
    const previousWorldWidth = worldWidth;
    const previousWorldHeight = worldHeight;
    const previousCenterX = panInitialized ? viewportWidth / 2 - panX : 0;
    const previousCenterY = panInitialized ? viewportHeight / 2 - panY : 0;
    const ratio = window.devicePixelRatio || 1;

    viewportWidth = nextViewportWidth;
    viewportHeight = nextViewportHeight;
    worldWidth = viewportWidth * worldScale;
    worldHeight = viewportHeight * worldScale;

    canv.style.width = `${viewportWidth}px`;
    canv.style.height = `${viewportHeight}px`;
    canv.width = Math.round(viewportWidth * ratio);
    canv.height = Math.round(viewportHeight * ratio);
    paper.style.width = `${worldWidth}px`;
    paper.style.height = `${worldHeight}px`;
    items.style.width = `${worldWidth}px`;
    items.style.height = `${worldHeight}px`;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    ctx.strokeStyle = colorInput.value;
    ctx.lineWidth = pwidth.value;

    if (!panInitialized) {
        panX = -(worldWidth - viewportWidth) / 2;
        panY = -(worldHeight - viewportHeight) / 2;
        panInitialized = true;
    } else {
        panX = viewportWidth / 2 - previousCenterX * (worldWidth / previousWorldWidth);
        panY = viewportHeight / 2 - previousCenterY * (worldHeight / previousWorldHeight);
    }

    constrainPan();
    updateWorldPosition();
    lastPointer = clientToWorld(viewportWidth / 2, viewportHeight / 2);
    renderCanvas();
}

function constrainPan() {
    panX = Math.min(panMargin, Math.max(viewportWidth - worldWidth + panMargin, panX));
    panY = Math.min(panMargin, Math.max(viewportHeight - worldHeight + panMargin, panY));
}

function updateWorldPosition() {
    const transform = `translate(${panX}px, ${panY}px)`;
    paper.style.transform = transform;
    items.style.transform = transform;
}

function clientToWorld(clientX, clientY) {
    const bounds = board.getBoundingClientRect();
    return {
        x: clientX - bounds.left - panX,
        y: clientY - bounds.top - panY
    };
}

function setWorldTransform() {
    const ratio = window.devicePixelRatio || 1;
    ctx.setTransform(ratio, 0, 0, ratio, panX * ratio, panY * ratio);
}

function renderStroke(stroke) {
    if (!stroke.points.length) return;

    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const first = stroke.points[0];
    ctx.beginPath();
    ctx.arc(first.x, first.y, stroke.width / 2, 0, Math.PI * 2);
    ctx.fill();

    if (stroke.points.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    for (let index = 1; index < stroke.points.length; index += 1) {
        const previous = stroke.points[index - 1];
        const point = stroke.points[index];
        const midpointX = (previous.x + point.x) / 2;
        const midpointY = (previous.y + point.y) / 2;
        ctx.quadraticCurveTo(previous.x, previous.y, midpointX, midpointY);
    }
    const last = stroke.points[stroke.points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
}

function renderCanvas() {
    const ratio = window.devicePixelRatio || 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canv.width, canv.height);
    setWorldTransform();
    strokes.forEach(renderStroke);
    if (currentStroke) renderStroke(currentStroke);
    ctx.restore();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function drawStrokeSegment(stroke, previous, point) {
    const midpointX = (previous.x + point.x) / 2;
    const midpointY = (previous.y + point.y) / 2;
    ctx.save();
    setWorldTransform();
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(previous.x, previous.y);
    ctx.quadraticCurveTo(previous.x, previous.y, midpointX, midpointY);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    ctx.restore();
}

function startStroke(point) {
    currentStroke = {
        color: ctx.strokeStyle,
        width: ctx.lineWidth,
        points: [point]
    };
    drawing = true;
    ctx.save();
    setWorldTransform();
    ctx.fillStyle = currentStroke.color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, currentStroke.width / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

function finishStroke() {
    if (!currentStroke) return;
    strokes.push(currentStroke);
    currentStroke = null;
    drawing = false;
    saveHistory();
}

resizeCanvas();
history.push(captureState());
historyIndex = 0;
updateHistoryButtons();
window.addEventListener('resize', resizeCanvas);

board.addEventListener('pointermove', (e) => {
    if (restoringHistory || nativeMultiTouchActive) return;

    if (e.pointerType === 'touch' && activeTouchPointers.has(e.pointerId)) {
        activeTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (multiTouchActive) {
        if (panMode && activeTouchPointers.size >= 2 && panGesture) {
            const [first, second] = [...activeTouchPointers.values()];
            const midpointX = (first.x + second.x) / 2;
            const midpointY = (first.y + second.y) / 2;
            panX = panGesture.panX + midpointX - panGesture.x;
            panY = panGesture.panY + midpointY - panGesture.y;
            constrainPan();
            updateWorldPosition();
            renderCanvas();
            lastPointer = clientToWorld(midpointX, midpointY);
        }
        return;
    }

    if (singlePanGesture?.pointerId === e.pointerId) {
        panX = singlePanGesture.panX + e.clientX - singlePanGesture.x;
        panY = singlePanGesture.panY + e.clientY - singlePanGesture.y;
        constrainPan();
        updateWorldPosition();
        renderCanvas();
        lastPointer = clientToWorld(e.clientX, e.clientY);
        return;
    }

    if (e.pointerType === 'touch' && pendingTouch?.pointerId === e.pointerId) {
        const distance = Math.hypot(
            e.clientX - pendingTouch.clientX,
            e.clientY - pendingTouch.clientY
        );
        if (distance > 2) {
            startStroke(pendingTouch.world);
            pendingTouch = null;
        } else {
            return;
        }
    }

    lastPointer = clientToWorld(e.clientX, e.clientY);

    if (resizingItem && resizeStart) {
        const deltaX = e.clientX - resizeStart.clientX;
        const deltaY = e.clientY - resizeStart.clientY;
        const widthFromX = resizeStart.width + deltaX;
        const widthFromY = (resizeStart.height + deltaY) * resizeStart.ratio;
        const proposedWidth = Math.abs(deltaX) >= Math.abs(deltaY * resizeStart.ratio)
            ? widthFromX
            : widthFromY;
        const maxWidth = Math.max(40, Math.min(
            worldWidth - resizeStart.left - 12,
            (worldHeight - resizeStart.top - 12) * resizeStart.ratio
        ));
        const width = Math.min(maxWidth, Math.max(40, proposedWidth));
        resizingItem.style.width = `${width}px`;
        resizingItem.style.height = `${width / resizeStart.ratio}px`;
        resizingItem.classList.add('resized');
        return;
    }

    if (movingItem) {
        const left = lastPointer.x - moveOffsetX;
        const top = lastPointer.y - moveOffsetY;
        const maxLeft = Math.max(0, worldWidth - movingItem.offsetWidth - 12);
        const maxTop = Math.max(12, worldHeight - movingItem.offsetHeight);
        movingItem.style.left = `${Math.min(maxLeft, Math.max(0, left))}px`;
        movingItem.style.top = `${Math.min(maxTop, Math.max(12, top))}px`;
        return;
    }

    draw(e);
});

board.addEventListener('pointerdown', (e) => {
    if (restoringHistory) return;
    if (nativeMultiTouchActive && e.pointerType === 'touch') {
        e.preventDefault();
        return;
    }

    if (e.pointerType === 'touch') {
        activeTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouchPointers.size >= 2) {
            e.preventDefault();
            multiTouchActive = true;
            pendingTouch = null;
            if (currentStroke) finishStroke();
            if (movingItem) {
                movingItem = null;
                saveHistory();
            }
            if (resizingItem) {
                resizingItem = null;
                resizeStart = null;
                saveHistory();
            }
            panGesture = null;
            if (panMode) {
                const [first, second] = [...activeTouchPointers.values()];
                panGesture = {
                    x: (first.x + second.x) / 2,
                    y: (first.y + second.y) / 2,
                    panX,
                    panY
                };
                board.classList.add('is-panning');
            }
            singlePanGesture = null;
            board.setPointerCapture(e.pointerId);
            return;
        }
    }

    if (panMode) {
        e.preventDefault();
        pendingTouch = null;
        singlePanGesture = {
            pointerId: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            panX,
            panY
        };
        board.classList.add('is-panning');
        board.setPointerCapture(e.pointerId);
        return;
    }

    if (e.target.closest('.delete-item')) return;

    const resizeHandle = e.target.closest('.resize-item');
    if (moveItems && resizeHandle) {
        e.preventDefault();
        resizingItem = resizeHandle.closest('.board-item');
        const itemBounds = resizingItem.getBoundingClientRect();
        resizeStart = {
            clientX: e.clientX,
            clientY: e.clientY,
            width: itemBounds.width,
            height: itemBounds.height,
            ratio: itemBounds.width / itemBounds.height,
            left: Number.parseFloat(resizingItem.style.left) || 0,
            top: Number.parseFloat(resizingItem.style.top) || 0
        };
        board.setPointerCapture(e.pointerId);
        return;
    }

    const item = e.target.closest('.board-item');
    if (moveItems && item) {
        e.preventDefault();
        movingItem = item;
        const itemBounds = item.getBoundingClientRect();
        moveOffsetX = e.clientX - itemBounds.left;
        moveOffsetY = e.clientY - itemBounds.top;
        board.setPointerCapture(e.pointerId);
        return;
    }

    if (moveItems) return;
    if (e.pointerType === 'touch') {
        pendingTouch = {
            pointerId: e.pointerId,
            clientX: e.clientX,
            clientY: e.clientY,
            world: clientToWorld(e.clientX, e.clientY)
        };
        board.setPointerCapture(e.pointerId);
        return;
    }

    startStroke(clientToWorld(e.clientX, e.clientY));
    board.setPointerCapture(e.pointerId);
});

function stopPointerAction(e) {
    if (nativeMultiTouchActive && e.pointerType === 'touch') {
        if (board.hasPointerCapture(e.pointerId)) {
            board.releasePointerCapture(e.pointerId);
        }
        return;
    }

    if (e.pointerType === 'touch') {
        if (e.type === 'pointerup'
            && !multiTouchActive
            && pendingTouch?.pointerId === e.pointerId) {
            startStroke(pendingTouch.world);
        }

        activeTouchPointers.delete(e.pointerId);
        if (activeTouchPointers.size === 0) {
            multiTouchActive = false;
            panGesture = null;
            pendingTouch = null;
        } else if (multiTouchActive) {
            panGesture = null;
        }
    }

    if (singlePanGesture?.pointerId === e.pointerId) {
        singlePanGesture = null;
    }
    if (resizingItem) {
        resizingItem = null;
        resizeStart = null;
        saveHistory();
    }
    if (currentStroke) finishStroke();
    if (movingItem) {
        movingItem = null;
        saveHistory();
    }
    if (board.hasPointerCapture(e.pointerId)) {
        board.releasePointerCapture(e.pointerId);
    }
    board.classList.toggle('is-panning', Boolean(singlePanGesture || (multiTouchActive && panMode && panGesture)));
}

board.addEventListener('pointerup', stopPointerAction);
board.addEventListener('pointercancel', stopPointerAction);

function touchMidpoint(touches) {
    const first = touches[0];
    const second = touches[1];
    return {
        x: (first.clientX + second.clientX) / 2,
        y: (first.clientY + second.clientY) / 2
    };
}

function beginNativeMultiTouch(e) {
    e.preventDefault();
    nativeMultiTouchActive = true;
    multiTouchActive = true;
    pendingTouch = null;
    singlePanGesture = null;
    if (currentStroke) finishStroke();
    if (movingItem) {
        movingItem = null;
        saveHistory();
    }

    nativePanGesture = null;
    if (panMode) {
        const midpoint = touchMidpoint(e.touches);
        nativePanGesture = { ...midpoint, panX, panY };
        board.classList.add('is-panning');
    } else {
        board.classList.remove('is-panning');
    }
}

board.addEventListener('touchstart', (e) => {
    if (e.touches.length >= 2) beginNativeMultiTouch(e);
}, { passive: false });

board.addEventListener('touchmove', (e) => {
    if (!nativeMultiTouchActive) return;
    e.preventDefault();
    if (!panMode || e.touches.length < 2 || !nativePanGesture) return;

    const midpoint = touchMidpoint(e.touches);
    panX = nativePanGesture.panX + midpoint.x - nativePanGesture.x;
    panY = nativePanGesture.panY + midpoint.y - nativePanGesture.y;
    constrainPan();
    updateWorldPosition();
    renderCanvas();
    lastPointer = clientToWorld(midpoint.x, midpoint.y);
}, { passive: false });

function endNativeMultiTouch(e) {
    if (!nativeMultiTouchActive) return;
    e.preventDefault();
    if (e.touches.length === 0) {
        nativeMultiTouchActive = false;
        multiTouchActive = false;
        activeTouchPointers.clear();
        pendingTouch = null;
        nativePanGesture = null;
        panGesture = null;
        board.classList.remove('is-panning');
    } else if (e.touches.length < 2) {
        nativePanGesture = null;
        panGesture = null;
        board.classList.remove('is-panning');
    }
}

board.addEventListener('touchend', endNativeMultiTouch, { passive: false });
board.addEventListener('touchcancel', endNativeMultiTouch, { passive: false });

board.addEventListener('wheel', (e) => {
    if (!panMode) return;
    e.preventDefault();
    panX -= e.deltaX;
    panY -= e.deltaY;
    constrainPan();
    updateWorldPosition();
    renderCanvas();
}, { passive: false });

function draw(e) {
    if (!drawing || !currentStroke) return;

    const events = typeof e.getCoalescedEvents === 'function'
        ? e.getCoalescedEvents()
        : [e];
    for (const event of events) {
        const point = clientToWorld(event.clientX, event.clientY);
        const previous = currentStroke.points[currentStroke.points.length - 1];
        currentStroke.points.push(point);
        drawStrokeSegment(currentStroke, previous, point);
    }
}

function addPastedItem(src, x = lastPointer.x, y = lastPointer.y, recordHistory = true, size = null) {
    const item = document.createElement('div');
    item.className = 'board-item';
    item.style.left = `${x}px`;
    item.style.top = `${y}px`;
    item.dataset.src = src;
    if (size?.width && size?.height) {
        item.classList.add('resized');
        item.style.width = size.width;
        item.style.height = size.height;
    }

    const image = document.createElement('img');
    image.alt = 'Pasted whiteboard item';
    image.draggable = false;
    const deleteButton = document.createElement('button');
    deleteButton.className = 'delete-item';
    deleteButton.type = 'button';
    deleteButton.setAttribute('aria-label', 'Delete pasted item');
    deleteButton.textContent = '×';
    deleteButton.addEventListener('click', () => {
        item.classList.add('removing');
        saveHistory();
        item.addEventListener('animationend', () => item.remove(), { once: true });
    });

    const resizeButton = document.createElement('button');
    resizeButton.className = 'resize-item';
    resizeButton.type = 'button';
    resizeButton.setAttribute('aria-label', 'Resize pasted item');
    resizeButton.title = 'Resize item';

    const imageLoaded = new Promise((resolve, reject) => {
        image.addEventListener('load', () => {
            const maxLeft = Math.max(0, worldWidth - item.offsetWidth - 12);
            const maxTop = Math.max(12, worldHeight - item.offsetHeight);
            const left = Number.parseFloat(item.style.left) || 0;
            const top = Number.parseFloat(item.style.top) || 12;
            item.style.left = `${Math.min(maxLeft, Math.max(0, left))}px`;
            item.style.top = `${Math.min(maxTop, Math.max(12, top))}px`;
            if (recordHistory && item.isConnected) saveHistory();
            resolve();
        }, { once: true });
        image.addEventListener('error', () => {
            item.remove();
            reject(new Error('Unable to load the pasted item.'));
        }, { once: true });
    });

    item.append(image, deleteButton, resizeButton);
    items.append(item);
    image.src = src;
    return imageLoaded;
}

function textToImage(text) {
    const padding = 12;
    const maxTextWidth = 420;
    const lineHeight = 24;
    const textCanvas = document.createElement('canvas');
    const textContext = textCanvas.getContext('2d');
    textContext.font = '18px Arial, sans-serif';

    const lines = [];
    for (const paragraph of text.split(/\r?\n/)) {
        let line = '';
        for (const word of paragraph.split(/\s+/)) {
            const candidate = line ? `${line} ${word}` : word;
            if (line && textContext.measureText(candidate).width > maxTextWidth) {
                lines.push(line);
                line = word;
            } else {
                line = candidate;
            }
        }
        lines.push(line);
    }

    const textWidth = Math.max(1, ...lines.map(line => textContext.measureText(line).width));
    textCanvas.width = Math.ceil(Math.min(maxTextWidth, textWidth) + padding * 2);
    textCanvas.height = Math.max(lineHeight, lines.length * lineHeight) + padding * 2;
    textContext.font = '18px Arial, sans-serif';
    textContext.fillStyle = '#111';
    textContext.textBaseline = 'top';
    lines.forEach((line, index) => {
        textContext.fillText(line, padding, padding + index * lineHeight);
    });
    return textCanvas.toDataURL('image/png');
}

function readImageAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.addEventListener('load', () => {
            if (typeof reader.result === 'string') {
                resolve(reader.result);
            } else {
                reject(new Error('Unable to read the clipboard image.'));
            }
        }, { once: true });
        reader.addEventListener('error', () => {
            reject(reader.error || new Error('Unable to read the clipboard image.'));
        }, { once: true });
        reader.readAsDataURL(file);
    });
}

document.addEventListener('paste', (e) => {
    const clipboard = e.clipboardData;
    if (!clipboard) return;

    const imageSources = [];
    for (const entry of clipboard.items) {
        if (entry.type.startsWith('image/')) {
            const imageFile = entry.getAsFile();
            if (imageFile) imageSources.push(readImageAsDataURL(imageFile));
        }
    }

    const text = clipboard.getData('text/plain');
    if (text) imageSources.push(Promise.resolve(textToImage(text)));
    if (!imageSources.length) return;

    e.preventDefault();
    const x = lastPointer.x;
    const y = lastPointer.y;
    Promise.allSettled(imageSources.map(source => source.then(src => addPastedItem(src, x, y, false))))
        .then(results => {
            const failures = results.filter(result => result.status === 'rejected');
            if (failures.length) {
                console.error('Unable to paste clipboard content:', failures.map(result => result.reason));
            }
            if (results.some(result => result.status === 'fulfilled')) saveHistory();
        });
});

moveItemsButton.addEventListener('click', () => {
    moveItems = !moveItems;
    if (moveItems && panMode) {
        panMode = false;
        panModeButton.setAttribute('aria-pressed', 'false');
        board.classList.remove('pan-mode');
    }
    moveItemsButton.setAttribute('aria-pressed', String(moveItems));
    board.classList.toggle('move-items-mode', moveItems);
});

panModeButton.addEventListener('click', () => {
    panMode = !panMode;
    if (panMode && moveItems) {
        moveItems = false;
        moveItemsButton.setAttribute('aria-pressed', 'false');
        board.classList.remove('move-items-mode');
    }
    panModeButton.setAttribute('aria-pressed', String(panMode));
    board.classList.toggle('pan-mode', panMode);
});

clearboard.addEventListener('click', () => {
    strokes = [];
    currentStroke = null;
    drawing = false;
    renderCanvas();
    items.replaceChildren();
    saveHistory();
});

undoButton.addEventListener('click', () => {
    if (restoringHistory) return;
    if (historyIndex <= 0) {
        shakeUnavailableButton(undoButton);
        return;
    }
    rotateHistoryIcon(undoButton);
    restoreHistory(historyIndex - 1);
});

redoButton.addEventListener('click', () => {
    if (restoringHistory) return;
    if (historyIndex >= history.length - 1) {
        shakeUnavailableButton(redoButton);
        return;
    }
    rotateHistoryIcon(redoButton);
    restoreHistory(historyIndex + 1);
});

function cloneStrokes(source) {
    return source.map(stroke => ({
        color: stroke.color,
        width: stroke.width,
        points: stroke.points.map(point => ({ x: point.x, y: point.y }))
    }));
}

function captureState() {
    return {
        strokes: cloneStrokes(strokes),
        items: [...items.querySelectorAll('.board-item:not(.removing)')].map(item => ({
            src: item.dataset.src,
            left: item.style.left,
            top: item.style.top,
            width: item.style.width,
            height: item.style.height
        }))
    };
}

function sameState(first, second) {
    return first.strokes.length === second.strokes.length
        && first.strokes.every((stroke, strokeIndex) => {
            const other = second.strokes[strokeIndex];
            return stroke.color === other.color
                && stroke.width === other.width
                && stroke.points.length === other.points.length
                && stroke.points.every((point, pointIndex) => {
                    const otherPoint = other.points[pointIndex];
                    return point.x === otherPoint.x && point.y === otherPoint.y;
                });
        })
        && first.items.length === second.items.length
        && first.items.every((item, index) => {
            const other = second.items[index];
            return item.src === other.src
                && item.left === other.left
                && item.top === other.top
                && item.width === other.width
                && item.height === other.height;
        });
}

function saveHistory() {
    if (restoringHistory) return;
    const nextState = captureState();
    if (historyIndex >= 0 && sameState(history[historyIndex], nextState)) return;

    history = history.slice(0, historyIndex + 1);
    history.push(nextState);
    if (history.length > maxHistoryEntries) history.shift();
    historyIndex = history.length - 1;
    updateHistoryButtons();
}

function updateHistoryButtons() {
    undoButton.setAttribute('aria-disabled', String(restoringHistory || historyIndex <= 0));
    redoButton.setAttribute('aria-disabled', String(restoringHistory || historyIndex >= history.length - 1));
}

function shakeUnavailableButton(button) {
    button.classList.remove('unavailable-shake');
    void button.offsetWidth;
    button.classList.add('unavailable-shake');

    const finishShake = (event) => {
        if (event.animationName !== 'unavailable-shake') return;
        button.classList.remove('unavailable-shake');
        button.removeEventListener('animationend', finishShake);
    };
    button.addEventListener('animationend', finishShake);
}

function rotateHistoryIcon(button) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const count = (rotationCounts.get(button) || 0) + 1;
    rotationCounts.set(button, count);
    rotationAnimations.get(button)?.cancel();

    const direction = button.id === 'undo' ? -1 : 1;
    const spin = button.querySelector('svg').animate(
        [
            { transform: 'rotate(0deg)' },
            { transform: `rotate(${direction * count * 360}deg)` }
        ],
        { duration: Math.min(500 + count * 120, 1600), easing: 'ease-in-out' }
    );
    rotationAnimations.set(button, spin);
    spin.addEventListener('finish', () => {
        if (rotationAnimations.get(button) === spin) {
            spin.cancel();
            rotationAnimations.delete(button);
        }
    }, { once: true });
}

async function restoreHistory(index) {
    if (restoringHistory || index < 0 || index >= history.length || index === historyIndex) return;

    restoringHistory = true;
    updateHistoryButtons();
    try {
        const state = history[index];
        items.replaceChildren();
        await Promise.all(state.items.map(item => addPastedItem(
            item.src,
            Number.parseFloat(item.left),
            Number.parseFloat(item.top),
            false,
            { width: item.width, height: item.height }
        )));
        strokes = cloneStrokes(state.strokes);
        currentStroke = null;
        drawing = false;
        renderCanvas();
        historyIndex = index;
    } catch (error) {
        console.error('Unable to restore board history:', error);
    } finally {
        restoringHistory = false;
        updateHistoryButtons();
    }
}

colorSwatch.style.setProperty('--swatch-color', colorInput.value);
colorSwatch.addEventListener('click', () => colorInput.click());
colorSwatch.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        colorInput.click();
    }
});

colorInput.addEventListener('input', () => {
    ctx.strokeStyle = colorInput.value;
    colorSwatch.style.setProperty('--swatch-color', colorInput.value);
});

pwidth.addEventListener('input', (event) => {
    ctx.lineWidth = event.target.value;
    document.getElementById('strokelabel').innerHTML = Math.floor(event.target.value);
});

document.body.onkeyup = function (e) {
    if (e.key == " " ||
        e.code == "Space" ||
        e.keyCode == 32
    ) {
        const fname = prompt('Save file name :', 'untitled') + '.png';
        const link = document.getElementById('link');
        link.setAttribute('download', fname);
        link.setAttribute('href', canv.toDataURL("image/png").replace("image/png", "image/octet-stream"));
        link.click();
    }
};
