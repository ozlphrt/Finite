import { buildRawShapeMesh } from '../engine/mesher';
import { SHELF_NX, SHELF_NY, shelfNodeIndex } from '../engine/shelf';
import type {
  ColorScaleMode,
  FEMBody,
  InteractionMode,
  QueuedShapeSpec,
  VizMode,
} from '../engine/types';
import { FEMWorld, WORLD_FLOOR_Y, WORLD_WALL_X } from '../engine/world';
import { sampleColormap } from './colormaps';

export interface RenderOptions {
  vizMode: VizMode;
  colorScaleMode: ColorScaleMode;
  interactionMode: InteractionMode;
  showMesh: boolean;
  showStressTicks: boolean;
  showGhost: boolean;
  showReactions: boolean;
  pointerWorld: { x: number; y: number } | null;
  pointerOverCanvas: boolean;
  queuedSpec: QueuedShapeSpec | null;
  queuedMassKg: number;
  timeSec: number;
  /** Optional custom hovered support column in 'supports' mode */
  hoveredSupportCol: number | null;
  /** Subdivision factor for the translucent drop preview mesh */
  blockSubdiv: number;
}

export interface ViewportTransform {
  width: number;
  height: number;
  scale: number; // px per meter
  originX: number; // screen px of world x=0
  originY: number; // screen px of world y=0
  worldToScreenX(wx: number): number;
  worldToScreenY(wy: number): number;
  screenToWorldX(sx: number): number;
  screenToWorldY(sy: number): number;
}

export function computeViewport(width: number, height: number): ViewportTransform {
  // Target framing: x in [-2.65, 2.65], y in [-1.72, 2.45]
  const worldW = 5.4;
  const worldH = 4.25;
  const scale = Math.min(width / worldW, height / worldH);
  const originX = width * 0.5;
  // Slightly lower origin so there's generous headroom above the shelf for dropping blocks
  const worldCenterY = 0.28;
  const originY = height * 0.5 + worldCenterY * scale;

  return {
    width,
    height,
    scale,
    originX,
    originY,
    worldToScreenX: (wx) => originX + wx * scale,
    worldToScreenY: (wy) => originY - wy * scale,
    screenToWorldX: (sx) => (sx - originX) / scale,
    screenToWorldY: (sy) => (originY - sy) / scale,
  };
}

const ABSOLUTE_STRESS_SCALE = 0.65e6; // 0.65 MPa full scale in absolute mode
const ABSOLUTE_STRAIN_SCALE = 0.035; // 3.5% strain full scale

function drawHatchRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  spacing = 7
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.beginPath();
  for (let d = -h; d < w + h; d += spacing) {
    ctx.moveTo(x + d, y);
    ctx.lineTo(x + d - h, y + h);
  }
  ctx.stroke();
  ctx.restore();
}

function drawGridAndBounds(ctx: CanvasRenderingContext2D, vp: ViewportTransform): void {
  const { width, height, scale } = vp;

  // Deep engineering blueprint studio backdrop
  const bg = ctx.createRadialGradient(
    vp.worldToScreenX(0),
    vp.worldToScreenY(0.5),
    scale * 0.4,
    vp.worldToScreenX(0),
    vp.worldToScreenY(0.0),
    Math.max(width, height) * 0.85
  );
  bg.addColorStop(0, '#111c33');
  bg.addColorStop(1, '#080e1c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const minWX = Math.floor(vp.screenToWorldX(0) * 2) / 2 - 0.5;
  const maxWX = Math.ceil(vp.screenToWorldX(width) * 2) / 2 + 0.5;
  const minWY = Math.floor(vp.screenToWorldY(height) * 2) / 2 - 0.5;
  const maxWY = Math.ceil(vp.screenToWorldY(0) * 2) / 2 + 0.5;

  // Minor grid (0.1 m) when zoomed in enough
  if (scale >= 75) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.floor(minWX * 10); x <= Math.ceil(maxWX * 10); x++) {
      const sx = vp.worldToScreenX(x * 0.1);
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let y = Math.floor(minWY * 10); y <= Math.ceil(maxWY * 10); y++) {
      const sy = vp.worldToScreenY(y * 0.1);
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();
  }

  // Major grid (0.5 m)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = minWX; x <= maxWX; x += 0.5) {
    const sx = vp.worldToScreenX(x);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
  }
  for (let y = minWY; y <= maxWY; y += 0.5) {
    const sy = vp.worldToScreenY(y);
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
  }
  ctx.stroke();

  // Subtle metric axis labels on left/bottom near shelf
  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  const floorSy = vp.worldToScreenY(WORLD_FLOOR_Y);
  for (let x = -2; x <= 2; x += 1) {
    const sx = vp.worldToScreenX(x);
    ctx.fillText(`${x >= 0 ? '+' : ''}${x.toFixed(1)} m`, sx, floorSy + 18);
  }

  // Side walls (subtle vertical containment markers)
  const leftSx = vp.worldToScreenX(-WORLD_WALL_X);
  const rightSx = vp.worldToScreenX(WORLD_WALL_X);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(leftSx, 0);
  ctx.lineTo(leftSx, floorSy);
  ctx.moveTo(rightSx, 0);
  ctx.lineTo(rightSx, floorSy);
  ctx.stroke();
  ctx.setLineDash([]);

  // Catch floor hatch
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(0, floorSy, width, height - floorSy);
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
  ctx.lineWidth = 1;
  drawHatchRect(ctx, 0, floorSy, width, Math.min(28, height - floorSy), 10);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, floorSy);
  ctx.lineTo(width, floorSy);
  ctx.stroke();
}

