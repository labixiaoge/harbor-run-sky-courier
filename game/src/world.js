// Harbor Run — the world: terrain, flight physics, rings, scoring.
// The valley is a seeded height field with a river, a town, roads and one
// runway; the plane flies it in fixed 1/60 s steps.
import {
  FIELD,
  FUEL,
  LANDING_SCORE,
  PLANE,
  RING_RADIUS,
  RING_SCORE,
  RINGS,
  RUNWAY,
  STEP,
  TIMER_SECONDS,
} from './config.js';
import { angleDiff, clamp, createRandom, fbm2, noise2 } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSE = 'pause';
export const SCREEN_OVER = 'over';

export const EVENT_RING = 1;
export const EVENT_TOUCHDOWN = 2;
export const EVENT_CRASH = 4;
export const EVENT_OVER = 8;
export const EVENT_LANDED = 16;
export const EVENT_TIMEOUT = 32;
export const EVENT_FUEL_EMPTY = 64;

/** The river snakes north through the valley east of the runway. */
export function riverX(z) {
  return 420 + 180 * Math.sin(z * 0.0009 + 1.7);
}

/** Height of the ground in metres at (x, z). Deterministic for the seed. */
export function terrainHeight(x, z, seed) {
  // Rolling hills, two octaves, 0..~70 m.
  let h = fbm2(x * 0.0009 + 3.3, z * 0.0009 + 8.1, seed) * 58
    + noise2(x * 0.004 + 11, z * 0.004 + 5, seed) * 12;
  // The runway sits on a flattened strip: the valley floor near it.
  const fromRunway = Math.abs(x - RUNWAY.x);
  const flat = clamp((fromRunway - 30) / 260, 0, 1);
  h = RUNWAY.elevation + (h - RUNWAY.elevation) * flat;
  // The river carves a channel and the water sits at 2 m.
  const dRiver = Math.abs(x - riverX(z));
  h -= 16 * Math.exp(-((dRiver * dRiver) / (34 * 34)));
  // The town sits on a terrace west of the runway.
  const inTown = Math.abs(x + 350) < 190 && z > 700 && z < 1150;
  if (inTown) h = h * 0.4 + RUNWAY.elevation * 0.6;
  // Distant mountains rise beyond the playable valley.
  const edge = Math.max(Math.abs(x) - 1900, z - 3200, -z - 600, 0);
  h += edge * edge * 0.00012;
  return h;
}

/** True when (x, z) is on the runway pavement. */
export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth
    && z >= RUNWAY.zStart && z <= RUNWAY.zEnd;
}

/** True when (x, z) is over the river water. */
export function onWater(x, z, seed) {
  return Math.abs(x - riverX(z)) < 24 && terrainHeight(x, z, seed) < 3.5;
}

