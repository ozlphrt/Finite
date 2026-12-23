import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const OUT_DIR = path.resolve('public/sprites');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Pass raw paths via CLI JSON or hardcoded map when invoking
const RAW_INPUTS = JSON.parse(process.env.RAW_INPUTS || '{}');

const TARGET_WIDTHS = {
  car: 520,
  pickup: 560,
  ambulance: 580,
  bus: 680,
  'fire-truck': 650,
  'dump-truck': 640,
  mixer: 650,
  semi: 760,
  crane: 720,
};

function isGreenBg(r, g, b) {
  const maxRB = Math.max(r, b);
  return g - maxRB;
}

/**
 * Chroma-key pure #00FF00 background using flood-fill from borders PLUS
 * bright-green hole removal (so spaces between wheel spokes / truck chassis /
 * bus door glass gaps also become cleanly transparent), with smooth edge
 * feathering and green despill.
 */
function chromaKeyAndDespill(buf, w, h) {
  const n = w * h;
  // Compute green dominance map
  const gDom = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    gDom[i] = isGreenBg(buf[p], buf[p + 1], buf[p + 2]);
  }

  // Soft alpha key: strictly transparent where gDom >= 72 (pure chroma green),
  // feathered across [28, 72] so antialiasing stays silky smooth.
  // Also flood-fill exterior connected region with a slightly tighter threshold
  // (gDom >= 22) so faint shadowed green fringe disappears cleanly.
  const exterior = new Uint8Array(n);
  const stack = [];
  const push = (idx) => {
    if (!exterior[idx] && gDom[idx] >= 22) {
      exterior[idx] = 1;
      stack.push(idx);
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + (w - 1));
  }
  while (stack.length > 0) {
    const idx = stack.pop();
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) push(idx - 1);
    if (x + 1 < w) push(idx + 1);
    if (y > 0) push(idx - w);
    if (y + 1 < h) push(idx + w);
  }

  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const r = buf[p];
    let g = buf[p + 1];
    const b = buf[p + 2];
    const gd = gDom[i];
    const maxRB = Math.max(r, b);

    if (exterior[i] || gd >= 72) {
      // Smooth feather near threshold
      const alpha = exterior[i] && gd >= 48 ? 0 : gd >= 72 ? 0 : Math.max(0, Math.min(1, (72 - gd) / 44));
      buf[p + 3] = Math.round(alpha * 255);
      // Despill green completely on edge/transparent pixels
      if (g > maxRB) buf[p + 1] = maxRB;
    } else if (gd > 14) {
      // Neutralize greenish reflections on chrome, tires, and glass edges
      const spillAmt = Math.min(1, (gd - 14) / 36);
      const targetG = maxRB + Math.min(4, (g - maxRB) * 0.15);
      g = Math.round(g * (1 - spillAmt) + targetG * spillAmt);
      buf[p + 1] = Math.min(255, g);
      // Slight edge transparency for inner chroma pockets (e.g. under chassis)
      if (gd >= 45 && g > 140) {
        const a = Math.max(0, Math.min(1, (72 - gd) / 27));
        buf[p + 3] = Math.round(a * 255);
        buf[p + 1] = maxRB;
      }
    }
  }
}

/**
 * Find non-transparent bounding box.
 */
function findTrimBounds(buf, w, h, alphaThresh = 20) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (buf[(y * w + x) * 4 + 3] > alphaThresh) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Detect individual wheels from the bottom opaque clusters of the trimmed sprite.
 * For each cluster, scans vertically up from the bottom tire contact edge through
 * dark tire pixels to find exact center and radius.
 */
