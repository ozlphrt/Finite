import type { ElementField, MeshResolution, ReactionVec, VizMode } from './types';

export type BridgeMode = 'build' | 'test';
export type BridgeOutcome = 'idle' | 'running' | 'passed' | 'failed';
export type BridgeTool = MemberMaterialId | 'erase';
export type MemberMaterialId = 'timber' | 'masonry' | 'pier' | 'steel' | 'corten' | 'cable';
export type DeckMaterialId = 'timber' | 'concrete' | 'composite' | 'steel';
export type VehicleKind =
  | 'car'
  | 'pickup'
  | 'ambulance'
  | 'bus'
  | 'fire-truck'
  | 'dump-truck'
  | 'mixer'
  | 'semi'
  | 'crane';
export type TemplateId =
  | 'none'
  | 'pier'
  | 'warren'
  | 'pratt'
  | 'howe'
  | 'arch'
  | 'tied-arch'
  | 'cable-stayed'
  | 'suspension';

export interface MemberMaterialDef {
  id: MemberMaterialId;
  name: string;
  shortName: string;
  youngsModulus: number; // Pa
  area: number; // m^2 (unit thickness 1 m)
  density: number; // kg/m^3
  yieldStress: number; // Pa (tension)
  compFactor: number; // multiplier on yieldStress for compression (0 for tension-only cables)
  bucklingL0: number; // m — slenderness knee length before Johnson-Euler buckling reduces capacity
  bucklingMin: number; // floor factor on compression capacity for slender struts
  maxLen: number; // m
  costPerM: number; // $/m
  tensionOnly: boolean;
  thicknessPx: number;
  colorHint: string;
  behaviorTag: string;
}

export interface DeckMaterialDef {
  id: DeckMaterialId;
  name: string;
  youngsModulus: number; // Pa
  poissonRatio: number;
  density: number; // kg/m^2
  yieldStress: number; // Pa
  displayStressScale: number; // Pa
  costPerM: number; // $/m (for reference)
  colorHint: string;
  behaviorTag: string;
}

export interface VehicleSpec {
  kind: VehicleKind;
  name: string;
  shortName: string;
  mass: number; // kg
  tonnageLabel: string;
  axleOffsets: number[]; // local x offsets relative to chassis center (m)
  wheelRadius: number; // m
  wheelAttachY: number; // local y offset of wheel mount relative to chassis center (m)
  length: number; // m
  height: number; // m
  speed: number; // target cruise speed (m/s)
  toll: number; // $ paid when crossing successfully
  bodyColor: string;
  accentColor: string;
}

export interface BridgeJoint {
  id: number;
  x: number;
  y: number;
  fixed: boolean;
  kind: 'deck-top' | 'deck-bot' | 'anchor' | 'free';
  deckNodeIndex?: number;
}

export interface BridgeMember {
  id: number;
  jointA: number;
  jointB: number;
  materialId: MemberMaterialId;
  restLength: number;
  broken: boolean;
  stress: number; // Pa (+ tension, - compression)
  strain: number; // dimensionless
  utilization: number; // |stress| / allowable
  axialForce: number; // N (+ tension, - compression)
  slack: boolean;
  breakFlash: number; // seconds remaining for crack spark
}

export interface WheelRuntimeState {
  wx: number;
  wy: number;
  roadY: number;
  comp: number;
  grounded: boolean;
  /** Articulated wheel hub vertical offset in chassis-local coords (m) */
  hubLocalY: number;
  /** Normal load carried by this tire (N) */
  loadN: number;
}

export interface VehicleState {
  id: number;
  kind: VehicleKind;
  spec: VehicleSpec;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  omega: number;
  wheelSpin: number;
  speedOverride?: number;
  /** Previous physics tick pose for smooth sub-frame render interpolation */
  prevX: number;
  prevY: number;
  prevAngle: number;
  prevWheelSpin: number;
  /** Smoothed engine drive effort (0..1) for exhaust smoke intensity */
  driveEffort: number;
  /** True while actively braking (e.g., stopping before a collapsed bridge) */
  braking: boolean;
  wheelStates: WheelRuntimeState[];
  fromConvoy: boolean;
  passed: boolean;
  crashed: boolean;
  /** Peak simultaneous-load bonus multiplier earned while crossing the span */
  bonusMultiplier?: number;
  /** When true, keeps the explicit convoy tier multiplier fixed instead of auto-boosting */
  bonusMultiplierLocked?: boolean;
  /** Optional display badge label for bonus toll popup (e.g. "1.5×") */
  bonusBadgeLabel?: string;
  /** True when launched as a 1-vehicle solo bonus run */
  isSoloBonus?: boolean;
  /** Bonus convoy launch batch ID used to record max successfully crossed convoy load */
  launchGroupId?: number;
}

