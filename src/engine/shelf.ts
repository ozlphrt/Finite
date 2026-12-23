import { buildQ4SRIElement } from './fem';
import type {
  ElementField,
  FEMBody,
  MaterialDef,
  MeshResolution,
  ResolutionPreset,
  SupportConstraint,
  SupportPreset,
} from './types';

export const RESOLUTION_PRESETS: Record<MeshResolution, ResolutionPreset> = {
  standard: {
    id: 'standard',
    label: 'Standard',
    shelfNx: 28,
    shelfNy: 4,
    blockSubdiv: 1,
  },
  high: {
    id: 'high',
    label: 'High',
    shelfNx: 56,
    shelfNy: 6,
    blockSubdiv: 2,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    shelfNx: 72,
    shelfNy: 8,
    blockSubdiv: 3,
  },
};

export const DEFAULT_RESOLUTION: MeshResolution = 'high';
export const SHELF_NX = RESOLUTION_PRESETS[DEFAULT_RESOLUTION].shelfNx;
export const SHELF_NY = RESOLUTION_PRESETS[DEFAULT_RESOLUTION].shelfNy;
export const SHELF_SPAN = 4.0;
export const DEFAULT_SHELF_THICKNESS = 0.22;

export function shelfNodeIndex(col: number, row: number, ny = SHELF_NY): number {
  // Column-major numbering keeps half-bandwidth minimal: (ny + 1) + 1 = 6 nodes => 13 DOFs
  return col * (ny + 1) + row;
}

export function shelfBandwidth(ny = SHELF_NY): number {
  // Max node index diff across any quad is (ny + 1) + 1
  return ((ny + 1) + 1) * 2 + 1;
}

export function createShelf(
  id: number,
  material: MaterialDef,
  thickness = DEFAULT_SHELF_THICKNESS,
  span = SHELF_SPAN,
  nx = SHELF_NX,
  ny = SHELF_NY
): FEMBody {
  const numNodes = (nx + 1) * (ny + 1);
  const numElements = nx * ny;
  const dx = span / nx;
  const dy = thickness / ny;
  const x0 = -0.5 * span;
  const y0 = -0.5 * thickness;

  const restPos = new Float64Array(numNodes * 2);
  const pos = new Float64Array(numNodes * 2);
  const vel = new Float64Array(numNodes * 2);
  const mass = new Float64Array(numNodes);

  for (let col = 0; col <= nx; col++) {
    for (let row = 0; row <= ny; row++) {
      const idx = shelfNodeIndex(col, row, ny);
      const x = x0 + col * dx;
      const y = y0 + row * dy;
      restPos[idx * 2] = x;
      restPos[idx * 2 + 1] = y;
      pos[idx * 2] = x;
      pos[idx * 2 + 1] = y;
    }
  }

  const elements = new Int32Array(numElements * 4);
  const elemStiffness0: Float64Array[] = [];
  const elemMeta = [];
  const elemFields: ElementField[] = [];
  const baseQ4 = buildQ4SRIElement(dx, dy, material);
  const elemMass = dx * dy * material.density;

  let eIdx = 0;
  for (let col = 0; col < nx; col++) {
    for (let row = 0; row < ny; row++) {
      // CCW node order: BL, BR, TR, TL
      const n0 = shelfNodeIndex(col, row, ny);
      const n1 = shelfNodeIndex(col + 1, row, ny);
      const n2 = shelfNodeIndex(col + 1, row + 1, ny);
      const n3 = shelfNodeIndex(col, row + 1, ny);

      elements[eIdx * 4] = n0;
      elements[eIdx * 4 + 1] = n1;
      elements[eIdx * 4 + 2] = n2;
      elements[eIdx * 4 + 3] = n3;

      elemStiffness0.push(baseQ4.K0);
      elemMeta.push(baseQ4.meta);

      const cx = x0 + (col + 0.5) * dx;
      const cy = y0 + (row + 0.5) * dy;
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

      const m4 = elemMass * 0.25;
      mass[n0] += m4;
      mass[n1] += m4;
      mass[n2] += m4;
      mass[n3] += m4;

      eIdx++;
    }
  }

  // CCW outer boundary edges: bottom L->R, right B->T, top R->L, left T->B
  const boundaryPairs: number[] = [];
  const boundaryNodeSet = new Set<number>();
  const pushEdge = (u: number, v: number) => {
    boundaryPairs.push(u, v);
    boundaryNodeSet.add(u);
    boundaryNodeSet.add(v);
  };
  for (let col = 0; col < nx; col++) {
    pushEdge(shelfNodeIndex(col, 0, ny), shelfNodeIndex(col + 1, 0, ny));
  }
  for (let row = 0; row < ny; row++) {
    pushEdge(shelfNodeIndex(nx, row, ny), shelfNodeIndex(nx, row + 1, ny));
  }
  for (let col = nx; col > 0; col--) {
    pushEdge(shelfNodeIndex(col, ny, ny), shelfNodeIndex(col - 1, ny, ny));
  }
  for (let row = ny; row > 0; row--) {
    pushEdge(shelfNodeIndex(0, row, ny), shelfNodeIndex(0, row - 1, ny));
  }

  const totalMass = span * thickness * material.density;

  return {
    id,
    isShelf: true,
    label: material.name + ' Shelf',
    elementType: 'q4',
    material,
    numNodes,
    numElements,
    restPos,
    pos,
    vel,
    mass,
    elements,
    elemStiffness0,
    elemMeta,
    boundaryEdges: new Int32Array(boundaryPairs),
    boundaryNodes: new Int32Array(Array.from(boundaryNodeSet)),
    nx,
    ny,
    span,
    thickness,
    dofBandwidth: shelfBandwidth(ny),
    supports: [],
    elemFields,
    reactionForces: new Map(),
    aabb: { minX: x0, minY: y0, maxX: x0 + span, maxY: y0 + thickness },
    totalMass,
    peakStress: 0,
    peakStressPos: { x: 0, y: 0 },
    peakUtilization: 0,
    peakStrain: 0,
    maxDeflection: 0,
    maxDeflectionPos: { x: 0, y: 0, restY: 0 },
    alphaM: 0.6,
    alphaK: 0.003,
    lastIntForce: new Float64Array(numNodes * 2),
  };
}