function detectWheels(buf, w, h, expectedCount) {
  // Scan bottom strip (bottom 8% of height) for horizontal opaque runs — avoids low-floor bus skirts
  const scanTop = Math.floor(h * 0.92);
  const scanBot = Math.floor(h * 0.995);
  const colHas = new Uint8Array(w);
  for (let x = 0; x < w; x++) {
    let count = 0;
    for (let y = scanTop; y <= scanBot; y++) {
      if (buf[(y * w + x) * 4 + 3] > 180) count++;
    }
    if (count >= Math.max(2, (scanBot - scanTop) * 0.16)) {
      colHas[x] = 1;
    }
  }

  // Group into contiguous horizontal clusters
  const rawClusters = [];
  let inRun = false;
  let start = 0;
  for (let x = 0; x <= w; x++) {
    const v = x < w ? colHas[x] : 0;
    if (v && !inRun) {
      inRun = true;
      start = x;
    } else if (!v && inRun) {
      inRun = false;
      if (x - start >= Math.max(12, w * 0.02)) {
        rawClusters.push({ x0: start, x1: x - 1 });
      }
    }
  }

  // If clusters merged two tandem tires or picked up a mudflap, refine using local bottom y maxima
  const wheels = [];
  for (const cl of rawClusters) {
    const cw = cl.x1 - cl.x0 + 1;
    // Measure lowest opaque y per column inside cluster
    let maxY = 0;
    let bestCx = 0.5 * (cl.x0 + cl.x1);
    for (let x = cl.x0; x <= cl.x1; x++) {
      for (let y = h - 1; y >= Math.floor(h * 0.7); y--) {
        if (buf[(y * w + x) * 4 + 3] > 180) {
          if (y > maxY) maxY = y;
          break;
        }
      }
    }
    // Refine center x from columns within 4px of maxY
    let sumX = 0, cnt = 0;
    for (let x = cl.x0; x <= cl.x1; x++) {
      let lowY = -1;
      for (let y = h - 1; y >= Math.floor(h * 0.7); y--) {
        if (buf[(y * w + x) * 4 + 3] > 180) {
          lowY = y;
          break;
        }
      }
      if (lowY >= maxY - Math.max(6, Math.round(h * 0.02))) {
        sumX += x;
        cnt++;
      }
    }
    if (cnt > 0) bestCx = sumX / cnt;

    // Estimate radius by finding the horizontal extent of the tire at ~1/2 tire height above bottom
    // Better yet: scan upwards at bestCx through dark rubber -> rim -> dark rubber -> top of wheel arch
    // Use cluster width with fallback check for touching tandem tires (if aspect width too wide, split!)
    const estDiamFromBot = (() => {
      // Find leftmost/rightmost dark tire boundary 18% up from maxY
      const probeY = Math.max(0, maxY - Math.round(h * 0.08));
      let lx = Math.round(bestCx);
      while (lx > 0 && buf[(probeY * w + lx) * 4 + 3] > 140) lx--;
      let rx = Math.round(bestCx);
      while (rx < w - 1 && buf[(probeY * w + rx) * 4 + 3] > 140) rx++;
      return { lx, rx, width: rx - lx };
    })();

    const diam = Math.min(cw * 1.15, h * 0.56);
    const estRadius = Math.max(12, Math.round((estDiamFromBot.width > 12 && estDiamFromBot.width < h * 0.58 ? estDiamFromBot.width : diam) * 0.5));
    wheels.push({
      cx: bestCx,
      cy: maxY - estRadius,
      r: estRadius,
      maxY,
      clusterWidth: cw,
    });
  }

  // Filter out narrow noise clusters (like mudflaps or landing gear)
  // Keep `expectedCount` widest/deepest wheel-like clusters
  const maxYAll = Math.max(...wheels.map((wh) => wh.maxY));
  let filtered = wheels.filter((wh) => wh.maxY >= maxYAll - h * 0.05 && wh.clusterWidth >= w * 0.03);
  if (filtered.length > expectedCount) {
    filtered.sort((a, b) => b.clusterWidth - a.clusterWidth);
    filtered = filtered.slice(0, expectedCount);
  }
  filtered.sort((a, b) => a.cx - b.cx);

  // Normalize wheel radius across all wheels of the same vehicle for clean spinning consistency
  const medianR = filtered
    .map((wh) => wh.r)
    .sort((a, b) => a - b)[Math.floor(filtered.length / 2)];
  for (const wh of filtered) {
    wh.r = medianR;
    wh.cy = maxYAll - medianR;
  }

  return filtered;
}

const WHEEL_RADIUS_OVERRIDE = {
  car: 0.196,
  pickup: 0.212,
  bus: 0.148,
  'dump-truck': 0.164,
  semi: 0.120,
};

const EXPECTED_WHEELS = {
  car: 2,
  pickup: 2,
  ambulance: 2,
  bus: 2,
  'fire-truck': 2,
  'dump-truck': 3,
  mixer: 3,
  semi: 5,
  crane: 4,
};

