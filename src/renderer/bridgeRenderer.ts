import { MEMBER_MATERIALS } from '../engine/bridgeMaterials';
import type { BridgeTool } from '../engine/bridgeTypes';
import { BridgeWorld } from '../engine/bridgeWorld';
import type { ColorScaleMode, VizMode } from '../engine/types';
import { sampleColormap, sampleStressOverlay } from './colormaps';
import { drawRealisticVehicle } from './vehicleRenderer';

export interface BridgeRenderOptions {
  vizMode: VizMode;
  colorScaleMode: ColorScaleMode;
  activeTool: BridgeTool;
  showMesh: boolean;
  showStressTicks: boolean;
  showGhost: boolean;
  showReactions: boolean;
  pointerWorld: { x: number; y: number } | null;
  pointerOverCanvas: boolean;
  dragStart: { x: number; y: number } | null;
  timeSec: number;
  panelOpen: boolean;
  zoom: number;
  interpAlpha?: number;
  skipBackground?: boolean;
}

export interface ViewportTransform {
  width: number;
  height: number;
  scale: number;
  originX: number;
  originY: number;
  worldToScreenX(wx: number): number;
  worldToScreenY(wy: number): number;
  screenToWorldX(sx: number): number;
  screenToWorldY(sy: number): number;
}

export function getTargetDpr(width: number, height: number): number {
  const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const cap = width * height > 960 * 600 ? 1.0 : 1.25;
  return Math.min(raw, cap);
}

export function getStaticDpr(): number {
  const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(raw, 1.5);
}

export function computeBridgeViewport(
  width: number,
  height: number,
  span: number,
  canyonDepth: number,
  panelOpen = true,
  zoom = 1.0
): ViewportTransform {
  const isCompactLandscape = height <= 560 || (width <= 960 && width > height);
  const padLeft = isCompactLandscape ? (panelOpen ? 226 : 14) : panelOpen ? 280 : 18;
  const padRight = isCompactLandscape ? 14 : 20;
  const padTop = isCompactLandscape ? 48 : 60;
  const padBottom = isCompactLandscape ? 10 : 14;

  const worldW = span + 14.8;
  const worldBottomY = -(canyonDepth + 0.55);
  const worldTopY = Math.max(9.4, span * 0.4);
  const worldH = worldTopY - worldBottomY;
  const safeW = Math.max(220, width - padLeft - padRight);
  const safeH = Math.max(180, height - padTop - padBottom);
  const baseScale = Math.min(safeW / worldW, safeH / worldH);
  const scale = baseScale * zoom;
  const originX = padLeft + safeW * 0.5;
  const baseOriginY = height - padBottom + worldBottomY * baseScale;
  const pivotWorldY = 0.5;
  const pivotScreenY = baseOriginY - pivotWorldY * baseScale;
  const originY = pivotScreenY + pivotWorldY * scale;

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

const ABS_STRESS_SCALE = 15e6;
const ABS_STRAIN_SCALE = 0.025;

interface CanyonGeometry {
  leftWallPts: [number, number][];
  rightWallPts: [number, number][];
  leftSlopeBottomX: number;
  rightSlopeBottomX: number;
  floorSy: number;
  roadSy: number;
  leftEdge: number;
  rightEdge: number;
}

function getCanyonWallPolygons(vp: ViewportTransform, world: BridgeWorld): CanyonGeometry {
  const { width, height } = vp;
  const halfSpan = world.level.span * 0.5;
  const depth = world.level.canyonDepth;
  const roadSy = vp.worldToScreenY(0);
  const floorSy = vp.worldToScreenY(-depth);
  const leftEdge = vp.worldToScreenX(-halfSpan);
  const rightEdge = vp.worldToScreenX(halfSpan);

  const jagL = (f: number) => Math.sin(f * 5.2 + halfSpan) * 14 + Math.cos(f * 11.3) * 6;
  const jagR = (f: number) => Math.cos(f * 4.9 - halfSpan) * 14 + Math.sin(f * 10.7) * 6;
  const leftSlopeBottomX = leftEdge + 62 + jagL(0.9);
  const rightSlopeBottomX = rightEdge - 62 - jagR(0.9);

  const leftWallPts: [number, number][] = [
    [0, roadSy],
    [leftEdge, roadSy],
    [leftEdge + 4, roadSy + (floorSy - roadSy) * 0.22 + jagL(0.22) * 0.3],
    [leftEdge + 16 + jagL(0.45), roadSy + (floorSy - roadSy) * 0.45],
    [leftEdge + 34 + jagL(0.68), roadSy + (floorSy - roadSy) * 0.68],
    [leftSlopeBottomX, floorSy],
    [leftEdge + 88, height],
    [0, height],
  ];
  const rightWallPts: [number, number][] = [
    [width, roadSy],
    [rightEdge, roadSy],
    [rightEdge - 4, roadSy + (floorSy - roadSy) * 0.22 + jagR(0.22) * 0.3],
    [rightEdge - 16 - jagR(0.45), roadSy + (floorSy - roadSy) * 0.45],
    [rightEdge - 34 - jagR(0.68), roadSy + (floorSy - roadSy) * 0.68],
    [rightSlopeBottomX, floorSy],
    [rightEdge - 88, height],
    [width, height],
  ];

  return {
    leftWallPts,
    rightWallPts,
    leftSlopeBottomX,
    rightSlopeBottomX,
    floorSy,
    roadSy,
    leftEdge,
    rightEdge,
  };
}

interface TextureCache {
  cliffRock?: { img: HTMLImageElement; ready: boolean; pattern?: CanvasPattern | null };
  concrete?: { img: HTMLImageElement; ready: boolean; pattern?: CanvasPattern | null };
  pine1?: { img: HTMLImageElement; ready: boolean };
  pine2?: { img: HTMLImageElement; ready: boolean };
}

const texCache: TextureCache = {};

function ensureTex<K extends keyof TextureCache>(
  key: K,
  src: string
): NonNullable<TextureCache[K]> | null {
  if (typeof Image === 'undefined') return null;
  let entry = texCache[key];
  if (!entry) {
    const img = new Image();
    const created = { img, ready: false } as NonNullable<TextureCache[K]>;
    img.onload = () => {
      created.ready = true;
    };
    img.src = src;
    texCache[key] = created;
    entry = created;
  }
  return entry as NonNullable<TextureCache[K]>;
}

function getPattern(
  ctx: CanvasRenderingContext2D,
  key: 'cliffRock' | 'concrete',
  src: string,
  scale: number
): CanvasPattern | null {
  const entry = ensureTex(key, src);
  if (!entry || !entry.ready || entry.img.naturalWidth === 0) return null;
  if (entry.pattern === undefined) {
    entry.pattern = ctx.createPattern(entry.img, 'repeat');
    if (entry.pattern && typeof DOMMatrix !== 'undefined') {
      try {
        entry.pattern.setTransform(new DOMMatrix().scale(scale, scale));
      } catch {
        // Ignore if unsupported
      }
    }
  }
  return entry.pattern ?? null;
}

let woodPatternCache: CanvasPattern | null | undefined = undefined;

function getWoodPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  if (woodPatternCache !== undefined) return woodPatternCache;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const wctx = c.getContext('2d');
  if (!wctx) {
    woodPatternCache = null;
    return null;
  }
  // Warm Douglas-fir / seasoned oak base
  wctx.fillStyle = '#a8672e';
  wctx.fillRect(0, 0, 128, 64);

  // Subtle plank bands & alternating heartwood/sapwood tone
  const bands = [
    [0, 16, '#b87639'],
    [16, 16, '#9c5c26'],
    [32, 16, '#b37135'],
    [48, 16, '#945520'],
  ] as const;
  for (const [y, h, col] of bands) {
    wctx.fillStyle = col;
    wctx.fillRect(0, y, 128, h);
  }

  // Natural wavy wood-grain fibers
  wctx.lineWidth = 1;
  for (let gy = 3; gy < 64; gy += 4) {
    wctx.strokeStyle = gy % 8 === 3 ? 'rgba(62, 28, 7, 0.36)' : 'rgba(245, 200, 140, 0.16)';
    wctx.beginPath();
    for (let x = 0; x <= 128; x += 8) {
      const yy = gy + Math.sin(x * 0.12 + gy * 0.45) * 1.1;
      if (x === 0) wctx.moveTo(x, yy);
      else wctx.lineTo(x, yy);
    }
    wctx.stroke();
  }

  // Two subtle dark wood knots
  wctx.fillStyle = 'rgba(54, 24, 6, 0.55)';
  wctx.beginPath();
  wctx.ellipse(38, 24, 5.5, 2.2, 0.08, 0, Math.PI * 2);
  wctx.ellipse(98, 54, 4.2, 1.9, -0.06, 0, Math.PI * 2);
  wctx.fill();
  wctx.strokeStyle = 'rgba(68, 32, 8, 0.35)';
  wctx.beginPath();
  wctx.ellipse(38, 24, 8.5, 3.6, 0.08, 0, Math.PI * 2);
  wctx.stroke();

  woodPatternCache = ctx.createPattern(c, 'repeat');
  return woodPatternCache ?? null;
}

function getPineImage(prefer: 1 | 2): HTMLImageElement | null {
  const p1 = ensureTex('pine1', `${import.meta.env.BASE_URL}textures/pine-1.png`);
  const p2 = ensureTex('pine2', `${import.meta.env.BASE_URL}textures/pine-2.png`);
  const first = prefer === 1 ? p1 : p2;
  const second = prefer === 1 ? p2 : p1;
  if (first && first.ready && first.img.naturalWidth > 0) return first.img;
  if (second && second.ready && second.img.naturalWidth > 0) return second.img;
  return null;
}

function drawRealisticPine(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  heightPx: number,
  prefer: 1 | 2,
  flipX: boolean,
  alpha: number,
  _dimTint: string | null,
  fallbackTint: string
): void {
  const img = getPineImage(prefer);
  if (!img) {
    ctx.save();
    ctx.globalAlpha = alpha;
    drawPineTree(ctx, x, groundY, heightPx, fallbackTint);
    ctx.restore();
    return;
  }
  const aspect = img.naturalWidth / img.naturalHeight;
  const drawH = heightPx;
  const drawW = drawH * aspect;

  // Soft ground contact shadow at tree base
  ctx.save();
  ctx.globalAlpha = alpha * 0.45;
  ctx.fillStyle = '#07110d';
  ctx.beginPath();
  ctx.ellipse(x, groundY + 1, drawW * 0.28, Math.max(2, drawH * 0.03), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, groundY + 4);
  if (flipX) ctx.scale(-1, 1);
  ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
  ctx.restore();
}

function drawPineTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  heightPx: number,
  tint: string
): void {
  const trunkW = Math.max(2, heightPx * 0.11);
  const trunkH = heightPx * 0.22;
  ctx.fillStyle = '#3b2618';
  ctx.fillRect(x - trunkW * 0.5, groundY - trunkH, trunkW, trunkH + 2);

  // 4 layered conical evergreen boughs
  const layers = 4;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const botY = groundY - trunkH * 0.6 - t * heightPx * 0.56;
    const topY = botY - heightPx * (0.34 - t * 0.05);
    const halfW = heightPx * (0.3 - t * 0.085);
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.lineTo(x - halfW, botY);
    ctx.quadraticCurveTo(x, botY + heightPx * 0.04, x + halfW, botY);
    ctx.closePath();
    ctx.fill();

    // Subtle right-side highlight facet for 3D depth
    ctx.fillStyle = 'rgba(134, 239, 172, 0.08)';
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.lineTo(x + halfW * 0.15, botY);
    ctx.lineTo(x + halfW, botY);
    ctx.closePath();
    ctx.fill();
  }
}

