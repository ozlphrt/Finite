import { buildCSTElement } from './fem';
import type { CSTMeta, ElementField, FEMBody, MaterialDef, QueuedShapeSpec, ShapeKind } from './types';
import { BLOCK_MATERIAL_LIST } from './materials';

const SPECIFIC_SHAPES: Exclude<ShapeKind, 'random'>[] = [
  'polygon',
  'L-shape',
  'T-shape',
  'arch',
  'plank',
  'wedge',
  'C-bracket',
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickRandomShapeSpec(
  shapeOverride: ShapeKind,
  materialOverride: MaterialDef | null,
  angle = 0
): QueuedShapeSpec {
  const seed = Math.floor(Math.random() * 1_000_000_000);
  const rng = mulberry32(seed);
  const shapeKind: Exclude<ShapeKind, 'random'> =
    shapeOverride === 'random'
      ? SPECIFIC_SHAPES[Math.floor(rng() * SPECIFIC_SHAPES.length)]
      : shapeOverride;
  const material =
    materialOverride ?? BLOCK_MATERIAL_LIST[Math.floor(rng() * BLOCK_MATERIAL_LIST.length)];
  return { shapeKind, material, angle, seed };
}

interface RawTriMesh {
  /** Local coordinates (centered at centroid), 2 floats per node */
  restPos: Float64Array;
  /** CCW triangle indices, 3 ints per tri */
  elements: Int32Array;
  /** Exact half-bandwidth in DOFs after RCM reordering */
  dofBandwidth: number;
}

/**
 * Expand each cell of a boolean occupancy bitmap into a factor x factor block
 * so physical dimensions remain identical while triangle count scales by factor^2.
 */
function upsampleGrid(cells: number[][], factor: number): number[][] {
  if (factor <= 1) return cells;
  const out: number[][] = [];
  for (let r = 0; r < cells.length; r++) {
    const expandedRow: number[] = [];
    for (let c = 0; c < cells[r].length; c++) {
      const val = cells[r][c];
      for (let fc = 0; fc < factor; fc++) {
        expandedRow.push(val);
      }
    }
    for (let fr = 0; fr < factor; fr++) {
      out.push(expandedRow.slice());
    }
  }
  return out;
}

/**
 * Reverse Cuthill-McKee (RCM) node reordering to minimize matrix half-bandwidth
 * on unstructured triangulated blocks so BandedCholesky can solve them fast.
 */
function reorderNodesRCM(
  restPos: Float64Array,
  elements: Int32Array
): { restPos: Float64Array; elements: Int32Array; dofBandwidth: number } {
  const numNodes = restPos.length / 2;
  const numTris = elements.length / 3;
  const adjSets: Set<number>[] = Array.from({ length: numNodes }, () => new Set<number>());

  for (let t = 0; t < numTris; t++) {
    const a = elements[t * 3];
    const b = elements[t * 3 + 1];
    const c = elements[t * 3 + 2];
    adjSets[a].add(b); adjSets[a].add(c);
    adjSets[b].add(a); adjSets[b].add(c);
    adjSets[c].add(a); adjSets[c].add(b);
  }

  const adj: number[][] = adjSets.map((s) => Array.from(s));
  const degree = adj.map((list) => list.length);
  for (let i = 0; i < numNodes; i++) {
    adj[i].sort((u, v) => degree[u] - degree[v]);
  }

  const visited = new Uint8Array(numNodes);
  const order: number[] = [];
  const queue: number[] = [];

  while (order.length < numNodes) {
    // Pick unvisited node with minimum degree
    let start = -1;
    let minDeg = Infinity;
    for (let i = 0; i < numNodes; i++) {
      if (!visited[i] && degree[i] < minDeg) {
        minDeg = degree[i];
        start = i;
      }
    }
    if (start === -1) break;
    visited[start] = 1;
    queue.push(start);
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++];
      order.push(u);
      const nbrs = adj[u];
      for (let k = 0; k < nbrs.length; k++) {
        const v = nbrs[k];
        if (!visited[v]) {
          visited[v] = 1;
          queue.push(v);
        }
      }
    }
    queue.length = 0;
  }

  // Reverse the Cuthill-McKee ordering
  order.reverse();
  const oldToNew = new Int32Array(numNodes);
  for (let newIdx = 0; newIdx < numNodes; newIdx++) {
    oldToNew[order[newIdx]] = newIdx;
  }

  const newRestPos = new Float64Array(numNodes * 2);
  for (let oldIdx = 0; oldIdx < numNodes; oldIdx++) {
    const ni = oldToNew[oldIdx];
    newRestPos[ni * 2] = restPos[oldIdx * 2];
    newRestPos[ni * 2 + 1] = restPos[oldIdx * 2 + 1];
  }

  const newElements = new Int32Array(elements.length);
  let maxNodeDiff = 0;
  for (let t = 0; t < numTris; t++) {
    const a = oldToNew[elements[t * 3]];
    const b = oldToNew[elements[t * 3 + 1]];
    const c = oldToNew[elements[t * 3 + 2]];
    newElements[t * 3] = a;
    newElements[t * 3 + 1] = b;
    newElements[t * 3 + 2] = c;
    const d1 = Math.abs(a - b);
    const d2 = Math.abs(b - c);
    const d3 = Math.abs(c - a);
    if (d1 > maxNodeDiff) maxNodeDiff = d1;
    if (d2 > maxNodeDiff) maxNodeDiff = d2;
    if (d3 > maxNodeDiff) maxNodeDiff = d3;
  }

  return {
    restPos: newRestPos,
    elements: newElements,
    dofBandwidth: maxNodeDiff * 2 + 1,
  };
}

