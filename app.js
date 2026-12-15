const canv = document.getElementById('canvas');
const clearboard = document.getElementById('clearboard');
const pwidth = document.getElementById('pwidth');

const ctx = canv.getContext('2d');
let posX = 0;
let posY = 0;
let drawing = false;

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
window.addEventListener('resize', resizeCanvas);
canv.addEventListener('pointerdown', (e) => {
    canv.setPointerCapture(e.pointerId);
    init(e);
    drawing = true;
});

canv.addEventListener('pointerup', (e) => {
    drawing = false;
    if (canv.hasPointerCapture(e.pointerId)) {
        canv.releasePointerCapture(e.pointerId);
    }
});

canv.addEventListener('pointercancel', () => {
    drawing = false;
});

canv.addEventListener('pointermove', (e) => {
    draw(e);
});

function init(e){
    posX = e.offsetX;
    posY = e.offsetY;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(posX, posY, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(posX, posY);
}

function draw(e){
    if (!drawing) return;

    const events = typeof e.getCoalescedEvents === 'function'
        ? e.getCoalescedEvents()
        : [e];

    for (const event of events) {
        const nextX = event.offsetX;
        const nextY = event.offsetY;
        const midpointX = (posX + nextX) / 2;
        const midpointY = (posY + nextY) / 2;

        ctx.quadraticCurveTo(posX, posY, midpointX, midpointY);
        ctx.stroke();
        posX = nextX;
        posY = nextY;
    }
}

clearboard.addEventListener('click', ()=>{
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canv.width, canv.height);
    ctx.restore();
}) 
    let colorInput = document.getElementById('pstroke');
    let colorValue = colorInput.value;

    colorInput.addEventListener('input', () => {
        ctx.strokeStyle = colorInput.value;
    });

    pwidth.addEventListener('input', (event) => {
        ctx.lineWidth = event.target.value;
        document.getElementById('strokelabel').innerHTML = Math.floor(event.target.value)

    });

    document.body.onkeyup = function (e) {
        if (e.key == " " ||
            e.code == "Space" ||
            e.keyCode == 32
        ) {
          let fname =  prompt('Save file name :', 'untitled') + '.png'
    var link = document.getElementById('link');
        link.setAttribute('download', fname);
        link.setAttribute('href', canv.toDataURL("image/png").replace("image/png", "image/octet-stream"));
        link.click();
        }
    }

     


        