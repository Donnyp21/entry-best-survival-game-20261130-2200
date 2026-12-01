// Emberfall Vale — keyboard and mouse. Each frame the game asks for one plain
// input object, so the live player and the screenshot autopilot drive the same
// step function through the same shape.
export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false };
  const pressed = new Set(); // keys pressed since the last frame was read

  function keyOf(e) { return e.key.length === 1 ? e.key.toLowerCase() : e.key; }

  window.addEventListener('keydown', (e) => {
    const k = keyOf(e);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (!e.repeat) pressed.add(k);
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(keyOf(e)));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
    mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
  });
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    mouse.down = true;
    mouse.clicked = true;
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
    mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
  });
  window.addEventListener('mouseup', () => { mouse.down = false; });

  // Read and clear this frame's edge-triggered actions. Held keys stay in `keys`.
  function read() {
    let mx = 0; let my = 0;
    if (keys.has('a') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('d') || keys.has('ArrowRight')) mx += 1;
    if (keys.has('w') || keys.has('ArrowUp')) my -= 1;
    if (keys.has('s') || keys.has('ArrowDown')) my += 1;
    const out = {
      mx, my,
      aimX: mouse.x, aimY: mouse.y,
      swing: mouse.clicked || mouse.down || keys.has(' '),
      interact: pressed.has('e'),
      eat: pressed.has('q'),
      cook: pressed.has('c'),
      fuel: pressed.has('f'),
      torch: pressed.has('t'),
      craft: pressed.has('1') ? 'fire' : pressed.has('2') ? 'torch' : pressed.has('3') ? 'palisade' : null,
      start: pressed.has('Enter') || mouse.clicked,
      restart: pressed.has('r'),
      pause: pressed.has('p'),
      mute: pressed.has('m'),
    };
    pressed.clear();
    mouse.clicked = false;
    return out;
  }

  return { read, keys };
}