/**
 * Build a triangulated grid mesh from a boolean occupancy bitmap.
 * Occupied cell (c, r) becomes 2 alternating-diagonal CCW triangles.
 */
function meshFromGrid(
  cells: number[][], // rows from top to bottom
  cellW: number,
  cellH: number,
  vertexWarp?: (col: number, row: number, cols: number, rows: number, x: number, y: number) => [number, number]
): RawTriMesh {
  const rows = cells.length;
  const cols = cells[0].length;
  const nodeMap = new Int32Array((cols + 1) * (rows + 1)).fill(-1);
  const coords: number[] = [];
  const tris: number[] = [];

  const getNode = (col: number, row: number): number => {
    const key = row * (cols + 1) + col;
    if (nodeMap[key] !== -1) return nodeMap[key];
    const id = coords.length / 2;
    let x = col * cellW;
    let y = row * cellH;
    if (vertexWarp) {
      [x, y] = vertexWarp(col, row, cols, rows, x, y);
    }
    coords.push(x, y);
    nodeMap[key] = id;
    return id;
  };

  for (let r = 0; r < rows; r++) {
    // cells[0] is the top row in ASCII diagrams
    const srcRow = cells[rows - 1 - r];
    for (let c = 0; c < cols; c++) {
      if (!srcRow[c]) continue;
      const n0 = getNode(c, r); // BL
      const n1 = getNode(c + 1, r); // BR
      const n2 = getNode(c + 1, r + 1); // TR
      const n3 = getNode(c, r + 1); // TL
      if ((c + r) % 2 === 0) {
        tris.push(n0, n1, n2);
        tris.push(n0, n2, n3);
      } else {
        tris.push(n0, n1, n3);
        tris.push(n1, n2, n3);
      }
    }
  }

  return centerAndVerifyMesh(coords, tris);
}

/**
 * Build a multi-ring concentric triangulated mesh for a random convex polygon.
 * Outer corner count stays 5-8 for crisp flat-faced stacking while each edge
 * is subdivided into `subdiv` segments and `subdiv + 1` concentric rings.
 */