function drawStratifiedCliff(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  side: 'left' | 'right',
  vp: ViewportTransform,
  world: BridgeWorld
): void {
  const minY = vp.worldToScreenY(0);
  const maxY = vp.height;
  const waterSy = vp.worldToScreenY(world.level.waterY);
  const spanH = Math.max(1, maxY - minY);
  const rockPat = getPattern(ctx, 'cliffRock', `${import.meta.env.BASE_URL}textures/cliff-rock.jpg`, 0.38);

  // Build cliff polygon path
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();

  if (rockPat) {
    ctx.fillStyle = rockPat;
    ctx.fill();
  } else {
    // Fallback gradient on frame 1 while cliff-rock texture loads
    const baseGrad = ctx.createLinearGradient(0, minY, 0, maxY);
    baseGrad.addColorStop(0, '#6a5b4a');
    baseGrad.addColorStop(0.18, '#594e43');
    baseGrad.addColorStop(0.45, '#3e4246');
    baseGrad.addColorStop(0.75, '#262b31');
    baseGrad.addColorStop(1, '#141920');
    ctx.fillStyle = baseGrad;
    ctx.fill();
  }

  // Clip realistic atmospheric lighting, AO, topsoil, moss & wet waterline inside cliff polygon
  ctx.save();
  ctx.clip();

  // Golden-hour upper rim illumination blending into deep cool gorge shadow
  const depthGrad = ctx.createLinearGradient(0, minY, 0, maxY);
  depthGrad.addColorStop(0, 'rgba(218, 190, 148, 0.14)');
  depthGrad.addColorStop(0.18, 'rgba(20, 26, 34, 0.14)');
  depthGrad.addColorStop(0.55, 'rgba(12, 18, 28, 0.42)');
  depthGrad.addColorStop(1, 'rgba(6, 11, 18, 0.78)');
  ctx.fillStyle = depthGrad;
  ctx.fillRect(0, minY, vp.width, spanH + 4);

  // Ambient occlusion shadow darkening the inner cliff face near the abutment & gorge
  const edgeX = pts[1][0];
  const aoSpan = Math.max(46, 2.2 * vp.scale);
  const aoGrad =
    side === 'left'
      ? ctx.createLinearGradient(edgeX - aoSpan, 0, edgeX + 48, 0)
      : ctx.createLinearGradient(edgeX + aoSpan, 0, edgeX - 48, 0);
  aoGrad.addColorStop(0, 'rgba(8, 12, 18, 0.0)');
  aoGrad.addColorStop(0.65, 'rgba(8, 12, 18, 0.22)');
  aoGrad.addColorStop(1, 'rgba(4, 8, 14, 0.56)');
  ctx.fillStyle = aoGrad;
  ctx.fillRect(0, minY, vp.width, spanH + 4);

  // Cast shadow beneath concrete abutment wall onto rock face
  const abutShX = side === 'left' ? edgeX - 0.85 * vp.scale : edgeX;
  const abutShW = Math.max(24, 0.85 * vp.scale);
  const abutSh = ctx.createLinearGradient(0, minY + 14, 0, minY + Math.max(66, 2.3 * vp.scale));
  abutSh.addColorStop(0, 'rgba(4, 8, 14, 0.58)');
  abutSh.addColorStop(1, 'rgba(4, 8, 14, 0)');
  ctx.fillStyle = abutSh;
  ctx.fillRect(abutShX - (side === 'left' ? 8 : 0), minY + 14, abutShW + 10, Math.max(60, 2.2 * vp.scale));

  // Rich dark topsoil band & mossy lip right under the grass cap
  const soilH = Math.min(13, Math.max(8, spanH * 0.075));
  const soilGrad = ctx.createLinearGradient(0, minY, 0, minY + soilH + 10);
  soilGrad.addColorStop(0, 'rgba(38, 28, 18, 0.92)');
  soilGrad.addColorStop(0.55, 'rgba(42, 32, 22, 0.72)');
  soilGrad.addColorStop(1, 'rgba(42, 32, 22, 0)');
  ctx.fillStyle = soilGrad;
  ctx.fillRect(0, minY, vp.width, soilH + 12);

  // Darkened wet rock sheen band right where the river meets the cliff slope
  const wetGrad = ctx.createLinearGradient(0, waterSy - 18, 0, waterSy + 26);
  wetGrad.addColorStop(0, 'rgba(8, 16, 24, 0)');
  wetGrad.addColorStop(0.45, 'rgba(6, 16, 24, 0.54)');
  wetGrad.addColorStop(1, 'rgba(4, 12, 20, 0.72)');
  ctx.fillStyle = wetGrad;
  ctx.fillRect(0, waterSy - 18, vp.width, Math.max(46, maxY - (waterSy - 18)));

  ctx.restore();

  // Crisp sunlit rock cliff rim highlight
  ctx.strokeStyle = 'rgba(226, 206, 178, 0.36)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(pts[1][0], pts[1][1]);
  for (let i = 2; i < pts.length - 1; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
}

function drawApproachRoad(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld,
  x0: number,
  x1: number,
  side: 'left' | 'right'
): void {
  const roadSy = vp.worldToScreenY(0);
  const deckBotSy = vp.worldToScreenY(-world.deckThickness);
  const slabH = Math.max(10, deckBotSy - roadSy);
  const w = Math.max(0, x1 - x0);
  if (w <= 1) return;

  // Gravel embankment shoulder underneath slab
  ctx.fillStyle = '#57534e';
  ctx.fillRect(x0, roadSy + slabH * 0.55, w, slabH * 0.65);

  // Textured concrete curb & road side face
  const roadFace = ctx.createLinearGradient(0, roadSy, 0, roadSy + slabH);
  roadFace.addColorStop(0, '#475569');
  roadFace.addColorStop(0.28, '#293241');
  roadFace.addColorStop(0.32, '#9ca3af');
  roadFace.addColorStop(1, '#4b5563');
  ctx.fillStyle = roadFace;
  ctx.fillRect(x0, roadSy, w, slabH);

  // Tapered poured-concrete abutment wing wall with concrete texture & bevel shading
  const concretePat = getPattern(ctx, 'concrete', `${import.meta.env.BASE_URL}textures/concrete.jpg`, 0.34);
  const abutTopW = Math.max(18, 0.62 * vp.scale);
  const abutBotW = Math.max(24, 0.88 * vp.scale);
  const abutH = Math.max(40, 1.52 * vp.scale);
  ctx.beginPath();
  if (side === 'left') {
    ctx.moveTo(x1 - abutBotW, roadSy + slabH * 0.28);
    ctx.lineTo(x1, roadSy + slabH * 0.28);
    ctx.lineTo(x1, roadSy + slabH * 0.28 + abutH);
    ctx.lineTo(x1 - abutTopW * 0.88, roadSy + slabH * 0.28 + abutH);
  } else {
    ctx.moveTo(x0, roadSy + slabH * 0.28);
    ctx.lineTo(x0 + abutBotW, roadSy + slabH * 0.28);
    ctx.lineTo(x0 + abutTopW * 0.88, roadSy + slabH * 0.28 + abutH);
    ctx.lineTo(x0, roadSy + slabH * 0.28 + abutH);
  }
  ctx.closePath();

  if (concretePat) {
    ctx.fillStyle = concretePat;
    ctx.fill();
  }
  const abutX = side === 'left' ? x1 - abutBotW : x0;
  const abutGrad = ctx.createLinearGradient(abutX, roadSy, abutX + abutBotW, roadSy);
  abutGrad.addColorStop(0, side === 'left' ? 'rgba(38, 46, 56, 0.42)' : 'rgba(226, 232, 240, 0.22)');
  abutGrad.addColorStop(1, side === 'left' ? 'rgba(226, 232, 240, 0.24)' : 'rgba(30, 38, 48, 0.48)');
  ctx.fillStyle = concretePat ? abutGrad : '#8a9198';
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Beveled sunlit top coping cap
  const copingGrad = ctx.createLinearGradient(0, roadSy + slabH * 0.22, 0, roadSy + slabH * 0.34);
  copingGrad.addColorStop(0, '#e2e8f0');
  copingGrad.addColorStop(1, '#64748b');
  ctx.fillStyle = copingGrad;
  if (side === 'left') {
    ctx.fillRect(x1 - abutBotW - 2, roadSy + slabH * 0.24, abutBotW + 3, 5);
  } else {
    ctx.fillRect(x0 - 1, roadSy + slabH * 0.24, abutBotW + 3, 5);
  }

  // Vertical expansion joint & bolted tie-rod dimples
  const seamX = side === 'left' ? x1 - abutTopW * 0.48 : x0 + abutTopW * 0.48;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(seamX, roadSy + slabH * 0.34);
  ctx.lineTo(seamX, roadSy + slabH * 0.28 + abutH - 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  for (let r = 0; r < 3; r++) {
    ctx.beginPath();
    ctx.arc(seamX, roadSy + slabH * 0.5 + (r + 0.5) * (abutH * 0.25), 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Asphalt top band + crisp white shoulder line + dashed yellow centerline
  ctx.fillStyle = '#1e242b';
  ctx.fillRect(x0, roadSy, w, Math.max(4, slabH * 0.26));
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x0, roadSy + 0.8);
  ctx.lineTo(x1, roadSy + 0.8);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
  ctx.setLineDash([10, 9]);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x0, roadSy + Math.max(2.5, slabH * 0.14));
  ctx.lineTo(x1, roadSy + Math.max(2.5, slabH * 0.14));
  ctx.stroke();
  ctx.setLineDash([]);

  // Metallic W-beam highway guardrail with vertical steel posts
  const railH = Math.max(8, 0.38 * vp.scale);
  const postStep = Math.max(18, 0.9 * vp.scale);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = Math.max(1.5, 0.06 * vp.scale);
  const padEnd = side === 'left' ? x1 - 4 : x0 + 4;
  let postIdx = 0;
  for (let px = side === 'left' ? padEnd : x0 + 4; side === 'left' ? px > x0 : px < x1; px += side === 'left' ? -postStep : postStep) {
    ctx.beginPath();
    ctx.moveTo(px, roadSy);
    ctx.lineTo(px, roadSy - railH);
    ctx.stroke();
    // Amber reflector marker on every other guardrail post
    if (postIdx % 2 === 1) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(px - 1.5, roadSy - railH * 0.72 - 2.5, 3, 4);
    }
    postIdx++;
  }
  const railGrad = ctx.createLinearGradient(0, roadSy - railH, 0, roadSy - railH + 5);
  railGrad.addColorStop(0, '#e2e8f0');
  railGrad.addColorStop(0.5, '#94a3b8');
  railGrad.addColorStop(1, '#475569');
  ctx.strokeStyle = railGrad;
  ctx.lineWidth = Math.max(2.5, 0.1 * vp.scale);
  ctx.beginPath();
  ctx.moveTo(x0, roadSy - railH * 0.72);
  ctx.lineTo(x1, roadSy - railH * 0.72);
  ctx.stroke();
}

let waterBodyLayer: { canvas: HTMLCanvasElement; key: string } | null = null;
let splashSpritesCache: { mist: HTMLCanvasElement; wake: HTMLCanvasElement } | null | undefined = undefined;

function getSplashSprites(): { mist: HTMLCanvasElement; wake: HTMLCanvasElement } | null {
  if (typeof document === 'undefined') return null;
  if (splashSpritesCache !== undefined) return splashSpritesCache;

  // 1. Soft organic multi-lobed white/glacial mist puff (64x64)
  const mist = document.createElement('canvas');
  mist.width = 64;
  mist.height = 64;
  const mctx = mist.getContext('2d');
  if (!mctx) {
    splashSpritesCache = null;
    return null;
  }
  const drawSoftPuff = (cx: number, cy: number, r: number, a0: number) => {
    const g = mctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    g.addColorStop(0, `rgba(242, 250, 255, ${a0})`);
    g.addColorStop(0.45, `rgba(190, 224, 240, ${(a0 * 0.34).toFixed(3)})`);
    g.addColorStop(1, 'rgba(190, 224, 240, 0)');
    mctx.fillStyle = g;
    mctx.beginPath();
    mctx.arc(cx, cy, r, 0, Math.PI * 2);
    mctx.fill();
  };
  drawSoftPuff(32, 32, 22, 0.82);
  drawSoftPuff(20, 30, 14, 0.48);
  drawSoftPuff(44, 29, 15, 0.46);
  drawSoftPuff(27, 19, 13, 0.44);
  drawSoftPuff(39, 41, 14, 0.42);
  drawSoftPuff(23, 42, 12, 0.38);

  // 2. Soft dark river-crater impact wake pocket (64x32)
  const wake = document.createElement('canvas');
  wake.width = 64;
  wake.height = 32;
  const wctx = wake.getContext('2d');
  if (wctx) {
    wctx.save();
    wctx.scale(1, 0.5);
    const wg = wctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    wg.addColorStop(0, 'rgba(4, 20, 34, 0.55)');
    wg.addColorStop(0.6, 'rgba(4, 20, 34, 0.22)');
    wg.addColorStop(1, 'rgba(4, 20, 34, 0)');
    wctx.fillStyle = wg;
    wctx.beginPath();
    wctx.arc(32, 32, 30, 0, Math.PI * 2);
    wctx.fill();
    wctx.restore();
  }

  splashSpritesCache = { mist, wake };
  return splashSpritesCache;
}

function intersectWallAtY(
  pts: [number, number][],
  targetY: number
): { x: number; nextIdx: number } {
  for (let i = 1; i <= pts.length - 3; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    if (targetY <= y1 || i === pts.length - 3) {
      const dy = y1 - y0;
      const t = Math.abs(dy) > 1e-6 ? Math.max(0, Math.min(1, (targetY - y0) / dy)) : 0;
      return { x: x0 + (x1 - x0) * t, nextIdx: i + 1 };
    }
  }
  return { x: pts[1][0], nextIdx: 2 };
}

function drawWaterSurfaceAndReflections(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld,
  timeSec: number,
  canyon: CanyonGeometry
): void {
  const { width, height } = vp;
  const waterSy = vp.worldToScreenY(world.level.waterY);
  if (waterSy >= height) return;

  const { leftWallPts, rightWallPts, leftSlopeBottomX, rightSlopeBottomX, floorSy } = canyon;
  const leftHit = intersectWallAtY(leftWallPts, waterSy);
  const rightHit = intersectWallAtY(rightWallPts, waterSy);
  if (rightHit.x <= leftHit.x) return;

  // Precompute smooth wave crest polyline strictly between the cliff waterline intersections
  const xStart = leftHit.x - 2;
  const xEnd = rightHit.x + 2;
  const waveStep = 12;
  const wavePts: [number, number][] = [];
  for (let sx = xStart; sx < xEnd; sx += waveStep) {
    const wx = vp.screenToWorldX(sx);
    wavePts.push([
      sx,
      waterSy +
        Math.sin(wx * 1.15 + timeSec * 1.9) * 1.15 +
        Math.cos(wx * 2.5 - timeSec * 1.3) * 0.46,
    ]);
  }
  {
    const wxEnd = vp.screenToWorldX(xEnd);
    wavePts.push([
      xEnd,
      waterSy +
        Math.sin(wxEnd * 1.15 + timeSec * 1.9) * 1.15 +
        Math.cos(wxEnd * 2.5 - timeSec * 1.3) * 0.46,
    ]);
  }

  // Pre-bake static water layers masked strictly to the river's bounding box (ZERO per-frame ctx.clip)
  const backdropKind =
    world.level.id === 'harbor' || world.level.id === 'strait' ? 'harbor' : 'alpine';
  const backdrop = getBackdrop(backdropKind);
  const topY = Math.floor(waterSy - 4);
  const waterH = Math.max(1, Math.round(height - topY));
  const riverX = Math.max(0, Math.floor(Math.min(leftHit.x, leftSlopeBottomX) - 4));
  const riverRight = Math.min(Math.ceil(width), Math.ceil(Math.max(rightHit.x, rightSlopeBottomX) + 4));
  const riverW = Math.max(1, riverRight - riverX);

  if (typeof document !== 'undefined') {
    const key = `${riverX}:${riverW}x${waterH}|${world.level.id}|${Math.round(waterSy)}|${Math.round(floorSy)}|${Math.round(leftSlopeBottomX)}|${Math.round(rightSlopeBottomX)}|${backdrop ? 1 : 0}`;
    if (!waterBodyLayer) {
      waterBodyLayer = { canvas: document.createElement('canvas'), key: '' };
    }
    if (waterBodyLayer.key !== key) {
      if (waterBodyLayer.canvas.width !== riverW || waterBodyLayer.canvas.height !== waterH) {
        waterBodyLayer.canvas.width = riverW;
        waterBodyLayer.canvas.height = waterH;
      }
      const rctx = waterBodyLayer.canvas.getContext('2d');
      if (rctx) {
        rctx.setTransform(1, 0, 0, 1, 0, 0);
        rctx.clearRect(0, 0, riverW, waterH);

        // Clip gorge channel polygon ONCE during bake (not per frame!)
        rctx.save();
        rctx.beginPath();
        rctx.moveTo(leftHit.x - riverX - 2, waterSy - topY);
        rctx.lineTo(rightHit.x - riverX + 2, waterSy - topY);
        for (let i = rightHit.nextIdx; i <= rightWallPts.length - 2; i++) {
          rctx.lineTo(rightWallPts[i][0] - riverX + 2, rightWallPts[i][1] - topY);
        }
        for (let i = leftWallPts.length - 2; i >= leftHit.nextIdx; i--) {
          rctx.lineTo(leftWallPts[i][0] - riverX - 2, leftWallPts[i][1] - topY);
        }
        rctx.closePath();
        rctx.clip();

        // 1. Vertically flipped backdrop reflection
        if (backdrop && backdrop.naturalWidth > 0 && backdrop.naturalHeight > 0) {
          rctx.save();
          rctx.globalAlpha = 0.36;
          rctx.translate(0, waterH);
          rctx.scale(1, -1);
          rctx.drawImage(
            backdrop,
            0,
            backdrop.naturalHeight * 0.18,
            backdrop.naturalWidth,
            backdrop.naturalHeight * 0.58,
            -riverX,
            0,
            width,
            waterH
          );
          rctx.restore();
        }

        // 2. Translucent glacial turquoise-slate Fresnel depth gradient
        const waterGrad = rctx.createLinearGradient(0, 0, 0, waterH);
        waterGrad.addColorStop(0, 'rgba(22, 86, 118, 0.48)');
        waterGrad.addColorStop(0.35, 'rgba(10, 52, 80, 0.74)');
        waterGrad.addColorStop(0.75, 'rgba(6, 30, 50, 0.88)');
        waterGrad.addColorStop(1, 'rgba(4, 18, 32, 0.94)');
        rctx.fillStyle = waterGrad;
        rctx.fillRect(0, 0, riverW, waterH);

        // 3. Natural curved submerged riverbed contour & rounded boulders along gorge floor
        const floorLocalY = floorSy - topY;
        const lToe = leftSlopeBottomX - riverX;
        const rToe = rightSlopeBottomX - riverX;
        const bedGrad = rctx.createLinearGradient(0, floorLocalY - 10, 0, waterH);
        bedGrad.addColorStop(0, 'rgba(16, 28, 38, 0.0)');
        bedGrad.addColorStop(0.22, 'rgba(14, 24, 32, 0.58)');
        bedGrad.addColorStop(1, 'rgba(8, 15, 22, 0.88)');
        rctx.fillStyle = bedGrad;
        const midX = 0.5 * (lToe + rToe);
        rctx.beginPath();
        rctx.moveTo(lToe - 24, floorLocalY - 8);
        rctx.quadraticCurveTo(midX, floorLocalY + 18, rToe + 24, floorLocalY - 8);
        rctx.lineTo(rToe + 40, waterH);
        rctx.lineTo(lToe - 40, waterH);
        rctx.closePath();
        rctx.fill();

        rctx.fillStyle = 'rgba(42, 56, 68, 0.48)';
        for (let bx = leftSlopeBottomX + 8; bx < rightSlopeBottomX - 8; bx += 32) {
          const t = (bx - leftSlopeBottomX) / Math.max(1, rightSlopeBottomX - leftSlopeBottomX);
          const curveY = floorLocalY + Math.sin(t * Math.PI) * 6;
          const rad = 5 + ((Math.round(bx) * 13) % 8);
          rctx.beginPath();
          rctx.ellipse(bx - riverX, curveY + 2, rad * 1.45, rad * 0.6, 0, Math.PI, 0);
          rctx.fill();
        }

        // 4. Soft darkened water-contact shadows against both cliff toes
        const leftSh = rctx.createLinearGradient(lToe - 42, 0, lToe + 26, 0);
        leftSh.addColorStop(0, 'rgba(2, 8, 16, 0.52)');
        leftSh.addColorStop(1, 'rgba(2, 8, 16, 0)');
        rctx.fillStyle = leftSh;
        rctx.fillRect(lToe - 42, 0, 68, waterH);
        const rightSh = rctx.createLinearGradient(rToe + 42, 0, rToe - 26, 0);
        rightSh.addColorStop(0, 'rgba(2, 8, 16, 0.52)');
        rightSh.addColorStop(1, 'rgba(2, 8, 16, 0)');
        rctx.fillStyle = rightSh;
        rctx.fillRect(rToe - 26, 0, 68, waterH);

        rctx.restore();
      }
      waterBodyLayer.key = key;
    }
  }

  // Zero-clip per-frame blit of pre-masked river body
  if (waterBodyLayer) {
    ctx.drawImage(waterBodyLayer.canvas, riverX, topY, riverW, waterH);
  } else {
    const waterGrad = ctx.createLinearGradient(0, waterSy, 0, height);
    waterGrad.addColorStop(0, 'rgba(22, 86, 118, 0.48)');
    waterGrad.addColorStop(1, 'rgba(4, 18, 32, 0.94)');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(xStart, topY, xEnd - xStart, waterH);
  }

  // 12 drifting horizontal sunlight & sky ripple glints clamped inside cliff walls
  const innerMinX = Math.min(leftSlopeBottomX + 8, leftHit.x + 8);
  const innerMaxX = Math.max(rightSlopeBottomX - 8, rightHit.x - 8);
  const safeSpan = Math.max(40, innerMaxX - innerMinX);
  for (let i = 0; i < 12; i++) {
    const ry = waterSy + 6 + i * ((height - waterSy) / 13);
    const drift = Math.sin(timeSec * 1.2 + i * 1.9) * 18;
    const rawW = 28 + ((i * 53) % 86);
    const rx0 = Math.max(innerMinX, innerMinX + ((i * 113) % safeSpan) + drift - rawW * 0.5);
    const rx1 = Math.min(innerMaxX, rx0 + rawW);
    if (rx1 <= rx0 + 4) continue;
    const alpha = Math.max(0.03, 0.16 - i * 0.01);
    ctx.fillStyle =
      i < 4
        ? `rgba(254, 240, 200, ${alpha})`
        : i % 2 === 0
        ? `rgba(186, 230, 253, ${alpha * 0.65})`
        : `rgba(125, 211, 252, ${alpha * 0.45})`;
    ctx.fillRect(rx0, ry, rx1 - rx0, i < 4 ? 1.4 : 1.0);
  }

  // Shoreline whitewater foam patches where the river hits the cliff toes
  const foamShift = Math.sin(timeSec * 2.4) * 3;
  ctx.fillStyle = 'rgba(224, 242, 254, 0.34)';
  ctx.beginPath();
  ctx.ellipse(leftHit.x + 18 + foamShift * 0.4, waterSy + 2.5, 22, 3.6, 0, 0, Math.PI * 2);
  ctx.ellipse(rightHit.x - 18 - foamShift * 0.4, waterSy + 2.5, 22, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Animated foam rings around riverbed anchor piers touching water
  for (const a of world.anchorJoints) {
    if (a.y < world.level.waterY) {
      const ax = vp.worldToScreenX(a.x);
      const foamR = 18 + Math.sin(timeSec * 3.1 + a.x) * 4;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(ax, waterSy + 2, foamR, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Realistic soft volumetric river impact splashes (one-time pre-baked mist/wake sprites + fine droplets + broken ripples)
  const splashSprites = getSplashSprites();
  const splashHash = (s: number) => {
    const x = Math.sin(s * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };
  const clipLeftX = leftHit.x + 2;
  const clipRightX = rightHit.x - 2;

  for (const sp of world.splashes) {
    const age = sp.age;
    const t = Math.min(1, age / 2.0);
    if (t >= 1) continue;
    const sx = vp.worldToScreenX(sp.x);
    const sy = vp.worldToScreenY(sp.y);
    const sz = Math.max(10, sp.size * vp.scale);
    const seed = sp.x * 37.3 + sp.size * 19.1;

    // Layer 1: Dark impact wake pocket on waterline for grounding contrast
    if (splashSprites) {
      const wakeW = sz * (0.85 + t * 2.1);
      const wakeH = Math.max(6, sz * (0.18 + t * 0.14));
      const wakeAlpha = Math.pow(1 - t, 1.35) * 0.55;
      ctx.globalAlpha = wakeAlpha;
      ctx.drawImage(splashSprites.wake, sx - wakeW * 0.5, sy - wakeH * 0.2, wakeW, wakeH);
    }

    // Layer 2: Billowing volumetric mist plume (14 soft offscreen mist sprites, 0 -> 1.35 s)
    if (splashSprites && age < 1.35) {
      const gMist = sz * 2.45;
      for (let i = 0; i < 14; i++) {
        const r1 = splashHash(seed + i * 7.31);
        const r2 = splashHash(seed + i * 13.17);
        const r3 = splashHash(seed + i * 19.43);
        const puffDelay = r3 * 0.16;
        if (age < puffDelay) continue;
        const pa = age - puffDelay;
        const pLife = Math.min(1, pa / (1.2 - puffDelay * 0.5));
        if (pLife >= 1) continue;

        const ang = (r1 - 0.5) * 1.45; // organic upward fan
        const speed = sz * (1.05 + r2 * 1.45);
        const drag = 1.6;
        const effT = (1 - Math.exp(-drag * pa)) / drag;
        const px = Math.max(clipLeftX + 6, Math.min(clipRightX - 6, sx + Math.sin(ang) * speed * effT));
        const rawDy = Math.cos(ang) * speed * effT - 0.5 * gMist * pa * pa;
        const py = sy - Math.max(0, rawDy); // puffs settle on waterline, never below it
        const puffSize = sz * (0.28 + r3 * 0.28) * (0.75 + pLife * 1.05);
        const fadeIn = Math.min(1, pa / 0.08);
        const alpha = fadeIn * Math.pow(1 - pLife, 1.3) * (0.48 + r2 * 0.22);
        if (alpha <= 0.015) continue;

        ctx.globalAlpha = alpha;
        ctx.drawImage(
          splashSprites.mist,
          px - puffSize * 0.5,
          py - puffSize * 0.55,
          puffSize,
          puffSize
        );
      }
      ctx.globalAlpha = 1;
    }

    // Layer 3: Fine sparkling micro-droplets on gravity parabolas (0 -> 1.3 s)
    if (age < 1.3) {
      const pAlpha = Math.pow(1 - age / 1.3, 1.2) * 0.72;
      const grav = sz * 5.6;
      const drag = 0.75;
      const effT = (1 - Math.exp(-drag * age)) / drag;
      ctx.fillStyle = `rgba(240, 249, 255, ${pAlpha.toFixed(3)})`;
      for (let i = 0; i < 28; i++) {
        const r1 = splashHash(seed + 40 + i * 5.71);
        const r2 = splashHash(seed + 40 + i * 11.29);
        const r3 = splashHash(seed + 40 + i * 17.83);
        const ang = (r1 - 0.5) * 2.1;
        const speed = sz * (1.8 + r2 * 2.85);
        const px = sx + Math.sin(ang) * speed * effT;
        if (px <= clipLeftX || px >= clipRightX) continue;
        const dy = -(Math.cos(ang) * speed * age - 0.5 * grav * age * age);
        if (dy > 1) continue;
        const py = sy + dy;
        const dsz = r3 > 0.65 ? 1.8 : r3 > 0.25 ? 1.3 : 1.0;
        ctx.fillRect(px - dsz * 0.5, py - dsz * 0.5, dsz, dsz * 1.15);
      }
    }

    // Layer 4: Broken horizontal surface wave-crest shimmers + dissolving flat foam patches
    for (let ring = 0; ring < 3; ring++) {
      const delay = ring * 0.19;
      if (age < delay) continue;
      const rt = Math.min(1, (age - delay) / (2.0 - delay));
      const spread = sz * (0.26 + rt * (1.95 - ring * 0.28));
      const rAlpha = Math.pow(1 - rt, 1.55) * (0.46 - ring * 0.08);
      if (rAlpha <= 0.015) continue;
      const segW = Math.max(8, sz * (0.24 + rt * 0.34));
      const ry = sy + 1.5 + ring * 1.8 + rt * 2.8;
      ctx.fillStyle = `rgba(224, 242, 254, ${rAlpha.toFixed(3)})`;
      const lx = Math.max(clipLeftX, sx - spread - segW * 0.5);
      const lx1 = Math.min(clipRightX, sx - spread + segW * 0.5);
      if (lx1 > lx + 2) ctx.fillRect(lx, ry, lx1 - lx, 1.3);
      const rx = Math.max(clipLeftX, sx + spread - segW * 0.5);
      const rx1 = Math.min(clipRightX, sx + spread + segW * 0.5);
      if (rx1 > rx + 2) ctx.fillRect(rx, ry, rx1 - rx, 1.3);
    }

    if (splashSprites && age > 0.04) {
      const ft = (age - 0.04) / 1.96;
      const fAlpha = Math.pow(1 - ft, 1.4) * 0.42;
      ctx.globalAlpha = fAlpha;
      for (let i = 0; i < 4; i++) {
        const rf = splashHash(seed + 120 + i * 8.9);
        const side = i % 2 === 0 ? -1 : 1;
        const fx = Math.max(
          clipLeftX + 10,
          Math.min(clipRightX - 10, sx + side * sz * (0.08 + ft * (0.45 + rf * 0.5)))
        );
        const fw = sz * (0.42 + ft * 0.55 + rf * 0.2);
        const fh = Math.max(5, sz * (0.12 + rf * 0.06));
        ctx.drawImage(splashSprites.mist, fx - fw * 0.5, sy - fh * 0.35 + 2, fw, fh);
      }
      ctx.globalAlpha = 1;
    }
  }
  ctx.globalAlpha = 1;

  // Delicate translucent surface meniscus edge
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.36)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(wavePts[0][0], wavePts[0][1]);
  for (let i = 1; i < wavePts.length; i++) {
    ctx.lineTo(wavePts[i][0], wavePts[i][1]);
  }
  ctx.stroke();
}

const backdropCache: Record<'alpine' | 'harbor', { img: HTMLImageElement; ready: boolean } | undefined> = {
  alpine: undefined,
  harbor: undefined,
};

function getBackdrop(kind: 'alpine' | 'harbor'): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let entry = backdropCache[kind];
  if (!entry) {
    const img = new Image();
    entry = { img, ready: false };
    img.onload = () => {
      entry!.ready = true;
    };
    img.src = `${import.meta.env.BASE_URL}backgrounds/${kind}-backdrop.jpg`;
    backdropCache[kind] = entry;
  }
  return entry.ready ? entry.img : null;
}

function drawBackgroundAndCanyon(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld,
  _timeSec: number,
  canyon: CanyonGeometry
): void {
  const { width, height } = vp;
  const halfSpan = world.level.span * 0.5;
  const { leftWallPts, rightWallPts, leftSlopeBottomX, rightSlopeBottomX, floorSy, roadSy, leftEdge, rightEdge } = canyon;

  // 1. Crisp late-afternoon sky fallback gradient (dark below road so frame 1 never flashes grey)
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#0b2140');
  sky.addColorStop(0.28, '#1b4675');
  sky.addColorStop(0.55, '#4f7fa3');
  sky.addColorStop(0.72, '#1d3242');
  sky.addColorStop(1, '#0c1a28');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Photorealistic wide-angle mountain & cloud backdrop photograph spanning full height
  const COASTAL_LEVEL_IDS = new Set([
    'harbor',
    'strait',
    'shipyard',
    'fjord',
    'bay-arch',
    'wind-strait',
    'steel-delta',
    'golden-channel',
    'apex-finale',
  ]);
  const isCoastalEndless =
    world.level.id.startsWith('endless-') &&
    Number(world.level.id.slice('endless-'.length)) % 2 === 0;
  const backdropKind =
    COASTAL_LEVEL_IDS.has(world.level.id) || isCoastalEndless ? 'harbor' : 'alpine';
  const backdrop = getBackdrop(backdropKind);
  if (backdrop && backdrop.naturalWidth > 0 && backdrop.naturalHeight > 0) {
    const drawH = height;
    const drawW = width;
    const imgAspect = backdrop.naturalWidth / backdrop.naturalHeight;
    const boxAspect = drawW / drawH;
    let sx = 0;
    let sy = 0;
    let sw = backdrop.naturalWidth;
    let sh = backdrop.naturalHeight;
    if (boxAspect > imgAspect) {
      sh = backdrop.naturalWidth / boxAspect;
      sy = (backdrop.naturalHeight - sh) * 0.5;
    } else {
      sw = backdrop.naturalHeight * boxAspect;
      sx = (backdrop.naturalWidth - sw) * 0.5;
    }
    ctx.drawImage(backdrop, sx, sy, sw, sh, 0, 0, drawW, drawH);

    // Subtle atmospheric veil for crisp foreground bridge & stress heatmap readability
    const veil = ctx.createLinearGradient(0, 0, 0, drawH);
    veil.addColorStop(0, 'rgba(10, 24, 44, 0.14)');
    veil.addColorStop(0.62, 'rgba(16, 36, 62, 0.10)');
    veil.addColorStop(1, 'rgba(8, 20, 32, 0.42)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, drawW, drawH);
  }

  // Subtle dark canyon-depth atmospheric gradient receding naturally down to the river
  const mist = ctx.createLinearGradient(0, roadSy - 10, 0, vp.worldToScreenY(world.level.waterY) + 12);
  mist.addColorStop(0, 'rgba(14, 30, 44, 0)');
  mist.addColorStop(1, 'rgba(12, 30, 46, 0.34)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, roadSy - 10, width, height - (roadSy - 10));

  // Metric CAD grid visible ONLY in Build Mode so Test Mode looks photographic
  if (world.mode === 'build') {
    const minWX = Math.floor(vp.screenToWorldX(0)) - 1;
    const maxWX = Math.ceil(vp.screenToWorldX(width)) + 1;
    const minWY = Math.floor(vp.screenToWorldY(height)) - 1;
    const maxWY = Math.ceil(vp.screenToWorldY(0)) + 1;
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = minWX; x <= maxWX; x++) {
      const sx = vp.worldToScreenX(x);
      ctx.moveTo(sx, 0); ctx.lineTo(sx, height);
    }
    for (let y = minWY; y <= maxWY; y++) {
      const sy = vp.worldToScreenY(y);
      ctx.moveTo(0, sy); ctx.lineTo(width, sy);
    }
    ctx.stroke();
  }

  // 3. Photorealistic alpine conifer groves (softer misty back row + crisp foreground row)
  const treeScale = Math.max(30, vp.scale * 2.15);
  for (let i = 0; i < 9; i++) {
    const lxBg = leftEdge - 24 - i * 38;
    if (lxBg > -50) {
      drawRealisticPine(
        ctx,
        lxBg,
        roadSy + 1,
        treeScale * (0.64 + ((i * 17) % 8) * 0.045),
        i % 2 === 0 ? 1 : 2,
        i % 3 === 0,
        0.78,
        'rgba(24, 46, 56, 0.34)',
        '#1e3e38'
      );
    }
    const rxBg = rightEdge + 28 + i * 40;
    if (rxBg < width + 50) {
      drawRealisticPine(
        ctx,
        rxBg,
        roadSy + 1,
        treeScale * (0.66 + ((i * 23) % 8) * 0.045),
        i % 2 === 0 ? 2 : 1,
        i % 2 === 1,
        0.78,
        'rgba(24, 46, 56, 0.34)',
        '#1d3c36'
      );
    }
  }
  for (let i = 0; i < 6; i++) {
    const lx = leftEdge - 46 - i * 56;
    if (lx > -60) {
      drawRealisticPine(
        ctx,
        lx,
        roadSy + 3,
        treeScale * (0.86 + ((i * 29) % 9) * 0.055),
        i % 2 === 0 ? 2 : 1,
        i % 2 === 1,
        1.0,
        'rgba(18, 28, 22, 0.14)',
        '#1b4730'
      );
    }
    const rx = rightEdge + 48 + i * 58;
    if (rx < width + 60) {
      drawRealisticPine(
        ctx,
        rx,
        roadSy + 3,
        treeScale * (0.88 + ((i * 19) % 9) * 0.052),
        i % 2 === 0 ? 1 : 2,
        i % 3 === 1,
        1.0,
        'rgba(18, 28, 22, 0.14)',
        '#1f4f34'
      );
    }
  }

  // 4. Natural curved dark canyon bedrock floor strictly between left & right cliff bases
  const midGorgeX = 0.5 * (leftSlopeBottomX + rightSlopeBottomX);
  ctx.fillStyle = '#141c24';
  ctx.beginPath();
  ctx.moveTo(leftSlopeBottomX - 30, floorSy - 4);
  ctx.quadraticCurveTo(midGorgeX, floorSy + 18, rightSlopeBottomX + 30, floorSy - 4);
  ctx.lineTo(rightSlopeBottomX + 55, height);
  ctx.lineTo(leftSlopeBottomX - 55, height);
  ctx.closePath();
  ctx.fill();

  // Stratified jagged rocky canyon cliffs (left & right) extending solidly to viewport bottom
  drawStratifiedCliff(ctx, leftWallPts, 'left', vp, world);
  drawStratifiedCliff(ctx, rightWallPts, 'right', vp, world);

  // 5. Lush Alpine grass meadow cap & irregular overhanging grass tufts along both banks
  ctx.fillStyle = '#326836';
  for (const [gx0, gx1] of [[0, leftEdge - 4], [rightEdge + 4, width]] as [number, number][]) {
    if (gx1 <= gx0) continue;
    ctx.beginPath();
    ctx.moveTo(gx0, roadSy + 12);
    ctx.lineTo(gx0, roadSy + 1);
    ctx.lineTo(gx1, roadSy + 1);
    for (let x = gx1; x >= gx0; x -= 12) {
      const tuft = Math.sin(x * 0.21) * 3 + Math.cos(x * 0.47) * 2;
      ctx.lineTo(x, roadSy + 8 + tuft);
    }
    ctx.closePath();
    ctx.fill();
  }

  // 6. Realistic paved approach roads, concrete abutments & highway guardrails
  drawApproachRoad(ctx, vp, world, 0, leftEdge, 'left');
  drawApproachRoad(ctx, vp, world, rightEdge, width, 'right');

  // Checkered finish flag banner on right approach (clears both inland bank anchors)
  const finSx = vp.worldToScreenX(halfSpan + 6.2);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(finSx, roadSy);
  ctx.lineTo(finSx, roadSy - 34);
  ctx.stroke();
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.moveTo(finSx, roadSy - 34);
  ctx.lineTo(finSx + 19, roadSy - 27);
  ctx.lineTo(finSx, roadSy - 20);
  ctx.closePath();
  ctx.fill();
  ctx.font = '700 9px ui-monospace, Menlo, monospace';
  ctx.fillStyle = 'rgba(209, 250, 229, 0.9)';
  ctx.textAlign = 'center';
  ctx.fillText('FINISH', finSx + 4, roadSy - 40);

  // Subtle span dimension label underneath bridge (in Build Mode)
  if (world.mode === 'build') {
    const dimSy = vp.worldToScreenY(-world.deckThickness) + 18;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.font = '600 10px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`SPAN ${world.level.span.toFixed(0)} m`, vp.worldToScreenX(0), dimSy);
  }

  // Note: river water is drawn AFTER members/deck so submerged piers show cleanly underneath!
}

function drawBuildGridAndStations(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld,
  opts: BridgeRenderOptions
): void {
  if (world.mode !== 'build') return;

  // Faint snap dots every 1m in buildable sky, canyon, and inland banks
  const halfSpan = world.level.span * 0.5;
  ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
  for (let x = -(halfSpan + 5); x <= halfSpan + 5; x += 1) {
    for (let y = -Math.floor(world.level.canyonDepth - 0.5); y <= 7; y += 1) {
      if (Math.abs(y) < 0.2) continue;
      if (Math.abs(x) > halfSpan && y < 0) continue;
      ctx.beginPath();
      ctx.arc(vp.worldToScreenX(x), vp.worldToScreenY(y), 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Deck attachment station rings
  for (const st of [...world.topStations, ...world.botStations]) {
    const sx = vp.worldToScreenX(st.x);
    const sy = vp.worldToScreenY(st.y);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Hovered snap highlight & active drag-to-build member preview
  if (opts.pointerOverCanvas && opts.pointerWorld && opts.activeTool !== 'erase') {
    const snapEnd = world.snapPoint(opts.pointerWorld.x, opts.pointerWorld.y);
    const ex = vp.worldToScreenX(snapEnd.x);
    const ey = vp.worldToScreenY(snapEnd.y);

    if (opts.dragStart) {
      const snapStart = world.snapPoint(opts.dragStart.x, opts.dragStart.y);
      const sx = vp.worldToScreenX(snapStart.x);
      const sy = vp.worldToScreenY(snapStart.y);
      const check = world.validateMember(snapStart.x, snapStart.y, snapEnd.x, snapEnd.y, opts.activeTool);
      const mat = MEMBER_MATERIALS[opts.activeTool];

      ctx.save();
      ctx.strokeStyle = check.valid ? '#34d399' : '#fb7185';
      ctx.lineWidth = Math.max(3, mat.thicknessPx);
      ctx.setLineDash(mat.tensionOnly ? [5, 5] : [8, 4]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      // Start & end rings
      ctx.fillStyle = check.valid ? '#34d399' : '#fb7185';
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.arc(ex, ey, 5, 0, Math.PI * 2);
      ctx.fill();

      // Label badge
      const label = check.valid
        ? `${mat.shortName} · ${check.length.toFixed(1)} m · $${check.cost}`
        : `${check.reason} (${check.length.toFixed(1)} m)`;
      const mx = 0.5 * (sx + ex);
      const my = 0.5 * (sy + ey) - 18;
      ctx.font = '600 10.5px ui-monospace, Menlo, monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(8, 14, 28, 0.9)';
      ctx.beginPath();
      ctx.roundRect(mx - tw / 2 - 6, my - 9, tw + 12, 18, 5);
      ctx.fill();
      ctx.strokeStyle = check.valid ? 'rgba(52, 211, 153, 0.55)' : 'rgba(251, 113, 133, 0.65)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = check.valid ? '#6ee7b7' : '#fda4af';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my);
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ex, ey, 7.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawDeckGhostOutline(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld
): void {
  const halfSpan = world.level.span * 0.5;
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.setLineDash([5, 5]);
  ctx.lineWidth = 1.25;
  ctx.strokeRect(
    vp.worldToScreenX(-halfSpan),
    vp.worldToScreenY(0),
    world.level.span * vp.scale,
    world.deckThickness * vp.scale
  );
  ctx.setLineDash([]);
  ctx.restore();
}

function drawTollPopups(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld
): void {
  if (world.tollPopups.length === 0) return;
  ctx.save();
  ctx.font = '800 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const tp of world.tollPopups) {
    const t = Math.min(1, tp.age / 1.6);
    const alpha = Math.pow(1 - t, 1.35);
    const sx = vp.worldToScreenX(tp.x);
    const sy = vp.worldToScreenY(tp.y) - t * 44;
    const tw = ctx.measureText(tp.label).width;
    const pw = tw + 16;
    const ph = 24;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(6, 28, 22, 0.92)';
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(sx - pw * 0.5, sy - ph * 0.5, pw, ph, 999);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6ee7b7';
    ctx.fillText(tp.label, sx, sy + 0.5);
  }
  ctx.restore();
}

function drawBridgeDebris(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld
): void {
  if (world.debris.length === 0) return;
  const s = vp.scale;
  for (const d of world.debris) {
    const t = d.age / d.maxAge;
    const alpha = Math.max(0, 1 - t * t);
    const sx = vp.worldToScreenX(d.x);
    const sy = vp.worldToScreenY(d.y);

    if (d.kind === 'dust') {
      ctx.fillStyle = `rgba(203, 213, 225, ${(alpha * 0.32).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(3, d.w * s), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    const w = Math.max(3, d.w * s);
    const h = Math.max(2, d.h * s);
    ctx.save();
    ctx.globalAlpha = Math.max(0.15, alpha);
    ctx.translate(sx, sy);
    ctx.rotate(-d.angle);
    if (d.kind === 'timber') {
      ctx.fillStyle = '#a8672e';
      ctx.strokeStyle = '#2b1406';
      ctx.lineWidth = 1.0;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    } else if (d.kind === 'masonry') {
      ctx.fillStyle = '#a8a29e';
      ctx.strokeStyle = '#44403c';
      ctx.lineWidth = 1.1;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    } else if (d.kind === 'concrete') {
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, -h * 0.35);
      ctx.lineTo(w * 0.15, -h * 0.55);
      ctx.lineTo(w * 0.52, -h * 0.1);
      ctx.lineTo(w * 0.3, h * 0.52);
      ctx.lineTo(-w * 0.42, h * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (d.kind === 'composite') {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h * 0.46);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-w * 0.5, -h * 0.04, w, h * 0.54);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    } else if (d.kind === 'corten') {
      ctx.fillStyle = '#374670';
      ctx.strokeStyle = '#a5b4fc';
      ctx.lineWidth = 0.85;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    } else if (d.kind === 'steel') {
      ctx.fillStyle = '#64748b';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 0.8;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    } else {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, 0);
      ctx.lineTo(w * 0.5, 0);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawDeckMesh(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld,
  opts: BridgeRenderOptions
): void {
  const { originX, originY, scale } = vp;
  const pos = world.pos;
  const el = world.deckElements;
  const mat = world.deckMaterial;
  const yieldPulse = 0.5 + 0.5 * Math.sin(opts.timeSec * 9.0);
  const isFine = world.numDeckElems > 180;

  const concretePat = getPattern(ctx, 'concrete', `${import.meta.env.BASE_URL}textures/concrete.jpg`, 0.34);
  const woodPat = getWoodPattern(ctx);

  // Batch 1: Fill entire unbroken deck body with authentic material base (timber/concrete/steel)
  ctx.beginPath();
  for (let col = 0; col < world.nx; col++) {
    if (world.columnCollapsed[col]) continue;
    const eBot = col * world.ny;
    const eTop = eBot + world.ny - 1;
    const b0 = el[eBot * 4];
    const b1 = el[eBot * 4 + 1];
    const t2 = el[eTop * 4 + 2];
    const t3 = el[eTop * 4 + 3];
    ctx.moveTo(originX + pos[b0 * 2] * scale, originY - pos[b0 * 2 + 1] * scale);
    ctx.lineTo(originX + pos[b1 * 2] * scale, originY - pos[b1 * 2 + 1] * scale);
    ctx.lineTo(originX + pos[t2 * 2] * scale, originY - pos[t2 * 2 + 1] * scale);
    ctx.lineTo(originX + pos[t3 * 2] * scale, originY - pos[t3 * 2 + 1] * scale);
    ctx.closePath();
  }
  if (mat.id === 'timber') {
    ctx.fillStyle = woodPat ?? '#a8672e';
  } else if (mat.id === 'concrete') {
    ctx.fillStyle = concretePat ?? '#94a3b8';
  } else if (mat.id === 'composite') {
    ctx.fillStyle = concretePat ?? '#94a3b8';
  } else {
    ctx.fillStyle = '#334155';
  }
  ctx.fill();

  // Authentic two-tier Composite Deck cross-section: concrete slab on top 45%, steel plate girder on bottom 55%
  if (mat.id === 'composite') {
    ctx.beginPath();
    for (let col = 0; col < world.nx; col++) {
      if (world.columnCollapsed[col]) continue;
      const eBot = col * world.ny;
      const eTop = eBot + world.ny - 1;
      const b0 = el[eBot * 4];
      const b1 = el[eBot * 4 + 1];
      const t2 = el[eTop * 4 + 2];
      const t3 = el[eTop * 4 + 3];
      const x0b = pos[b0 * 2], y0b = pos[b0 * 2 + 1];
      const x1b = pos[b1 * 2], y1b = pos[b1 * 2 + 1];
      const x0m = x0b + (pos[t3 * 2] - x0b) * 0.56;
      const y0m = y0b + (pos[t3 * 2 + 1] - y0b) * 0.56;
      const x1m = x1b + (pos[t2 * 2] - x1b) * 0.56;
      const y1m = y1b + (pos[t2 * 2 + 1] - y1b) * 0.56;
      ctx.moveTo(originX + x0b * scale, originY - y0b * scale);
      ctx.lineTo(originX + x1b * scale, originY - y1b * scale);
      ctx.lineTo(originX + x1m * scale, originY - y1m * scale);
      ctx.lineTo(originX + x0m * scale, originY - y0m * scale);
      ctx.closePath();
    }
    ctx.fillStyle = '#1e293b';
    ctx.fill();

    // Silver shear-stud bond seam between concrete deck & steel girder
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.72)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    let seamDown = false;
    for (let col = 0; col < world.nx; col++) {
      if (world.columnCollapsed[col]) {
        seamDown = false;
        continue;
      }
      const eBot = col * world.ny;
      const eTop = eBot + world.ny - 1;
      const b0 = el[eBot * 4];
      const b1 = el[eBot * 4 + 1];
      const t2 = el[eTop * 4 + 2];
      const t3 = el[eTop * 4 + 3];
      const x0m = pos[b0 * 2] + (pos[t3 * 2] - pos[b0 * 2]) * 0.56;
      const y0m = pos[b0 * 2 + 1] + (pos[t3 * 2 + 1] - pos[b0 * 2 + 1]) * 0.56;
      const x1m = pos[b1 * 2] + (pos[t2 * 2] - pos[b1 * 2]) * 0.56;
      const y1m = pos[b1 * 2 + 1] + (pos[t2 * 2 + 1] - pos[b1 * 2 + 1]) * 0.56;
      if (!seamDown) {
        ctx.moveTo(originX + x0m * scale, originY - y0m * scale);
        seamDown = true;
      }
      ctx.lineTo(originX + x1m * scale, originY - y1m * scale);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (world.mode === 'build') {
    // Fast row-batched bevel shading (top lit lip, recessed soffit)
    ctx.beginPath();
    for (let col = 0; col < world.nx; col++) {
      if (world.columnCollapsed[col]) continue;
      const eTop = col * world.ny + world.ny - 1;
      const i0 = el[eTop * 4], i1 = el[eTop * 4 + 1], i2 = el[eTop * 4 + 2], i3 = el[eTop * 4 + 3];
      ctx.moveTo(originX + pos[i0 * 2] * scale, originY - pos[i0 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i1 * 2] * scale, originY - pos[i1 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i2 * 2] * scale, originY - pos[i2 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i3 * 2] * scale, originY - pos[i3 * 2 + 1] * scale);
      ctx.closePath();
    }
    ctx.fillStyle = mat.id === 'timber' ? 'rgba(255, 224, 175, 0.24)' : 'rgba(226, 232, 240, 0.22)';
    ctx.fill();

    ctx.beginPath();
    for (let col = 0; col < world.nx; col++) {
      if (world.columnCollapsed[col]) continue;
      const eBot = col * world.ny;
      const i0 = el[eBot * 4], i1 = el[eBot * 4 + 1], i2 = el[eBot * 4 + 2], i3 = el[eBot * 4 + 3];
      ctx.moveTo(originX + pos[i0 * 2] * scale, originY - pos[i0 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i1 * 2] * scale, originY - pos[i1 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i2 * 2] * scale, originY - pos[i2 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i3 * 2] * scale, originY - pos[i3 * 2 + 1] * scale);
      ctx.closePath();
    }
    ctx.fillStyle = mat.id === 'timber' ? 'rgba(42, 18, 4, 0.45)' : 'rgba(15, 23, 42, 0.42)';
    ctx.fill();
  } else {
    // Test Mode: stress-scaled translucent FEA overlay (material texture shows underneath!)
    for (let e = 0; e < world.numDeckElems; e++) {
      if (world.deckElemBroken[e]) continue;
      const f = world.deckElemFields[e];

      let norm: number;
      if (opts.vizMode === 'strain') {
        const ref = opts.colorScaleMode === 'yield' ? Math.max(0.008, (mat.yieldStress / mat.youngsModulus) * 0.9) : ABS_STRAIN_SCALE;
        norm = f.strainMag / ref;
      } else if (opts.vizMode === 'tensionCompression') {
        const ref = opts.colorScaleMode === 'yield' ? mat.displayStressScale : ABS_STRESS_SCALE;
        norm = f.signedStress / ref;
      } else {
        const ref = opts.colorScaleMode === 'yield' ? mat.displayStressScale : ABS_STRESS_SCALE;
        norm = f.vonMises / ref;
      }

      if (opts.vizMode === 'tensionCompression' ? Math.abs(norm) <= 0.07 : norm <= 0.07) continue;

      const i0 = el[e * 4];
      const i1 = el[e * 4 + 1];
      const i2 = el[e * 4 + 2];
      const i3 = el[e * 4 + 3];
      ctx.fillStyle = sampleStressOverlay(opts.vizMode, norm);
      ctx.beginPath();
      ctx.moveTo(originX + pos[i0 * 2] * scale, originY - pos[i0 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i1 * 2] * scale, originY - pos[i1 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i2 * 2] * scale, originY - pos[i2 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i3 * 2] * scale, originY - pos[i3 * 2 + 1] * scale);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Batched single-path wireframe stroke across all unbroken deck quads
  if (opts.showMesh) {
    ctx.strokeStyle = isFine ? 'rgba(15, 23, 42, 0.22)' : 'rgba(15, 23, 42, 0.32)';
    ctx.lineWidth = isFine ? 0.5 : 0.75;
    ctx.beginPath();
    for (let e = 0; e < world.numDeckElems; e++) {
      if (world.deckElemBroken[e]) continue;
      const i0 = el[e * 4];
      const i1 = el[e * 4 + 1];
      const i2 = el[e * 4 + 2];
      const i3 = el[e * 4 + 3];
      ctx.moveTo(originX + pos[i0 * 2] * scale, originY - pos[i0 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i1 * 2] * scale, originY - pos[i1 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i2 * 2] * scale, originY - pos[i2 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i3 * 2] * scale, originY - pos[i3 * 2 + 1] * scale);
      ctx.closePath();
    }
    ctx.stroke();
  }

  // Batched amber/crimson high-stress & pulsing yield highlights in Test Mode
  if (world.mode === 'test') {
    let anyHigh = false;
    ctx.beginPath();
    for (let e = 0; e < world.numDeckElems; e++) {
      if (world.deckElemBroken[e]) continue;
      const util = world.deckElemFields[e].utilization;
      if (util < 0.58 || util >= 0.85) continue;
      anyHigh = true;
      const i0 = el[e * 4];
      const i1 = el[e * 4 + 1];
      const i2 = el[e * 4 + 2];
      const i3 = el[e * 4 + 3];
      ctx.moveTo(originX + pos[i0 * 2] * scale, originY - pos[i0 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i1 * 2] * scale, originY - pos[i1 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i2 * 2] * scale, originY - pos[i2 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i3 * 2] * scale, originY - pos[i3 * 2 + 1] * scale);
      ctx.closePath();
    }
    if (anyHigh) {
      ctx.strokeStyle = 'rgba(255, 130, 32, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    let anyYield = false;
    ctx.beginPath();
    for (let e = 0; e < world.numDeckElems; e++) {
      if (world.deckElemBroken[e]) continue;
      if (world.deckElemFields[e].utilization < 0.85) continue;
      anyYield = true;
      const i0 = el[e * 4];
      const i1 = el[e * 4 + 1];
      const i2 = el[e * 4 + 2];
      const i3 = el[e * 4 + 3];
      ctx.moveTo(originX + pos[i0 * 2] * scale, originY - pos[i0 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i1 * 2] * scale, originY - pos[i1 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i2 * 2] * scale, originY - pos[i2 * 2 + 1] * scale);
      ctx.lineTo(originX + pos[i3 * 2] * scale, originY - pos[i3 * 2 + 1] * scale);
      ctx.closePath();
    }
    if (anyYield) {
      ctx.strokeStyle = `rgba(255, 24, 64, ${0.58 + 0.42 * yieldPulse})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
  }

  // Batched authentic deck-material structural details in BOTH Build & Test modes
  if (mat.id === 'steel' || mat.id === 'composite') {
    ctx.strokeStyle = mat.id === 'composite' ? 'rgba(148, 163, 184, 0.52)' : 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 1.4;
    const step = Math.max(3, Math.round(world.nx / 12));
    ctx.beginPath();
    for (let col = step; col < world.nx; col += step) {
      if (world.columnCollapsed[col] || world.columnCollapsed[col - 1]) continue;
      const nt = world.deckNodeIndex(col, world.ny);
      const nb = world.deckNodeIndex(col, 0);
      const topFrac = mat.id === 'composite' ? 0.56 : 1.0;
      const tx = pos[nb * 2] + (pos[nt * 2] - pos[nb * 2]) * topFrac;
      const ty = pos[nb * 2 + 1] + (pos[nt * 2 + 1] - pos[nb * 2 + 1]) * topFrac;
      ctx.moveTo(originX + tx * scale, originY - ty * scale);
      ctx.lineTo(originX + pos[nb * 2] * scale, originY - pos[nb * 2 + 1] * scale);
    }
    ctx.stroke();
  } else if (mat.id === 'timber') {
    ctx.strokeStyle = 'rgba(54, 24, 6, 0.48)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let col = 2; col < world.nx; col += 2) {
      if (world.columnCollapsed[col] || world.columnCollapsed[col - 1]) continue;
      const nt = world.deckNodeIndex(col, world.ny);
      const nb = world.deckNodeIndex(col, 0);
      ctx.moveTo(originX + pos[nt * 2] * scale, originY - pos[nt * 2 + 1] * scale);
      ctx.lineTo(originX + pos[nb * 2] * scale, originY - pos[nb * 2 + 1] * scale);
    }
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.44)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let col = 6; col < world.nx; col += 6) {
      if (world.columnCollapsed[col] || world.columnCollapsed[col - 1]) continue;
      const nt = world.deckNodeIndex(col, world.ny);
      const nb = world.deckNodeIndex(col, 0);
      ctx.moveTo(originX + pos[nt * 2] * scale, originY - pos[nt * 2 + 1] * scale);
      ctx.lineTo(originX + pos[nb * 2] * scale, originY - pos[nb * 2 + 1] * scale);
    }
    ctx.stroke();
  }

  // Principal stress crosses on deck in test mode
  if (opts.showStressTicks && world.mode === 'test') {
    const scaleRef = mat.displayStressScale;
    const step = isFine ? 2 : 1;
    ctx.lineWidth = 1.3;
    for (let col = 0; col < world.nx; col += step) {
      for (let row = 0; row < world.ny; row += step) {
        const e = col * world.ny + row;
        if (world.deckElemBroken[e]) continue;
        const f = world.deckElemFields[e];
        if (f.vonMises < scaleRef * 0.08) continue;
        const cx = vp.worldToScreenX(f.centroidX);
        const cy = vp.worldToScreenY(f.centroidY);
        const ang = -f.principalAngle;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const l1 = Math.min(8, Math.max(2, (Math.abs(f.sigma1) / scaleRef) * 8));
        ctx.strokeStyle = f.sigma1 >= 0 ? 'rgba(255, 90, 95, 0.9)' : 'rgba(56, 189, 248, 0.9)';
        ctx.beginPath();
        ctx.moveTo(cx - c * l1, cy - s * l1);
        ctx.lineTo(cx + c * l1, cy + s * l1);
        ctx.stroke();
      }
    }
  }

  // Lightweight metallic bridge railing posts & top handrail above unbroken deck columns
  const railH = Math.max(7, 0.34 * vp.scale);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.58)';
  ctx.lineWidth = 1.1;
  const postStep = Math.max(2, Math.round(world.nx / 20));
  ctx.beginPath();
  for (let col = 0; col <= world.nx; col += postStep) {
    if (col < world.nx && world.columnCollapsed[col]) continue;
    if (col > 0 && world.columnCollapsed[col - 1]) continue;
    const nt = world.deckNodeIndex(col, world.ny);
    const sx = vp.worldToScreenX(pos[nt * 2]);
    const sy = vp.worldToScreenY(pos[nt * 2 + 1]);
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, sy - railH);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let railDown = false;
  for (let col = 0; col < world.nx; col++) {
    if (world.columnCollapsed[col]) {
      railDown = false;
      continue;
    }
    const nl = world.deckNodeIndex(col, world.ny);
    const nr = world.deckNodeIndex(col + 1, world.ny);
    const x0 = vp.worldToScreenX(pos[nl * 2]);
    const y0 = vp.worldToScreenY(pos[nl * 2 + 1]) - railH;
    const x1 = vp.worldToScreenX(pos[nr * 2]);
    const y1 = vp.worldToScreenY(pos[nr * 2 + 1]) - railH;
    if (!railDown) {
      ctx.moveTo(x0, y0);
      railDown = true;
    }
    ctx.lineTo(x1, y1);
  }
  ctx.stroke();

  // Sleek dark asphalt wearing course & crisp white road edge stripe on unbroken deck columns
  ctx.strokeStyle = '#1e242b';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  let penDown = false;
  for (let col = 0; col < world.nx; col++) {
    if (world.columnCollapsed[col]) {
      penDown = false;
      continue;
    }
    const nl = world.deckNodeIndex(col, world.ny);
    const nr = world.deckNodeIndex(col + 1, world.ny);
    const x0 = vp.worldToScreenX(pos[nl * 2]);
    const y0 = vp.worldToScreenY(pos[nl * 2 + 1]) + 0.8;
    const x1 = vp.worldToScreenX(pos[nr * 2]);
    const y1 = vp.worldToScreenY(pos[nr * 2 + 1]) + 0.8;
    if (!penDown) {
      ctx.moveTo(x0, y0);
      penDown = true;
    }
    ctx.lineTo(x1, y1);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(241, 245, 249, 0.86)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  penDown = false;
  for (let col = 0; col < world.nx; col++) {
    if (world.columnCollapsed[col]) {
      penDown = false;
      continue;
    }
    const nl = world.deckNodeIndex(col, world.ny);
    const nr = world.deckNodeIndex(col + 1, world.ny);
    const x0 = vp.worldToScreenX(pos[nl * 2]);
    const y0 = vp.worldToScreenY(pos[nl * 2 + 1]);
    const x1 = vp.worldToScreenX(pos[nr * 2]);
    const y1 = vp.worldToScreenY(pos[nr * 2 + 1]);
    if (!penDown) {
      ctx.moveTo(x0, y0);
      penDown = true;
    }
    ctx.lineTo(x1, y1);
  }
  ctx.stroke();

  // Crisp bottom soffit flange edge
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  penDown = false;
  for (let col = 0; col < world.nx; col++) {
    if (world.columnCollapsed[col]) {
      penDown = false;
      continue;
    }
    const nl = world.deckNodeIndex(col, 0);
    const nr = world.deckNodeIndex(col + 1, 0);
    const x0 = vp.worldToScreenX(pos[nl * 2]);
    const y0 = vp.worldToScreenY(pos[nl * 2 + 1]);
    const x1 = vp.worldToScreenX(pos[nr * 2]);
    const y1 = vp.worldToScreenY(pos[nr * 2 + 1]);
    if (!penDown) {
      ctx.moveTo(x0, y0);
      penDown = true;
    }
    ctx.lineTo(x1, y1);
  }
  ctx.stroke();

  // Jagged broken-edge fracture caps at exposed collapsed deck boundaries
  if (world.mode === 'test') {
    ctx.strokeStyle = mat.id === 'timber' ? '#3b1c08' : '#0f172a';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    const drawJaggedEdge = (edgeCol: number, dir: -1 | 1) => {
      const nt = world.deckNodeIndex(edgeCol, world.ny);
      const nb = world.deckNodeIndex(edgeCol, 0);
      const tx = originX + pos[nt * 2] * scale;
      const ty = originY - pos[nt * 2 + 1] * scale;
      const bx = originX + pos[nb * 2] * scale;
      const by = originY - pos[nb * 2 + 1] * scale;
      const dx = bx - tx;
      const dy = by - ty;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * dir;
      const ny = (dx / len) * dir;
      ctx.moveTo(tx, ty);
      for (let k = 1; k <= 3; k++) {
        const f = k / 4;
        const amp = k % 2 === 1 ? 4.5 : -2.5;
        ctx.lineTo(tx + dx * f + nx * amp, ty + dy * f + ny * amp);
      }
      ctx.lineTo(bx, by);
    };
    for (let col = 0; col < world.nx; col++) {
      if (world.columnCollapsed[col]) continue;
      if (col > 0 && world.columnCollapsed[col - 1]) drawJaggedEdge(col, -1);
      if (col < world.nx - 1 && world.columnCollapsed[col + 1]) drawJaggedEdge(col + 1, 1);
    }
    ctx.stroke();
  }
}

function drawMembersAndJoints(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld,
  opts: BridgeRenderOptions
): void {
  const lookup = world.buildJointLookup();
  const concretePat = getPattern(ctx, 'concrete', `${import.meta.env.BASE_URL}textures/concrete.jpg`, 0.34);
  const woodPat = getWoodPattern(ctx);

  // 1. Photorealistic structural members (timber planks, riveted lattice steel, braided wire rope, concrete piers)
  for (const m of world.members) {
    const ja = lookup.get(m.jointA);
    const jb = lookup.get(m.jointB);
    if (!ja || !jb) continue;
    const pa = world.getNodeWorldPos(ja);
    const pb = world.getNodeWorldPos(jb);
    const ax = vp.worldToScreenX(pa.x);
    const ay = vp.worldToScreenY(pa.y);
    const bx = vp.worldToScreenX(pb.x);
    const by = vp.worldToScreenY(pb.y);
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1) continue;
    const mat = MEMBER_MATERIALS[m.materialId];

    if (m.broken) {
      const mx = 0.5 * (ax + bx);
      const my = 0.5 * (ay + by);
      const dx = (bx - ax) * 0.34;
      const dy = (by - ay) * 0.34;
      ctx.save();
      ctx.strokeStyle = m.breakFlash > 0 ? '#ff3b5c' : 'rgba(100, 116, 139, 0.45)';
      ctx.lineWidth = mat.thicknessPx * 0.85;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + dx, ay + dy + 6);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - dx, by - dy + 6);
      ctx.stroke();
      if (m.breakFlash > 0) {
        ctx.fillStyle = `rgba(255, 80, 100, ${m.breakFlash * 0.7})`;
        ctx.beginPath();
        ctx.arc(mx, my, 12 * m.breakFlash, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    const stressOverlayAlpha = (ratio: number): number => {
      const clamped = Math.min(1, Math.max(0, ratio));
      if (clamped <= 0.07) return 0;
      const eff = (clamped - 0.07) / 0.93;
      return Math.min(0.96, Math.pow(eff, 0.36) * 0.96);
    };

    let heatColor = '';
    let heatAlpha = 0;
    if (world.mode === 'test') {
      if (m.slack) {
        heatColor = '#475569';
        heatAlpha = 0.45;
      } else if (opts.vizMode === 'tensionCompression') {
        const norm = m.stress / mat.yieldStress;
        heatColor = sampleColormap('tensionCompression', norm);
        heatAlpha = stressOverlayAlpha(Math.abs(norm));
      } else if (opts.vizMode === 'strain') {
        const ref = Math.max(0.004, (mat.yieldStress / mat.youngsModulus) * 0.9);
        const norm = Math.abs(m.strain) / ref;
        heatColor = sampleColormap('strain', norm);
        heatAlpha = stressOverlayAlpha(norm);
      } else {
        heatColor = sampleColormap('vonMises', m.utilization);
        heatAlpha = stressOverlayAlpha(m.utilization);
      }
    }

    // Highlight stress warning glow underneath member
    if (world.mode === 'test' && m.utilization > 0.68) {
      const pulse = 0.4 + 0.6 * Math.abs(Math.sin(opts.timeSec * 10));
      ctx.strokeStyle = `rgba(255, 32, 68, ${0.42 + 0.48 * pulse})`;
      ctx.lineWidth = mat.thicknessPx + 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    } else if (world.mode === 'test' && m.utilization > 0.36) {
      const glowA = Math.min(0.68, 0.24 + (m.utilization - 0.36) * 1.25);
      ctx.strokeStyle = `rgba(255, 146, 36, ${glowA})`;
      ctx.lineWidth = mat.thicknessPx + 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    if (mat.id === 'cable') {
      const isSlack = m.slack && world.mode === 'test';
      const mx = 0.5 * (ax + bx);
      const my = 0.5 * (ay + by) + (isSlack ? Math.min(20, len * 0.14) : 0);
      const traceCable = () => {
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        if (isSlack) ctx.quadraticCurveTo(mx, my, bx, by);
        else ctx.lineTo(bx, by);
      };

      ctx.save();
      ctx.lineCap = 'round';
      // 1. Dark gunmetal casing
      ctx.strokeStyle = 'rgba(8, 14, 28, 0.88)';
      ctx.lineWidth = mat.thicknessPx + 2.4;
      traceCable();
      ctx.stroke();

      // 2. Brushed chrome-silver wire-rope core
      ctx.strokeStyle = isSlack ? '#64748b' : '#e2e8f0';
      ctx.lineWidth = mat.thicknessPx * 0.96;
      traceCable();
      ctx.stroke();

      // 3. Helical braided wire-rope twist marks
      ctx.setLineDash([3.5, 3.5]);
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.78)';
      ctx.lineWidth = mat.thicknessPx * 0.88;
      traceCable();
      ctx.stroke();

      ctx.lineDashOffset = 2;
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.76)';
      ctx.lineWidth = 1.05;
      traceCable();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;

      // 4. Translucent stress heatmap tint in Test Mode
      if (world.mode === 'test' && heatAlpha > 0) {
        ctx.globalAlpha = heatAlpha;
        ctx.strokeStyle = heatColor;
        ctx.lineWidth = mat.thicknessPx * 1.18;
        traceCable();
        ctx.stroke();
      }
      ctx.restore();

      // 5. Forged-steel turnbuckle / clevis barrels with twin silver collar rings
      const ang = Math.atan2(by - ay, bx - ax);
      const sockLen = Math.min(12, len * 0.22);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, -3.2, sockLen, 6.4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(Math.max(1, sockLen - 3), -3.5, 2, 7);
      ctx.fillRect(Math.max(1, sockLen * 0.35), -3.3, 1.5, 6.6);
      ctx.restore();
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(ang);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-sockLen, -3.2, sockLen, 6.4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-sockLen + 1, -3.5, 2, 7);
      ctx.fillRect(-Math.max(2, sockLen * 0.35) - 1.5, -3.3, 1.5, 6.6);
      ctx.restore();
      continue;
    }

    const ang = Math.atan2(by - ay, bx - ax);
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);

    if (mat.id === 'timber') {
      // Glulam laminated Douglas-fir beam with ply seams, wood grain & forged iron bolted straps
      const h = mat.thicknessPx + 4.5;
      const halfH = h * 0.5;
      ctx.fillStyle = '#2b1406';
      ctx.fillRect(0, -halfH - 0.9, len, h + 1.8);

      ctx.fillStyle = woodPat ?? '#b07030';
      ctx.fillRect(0, -halfH, len, h);

      // Sunlit upper chamfer & deep heartwood lower bevel
      ctx.fillStyle = 'rgba(255, 224, 175, 0.28)';
      ctx.fillRect(0, -halfH, len, Math.max(1.4, h * 0.25));
      ctx.fillStyle = 'rgba(45, 20, 4, 0.42)';
      ctx.fillRect(0, halfH - Math.max(1.4, h * 0.24), len, Math.max(1.4, h * 0.24));

      // Horizontal glulam lamination ply lines
      ctx.fillStyle = 'rgba(66, 28, 7, 0.36)';
      ctx.fillRect(0, -halfH * 0.34, len, 0.75);
      ctx.fillRect(0, halfH * 0.28, len, 0.75);

      // Crisp dark wood-grain streak dashes along beam length
      ctx.fillStyle = 'rgba(52, 22, 5, 0.48)';
      for (let gx = 10; gx < len - 12; gx += 22) {
        ctx.fillRect(gx, -halfH * 0.22, Math.min(14, len - gx - 10), 1.0);
        if (gx + 9 < len - 12) {
          ctx.fillRect(gx + 9, halfH * 0.16, Math.min(10, len - gx - 18), 0.9);
        }
      }

      if (world.mode === 'test' && heatAlpha > 0) {
        ctx.globalAlpha = heatAlpha;
        ctx.fillStyle = heatColor;
        ctx.fillRect(0, -halfH, len, h);
        ctx.globalAlpha = 1;
      }

      // Forged dark-iron end straps & twin bright silver hex bolt heads
      const strapW = Math.min(12, len * 0.2);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, -halfH - 0.3, strapW, h + 0.6);
      ctx.fillRect(len - strapW, -halfH - 0.3, strapW, h + 0.6);
      ctx.fillStyle = '#475569';
      ctx.fillRect(strapW - 1.5, -halfH - 0.3, 1.5, h + 0.6);
      ctx.fillRect(len - strapW, -halfH - 0.3, 1.5, h + 0.6);
      ctx.fillStyle = '#f1f5f9';
      const boltX = Math.max(2.5, strapW * 0.48);
      ctx.fillRect(boltX - 0.9, -halfH * 0.56, 1.8, 1.8);
      ctx.fillRect(boltX - 0.9, halfH * 0.38, 1.8, 1.8);
      ctx.fillRect(len - boltX - 0.9, -halfH * 0.56, 1.8, 1.8);
      ctx.fillRect(len - boltX - 0.9, halfH * 0.38, 1.8, 1.8);
    } else if (mat.id === 'masonry') {
      // Dressed ashlar cut-granite masonry blocks with mortar courses & stone keystones
      const h = mat.thicknessPx + 5.0;
      const halfH = h * 0.5;
      ctx.fillStyle = '#292524';
      ctx.fillRect(0, -halfH - 0.9, len, h + 1.8);

      // Base mortar bed
      ctx.fillStyle = '#57534e';
      ctx.fillRect(0, -halfH, len, h);

      // Alternating dressed granite voussoir / ashlar blocks
      const blockLen = 15;
      let idx = 0;
      for (let bx = 1; bx < len - 1; bx += blockLen) {
        const bw = Math.min(blockLen - 1.5, len - 1 - bx);
        if (bw <= 1) break;
        const shade = idx % 3 === 0 ? '#bdb5aa' : idx % 3 === 1 ? '#a8a095' : '#9c9388';
        ctx.fillStyle = shade;
        ctx.fillRect(bx, -halfH + 0.8, bw, h - 1.6);
        // Sunlit top bevel & cool shadowed stone bottom
        ctx.fillStyle = 'rgba(250, 245, 238, 0.34)';
        ctx.fillRect(bx, -halfH + 0.8, bw, 2.0);
        ctx.fillStyle = 'rgba(28, 25, 23, 0.34)';
        ctx.fillRect(bx, halfH - 2.6, bw, 1.8);
        idx++;
      }

      if (world.mode === 'test' && heatAlpha > 0) {
        ctx.globalAlpha = heatAlpha;
        ctx.fillStyle = heatColor;
        ctx.fillRect(0, -halfH, len, h);
        ctx.globalAlpha = 1;
      }

      // Chiseled end abutment stone collars
      const collarW = Math.min(9, len * 0.16);
      ctx.fillStyle = '#d6cfc7';
      ctx.fillRect(0, -halfH - 1.6, collarW, h + 3.2);
      ctx.fillRect(len - collarW, -halfH - 1.6, collarW, h + 3.2);
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 1.0;
      ctx.strokeRect(0, -halfH - 1.6, collarW, h + 3.2);
      ctx.strokeRect(len - collarW, -halfH - 1.6, collarW, h + 3.2);
    } else if (mat.id === 'corten') {
      // HSS Corten Alloy box girder (cool indigo-titanium palette so warm FEA stress colors pop)
      const h = mat.thicknessPx + 5.8;
      const halfH = h * 0.5;
      const flangeH = Math.max(2.3, h * 0.25);
      ctx.fillStyle = '#0b1024';
      ctx.fillRect(0, -halfH - 0.9, len, h + 1.8);

      // Indigo-titanium alloy flanges & deep recessed box web
      ctx.fillStyle = '#4f6294';
      ctx.fillRect(0, -halfH, len, flangeH);
      ctx.fillStyle = '#1d2744';
      ctx.fillRect(0, -halfH + flangeH, len, h - flangeH * 2);
      ctx.fillStyle = '#374670';
      ctx.fillRect(0, halfH - flangeH, len, flangeH);

      // Specular upper edge highlight
      ctx.fillStyle = 'rgba(199, 210, 254, 0.50)';
      ctx.fillRect(0, -halfH, len, 1.1);

      // Welded vertical box-stiffener ribs along the web
      ctx.fillStyle = 'rgba(129, 140, 248, 0.72)';
      for (let rx = 14; rx < len - 12; rx += 18) {
        ctx.fillRect(rx, -halfH + flangeH, 2.0, h - flangeH * 2);
        ctx.fillStyle = 'rgba(11, 16, 36, 0.60)';
        ctx.fillRect(rx + 2.0, -halfH + flangeH, 1.0, h - flangeH * 2);
        ctx.fillStyle = 'rgba(129, 140, 248, 0.72)';
      }

      if (world.mode === 'test' && heatAlpha > 0) {
        ctx.globalAlpha = heatAlpha;
        ctx.fillStyle = heatColor;
        ctx.fillRect(0, -halfH, len, h);
        ctx.globalAlpha = 1;
      }

      // Heavy bolted splice end plates
      const spW = Math.min(11, len * 0.18);
      ctx.fillStyle = '#172038';
      ctx.fillRect(0, -halfH - 0.8, spW, h + 1.6);
      ctx.fillRect(len - spW, -halfH - 0.8, spW, h + 1.6);
      ctx.fillStyle = '#c7d2fe';
      const bx = Math.max(2.5, spW * 0.5);
      for (const by of [-halfH * 0.58, 0, halfH * 0.58]) {
        ctx.fillRect(bx - 0.9, by - 0.9, 1.8, 1.8);
        ctx.fillRect(len - bx - 0.9, by - 0.9, 1.8, 1.8);
      }
    } else if (mat.id === 'steel') {
      // Riveted lattice-web structural steel H-girder
      const h = mat.thicknessPx + 5.0;
      const halfH = h * 0.5;
      const flangeH = Math.max(2.0, h * 0.24);
      ctx.fillStyle = '#0b1120';
      ctx.fillRect(0, -halfH - 0.9, len, h + 1.8);

      // Brushed gunmetal steel flanges & dark recessed web channel
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, -halfH, len, flangeH);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, -halfH + flangeH, len, h - flangeH * 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(0, halfH - flangeH, len, flangeH);

      // Diagonal steel lattice lacing inside the recessed web (\/\/\/)
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.68)';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      const webTop = -halfH + flangeH + 0.3;
      const webBot = halfH - flangeH - 0.3;
      const pitch = 9;
      let up = false;
      for (let lx = 2; lx < len - 2; lx += pitch) {
        const lxNext = Math.min(len - 2, lx + pitch);
        ctx.moveTo(lx, up ? webBot : webTop);
        ctx.lineTo(lxNext, up ? webTop : webBot);
        up = !up;
      }
      ctx.stroke();

      if (world.mode === 'test' && heatAlpha > 0) {
        ctx.globalAlpha = heatAlpha;
        ctx.fillStyle = heatColor;
        ctx.fillRect(0, -halfH, len, h);
        ctx.globalAlpha = 1;
      }

      // Crisp specular flange edge glint + periodic silver rivets along both flanges
      ctx.fillStyle = 'rgba(248, 250, 252, 0.58)';
      ctx.fillRect(0, -halfH, len, 1.0);
      ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
      for (let rx = 7; rx < len - 6; rx += 11) {
        ctx.fillRect(rx, -halfH + 0.9, 1.5, 1.5);
        ctx.fillRect(rx, halfH - flangeH + 0.5, 1.5, 1.5);
      }
    } else {
      // Monumental poured-concrete pier column with aggregate texture, lift seams & pedestals
      const h = mat.thicknessPx + 6.0;
      const halfH = h * 0.5;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, -halfH - 0.9, len, h + 1.8);

      ctx.fillStyle = concretePat ?? '#9ca3af';
      ctx.fillRect(0, -halfH, len, h);

      // Cylindrical sunlit / shadow concrete bevel bands
      ctx.fillStyle = 'rgba(248, 250, 252, 0.28)';
      ctx.fillRect(0, -halfH, len, Math.max(1.8, h * 0.24));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.40)';
      ctx.fillRect(0, halfH - Math.max(1.8, h * 0.26), len, Math.max(1.8, h * 0.26));

      if (world.mode === 'test' && heatAlpha > 0) {
        ctx.globalAlpha = heatAlpha;
        ctx.fillStyle = heatColor;
        ctx.fillRect(0, -halfH, len, h);
        ctx.globalAlpha = 1;
      }

      // Horizontal formwork lift seams & form-tie dimples every 16 px
      ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
      for (let sx = 16; sx < len - 14; sx += 16) {
        ctx.fillRect(sx, -halfH, 1.2, h);
        ctx.fillRect(sx + 4, -halfH * 0.35, 1.8, 1.8);
        ctx.fillRect(sx + 4, halfH * 0.25, 1.8, 1.8);
      }

      // Bold stepped concrete capital & flared base pedestal collars
      const capW = Math.min(13, len * 0.16);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-0.5, -halfH - 4, capW + 1, h + 8);
      ctx.fillRect(len - capW - 0.5, -halfH - 4, capW + 1, h + 8);
      ctx.fillStyle = '#788494';
      ctx.fillRect(0, -halfH - 3.2, capW, h + 6.4);
      ctx.fillRect(len - capW, -halfH - 3.2, capW, h + 6.4);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, -halfH - 3.2, capW, 1.6);
      ctx.fillRect(len - capW, -halfH - 3.2, capW, 1.6);
    }

    ctx.restore();
  }

  // 2. Fixed cliff, inland bank, & riverbed concrete anchor thrust blocks with bolted steel clevis
  for (const a of world.anchorJoints) {
    const sx = vp.worldToScreenX(a.x);
    const sy = vp.worldToScreenY(a.y);
    const isInlandBank = Math.abs(a.x) > world.level.span * 0.5 + 0.4 && Math.abs(a.y) < 0.5;
    ctx.save();
    if (isInlandBank) {
      // Buried concrete anchorage pad flush with the bank surface
      ctx.fillStyle = concretePat ?? '#64748b';
      ctx.fillRect(sx - 14, sy + 2, 28, 14);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.fillRect(sx - 14, sy + 2, 28, 14);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(sx - 14, sy + 2, 28, 14);
      // Bolted steel clevis mounting bracket
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.3;
      ctx.fillRect(sx - 9, sy - 6, 18, 9);
      ctx.strokeRect(sx - 9, sy - 6, 18, 9);
    } else if (a.x < 0 && Math.abs(a.x + world.level.span * 0.5) < 0.2) {
      ctx.fillStyle = concretePat ?? '#475569';
      ctx.fillRect(sx - 11, sy - 12, 18, 24);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
      ctx.fillRect(sx - 11, sy - 12, 18, 24);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(sx - 11, sy - 12, 18, 24);
    } else if (a.x > 0 && Math.abs(a.x - world.level.span * 0.5) < 0.2) {
      ctx.fillStyle = concretePat ?? '#475569';
      ctx.fillRect(sx - 7, sy - 12, 18, 24);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
      ctx.fillRect(sx - 7, sy - 12, 18, 24);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(sx - 7, sy - 12, 18, 24);
    } else {
      ctx.fillStyle = concretePat ?? '#64748b';
      ctx.fillRect(sx - 18, sy - 4, 36, 13);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
      ctx.fillRect(sx - 18, sy - 4, 36, 13);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(sx - 18, sy - 4, 36, 13);
    }
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(sx, sy, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = world.mode === 'build' ? '#38bdf8' : '#cbd5e1';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = 'rgba(248, 250, 252, 0.65)';
    ctx.beginPath();
    ctx.arc(sx - 1.2, sy - 1.2, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Machined steel bearing shoes matching live abutment support kind (pin–pin or pin–roller)
  const leftPin = world.deckNodeIndex(0, 0);
  const rightIdx = world.deckNodeIndex(world.nx, 0);
  const rightIsPin = world.supports.some((s) => s.nodeIndex === rightIdx && s.kind === 'pin');
  for (const [idx, isPin] of [[leftPin, true], [rightIdx, rightIsPin]] as [number, boolean][]) {
    const srcArr = world.isSupportDetached(idx) ? world.restPos : world.pos;
    const sx = vp.worldToScreenX(srcArr[idx * 2]);
    const sy = vp.worldToScreenY(srcArr[idx * 2 + 1]);
    ctx.save();
    // Concrete bearing seat pad
    ctx.fillStyle = '#64748b';
    ctx.fillRect(sx - 13, sy + (isPin ? 13 : 19), 26, 4);

    // Metallic rocker shoe
    const shoeGrad = ctx.createLinearGradient(sx - 10, sy, sx + 10, sy + 14);
    shoeGrad.addColorStop(0, '#94a3b8');
    shoeGrad.addColorStop(1, '#334155');
    ctx.fillStyle = shoeGrad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - 10, sy + 13);
    ctx.lineTo(sx + 10, sy + 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bearing hinge pin
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(sx, sy + 2.5, 2.5, 0, Math.PI * 2);
    ctx.fill();

    if (!isPin) {
      for (const ox of [-5.5, 5.5]) {
        ctx.fillStyle = '#cbd5e1';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(sx + ox, sy + 16.5, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 4. Machined bolted gusset pin hubs with 4 micro-bolt highlights
  ctx.save();
  ctx.lineWidth = 1.2;
  for (const j of [...world.freeJoints, ...world.deckStationJoints.values()]) {
    const p = world.getNodeWorldPos(j);
    const sx = vp.worldToScreenX(p.x);
    const sy = vp.worldToScreenY(p.y);
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(sx, sy, 5.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#475569';
    for (const [ox, oy] of [[-3.1, -3.1], [3.1, -3.1], [-3.1, 3.1], [3.1, 3.1]] as [number, number][]) {
      ctx.beginPath();
      ctx.arc(sx + ox, sy + oy, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(248, 250, 252, 0.76)';
    ctx.beginPath();
    ctx.arc(sx - 0.75, sy - 0.75, 0.85, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawReactions(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld,
  opts: BridgeRenderOptions
): void {
  if (!opts.showReactions || world.mode !== 'test') return;
  for (const r of world.reactions) {
    const mag = Math.hypot(r.fx, r.fy);
    if (mag < 2500) continue;
    const len = Math.min(62, Math.max(18, (mag / 180000) * 56));
    const ux = r.fx / mag;
    const uy = r.fy / mag;
    const sx = vp.worldToScreenX(r.x);
    const sy = vp.worldToScreenY(r.y) + 18;
    const ax0 = sx;
    const ay0 = sy + len * 0.85;
    const ax1 = ax0 + ux * len * 0.55;
    const ay1 = ay0 - uy * len * 0.85;

    ctx.save();
    ctx.strokeStyle = '#34d399';
    ctx.fillStyle = '#34d399';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(ax0, ay0);
    ctx.lineTo(ax1, ay1);
    ctx.stroke();

    const ang = Math.atan2(ay1 - ay0, ax1 - ax0);
    ctx.beginPath();
    ctx.moveTo(ax1, ay1);
    ctx.lineTo(ax1 - 7 * Math.cos(ang - 0.45), ay1 - 7 * Math.sin(ang - 0.45));
    ctx.lineTo(ax1 - 7 * Math.cos(ang + 0.45), ay1 - 7 * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

let staticLayer: { canvas: HTMLCanvasElement; key: string } | null = null;

function blitStaticBackground(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld,
  opts: BridgeRenderOptions,
  canyon: CanyonGeometry
): void {
  const { width, height } = vp;
  if (typeof document === 'undefined') {
    drawBackgroundAndCanyon(ctx, vp, world, opts.timeSec, canyon);
    return;
  }

  const backdropKind =
    world.level.id === 'harbor' || world.level.id === 'strait' ? 'harbor' : 'alpine';
  // Trigger preloads if not yet started
  getBackdrop(backdropKind);
  getPineImage(1);
  getPineImage(2);
  const assetsMask =
    (backdropCache[backdropKind]?.ready ? 1 : 0) |
    (texCache.cliffRock?.ready ? 2 : 0) |
    (texCache.concrete?.ready ? 4 : 0) |
    (texCache.pine1?.ready ? 8 : 0) |
    (texCache.pine2?.ready ? 16 : 0);

  const dpr = getTargetDpr(width, height);
  const key = `${width}x${height}@${dpr}|${world.level.id}|${world.mode}|${opts.panelOpen ? 1 : 0}|${opts.zoom.toFixed(4)}|${assetsMask}`;

  if (!staticLayer) {
    staticLayer = { canvas: document.createElement('canvas'), key: '' };
  }
  if (staticLayer.key !== key) {
    const pw = Math.max(1, Math.round(width * dpr));
    const ph = Math.max(1, Math.round(height * dpr));
    if (staticLayer.canvas.width !== pw || staticLayer.canvas.height !== ph) {
      staticLayer.canvas.width = pw;
      staticLayer.canvas.height = ph;
    }
    const sctx = staticLayer.canvas.getContext('2d');
    if (sctx) {
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sctx.clearRect(0, 0, width, height);
      drawBackgroundAndCanyon(sctx, vp, world, opts.timeSec, canyon);
    }
    staticLayer.key = key;
  }
  ctx.drawImage(staticLayer.canvas, 0, 0, width, height);
}

export function renderStaticBackgroundIfNeeded(
  bgCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  world: BridgeWorld,
  opts: BridgeRenderOptions,
  prevKey: string
): string {
  const backdropKind =
    world.level.id === 'harbor' || world.level.id === 'strait' ? 'harbor' : 'alpine';
  getBackdrop(backdropKind);
  getPineImage(1);
  getPineImage(2);
  const assetsMask =
    (backdropCache[backdropKind]?.ready ? 1 : 0) |
    (texCache.cliffRock?.ready ? 2 : 0) |
    (texCache.concrete?.ready ? 4 : 0) |
    (texCache.pine1?.ready ? 8 : 0) |
    (texCache.pine2?.ready ? 16 : 0);

  const dpr = getStaticDpr();
  const key = `${width}x${height}@${dpr}|${world.level.id}|${world.mode}|${opts.panelOpen ? 1 : 0}|${opts.zoom.toFixed(4)}|${assetsMask}`;
  if (key === prevKey) return prevKey;

  const vp = computeBridgeViewport(
    width,
    height,
    world.level.span,
    world.level.canyonDepth,
    opts.panelOpen,
    opts.zoom
  );
  const canyon = getCanyonWallPolygons(vp, world);
  bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bgCtx.clearRect(0, 0, width, height);
  drawBackgroundAndCanyon(bgCtx, vp, world, opts.timeSec, canyon);
  return key;
}

function drawSiteClearanceZone(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  world: BridgeWorld
): void {
  if (world.mode !== 'build') return;
  const zone = world.level.clearanceZone;
  if (!zone || zone === 'none') return;
  const halfSpan = world.level.span * 0.5;
  const x0 = vp.worldToScreenX(-halfSpan);
  const x1 = vp.worldToScreenX(halfSpan);
  const w = Math.max(0, x1 - x0);
  if (w < 8) return;

  const isUnderOnly = zone === 'under-only';
  const yTopWorld = isUnderOnly ? 7.2 : -world.deckThickness - 0.15;
  const yBotWorld = isUnderOnly ? 0.25 : world.level.waterY;
  const syTop = vp.worldToScreenY(yTopWorld);
  const syBot = vp.worldToScreenY(yBotWorld);
  const h = Math.max(0, syBot - syTop);
  if (h < 6) return;

  const fillCol = isUnderOnly ? 'rgba(244, 63, 94, 0.11)' : 'rgba(56, 189, 248, 0.12)';
  const hatchCol = isUnderOnly ? 'rgba(251, 113, 133, 0.20)' : 'rgba(56, 189, 248, 0.22)';
  const borderCol = isUnderOnly ? 'rgba(251, 113, 133, 0.90)' : 'rgba(56, 189, 248, 0.92)';
  const textCol = isUnderOnly ? '#fff1f2' : '#f0f9ff';

  ctx.save();
  ctx.fillStyle = fillCol;
  ctx.fillRect(x0, syTop, w, h);

  // Diagonal hatching clipped to clearance envelope
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, syTop, w, h);
  ctx.clip();
  ctx.strokeStyle = hatchCol;
  ctx.lineWidth = 1.6;
  const step = 20;
  ctx.beginPath();
  for (let d = -h; d < w + h; d += step) {
    ctx.moveTo(x0 + d, syBot);
    ctx.lineTo(x0 + d + h, syTop);
  }
  ctx.stroke();
  ctx.restore();

  // Dashed clearance boundary line facing the deck
  const boundaryY = isUnderOnly ? syBot : syTop;
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 2.25;
  ctx.setLineDash([9, 6]);
  ctx.beginPath();
  ctx.moveTo(x0, boundaryY);
  ctx.lineTo(x1, boundaryY);
  ctx.stroke();
  ctx.setLineDash([]);

  // High-contrast frosted-pill badge centered in the restricted zone
  const labelText = world.level.clearanceLabel
    ? `${isUnderOnly ? '⬇ UNDER-DECK ONLY' : '⬆ ABOVE-DECK ONLY'} · ${world.level.clearanceLabel}`
    : isUnderOnly
    ? '⬇ UNDER-DECK ONLY'
    : '⬆ ABOVE-DECK ONLY';
  ctx.font = '800 15px ui-sans-serif, system-ui, -apple-system, sans-serif';
  const tw = ctx.measureText(labelText).width;
  const pillW = tw + 34;
  const pillH = 34;
  const cx = (x0 + x1) * 0.5;
  const badgeWorldY = isUnderOnly ? 2.4 : (-world.deckThickness - 0.15 + world.level.waterY) * 0.5;
  const cy = Math.max(syTop + pillH * 0.5 + 4, Math.min(syBot - pillH * 0.5 - 4, vp.worldToScreenY(badgeWorldY)));
  const px = cx - pillW * 0.5;
  const py = cy - pillH * 0.5;
  const r = pillH * 0.5;

  ctx.save();
  ctx.fillStyle = 'rgba(11, 18, 32, 0.86)';
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 2;
  ctx.shadowColor = 'rgba(2, 6, 23, 0.62)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.moveTo(px + r, py);
  ctx.lineTo(px + pillW - r, py);
  ctx.arc(px + pillW - r, py + r, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(px + r, py + pillH);
  ctx.arc(px + r, py + r, r, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = textCol;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(labelText, cx, cy + 0.5);
  ctx.restore();
}

export function renderBridgeWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  world: BridgeWorld,
  opts: BridgeRenderOptions
): ViewportTransform {
  const vp = computeBridgeViewport(
    width,
    height,
    world.level.span,
    world.level.canyonDepth,
    opts.panelOpen,
    opts.zoom
  );

  const canyon = getCanyonWallPolygons(vp, world);
  if (opts.skipBackground) {
    ctx.clearRect(0, 0, width, height);
  } else {
    blitStaticBackground(ctx, vp, world, opts, canyon);
  }

  if (opts.showGhost && world.mode === 'test') {
    drawDeckGhostOutline(ctx, vp, world);
  }

  drawSiteClearanceZone(ctx, vp, world);

  drawMembersAndJoints(ctx, vp, world, opts);
  drawDeckMesh(ctx, vp, world, opts);
  drawReactions(ctx, vp, world, opts);

  const alpha = opts.interpAlpha ?? 1;
  for (const v of world.vehicles) {
    drawRealisticVehicle(ctx, vp, v, opts.timeSec, alpha);
  }

  // Tumbling fracture debris & dust behind river surface
  drawBridgeDebris(ctx, vp, world);

  // Zero-clip masked river water surface & ripples
  drawWaterSurfaceAndReflections(ctx, vp, world, opts.timeSec, canyon);

  // Floating finish-line toll popups (+$...)
  drawTollPopups(ctx, vp, world);

  drawBuildGridAndStations(ctx, vp, world, opts);

  // First failure indicator badge
  if (world.firstFailurePos) {
    const sx = vp.worldToScreenX(world.firstFailurePos.x);
    const sy = vp.worldToScreenY(world.firstFailurePos.y);
    const pulse = 0.5 + 0.5 * Math.sin(opts.timeSec * 8);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 59, 92, ${0.4 + 0.55 * pulse})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sx, sy, 12 + pulse * 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  return vp;
}