function drawShelfGhostAndDeflection(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  shelf: FEMBody
): void {
  const nx = shelf.nx ?? SHELF_NX;
  const ny = shelf.ny ?? SHELF_NY;
  const rp = shelf.restPos;

  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  const bl = shelfNodeIndex(0, 0, ny);
  const br = shelfNodeIndex(nx, 0, ny);
  const tr = shelfNodeIndex(nx, ny, ny);
  const tl = shelfNodeIndex(0, ny, ny);
  ctx.moveTo(vp.worldToScreenX(rp[bl * 2]), vp.worldToScreenY(rp[bl * 2 + 1]));
  ctx.lineTo(vp.worldToScreenX(rp[br * 2]), vp.worldToScreenY(rp[br * 2 + 1]));
  ctx.lineTo(vp.worldToScreenX(rp[tr * 2]), vp.worldToScreenY(rp[tr * 2 + 1]));
  ctx.lineTo(vp.worldToScreenX(rp[tl * 2]), vp.worldToScreenY(rp[tl * 2 + 1]));
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  // Deflection callout arrow when measurable (> 0.8 mm)
  const deflMm = shelf.maxDeflection * 1000;
  if (deflMm > 0.8) {
    const dp = shelf.maxDeflectionPos;
    const sx = vp.worldToScreenX(dp.x);
    const sy0 = vp.worldToScreenY(dp.restY);
    const sy1 = vp.worldToScreenY(dp.y);
    const arrowDir = sy1 >= sy0 ? 1 : -1;

    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = '#38bdf8';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(sx, sy0);
    ctx.lineTo(sx, sy1);
    ctx.stroke();

    // Small arrowhead
    if (Math.abs(sy1 - sy0) > 6) {
      ctx.beginPath();
      ctx.moveTo(sx, sy1);
      ctx.lineTo(sx - 4, sy1 - arrowDir * 6);
      ctx.lineTo(sx + 4, sy1 - arrowDir * 6);
      ctx.closePath();
      ctx.fill();
    }

    const label = `δ = ${deflMm.toFixed(1)} mm`;
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const tw = ctx.measureText(label).width;
    const ly = arrowDir > 0 ? sy1 + 14 : sy1 - 12;
    ctx.fillStyle = 'rgba(8, 14, 28, 0.82)';
    ctx.beginPath();
    ctx.roundRect(sx - tw / 2 - 5, ly - 10, tw + 10, 17, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, sx, ly - 1.5);
  }
  ctx.restore();
}