export function createWorld(seed) {
  const rng = createRandom(seed);
  // A few drifting clouds, placed once per world.
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: (rng() - 0.5) * 7000,
      y: 620 + rng() * 380,
      z: rng() * 4200 - 400,
      r: 90 + rng() * 170,
    });
  }

  const state = {
    seed,
    screen: SCREEN_TITLE,
    time: 0,
    timeLeft: TIMER_SECONDS,
    score: 0,
    ringsDone: 0,
    rings: RINGS.map((r) => ({ ...r, done: false })),
    // The plane starts on the runway, lined up north, engine idling.
    x: RUNWAY.x,
    z: 70,
    alt: RUNWAY.elevation,
    heading: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel: FUEL.start,
    verticalSpeed: 0,
    airborne: false,
    grounded: true,
    crashed: false,
    landed: false,
    won: false,
    reason: '',
    message: '',
    messageAt: 0,
    best: 0,
    clouds,
  };

  function reset() {
    state.screen = SCREEN_TITLE;
    state.time = 0;
    state.timeLeft = TIMER_SECONDS;
    state.score = 0;
    state.ringsDone = 0;
    state.rings = RINGS.map((r) => ({ ...r, done: false }));
    state.x = RUNWAY.x;
    state.z = 70;
    state.alt = RUNWAY.elevation;
    state.heading = 0;
    state.pitch = 0;
    state.roll = 0;
    state.speed = 0;
    state.throttle = 0;
    state.fuel = FUEL.start;
    state.verticalSpeed = 0;
    state.airborne = false;
    state.grounded = true;
    state.crashed = false;
    state.landed = false;
    state.won = false;
    state.reason = '';
    state.message = '';
    state.messageAt = 0;
  }

  function say(text) {
    state.message = text;
    state.messageAt = state.time;
  }

  function nextRing() {
    return state.rings.find((r) => !r.done) ?? null;
  }

  function finish(reason) {
    state.screen = SCREEN_OVER;
    state.reason = reason;
    if (state.won) state.score += Math.round(state.timeLeft) + Math.round(state.fuel);
    state.best = Math.max(state.best, state.score);
    return EVENT_OVER;
  }

  /**
   * Advance the world one fixed step. `cmd` is { pitch, roll, throttle,
   * airbrake } in -1..1. Returns a bitmask of EVENT_*.
   */
  function step(dt, cmd) {
    if (state.screen !== SCREEN_PLAY) return 0;
    let events = 0;
    state.time += dt;
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.won = false;
      return finish('Out of time — the courier window closed.');
    }

    // Fuel: empty tanks mean a glide, not a crash.
    if (state.fuel > 0) {
      state.fuel -= (FUEL.idleDrain + state.throttle * (FUEL.fullDrain - FUEL.idleDrain)) * dt;
      if (state.fuel <= 0) {
        state.fuel = 0;
        state.throttle = 0;
        events |= EVENT_FUEL_EMPTY;
        say('Fuel empty — gliding!');
      }
    }

    // Throttle follows the command; the airbrake scrubs speed.
    state.throttle = clamp(state.throttle + cmd.throttle * 0.7 * dt, 0, 1);
    if (state.fuel <= 0) state.throttle = 0;

    // Attitude eases toward the commanded bank and pitch. On the ground the
    // nose stays down until the plane is fast enough to rotate.
    const targetRoll = cmd.roll * PLANE.maxRoll;
    const canRotate = !state.grounded || state.speed > PLANE.rotateSpeed;
    const targetPitch = canRotate ? cmd.pitch * PLANE.maxPitch : 0;
    state.roll += clamp(targetRoll - state.roll, -PLANE.rollRate * dt, PLANE.rollRate * dt);
    state.pitch += clamp(targetPitch - state.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);

    // Speed: thrust minus drag, climbing bleeds speed, diving adds it.
    const thrust = state.throttle * PLANE.accelRate;
    const drag = PLANE.drag * state.speed * state.speed;
    let accel = thrust - drag;
    if (state.airborne) {
      accel -= Math.sin(state.pitch) * 9.8 * PLANE.climbBleed * 2.2;
      if (cmd.airbrake) accel -= 14;
    } else if (cmd.airbrake) {
      accel -= 10;
    }
    state.speed = Math.max(0, state.speed + accel * dt);
    if (state.speed > PLANE.maxSpeed) state.speed = PLANE.maxSpeed;

    // Turning: bank into the turn, faster at cruise speed. Banking right
    // (positive roll) turns the nose right, toward the east.
    const turnAuthority = clamp(state.speed / PLANE.cruiseSpeed, 0, 1.3);
    state.heading += state.roll * PLANE.turnRate * turnAuthority * dt;

    // Lift: above rotate speed with the nose up, the wing carries the plane.
    const ground = terrainHeight(state.x, state.z, state.seed);
    const liftFactor = clamp((state.speed - PLANE.minFlyingSpeed) / 14, 0, 1);
    let climb = 0;
    if (state.airborne || (state.grounded && state.speed > PLANE.rotateSpeed && state.pitch > 0.06)) {
      climb = state.speed * Math.sin(state.pitch) * (0.35 + 0.65 * liftFactor);
      if (!state.airborne && climb > 0.5) {
        state.airborne = true;
        state.grounded = false;
        say('Airborne!');
      }
    }
    if (state.airborne && state.speed < PLANE.minFlyingSpeed) {
      // Stalled: the nose drops and the plane sinks.
      climb -= (PLANE.minFlyingSpeed - state.speed) * 0.9;
      state.pitch = Math.max(state.pitch - 0.5 * dt, -0.2);
      if (Math.abs(state.pitch) < 0.05) say('STALL — nose down, add power!');
    }
    state.verticalSpeed = climb;
    state.alt += climb * dt;

    // Move over the ground.
    const forward = state.speed * Math.cos(state.pitch);
    state.x += Math.sin(state.heading) * forward * dt;
    state.z += Math.cos(state.heading) * forward * dt;

    // Stay inside the valley: a gentle warning, then the wind pushes back.
    if (Math.abs(state.x) > 3600 || state.z > 3800 || state.z < -700) {
      say('Turn back — leaving the valley!');
      state.heading += angleDiff(state.heading, Math.atan2(-state.x, 1900 - state.z)) * 0.4 * dt;
    }

    // Rings: fly through the glowing hoop to score.
    const ring = nextRing();
    if (ring && state.airborne) {
      const dx = state.x - ring.x;
      const dy = state.alt - ring.y;
      const dz = state.z - ring.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist < RING_RADIUS + 8) {
        ring.done = true;
        state.ringsDone += 1;
        state.score += RING_SCORE;
        events |= EVENT_RING;
        say(state.ringsDone === RINGS.length
          ? 'All rings! Land on the runway!'
          : `Ring ${state.ringsDone} of ${RINGS.length}!`);
      }
    }

    // Ground contact.
    const groundNow = terrainHeight(state.x, state.z, state.seed);
    if (state.alt <= groundNow) {
      state.alt = groundNow;
      if (!state.grounded) {
        const hard = state.verticalSpeed < -6;
        const onStrip = onRunway(state.x, state.z);
        const aligned = Math.abs(angleDiff(state.heading, Math.PI)) < 0.5
          || Math.abs(angleDiff(state.heading, 0)) < 0.5;
        if (onStrip && !hard && state.speed < 62 && aligned) {
          // Touchdown on the runway.
          state.grounded = true;
          state.airborne = false;
          state.pitch = 0;
          state.verticalSpeed = 0;
          state.roll *= 0.4;
          events |= EVENT_TOUCHDOWN;
          if (state.ringsDone === RINGS.length) {
            state.landed = true;
            state.won = true;
            state.score += LANDING_SCORE;
            events |= EVENT_LANDED;
            return events | finish('Delivered! All rings flown and safely home.');
          }
          say('Touchdown — throttle up and go again!');
        } else if (onWater(state.x, state.z, state.seed)) {
          state.crashed = true;
          return events | EVENT_CRASH | finish('Ditched in the river.');
        } else {
          state.crashed = true;
          return events | EVENT_CRASH | finish(hard ? 'Crashed — came down too hard.' : 'Crashed into the hillside.');
        }
      }
      // Rolling on the ground: stay on the surface.
      state.alt = groundNow;
      state.verticalSpeed = 0;
    }

    // Rolling drag on the ground scrubs speed once the throttle is cut.
    if (state.grounded && state.throttle < 0.05) {
      state.speed = Math.max(0, state.speed - 6 * dt);
    }
    return events;
  }

  return { state, reset, step, nextRing, terrainHeight: (x, z) => terrainHeight(x, z, state.seed) };
}

/** Pixels per metre of focal length for the 1280x720 view. */
export const FOCAL = FIELD.height * 0.9;