export function applyShelfSupports(
  shelf: FEMBody,
  preset: SupportPreset,
  customColumns: number[] = []
): void {
  const nx = shelf.nx ?? SHELF_NX;
  const ny = shelf.ny ?? SHELF_NY;
  const supports: SupportConstraint[] = [];
  const added = new Set<number>();

  const addSupport = (col: number, row: number, fixX: boolean, fixY: boolean, kind: SupportConstraint['kind']) => {
    const c = Math.max(0, Math.min(nx, col));
    const r = Math.max(0, Math.min(ny, row));
    const nodeIndex = shelfNodeIndex(c, r, ny);
    if (added.has(nodeIndex)) return;
    added.add(nodeIndex);
    supports.push({ nodeIndex, fixX, fixY, kind });
  };

  if (preset === 'simply-supported') {
    addSupport(0, 0, true, true, 'pin');
    addSupport(nx, 0, false, true, 'roller');
  } else if (preset === 'cantilever-left') {
    for (let row = 0; row <= ny; row++) {
      addSupport(0, row, true, true, 'clamp');
    }
  } else if (preset === 'center-pillar') {
    const mid = Math.floor(nx / 2);
    const count = Math.max(3, Math.round(nx * 0.12));
    const halfLeft = Math.floor((count - 1) / 2);
    const startCol = Math.max(0, mid - halfLeft);
    const endCol = Math.min(nx, startCol + count - 1);
    for (let col = startCol; col <= endCol; col++) {
      addSupport(col, 0, true, true, 'clamp');
    }
  } else if (preset === 'inboard-brackets') {
    const inset = Math.max(2, Math.round(nx * 0.18));
    addSupport(inset, 0, true, true, 'pin');
    addSupport(nx - inset, 0, false, true, 'roller');
  } else if (preset === 'three-point') {
    const mid = Math.floor(nx / 2);
    addSupport(0, 0, true, true, 'pin');
    addSupport(mid, 0, false, true, 'roller');
    addSupport(nx, 0, false, true, 'roller');
  } else {
    const cols = customColumns.length > 0 ? [...customColumns].sort((a, b) => a - b) : [0, nx];
    cols.forEach((col, i) => {
      const clampedCol = Math.max(0, Math.min(nx, col));
      if (i === 0) {
        addSupport(clampedCol, 0, true, true, 'pin');
      } else {
        addSupport(clampedCol, 0, false, true, 'roller');
      }
    });
  }

  shelf.supports = supports;
  shelf.reactionForces.clear();
}

export function rebuildShelfMaterialOrThickness(
  shelf: FEMBody,
  material: MaterialDef,
  thickness: number
): FEMBody {
  const rebuilt = createShelf(shelf.id, material, thickness, shelf.span, shelf.nx, shelf.ny);
  rebuilt.supports = shelf.supports.map((s) => ({ ...s }));
  return rebuilt;
}