export interface LevelAnchorDef {
  x: number;
  y: number;
  kind: 'cliff' | 'riverbed';
  label?: string;
}

export interface ConvoyEntry {
  kind: VehicleKind;
  delaySec: number;
}

export type ClearanceZone = 'none' | 'under-only' | 'above-only';

export interface BridgeLevel {
  id: string;
  name: string;
  shortName: string;
  description: string;
  span: number; // m
  canyonDepth: number; // m (below road y = 0)
  waterY: number; // m
  budget: number; // $ (Infinity for sandbox)
  defaultDeckMaterial: DeckMaterialId;
  defaultTemplate: TemplateId;
  defaultMemberMaterial?: MemberMaterialId;
  clearanceZone?: ClearanceZone;
  clearanceLabel?: string;
  convoy: ConvoyEntry[];
  anchors: LevelAnchorDef[];
  stationCount: number; // number of deck attachment intervals (stations = stationCount + 1)
}

export interface BridgeBlueprint {
  freeJoints: BridgeJoint[];
  members: BridgeMember[];
}

export interface BridgeReactionSummary {
  x: number;
  y: number;
  fx: number;
  fy: number;
  kind: 'pin' | 'roller' | 'anchor';
}

export interface DeckStation {
  x: number;
  y: number;
  kind: 'deck-top' | 'deck-bot';
  deckNodeIndex: number;
  col: number;
}

export interface BridgeResolutionPreset {
  id: MeshResolution;
  label: string;
  nx: number;
  ny: number;
}

export interface BridgeTelemetry {
  fps: number;
  stepMs: number;
  mode: BridgeMode;
  outcome: BridgeOutcome;
  levelId: string;
  deckPeakStressMPa: number;
  deckPeakUtil: number;
  deckMaxDeflectionMm: number;
  deckDisplayScaleMPa: number;
  deckYieldStressMPa: number;
  membersPeakStressMPa: number;
  membersPeakUtil: number;
  memberCount: number;
  brokenMemberCount: number;
  brokenDeckElemCount: number;
  cost: number;
  supportsCost: number;
  deckCost: number;
  stationsCost: number;
  tollsEarned: number;
  bonusTollsEarned: number;
  activeOnBridgeCount: number;
  passedSoloBonusKinds: VehicleKind[];
  maxPassedConvoyLoadKg: number;
  maxPassedByTierKg: Record<number, number>;
  activeConvoyLoadKg: number;
  activeOnBridgeLoadKg: number;
  netProfit: number;
  budget: number;
  totalElements: number;
  totalDofs: number;
  activeVehicles: number;
  passedVehicles: number;
  totalConvoy: number;
  comboWave: number;
  reactions: BridgeReactionSummary[];
  vizModeHint?: VizMode;
  reactionMap?: Map<number, ReactionVec>;
  deckElemFields?: ElementField[];
}

export interface BridgeTollPopup {
  x: number;
  y: number;
  amount: number;
  label: string;
  age: number;
}

export interface BridgeDebris {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  w: number;
  h: number;
  kind: 'timber' | 'masonry' | 'concrete' | 'composite' | 'steel' | 'corten' | 'cable' | 'dust';
  age: number;
  maxAge: number;
  splashed: boolean;
}

export interface BridgeSetupMember {
  ax: number;
  ay: number;
  aKind: BridgeJoint['kind'];
  bx: number;
  by: number;
  bKind: BridgeJoint['kind'];
  materialId: MemberMaterialId;
}

export interface BridgeSetupSnapshot {
  schemaVersion: 1;
  savedAt: string;
  bridgeType: TemplateId;
  customized: boolean;
  levelId: string;
  span: number;
  canyonDepth: number;
  waterY: number;
  deckMaterialId: DeckMaterialId;
  stationCount: number;
  supportPoints: number;
  memberMaterialOverride: MemberMaterialId | null;
  resolution: MeshResolution;
  breakable: boolean;
  zoom: number;
  cost: number;
  members: BridgeSetupMember[];
}
