// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), the
// renderer paints what is there, and the audio follows the flight. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the valley. ?shot=start|play|approach|end (with &seed=N)
// stages that scene instead of running the loop, paints it, and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';
import {
  EVENT_CRASH,
  EVENT_LANDED,
  EVENT_OVER,
  EVENT_RING,
  EVENT_TOUCHDOWN,
  SCREEN_OVER,
  SCREEN_PAUSE,
  SCREEN_PLAY,
  SCREEN_TITLE,
  createWorld,
} from './world.js';

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') ?? 1) || 1;
const shotName = params.get('shot');
const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();
const world = createWorld(seed);
const { state } = world;

try {
  state.best = Number(window.localStorage.getItem(BEST_KEY) ?? 0) || 0;
} catch {
  state.best = 0;
}

// For play-testing from the console or a CDP driver.
window.__game = { state, world };

function saveBest() {
  try {
    window.localStorage.setItem(BEST_KEY, String(state.best));
  } catch {
    // Private mode: the best score just does not persist.
  }
}

function announce() {
  const ring = world.nextRing();
  statusLine.textContent =
    state.screen === SCREEN_TITLE
      ? 'Harbor Run. Press Enter to take off.'
      : `Altitude ${Math.round((state.alt - 6) * 3.281)} feet, speed ${Math.round(state.speed * 1.944)} knots, `
      + `heading ${Math.round(((state.heading * 180) / Math.PI % 360 + 360) % 360)} degrees, `
      + `rings ${state.ringsDone} of 8${ring ? `, next ring ${Math.round(Math.hypot(ring.x - state.x, ring.z - state.z))} metres ahead` : ''}.`;
}

function handleEvents(events) {
  if (events & EVENT_RING) audio.ring();
  if (events & EVENT_TOUCHDOWN) audio.touchdown();
  if (events & EVENT_CRASH) audio.crash();
  if (events & EVENT_LANDED) audio.win();
  if (events & EVENT_OVER) saveBest();
}

function frameCommands() {
  return {
    pitch: input.pitch(),
    roll: input.roll(),
    throttle: input.throttle(),
    airbrake: input.airbrake(),
  };
}

if (shotName) {
  // Screenshot mode: stage the scene, paint it, signal readiness.
  const staged = stageShot(shotName, world);
  state.best = staged.best;
  renderer.draw(state, world, staged.screen);
  renderer.draw(state, world, staged.screen);
  announce();
  window.__shotReady = true;
} else {
  let last = performance.now();
  let accumulator = 0;
  let lastAnnounce = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    const elapsed = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (input.takePressed(ACTION_MUTE)) audio.toggleMute();
    if (state.screen === SCREEN_TITLE) {
      audio.unlock();
      if (input.takePressed(ACTION_CONFIRM)) {
        world.reset();
        state.screen = SCREEN_PLAY;
        input.clearPressed();
      }
    } else if (state.screen === SCREEN_PLAY) {
      if (input.takePressed(ACTION_PAUSE)) {
        state.screen = SCREEN_PAUSE;
        input.clearPressed();
      } else {
        accumulator += elapsed;
        while (accumulator >= STEP) {
          accumulator -= STEP;
          handleEvents(world.step(STEP, frameCommands()));
        }
        audio.update(state);
      }
    } else if (state.screen === SCREEN_PAUSE) {
      if (input.takePressed(ACTION_PAUSE) || input.takePressed(ACTION_CONFIRM)) {
        state.screen = SCREEN_PLAY;
        input.clearPressed();
      }
    } else if (state.screen === SCREEN_OVER) {
      if (input.takePressed(ACTION_RESTART) || input.takePressed(ACTION_CONFIRM)) {
        world.reset();
        state.screen = SCREEN_PLAY;
        input.clearPressed();
      }
    }
    renderer.draw(state, world, state.screen);
    if (now - lastAnnounce > 4000) {
      lastAnnounce = now;
      announce();
    }
  }
  renderer.draw(state, world, SCREEN_TITLE);
  requestAnimationFrame(loop);
}
