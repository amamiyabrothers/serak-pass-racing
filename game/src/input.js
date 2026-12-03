// Keyboard + mouse. The game reads this once per fixed step; actions are
// edge-triggered bits the main loop consumes, steering is a live level.
//
// Drive: W / Up accelerates, S / Down brakes and reverses, A D / Left Right
// steer. Space is the handbrake (drift). P or Escape pauses, R restarts a
// race, Enter / Space / click confirms on menus. Dragging with the mouse
// steers toward the pointer as an assist; a click on a menu is a confirm.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_HANDBRAKE = 8;

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'handbrake',
};

export function createInput(canvas) {
  const held = { up: false, down: false, left: false, right: false, handbrake: false };
  let queued = 0;
  let mouse = { active: false, x: 0, y: 0 };

  function press(action) {
    queued |= action;
  }

  window.addEventListener('keydown', (event) => {
    const action = KEYMAP[event.code];
    if (action) {
      held[action] = true;
      if (event.code === 'Space') press(ACTION_CONFIRM);
      event.preventDefault();
      return;
    }
    if (event.code === 'Enter') press(ACTION_CONFIRM);
    else if (event.code === 'KeyP' || event.code === 'Escape') press(ACTION_PAUSE);
    else if (event.code === 'KeyR') press(ACTION_RESTART);
  });
  window.addEventListener('keyup', (event) => {
    const action = KEYMAP[event.code];
    if (action) held[action] = false;
  });
  window.addEventListener('blur', () => {
    held.up = held.down = held.left = held.right = held.handbrake = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse = { active: true, x: event.clientX - rect.left, y: event.clientY - rect.top };
    press(ACTION_CONFIRM);
  });
  window.addEventListener('pointerup', () => {
    mouse.active = false;
  });
  window.addEventListener('pointermove', (event) => {
    if (!mouse.active) return;
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
  });

  return {
    /** Drain the actions queued since the last call (edge-triggered). */
    takeActions() {
      const actions = queued;
      queued = 0;
      return actions;
    },
    /** Live driving state for this step: -1..1 steer, 0/1 throttle/brake. */
    drive() {
      const steer = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      return {
        steer,
        throttle: held.up ? 1 : 0,
        brake: held.down ? 1 : 0,
        handbrake: held.handbrake,
        pointer: mouse.active ? { x: mouse.x, y: mouse.y } : null,
      };
    },
    /** For tests: press and hold a key without a real keyboard. */
    testHold(code, down) {
      const action = KEYMAP[code];
      if (action) held[action] = down;
      else if (code === 'Enter' && down) press(ACTION_CONFIRM);
      else if (code === 'KeyR' && down) press(ACTION_RESTART);
      else if (code === 'KeyP' && down) press(ACTION_PAUSE);
    },
  };
}
