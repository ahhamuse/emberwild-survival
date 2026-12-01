// Keyboard and mouse: movement keys are read every frame, action keys are
// taken once per press. Mouse position is kept in world coordinates so a
// click can place a building where the player points.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_GATHER = 4;
export const ACTION_SWING = 8;

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  let mouseX = 0;
  let mouseY = 0;
  let mouseWorldX = 0;
  let mouseWorldY = 0;
  let clicked = false;
  let clickButton = 0;

  function codeOf(e) {
    return e.code;
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = e.clientX - rect.left;
    mouseY = e.clientY - rect.top;
  });
  canvas.addEventListener('mousedown', (e) => {
    clicked = true;
    clickButton = e.button;
    const rect = canvas.getBoundingClientRect();
    mouseX = e.clientX - rect.left;
    mouseY = e.clientY - rect.top;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function direction() {
    let x = 0;
    let y = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
    return { x, y };
  }

  return {
    direction,
    gatherHeld() {
      return keys.has('KeyE');
    },
    /** Keys pressed since the last call, then cleared. */
    takePressed() {
      const out = [...pressed];
      pressed.clear();
      return out;
    },
    /** A mouse click since the last call, or null. */
    takeClick() {
      if (!clicked) return null;
      clicked = false;
      return { x: mouseWorldX, y: mouseWorldY, button: clickButton };
    },
    setMouseWorld(x, y) {
      mouseWorldX = x;
      mouseWorldY = y;
    },
    mouse() {
      return { x: mouseX, y: mouseY };
    },
  };
}