function drawSupportsAndReactions(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: FEMWorld,
  opts: RenderOptions
): void {
  const shelf = world.shelf;
  const nx = shelf.nx ?? SHELF_NX;
  const ny = shelf.ny ?? SHELF_NY;
  const floorSy = vp.worldToScreenY(WORLD_FLOOR_Y);

  // If in 'supports' edit mode, draw clickable column slots along the shelf bottom
  if (opts.interactionMode === 'supports') {
    const botY = shelf.restPos[shelfNodeIndex(0, 0, ny) * 2 + 1];
    const slotSy = vp.worldToScreenY(botY) + 12;
    const slotStep = Math.max(2, Math.round(nx / 14));
    for (let col = 0; col <= nx; col += slotStep) {
      const n0 = shelfNodeIndex(col, 0, ny);
      const sx = vp.worldToScreenX(shelf.restPos[n0 * 2]);
      const isHover = opts.hoveredSupportCol !== null && Math.abs(opts.hoveredSupportCol - col) <= Math.ceil(slotStep * 0.5);
      ctx.fillStyle = isHover ? 'rgba(56, 189, 248, 0.45)' : 'rgba(148, 163, 184, 0.14)';
      ctx.strokeStyle = isHover ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = isHover ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(sx - 8, slotSy - 6, 16, 12, 3);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Group supports by preset / geometry
  const brackets = world.getSupportReactions();

  for (const br of brackets) {
    const sx = vp.worldToScreenX(br.x);
    const sy = vp.worldToScreenY(br.y);

    if (br.kind === 'clamp' && br.colStart === 0 && br.colEnd === 0) {
      // Cantilever vertical wall on left edge
      const topNode = shelfNodeIndex(0, ny, ny);
      const botNode = shelfNodeIndex(0, 0, ny);
      const xEdge = vp.worldToScreenX(shelf.restPos[botNode * 2]);
      const yTop = vp.worldToScreenY(shelf.restPos[topNode * 2 + 1]);
      const yBot = vp.worldToScreenY(shelf.restPos[botNode * 2 + 1]);
      const wallW = 24;
      const wallPad = 32;

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(xEdge - wallW, yTop - wallPad, wallW, yBot - yTop + wallPad * 2);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
      ctx.lineWidth = 1.25;
      drawHatchRect(ctx, xEdge - wallW, yTop - wallPad, wallW, yBot - yTop + wallPad * 2, 8);

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(xEdge, yTop - wallPad);
      ctx.lineTo(xEdge, yBot + wallPad);
      ctx.stroke();
    } else if (br.kind === 'clamp') {
      // Center pedestal pillar down to the floor
      const x0 = vp.worldToScreenX(shelf.restPos[shelfNodeIndex(br.colStart, 0, ny) * 2]);
      const x1 = vp.worldToScreenX(shelf.restPos[shelfNodeIndex(br.colEnd, 0, ny) * 2]);
      const left = Math.min(x0, x1) - 6;
      const right = Math.max(x0, x1) + 6;
      const w = Math.max(24, right - left);

      // Pillar body
      const grad = ctx.createLinearGradient(left, 0, left + w, 0);
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(0.45, '#475569');
      grad.addColorStop(1, '#1e293b');
      ctx.fillStyle = grad;
      ctx.fillRect(left, sy, w, Math.max(12, floorSy - sy));
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(left, sy, w, Math.max(12, floorSy - sy));

      // Top plate flange
      ctx.fillStyle = '#64748b';
      ctx.fillRect(left - 8, sy - 2, w + 16, 10);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(left - 8, sy - 2, w + 16, 10);

      // Base plate on floor
      ctx.fillStyle = '#334155';
      ctx.fillRect(left - 14, floorSy - 10, w + 28, 10);
      ctx.strokeStyle = '#94a3b8';
      ctx.strokeRect(left - 14, floorSy - 10, w + 28, 10);
    } else if (br.kind === 'pin') {
      const h = 22;
      const hw = 16;
      // Ground hatch below triangle
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - hw, sy + h);
      ctx.lineTo(sx + hw, sy + h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Hinge pin circle
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(sx, sy + 2, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Ground bar + hatch
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx - hw - 8, sy + h);
      ctx.lineTo(sx + hw + 8, sy + h);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      drawHatchRect(ctx, sx - hw - 8, sy + h, (hw + 8) * 2, 9, 6);
    } else {
      // Roller support
      const h = 18;
      const hw = 15;
      const rRad = 4.2;
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - hw, sy + h);
      ctx.lineTo(sx + hw, sy + h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Roller wheels
      ctx.fillStyle = '#475569';
      for (const ox of [-9, 0, 9]) {
        ctx.beginPath();
        ctx.arc(sx + ox, sy + h + rRad + 1, rRad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // Ground bar + hatch
      const gy = sy + h + rRad * 2 + 2;
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx - hw - 8, gy);
      ctx.lineTo(sx + hw + 8, gy);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      drawHatchRect(ctx, sx - hw - 8, gy, (hw + 8) * 2, 9, 6);
    }

    // Reaction force vector arrow
    if (opts.showReactions) {
      const fMag = Math.hypot(br.fx, br.fy);
      if (fMag > 25) {
        const len = Math.min(72, Math.max(20, (fMag / 6000) * 58));
        const ux = br.fx / fMag;
        const uy = br.fy / fMag;
        // Anchor arrow just below the bracket (or offset left for cantilever wall)
        const ax = br.kind === 'clamp' && br.colStart === 0 ? sx - 38 : sx;
        const ayStart = br.kind === 'clamp' && br.colStart === 0 ? sy + 18 : sy + 42 + len;
        const axEnd = ax + ux * len * 0.65;
        const ayEnd = ayStart - uy * len;

        ctx.save();
        ctx.strokeStyle = '#34d399';
        ctx.fillStyle = '#34d399';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(ax, ayStart);
        ctx.lineTo(axEnd, ayEnd);
        ctx.stroke();

        // Arrowhead
        const ang = Math.atan2(ayEnd - ayStart, axEnd - ax);
        ctx.beginPath();
        ctx.moveTo(axEnd, ayEnd);
        ctx.lineTo(axEnd - 8 * Math.cos(ang - 0.45), ayEnd - 8 * Math.sin(ang - 0.45));
        ctx.lineTo(axEnd - 8 * Math.cos(ang + 0.45), ayEnd - 8 * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fill();

        const label = `R = ${(fMag / 1000).toFixed(2)} kN`;
        ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        const tw = ctx.measureText(label).width;
        const lx = ax;
        const ly = ayStart + 14;
        ctx.fillStyle = 'rgba(6, 15, 24, 0.85)';
        ctx.beginPath();
        ctx.roundRect(lx - tw / 2 - 5, ly - 9, tw + 10, 16, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#6ee7b7';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, lx, ly - 1);
        ctx.restore();
      }
    }
  }
}

function getElementNormalizedValue(
  body: FEMBody,
  fieldIndex: number,
  vizMode: VizMode,
  scaleMode: ColorScaleMode
): number {
  const f = body.elemFields[fieldIndex];
  if (vizMode === 'strain') {
    const scale = scaleMode === 'yield' ? Math.max(0.008, (body.material.yieldStress / body.material.youngsModulus) * 0.9) : ABSOLUTE_STRAIN_SCALE;
    return f.strainMag / scale;
  }

  const stressScale =
    scaleMode === 'yield'
      ? body.material.displayStressScale
      : ABSOLUTE_STRESS_SCALE;

  if (vizMode === 'tensionCompression') {
    return f.signedStress / stressScale;
  }
  return f.vonMises / stressScale;
}

function drawFEMBody(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  body: FEMBody,
  opts: RenderOptions
): void {
  const pos = body.pos;
  const elements = body.elements;
  const isQ4 = body.elementType === 'q4';
  const yieldPulse = 0.5 + 0.5 * Math.sin(opts.timeSec * 8.0);

  // 1. Fill finite elements
  for (let e = 0; e < body.numElements; e++) {
    const val = getElementNormalizedValue(body, e, opts.vizMode, opts.colorScaleMode);
    const fill = sampleColormap(opts.vizMode, val);
    ctx.fillStyle = fill;
    ctx.beginPath();

    if (isQ4) {
      const i0 = elements[e * 4];
      const i1 = elements[e * 4 + 1];
      const i2 = elements[e * 4 + 2];
      const i3 = elements[e * 4 + 3];
      ctx.moveTo(vp.worldToScreenX(pos[i0 * 2]), vp.worldToScreenY(pos[i0 * 2 + 1]));
      ctx.lineTo(vp.worldToScreenX(pos[i1 * 2]), vp.worldToScreenY(pos[i1 * 2 + 1]));
      ctx.lineTo(vp.worldToScreenX(pos[i2 * 2]), vp.worldToScreenY(pos[i2 * 2 + 1]));
      ctx.lineTo(vp.worldToScreenX(pos[i3 * 2]), vp.worldToScreenY(pos[i3 * 2 + 1]));
    } else {
      const i0 = elements[e * 3];
      const i1 = elements[e * 3 + 1];
      const i2 = elements[e * 3 + 2];
      ctx.moveTo(vp.worldToScreenX(pos[i0 * 2]), vp.worldToScreenY(pos[i0 * 2 + 1]));
      ctx.lineTo(vp.worldToScreenX(pos[i1 * 2]), vp.worldToScreenY(pos[i1 * 2 + 1]));
      ctx.lineTo(vp.worldToScreenX(pos[i2 * 2]), vp.worldToScreenY(pos[i2 * 2 + 1]));
    }
    ctx.closePath();
    ctx.fill();

    // Seam-hiding stroke matches fill when mesh wireframe is off
    if (opts.showMesh) {
      const isFine = body.isShelf ? body.numElements > 200 : body.numElements > 35;
      ctx.strokeStyle = isFine ? 'rgba(15, 23, 42, 0.28)' : 'rgba(15, 23, 42, 0.36)';
      ctx.lineWidth = isFine ? 0.55 : body.isShelf ? 0.85 : 0.75;
      ctx.stroke();
    } else {
      ctx.strokeStyle = fill;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    // Highlight yielding elements (>= 100% yield)
    if (body.elemFields[e].utilization >= 1.0) {
      ctx.strokeStyle = `rgba(255, 65, 90, ${0.45 + 0.55 * yieldPulse})`;
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }
  }

  // 2. Principal stress crosses overlay (red = tension, cyan/blue = compression)
  if (opts.showStressTicks) {
    const scaleRef = body.material.displayStressScale;
    const maxLenPx = body.isShelf ? 10 : 9;
    ctx.lineWidth = 1.4;
    for (let e = 0; e < body.numElements; e++) {
      const f = body.elemFields[e];
      if (f.vonMises < scaleRef * 0.06) continue;
      const cx = vp.worldToScreenX(f.centroidX);
      const cy = vp.worldToScreenY(f.centroidY);
      const ang = -f.principalAngle; // flip Y for screen coords
      const c = Math.cos(ang);
      const s = Math.sin(ang);

      // Major principal stress sigma1
      const len1 = Math.min(maxLenPx, Math.max(2, (Math.abs(f.sigma1) / scaleRef) * maxLenPx));
      ctx.strokeStyle = f.sigma1 >= 0 ? 'rgba(255, 90, 95, 0.9)' : 'rgba(56, 189, 248, 0.9)';
      ctx.beginPath();
      ctx.moveTo(cx - c * len1, cy - s * len1);
      ctx.lineTo(cx + c * len1, cy + s * len1);
      ctx.stroke();

      // Minor principal stress sigma2 (orthogonal)
      const len2 = Math.min(maxLenPx, Math.max(2, (Math.abs(f.sigma2) / scaleRef) * maxLenPx));
      ctx.strokeStyle = f.sigma2 >= 0 ? 'rgba(255, 90, 95, 0.9)' : 'rgba(56, 189, 248, 0.9)';
      ctx.beginPath();
      ctx.moveTo(cx + s * len2, cy - c * len2);
      ctx.lineTo(cx - s * len2, cy + c * len2);
      ctx.stroke();
    }
  }

  // 3. Crisp outer boundary contour
  const edges = body.boundaryEdges;
  ctx.strokeStyle = body.isShelf ? 'rgba(241, 245, 249, 0.85)' : 'rgba(248, 250, 252, 0.72)';
  ctx.lineWidth = body.isShelf ? 2.0 : 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < edges.length; i += 2) {
    const u = edges[i];
    const v = edges[i + 1];
    ctx.moveTo(vp.worldToScreenX(pos[u * 2]), vp.worldToScreenY(pos[u * 2 + 1]));
    ctx.lineTo(vp.worldToScreenX(pos[v * 2]), vp.worldToScreenY(pos[v * 2 + 1]));
  }
  ctx.stroke();

  // Subtle corner dot at peak stress for shelf or heavily stressed blocks
  if (body.peakStress > body.material.displayStressScale * 0.15) {
    const psx = vp.worldToScreenX(body.peakStressPos.x);
    const psy = vp.worldToScreenY(body.peakStressPos.y);
    ctx.save();
    ctx.fillStyle = body.peakUtilization >= 1.0 ? '#ff3b5c' : '#fef08a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(psx, psy, body.isShelf ? 4.2 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawDropPreview(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  opts: RenderOptions,
  shelfTopY: number
): void {
  if (
    opts.interactionMode !== 'drop' ||
    !opts.pointerOverCanvas ||
    !opts.pointerWorld ||
    !opts.queuedSpec
  ) {
    return;
  }

  const { x, y } = opts.pointerWorld;
  const spec = opts.queuedSpec;
  const raw = buildRawShapeMesh(spec, opts.blockSubdiv);
  const ca = Math.cos(spec.angle);
  const sa = Math.sin(spec.angle);

  ctx.save();

  // Subtle vertical drop guide line
  const sx = vp.worldToScreenX(x);
  const sy = vp.worldToScreenY(y);
  const targetSy = vp.worldToScreenY(shelfTopY);
  if (targetSy > sy + 10) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, targetSy);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Translucent triangulated blueprint preview
  const rp = raw.restPos;
  const el = raw.elements;
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
  ctx.lineWidth = 1.1;
  for (let t = 0; t < el.length; t += 3) {
    const i0 = el[t];
    const i1 = el[t + 1];
    const i2 = el[t + 2];
    const x0 = x + ca * rp[i0 * 2] - sa * rp[i0 * 2 + 1];
    const y0 = y + sa * rp[i0 * 2] + ca * rp[i0 * 2 + 1];
    const x1 = x + ca * rp[i1 * 2] - sa * rp[i1 * 2 + 1];
    const y1 = y + sa * rp[i1 * 2] + ca * rp[i1 * 2 + 1];
    const x2 = x + ca * rp[i2 * 2] - sa * rp[i2 * 2 + 1];
    const y2 = y + sa * rp[i2 * 2] + ca * rp[i2 * 2 + 1];
    ctx.beginPath();
    ctx.moveTo(vp.worldToScreenX(x0), vp.worldToScreenY(y0));
    ctx.lineTo(vp.worldToScreenX(x1), vp.worldToScreenY(y1));
    ctx.lineTo(vp.worldToScreenX(x2), vp.worldToScreenY(y2));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Compact badge above cursor
  const label = `${spec.material.name} ${spec.shapeKind} · ${opts.queuedMassKg.toFixed(0)} kg`;
  ctx.font = '600 10.5px ui-sans-serif, system-ui, sans-serif';
  const tw = ctx.measureText(label).width;
  const by = sy - 58;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.beginPath();
  ctx.roundRect(sx - tw / 2 - 7, by - 10, tw + 14, 19, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, sx, by - 0.5);

  ctx.restore();
}

function drawGrabTether(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: FEMWorld
): void {
  if (!world.grab) return;
  const body = world.getBodyById(world.grab.bodyId);
  if (!body) return;
  const ni = world.grab.nodeIndex * 2;
  const x0 = vp.worldToScreenX(body.pos[ni]);
  const y0 = vp.worldToScreenY(body.pos[ni + 1]);
  const x1 = vp.worldToScreenX(world.grab.targetX);
  const y1 = vp.worldToScreenY(world.grab.targetY);

  ctx.save();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(x0, y0, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x1, y1, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function renderWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  world: FEMWorld,
  opts: RenderOptions
): ViewportTransform {
  const vp = computeViewport(width, height);

  drawGridAndBounds(ctx, vp);

  if (opts.showGhost) {
    drawShelfGhostAndDeflection(ctx, vp, world.shelf);
  }

  drawSupportsAndReactions(ctx, vp, world, opts);

  // Shelf
  drawFEMBody(ctx, vp, world.shelf, opts);

  // Stacked blocks
  for (let i = 0; i < world.blocks.length; i++) {
    drawFEMBody(ctx, vp, world.blocks[i], opts);
  }

  // Drop preview (only when not actively dragging)
  if (!world.grab) {
    const shelfTop = 0.5 * (world.shelf.thickness ?? 0.22);
    drawDropPreview(ctx, vp, opts, shelfTop);
  }

  drawGrabTether(ctx, vp, world);

  return vp;
}
