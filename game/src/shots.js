// The screenshot scenes behind ?shot=start|play|approach|end. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (bank toward the next ring, pitch toward its
// altitude, throttle to hold cruise speed), so the frame is what a real game
// looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './world.js';
import { angleDiff, clamp } from './random.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 24;
const LIMIT_SECONDS = 260;
const SAMPLE = STEP;

/** Steer the plane toward `target` ({x, y, z}) at `speed`, or land. The
 * commands it returns are the world's -1..1 stick commands, not angles.
 * On final the heading follows the runway centreline: south, corrected
 * toward the line by the plane's offset from it. */
function autopilot(state, target, landing) {
  const dx = target.x - state.x;
  const dz = target.z - state.z;
  const wantedHeading = landing
    ? Math.PI + clamp(state.x * 0.002, -0.5, 0.5)
    : Math.atan2(dx, dz);
  const headingError = angleDiff(state.heading, wantedHeading);
  const roll = clamp(headingError * 1.6, -1, 1);
  let pitch = 0;
  let throttle = 0;
  if (!state.airborne) {
    // Full throttle down the runway, rotate once fast enough.
    throttle = 1;
    pitch = state.speed > 36 ? 1 : 0;
  } else if (landing) {
    // Final approach: hold a gentle 3-degree slope to the touchdown point.
    const dist = Math.hypot(dx, dz);
    const wantAlt = 6 + dist * 0.052;
    pitch = clamp((wantAlt - state.alt) * 0.03, -0.5, 0.5);
    throttle = 0.32;
    if (state.alt < 20) {
      // Flare: ease the descent and let the speed bleed off.
      pitch = -0.25;
      throttle = 0.1;
    }
  } else {
    pitch = clamp((target.y - state.alt) * 0.03, -1, 1);
    throttle = state.speed < 52 ? 1 : 0.62;
  }
  return { pitch, roll, throttle: throttle - state.throttle > 0.05 ? 1 : throttle - state.throttle < -0.05 ? -1 : 0, airbrake: false };
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * The autopilot drives through world.step, so the staged frame obeys the
 * same physics, rings and crashes as a player's flight.
 */
export function stageShot(name, world) {
  const { state } = world;
  world.reset();
  state.screen = SCREEN_PLAY;
  const stepWorld = (target, landing) => {
    const cmd = autopilot(state, target, landing);
    // The throttle command is a rate (-1/0/+1), so the autopilot nudges the
    // throttle toward its target a little every step.
    return world.step(SAMPLE, { pitch: cmd.pitch, roll: cmd.roll, throttle: cmd.throttle, airbrake: false });
  };
  const flyTo = (target, landing, maxSeconds) => {
    for (let i = 0; i < maxSeconds / SAMPLE; i += 1) {
      const events = stepWorld(target, landing);
      if (events & 8) return true; // EVENT_OVER
      if (!landing && world.nextRing() !== target) return false; // ring flown
      if (landing && state.grounded && state.ringsDone === 8) return true;
    }
    return false;
  };

  if (name !== 'play' && name !== 'approach' && name !== 'end') {
    // Start: rolling down the runway on the title screen.
    state.throttle = 0.85;
    for (let i = 0; i < START_SECONDS / SAMPLE; i += 1) {
      world.step(SAMPLE, { pitch: 0, roll: 0, throttle: 1, airbrake: false });
    }
    state.screen = SCREEN_TITLE;
    return { screen: SCREEN_TITLE, best: 0 };
  }

  // Play: take off and fly the first rings.
  let ring = world.nextRing();
  for (let i = 0; i < PLAY_SECONDS / SAMPLE; i += 1) {
    const target = world.nextRing() ?? ring;
    const events = stepWorld(target, false);
    if (events & 8) break;
    ring = world.nextRing() ?? ring;
  }
  if (name === 'play') {
    return { screen: SCREEN_PLAY, best: state.score };
  }

  // Approach and end: fly the rest of the course, then land.
  for (let n = 0; n < 8; n += 1) {
    const target = world.nextRing();
    if (!target) break;
    if (flyTo(target, false, 90)) break;
  }
  const runway = { x: 0, y: 6, z: 900 };
  if (name === 'approach') {
    // Stop on final: low, lined up, the runway ahead.
    for (let i = 0; i < 120 / SAMPLE; i += 1) {
      const events = stepWorld(runway, true);
      if (events & 8) break;
      const dist = Math.hypot(state.x - runway.x, state.z - runway.z);
      if (state.ringsDone === 8 && dist < 800 && state.alt < 90) break;
    }
    return { screen: SCREEN_PLAY, best: state.score };
  }
  for (let i = 0; i < 120 / SAMPLE; i += 1) {
    const events = stepWorld(runway, true);
    if (events & 8) break;
    if (state.grounded && state.ringsDone === 8) break;
  }
  const over = state.screen === SCREEN_OVER;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: state.score };
}