function meshRandomPolygon(rng: () => number, subdiv = 2): RawTriMesh {
  const n = 5 + Math.floor(rng() * 4); // 5-8 sides
  const baseRadius = 0.24 + rng() * 0.11; // diameter ~0.48 - 0.70 m
  const aspectX = 0.85 + rng() * 0.45;
  const aspectY = 0.8 + rng() * 0.35;

  const angles: number[] = [];
  const step = (2 * Math.PI) / n;
  const startAngle = rng() * 2 * Math.PI;
  for (let i = 0; i < n; i++) {
    const jitter = (rng() - 0.5) * step * 0.36;
    angles.push(startAngle + i * step + jitter);
  }
  angles.sort((a, b) => a - b);

  // Enforce convexity with mild radial variation
  const radii: number[] = [];
  for (let i = 0; i < n; i++) {
    radii.push(baseRadius * (0.82 + rng() * 0.26));
  }

  // Smooth radii slightly so polygon stays strictly convex
  const outerCorners: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const rPrev = radii[(i - 1 + n) % n];
    const rCur = radii[i];
    const rNext = radii[(i + 1) % n];
    const r = 0.2 * rPrev + 0.6 * rCur + 0.2 * rNext;
    outerCorners.push([Math.cos(angles[i]) * r * aspectX, Math.sin(angles[i]) * r * aspectY]);
  }

  // Subdivide each straight outer edge into `subdiv` segments
  const sub = Math.max(1, Math.round(subdiv));
  const perimeter: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [x0, y0] = outerCorners[i];
    const [x1, y1] = outerCorners[(i + 1) % n];
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      perimeter.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
    }
  }
  const m = perimeter.length;

  // Compute centroid
  let cx = 0;
  let cy = 0;
  for (const [x, y] of outerCorners) {
    cx += x;
    cy += y;
  }
  cx /= n;
  cy /= n;

  // Node 0: center; rings 1..rings around centroid
  const rings = sub + 1;
  const coords: number[] = [cx, cy];
  for (let rIdx = 1; rIdx <= rings; rIdx++) {
    const frac = rIdx / rings;
    for (let i = 0; i < m; i++) {
      coords.push(cx + (perimeter[i][0] - cx) * frac, cy + (perimeter[i][1] - cy) * frac);
    }
  }

  const tris: number[] = [];
  // Innermost fan
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    tris.push(0, 1 + i, 1 + j);
  }
  // Concentric outer rings (alternating diagonal per quad for isotropy)
  for (let rIdx = 1; rIdx < rings; rIdx++) {
    const baseIn = 1 + (rIdx - 1) * m;
    const baseOut = 1 + rIdx * m;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const inA = baseIn + i;
      const inB = baseIn + j;
      const outA = baseOut + i;
      const outB = baseOut + j;
      if ((i + rIdx) % 2 === 0) {
        tris.push(inA, outA, outB);
        tris.push(inA, outB, inB);
      } else {
        tris.push(inA, outA, inB);
        tris.push(inB, outA, outB);
      }
    }
  }

  return centerAndVerifyMesh(coords, tris);
}

function centerAndVerifyMesh(coords: number[], tris: number[]): RawTriMesh {
  const numNodes = coords.length / 2;
  const numTris = tris.length / 3;
  // Area-weighted centroid
  let totalArea = 0;
  let cx = 0;
  let cy = 0;

  for (let t = 0; t < numTris; t++) {
    const i0 = tris[t * 3];
    const i1 = tris[t * 3 + 1];
    const i2 = tris[t * 3 + 2];
    const x0 = coords[i0 * 2];
    const y0 = coords[i0 * 2 + 1];
    const x1 = coords[i1 * 2];
    const y1 = coords[i1 * 2 + 1];
    const x2 = coords[i2 * 2];
    const y2 = coords[i2 * 2 + 1];
    let det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (det < 0) {
      // Fix orientation to CCW
      tris[t * 3 + 1] = i2;
      tris[t * 3 + 2] = i1;
      det = -det;
    }
    const a = 0.5 * det;
    totalArea += a;
    cx += a * ((x0 + x1 + x2) / 3);
    cy += a * ((y0 + y1 + y2) / 3);
  }

  if (totalArea > 1e-12) {
    cx /= totalArea;
    cy /= totalArea;
  }

  const centeredPos = new Float64Array(numNodes * 2);
  for (let i = 0; i < numNodes; i++) {
    centeredPos[i * 2] = coords[i * 2] - cx;
    centeredPos[i * 2 + 1] = coords[i * 2 + 1] - cy;
  }

  return reorderNodesRCM(centeredPos, new Int32Array(tris));
}

