// Keyboard and mouse input. Keys are the primary controls; the mouse steers
// too — hold the pointer left or right of centre to bank, above or below to
// pitch — and a click confirms on the title and results screens.
export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_MUTE = 'mute';
export const ACTION_RESTART = 'restart';

const KEY_ACTIONS = {
  Enter: ACTION_CONFIRM,
  ' ': ACTION_CONFIRM,
  p: ACTION_PAUSE,
  P: ACTION_PAUSE,
  Escape: ACTION_PAUSE,
  m: ACTION_MUTE,
  M: ACTION_MUTE,
  r: ACTION_RESTART,
  R: ACTION_RESTART,
};

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, active: false, down: false, movedAt: 0 };

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.key);
    pressed.add(event.key);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
      event.preventDefault();
    }
  }
  function onKeyUp(event) {
    keys.delete(event.key);
  }
  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (event.clientX - rect.left) / rect.width - 0.5;
    mouse.y = (event.clientY - rect.top) / rect.height - 0.5;
    mouse.active = true;
    mouse.movedAt = performance.now();
  }
  function onMouseDown(event) {
    mouse.down = true;
    pressed.add('__mouse__');
    event.preventDefault();
  }
  function onMouseUp() {
    mouse.down = false;
  }
  function onBlur() {
    keys.clear();
    mouse.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  return {
    /** -1/0/+1 pitch command: up arrow (or mouse above centre) climbs. */
    pitch() {
      if (keys.has('ArrowUp')) return 1;
      if (keys.has('ArrowDown')) return -1;
      if (mouse.active && performance.now() - mouse.movedAt < 2500 && Math.abs(mouse.y) > 0.12) {
        return mouse.y < 0 ? 1 : -1;
      }
      return 0;
    },
    /** -1/0/+1 roll command: left arrow (or mouse left of centre) banks left. */
    roll() {
      if (keys.has('ArrowLeft')) return -1;
      if (keys.has('ArrowRight')) return 1;
      if (mouse.active && performance.now() - mouse.movedAt < 2500 && Math.abs(mouse.x) > 0.1) {
        return mouse.x < 0 ? -1 : 1;
      }
      return 0;
    },
    /** -1/0/+1 throttle command: W/S (or Shift/Ctrl). */
    throttle() {
      if (keys.has('w') || keys.has('W') || keys.has('Shift')) return 1;
      if (keys.has('s') || keys.has('S') || keys.has('Control')) return -1;
      return 0;
    },
    airbrake() {
      return keys.has(' ') || mouse.down;
    },
    /** True once for each key press since the last call. */
    takePressed(action) {
      for (const key of pressed) {
        if (KEY_ACTIONS[key] === action) {
          pressed.delete(key);
          return true;
        }
      }
      if (action === ACTION_CONFIRM && pressed.has('__mouse__')) {
        pressed.delete('__mouse__');
        return true;
      }
      return false;
    },
    /** Drain the press queue (used when changing screens). */
    clearPressed() {
      pressed.clear();
    },
  };
}
