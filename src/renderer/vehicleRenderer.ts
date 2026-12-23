import type { VehicleKind, VehicleState } from '../engine/bridgeTypes';
import type { ViewportTransform } from './bridgeRenderer';

interface SpriteEntry {
  body: HTMLImageElement;
  bodyReady: boolean;
}

const spriteCache: Partial<Record<VehicleKind, SpriteEntry>> = {};

function getSprites(kind: VehicleKind): SpriteEntry | null {
  if (typeof Image === 'undefined') return null;
  let entry = spriteCache[kind];
  if (!entry) {
    const body = new Image();
    entry = { body, bodyReady: false };
    body.onload = () => {
      entry!.bodyReady = true;
    };
    body.src = `${import.meta.env.BASE_URL}sprites/${kind}-body.png`;
    spriteCache[kind] = entry;
  }
  return entry;
}

const wheelCanvasCache: Partial<Record<VehicleKind, HTMLCanvasElement>> = {};

/**
 * Exact concentric 128×128 HiDPI wheel canvas centered at (64.0, 64.0) per vehicle class.
 * Eliminates the 13–32 px rim eccentricity found in the AI-extracted wheel PNGs so every
 * wheel rotates in a mathematically perfect circle around its physics axle hub.
 */
function getOrCreateWheelCanvas(kind: VehicleKind): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = wheelCanvasCache[kind];
  if (cached) return cached;

  const size = 128;
  const c = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const isCar = kind === 'car';
  const isPickup = kind === 'pickup';
  const isCrane = kind === 'crane';
  const isCommercial = kind === 'ambulance' || kind === 'bus' || kind === 'fire-truck';
  const isHeavy = kind === 'dump-truck' || kind === 'mixer' || kind === 'semi';

  const outerR = 60;
  const rimR = isCar ? 40 : isPickup ? 35 : isCrane ? 30 : isHeavy ? 32 : 33;

  // 1. Subtle outer tire tread lugs (chunkier on pickup / dump / mixer / crane)
  const treadCount = isCrane ? 20 : isPickup || isHeavy ? 24 : 32;
  const treadDepth = isCrane ? 3.8 : isPickup || kind === 'dump-truck' ? 2.6 : 1.4;
  ctx.fillStyle = '#0f1318';
  for (let i = 0; i < treadCount; i++) {
    const a = (i / treadCount) * Math.PI * 2;
    const tx = c + Math.cos(a) * (outerR - treadDepth * 0.4);
    const ty = c + Math.sin(a) * (outerR - treadDepth * 0.4);
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(a);
    ctx.fillRect(-treadDepth * 0.7, -3.1, treadDepth * 1.4, 6.2);
    ctx.restore();
  }

  // 2. Concentric rubber tire sidewall
  const tireGrad = ctx.createRadialGradient(c, c, rimR, c, c, outerR);
  tireGrad.addColorStop(0, '#0c1016');
  tireGrad.addColorStop(0.28, '#1e242d');
  tireGrad.addColorStop(0.68, '#151a22');
  tireGrad.addColorStop(0.92, '#222831');
  tireGrad.addColorStop(1, '#090d12');
  ctx.fillStyle = tireGrad;
  ctx.beginPath();
  ctx.arc(c, c, outerR, 0, Math.PI * 2);
  ctx.fill();

  // Subtle sidewall molding ring
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(c, c, rimR + (outerR - rimR) * 0.46, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Machined rim outer lip
  const lipGrad = ctx.createRadialGradient(c, c, rimR - 6, c, c, rimR + 1.5);
  if (isCrane) {
    lipGrad.addColorStop(0, '#334155');
    lipGrad.addColorStop(0.6, '#64748b');
    lipGrad.addColorStop(1, '#1e293b');
  } else if (isPickup) {
    lipGrad.addColorStop(0, '#475569');
    lipGrad.addColorStop(0.65, '#94a3b8');
    lipGrad.addColorStop(1, '#1e293b');
  } else {
    lipGrad.addColorStop(0, '#64748b');
    lipGrad.addColorStop(0.55, '#e2e8f0');
    lipGrad.addColorStop(1, '#334155');
  }
  ctx.fillStyle = lipGrad;
  ctx.beginPath();
  ctx.arc(c, c, rimR + 1, 0, Math.PI * 2);
  ctx.fill();

  // Dark brake-rotor cavity behind spokes
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(c, c, rimR - 4.5, 0, Math.PI * 2);
  ctx.fill();

  // 4. Class-specific wheel spokes / ventilation holes / hubs
  if (isCar) {
    // Brake disc visible behind 5-twin-spoke alloy
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(c, c, rimR * 0.56, 0, Math.PI * 2);
    ctx.stroke();

    // 5 twin-spokes machined silver
    ctx.strokeStyle = '#d8e1ec';
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const base = (i / 5) * Math.PI * 2;
      for (const delta of [-0.14, 0.14]) {
        const a = base + delta;
        ctx.lineWidth = 4.6;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * 10, c + Math.sin(a) * 10);
        ctx.lineTo(c + Math.cos(a * 1) * (rimR - 4.2), c + Math.sin(a * 1) * (rimR - 4.2));
        ctx.stroke();
      }
    }
    // Center cap + 5 lug bolts
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(c, c, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(c, c, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * 13.5, c + Math.sin(a) * 13.5, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (isPickup) {
    // 6-spoke gunmetal off-road alloy
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(a);
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.roundRect(7, -5.2, rimR - 11.5, 10.4, 2.5);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(10, -2, rimR - 16, 4);
      ctx.restore();
    }
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(c, c, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * 14.5, c + Math.sin(a) * 14.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (isCommercial) {
    // Deep-dish commercial steel wheel with 6 ventilation holes
    ctx.fillStyle = kind === 'fire-truck' ? '#dc2626' : '#cbd5e1';
    ctx.beginPath();
    ctx.arc(c, c, rimR - 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * (rimR - 11.5), c + Math.sin(a) * (rimR - 11.5), 4.6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hubcap + 8 lug bolts
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(c, c, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = kind === 'fire-truck' ? '#fbbf24' : '#334155';
    ctx.beginPath();
    ctx.arc(c, c, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * 14.5, c + Math.sin(a) * 14.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (isCrane) {
    // Heavy off-highway planetary hub
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(c, c, rimR - 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(c, c, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(c, c, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * 19.5, c + Math.sin(a) * 19.5, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Heavy Alcoa/steel wheel (dump-truck, mixer, semi) with 10 lug bolts + center nut
    ctx.fillStyle = '#b8c4d4';
    ctx.beginPath();
    ctx.arc(c, c, rimR - 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(
        c + Math.cos(a) * (rimR - 10.5),
        c + Math.sin(a) * (rimR - 10.5),
        4.6,
        3.2,
        a + Math.PI * 0.5,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(c, c, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(c, c, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * 14.2, c + Math.sin(a) * 14.2, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  wheelCanvasCache[kind] = canvas;
  return canvas;
}

interface CachedBadge {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

const badgeCache: Partial<Record<VehicleKind, CachedBadge>> = {};

function getOrCreateBadge(kind: VehicleKind, label: string, mass: number): CachedBadge | null {
  if (typeof document === 'undefined') return null;
  const existing = badgeCache[kind];
  if (existing) return existing;

  const scale = 2;
  const tier =
    mass <= 5000
      ? {
          topFill: '#475569',
          botFill: '#1e293b',
          rim: '#cbd5e1',
          handle: '#94a3b8',
          text: '#f8fafc',
          chevrons: 1,
          bodyW: 38,
          bodyH: 23,
          fontSize: 11.5,
          hazard: false,
        }
      : mass <= 15000
      ? {
          topFill: '#855c25',
          botFill: '#422c0e',
          rim: '#e5b869',
          handle: '#d6a453',
          text: '#fef9c3',
          chevrons: 2,
          bodyW: 44,
          bodyH: 26,
          fontSize: 12.5,
          hazard: false,
        }
      : mass <= 25000
      ? {
          topFill: '#8c3f1c',
          botFill: '#451a0a',
          rim: '#f59e0b',
          handle: '#e67e22',
          text: '#ffedd5',
          chevrons: 2,
          bodyW: 48,
          bodyH: 28,
          fontSize: 13,
          hazard: false,
        }
      : {
          topFill: '#6b1d2b',
          botFill: '#2b0b12',
          rim: '#fb7185',
          handle: '#f43f5e',
          text: '#fff1f2',
          chevrons: 3,
          bodyW: 54,
          bodyH: 31,
          fontSize: 14,
          hazard: true,
        };

  const canvas = document.createElement('canvas');
  const bctx = canvas.getContext('2d');
  if (!bctx) return null;

  const font = `800 ${tier.fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  bctx.font = font;
  const tw = bctx.measureText(label).width;
  const botW = Math.max(tier.bodyW, Math.ceil(tw + 16));
  const topW = botW * 0.74;
  const bodyH = tier.bodyH;
  const handleR = Math.round(topW * 0.24);
  const handleH = handleR + 3;
  const chevronH = tier.chevrons * 4.5 + 4;
  const margin = 6;

  const logicalW = Math.ceil(botW + margin * 2);
  const logicalH = Math.ceil(margin + handleH + bodyH + chevronH + margin);

  canvas.width = Math.ceil(logicalW * scale);
  canvas.height = Math.ceil(logicalH * scale);
  bctx.scale(scale, scale);

  const cx = logicalW * 0.5;
  const topY = margin + handleH;
  const botY = topY + bodyH;
  const r = 4.5;

  const traceWeightBody = () => {
    const tlx = cx - topW * 0.5;
    const trx = cx + topW * 0.5;
    const blx = cx - botW * 0.5;
    const brx = cx + botW * 0.5;
    bctx.beginPath();
    bctx.moveTo(tlx + r, topY);
    bctx.lineTo(trx - r, topY);
    bctx.quadraticCurveTo(trx, topY, trx + 1.2, topY + r);
    bctx.lineTo(brx - 0.8, botY - r);
    bctx.quadraticCurveTo(brx, botY, brx - r, botY);
    bctx.lineTo(blx + r, botY);
    bctx.quadraticCurveTo(blx, botY, blx + 0.8, botY - r);
    bctx.lineTo(tlx - 1.2, topY + r);
    bctx.quadraticCurveTo(tlx, topY, tlx + r, topY);
    bctx.closePath();
  };

  // 1. See-through top handle ring (sky shows through hole)
  const ringCy = topY - 1;
  bctx.save();
  bctx.lineCap = 'round';
  bctx.shadowColor = 'rgba(2, 6, 23, 0.5)';
  bctx.shadowBlur = 4;
  bctx.shadowOffsetY = 1.5;
  bctx.beginPath();
  bctx.arc(cx, ringCy, handleR, Math.PI * 1.05, Math.PI * 1.95, false);
  bctx.strokeStyle = 'rgba(8, 12, 20, 0.85)';
  bctx.lineWidth = 5.4;
  bctx.stroke();
  bctx.shadowColor = 'transparent';
  bctx.shadowBlur = 0;
  bctx.shadowOffsetY = 0;
  bctx.strokeStyle = tier.handle;
  bctx.lineWidth = 2.8;
  bctx.stroke();
  bctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  bctx.lineWidth = 0.9;
  bctx.beginPath();
  bctx.arc(cx, ringCy - 0.5, handleR + 0.4, Math.PI * 1.18, Math.PI * 1.82, false);
  bctx.stroke();
  bctx.restore();

  // 2. Sculpted trapezoidal cast-iron weight body
  bctx.save();
  bctx.shadowColor = 'rgba(2, 6, 23, 0.55)';
  bctx.shadowBlur = 5;
  bctx.shadowOffsetY = 2;
  traceWeightBody();
  const bodyGrad = bctx.createLinearGradient(0, topY, 0, botY);
  bodyGrad.addColorStop(0, tier.topFill);
  bodyGrad.addColorStop(1, tier.botFill);
  bctx.fillStyle = bodyGrad;
  bctx.fill();
  bctx.restore();

  // Clip interior bevel, base lip, and Mega caution stripes
  bctx.save();
  traceWeightBody();
  bctx.clip();

  // Upper specular bevel highlight across shoulder
  bctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  bctx.lineWidth = 2;
  bctx.beginPath();
  bctx.moveTo(cx - topW * 0.48, topY + 1.5);
  bctx.lineTo(cx + topW * 0.48, topY + 1.5);
  bctx.stroke();

  // Dark recessed base lip
  bctx.fillStyle = 'rgba(2, 6, 23, 0.38)';
  bctx.fillRect(cx - botW * 0.6, botY - 4, botW * 1.2, 4.5);

  if (tier.hazard) {
    // Diagonal caution-stripe trim along the bottom 4 px lip for Mega weights
    bctx.fillStyle = 'rgba(251, 113, 133, 0.38)';
    for (let sx = cx - botW * 0.6; sx < cx + botW * 0.6; sx += 7) {
      bctx.beginPath();
      bctx.moveTo(sx, botY);
      bctx.lineTo(sx + 3.2, botY);
      bctx.lineTo(sx + 5.6, botY - 4.2);
      bctx.lineTo(sx + 2.4, botY - 4.2);
      bctx.closePath();
      bctx.fill();
    }
  }
  bctx.restore();

  // Crisp metallic outer rim
  traceWeightBody();
  bctx.strokeStyle = tier.rim;
  bctx.lineWidth = 1.4;
  bctx.lineJoin = 'round';
  bctx.stroke();

  // 3. Embossed tonnage readout
  bctx.save();
  bctx.font = font;
  bctx.textAlign = 'center';
  bctx.textBaseline = 'middle';
  const labelY = topY + (bodyH - (tier.hazard ? 3.5 : 1.5)) * 0.52;
  bctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
  bctx.fillText(label, cx, labelY + 1);
  bctx.fillStyle = tier.text;
  bctx.fillText(label, cx, labelY);
  bctx.restore();

  // 4. Stacked downward load chevron(s) pointing toward vehicle roof
  bctx.save();
  bctx.lineCap = 'round';
  bctx.lineJoin = 'round';
  const chevHalfW = 4.6;
  const chevDepth = 3.2;
  for (let i = 0; i < tier.chevrons; i++) {
    const cy = botY + 3.4 + i * 4.5;
    bctx.beginPath();
    bctx.moveTo(cx - chevHalfW, cy);
    bctx.lineTo(cx, cy + chevDepth);
    bctx.lineTo(cx + chevHalfW, cy);
    bctx.strokeStyle = 'rgba(8, 12, 20, 0.8)';
    bctx.lineWidth = 3.2;
    bctx.stroke();
    bctx.strokeStyle = tier.rim;
    bctx.lineWidth = 1.5;
    bctx.stroke();
  }
  bctx.restore();

  const entry: CachedBadge = { canvas, w: logicalW, h: logicalH };
  badgeCache[kind] = entry;
  return entry;
}

function drawHeadlightBeam(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  s: number,
  lenM: number,
  spreadM: number
): void {
  const beamLen = lenM * s;
  const spread = spreadM * s;
  ctx.fillStyle = 'rgba(254, 240, 138, 0.09)';
  ctx.beginPath();
  ctx.moveTo(hx, hy - spread * 0.12);
  ctx.lineTo(hx + beamLen, hy - spread * 0.55);
  ctx.lineTo(hx + beamLen, hy + spread * 0.42);
  ctx.lineTo(hx, hy + spread * 0.12);
  ctx.closePath();
  ctx.fill();

  const innerLen = beamLen * 0.48;
  ctx.fillStyle = 'rgba(254, 249, 195, 0.16)';
  ctx.beginPath();
  ctx.moveTo(hx, hy - spread * 0.10);
  ctx.lineTo(hx + innerLen, hy - spread * 0.30);
  ctx.lineTo(hx + innerLen, hy + spread * 0.25);
  ctx.lineTo(hx, hy + spread * 0.10);
  ctx.closePath();
  ctx.fill();
}

function drawExhaustSmoke(
  ctx: CanvasRenderingContext2D,
  stackX: number,
  stackY: number,
  s: number,
  timeSec: number,
  effort: number,
  speed: number
): void {
  if (speed < 0.35 || effort < 0.08) return;
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const phase = (timeSec * 1.9 + i / 4) % 1;
    const px = stackX - phase * 0.9 * s;
    const py = stackY - phase * 0.65 * s - Math.sin(phase * 3 + i) * 0.04 * s;
    const pr = (0.06 + phase * 0.19) * s;
    const alpha = (1 - phase) * 0.24 * Math.min(1, effort);
    ctx.fillStyle = `rgba(203, 213, 225, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRoofBeacon(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  s: number,
  timeSec: number,
  dualBlue: boolean
): void {
  const pulse = Math.sin(timeSec * 14);
  const rad = Math.max(8, 0.48 * s);
  const isFirst = pulse >= 0;
  const halo = isFirst
    ? 'rgba(239, 68, 68, 0.24)'
    : dualBlue
    ? 'rgba(59, 130, 246, 0.24)'
    : 'rgba(251, 191, 36, 0.22)';
  const core = isFirst
    ? 'rgba(239, 68, 68, 0.82)'
    : dualBlue
    ? 'rgba(59, 130, 246, 0.82)'
    : 'rgba(251, 191, 36, 0.78)';
  const offset = (isFirst ? -0.1 : 0.1) * s;
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(bx + offset, by, rad, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(bx + offset, by, rad * 0.36, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Render a photorealistic 3D side-profile vehicle sprite with exact concentric
 * spinning wheels aligned to the physics suspension hubs and painted-on tonnage decals.
 */
export function drawRealisticVehicle(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  v: VehicleState,
  timeSec: number,
  interpAlpha = 1
): void {
  const { spec } = v;
  const s = vp.scale;
  const L = spec.length * s;
  const H = spec.height * s;
  const r = spec.wheelRadius * s;

  // Smooth sub-frame interpolated pose
  const rx = v.prevX + (v.x - v.prevX) * interpAlpha;
  const cx = vp.worldToScreenX(rx);
  // Off-screen culling: skip queued/exited vehicles outside the viewport
  if (cx + L < -60 || cx - L > vp.width + 60) return;

  const ry = v.prevY + (v.y - v.prevY) * interpAlpha;
  const rAngle = v.prevAngle + (v.angle - v.prevAngle) * interpAlpha;
  const rSpin = v.prevWheelSpin + (v.wheelSpin - v.prevWheelSpin) * interpAlpha;

  // 1. Soft road contact shadow projected beneath wheelbase
  const firstW = v.wheelStates[0];
  const lastW = v.wheelStates[v.wheelStates.length - 1];
  if (firstW && lastW && (firstW.grounded || lastW.grounded)) {
    const shX = vp.worldToScreenX(0.5 * (firstW.wx + lastW.wx) + (rx - v.x));
    const shY = vp.worldToScreenY(0.5 * (firstW.roadY + lastW.roadY)) + 1;
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.beginPath();
    ctx.ellipse(shX, shY, L * 0.48, Math.max(2.5, H * 0.08), -rAngle, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const cy = vp.worldToScreenY(ry);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-rAngle); // flip Y so +y is up

  // 2. Volumetric headlight cone forward across bridge deck
  const beamLen =
    v.kind === 'semi' || v.kind === 'crane'
      ? 2.4
      : v.kind === 'mixer' || v.kind === 'fire-truck'
      ? 2.2
      : 1.7;
  drawHeadlightBeam(ctx, L * 0.47, H * 0.14, s, beamLen, 0.52);

  // 3. Animated diesel exhaust puffs on heavy trucks / bus
  if (v.kind === 'dump-truck') {
    drawExhaustSmoke(ctx, L * 0.12, -H * 0.34, s, timeSec, v.driveEffort, v.vx);
  } else if (v.kind === 'semi') {
    drawExhaustSmoke(ctx, L * 0.32, -H * 0.48, s, timeSec, v.driveEffort, v.vx);
  } else if (v.kind === 'bus') {
    drawExhaustSmoke(ctx, -L * 0.49, H * 0.25, s, timeSec, v.driveEffort * 0.65, v.vx);
  } else if (v.kind === 'fire-truck') {
    drawExhaustSmoke(ctx, -L * 0.08, H * 0.34, s, timeSec, v.driveEffort * 0.85, v.vx);
  } else if (v.kind === 'mixer') {
    drawExhaustSmoke(ctx, L * 0.16, -H * 0.36, s, timeSec, v.driveEffort, v.vx);
  } else if (v.kind === 'crane') {
    drawExhaustSmoke(ctx, L * 0.1, -H * 0.18, s, timeSec, v.driveEffort, v.vx);
  }

  const sprites = getSprites(v.kind);
  const wheelCanvas = getOrCreateWheelCanvas(v.kind);
  const useSprites = Boolean(sprites && sprites.bodyReady);

  // 4. Exact concentric spinning wheels aligned to each live articulated hub
  for (let a = 0; a < spec.axleOffsets.length; a++) {
    const wx = spec.axleOffsets[a] * s;
    const ws = v.wheelStates[a];
    const hubY = -(ws ? ws.hubLocalY : spec.wheelAttachY) * s;
    ctx.save();
    ctx.translate(wx, hubY);
    if (wheelCanvas) {
      ctx.save();
      ctx.rotate(rSpin);
      ctx.drawImage(wheelCanvas, -r, -r, r * 2, r * 2);
      ctx.restore();
      // Stationary top-lit shading so lighting doesn't rotate with the tire
      const shade = ctx.createLinearGradient(0, -r, 0, r);
      shade.addColorStop(0, 'rgba(255, 255, 255, 0.10)');
      shade.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
      shade.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Photorealistic vehicle body sprite drawn flush over wheel arches
  if (useSprites && sprites) {
    ctx.drawImage(sprites.body, -L * 0.5, -H * 0.5, L, H);
  } else {
    ctx.fillStyle = spec.bodyColor;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-L * 0.5, -H * 0.48, L, H * 0.78, 4);
    ctx.fill();
    ctx.stroke();
  }

  // 5b. Animated emergency roof beacons on ambulance & fire engine
  if (v.kind === 'ambulance') {
    drawRoofBeacon(ctx, L * 0.05, -H * 0.48, s, timeSec, true);
  } else if (v.kind === 'fire-truck') {
    drawRoofBeacon(ctx, L * 0.34, -H * 0.44, s, timeSec, false);
  }

  // 5c. Glowing red brake lights & subtle tire-skid puffs while braking for collapsed bridge
  if (v.braking) {
    const bx = -L * 0.485;
    const by = H * 0.14;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
    ctx.beginPath();
    ctx.arc(bx, by, Math.max(7, 0.36 * s), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(bx, by, Math.max(3.5, 0.16 * s), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fecaca';
    ctx.beginPath();
    ctx.arc(bx, by, Math.max(1.8, 0.075 * s), 0, Math.PI * 2);
    ctx.fill();

    if (v.vx > 0.7) {
      const rearAxleX = spec.axleOffsets[0] * s;
      const rearHubY = -(v.wheelStates[0]?.hubLocalY ?? spec.wheelAttachY) * s + r * 0.85;
      for (let i = 0; i < 2; i++) {
        const phase = (timeSec * 3.8 + i * 0.5) % 1;
        const px = rearAxleX - phase * 0.55 * s;
        const py = rearHubY - phase * 0.18 * s;
        const pr = (0.06 + phase * 0.14) * s;
        ctx.fillStyle = `rgba(226, 232, 240, ${((1 - phase) * 0.3).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 6. Cached pictorial cast-iron scale weight badge above roofline
  const badge = getOrCreateBadge(v.kind, spec.tonnageLabel, spec.mass);
  if (badge) {
    ctx.save();
    ctx.translate(0, -H * 0.5 - badge.h * 0.5 - 4);
    ctx.rotate(rAngle);
    ctx.drawImage(badge.canvas, -badge.w * 0.5, -badge.h * 0.5, badge.w, badge.h);
    ctx.restore();
  }

  ctx.restore();
}