/**
 * Extract directed CCW boundary edges from a triangle mesh:
 * an edge (u, v) is on the boundary iff reverse edge (v, u) does not exist.
 */
function extractBoundary(elements: Int32Array): { boundaryEdges: Int32Array; boundaryNodes: Int32Array } {
  const numTris = elements.length / 3;
  const edgeSet = new Set<string>();
  const edges: [number, number][] = [];

  for (let t = 0; t < numTris; t++) {
    const a = elements[t * 3];
    const b = elements[t * 3 + 1];
    const c = elements[t * 3 + 2];
    edges.push([a, b], [b, c], [c, a]);
    edgeSet.add(`${a},${b}`);
    edgeSet.add(`${b},${c}`);
    edgeSet.add(`${c},${a}`);
  }

  const bEdges: number[] = [];
  const bNodeSet = new Set<number>();
  for (const [u, v] of edges) {
    if (!edgeSet.has(`${v},${u}`)) {
      bEdges.push(u, v);
      bNodeSet.add(u);
      bNodeSet.add(v);
    }
  }

  return {
    boundaryEdges: new Int32Array(bEdges),
    boundaryNodes: new Int32Array(Array.from(bNodeSet)),
  };
}

export function buildRawShapeMesh(spec: QueuedShapeSpec, subdiv = 2): RawTriMesh {
  const rng = mulberry32(spec.seed);
  const scale = 0.92 + rng() * 0.2;
  const f = Math.max(1, Math.round(subdiv));

  switch (spec.shapeKind) {
    case 'L-shape': {
      const cw = (0.19 * scale) / f;
      const ch = (0.19 * scale) / f;
      return meshFromGrid(
        upsampleGrid(
          [
            [1, 0, 0],
            [1, 0, 0],
            [1, 1, 1],
          ],
          f
        ),
        cw,
        ch
      );
    }
    case 'T-shape': {
      const cw = (0.2 * scale) / f;
      const ch = (0.18 * scale) / f;
      return meshFromGrid(
        upsampleGrid(
          [
            [1, 1, 1],
            [0, 1, 0],
            [0, 1, 0],
          ],
          f
        ),
        cw,
        ch
      );
    }
    case 'arch': {
      const cw = (0.19 * scale) / f;
      const ch = (0.2 * scale) / f;
      return meshFromGrid(
        upsampleGrid(
          [
            [1, 1, 1, 1],
            [1, 0, 0, 1],
          ],
          f
        ),
        cw,
        ch
      );
    }
    case 'plank': {
      const cols = rng() < 0.5 ? 5 : 4;
      const cw = ((cols === 5 ? 0.2 : 0.22) * scale) / f;
      const ch = (0.095 * scale) / f;
      const row = new Array<number>(cols).fill(1);
      return meshFromGrid(upsampleGrid([row, row], f), cw, ch);
    }
    case 'C-bracket': {
      const cw = (0.185 * scale) / f;
      const ch = (0.18 * scale) / f;
      return meshFromGrid(
        upsampleGrid(
          [
            [1, 1, 1],
            [1, 0, 0],
            [1, 1, 1],
          ],
          f
        ),
        cw,
        ch
      );
    }
    case 'wedge': {
      const cw = (0.19 * scale) / f;
      const ch = (0.17 * scale) / f;
      return meshFromGrid(
        upsampleGrid(
          [
            [1, 1, 1],
            [1, 1, 1],
          ],
          f
        ),
        cw,
        ch,
        (col, row, cols, rows, _x, y) => {
          // Linearly taper rows from full width at bottom to 55% width at top
          const frac = row / rows;
          const scaleX = 1 - frac * 0.45;
          const t = (col / cols) * 2 - 1; // -1..1
          const cx = 0.5 * cols * cw;
          return [cx + t * scaleX * cx, y];
        }
      );
    }
    case 'polygon':
    default:
      return meshRandomPolygon(rng, f);
  }
}

