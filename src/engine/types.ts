export type ElementType = 'q4' | 'cst';

export type SupportPreset =
  | 'simply-supported'
  | 'cantilever-left'
  | 'center-pillar'
  | 'inboard-brackets'
  | 'three-point'
  | 'custom';

export type SupportKind = 'pin' | 'roller' | 'clamp';

export type ShapeKind =
  | 'random'
  | 'polygon'
  | 'L-shape'
  | 'T-shape'
  | 'arch'
  | 'plank'
  | 'wedge'
  | 'C-bracket';

export type VizMode = 'vonMises' | 'tensionCompression' | 'strain';

export type ColorScaleMode = 'yield' | 'absolute';

export type InteractionMode = 'drop' | 'poke' | 'supports';

export type MeshResolution = 'standard' | 'high' | 'ultra';

export interface ResolutionPreset {
  id: MeshResolution;
  label: string;
  shelfNx: number;
  shelfNy: number;
  blockSubdiv: number;
}

export interface MaterialDef {
  id: string;
  name: string;
  youngsModulus: number; // Pa
  poissonRatio: number;
  density: number; // kg/m^2 (2D unit thickness 1 m)
  yieldStress: number; // Pa
  displayStressScale: number; // Pa (for visual scaling)
  friction: number;
  colorHint: string;
}

export interface SupportConstraint {
  nodeIndex: number;
  fixX: boolean;
  fixY: boolean;
  kind: SupportKind;
}

export interface ElementField {
  vonMises: number; // Pa
  signedStress: number; // Pa (+ tension, - compression)
  strainMag: number; // dimensionless
  sigma1: number; // major principal stress (Pa)
  sigma2: number; // minor principal stress (Pa)
  principalAngle: number; // rad (direction of sigma1)
  utilization: number; // vonMises / yieldStress
  centroidX: number; // m
  centroidY: number; // m
}

export interface Q4Meta {
  kind: 'q4';
  dx: number;
  dy: number;
  area: number;
  /** 3x8 center strain-displacement matrix (row-major) for stress readout */
  BCenter: Float64Array;
  /** 2x4 center shape function derivatives dN/dX, dN/dY (rows: dX, dY; cols: 4 nodes) */
  dNdX: Float64Array;
  dNdY: Float64Array;
}

export interface CSTMeta {
  kind: 'cst';
  area: number;
  /** inverse of 2x2 rest edge matrix [x1-x0, x2-x0; y1-y0, y2-y0] (row-major) */
  dmInv00: number;
  dmInv01: number;
  dmInv10: number;
  dmInv11: number;
  /** 3x6 strain-displacement matrix (row-major) */
  B: Float64Array;
}

export type ElemMeta = Q4Meta | CSTMeta;

export interface AABB {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ReactionVec {
  fx: number;
  fy: number;
}

export interface FEMBody {
  id: number;
  isShelf: boolean;
  label: string;
  shapeKind?: Exclude<ShapeKind, 'random'>;
  elementType: ElementType;
  material: MaterialDef;
  numNodes: number;
  numElements: number;
  /** Canonical rest coordinates in local frame (2 * numNodes) */
  restPos: Float64Array;
  /** Current world coordinates (2 * numNodes) */
  pos: Float64Array;
  /** Current world velocities (2 * numNodes) */
  vel: Float64Array;
  /** Lumped nodal masses (numNodes) */
  mass: Float64Array;
  /** Element connectivity: 4 ints/elem for Q4, 3 ints/elem for CST */
  elements: Int32Array;
  /** Precomputed local rest stiffness matrices (64 floats for Q4, 36 for CST) */
  elemStiffness0: Float64Array[];
  /** Element geometry/B-matrix metadata */
  elemMeta: ElemMeta[];
  /** Pairs of CCW boundary node indices [u0, v0, u1, v1, ...] */
  boundaryEdges: Int32Array;
  /** Unique boundary node indices (for fast contact point queries) */
  boundaryNodes: Int32Array;
  /** Shelf-specific grid dimensions if Q4 */
  nx?: number;
  ny?: number;
  span?: number;
  thickness?: number;
  /** Exact half-bandwidth in DOFs for banded Cholesky (if beneficial) */
  dofBandwidth?: number;
  /** Original shape spec (for live remeshing when changing resolution) */
  spec?: QueuedShapeSpec;
  /** Dirichlet boundary constraints */
  supports: SupportConstraint[];
  /** Per-element stress/strain telemetry */
  elemFields: ElementField[];
  /** Reaction force per constrained node (N) */
  reactionForces: Map<number, ReactionVec>;
  /** Cached AABB in world coordinates */
  aabb: AABB;
  totalMass: number;
  peakStress: number;
  peakStressPos: { x: number; y: number };
  peakUtilization: number;
  peakStrain: number;
  maxDeflection: number;
  maxDeflectionPos: { x: number; y: number; restY: number };
  /** Rayleigh damping overrides */
  alphaM: number;
  alphaK: number;
  /** Cached internal force vector from most recent step (2 * numNodes) */
  lastIntForce: Float64Array;
}

export interface SupportBracketSummary {
  x: number;
  y: number;
  fx: number;
  fy: number;
  kind: SupportKind;
  colStart: number;
  colEnd: number;
}

export interface SimTelemetry {
  fps: number;
  stepMs: number;
  shelfPeakStressMPa: number;
  shelfPeakUtil: number;
  shelfMaxDeflectionMm: number;
  shelfMaxDeflectionPos: { x: number; y: number; restY: number };
  shelfYieldStressMPa: number;
  shelfDisplayScaleMPa: number;
  objectsPeakStressMPa: number;
  objectsPeakUtil: number;
  objectsPeakStrainPct: number;
  shelfPeakStrainPct: number;
  totalBlockMassKg: number;
  shelfMassKg: number;
  blockCount: number;
  totalElements: number;
  totalDofs: number;
  contactCount: number;
  totalReactionN: number;
  supportReactions: SupportBracketSummary[];
}

export interface QueuedShapeSpec {
  shapeKind: Exclude<ShapeKind, 'random'>;
  material: MaterialDef;
  angle: number;
  seed: number;
}
