import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const OUT_DIR = path.resolve('public/textures');
fs.mkdirSync(OUT_DIR, { recursive: true });

const TEX_INPUTS = JSON.parse(process.env.TEX_INPUTS || '{}');

function magentaDominance(r, g, b) {
  return Math.min(r, b) - g;
}

/**
 * Chroma-key pure #FF00FF magenta background so every green pine needle stays
 * crisp and intact. Uses border flood-fill + interior magenta-pocket removal
 * for sky gaps peeking between boughs, plus edge feathering and magenta despill.
 */
function keyMagentaAndDespill(buf, w, h) {
  const n = w * h;
  const mDom = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    mDom[i] = magentaDominance(buf[p], buf[p + 1], buf[p + 2]);
  }

  const exterior = new Uint8Array(n);
  const stack = [];
  const push = (idx) => {
    if (!exterior[idx] && mDom[idx] >= 20) {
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
    let r = buf[p];
    const g = buf[p + 1];
    let b = buf[p + 2];
    const md = mDom[i];

    if (exterior[i] || md >= 48) {
      const alpha =
        exterior[i] && md >= 36
          ? 0
          : md >= 48
          ? 0
          : Math.max(0, Math.min(1, (48 - md) / 28));
      buf[p + 3] = Math.round(alpha * 255);
      // Despill magenta fringe by clamping r and b toward g
      if (r > g) buf[p] = g;
      if (b > g) buf[p + 2] = g;
    } else if (md > 6) {
      // Remove faint pink halo on outer pine needle tips
      const spillAmt = Math.min(1, (md - 6) / 28);
      const target = Math.max(g, 0);
      r = Math.round(r * (1 - spillAmt) + target * spillAmt);
      b = Math.round(b * (1 - spillAmt) + target * spillAmt);
      buf[p] = Math.min(255, Math.max(0, r));
      buf[p + 2] = Math.min(255, Math.max(0, b));
    }
  }
}

function findTrimBounds(buf, w, h, alphaThresh = 20) {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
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

async function processTexture(name, inputPath, size) {
  const outPath = path.join(OUT_DIR, `${name}.jpg`);
  await sharp(inputPath)
    .resize(size, size, { fit: 'cover' })
    .jpeg({ quality: 84, mozjpeg: true })
    .toFile(outPath);
  console.log(`[${name}] -> ${outPath} (${fs.statSync(outPath).size} bytes)`);
}

async function processPine(name, inputPath) {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const buf = Buffer.from(data);

  keyMagentaAndDespill(buf, w, h);
  const bounds = findTrimBounds(buf, w, h);
  console.log(`[${name}] raw=${w}x${h} trimmed=${bounds.w}x${bounds.h} @ (${bounds.x},${bounds.y})`);

  const tw = bounds.w;
  const th = bounds.h;
  const tbuf = Buffer.alloc(tw * th * 4);
  for (let y = 0; y < th; y++) {
    buf.copy(
      tbuf,
      y * tw * 4,
      ((bounds.y + y) * w + bounds.x) * 4,
      ((bounds.y + y) * w + bounds.x + tw) * 4
    );
  }

  const outPath = path.join(OUT_DIR, `${name}.png`);
  await sharp(tbuf, { raw: { width: tw, height: th, channels: 4 } })
    .resize({ height: 360 })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
  console.log(`[${name}] -> ${outPath} (${fs.statSync(outPath).size} bytes)`);
}

if (TEX_INPUTS['cliff-rock']) await processTexture('cliff-rock', TEX_INPUTS['cliff-rock'], 768);
if (TEX_INPUTS.concrete) await processTexture('concrete', TEX_INPUTS.concrete, 512);
if (TEX_INPUTS['pine-1']) await processPine('pine-1', TEX_INPUTS['pine-1']);
if (TEX_INPUTS['pine-2']) await processPine('pine-2', TEX_INPUTS['pine-2']);