export function estimateShapeMass(spec: QueuedShapeSpec, subdiv = 2): number {
  const raw = buildRawShapeMesh(spec, subdiv);
  const numTris = raw.elements.length / 3;
  let area = 0;
  for (let t = 0; t < numTris; t++) {
    const i0 = raw.elements[t * 3];
    const i1 = raw.elements[t * 3 + 1];
    const i2 = raw.elements[t * 3 + 2];
    const x0 = raw.restPos[i0 * 2];
    const y0 = raw.restPos[i0 * 2 + 1];
    const x1 = raw.restPos[i1 * 2];
    const y1 = raw.restPos[i1 * 2 + 1];
    const x2 = raw.restPos[i2 * 2];
    const y2 = raw.restPos[i2 * 2 + 1];
    area += 0.5 * Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0));
  }
  return area * spec.material.density;
}

export function createBlockBody(
  id: number,
  spec: QueuedShapeSpec,
  posX: number,
  posY: number,
  subdiv = 2
): FEMBody {
  const raw = buildRawShapeMesh(spec, subdiv);
  const { restPos, elements, dofBandwidth } = raw;
  const numNodes = restPos.length / 2;
  const numElements = elements.length / 3;
  const pos = new Float64Array(numNodes * 2);
  const vel = new Float64Array(numNodes * 2);
  const mass = new Float64Array(numNodes);

  const ca = Math.cos(spec.angle);
  const sa = Math.sin(spec.angle);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < numNodes; i++) {
    const rx = restPos[i * 2];
    const ry = restPos[i * 2 + 1];
    const wx = posX + ca * rx - sa * ry;
    const wy = posY + sa * rx + ca * ry;
    pos[i * 2] = wx;
    pos[i * 2 + 1] = wy;
    if (wx < minX) minX = wx;
    if (wy < minY) minY = wy;
    if (wx > maxX) maxX = wx;
    if (wy > maxY) maxY = wy;
  }

  const elemStiffness0: Float64Array[] = [];
  const elemMeta: CSTMeta[] = [];
  const elemFields: ElementField[] = [];
  let totalMass = 0;

  for (let t = 0; t < numElements; t++) {
    const i0 = elements[t * 3];
    const i1 = elements[t * 3 + 1];
    const i2 = elements[t * 3 + 2];
    const cst = buildCSTElement(
      restPos[i0 * 2],
      restPos[i0 * 2 + 1],
      restPos[i1 * 2],
      restPos[i1 * 2 + 1],
      restPos[i2 * 2],
      restPos[i2 * 2 + 1],
      spec.material
    );
    elemStiffness0.push(cst.K0);
    elemMeta.push(cst.meta);
    const m = cst.meta.area * spec.material.density;
    totalMass += m;
    mass[i0] += m / 3;
    mass[i1] += m / 3;
    mass[i2] += m / 3;

    const cx = (pos[i0 * 2] + pos[i1 * 2] + pos[i2 * 2]) / 3;
    const cy = (pos[i0 * 2 + 1] + pos[i1 * 2 + 1] + pos[i2 * 2 + 1]) / 3;
    elemFields.push({
      vonMises: 0,
      signedStress: 0,
      strainMag: 0,
      sigma1: 0,
      sigma2: 0,
      principalAngle: 0,
      utilization: 0,
      centroidX: cx,
      centroidY: cy,
    });
  }

  const { boundaryEdges, boundaryNodes } = extractBoundary(elements);

  return {
    id,
    isShelf: false,
    label: `${spec.material.name} ${spec.shapeKind}`,
    shapeKind: spec.shapeKind,
    elementType: 'cst',
    material: spec.material,
    numNodes,
    numElements,
    restPos,
    pos,
    vel,
    mass,
    elements,
    elemStiffness0,
    elemMeta,
    boundaryEdges,
    boundaryNodes,
    dofBandwidth,
    spec: { ...spec },
    supports: [],
    elemFields,
    reactionForces: new Map(),
    aabb: { minX, minY, maxX, maxY },
    totalMass,
    peakStress: 0,
    peakStressPos: { x: posX, y: posY },
    peakUtilization: 0,
    peakStrain: 0,
    maxDeflection: 0,
    maxDeflectionPos: { x: posX, y: posY, restY: posY },
    alphaM: 0.65,
    alphaK: 0.004,
    lastIntForce: new Float64Array(numNodes * 2),
  };
}
