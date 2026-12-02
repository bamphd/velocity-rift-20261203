// Keyboard + touch input with buffering: a tap is never lost between simulation ticks.
export function createInput() {
  const held = new Set();
  const pressedQueue = [];
  const touch = { active: false, steer: 0, throttle: false, brake: false, drift: false, boost: false };
  let dragStartX = 0;
  let anyInputSeen = false;

  function markSeen() { anyInputSeen = true; }
  function queuePress(code) { if (!pressedQueue.includes(code)) pressedQueue.push(code); }

  function onKeyDown(event) {
    markSeen();
    if (!event.repeat) queuePress(event.code);
    held.add(event.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  }
  function onKeyUp(event) { held.delete(event.code); }

  function bindTouchButton(element, key) {
    if (!element) return;
    const on = (e) => { e.preventDefault(); markSeen(); touch[key] = true; queuePress('Touch' + key); };
    const off = (e) => { e.preventDefault(); touch[key] = false; };
    element.addEventListener('pointerdown', on);
    element.addEventListener('pointerup', off);
    element.addEventListener('pointercancel', off);
    element.addEventListener('pointerleave', off);
  }

  function bindDrag(canvas) {
    canvas.addEventListener('pointerdown', (e) => { markSeen(); touch.active = true; dragStartX = e.clientX; });
    canvas.addEventListener('pointermove', (e) => {
      if (!touch.active) return;
      const dx = (e.clientX - dragStartX) / 140;
      touch.steer = Math.max(-1, Math.min(1, dx));
    });
    const end = () => { touch.active = false; touch.steer = 0; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  return {
    attach(canvas, buttons) {
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      if (canvas) bindDrag(canvas);
      if (buttons) {
        bindTouchButton(buttons.throttle, 'throttle');
        bindTouchButton(buttons.brake, 'brake');
        bindTouchButton(buttons.drift, 'drift');
        bindTouchButton(buttons.boost, 'boost');
      }
    },
    sample() {
      let steer = 0;
      if (held.has('ArrowLeft') || held.has('KeyA')) steer -= 1;
      if (held.has('ArrowRight') || held.has('KeyD')) steer += 1;
      if (touch.active) steer = touch.steer;
      const throttle = held.has('ArrowUp') || held.has('KeyW') || touch.throttle;
      const brake = held.has('ArrowDown') || held.has('KeyS') || touch.brake;
      const drift = held.has('ShiftLeft') || held.has('ShiftRight') || held.has('KeyJ') || touch.drift;
      const boostHeld = held.has('Space') || held.has('KeyK') || touch.boost;
      const pressed = pressedQueue.splice(0, pressedQueue.length);
      return {
        steer,
        throttle: throttle ? 1 : 0,
        brake: brake ? 1 : 0,
        drift,
        boost: boostHeld,
        pressed,
        confirm: pressed.includes('Enter') || pressed.includes('Space') || pressed.includes('Touchthrottle'),
        mutePressed: pressed.includes('KeyM'),
        restartPressed: pressed.includes('KeyR'),
        pausePressed: pressed.includes('KeyP') || pressed.includes('Escape'),
        leftPressed: pressed.includes('ArrowLeft') || pressed.includes('KeyA'),
        rightPressed: pressed.includes('ArrowRight') || pressed.includes('KeyD'),
      };
    },
    seenInput() { return anyInputSeen; },
    clear() { held.clear(); pressedQueue.length = 0; touch.steer = 0; touch.active = false; },
  };
}