async function processOne(kind, inputPath) {
  const { data, info } = await sharp(inputPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const buf = Buffer.from(data);

  chromaKeyAndDespill(buf, w, h);

  const bounds = findTrimBounds(buf, w, h);
  console.log(`[${kind}] raw=${w}x${h} trimmed=${bounds.w}x${bounds.h} @ (${bounds.x},${bounds.y})`);

  // Extract trimmed RGBA buffer
  const tw = bounds.w;
  const th = bounds.h;
  const tbuf = Buffer.alloc(tw * th * 4);
  for (let y = 0; y < th; y++) {
    buf.copy(tbuf, y * tw * 4, ((bounds.y + y) * w + bounds.x) * 4, ((bounds.y + y) * w + bounds.x + tw) * 4);
  }

  const wheels = detectWheels(tbuf, tw, th, EXPECTED_WHEELS[kind]);
  if (WHEEL_RADIUS_OVERRIDE[kind]) {
    const rExact = th * WHEEL_RADIUS_OVERRIDE[kind];
    for (const wh of wheels) {
      wh.r = rExact;
      wh.cy = (th - 1) - rExact;
    }
  }
  console.log(
    `[${kind}] detected ${wheels.length} wheels:`,
    wheels.map((wh) => `cx=${(wh.cx / tw).toFixed(3)}, cy=${(wh.cy / th).toFixed(3)}, r=${(wh.r / th).toFixed(3)}`)
  );

  // Pick cleanest frontmost wheel (usually well-lit with zero tandem overlap) for rotating wheel sprite
  const srcWheel = wheels[wheels.length - 1];
  const wr = Math.max(16, Math.round(srcWheel.r));
  const wSize = wr * 2;
  const wBuf = Buffer.alloc(wSize * wSize * 4);
  for (let y = 0; y < wSize; y++) {
    for (let x = 0; x < wSize; x++) {
      const dx = x - wr + 0.5;
      const dy = y - wr + 0.5;
      const dist = Math.hypot(dx, dy);
      if (dist > wr) continue;
      const sx = Math.max(0, Math.min(tw - 1, Math.round(srcWheel.cx + dx)));
      const sy = Math.max(0, Math.min(th - 1, Math.round(srcWheel.cy + dy)));
      const sp = (sy * tw + sx) * 4;
      const dp = (y * wSize + x) * 4;
      const edgeA = dist > wr - 1.5 ? Math.max(0, Math.min(1, (wr - dist) / 1.5)) : 1;
      // Fill tiny transparent spoke gaps inside the rim with dark brake backing
      const isSpokeGap = dist < wr * 0.72 && tbuf[sp + 3] < 200;
      if (isSpokeGap) {
        wBuf[dp] = 22;
        wBuf[dp + 1] = 26;
        wBuf[dp + 2] = 32;
        wBuf[dp + 3] = Math.round(255 * edgeA);
      } else {
        wBuf[dp] = tbuf[sp];
        wBuf[dp + 1] = tbuf[sp + 1];
        wBuf[dp + 2] = tbuf[sp + 2];
        wBuf[dp + 3] = Math.round((tbuf[sp + 3] < 120 ? 255 : tbuf[sp + 3]) * edgeA);
      }
    }
  }
  await sharp(wBuf, { raw: { width: wSize, height: wSize, channels: 4 } })
    .resize(128, 128)
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT_DIR, `${kind}-wheel.png`));

  // Mask wheel interiors on body sprite (full 1.00 * r so rotating tire spins cleanly without ghost rim)
  const bBuf = Buffer.from(tbuf);
  for (const wh of wheels) {
    const mr = wh.r * 1.0;
    const x0 = Math.max(0, Math.floor(wh.cx - mr - 2));
    const x1 = Math.min(tw - 1, Math.ceil(wh.cx + mr + 2));
    const y0 = Math.max(0, Math.floor(wh.cy - mr - 2));
    const y1 = Math.min(th - 1, Math.ceil(wh.cy + mr + 2));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dist = Math.hypot(x - wh.cx, y - wh.cy);
        if (dist <= mr) {
          const p = (y * tw + x) * 4;
          bBuf[p + 3] = 0;
        }
      }
    }
  }

  const targetW = TARGET_WIDTHS[kind] || 560;
  const targetH = Math.round((th / tw) * targetW);
  await sharp(bBuf, { raw: { width: tw, height: th, channels: 4 } })
    .resize(targetW, targetH)
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT_DIR, `${kind}-body.png`));

  return {
    aspect: Number((tw / th).toFixed(4)),
    wheels: wheels.map((wh) => ({
      u: Number((wh.cx / tw).toFixed(4)),
      v: Number((wh.cy / th).toFixed(4)),
      rNorm: Number((wh.r / th).toFixed(4)),
    })),
  };
}

const metaPath = path.resolve('src/renderer/vehicleSpriteMeta.ts');
let meta = {};
if (fs.existsSync(metaPath)) {
  const existingTs = fs.readFileSync(metaPath, 'utf8');
  const match = existingTs.match(/VEHICLE_SPRITE_META[^=]*=\s*(\{[\s\S]*\});/);
  if (match) {
    try {
      meta = JSON.parse(match[1]);
    } catch {
      console.warn('Could not parse existing vehicleSpriteMeta.ts, starting fresh.');
    }
  }
}
for (const [kind, inputPath] of Object.entries(RAW_INPUTS)) {
  meta[kind] = await processOne(kind, inputPath);
}

const ts = `// Auto-generated by scripts/process-vehicles.mjs — do not edit manually.
import type { VehicleKind } from '../engine/bridgeTypes';

export interface VehicleSpriteWheel {
  /** Normalized horizontal wheel center in [0, 1] of trimmed body sprite */
  u: number;
  /** Normalized vertical wheel center in [0, 1] from top of trimmed body sprite */
  v: number;
  /** Normalized wheel radius as fraction of trimmed body height */
  rNorm: number;
}

export interface VehicleSpriteMeta {
  /** width / height ratio of trimmed body sprite */
  aspect: number;
  wheels: VehicleSpriteWheel[];
}

export const VEHICLE_SPRITE_META: Record<VehicleKind, VehicleSpriteMeta> = ${JSON.stringify(meta, null, 2)};
`;
fs.writeFileSync(path.resolve('src/renderer/vehicleSpriteMeta.ts'), ts);
console.log('Wrote src/renderer/vehicleSpriteMeta.ts');
