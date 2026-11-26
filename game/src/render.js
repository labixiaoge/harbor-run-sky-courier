// Harbor Run — the renderer: a pseudo-3D chase view drawn on one canvas.
// The camera sits just behind and above the plane; the ground is drawn as
// perspective strips sampled from the terrain field, the runway and river
// are part of that field, rings are projected billboards, and the plane and
// its lit instruments are drawn over the top.
import { FIELD, PALETTE, PLANE, RING_RADIUS, FONT, RUNWAY } from './config.js';
import { clamp, compassPoint, fbm2, headingDeg, lerp, noise2 } from './random.js';
import { FOCAL, onRunway, onWater, riverX, terrainHeight } from './world.js';

const CX = FIELD.width / 2;
const CY = FIELD.height * 0.46;

/** Ground colour at (x, z): fields, forest, water, road, town, runway. */
function groundColor(x, z, seed) {
  if (onRunway(x, z)) {
    // Centreline dashes and threshold bars, white on asphalt.
    if (Math.abs(x) < 1.4 && Math.floor(z / 40) % 2 === 0) return PALETTE.runwayMark;
    if ((z < 30 || z > RUNWAY.zEnd - 30) && Math.abs(x) < 11 && Math.floor(Math.abs(x) / 3.4) % 2 === 0) {
      return PALETTE.runwayMark;
    }
    return PALETTE.runway;
  }
  if (onWater(x, z, seed)) {
    return noise2(x * 0.05, z * 0.05, seed) > 0.5 ? PALETTE.water : PALETTE.waterDeep;
  }
  // The coast road west of the runway and the cross road through the town.
  if (Math.abs(x + 260) < 5.5 && z > 200 && z < 2400) {
    return Math.abs(x + 260) < 0.9 && Math.floor(z / 30) % 2 === 0 ? PALETTE.roadLine : PALETTE.road;
  }
  if (Math.abs(z - 1500) < 5.5 && x > -620 && x < 320) {
    return Math.abs(z - 1500) < 0.9 && Math.floor(x / 30) % 2 === 0 ? PALETTE.roadLine : PALETTE.road;
  }
  // The town: roof blocks on a street grid.
  if (Math.abs(x + 350) < 190 && z > 700 && z < 1150) {
    const bx = Math.floor((x + 350) / 42);
    const bz = Math.floor((z - 700) / 42);
    const inBlock = (x + 350) % 42 > 8 && (z - 700) % 42 > 8;
    if (inBlock) {
      const roofs = PALETTE.townRoof;
      return roofs[Math.floor(noise2(bx * 3.1, bz * 3.7, seed) * roofs.length) % roofs.length];
    }
    return '#8d8578';
  }
  // Open fields: a patchwork that changes with the noise field.
  const n = fbm2(x * 0.0016 + 9.2, z * 0.0016 + 4.4, seed);
  if (n > 0.72) return PALETTE.forest;
  if (n > 0.62) return PALETTE.fieldDry;
  const fields = PALETTE.field;
  return fields[Math.floor(n * fields.length * 1.4) % fields.length];
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;

  /** Project a world point into screen space; null when behind the camera. */
  function project(px, py, pz, cam) {
    const dx = px - cam.x;
    const dy = py - cam.y;
    const dz = pz - cam.z;
    const f = dx * cam.fx + dy * cam.fy + dz * cam.fz;
    if (f < 6) return null;
    const r = dx * cam.rx + dy * cam.ry + dz * cam.rz;
    const u = dx * cam.ux + dy * cam.uy + dz * cam.uz;
    let sx = CX + (r / f) * FOCAL;
    let sy = CY - (u / f) * FOCAL;
    // Roll the whole view around the centre, as a banked plane sees it.
    const c = Math.cos(-cam.roll);
    const s = Math.sin(-cam.roll);
    const ox = sx - CX;
    const oy = sy - CY;
    sx = CX + ox * c - oy * s;
    sy = CY + ox * s + oy * c;
    return { x: sx, y: sy, dist: f, scale: FOCAL / f };
  }

  function cameraFor(state) {
    const h = state.heading;
    const p = state.pitch;
    const fx = Math.sin(h) * Math.cos(p);
    const fy = Math.sin(p);
    const fz = Math.cos(h) * Math.cos(p);
    // Chase camera: 16 m behind, 5 m above the plane.
    const cam = {
      x: state.x - fx * 16,
      y: state.alt + 5 - fy * 16,
      z: state.z - fz * 16,
      fx, fy, fz,
      rx: Math.cos(h), ry: 0, rz: -Math.sin(h),
      ux: -Math.sin(h) * Math.sin(p), uy: Math.cos(p), uz: -Math.cos(h) * Math.sin(p),
      roll: state.roll,
    };
    return cam;
  }

  function drawSky(state, cam) {
    const horizonY = CY + Math.tan(state.pitch) * FOCAL;
    const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.45, PALETTE.skyMid);
    grad.addColorStop(0.62, PALETTE.skyHorizon);
    grad.addColorStop(0.63, '#b8d9a8');
    grad.addColorStop(1, '#5d8a4a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Sun: fixed in the south-west sky, so it swings with the heading.
    const sunAz = (235 * Math.PI) / 180;
    const sunEl = 0.5;
    const sp = project(
      cam.x + Math.sin(sunAz) * Math.cos(sunEl) * 4000,
      cam.y + Math.sin(sunEl) * 4000,
      cam.z + Math.cos(sunAz) * Math.cos(sunEl) * 4000,
      cam,
    );
    if (sp && sp.x > -100 && sp.x < FIELD.width + 100 && sp.y > -100 && sp.y < horizonY + 40) {
      const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 130);
      glow.addColorStop(0, PALETTE.sunCore);
      glow.addColorStop(0.25, PALETTE.sun);
      glow.addColorStop(1, 'rgba(255,243,196,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 130, 0, Math.PI * 2);
      ctx.fill();
    }
    // Mountain ridges on the horizon, parallax-slow, in two layers.
    for (const [amp, color, seedOff] of [[150, PALETTE.mountainFar, 3.1], [90, PALETTE.mountainNear, 7.7]]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 4);
      for (let sx = 0; sx <= FIELD.width; sx += 32) {
        const ang = state.heading + ((sx - CX) / FOCAL) * 0.9;
        const m = fbm2(ang * 2.2 + seedOff, 1.5, state.seed);
        ctx.lineTo(sx, horizonY - m * amp - 2);
      }
      ctx.lineTo(FIELD.width, horizonY + 4);
      ctx.closePath();
      ctx.fill();
    }
    // Clouds, projected as soft ellipses.
    for (const c of state.clouds) {
      const p = project(c.x, c.y, c.z, cam);
      if (!p || p.x < -260 || p.x > FIELD.width + 260 || p.y < -120 || p.y > horizonY + 10) continue;
      const w = c.r * p.scale;
      ctx.fillStyle = PALETTE.cloud;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, w, w * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.cloudShade;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + w * 0.1, w * 0.8, w * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawGround(state, cam) {
    // Rows of ground from far to near; near rows paint over far ones. The
    // nearest rows start just ahead of the camera so the ground reaches the
    // bottom edge of the screen.
    const rows = [];
    let d = 6;
    while (d < 3400) {
      rows.push(d);
      d *= 1.17;
    }
    let prev = null;
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      const dist = rows[i];
      const fz = Math.cos(state.heading);
      const fx = Math.sin(state.heading);
      const cxRow = cam.x + fx * dist;
      const czRow = cam.z + fz * dist;
      const halfSpan = Math.min(1500, 60 + dist * 0.55);
      const steps = 22;
      const pts = [];
      for (let s = 0; s <= steps; s += 1) {
        const off = -halfSpan + (2 * halfSpan * s) / steps;
        const wx = cxRow + Math.cos(state.heading) * off;
        const wz = czRow - Math.sin(state.heading) * off;
        const wy = terrainHeight(wx, wz, state.seed);
        const p = project(wx, wy, wz, cam);
        pts.push({ p, x: wx, z: wz });
      }
      if (prev) {
        for (let s = 0; s < steps; s += 1) {
          const a = pts[s];
          const b = pts[s + 1];
          const c = prev[s + 1];
          const e = prev[s];
          if (!a.p || !b.p || !c.p || !e.p) continue;
          const mx = (a.x + b.x + c.x + e.x) / 4;
          const mz = (a.z + b.z + c.z + e.z) / 4;
          ctx.fillStyle = groundColor(mx, mz, state.seed);
          ctx.beginPath();
          ctx.moveTo(a.p.x, a.p.y);
          ctx.lineTo(b.p.x, b.p.y);
          ctx.lineTo(c.p.x, c.p.y);
          ctx.lineTo(e.p.x, e.p.y);
          ctx.closePath();
          ctx.fill();
        }
      }
      prev = pts;
    }
  }

  /**
   * The runway, drawn as its own projected strip after the ground: the
   * ground's sampling is too coarse to hold a 28 m strip at a distance.
   */
  function drawRunway(state, cam) {
    const step = 100;
    let prev = null;
    for (let z = RUNWAY.zStart; z <= RUNWAY.zEnd; z += step) {
      const left = project(RUNWAY.x - RUNWAY.halfWidth, RUNWAY.elevation, z, cam);
      const right = project(RUNWAY.x + RUNWAY.halfWidth, RUNWAY.elevation, z, cam);
      if (!left || !right) {
        prev = null;
        continue;
      }
      if (prev) {
        ctx.fillStyle = PALETTE.runway;
        ctx.beginPath();
        ctx.moveTo(prev.left.x, prev.left.y);
        ctx.lineTo(prev.right.x, prev.right.y);
        ctx.lineTo(right.x, right.y);
        ctx.lineTo(left.x, left.y);
        ctx.closePath();
        ctx.fill();
        // Centreline dashes, one per 40 m.
        if (Math.floor(z / 40) % 2 === 0) {
          const c0 = project(RUNWAY.x, RUNWAY.elevation + 0.3, z - step, cam);
          const c1 = project(RUNWAY.x, RUNWAY.elevation + 0.3, z, cam);
          if (c0 && c1) {
            ctx.strokeStyle = PALETTE.runwayMark;
            ctx.lineWidth = Math.max(1, 2.5 * c1.scale);
            ctx.beginPath();
            ctx.moveTo(c0.x, c0.y);
            ctx.lineTo(c1.x, c1.y);
            ctx.stroke();
          }
        }
      }
      prev = { left, right };
    }
    // Threshold bars at both ends.
    for (const z of [RUNWAY.zStart + 30, RUNWAY.zEnd - 30]) {
      const a = project(RUNWAY.x - 10, RUNWAY.elevation + 0.3, z - 12, cam);
      const b = project(RUNWAY.x + 10, RUNWAY.elevation + 0.3, z - 12, cam);
      const c = project(RUNWAY.x + 10, RUNWAY.elevation + 0.3, z + 12, cam);
      const d = project(RUNWAY.x - 10, RUNWAY.elevation + 0.3, z + 12, cam);
      if (!a || !b || !c || !d) continue;
      ctx.fillStyle = PALETTE.runwayMark;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawRings(state, cam, world) {
    const next = world.nextRing();
    for (let i = 0; i < state.rings.length; i += 1) {
      const ring = state.rings[i];
      const p = project(ring.x, ring.y, ring.z, cam);
      if (!p) continue;
      const radius = RING_RADIUS * p.scale;
      if (radius < 1.5 || p.x < -radius * 2 || p.x > FIELD.width + radius * 2) continue;
      const isNext = next === ring;
      const color = ring.done ? PALETTE.ringDone : isNext ? PALETTE.ringNext : PALETTE.ringFar;
      const alpha = ring.done ? 0.45 : isNext ? 1 : 0.55;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (isNext) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 22;
        // A light pillar down to the ground marks the ring to aim for.
        const base = project(ring.x, terrainHeight(ring.x, ring.z, state.seed), ring.z, cam);
        if (base) {
          const beam = ctx.createLinearGradient(0, p.y, 0, base.y);
          beam.addColorStop(0, 'rgba(255,210,62,0.5)');
          beam.addColorStop(1, 'rgba(255,210,62,0)');
          ctx.fillStyle = beam;
          ctx.fillRect(p.x - 3, p.y, 6, base.y - p.y);
        }
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2.5, radius * 0.14);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = Math.max(1, radius * 0.05);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      if (isNext) {
        ctx.fillStyle = '#fff';
        ctx.font = `700 ${Math.max(13, Math.min(22, radius * 0.34))}px ${FONT}`;
        ctx.textAlign = 'center';
        const dist = Math.round(p.dist);
        ctx.fillText(`RING ${i + 1} · ${dist} m`, p.x, p.y - radius - 12);
      }
      ctx.restore();
    }
  }

  /** The plane's shadow on the ground below, for a sense of height. */
  function drawPlaneShadow(state, cam) {
    const gy = terrainHeight(state.x, state.z, state.seed);
    const p = project(state.x, gy + 1, state.z, cam);
    if (!p) return;
    const h = Math.max(0, state.alt - gy);
    const size = clamp(70 - h * 0.08, 25, 70);
    ctx.save();
    ctx.globalAlpha = clamp(0.35 - h * 0.0006, 0.05, 0.35);
    ctx.fillStyle = '#10181f';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, size, size * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** The courier plane from behind: wings, tail, fuselage, nav lights. */
  function drawPlane(state) {
    const px = CX;
    const py = FIELD.height * 0.66 - state.pitch * 120;
    const t = state.time;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(state.roll * 0.85);
    ctx.scale(1, 1 - Math.abs(state.pitch) * 0.25);
    // Speed streaks past the wings when fast.
    if (state.speed > 55) {
      ctx.strokeStyle = `rgba(255,255,255,${clamp((state.speed - 55) / 90, 0, 0.35)})`;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i += 1) {
        const y = -90 + i * 34 + Math.sin(t * 9 + i * 2.4) * 6;
        const x0 = (i % 2 === 0 ? -1 : 1) * (150 + ((i * 37) % 60));
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + (x0 > 0 ? 70 : -70), y + 8);
        ctx.stroke();
      }
    }
    // Main wings.
    ctx.fillStyle = PALETTE.planeWing;
    ctx.beginPath();
    ctx.moveTo(-168, 6);
    ctx.quadraticCurveTo(-120, -16, -26, -8);
    ctx.lineTo(26, -8);
    ctx.quadraticCurveTo(120, -16, 168, 6);
    ctx.quadraticCurveTo(120, 16, 26, 12);
    ctx.lineTo(-26, 12);
    ctx.quadraticCurveTo(-120, 16, -168, 6);
    ctx.closePath();
    ctx.fill();
    // Tailplane and fin.
    ctx.fillStyle = '#c3ccd6';
    ctx.beginPath();
    ctx.moveTo(-72, 52);
    ctx.lineTo(72, 52);
    ctx.lineTo(58, 66);
    ctx.lineTo(-58, 66);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.planeStripe;
    ctx.beginPath();
    ctx.moveTo(-14, 58);
    ctx.lineTo(0, -6);
    ctx.lineTo(14, 58);
    ctx.closePath();
    ctx.fill();
    // Fuselage, seen from the tail.
    const body = ctx.createLinearGradient(-24, 0, 24, 0);
    body.addColorStop(0, '#b9c4cf');
    body.addColorStop(0.5, PALETTE.planeBody);
    body.addColorStop(1, '#aeb9c4');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-24, -34);
    ctx.quadraticCurveTo(0, -46, 24, -34);
    ctx.lineTo(27, 52);
    ctx.quadraticCurveTo(0, 66, -27, 52);
    ctx.closePath();
    ctx.fill();
    // Red cheatline and tail stripe.
    ctx.fillStyle = PALETTE.planeStripe;
    ctx.fillRect(-24, 8, 48, 7);
    ctx.fillRect(-27, 46, 54, 8);
    // Navigation lights: red left, green right, white strobe on the tail.
    const blink = Math.sin(t * 6) > 0;
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(-166, 6, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#35e08a';
    ctx.beginPath();
    ctx.arc(166, 6, 4, 0, Math.PI * 2);
    ctx.fill();
    if (blink) {
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#fff';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, 60, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function tape(ctx2, x, y, w, h, value, step, unit, format) {
    ctx2.save();
    ctx2.beginPath();
    ctx2.rect(x, y, w, h);
    ctx2.clip();
    ctx2.fillStyle = 'rgba(8,16,24,0.72)';
    ctx2.fillRect(x, y, w, h);
    const mid = y + h / 2;
    const pxPerUnit = h / (step * 6);
    const base = Math.floor(value / step) * step;
    ctx2.font = `600 12px ${FONT}`;
    ctx2.textAlign = 'left';
    for (let v = base - step * 3; v <= base + step * 3; v += step) {
      const yy = mid - (v - value) * pxPerUnit;
      if (yy < y + 4 || yy > y + h - 4) continue;
      const major = v % (step * 5) === 0;
      ctx2.strokeStyle = major ? '#cfe3ef' : '#7d94a6';
      ctx2.lineWidth = major ? 2 : 1;
      ctx2.beginPath();
      ctx2.moveTo(x + w - (major ? 16 : 9), yy);
      ctx2.lineTo(x + w, yy);
      ctx2.stroke();
      if (major) {
        ctx2.fillStyle = '#dcebf5';
        ctx2.fillText(format(v), x + 4, yy + 4);
      }
    }
    ctx2.restore();
    ctx2.fillStyle = PALETTE.gaugeLit;
    ctx2.fillRect(x, mid - 1, w, 2);
    ctx2.fillStyle = '#eef4f8';
    ctx2.font = `700 15px ${FONT}`;
    ctx2.textAlign = 'center';
    ctx2.fillText(`${format(value)} ${unit}`, x + w / 2, y - 8);
  }

  function drawHUD(state, world) {
    const speedKts = Math.round(state.speed * 1.944);
    const altFt = Math.round((state.alt - RUNWAY.elevation) * 3.281);
    const hdg = Math.round(headingDeg(state.heading));
    ctx.textAlign = 'center';
    // Compass strip across the top.
    ctx.fillStyle = 'rgba(8,16,24,0.66)';
    ctx.fillRect(CX - 260, 10, 520, 34);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(CX - 260, 10, 520, 34);
    ctx.font = `600 13px ${FONT}`;
    const pxPerDeg = 520 / 120;
    const base = Math.floor(hdg / 10) * 10;
    for (let d = base - 60; d <= base + 60; d += 5) {
      const dd = ((d % 360) + 360) % 360;
      const rel = ((d - hdg + 540) % 360) - 180;
      const xx = CX + rel * pxPerDeg;
      if (xx < CX - 258 || xx > CX + 258) continue;
      const major = dd % 30 === 0;
      ctx.strokeStyle = major ? '#e6f0f7' : '#7d94a6';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(xx, 40);
      ctx.lineTo(xx, major ? 26 : 32);
      ctx.stroke();
      if (major) {
        ctx.fillStyle = '#dcebf5';
        ctx.fillText(dd === 0 ? 'N' : dd === 90 ? 'E' : dd === 180 ? 'S' : dd === 270 ? 'W' : String(dd), xx, 23);
      }
    }
    ctx.fillStyle = PALETTE.gaugeLit;
    ctx.beginPath();
    ctx.moveTo(CX - 6, 44);
    ctx.lineTo(CX + 6, 44);
    ctx.lineTo(CX, 52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#eef4f8';
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(`${String(hdg).padStart(3, '0')}° ${compassPoint(hdg)}`, CX, 66);
    // Side tapes: airspeed left, altitude right. They sit below the
    // top-right score block so their value labels never overlap it.
    tape(ctx, 14, 120, 86, 240, speedKts, 10, 'KT', (v) => String(Math.round(v)));
    tape(ctx, FIELD.width - 100, 120, 86, 240, altFt, 100, 'FT', (v) => String(Math.round(v)));
    // Top-right: score, rings, clock.
    ctx.textAlign = 'right';
    ctx.fillStyle = '#eef4f8';
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText(`SCORE ${state.score}`, FIELD.width - 16, 34);
    ctx.font = `600 15px ${FONT}`;
    ctx.fillStyle = PALETTE.ringNext;
    ctx.fillText(`RINGS ${state.ringsDone} / ${state.rings.length}`, FIELD.width - 16, 58);
    const mm = Math.floor(state.timeLeft / 60);
    const ss = Math.floor(state.timeLeft % 60);
    ctx.fillStyle = state.timeLeft < 60 ? PALETTE.gaugeRed : '#dcebf5';
    ctx.fillText(`TIME ${mm}:${String(ss).padStart(2, '0')}`, FIELD.width - 16, 80);
    // Toast message under the compass.
    if (state.message && state.time - state.messageAt < 3.2) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(8,16,24,0.7)';
      const w = ctx.measureText(state.message).width + 28;
      ctx.fillRect(CX - w / 2, 78, w, 30);
      ctx.fillStyle = PALETTE.gaugeLit;
      ctx.font = `700 16px ${FONT}`;
      ctx.fillText(state.message, CX, 99);
    }
    // Warnings, centre screen.
    const warnings = [];
    if (state.airborne && state.speed < PLANE.minFlyingSpeed + 4) warnings.push('STALL');
    if (state.fuel < 20 && state.fuel > 0) warnings.push('LOW FUEL');
    if (state.airborne && state.alt - terrainHeight(state.x, state.z, state.seed) < 40 && state.verticalSpeed < -4) {
      warnings.push('PULL UP');
    }
    if (warnings.length > 0 && Math.sin(state.time * 8) > -0.2) {
      ctx.textAlign = 'center';
      ctx.fillStyle = warnings.includes('STALL') || warnings.includes('PULL UP') ? PALETTE.gaugeRed : PALETTE.gaugeAmber;
      ctx.font = `800 30px ${FONT}`;
      ctx.fillText(warnings.join('  ·  '), CX, 150);
    }
    drawPanel(state, world, speedKts, altFt, hdg);
  }

  function drawPanel(state, world, speedKts, altFt, hdg) {
    const py = FIELD.height - 104;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, py, FIELD.width, 104);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(0, py, FIELD.width, 2);
    // Attitude indicator: a lit ball that rolls and pitches with the plane.
    const ax = 92;
    const ay = py + 46;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax, ay, 34, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(ax, ay);
    ctx.rotate(-state.roll);
    ctx.translate(0, state.pitch * 130);
    ctx.fillStyle = '#2f7fc4';
    ctx.fillRect(-60, -60, 120, 60);
    ctx.fillStyle = '#8a6b46';
    ctx.fillRect(-60, 0, 120, 60);
    ctx.fillStyle = '#eef4f8';
    ctx.fillRect(-60, -1.5, 120, 3);
    ctx.restore();
    ctx.strokeStyle = PALETTE.gaugeLit;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ax, ay, 34, 0, Math.PI * 2);
    ctx.stroke();
    // Fixed wings on the attitude ball.
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ax - 26, ay);
    ctx.lineTo(ax - 8, ay);
    ctx.moveTo(ax + 8, ay);
    ctx.lineTo(ax + 26, ay);
    ctx.stroke();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('ATTITUDE', ax, py + 94);
    // Digital readouts: altitude, speed, heading, vertical speed.
    const readouts = [
      { label: 'ALTITUDE', value: `${altFt} FT`, x: 210 },
      { label: 'AIRSPEED', value: `${speedKts} KT`, x: 360 },
      { label: 'HEADING', value: `${String(hdg).padStart(3, '0')}°`, x: 510 },
      { label: 'VERT SPEED', value: `${state.verticalSpeed >= 0 ? '+' : ''}${Math.round(state.verticalSpeed * 196.85)} FPM`, x: 660 },
    ];
    for (const r of readouts) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 11px ${FONT}`;
      ctx.fillText(r.label, r.x, py + 26);
      ctx.fillStyle = PALETTE.gaugeLit;
      ctx.font = `700 22px ${FONT}`;
      ctx.fillText(r.value, r.x, py + 54);
    }
    // Throttle bar.
    const tx = 800;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 11px ${FONT}`;
    ctx.fillText('THROTTLE', tx, py + 26);
    ctx.fillStyle = PALETTE.gaugeFace;
    ctx.fillRect(tx - 55, py + 36, 110, 14);
    ctx.fillStyle = state.throttle > 0.85 ? PALETTE.gaugeAmber : PALETTE.gaugeLit;
    ctx.fillRect(tx - 55, py + 36, 110 * state.throttle, 14);
    ctx.fillStyle = '#eef4f8';
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(`${Math.round(state.throttle * 100)}%`, tx, py + 70);
    // Fuel gauge.
    const fx = 950;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 11px ${FONT}`;
    ctx.fillText('FUEL', fx, py + 26);
    ctx.fillStyle = PALETTE.gaugeFace;
    ctx.fillRect(fx - 55, py + 36, 110, 14);
    ctx.fillStyle = state.fuel < 20 ? PALETTE.gaugeRed : PALETTE.gaugeLit;
    ctx.fillRect(fx - 55, py + 36, 110 * (state.fuel / 100), 14);
    ctx.fillStyle = '#eef4f8';
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(`${Math.round(state.fuel)}%`, fx, py + 70);
    // Next-ring bearing: which way to turn, and how far away it is.
    const nx = 1120;
    const ring = world.nextRing();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 11px ${FONT}`;
    ctx.fillText(ring ? `NEXT RING ${state.ringsDone + 1}` : 'NEXT: RUNWAY', nx, py + 26);
    ctx.fillStyle = '#eef4f8';
    ctx.font = `700 15px ${FONT}`;
    if (ring) {
      const bearing = headingDeg(Math.atan2(ring.x - state.x, ring.z - state.z));
      let rel = ((bearing - hdg + 540) % 360) - 180;
      const arrow = rel < -8 ? '◀ ' : rel > 8 ? ' ▶' : '';
      const dist = Math.round(Math.hypot(ring.x - state.x, ring.z - state.z, ring.y - state.alt));
      ctx.fillText(`${arrow}${Math.abs(Math.round(rel))}° · ${dist} m`, nx, py + 54);
    } else {
      ctx.fillText('LAND · HDG 180°', nx, py + 54);
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 11px ${FONT}`;
    ctx.fillText('W/S THROTTLE · ARROWS FLY · P PAUSE', 1120, py + 88);
  }

  function overlay(title, lines, accent) {
    ctx.fillStyle = 'rgba(6,12,20,0.5)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = `800 54px ${FONT}`;
    ctx.fillText(title, CX, 210);
    ctx.fillStyle = '#eef4f8';
    ctx.font = `600 19px ${FONT}`;
    lines.forEach((line, i) => {
      ctx.fillText(line, CX, 268 + i * 32);
    });
  }

  function drawTitle(state, best) {
    overlay('HARBOR RUN', [
      'Sky Courier — fly the valley, thread all eight rings, land home.',
      '↑ / ↓  pitch      ← / →  bank and turn      W / S  throttle',
      'Move the mouse to steer, too.  SPACE is the airbrake.  P pauses.',
      'Eight rings, one runway, 5 minutes of fuel. Mind the hills.',
    ], PALETTE.gaugeLit);
    ctx.fillStyle = '#ffd23e';
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText('PRESS ENTER OR CLICK TO TAKE OFF', CX, 430);
    if (best > 0) {
      ctx.fillStyle = '#dcebf5';
      ctx.font = `600 16px ${FONT}`;
      ctx.fillText(`Best score: ${best}`, CX, 468);
    }
  }

  function drawPause() {
    overlay('PAUSED', ['P or Esc to keep flying.', 'M toggles the sound.'], '#dcebf5');
  }

  function drawOver(state) {
    const won = state.won;
    overlay(won ? 'DELIVERED!' : 'FLIGHT OVER', [
      state.reason,
      `Rings flown: ${state.ringsDone} of ${state.rings.length}   ·   Score: ${state.score}`,
      won ? `Time bonus and fuel bonus included. Best: ${state.best}` : `Best: ${state.best}`,
      'Press R to fly again.',
    ], won ? PALETTE.gaugeLit : PALETTE.gaugeRed);
  }

  /**
   * Paint one frame. `screen` is the world screen; the title and game-over
   * screens still show the world behind their overlay.
   */
  function draw(state, world, screen) {
    const cam = cameraFor(state);
    drawSky(state, cam);
    drawGround(state, cam);
    drawRunway(state, cam);
    drawRings(state, cam, world);
    drawPlaneShadow(state, cam);
    drawPlane(state);
    if (screen === 'title') {
      drawTitle(state, state.best);
      return;
    }
    drawHUD(state, world);
    if (screen === 'pause') drawPause();
    if (screen === 'over') drawOver(state);
  }

  return { draw, project, cameraFor };
}
