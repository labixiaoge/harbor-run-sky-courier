// Harbor Run — Sky Courier: every tuning number and colour in one place.
// The game renders into a fixed 1280x720 logical area; the renderer scales
// it to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** World units are metres. The runway runs north (+Z) from z=0 to z=1200. */
export const RUNWAY = {
  x: 0,
  zStart: 0,
  zEnd: 1200,
  halfWidth: 14,
  elevation: 6, // metres above sea level; the valley floor around it
};

/** The courier plane's flight envelope. Speeds are m/s. */
export const PLANE = {
  minFlyingSpeed: 26, // below this the wing stops lifting
  rotateSpeed: 34, // can lift off at this speed with the nose up
  maxSpeed: 92, // flat out, full throttle, level
  cruiseSpeed: 58,
  accelRate: 9, // m/s^2 the engine adds at full throttle
  drag: 0.0016, // quadratic drag coefficient
  climbBleed: 0.35, // how much climbing costs in speed
  diveGain: 0.5, // how much descending adds in speed
  maxPitch: 0.38, // radians, about 22 degrees
  maxRoll: 1.05, // radians, about 60 degrees
  pitchRate: 1.6, // radians per second toward the commanded pitch
  rollRate: 2.6, // radians per second toward the commanded bank
  turnRate: 0.42, // heading change per second at full bank and cruise speed
};

/** Fuel: 100 units. At full throttle it lasts about four minutes. */
export const FUEL = { start: 100, idleDrain: 0.1, fullDrain: 0.42 };

/** The run: eight rings, then land back on the runway. */
export const TIMER_SECONDS = 300;
export const RING_SCORE = 100;
export const LANDING_SCORE = 250;
export const RING_RADIUS = 20;

/** The eight rings of the course, in order. x east, z north, y altitude. */
export const RINGS = [
  { x: 200, y: 160, z: 800 },
  { x: -300, y: 230, z: 1400 },
  { x: 350, y: 300, z: 2000 },
  { x: -150, y: 340, z: 2600 },
  { x: 420, y: 300, z: 2900 },
  { x: -380, y: 260, z: 2400 },
  { x: 100, y: 200, z: 1800 },
  { x: 0, y: 120, z: 2400 },
];

export const PALETTE = {
  skyTop: '#5fb2ef',
  skyMid: '#8fcdf5',
  skyHorizon: '#d8f0fd',
  sun: '#fff3c4',
  sunCore: '#fffbe8',
  cloud: 'rgba(255,255,255,0.92)',
  cloudShade: 'rgba(210,230,245,0.85)',
  mountainFar: '#8fa8c4',
  mountainNear: '#6d8aa8',
  field: ['#7fae4e', '#8fbf57', '#6f9f45', '#a9c25a', '#5d9440', '#b5c96a'],
  fieldDry: '#c2b25e',
  forest: '#3f7a34',
  water: '#3f8fd2',
  waterDeep: '#2f6fb0',
  road: '#5a5f66',
  roadLine: '#e8e4d2',
  townRoof: ['#b0563a', '#7a6a58', '#94553f', '#6b7c8c'],
  runway: '#3a3f45',
  runwayMark: '#f2f0e4',
  ringNext: '#ffd23e',
  ringDone: '#7fe07f',
  ringFar: '#ff9d3c',
  planeBody: '#e8eef4',
  planeStripe: '#e0533d',
  planeWing: '#d7dee6',
  panel: 'rgba(10,18,28,0.88)',
  panelEdge: '#2b3f52',
  gaugeFace: '#0d1a26',
  gaugeLit: '#5ff2c8',
  gaugeAmber: '#ffb347',
  gaugeRed: '#ff5d5d',
  text: '#eef4f8',
  muted: '#9db4c4',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'harbor-run.best';
