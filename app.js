const canv = document.getElementById('canvas');
const clearboard = document.getElementById('clearboard');
const undoButton = document.getElementById('undo');
const redoButton = document.getElementById('redo');
const pwidth = document.getElementById('pwidth');
const colorInput = document.getElementById('pstroke');
const colorSwatch = document.getElementById('color-swatch');
const board = document.getElementById('board');
const items = document.getElementById('items');
const moveItemsButton = document.getElementById('moveitems');

const maxHistoryEntries = 30;
const ctx = canv.getContext('2d');
let posX = 0;
let posY = 0;
let drawing = false;
let movingItem = null;
let moveOffsetX = 0;
let moveOffsetY = 0;
let moveItems = false;
let history = [];
let historyIndex = -1;
let restoringHistory = false;
const rotationCounts = new WeakMap();
const rotationAnimations = new WeakMap();
let lastPointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

function resizeCanvas() {
    const rect = canv.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const snapshot = document.createElement('canvas');
    snapshot.width = canv.width;
    snapshot.height = canv.height;
    if (snapshot.width && snapshot.height) {
        snapshot.getContext('2d').drawImage(canv, 0, 0);
    }

    canv.width = Math.round(rect.width * ratio);
    canv.height = Math.round(rect.height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    ctx.strokeStyle = document.getElementById('pstroke').value;
    ctx.lineWidth = pwidth.value;

    if (snapshot.width && snapshot.height) {
        ctx.drawImage(snapshot, 0, 0, snapshot.width, snapshot.height, 0, 0, rect.width, rect.height);
    }
}

resizeCanvas();
history.push(captureState());
historyIndex = 0;
updateHistoryButtons();
window.addEventListener('resize', resizeCanvas);

board.addEventListener('pointermove', (e) => {
    if (restoringHistory) return;
    lastPointer = { x: e.clientX, y: e.clientY };

    if (movingItem) {
        const bounds = board.getBoundingClientRect();
        const maxLeft = Math.max(0, bounds.width - movingItem.offsetWidth - 12);
        const maxTop = Math.max(12, bounds.height - movingItem.offsetHeight);
        const left = e.clientX - bounds.left - moveOffsetX;
        const top = e.clientY - bounds.top - moveOffsetY;
        movingItem.style.left = `${Math.min(maxLeft, Math.max(0, left))}px`;
        movingItem.style.top = `${Math.min(maxTop, Math.max(12, top))}px`;
        return;
    }

    draw(e);
});

board.addEventListener('pointerdown', (e) => {
    if (restoringHistory) return;
    if (e.target.closest('.delete-item')) return;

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
    init(e);
    drawing = true;
    board.setPointerCapture(e.pointerId);
});

function stopPointerAction(e) {
    const changed = drawing || Boolean(movingItem);
    drawing = false;
    movingItem = null;
    if (board.hasPointerCapture(e.pointerId)) {
        board.releasePointerCapture(e.pointerId);
    }
    if (changed) saveHistory();
}

board.addEventListener('pointerup', stopPointerAction);
board.addEventListener('pointercancel', stopPointerAction);

function init(e) {
    const bounds = canv.getBoundingClientRect();
    posX = e.clientX - bounds.left;
    posY = e.clientY - bounds.top;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(posX, posY, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(posX, posY);
}

function draw(e) {
    if (!drawing) return;

    const events = typeof e.getCoalescedEvents === 'function'
        ? e.getCoalescedEvents()
        : [e];
    const bounds = canv.getBoundingClientRect();

    for (const event of events) {
        const nextX = event.clientX - bounds.left;
        const nextY = event.clientY - bounds.top;
        const midpointX = (posX + nextX) / 2;
        const midpointY = (posY + nextY) / 2;

        ctx.quadraticCurveTo(posX, posY, midpointX, midpointY);
        ctx.stroke();
        posX = nextX;
        posY = nextY;
    }
}

function addPastedItem(src, x = lastPointer.x, y = lastPointer.y, recordHistory = true) {
    const item = document.createElement('div');
    item.className = 'board-item';
    item.style.left = `${x}px`;
    item.style.top = `${y}px`;
    item.dataset.src = src;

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

    const imageLoaded = new Promise((resolve, reject) => {
        image.addEventListener('load', () => {
            const bounds = board.getBoundingClientRect();
            const maxLeft = Math.max(0, bounds.width - item.offsetWidth - 12);
            const maxTop = Math.max(12, bounds.height - item.offsetHeight);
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

    item.append(image, deleteButton);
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
    moveItemsButton.setAttribute('aria-pressed', String(moveItems));
});

clearboard.addEventListener('click', () => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canv.width, canv.height);
    ctx.restore();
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

function captureState() {
    return {
        drawing: canv.toDataURL('image/png'),
        items: [...items.querySelectorAll('.board-item:not(.removing)')].map(item => ({
            src: item.dataset.src,
            left: item.style.left,
            top: item.style.top
        }))
    };
}

function sameState(first, second) {
    return first.drawing === second.drawing
        && first.items.length === second.items.length
        && first.items.every((item, index) => {
            const other = second.items[index];
            return item.src === other.src && item.left === other.left && item.top === other.top;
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
        const drawingImage = new Image();
        drawingImage.src = state.drawing;
        await drawingImage.decode();

        items.replaceChildren();
        await Promise.all(state.items.map(item => addPastedItem(
            item.src,
            Number.parseFloat(item.left),
            Number.parseFloat(item.top),
            false
        )));

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canv.width, canv.height);
        ctx.drawImage(drawingImage, 0, 0, canv.width, canv.height);
        ctx.restore();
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
