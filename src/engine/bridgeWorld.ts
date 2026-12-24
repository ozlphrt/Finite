import { BRIDGE_LEVELS, buildTemplateMembers, getLevelById } from './bridgeLevels';
import {
  BRIDGE_DECK_THICKNESS,
  BRIDGE_RESOLUTION_PRESETS,
  computeBucklingFactor,
  DECK_MATERIALS,
  MEMBER_MATERIALS,
  SUPPORT_POINT_COST,
  VEHICLE_SPECS,
} from './bridgeMaterials';
import type {
  BridgeBlueprint,
  BridgeDebris,
  BridgeJoint,
  BridgeLevel,
  BridgeMember,
  BridgeMode,
  BridgeOutcome,
  BridgeReactionSummary,
  BridgeSetupMember,
  BridgeSetupSnapshot,
  BridgeTelemetry,
  BridgeTollPopup,
  ConvoyEntry,
  DeckMaterialDef,
  DeckMaterialId,
  DeckStation,
  MemberMaterialId,
  TemplateId,
  VehicleKind,
  VehicleState,
} from './bridgeTypes';
import {
  buildQ4SRIElement,
  computeQ4CenterF,
  corotationalElementStep,
  corotationalStrainFromF,
  planeStressCoeffs,
  polarDecomp2x2,
  writeElementFieldFromStrain,
} from './fem';
import { computeSkylineProfile, SkylineCholesky } from './linalg';
import type { ElementField, MeshResolution, Q4Meta } from './types';

export const BRIDGE_GRAVITY = 9.81;

const q4Xe = new Float64Array(8);
const q4xe = new Float64Array(8);
const q4Rot = new Float64Array(8);
const q4FLoc = new Float64Array(8);
const q4FOut = new Float64Array(8);
const q4Krot = new Float64Array(64);
const q4Nodes = new Int32Array(4);

const MAX_SPEED = 22.0;

/** Escalating multi-vehicle combination waves spawned after the base convoy passes. */
const COMBO_WAVES: VehicleKind[][] = [
  ['car', 'pickup'],
  ['ambulance', 'bus'],
  ['pickup', 'bus', 'fire-truck'],
  ['fire-truck', 'dump-truck'],
  ['dump-truck', 'mixer'],
  ['mixer', 'semi'],
  ['dump-truck', 'semi', 'crane'],
];

interface SupportNodeBC {
  nodeIndex: number;
  fixX: boolean;
  fixY: boolean;
  kind: 'pin' | 'roller' | 'anchor';
  detached?: boolean;
}

export class BridgeWorld {
  level: BridgeLevel;
  mode: BridgeMode = 'build';
  outcome: BridgeOutcome = 'idle';
  resolution: MeshResolution = 'high';
  stationCount = 8;
  activeTemplate: TemplateId | 'custom' = 'warren';
  lastTemplate: TemplateId = 'warren';
  private appliedUniformMaterial: MemberMaterialId | null = null;
  deckMaterialId: DeckMaterialId = 'concrete';
  deckThickness = BRIDGE_DECK_THICKNESS;
  breakable = true;

  // Deck mesh state
  nx = 48;
  ny = 4;
  numDeckNodes = 0;
  numDeckElems = 0;
  deckElements = new Int32Array(0);
  deckElemMeta: Q4Meta | null = null;
  deckElemK0 = new Float64Array(64);
  deckElemFields: ElementField[] = [];
  deckElemBroken = new Uint8Array(0);
  columnCollapsed = new Uint8Array(0);
  topStations: DeckStation[] = [];
  botStations: DeckStation[] = [];

  // Structural joints & members
  deckStationJoints = new Map<string, BridgeJoint>();
  anchorJoints: BridgeJoint[] = [];
  freeJoints: BridgeJoint[] = [];
  members: BridgeMember[] = [];
  private undoStack: BridgeBlueprint[] = [];

  // Unified coupled system state (deck nodes 0..numDeckNodes-1, then free/anchor joints)
  numNodes = 0;
  restPos = new Float64Array(0);
  pos = new Float64Array(0);
  vel = new Float64Array(0);
  mass = new Float64Array(0);
  supports: SupportNodeBC[] = [];
  jointToNode = new Map<number, number>();
  private nodeReactionMap = new Map<number, { fx: number; fy: number }>();
  private smoothedReactions = new Map<string, { fx: number; fy: number }>();
  reactions: BridgeReactionSummary[] = [];

  // Coupled skyline solver buffers
  private solver: SkylineCholesky | null = null;
  private fInt = new Float64Array(0);
  private fExt = new Float64Array(0);
  private rhs = new Float64Array(0);
  private dv = new Float64Array(0);
  private Kv = new Float64Array(0);

  // Vehicles, debris, tolls & water splash effects
  vehicles: VehicleState[] = [];
  debris: BridgeDebris[] = [];
  splashes: { x: number; y: number; age: number; size: number }[] = [];
  tollsEarned = 0;
  bonusTollsEarned = 0;
  passedSoloBonusKinds: VehicleKind[] = [];
  maxPassedConvoyLoadKg = 0;
  maxPassedByTierKg: Record<number, number> = {};
  private nextLaunchGroupId = 1;
  private pendingBonusLaunches = new Map<number, { remaining: number; loadKg: number; tier: number }>();
  tollPopups: BridgeTollPopup[] = [];
  customConvoy: ConvoyEntry[] | null = null;
  autoComboWaves = true;
  budgetOverride: number | null = null;
  private nextSecondaryBreakAt = 0;
  private deckWaterSplashed = new Uint8Array(0);
  visibleLeftWorldX: number | null = null;
  visibleRightWorldX: number | null = null;
  comboWave = 0;
  private comboPending: { kind: VehicleKind; spawnAt: number }[] = [];
  private nextComboWaveAt = 0;
  private convoySpawned: boolean[] = [];
  private testElapsedSec = 0;

  // Telemetry & failure tracking
  deckPeakStress = 0;
  deckPeakUtil = 0;
  deckMaxDeflection = 0;
  deckMaxDeflectionPos = { x: 0, y: 0, restY: 0 };
  membersPeakStress = 0;
  membersPeakUtil = 0;
  brokenMemberCount = 0;
  brokenDeckElemCount = 0;
  firstFailurePos: { x: number; y: number } | null = null;
  lastStepMs = 0;

  // Saved blueprint for returning to Build Mode
  private savedBlueprint: BridgeBlueprint | null = null;
  private nextJointId = 1;
  private nextMemberId = 1;
  private nextVehicleId = 1;

  constructor(levelId = 'river', resolution: MeshResolution = 'high') {
    this.resolution = resolution;
    this.level = getLevelById(levelId);
    this.loadLevel(this.level.id);
  }

  get deckMaterial(): DeckMaterialDef {
    return DECK_MATERIALS[this.deckMaterialId];
  }

  get activeConvoy(): ConvoyEntry[] {
    return this.customConvoy ?? this.level.convoy;
  }

  private allocJointId = (): number => this.nextJointId++;
  private allocMemberId = (): number => this.nextMemberId++;

  deckNodeIndex(col: number, row: number): number {
    return col * (this.ny + 1) + row;
  }

  loadLevel(levelId: string): void {
    this.level = getLevelById(levelId);
    this.stationCount = this.level.stationCount;
    this.lastTemplate = this.level.defaultTemplate;
    this.appliedUniformMaterial = null;
    this.deckMaterialId = this.level.defaultDeckMaterial;
    this.mode = 'build';
    this.outcome = 'idle';
    this.vehicles = [];
    this.debris = [];
    this.splashes = [];
    this.tollsEarned = 0;
    this.bonusTollsEarned = 0;
    this.passedSoloBonusKinds = [];
    this.maxPassedConvoyLoadKg = 0;
    this.maxPassedByTierKg = {};
    this.pendingBonusLaunches?.clear();
    this.tollPopups = [];
    this.customConvoy = null;
    this.autoComboWaves = true;
    this.budgetOverride = null;
    this.nextSecondaryBreakAt = 0;
    this.deckWaterSplashed.fill(0);
    this.comboWave = 0;
    this.comboPending = [];
    this.nextComboWaveAt = 0;
    this.convoySpawned = [];
    this.testElapsedSec = 0;
    this.undoStack = [];
    this.savedBlueprint = null;
    this.firstFailurePos = null;
    this.nextJointId = 1;
    this.nextMemberId = 1;

    this.buildDeckMeshAndStations();
    this.buildLevelAnchors();
    this.freeJoints = [];
    this.members = [];
    this.applyTemplate(this.level.defaultTemplate, false);
    if (this.level.defaultMemberMaterial && this.members.length > 0) {
      this.applyMaterialToMembers(this.members, this.level.defaultMemberMaterial);
      this.appliedUniformMaterial = this.level.defaultMemberMaterial;
    }
    this.rebuildCoupledSystem();
  }

  private resnapExistingMembersToCurrentMesh(): void {
    const oldJointById = this.buildJointLookup();
    const savedMembers = this.members.map((m) => {
      const a = oldJointById.get(m.jointA);
      const b = oldJointById.get(m.jointB);
      return {
        ax: a?.x ?? 0,
        ay: a?.y ?? 0,
        aKind: a?.kind ?? 'free',
        bx: b?.x ?? 0,
        by: b?.y ?? 0,
        bKind: b?.kind ?? 'free',
        materialId: m.materialId,
      };
    });

    this.buildDeckMeshAndStations();
    this.deckStationJoints.clear();
    const newFree: BridgeJoint[] = [];
    const newMembers: BridgeMember[] = [];

    const resolve = (x: number, y: number, kind: BridgeJoint['kind']): BridgeJoint => {
      if (kind === 'deck-top' || kind === 'deck-bot') {
        const list = kind === 'deck-top' ? this.topStations : this.botStations;
        let best = list[0];
        let bestD = Infinity;
        for (const st of list) {
          const d = Math.hypot(st.x - x, st.y - y);
          if (d < bestD) {
            bestD = d;
            best = st;
          }
        }
        return this.getOrCreateDeckStationJoint(best);
      }
      if (kind === 'anchor') {
        let best = this.anchorJoints[0];
        let bestD = Infinity;
        for (const a of this.anchorJoints) {
          const d = Math.hypot(a.x - x, a.y - y);
          if (d < bestD) {
            bestD = d;
            best = a;
          }
        }
        if (best) return best;
      }
      const existing = newFree.find((j) => Math.hypot(j.x - x, j.y - y) < 0.08);
      if (existing) return existing;
      const fj: BridgeJoint = { id: this.allocJointId(), x, y, fixed: false, kind: 'free' };
      newFree.push(fj);
      return fj;
    };

    for (const sm of savedMembers) {
      const ja = resolve(sm.ax, sm.ay, sm.aKind);
      const jb = resolve(sm.bx, sm.by, sm.bKind);
      if (ja.id === jb.id) continue;
      const L = Math.hypot(jb.x - ja.x, jb.y - ja.y);
      newMembers.push({
        id: this.allocMemberId(),
        jointA: ja.id,
        jointB: jb.id,
        materialId: sm.materialId,
        restLength: L,
        broken: false,
        stress: 0,
        strain: 0,
        utilization: 0,
        axialForce: 0,
        slack: false,
        breakFlash: 0,
      });
    }

    this.freeJoints = newFree;
    this.members = newMembers;
    this.pruneOrphanJoints();
    this.rebuildCoupledSystem();
  }

  setResolution(res: MeshResolution): void {
    if (res === this.resolution) return;
    if (this.mode === 'test') this.stopTest();
    this.resolution = res;
    this.resnapExistingMembersToCurrentMesh();
  }

  setStationCount(count: number): void {
    const clamped = Math.max(2, Math.min(16, Math.round(count)));
    if (clamped === this.stationCount) return;
    if (this.mode === 'test') this.stopTest();
    this.stationCount = clamped;

    if (this.activeTemplate !== 'custom') {
      const uniformMat = this.appliedUniformMaterial;
      const tpl = this.activeTemplate;
      this.buildDeckMeshAndStations(false);
      this.applyTemplate(tpl, false);
      if (uniformMat && this.members.length > 0) {
        this.applyMaterialToMembers(this.members, uniformMat);
        this.appliedUniformMaterial = uniformMat;
        this.rebuildCoupledSystem();
      }
    } else {
      this.resnapExistingMembersToCurrentMesh();
    }
  }

  resetLevel(): void {
    this.loadLevel(this.level.id);
  }

  /** Build an authentic Brooklyn / Golden-Gate suspension bridge with shallow under-deck stiffening truss for the Welcome screen. */
  loadWelcomeShowcase(): void {
    this.loadLevel('strait');
    // Remove riverbed pier anchors — real long-span suspension bridges clear the channel without a mid-river pier
    this.level = {
      ...this.level,
      anchors: this.level.anchors.filter((a) => a.kind !== 'riverbed'),
    };
    this.budgetOverride = Infinity;
    this.autoComboWaves = false;
    this.deckMaterialId = 'steel';
    this.stationCount = 12;
    this.buildDeckMeshAndStations(false);
    this.buildLevelAnchors();
    this.freeJoints = [];
    this.members = [];
    this.deckStationJoints.clear();

    const halfSpan = this.level.span * 0.5;
    const n = this.topStations.length - 1;
    const addRawJoint = (x: number, y: number): BridgeJoint => {
      const j: BridgeJoint = { id: this.allocJointId(), x, y, fixed: false, kind: 'free' };
      this.freeJoints.push(j);
      return j;
    };
    const addRawMember = (ja: BridgeJoint, jb: BridgeJoint, materialId: MemberMaterialId) => {
      if (ja.id === jb.id) return;
      const exists = this.members.some(
        (m) => (m.jointA === ja.id && m.jointB === jb.id) || (m.jointA === jb.id && m.jointB === ja.id)
      );
      if (exists) return;
      this.members.push({
        id: this.allocMemberId(),
        jointA: ja.id,
        jointB: jb.id,
        materialId,
        restLength: Math.hypot(jb.x - ja.x, jb.y - ja.y),
        broken: false,
        stress: 0,
        strain: 0,
        utilization: 0,
        axialForce: 0,
        slack: false,
        breakFlash: 0,
      });
    };

    // 1. Twin rock-anchored bank towers (front pier pylons + inland back-pylons + steel portal tie & cable backstays)
    const towerH = 6.8;
    const jLeftBase = this.getOrCreateDeckStationJoint(this.topStations[0]);
    const jRightBase = this.getOrCreateDeckStationJoint(this.topStations[n]);
    const leftTop = addRawJoint(jLeftBase.x, jLeftBase.y + towerH);
    const rightTop = addRawJoint(jRightBase.x, jRightBase.y + towerH);
    addRawMember(jLeftBase, leftTop, 'pier');
    addRawMember(jRightBase, rightTop, 'pier');

    const leftBankAnchors = this.anchorJoints
      .filter((a) => a.x < -halfSpan - 0.5 && Math.abs(a.y) < 0.5)
      .sort((a, b) => b.x - a.x);
    if (leftBankAnchors.length >= 1) {
      const leftInner = leftBankAnchors[0];
      const leftBackTop = addRawJoint(leftInner.x, leftInner.y + towerH);
      addRawMember(leftInner, leftBackTop, 'pier');
      addRawMember(leftBackTop, leftTop, 'steel');
      addRawMember(leftBackTop, jLeftBase, 'steel');
      addRawMember(leftInner, leftTop, 'cable');
      for (let i = 1; i < leftBankAnchors.length; i++) {
        addRawMember(leftBankAnchors[i], leftBackTop, 'cable');
        addRawMember(leftBankAnchors[i], leftTop, 'cable');
      }
    }

    const rightBankAnchors = this.anchorJoints
      .filter((a) => a.x > halfSpan + 0.5 && Math.abs(a.y) < 0.5)
      .sort((a, b) => a.x - b.x);
    if (rightBankAnchors.length >= 1) {
      const rightInner = rightBankAnchors[0];
      const rightBackTop = addRawJoint(rightInner.x, rightInner.y + towerH);
      addRawMember(rightInner, rightBackTop, 'pier');
      addRawMember(rightTop, rightBackTop, 'steel');
      addRawMember(rightBackTop, jRightBase, 'steel');
      addRawMember(rightInner, rightTop, 'cable');
      for (let i = 1; i < rightBankAnchors.length; i++) {
        addRawMember(rightBankAnchors[i], rightBackTop, 'cable');
        addRawMember(rightBankAnchors[i], rightTop, 'cable');
      }
    }

    // 2. Main parabolic catenary suspension cable (sag = 5.0 m -> crown at +1.8 m above deck)
    const sag = 5.0;
    const catNodes: BridgeJoint[] = [];
    for (let i = 1; i < n; i++) {
      const st = this.topStations[i];
      const u = st.x / halfSpan;
      const y = towerH - sag + sag * u * u;
      catNodes.push(addRawJoint(st.x, y));
    }
    if (catNodes.length > 0) {
      addRawMember(leftTop, catNodes[0], 'cable');
      for (let k = 0; k < catNodes.length - 1; k++) {
        addRawMember(catNodes[k], catNodes[k + 1], 'cable');
      }
      addRawMember(catNodes[catNodes.length - 1], rightTop, 'cable');

      // 3. Vertical cable suspenders down to every interior deck station
      for (let k = 0; k < catNodes.length; k++) {
        addRawMember(catNodes[k], this.getOrCreateDeckStationJoint(this.topStations[k + 1]), 'cable');
      }
    }

    // 4. Outer Brooklyn-style diagonal stiffening cable stays
    for (const idx of [1, 2]) {
      if (idx < n - idx) {
        addRawMember(leftTop, this.getOrCreateDeckStationJoint(this.topStations[idx]), 'cable');
        addRawMember(rightTop, this.getOrCreateDeckStationJoint(this.topStations[n - idx]), 'cable');
      }
    }

    // 5. Shallow under-deck stiffening truss (suspended from the deck — NOT anchored to cliffs or riverbed)
    const trussDepth = 1.45;
    const trussNodes: BridgeJoint[] = [];
    for (let i = 1; i < n; i++) {
      const st = this.botStations[i];
      trussNodes.push(addRawJoint(st.x, st.y - trussDepth));
    }
    if (trussNodes.length > 0) {
      addRawMember(this.getOrCreateDeckStationJoint(this.botStations[0]), trussNodes[0], 'steel');
      addRawMember(this.getOrCreateDeckStationJoint(this.botStations[n]), trussNodes[trussNodes.length - 1], 'steel');
      for (let k = 0; k < trussNodes.length; k++) {
        addRawMember(this.getOrCreateDeckStationJoint(this.botStations[k + 1]), trussNodes[k], 'steel');
        if (k + 1 < trussNodes.length) {
          addRawMember(trussNodes[k], trussNodes[k + 1], 'steel');
        }
      }
      const bayCount = trussNodes.length - 1;
      for (let k = 0; k < bayCount; k++) {
        const leftDeck = this.getOrCreateDeckStationJoint(this.botStations[k + 1]);
        const rightDeck = this.getOrCreateDeckStationJoint(this.botStations[k + 2]);
        if (2 * k < bayCount - 1) {
          addRawMember(trussNodes[k], rightDeck, 'steel');
        } else if (2 * k > bayCount - 1) {
          addRawMember(trussNodes[k + 1], leftDeck, 'steel');
        } else {
          addRawMember(trussNodes[k], rightDeck, 'steel');
          addRawMember(trussNodes[k + 1], leftDeck, 'steel');
        }
      }
    }

    this.activeTemplate = 'custom';
    this.rebuildCoupledSystem();
    this.breakable = false;
    this.startTest(true);
    // Start with slower semi ahead and zippier car behind for natural varied speeds
    this.spawnShowcaseVehicle('semi', -2.0);
    this.spawnShowcaseVehicle('car', -13.0);
  }

  /** Spawn an ambient Welcome showcase vehicle using its natural realistic speed. */
  spawnShowcaseVehicle(kind: VehicleKind, xOverride?: number): VehicleState {
    const v = this.spawnVehicle(kind, false);
    if (xOverride !== undefined) {
      v.x = xOverride;
      v.prevX = xOverride;
      for (let a = 0; a < v.spec.axleOffsets.length; a++) {
        v.wheelStates[a].wx = xOverride + v.spec.axleOffsets[a];
      }
    }
    return v;
  }

  loadBareContract(
    levelId: string,
    deckMaterial: DeckMaterialId,
    convoy: ConvoyEntry[],
    stationCount?: number,
    levelOverride?: Partial<BridgeLevel>
  ): void {
    this.loadLevel(levelId);
    if (levelOverride) {
      this.level = {
        ...this.level,
        ...levelOverride,
      };
    }
    this.level.budget = levelOverride?.budget ?? Infinity;
    this.customConvoy = convoy.map((c) => ({ ...c }));
    this.autoComboWaves = false;
    this.budgetOverride = null;
    this.stationCount = Math.max(2, Math.min(16, stationCount ?? this.level.stationCount));
    this.deckMaterialId = deckMaterial;
    this.activeTemplate = 'none';
    this.lastTemplate = 'none';
    this.appliedUniformMaterial = null;
    this.freeJoints = [];
    this.members = [];
    this.deckStationJoints.clear();
    this.buildDeckMeshAndStations(false);
    this.buildLevelAnchors();
    this.rebuildCoupledSystem();
  }

  spawnBonusVehicle(kind: VehicleKind): VehicleState {
    const v = this.spawnVehicle(kind, false);
    v.bonusMultiplier = 1;
    return v;
  }

  spawnBonusConvoy(
    kinds: VehicleKind[],
    multiplier: number,
    badgeLabel?: string
  ): VehicleState[] {
    if (kinds.length === 0) return [];
    if (!this.pendingBonusLaunches) this.pendingBonusLaunches = new Map();
    const launchId = (this.nextLaunchGroupId = (this.nextLaunchGroupId || 1) + 1);
    const loadKg = kinds.reduce((sum, k) => sum + VEHICLE_SPECS[k].mass, 0);
    this.pendingBonusLaunches.set(launchId, { remaining: kinds.length, loadKg, tier: kinds.length });

    const ordered = [...kinds].sort(
      (a, b) => VEHICLE_SPECS[a].speed - VEHICLE_SPECS[b].speed
    );
    const isSolo = kinds.length === 1;
    const spawned: VehicleState[] = [];
    const v0 = this.spawnVehicle(ordered[0], false);
    v0.bonusMultiplier = multiplier;
    v0.bonusMultiplierLocked = true;
    v0.bonusBadgeLabel = badgeLabel;
    v0.isSoloBonus = isSolo;
    v0.launchGroupId = launchId;
    spawned.push(v0);

    const tMeet = Math.max(2.0, (0 - v0.x) / v0.spec.speed);
    for (let i = 1; i < ordered.length; i++) {
      const prev = spawned[i - 1];
      const v = this.spawnVehicle(ordered[i], false);
      v.bonusMultiplier = multiplier;
      v.bonusMultiplierLocked = true;
      v.bonusBadgeLabel = badgeLabel;
      v.isSoloBonus = isSolo;
      v.launchGroupId = launchId;
      const catchUpX = Math.min(
        -v.spec.speed * tMeet,
        prev.x - 0.5 * (prev.spec.length + v.spec.length) - 0.8
      );
      v.x = catchUpX;
      v.prevX = catchUpX;
      for (let a = 0; a < v.spec.axleOffsets.length; a++) {
        v.wheelStates[a].wx = catchUpX + v.spec.axleOffsets[a];
      }
      spawned.push(v);
    }
    return spawned;
  }

  setDeckMaterial(id: DeckMaterialId): void {
    this.deckMaterialId = id;
    if (this.mode === 'test') {
      const dx = this.level.span / this.nx;
      const dy = this.deckThickness / this.ny;
      const baseQ4 = buildQ4SRIElement(dx, dy, {
        ...this.deckMaterial,
        friction: 0.65,
      });
      this.deckElemK0.set(baseQ4.K0);
      this.deckElemMeta = baseQ4.meta;
      this.recomputeNodalMasses();
      this.updateFieldsAndReactions(0);
      return;
    }
    this.buildDeckMeshAndStations(true);
    this.rebuildCoupledSystem();
  }

  private isCompressionPillar(m: BridgeMember, lookup: Map<number, BridgeJoint>): boolean {
    if (m.materialId === 'pier' || m.materialId === 'masonry') return true;
    const ja = lookup.get(m.jointA);
    const jb = lookup.get(m.jointB);
    if (!ja || !jb) return false;
    const isVerticalColumn = Math.abs(jb.x - ja.x) < 0.35 && Math.abs(jb.y - ja.y) > 2.0;
    if (!isVerticalColumn) return false;
    const halfSpan = this.level.span * 0.5;
    const touchesSupport = (j: BridgeJoint) =>
      j.kind === 'anchor' ||
      ((j.kind === 'deck-top' || j.kind === 'deck-bot') && Math.abs(j.x) >= halfSpan - 0.3);
    return touchesSupport(ja) || touchesSupport(jb);
  }

  private applyMaterialToMembers(members: BridgeMember[], materialId: MemberMaterialId): void {
    if (materialId !== 'cable') {
      for (const m of members) m.materialId = materialId;
      return;
    }
    const lookup = this.buildJointLookup();
    for (const m of members) {
      m.materialId = this.isCompressionPillar(m, lookup) ? 'pier' : 'cable';
    }
  }

  applyMemberMaterialToAll(materialId: MemberMaterialId): boolean {
    if (this.members.length === 0) return false;
    this.appliedUniformMaterial = materialId;
    if (this.mode === 'build') {
      this.pushUndo();
      this.applyMaterialToMembers(this.members, materialId);
      this.rebuildCoupledSystem();
      return true;
    }
    this.applyMaterialToMembers(this.members, materialId);
    if (this.savedBlueprint) {
      this.applyMaterialToMembers(this.savedBlueprint.members, materialId);
    }
    this.recomputeNodalMasses();
    this.updateFieldsAndReactions(0);
    return true;
  }

  applyMemberMaterialToScope(
    materialId: MemberMaterialId,
    scope: 'all' | 'top' | 'under'
  ): boolean {
    if (scope === 'all') return this.applyMemberMaterialToAll(materialId);
    if (this.members.length === 0) return false;
    const lookup = this.buildJointLookup();
    const maxLen = MEMBER_MATERIALS[materialId].maxLen + 0.05;
    const targets: BridgeMember[] = [];
    for (const m of this.members) {
      const ja = lookup.get(m.jointA);
      const jb = lookup.get(m.jointB);
      if (!ja || !jb) continue;
      const midY = 0.5 * (ja.y + jb.y);
      const match = scope === 'top' ? midY >= -0.1 : midY < -0.1;
      if (!match) continue;
      const nextMat: MemberMaterialId =
        materialId === 'cable' && this.isCompressionPillar(m, lookup) ? 'pier' : materialId;
      if (nextMat !== materialId || m.restLength <= maxLen) {
        targets.push(m);
      }
    }
    if (targets.length === 0) return false;
    const changed = targets.some((m) => {
      const nextMat: MemberMaterialId =
        materialId === 'cable' && this.isCompressionPillar(m, lookup) ? 'pier' : materialId;
      return m.materialId !== nextMat;
    });
    if (!changed) return false;
    if (this.mode === 'build') this.pushUndo();
    for (const m of targets) {
      m.materialId =
        materialId === 'cable' && this.isCompressionPillar(m, lookup) ? 'pier' : materialId;
    }
    this.appliedUniformMaterial = null;
    if (this.mode === 'build') {
      this.rebuildCoupledSystem();
    } else {
      if (this.savedBlueprint) {
        const bpMap = new Map(this.members.map((m) => [m.id, m.materialId]));
        for (const bm of this.savedBlueprint.members) {
          const nm = bpMap.get(bm.id);
          if (nm) bm.materialId = nm;
        }
      }
      this.recomputeNodalMasses();
      this.updateFieldsAndReactions(0);
    }
    return true;
  }

  paintMemberNear(
    wx: number,
    wy: number,
    materialId: MemberMaterialId,
    maxDist = 0.55
  ): { painted: boolean; reason?: string } {
    if (this.mode === 'test') return { painted: false };
    const lookup = this.buildJointLookup();
    let bestIdx = -1;
    let bestD = maxDist;
    for (let i = 0; i < this.members.length; i++) {
      const m = this.members[i];
      if (m.broken) continue;
      const ja = lookup.get(m.jointA);
      const jb = lookup.get(m.jointB);
      if (!ja || !jb) continue;
      const ex = jb.x - ja.x;
      const ey = jb.y - ja.y;
      const lenSq = ex * ex + ey * ey;
      let t = lenSq > 1e-12 ? ((wx - ja.x) * ex + (wy - ja.y) * ey) / lenSq : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(wx - (ja.x + t * ex), wy - (ja.y + t * ey));
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return { painted: false };
    const m = this.members[bestIdx];
    if (m.materialId === materialId) return { painted: false };
    const mat = MEMBER_MATERIALS[materialId];
    if (m.restLength > mat.maxLen + 0.05) {
      return {
        painted: false,
        reason: `Too long for ${mat.shortName} (max ${mat.maxLen} m)`,
      };
    }
    this.pushUndo();
    m.materialId = materialId;
    this.activeTemplate = 'custom';
    this.appliedUniformMaterial = null;
    this.rebuildCoupledSystem();
    return { painted: true };
  }

  replaceMemberMaterial(from: MemberMaterialId, to: MemberMaterialId): boolean {
    let changed = false;
    for (const m of this.members) {
      if (m.materialId === from) {
        m.materialId = to;
        changed = true;
      }
    }
    if (!changed) return false;
    if (this.appliedUniformMaterial === from) {
      this.appliedUniformMaterial = to;
    } else if (this.appliedUniformMaterial !== to) {
      this.appliedUniformMaterial = null;
    }
    if (this.mode === 'build') {
      this.rebuildCoupledSystem();
    } else {
      if (this.savedBlueprint) {
        for (const m of this.savedBlueprint.members) {
          if (m.materialId === from) m.materialId = to;
        }
      }
      this.recomputeNodalMasses();
      this.updateFieldsAndReactions(0);
    }
    return true;
  }

  private buildDeckMeshAndStations(keepStationJoints = false): void {
    const preset = BRIDGE_RESOLUTION_PRESETS[this.resolution];
    this.nx = preset.nx;
    this.ny = preset.ny;
    this.numDeckNodes = (this.nx + 1) * (this.ny + 1);
    this.numDeckElems = this.nx * this.ny;

    const dx = this.level.span / this.nx;
    const dy = this.deckThickness / this.ny;
    const baseQ4 = buildQ4SRIElement(dx, dy, {
      ...this.deckMaterial,
      friction: 0.65,
    });
    this.deckElemK0.set(baseQ4.K0);
    this.deckElemMeta = baseQ4.meta;

    this.deckElements = new Int32Array(this.numDeckElems * 4);
    this.deckElemBroken = new Uint8Array(this.numDeckElems);
    this.columnCollapsed = new Uint8Array(this.nx);
    this.deckElemFields = [];

    const x0 = -0.5 * this.level.span;
    const y0 = -this.deckThickness;
    let eIdx = 0;
    for (let col = 0; col < this.nx; col++) {
      for (let row = 0; row < this.ny; row++) {
        this.deckElements[eIdx * 4] = this.deckNodeIndex(col, row);
        this.deckElements[eIdx * 4 + 1] = this.deckNodeIndex(col + 1, row);
        this.deckElements[eIdx * 4 + 2] = this.deckNodeIndex(col + 1, row + 1);
        this.deckElements[eIdx * 4 + 3] = this.deckNodeIndex(col, row + 1);
        this.deckElemFields.push({
          vonMises: 0,
          signedStress: 0,
          strainMag: 0,
          sigma1: 0,
          sigma2: 0,
          principalAngle: 0,
          utilization: 0,
          centroidX: x0 + (col + 0.5) * dx,
          centroidY: y0 + (row + 0.5) * dy,
        });
        eIdx++;
      }
    }

    // Mirror-symmetric deck attachment stations across every support count
    this.topStations = [];
    this.botStations = [];
    const sc = this.stationCount;
    const cols = new Array<number>(sc + 1);
    cols[0] = 0;
    cols[sc] = this.nx;
    const half = Math.floor(sc / 2);
    for (let s = 1; s <= half; s++) {
      const c = Math.round((s / sc) * this.nx);
      cols[s] = c;
      cols[sc - s] = this.nx - c;
    }
    if (sc % 2 === 0) {
      cols[half] = Math.round(this.nx / 2);
    }
    for (let s = 0; s <= sc; s++) {
      const col = cols[s];
      const sx = x0 + col * dx;
      this.topStations.push({
        x: sx,
        y: 0,
        kind: 'deck-top',
        deckNodeIndex: this.deckNodeIndex(col, this.ny),
        col,
      });
      this.botStations.push({
        x: sx,
        y: y0,
        kind: 'deck-bot',
        deckNodeIndex: this.deckNodeIndex(col, 0),
        col,
      });
    }

    if (!keepStationJoints) {
      this.deckStationJoints.clear();
    }
  }

  private buildLevelAnchors(): void {
    this.anchorJoints = this.level.anchors.map((a) => ({
      id: this.allocJointId(),
      x: a.x,
      y: a.y,
      fixed: true,
      kind: 'anchor',
    }));
  }

  getOrCreateDeckStationJoint(st: DeckStation): BridgeJoint {
    const key = `${st.kind}:${st.deckNodeIndex}`;
    const existing = this.deckStationJoints.get(key);
    if (existing) return existing;
    const j: BridgeJoint = {
      id: this.allocJointId(),
      x: st.x,
      y: st.y,
      fixed: false,
      kind: st.kind,
      deckNodeIndex: st.deckNodeIndex,
    };
    this.deckStationJoints.set(key, j);
    return j;
  }

  buildJointLookup(): Map<number, BridgeJoint> {
    const map = new Map<number, BridgeJoint>();
    for (const j of this.deckStationJoints.values()) map.set(j.id, j);
    for (const j of this.anchorJoints) map.set(j.id, j);
    for (const j of this.freeJoints) map.set(j.id, j);
    return map;
  }

  getSnapTargets(): BridgeJoint[] {
    const out: BridgeJoint[] = [];
    for (const j of this.anchorJoints) out.push(j);
    for (const j of this.freeJoints) out.push(j);
    for (const j of this.deckStationJoints.values()) out.push(j);
    return out;
  }

  snapPoint(
    wx: number,
    wy: number,
    maxSnapDist = 0.42
  ): { x: number; y: number; existingJoint?: BridgeJoint; station?: DeckStation } {
    let bestJoint: BridgeJoint | undefined;
    let bestStation: DeckStation | undefined;
    let bestD = maxSnapDist;

    for (const a of this.anchorJoints) {
      const d = Math.hypot(a.x - wx, a.y - wy);
      if (d < bestD) {
        bestD = d;
        bestJoint = a;
        bestStation = undefined;
      }
    }
    for (const fj of this.freeJoints) {
      const d = Math.hypot(fj.x - wx, fj.y - wy);
      if (d < bestD) {
        bestD = d;
        bestJoint = fj;
        bestStation = undefined;
      }
    }
    for (const st of this.topStations) {
      const d = Math.hypot(st.x - wx, st.y - wy);
      if (d < bestD) {
        bestD = d;
        bestJoint = this.deckStationJoints.get(`deck-top:${st.deckNodeIndex}`);
        bestStation = st;
      }
    }
    for (const st of this.botStations) {
      const d = Math.hypot(st.x - wx, st.y - wy);
      if (d < bestD) {
        bestD = d;
        bestJoint = this.deckStationJoints.get(`deck-bot:${st.deckNodeIndex}`);
        bestStation = st;
      }
    }

    if (bestJoint) return { x: bestJoint.x, y: bestJoint.y, existingJoint: bestJoint, station: bestStation };
    if (bestStation) return { x: bestStation.x, y: bestStation.y, station: bestStation };

    // Snap to 0.5 m build grid across canyon and inland banks
    const halfSpan = this.level.span * 0.5;
    const gx = Math.max(-(halfSpan + 5.5), Math.min(halfSpan + 5.5, Math.round(wx * 2) / 2));
    let gy = Math.max(-this.level.canyonDepth + 0.5, Math.min(8.0, Math.round(wy * 2) / 2));
    if (Math.abs(gx) > halfSpan && gy < 0) {
      gy = 0;
    }
    return { x: gx, y: gy };
  }

  getCostBreakdown(): {
    supportsCost: number;
    deckCost: number;
    stationsCost: number;
    totalCost: number;
  } {
    let supports = 0;
    for (const m of this.members) {
      supports += m.restLength * MEMBER_MATERIALS[m.materialId].costPerM;
    }
    const supportsCost = Math.round(supports);
    const deckCost = Math.round(this.level.span * this.deckMaterial.costPerM);
    const stationsCost = (this.stationCount + 1) * SUPPORT_POINT_COST;
    return {
      supportsCost,
      deckCost,
      stationsCost,
      totalCost: supportsCost + deckCost + stationsCost,
    };
  }

  getBuildCost(): number {
    return this.getCostBreakdown().totalCost;
  }

  estimateTemplateCost(templateId: TemplateId, downgradeSteelToTimber = false): number {
    if (templateId === 'none') return 0;
    let tmpJointId = -1;
    let tmpMemberId = -1;
    const stationCache = new Map<string, BridgeJoint>();
    const getStationJoint = (st: DeckStation): BridgeJoint => {
      const key = `${st.kind}:${st.deckNodeIndex}`;
      let j = stationCache.get(key);
      if (!j) {
        j = {
          id: tmpJointId--,
          x: st.x,
          y: st.y,
          fixed: false,
          kind: st.kind,
          deckNodeIndex: st.deckNodeIndex,
        };
        stationCache.set(key, j);
      }
      return j;
    };
    const res = buildTemplateMembers(
      this.level,
      templateId,
      this.topStations,
      this.botStations,
      this.anchorJoints,
      getStationJoint,
      () => tmpJointId--,
      () => tmpMemberId--
    );
    let total = 0;
    for (const m of res.members) {
      const matId =
        downgradeSteelToTimber && templateId !== 'pier' && m.materialId === 'steel'
          ? 'timber'
          : m.materialId;
      total += m.restLength * MEMBER_MATERIALS[matId].costPerM;
    }
    return Math.round(total);
  }

  isPointInRestrictedZone(_x: number, y: number): boolean {
    const zone = this.level.clearanceZone;
    if (!zone || zone === 'none') return false;
    if (zone === 'under-only') return y > 0.2;
    if (zone === 'above-only') return y < -this.deckThickness - 0.15;
    return false;
  }

  isMemberInRestrictedZone(ax: number, ay: number, bx: number, by: number): boolean {
    const zone = this.level.clearanceZone;
    if (!zone || zone === 'none') return false;
    return (
      this.isPointInRestrictedZone(ax, ay) ||
      this.isPointInRestrictedZone(bx, by) ||
      this.isPointInRestrictedZone((ax + bx) * 0.5, (ay + by) * 0.5)
    );
  }

  isTemplateAllowed(tpl: TemplateId): boolean {
    const zone = this.level.clearanceZone;
    if (!zone || zone === 'none' || tpl === 'none') return true;
    if (zone === 'under-only') {
      return tpl === 'pier' || tpl === 'howe' || tpl === 'arch';
    }
    if (zone === 'above-only') {
      return (
        tpl === 'warren' ||
        tpl === 'pratt' ||
        tpl === 'tied-arch' ||
        tpl === 'cable-stayed' ||
        tpl === 'suspension'
      );
    }
    return true;
  }

  getConstraintViolation(tpl?: TemplateId): string | null {
    const zone = this.level.clearanceZone;
    if (!zone || zone === 'none') return null;
    if (tpl && this.isTemplateAllowed(tpl)) return null;
    if (zone === 'under-only') return 'Airspace restricted — build under deck';
    if (zone === 'above-only') return 'Shipping channel — build above deck';
    return null;
  }

  getMemberPlacementError(
    rawAx: number,
    rawAy: number,
    rawBx: number,
    rawBy: number,
    materialId: MemberMaterialId
  ): string | null {
    const sa = this.snapPoint(rawAx, rawAy);
    const sb = this.snapPoint(rawBx, rawBy);
    const check = this.validateMember(sa.x, sa.y, sb.x, sb.y, materialId);
    return check.valid ? null : check.reason ?? null;
  }

  validateMember(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    materialId: MemberMaterialId
  ): { valid: boolean; reason?: string; length: number; cost: number } {
    const mat = MEMBER_MATERIALS[materialId];
    const length = Math.hypot(bx - ax, by - ay);
    const cost = Math.round(length * mat.costPerM);
    if (length < 0.3) return { valid: false, reason: 'Too short', length, cost };
    if (length > mat.maxLen) return { valid: false, reason: `Max ${mat.maxLen.toFixed(1)} m`, length, cost };
    if (this.isMemberInRestrictedZone(ax, ay, bx, by)) {
      return {
        valid: false,
        reason: this.getConstraintViolation() ?? 'Restricted clearance zone',
        length,
        cost,
      };
    }
    if (this.customConvoy === null) {
      const effectiveBudget = this.budgetOverride ?? this.level.budget;
      if (this.getBuildCost() + cost > effectiveBudget) {
        return { valid: false, reason: 'Over budget', length, cost };
      }
    }
    return { valid: true, length, cost };
  }

  private cloneBlueprint(): BridgeBlueprint {
    return {
      freeJoints: this.freeJoints.map((j) => ({ ...j })),
      members: this.members.map((m) => ({
        ...m,
        broken: false,
        stress: 0,
        strain: 0,
        utilization: 0,
        axialForce: 0,
        slack: false,
        breakFlash: 0,
      })),
    };
  }

  private pushUndo(): void {
    this.undoStack.push(this.cloneBlueprint());
    if (this.undoStack.length > 30) this.undoStack.shift();
  }

  undo(): void {
    if (this.mode === 'test') this.stopTest();
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.freeJoints = prev.freeJoints;
    this.members = prev.members;
    this.pruneOrphanJoints();
    this.rebuildCoupledSystem();
  }

  private pruneOrphanJoints(): void {
    const used = new Set<number>();
    for (const m of this.members) {
      used.add(m.jointA);
      used.add(m.jointB);
    }
    this.freeJoints = this.freeJoints.filter((j) => used.has(j.id));
    for (const [k, j] of this.deckStationJoints) {
      if (!used.has(j.id)) this.deckStationJoints.delete(k);
    }
  }

  addMember(
    rawAx: number,
    rawAy: number,
    rawBx: number,
    rawBy: number,
    materialId: MemberMaterialId
  ): boolean {
    if (this.mode === 'test') return false;
    const sa = this.snapPoint(rawAx, rawAy);
    const sb = this.snapPoint(rawBx, rawBy);
    const check = this.validateMember(sa.x, sa.y, sb.x, sb.y, materialId);
    if (!check.valid) return false;

    const getOrCreate = (s: ReturnType<BridgeWorld['snapPoint']>): BridgeJoint => {
      if (s.existingJoint) return s.existingJoint;
      if (s.station) return this.getOrCreateDeckStationJoint(s.station);
      const existingFree = this.freeJoints.find((j) => Math.hypot(j.x - s.x, j.y - s.y) < 0.08);
      if (existingFree) return existingFree;
      const fj: BridgeJoint = { id: this.allocJointId(), x: s.x, y: s.y, fixed: false, kind: 'free' };
      this.freeJoints.push(fj);
      return fj;
    };

    this.pushUndo();
    const ja = getOrCreate(sa);
    const jb = getOrCreate(sb);
    if (ja.id === jb.id) {
      this.undoStack.pop();
      return false;
    }

    // Prevent exact duplicate member
    const dup = this.members.some(
      (m) => (m.jointA === ja.id && m.jointB === jb.id) || (m.jointA === jb.id && m.jointB === ja.id)
    );
    if (dup) {
      this.undoStack.pop();
      return false;
    }

    this.members.push({
      id: this.allocMemberId(),
      jointA: ja.id,
      jointB: jb.id,
      materialId,
      restLength: Math.hypot(jb.x - ja.x, jb.y - ja.y),
      broken: false,
      stress: 0,
      strain: 0,
      utilization: 0,
      axialForce: 0,
      slack: false,
      breakFlash: 0,
    });
    this.activeTemplate = 'custom';
    this.appliedUniformMaterial = null;
    this.rebuildCoupledSystem();
    return true;
  }

  removeMemberNear(wx: number, wy: number, maxDist = 0.4): boolean {
    if (this.mode === 'test') return false;
    const lookup = this.buildJointLookup();
    let bestIdx = -1;
    let bestD = maxDist;

    for (let i = 0; i < this.members.length; i++) {
      const m = this.members[i];
      const ja = lookup.get(m.jointA);
      const jb = lookup.get(m.jointB);
      if (!ja || !jb) continue;
      const ex = jb.x - ja.x;
      const ey = jb.y - ja.y;
      const lenSq = ex * ex + ey * ey;
      let t = lenSq > 1e-12 ? ((wx - ja.x) * ex + (wy - ja.y) * ey) / lenSq : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(wx - (ja.x + t * ex), wy - (ja.y + t * ey));
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) return false;
    this.pushUndo();
    this.members.splice(bestIdx, 1);
    this.activeTemplate = 'custom';
    this.appliedUniformMaterial = null;
    this.pruneOrphanJoints();
    this.rebuildCoupledSystem();
    return true;
  }

  applyTemplate(templateId: TemplateId, pushUndoState = true): void {
    if (this.mode === 'test') this.stopTest();
    if (pushUndoState) this.pushUndo();
    this.activeTemplate = templateId;
    this.lastTemplate = templateId;
    this.appliedUniformMaterial = null;
    this.deckStationJoints.clear();
    const res = buildTemplateMembers(
      this.level,
      templateId,
      this.topStations,
      this.botStations,
      this.anchorJoints,
      (st) => this.getOrCreateDeckStationJoint(st),
      this.allocJointId,
      this.allocMemberId
    );
    this.freeJoints = res.freeJoints;
    this.members = res.members;
    this.pruneOrphanJoints();
    this.rebuildCoupledSystem();
  }

  clearUserStructure(): void {
    if (this.mode === 'test') this.stopTest();
    this.pushUndo();
    this.activeTemplate = 'none';
    this.lastTemplate = 'none';
    this.appliedUniformMaterial = null;
    this.freeJoints = [];
    this.members = [];
    this.deckStationJoints.clear();
    this.rebuildCoupledSystem();
  }

  private recomputeNodalMasses(): void {
    this.mass.fill(0);
    const dx = this.level.span / this.nx;
    const dy = this.deckThickness / this.ny;
    const elemMass = dx * dy * this.deckMaterial.density;
    const m4 = elemMass * 0.25;
    for (let e = 0; e < this.numDeckElems; e++) {
      this.mass[this.deckElements[e * 4]] += m4;
      this.mass[this.deckElements[e * 4 + 1]] += m4;
      this.mass[this.deckElements[e * 4 + 2]] += m4;
      this.mass[this.deckElements[e * 4 + 3]] += m4;
    }

    // Baseline mass for extra free/anchor joints so isolated nodes are never singular
    for (let ni = this.numDeckNodes; ni < this.numNodes; ni++) {
      this.mass[ni] = 15;
    }

    // Add unbroken member half-masses to their endpoint nodes
    for (const m of this.members) {
      if (m.broken) continue;
      const mat = MEMBER_MATERIALS[m.materialId];
      const mHalf = 0.5 * m.restLength * mat.area * mat.density;
      const na = this.jointToNode.get(m.jointA);
      const nb = this.jointToNode.get(m.jointB);
      if (na !== undefined) this.mass[na] += mHalf;
      if (nb !== undefined) this.mass[nb] += mHalf;
    }
  }

  private rebuildCoupledSystem(): void {
    this.jointToNode.clear();
    this.supports = [];

    const extraJoints: BridgeJoint[] = [...this.freeJoints, ...this.anchorJoints];
    this.numNodes = this.numDeckNodes + extraJoints.length;
    const nDof = this.numNodes * 2;

    this.restPos = new Float64Array(nDof);
    this.pos = new Float64Array(nDof);
    this.vel = new Float64Array(nDof);
    this.mass = new Float64Array(this.numNodes);

    const dx = this.level.span / this.nx;
    const dy = this.deckThickness / this.ny;
    const x0 = -0.5 * this.level.span;
    const y0 = -this.deckThickness;

    for (let col = 0; col <= this.nx; col++) {
      for (let row = 0; row <= this.ny; row++) {
        const idx = this.deckNodeIndex(col, row);
        const x = x0 + col * dx;
        const y = y0 + row * dy;
        this.restPos[idx * 2] = x;
        this.restPos[idx * 2 + 1] = y;
        this.pos[idx * 2] = x;
        this.pos[idx * 2 + 1] = y;
      }
    }

    for (const j of this.deckStationJoints.values()) {
      if (j.deckNodeIndex !== undefined) {
        this.jointToNode.set(j.id, j.deckNodeIndex);
      }
    }

    for (let i = 0; i < extraJoints.length; i++) {
      const j = extraJoints[i];
      const ni = this.numDeckNodes + i;
      this.jointToNode.set(j.id, ni);
      this.restPos[ni * 2] = j.x;
      this.restPos[ni * 2 + 1] = j.y;
      this.pos[ni * 2] = j.x;
      this.pos[ni * 2 + 1] = j.y;
      if (j.fixed) {
        this.supports.push({ nodeIndex: ni, fixX: true, fixY: true, kind: 'anchor' });
      }
    }

    this.recomputeNodalMasses();

    // Adaptive deck bedrock abutment supports:
    // Use symmetric pin–pin bearings when braced into both lower cliff sockets (Howe, Arch, custom cliff-braced),
    // keeping textbook pin–roller bearings for bare decks and unanchored trusses.
    const usedAnchorIds = new Set<number>();
    for (const m of this.members) {
      usedAnchorIds.add(m.jointA);
      usedAnchorIds.add(m.jointB);
    }
    const halfSpan = this.level.span * 0.5;
    const hasLeftCliffTie = this.anchorJoints.some(
      (a) => usedAnchorIds.has(a.id) && a.x <= -halfSpan + 0.5 && a.y < -0.5
    );
    const hasRightCliffTie = this.anchorJoints.some(
      (a) => usedAnchorIds.has(a.id) && a.x >= halfSpan - 0.5 && a.y < -0.5
    );
    const symmetricPinnedAbutments = hasLeftCliffTie && hasRightCliffTie;

    this.supports.push({ nodeIndex: this.deckNodeIndex(0, 0), fixX: true, fixY: true, kind: 'pin' });
    this.supports.push({
      nodeIndex: this.deckNodeIndex(this.nx, 0),
      fixX: symmetricPinnedAbutments,
      fixY: true,
      kind: symmetricPinnedAbutments ? 'pin' : 'roller',
    });

    // Compute Skyline profile from Q4 deck elements + user members
    const pairs: [number, number][] = [];
    for (let e = 0; e < this.numDeckElems; e++) {
      const n0 = this.deckElements[e * 4];
      const n1 = this.deckElements[e * 4 + 1];
      const n2 = this.deckElements[e * 4 + 2];
      const n3 = this.deckElements[e * 4 + 3];
      const ns = [n0, n1, n2, n3];
      for (let a = 0; a < 4; a++) {
        for (let b = a; b < 4; b++) {
          pairs.push([ns[a] * 2, ns[b] * 2 + 1]);
          pairs.push([ns[a] * 2 + 1, ns[b] * 2]);
          pairs.push([ns[a] * 2, ns[b] * 2]);
          pairs.push([ns[a] * 2 + 1, ns[b] * 2 + 1]);
        }
      }
    }
    for (const m of this.members) {
      const na = this.jointToNode.get(m.jointA);
      const nb = this.jointToNode.get(m.jointB);
      if (na === undefined || nb === undefined) continue;
      pairs.push([na * 2, nb * 2]);
      pairs.push([na * 2, nb * 2 + 1]);
      pairs.push([na * 2 + 1, nb * 2]);
      pairs.push([na * 2 + 1, nb * 2 + 1]);
    }

    const firstCol = computeSkylineProfile(nDof, pairs);
    this.solver = new SkylineCholesky(nDof, firstCol);
    this.fInt = new Float64Array(nDof);
    this.fExt = new Float64Array(nDof);
    this.rhs = new Float64Array(nDof);
    this.dv = new Float64Array(nDof);
    this.Kv = new Float64Array(nDof);

    this.deckElemBroken.fill(0);
    this.columnCollapsed.fill(0);
    this.deckWaterSplashed = new Uint8Array(this.nx + 1);
    this.debris = [];
    this.tollPopups = [];
    this.nextSecondaryBreakAt = 0;
    this.nodeReactionMap.clear();
    this.smoothedReactions.clear();
    this.deckPeakStress = 0;
    this.deckPeakUtil = 0;
    this.deckMaxDeflection = 0;
    this.membersPeakStress = 0;
    this.membersPeakUtil = 0;
    this.brokenMemberCount = 0;
    this.brokenDeckElemCount = 0;
    this.firstFailurePos = null;
    this.updateFieldsAndReactions(0);
  }

  startTest(autoSpawnConvoy = true): void {
    this.savedBlueprint = this.cloneBlueprint();
    this.mode = 'test';
    this.outcome = 'running';
    this.vehicles = [];
    this.debris = [];
    this.splashes = [];
    this.tollsEarned = 0;
    this.bonusTollsEarned = 0;
    this.passedSoloBonusKinds = [];
    this.maxPassedConvoyLoadKg = 0;
    this.maxPassedByTierKg = {};
    this.pendingBonusLaunches?.clear();
    this.tollPopups = [];
    this.nextSecondaryBreakAt = 0;
    this.comboWave = 0;
    this.comboPending = [];
    this.nextComboWaveAt = 0;
    this.convoySpawned = this.activeConvoy.map(() => !autoSpawnConvoy);
    this.testElapsedSec = 0;
    this.firstFailurePos = null;
    this.rebuildCoupledSystem();
  }

  stopTest(): void {
    this.mode = 'build';
    this.outcome = 'idle';
    this.vehicles = [];
    this.debris = [];
    this.splashes = [];
    this.tollsEarned = 0;
    this.bonusTollsEarned = 0;
    this.passedSoloBonusKinds = [];
    this.maxPassedConvoyLoadKg = 0;
    this.maxPassedByTierKg = {};
    this.pendingBonusLaunches?.clear();
    this.tollPopups = [];
    this.nextSecondaryBreakAt = 0;
    this.comboWave = 0;
    this.comboPending = [];
    this.nextComboWaveAt = 0;
    this.convoySpawned = [];
    this.testElapsedSec = 0;
    if (this.savedBlueprint) {
      this.freeJoints = this.savedBlueprint.freeJoints.map((j) => ({ ...j }));
      this.members = this.savedBlueprint.members.map((m) => ({
        ...m,
        broken: false,
        stress: 0,
        strain: 0,
        utilization: 0,
        axialForce: 0,
        slack: false,
        breakFlash: 0,
      }));
      this.savedBlueprint = null;
    } else {
      for (const m of this.members) {
        m.broken = false;
        m.stress = 0;
        m.strain = 0;
        m.utilization = 0;
        m.axialForce = 0;
        m.slack = false;
        m.breakFlash = 0;
      }
    }
    this.rebuildCoupledSystem();
  }

  spawnVehicle(kind: VehicleKind, fromConvoy = false): VehicleState {
    const spec = VEHICLE_SPECS[kind];
    const defaultLeft = -0.5 * this.level.span - 11.5;
    const leftEdge =
      this.visibleLeftWorldX !== null
        ? Math.min(this.visibleLeftWorldX, -0.5 * this.level.span - 8.0)
        : defaultLeft;
    let startX = leftEdge - spec.length * 0.65 - 1.2;
    for (const existing of this.vehicles) {
      if (!existing.crashed && existing.x < startX + 0.5 * (existing.spec.length + spec.length) + 2.2) {
        startX = Math.min(startX, existing.x - 0.5 * (existing.spec.length + spec.length) - 2.4);
      }
    }
    const staticSag = Math.min(0.08, spec.wheelRadius * 0.28);
    const startY = spec.wheelRadius - spec.wheelAttachY - staticSag * 0.85;
    const v: VehicleState = {
      id: this.nextVehicleId++,
      kind,
      spec,
      x: startX,
      y: startY,
      angle: 0,
      vx: spec.speed,
      vy: 0,
      omega: 0,
      wheelSpin: 0,
      prevX: startX,
      prevY: startY,
      prevAngle: 0,
      prevWheelSpin: 0,
      driveEffort: 0.45,
      braking: false,
      wheelStates: spec.axleOffsets.map((ox) => ({
        wx: startX + ox,
        wy: startY + spec.wheelAttachY,
        roadY: 0,
        comp: staticSag * 0.85,
        grounded: true,
        hubLocalY: spec.wheelAttachY + staticSag * 0.85,
        loadN: (spec.mass * BRIDGE_GRAVITY) / spec.axleOffsets.length,
      })),
      fromConvoy,
      passed: false,
      crashed: false,
    };
    this.vehicles.push(v);
    return v;
  }

  /**
   * Sample top road surface at world X coordinate.
   * Returns null deck nodes on solid cliff approaches, or collapsed: true if deck column broke through.
   */
  private sampleDeckSurface(wx: number): {
    collapsed: boolean;
    roadY: number;
    nx: number;
    ny: number;
    nodeL: number;
    nodeR: number;
    u: number;
  } {
    const halfSpan = 0.5 * this.level.span;
    if (wx < -halfSpan || wx > halfSpan) {
      return { collapsed: false, roadY: 0, nx: 0, ny: 1, nodeL: -1, nodeR: -1, u: 0 };
    }

    const pos = this.pos;
    // Search deck top segment covering wx (fast guess from rest x, then local adjust)
    let col = Math.floor(((wx + halfSpan) / this.level.span) * this.nx);
    col = Math.max(0, Math.min(this.nx - 1, col));

    for (let step = 0; step < 6; step++) {
      const nl = this.deckNodeIndex(col, this.ny);
      const nr = this.deckNodeIndex(col + 1, this.ny);
      const xl = pos[nl * 2];
      const xr = pos[nr * 2];
      if (wx < xl && col > 0) col--;
      else if (wx > xr && col < this.nx - 1) col++;
      else break;
    }

    if (this.columnCollapsed[col]) {
      return { collapsed: true, roadY: -999, nx: 0, ny: 1, nodeL: -1, nodeR: -1, u: 0 };
    }

    const nodeL = this.deckNodeIndex(col, this.ny);
    const nodeR = this.deckNodeIndex(col + 1, this.ny);
    const xl = pos[nodeL * 2];
    const yl = pos[nodeL * 2 + 1];
    const xr = pos[nodeR * 2];
    const yr = pos[nodeR * 2 + 1];
    const dx = xr - xl;
    const dy = yr - yl;
    const u = Math.abs(dx) > 1e-6 ? Math.max(0, Math.min(1, (wx - xl) / dx)) : 0.5;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    return {
      collapsed: false,
      roadY: yl + u * dy,
      nx: ny >= 0 ? nx : -nx,
      ny: ny >= 0 ? ny : -ny,
      nodeL,
      nodeR,
      u,
    };
  }

  step(frameDt: number, substeps = 2): void {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const clampedFrameDt = Math.min(Math.max(frameDt, 1e-4), 1 / 30);
    const dt = clampedFrameDt / substeps;

    if (this.mode === 'test') {
      for (const v of this.vehicles) {
        v.prevX = v.x;
        v.prevY = v.y;
        v.prevAngle = v.angle;
        v.prevWheelSpin = v.wheelSpin;
      }
      for (let s = 0; s < substeps; s++) {
        this.substep(dt, s === substeps - 1, clampedFrameDt);
      }
    }

    const t1 = typeof performance !== 'undefined' ? performance.now() : 0;
    this.lastStepMs = t1 - t0;
  }

  substep(dt: number, updateFields = true, fieldDt = dt * 2): void {
    const solver = this.solver;
    if (!solver) return;

    this.testElapsedSec += dt;

    // Spawn scheduled convoy vehicles (pause new spawns if the bridge has collapsed)
    const bridgeCollapsedNow = this.outcome === 'failed' || this.columnCollapsed.some((c) => c !== 0);
    if (!bridgeCollapsedNow) {
      const convoy = this.activeConvoy;
      for (let i = 0; i < convoy.length; i++) {
        if (!this.convoySpawned[i] && this.testElapsedSec >= convoy[i].delaySec) {
          this.convoySpawned[i] = true;
          this.spawnVehicle(convoy[i].kind, true);
        }
      }
    }

    // After the base convoy passes, launch escalating multi-vehicle combination waves
    if (this.outcome === 'passed' && this.autoComboWaves) {
      if (this.nextComboWaveAt === 0) {
        this.nextComboWaveAt = this.testElapsedSec + 1.0;
      }
      if (this.testElapsedSec >= this.nextComboWaveAt) {
        const waveKinds = COMBO_WAVES[this.comboWave % COMBO_WAVES.length];
        this.comboWave++;
        for (let idx = 0; idx < waveKinds.length; idx++) {
          this.comboPending.push({
            kind: waveKinds[idx],
            spawnAt: this.testElapsedSec + idx * 1.4,
          });
        }
        this.nextComboWaveAt = this.testElapsedSec + 8.5 + waveKinds.length * 1.6;
      }
      for (let i = this.comboPending.length - 1; i >= 0; i--) {
        if (this.testElapsedSec >= this.comboPending[i].spawnAt) {
          const entry = this.comboPending.splice(i, 1)[0];
          this.spawnVehicle(entry.kind, false);
        }
      }
    }

    const nNodes = this.numNodes;
    const nDof = nNodes * 2;
    const pos = this.pos;
    const restPos = this.restPos;
    const vel = this.vel;
    const mass = this.mass;
    const fInt = this.fInt;
    const fExt = this.fExt;
    const Kv = this.Kv;
    const rhs = this.rhs;
    const dv = this.dv;

    const alphaM = 0.9;
    const alphaK = 0.004;
    const kScale = dt * (alphaK + dt);
    const kvScale = alphaK + dt;
    const mScale = 1 + dt * alphaM;

    solver.zero();
    fInt.fill(0);
    fExt.fill(0);
    Kv.fill(0);

    // Lumped mass, gravity, and hydrodynamic drag/buoyancy on submerged deck nodes
    const waterY = this.level.waterY;
    for (let i = 0; i < nNodes; i++) {
      const ix = i * 2;
      const iy = ix + 1;
      const m = mass[i];
      const md = mScale * m;
      solver.add(ix, ix, md);
      solver.add(iy, iy, md);
      fExt[iy] -= m * BRIDGE_GRAVITY;

      if (i < this.numDeckNodes && pos[iy] < waterY) {
        const depth = Math.min(2.0, waterY - pos[iy]);
        // Hydrodynamic buoyancy & drag slow falling deck slabs naturally in the river
        const buoy = Math.min(m * BRIDGE_GRAVITY * 0.72, m * BRIDGE_GRAVITY * (0.35 + depth * 0.25));
        fExt[iy] += buoy;
        fExt[ix] -= m * 3.8 * vel[ix];
        fExt[iy] -= m * 5.2 * vel[iy];

        if (vel[iy] < -1.5) {
          const col = Math.min(this.nx, Math.floor(i / (this.ny + 1)));
          if (this.deckWaterSplashed[col] === 0) {
            for (let c = Math.max(0, col - 2); c <= Math.min(this.nx, col + 2); c++) {
              this.deckWaterSplashed[c] = 1;
            }
            this.addWaterSplash(pos[ix], Math.min(1.8, Math.max(0.75, Math.abs(vel[iy]) * 0.28)));
          }
        }
      }
    }

    // 1. Assemble Q4 SRI deck elements
    const elements = this.deckElements;
    const meta = this.deckElemMeta!;
    const K0 = this.deckElemK0;
    for (let e = 0; e < this.numDeckElems; e++) {
      if (this.deckElemBroken[e]) continue;
      q4Nodes[0] = elements[e * 4];
      q4Nodes[1] = elements[e * 4 + 1];
      q4Nodes[2] = elements[e * 4 + 2];
      q4Nodes[3] = elements[e * 4 + 3];

      for (let a = 0; a < 4; a++) {
        const ni = q4Nodes[a] * 2;
        q4Xe[a * 2] = restPos[ni];
        q4Xe[a * 2 + 1] = restPos[ni + 1];
        q4xe[a * 2] = pos[ni];
        q4xe[a * 2 + 1] = pos[ni + 1];
      }

      const F = computeQ4CenterF(q4xe, meta);
      const R = polarDecomp2x2(F.f00, F.f01, F.f10, F.f11);
      corotationalElementStep(4, K0, R.c, R.s, q4xe, q4Xe, q4Rot, q4FLoc, q4FOut, q4Krot);

      for (let a = 0; a < 4; a++) {
        const gi = q4Nodes[a] * 2;
        fInt[gi] += q4FOut[a * 2];
        fInt[gi + 1] += q4FOut[a * 2 + 1];
        let kvx = 0;
        let kvy = 0;
        for (let b = 0; b < 4; b++) {
          const gj = q4Nodes[b] * 2;
          const r0 = a * 2;
          const c0 = b * 2;
          const k00 = q4Krot[r0 * 8 + c0];
          const k01 = q4Krot[r0 * 8 + c0 + 1];
          const k10 = q4Krot[(r0 + 1) * 8 + c0];
          const k11 = q4Krot[(r0 + 1) * 8 + c0 + 1];
          if (b > a) {
            solver.add(gi, gj, kScale * k00);
            solver.add(gi, gj + 1, kScale * k01);
            solver.add(gi + 1, gj, kScale * k10);
            solver.add(gi + 1, gj + 1, kScale * k11);
          } else if (b === a) {
            solver.add(gi, gi, kScale * k00);
            solver.add(gi + 1, gi, kScale * k10);
            solver.add(gi + 1, gi + 1, kScale * k11);
          }
          const bjvx = vel[gj];
          const bjvy = vel[gj + 1];
          kvx += k00 * bjvx + k01 * bjvy;
          kvy += k10 * bjvx + k11 * bjvy;
        }
        Kv[gi] += kvx;
        Kv[gi + 1] += kvy;
      }
    }

    // 2. Assemble corotational truss / cable / pier members
    for (let mi = 0; mi < this.members.length; mi++) {
      const m = this.members[mi];
      if (m.broken) continue;
      const na = this.jointToNode.get(m.jointA);
      const nb = this.jointToNode.get(m.jointB);
      if (na === undefined || nb === undefined) continue;

      const ia = na * 2;
      const ib = nb * 2;
      const dx = pos[ib] - pos[ia];
      const dy = pos[ib + 1] - pos[ia + 1];
      const L = Math.hypot(dx, dy);
      if (L < 1e-6) continue;

      const mat = MEMBER_MATERIALS[m.materialId];
      const eps = (L - m.restLength) / m.restLength;
      if (mat.tensionOnly && eps <= 0) {
        m.slack = true;
        m.strain = eps;
        m.stress = 0;
        m.axialForce = 0;
        m.utilization = 0;
        continue;
      }

      m.slack = false;
      const ux = dx / L;
      const uy = dy / L;
      const sigma = mat.youngsModulus * eps;
      const force = sigma * mat.area;

      m.strain = eps;
      m.stress = sigma;
      m.axialForce = force;

      const fx = force * ux;
      const fy = force * uy;
      fInt[ia] += fx;
      fInt[ia + 1] += fy;
      fInt[ib] -= fx;
      fInt[ib + 1] -= fy;

      const kAx = (mat.youngsModulus * mat.area) / m.restLength;
      const kGeo = force > 0 ? force / L : 0;
      const k00 = kAx * ux * ux + kGeo * uy * uy;
      const k01 = (kAx - kGeo) * ux * uy;
      const k11 = kAx * uy * uy + kGeo * ux * ux;

      const sk00 = kScale * k00;
      const sk01 = kScale * k01;
      const sk11 = kScale * k11;

      solver.add(ia, ia, sk00);
      solver.add(ia + 1, ia, sk01);
      solver.add(ia + 1, ia + 1, sk11);

      solver.add(ib, ib, sk00);
      solver.add(ib + 1, ib, sk01);
      solver.add(ib + 1, ib + 1, sk11);

      solver.add(ia, ib, -sk00);
      solver.add(ia, ib + 1, -sk01);
      solver.add(ia + 1, ib, -sk01);
      solver.add(ia + 1, ib + 1, -sk11);

      const dvx = vel[ia] - vel[ib];
      const dvy = vel[ia + 1] - vel[ib + 1];
      const kvx = k00 * dvx + k01 * dvy;
      const kvy = k01 * dvx + k11 * dvy;
      Kv[ia] += kvx;
      Kv[ia + 1] += kvy;
      Kv[ib] -= kvx;
      Kv[ib + 1] -= kvy;
    }

    // 3. Vehicle dynamics & equal-and-opposite suspension forces onto deck nodes
    this.stepVehicles(dt, fExt);

    // Build RHS & apply Dirichlet supports
    for (let i = 0; i < nNodes; i++) {
      const ix = i * 2;
      const iy = ix + 1;
      const m = mass[i];
      rhs[ix] = dt * (fExt[ix] + fInt[ix] - alphaM * m * vel[ix] - kvScale * Kv[ix]);
      rhs[iy] = dt * (fExt[iy] + fInt[iy] - alphaM * m * vel[iy] - kvScale * Kv[iy]);
    }

    for (const s of this.supports) {
      if (s.detached) continue;
      const ix = s.nodeIndex * 2;
      const iy = ix + 1;
      if (s.fixX) {
        solver.setDirichlet(ix);
        rhs[ix] = 0;
      }
      if (s.fixY) {
        solver.setDirichlet(iy);
        rhs[iy] = 0;
      }
    }

    solver.factorize();
    solver.solve(rhs, dv);

    for (let i = 0; i < nDof; i++) {
      let nv = vel[i] + dv[i];
      if (!Number.isFinite(nv)) nv = 0;
      else if (nv > MAX_SPEED) nv = MAX_SPEED;
      else if (nv < -MAX_SPEED) nv = -MAX_SPEED;
      vel[i] = nv;
      pos[i] += dt * nv;
    }

    for (const s of this.supports) {
      if (s.detached) continue;
      const ix = s.nodeIndex * 2;
      const iy = ix + 1;
      if (s.fixX) {
        pos[ix] = restPos[ix];
        vel[ix] = 0;
      }
      if (s.fixY) {
        pos[iy] = restPos[iy];
        vel[iy] = 0;
      }
    }

    if (updateFields) {
      this.updateFieldsAndReactions(fieldDt);
      this.checkFailuresAndOutcome();
    }
  }

  private stepVehicles(dt: number, fExt: Float64Array): void {
    const pos = this.pos;
    const vel = this.vel;
    const halfSpan = 0.5 * this.level.span;
    const exitX = halfSpan + 4.8;
    const rightBoundBase =
      this.visibleRightWorldX !== null
        ? Math.max(this.visibleRightWorldX, halfSpan + 12.0)
        : halfSpan + 14.0;

    // Detect collapsed deck gap so approaching vehicles brake & queue safely
    let hasCollapsedDeck = false;
    for (let col = 0; col < this.nx; col++) {
      if (this.columnCollapsed[col]) {
        hasCollapsedDeck = true;
        break;
      }
    }
    const bridgeCollapsed = this.outcome === 'failed' || hasCollapsedDeck;

    // Track peak simultaneous-load bonus multiplier for manually dispatched bonus vehicles
    if (!this.autoComboWaves) {
      const onBridge = this.vehicles.filter(
        (u) =>
          !u.crashed &&
          !u.passed &&
          u.x + u.spec.length * 0.45 >= -halfSpan &&
          u.x - u.spec.length * 0.45 <= halfSpan
      );
      if (onBridge.length >= 2) {
        const mult = onBridge.length >= 3 ? 2.0 : 1.5;
        for (const u of onBridge) {
          if (!u.fromConvoy && !u.bonusMultiplierLocked) {
            u.bonusMultiplier = Math.max(u.bonusMultiplier ?? 1, mult);
          }
        }
      }
    }

    for (let vi = this.vehicles.length - 1; vi >= 0; vi--) {
      const v = this.vehicles[vi];
      if (v.crashed) continue;
      const spec = v.spec;
      const offscreenRightX = rightBoundBase + spec.length + 3.0;
      if (v.passed && v.x > offscreenRightX) {
        if (!v.fromConvoy) {
          this.vehicles.splice(vi, 1);
        }
        continue;
      }

      // Compute emergency braking & queue target for vehicles yet to cross onto a collapsed bridge
      const frontX = v.x + spec.length * 0.5;
      const baseSpeed = v.speedOverride ?? spec.speed;
      let shouldBrake = false;
      let targetSpeed = baseSpeed;
      let stopFrontX = -halfSpan - 1.0;
      if (bridgeCollapsed && v.x < -halfSpan) {
        for (let oi = 0; oi < this.vehicles.length; oi++) {
          if (oi === vi) continue;
          const other = this.vehicles[oi];
          if (other.crashed) continue;
          if (other.x > v.x && other.x < -halfSpan + 2.0) {
            stopFrontX = Math.min(stopFrontX, other.x - other.spec.length * 0.5 - 1.4);
          }
        }
        const distToStop = stopFrontX - frontX;
        const triggerDist = Math.max(6.0, (v.vx * v.vx) / 5.0 + 2.0);
        if (distToStop <= triggerDist) {
          shouldBrake = true;
          targetSpeed =
            distToStop <= 0.45
              ? 0
              : Math.min(baseSpeed, Math.sqrt(Math.max(0, 5.6 * (distToStop - 0.45))));
        }
      }
      v.braking = shouldBrake;

      const nAxles = spec.axleOffsets.length;
      const mPerAxle = spec.mass / nAxles;
      const staticSag = Math.min(0.08, spec.wheelRadius * 0.28);
      const restChassisY = spec.wheelRadius - spec.wheelAttachY - staticSag * 0.85;
      const trappedInCollapse =
        bridgeCollapsed &&
        !v.passed &&
        v.x > -halfSpan &&
        v.x < halfSpan + spec.length * 0.35 &&
        (v.y < restChassisY - 0.25 || Math.abs(v.angle) > 0.20);
      const kSusp = (mPerAxle * BRIDGE_GRAVITY) / staticSag;
      const cSusp = 2 * 0.78 * Math.sqrt(kSusp * mPerAxle);
      const maxFn = mPerAxle * BRIDGE_GRAVITY * 3.5;
      const invMass = 1 / spec.mass;
      const inertia = (spec.mass * (spec.length * spec.length + spec.height * spec.height)) / 11;
      const invInertia = 1 / Math.max(inertia, 500);

      const vSub = dt > 0.01 ? 2 : 1;
      const vDt = dt / vSub;
      const forceScale = 1 / vSub;

      for (let vs = 0; vs < vSub; vs++) {
        let sumFx = 0;
        let sumFy = -spec.mass * BRIDGE_GRAVITY;
        let sumTau = 0;
        let sumAbsFt = 0;
        let sumMaxFt = 0;

        const ca = Math.cos(v.angle);
        const sa = Math.sin(v.angle);

        for (let a = 0; a < nAxles; a++) {
          const lx = spec.axleOffsets[a];
          const ly = spec.wheelAttachY;
          const rx = ca * lx - sa * ly;
          const ry = sa * lx + ca * ly;
          const wx = v.x + rx;
          const wy = v.y + ry;

          const ws = v.wheelStates[a];
          ws.wx = wx;
          ws.wy = wy;

          const surf = this.sampleDeckSurface(wx);
          ws.roadY = surf.roadY;

          if (surf.collapsed || (surf.nodeL < 0 && wy < -0.15)) {
            ws.comp = 0;
            ws.grounded = false;
            ws.loadN = 0;
            const droopTarget = spec.wheelAttachY - spec.wheelRadius * 0.35;
            ws.hubLocalY += (droopTarget - ws.hubLocalY) * Math.min(1, vDt * 14);
            continue;
          }

          const comp = surf.roadY + spec.wheelRadius - wy;
          if (comp <= 0) {
            ws.comp = 0;
            ws.grounded = false;
            ws.loadN = 0;
            const droopTarget = spec.wheelAttachY - spec.wheelRadius * 0.35;
            ws.hubLocalY += (droopTarget - ws.hubLocalY) * Math.min(1, vDt * 14);
            continue;
          }

          ws.comp = comp;
          ws.grounded = true;
          // Articulated wheel hub rides smoothly on the deformed deck surface, clamped at bump-stop
          const hubTarget = spec.wheelAttachY + Math.min(spec.wheelRadius * 0.55, comp);
          ws.hubLocalY += (hubTarget - ws.hubLocalY) * Math.min(1, vDt * 32);

          // Wheel point velocity on vehicle
          const vpx = v.vx - v.omega * ry;
          const vpy = v.vy + v.omega * rx;

          // Road surface velocity at contact
          let rvx = 0;
          let rvy = 0;
          if (surf.nodeL >= 0) {
            const w1 = 1 - surf.u;
            const w2 = surf.u;
            rvx = w1 * vel[surf.nodeL * 2] + w2 * vel[surf.nodeR * 2];
            rvy = w1 * vel[surf.nodeL * 2 + 1] + w2 * vel[surf.nodeR * 2 + 1];
          }

          const relX = vpx - rvx;
          const relY = vpy - rvy;
          const vRelN = relX * surf.nx + relY * surf.ny;
          const tx = surf.ny;
          const ty = -surf.nx;
          const vRelT = relX * tx + relY * ty;

          const fn = Math.min(maxFn, Math.max(0, kSusp * comp - cSusp * vRelN));
          ws.loadN = fn;
          let ft: number;
          const steepCollapsedSlope = bridgeCollapsed && surf.nodeL >= 0 && ty > 0.16;
          if (trappedInCollapse || steepCollapsedSlope) {
            // Lose climb traction on broken/steep collapsed slabs so gravity drags back into the river
            const maxSlide = 0.12 * fn;
            ft = Math.max(-maxSlide, Math.min(maxSlide, -mPerAxle * 1.5 * vRelT));
          } else if (shouldBrake) {
            const maxFt = 0.95 * fn;
            const kBrake = mPerAxle * 14.0;
            if (targetSpeed <= 0.05) {
              const rawFt = -kBrake * vRelT;
              ft = Math.max(-maxFt, Math.min(maxFt * 0.35, rawFt));
            } else {
              const rawFt = kBrake * (targetSpeed - vRelT);
              ft = Math.max(-maxFt, Math.min(0, rawFt));
            }
            sumMaxFt += maxFt;
          } else {
            const maxFt = 0.65 * fn;
            const kDrive = mPerAxle * 3.8;
            const rawFt = kDrive * (targetSpeed - vRelT);
            ft = Math.max(-maxFt, Math.min(maxFt, rawFt));
            sumAbsFt += Math.abs(ft);
            sumMaxFt += maxFt;
          }

          const fx = fn * surf.nx + ft * tx;
          const fy = fn * surf.ny + ft * ty;

          sumFx += fx;
          sumFy += fy;
          sumTau += rx * fy - ry * fx;

          // Equal & opposite load onto bridge deck top nodes (averaged across internal substeps)
          if (surf.nodeL >= 0) {
            const w1 = (1 - surf.u) * forceScale;
            const w2 = surf.u * forceScale;
            fExt[surf.nodeL * 2] -= w1 * fx;
            fExt[surf.nodeL * 2 + 1] -= w1 * fy;
            fExt[surf.nodeR * 2] -= w2 * fx;
            fExt[surf.nodeR * 2 + 1] -= w2 * fy;
          }
        }

        const instEffort =
          shouldBrake || trappedInCollapse ? 0 : sumMaxFt > 1 ? Math.min(1, sumAbsFt / (sumMaxFt * 0.45)) : 0;
        v.driveEffort += (instEffort - v.driveEffort) * Math.min(1, vDt * 6);

        // Semi-implicit Euler integration for vehicle
        v.vx += sumFx * invMass * vDt;
        v.vy += sumFy * invMass * vDt;
        v.omega += sumTau * invInertia * vDt;

        // Mild aerodynamic & rotational damping
        v.vx *= 1 - 0.12 * vDt;
        v.omega *= Math.max(0, 1 - 5.5 * vDt);

        if (shouldBrake && targetSpeed === 0 && Math.abs(v.vx) < 0.06) {
          v.vx = 0;
        }

        // Clamp vehicle velocity safely
        if (v.vx > 16) v.vx = 16;
        else if (v.vx < -8) v.vx = -8;
        if (v.vy > 10) v.vy = 10;
        else if (v.vy < -18) v.vy = -18;

        v.x += v.vx * vDt;
        if (shouldBrake && v.x + spec.length * 0.5 > stopFrontX && v.vx >= 0) {
          v.x = stopFrontX - spec.length * 0.5;
          v.vx = 0;
        }
        v.y += v.vy * vDt;

        // Solid vertical cliff-wall deflection when falling below the abutment road lip
        if (v.y < restChassisY - 0.22) {
          if (v.x + spec.length * 0.48 > halfSpan && v.x < halfSpan + 0.5) {
            v.x = halfSpan - spec.length * 0.48;
            v.vx = Math.min(-0.9, -Math.abs(v.vx) * 0.35);
            if (v.omega > 0) v.omega *= 0.3;
          } else if (v.x - spec.length * 0.48 < -halfSpan && v.x > -halfSpan - 0.5) {
            v.x = -halfSpan + spec.length * 0.48;
            v.vx = Math.max(0.9, Math.abs(v.vx) * 0.35);
          }
        }

        v.angle += v.omega * vDt;
        v.wheelSpin += (v.vx / spec.wheelRadius) * vDt;
      }

      if (!v.passed && v.x > exitX && v.y > -1.2) {
        v.passed = true;
        if (v.launchGroupId !== undefined && this.outcome !== 'failed' && this.pendingBonusLaunches) {
          const entry = this.pendingBonusLaunches.get(v.launchGroupId);
          if (entry) {
            entry.remaining -= 1;
            if (entry.remaining <= 0) {
              this.pendingBonusLaunches.delete(v.launchGroupId);
              this.maxPassedConvoyLoadKg = Math.max(this.maxPassedConvoyLoadKg || 0, entry.loadKg);
              this.maxPassedByTierKg[entry.tier] = Math.max(
                this.maxPassedByTierKg[entry.tier] || 0,
                entry.loadKg
              );
            }
          }
        } else if (!v.fromConvoy && v.launchGroupId === undefined && this.outcome !== 'failed') {
          this.maxPassedConvoyLoadKg = Math.max(this.maxPassedConvoyLoadKg || 0, spec.mass);
          this.maxPassedByTierKg[1] = Math.max(this.maxPassedByTierKg[1] || 0, spec.mass);
        }
        if (!v.fromConvoy && !this.autoComboWaves) {
          const mult = v.bonusMultiplier ?? 1;
          const amount = Math.round(spec.toll * mult);
          this.bonusTollsEarned += amount;
          this.tollsEarned += amount;
          if (v.bonusMultiplierLocked && (v.isSoloBonus ?? (!v.bonusBadgeLabel && mult === 1)) && !this.passedSoloBonusKinds.includes(v.kind)) {
            this.passedSoloBonusKinds.push(v.kind);
          }
          const badge = v.bonusBadgeLabel ?? (mult > 1 ? `${mult}×` : undefined);
          this.tollPopups.push({
            x: exitX,
            y: spec.height + 0.9,
            amount,
            label: badge
              ? `+$${amount.toLocaleString()} (${badge})`
              : `+$${amount.toLocaleString()}`,
            age: 0,
          });
        } else {
          this.tollsEarned += spec.toll;
          this.tollPopups.push({
            x: exitX,
            y: spec.height + 0.9,
            amount: spec.toll,
            label: `+$${spec.toll.toLocaleString()}`,
            age: 0,
          });
        }
      }
      if (v.y < this.level.waterY - 0.2 && !v.crashed) {
        v.crashed = true;
        if (v.launchGroupId !== undefined && this.pendingBonusLaunches) {
          this.pendingBonusLaunches.delete(v.launchGroupId);
        }
        this.addWaterSplash(v.x, Math.max(1.0, Math.min(2.4, v.spec.length * 0.42)));
      }

      // Safety keep wheelY grounded only on the left spawn approach
      if (v.x < -halfSpan - spec.length && v.y < -1.0) {
        v.y = -1.0;
        v.vy = 0;
      }
    }
    void pos;
  }

  private addWaterSplash(x: number, size: number): void {
    for (const sp of this.splashes) {
      if (sp.age < 0.18 && Math.abs(sp.x - x) < 1.2) {
        sp.size = Math.min(2.6, Math.max(sp.size, size) + 0.18);
        return;
      }
    }
    this.splashes.push({ x, y: this.level.waterY, age: 0, size });
    if (this.splashes.length > 14) {
      this.splashes.shift();
    }
  }

  private updateFieldsAndReactions(frameDt: number): void {
    // Advance water splash animations
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      this.splashes[i].age += frameDt;
      if (this.splashes[i].age > 2.0) {
        this.splashes.splice(i, 1);
      }
    }

    // Advance floating finish-line toll popups
    for (let i = this.tollPopups.length - 1; i >= 0; i--) {
      this.tollPopups[i].age += frameDt;
      if (this.tollPopups[i].age > 1.6) {
        this.tollPopups.splice(i, 1);
      }
    }

    // Advance tumbling fracture debris & dust puffs
    const waterY = this.level.waterY;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += frameDt;
      if (d.age >= d.maxAge) {
        this.debris.splice(i, 1);
        continue;
      }
      if (d.kind === 'dust') {
        d.vx *= Math.max(0, 1 - 2.6 * frameDt);
        d.vy = d.vy * Math.max(0, 1 - 2.2 * frameDt) + 0.55 * frameDt;
        d.x += d.vx * frameDt;
        d.y += d.vy * frameDt;
        d.w += 0.9 * frameDt;
        continue;
      }
      d.vy -= BRIDGE_GRAVITY * frameDt;
      if (d.y < waterY) {
        if (!d.splashed && d.vy < -1.2) {
          d.splashed = true;
          this.addWaterSplash(d.x, 0.45);
        }
        d.vx *= Math.max(0, 1 - 4.5 * frameDt);
        d.vy = d.vy * Math.max(0, 1 - 5.5 * frameDt) + 4.8 * frameDt;
        d.omega *= Math.max(0, 1 - 4.0 * frameDt);
      }
      d.x += d.vx * frameDt;
      d.y += d.vy * frameDt;
      d.angle += d.omega * frameDt;
    }

    const pos = this.pos;
    const elements = this.deckElements;
    const meta = this.deckElemMeta!;
    const mat = this.deckMaterial;
    const { c11, c12, c33 } = planeStressCoeffs(mat.youngsModulus, mat.poissonRatio);

    let deckPeakStress = 0;
    let deckPeakUtil = 0;
    let brokenDeck = 0;

    for (let e = 0; e < this.numDeckElems; e++) {
      const field = this.deckElemFields[e];
      if (this.deckElemBroken[e]) {
        brokenDeck++;
        field.vonMises = 0;
        field.signedStress = 0;
        field.utilization = 0;
        continue;
      }

      const n0 = elements[e * 4];
      const n1 = elements[e * 4 + 1];
      const n2 = elements[e * 4 + 2];
      const n3 = elements[e * 4 + 3];
      q4xe[0] = pos[n0 * 2]; q4xe[1] = pos[n0 * 2 + 1];
      q4xe[2] = pos[n1 * 2]; q4xe[3] = pos[n1 * 2 + 1];
      q4xe[4] = pos[n2 * 2]; q4xe[5] = pos[n2 * 2 + 1];
      q4xe[6] = pos[n3 * 2]; q4xe[7] = pos[n3 * 2 + 1];

      const cx = 0.25 * (q4xe[0] + q4xe[2] + q4xe[4] + q4xe[6]);
      const cy = 0.25 * (q4xe[1] + q4xe[3] + q4xe[5] + q4xe[7]);

      const F = computeQ4CenterF(q4xe, meta);
      const R = polarDecomp2x2(F.f00, F.f01, F.f10, F.f11);
      const strain = corotationalStrainFromF(F.f00, F.f01, F.f10, F.f11, R.c, R.s);
      writeElementFieldFromStrain(
        field,
        strain.exx,
        strain.eyy,
        strain.gammaXY,
        c11,
        c12,
        c33,
        mat.yieldStress,
        cx,
        cy
      );
      if (field.vonMises > deckPeakStress) {
        deckPeakStress = field.vonMises;
        deckPeakUtil = field.utilization;
      }
    }

    // Max deck deflection along unbroken top row
    let maxDefl = 0;
    let maxDeflX = 0;
    let maxDeflY = 0;
    let maxDeflRestY = 0;
    for (let col = 0; col <= this.nx; col++) {
      const ni = this.deckNodeIndex(col, this.ny);
      const dy = Math.abs(pos[ni * 2 + 1] - this.restPos[ni * 2 + 1]);
      if (dy > maxDefl) {
        maxDefl = dy;
        maxDeflX = pos[ni * 2];
        maxDeflY = pos[ni * 2 + 1];
        maxDeflRestY = this.restPos[ni * 2 + 1];
      }
    }

    // Member utilization
    let memPeakStress = 0;
    let memPeakUtil = 0;
    let brokenMem = 0;
    for (const m of this.members) {
      if (m.breakFlash > 0) m.breakFlash = Math.max(0, m.breakFlash - frameDt);
      if (m.broken) {
        brokenMem++;
        continue;
      }
      const mMat = MEMBER_MATERIALS[m.materialId];
      const bucklingFactor = computeBucklingFactor(m.materialId, m.restLength);
      const util =
        m.stress >= 0
          ? m.stress / mMat.yieldStress
          : mMat.tensionOnly
          ? 0
          : Math.abs(m.stress) / (mMat.yieldStress * mMat.compFactor * bucklingFactor);
      m.utilization = util;
      if (Math.abs(m.stress) > memPeakStress) memPeakStress = Math.abs(m.stress);
      if (util > memPeakUtil) memPeakUtil = util;
    }

    this.deckPeakStress = deckPeakStress;
    this.deckPeakUtil = deckPeakUtil;
    this.deckMaxDeflection = maxDefl;
    this.deckMaxDeflectionPos = { x: maxDeflX, y: maxDeflY, restY: maxDeflRestY };
    this.membersPeakStress = memPeakStress;
    this.membersPeakUtil = memPeakUtil;
    this.brokenMemberCount = brokenMem;
    this.brokenDeckElemCount = brokenDeck;

    // Support reactions
    this.nodeReactionMap.clear();
    const brackets: BridgeReactionSummary[] = [];
    for (const s of this.supports) {
      const ix = s.nodeIndex * 2;
      const iy = ix + 1;
      const rx = s.fixX ? -(this.fInt[ix] + this.fExt[ix]) : 0;
      const ry = s.fixY ? -(this.fInt[iy] + this.fExt[iy]) : 0;
      this.nodeReactionMap.set(s.nodeIndex, { fx: rx, fy: ry });
      const key = `${s.nodeIndex}-${s.kind}`;
      const prev = this.smoothedReactions.get(key);
      if (prev) {
        prev.fx = 0.85 * prev.fx + 0.15 * rx;
        prev.fy = 0.85 * prev.fy + 0.15 * ry;
      } else {
        this.smoothedReactions.set(key, { fx: rx, fy: ry });
      }
      const sm = this.smoothedReactions.get(key)!;
      brackets.push({
        x: pos[ix],
        y: pos[iy],
        fx: sm.fx,
        fy: sm.fy,
        kind: s.kind,
      });
    }
    this.reactions = brackets;
  }

  isSupportDetached(nodeIndex: number): boolean {
    return this.supports.some((s) => s.nodeIndex === nodeIndex && Boolean(s.detached));
  }

  private spawnFractureDebris(
    wx: number,
    wy: number,
    vx: number,
    vy: number,
    kind: 'timber' | 'masonry' | 'concrete' | 'composite' | 'steel' | 'corten' | 'cable',
    count: number
  ): void {
    const hash = (s: number) => {
      const x = Math.sin(s * 127.1 + 311.7) * 43758.5453123;
      return x - Math.floor(x);
    };
    const seedBase = wx * 13.7 + wy * 29.3 + this.debris.length * 7.1 + count * 3.1;

    for (let i = 0; i < count; i++) {
      const r1 = hash(seedBase + i * 5.3);
      const r2 = hash(seedBase + i * 9.7);
      const r3 = hash(seedBase + i * 14.1);
      const r4 = hash(seedBase + i * 19.9);
      const w =
        kind === 'timber'
          ? 0.45 + r1 * 0.55
          : kind === 'concrete'
          ? 0.24 + r1 * 0.34
          : kind === 'steel'
          ? 0.35 + r1 * 0.45
          : 0.3 + r1 * 0.35;
      const h =
        kind === 'timber'
          ? 0.1 + r2 * 0.08
          : kind === 'concrete'
          ? 0.18 + r2 * 0.22
          : kind === 'steel'
          ? 0.11 + r2 * 0.09
          : 0.06;
      this.debris.push({
        x: wx + (r1 - 0.5) * 0.55,
        y: wy + (r2 - 0.5) * 0.35,
        vx: vx * 0.55 + (r3 - 0.5) * 5.2,
        vy: vy * 0.45 + (r4 - 0.15) * 4.4,
        angle: r1 * Math.PI * 2,
        omega: (r2 - 0.5) * 14.0,
        w,
        h,
        kind,
        age: 0,
        maxAge: 4.5,
        splashed: false,
      });
    }

    // Add 2 expanding dust/spall puffs at fracture zone
    for (let i = 0; i < 2; i++) {
      const r1 = hash(seedBase + 50 + i * 6.7);
      const r2 = hash(seedBase + 80 + i * 11.3);
      this.debris.push({
        x: wx + (r1 - 0.5) * 0.4,
        y: wy + (r2 - 0.5) * 0.25,
        vx: (r1 - 0.5) * 1.4,
        vy: 0.6 + r2 * 1.1,
        angle: 0,
        omega: 0,
        w: 0.35 + r1 * 0.25,
        h: 0.35,
        kind: 'dust',
        age: 0,
        maxAge: 1.1,
        splashed: false,
      });
    }

    if (this.debris.length > 72) {
      this.debris.splice(0, this.debris.length - 72);
    }
  }

  private collapseDeckColumn(col: number): void {
    if (col < 0 || col >= this.nx || this.columnCollapsed[col]) return;
    this.columnCollapsed[col] = 1;
    for (let row = 0; row < this.ny; row++) {
      const idx = col * this.ny + row;
      if (this.deckElemBroken[idx] === 0) {
        this.deckElemBroken[idx] = 1;
        this.brokenDeckElemCount++;
      }
    }
    const nl = this.deckNodeIndex(col, Math.floor(this.ny * 0.5));
    const nr = this.deckNodeIndex(col + 1, Math.floor(this.ny * 0.5));
    const cx = 0.5 * (this.pos[nl * 2] + this.pos[nr * 2]);
    const cy = 0.5 * (this.pos[nl * 2 + 1] + this.pos[nr * 2 + 1]);
    const cvx = 0.5 * (this.vel[nl * 2] + this.vel[nr * 2]);
    const cvy = 0.5 * (this.vel[nl * 2 + 1] + this.vel[nr * 2 + 1]);
    this.spawnFractureDebris(cx, cy, cvx, cvy, this.deckMaterialId, 4);
  }

  private checkFailuresAndOutcome(): void {
    if (this.breakable && this.mode === 'test') {
      const lookup = this.buildJointLookup();
      // Fracture overloaded members
      for (const m of this.members) {
        if (m.broken) continue;
        if (m.utilization > 1.02) {
          m.broken = true;
          this.brokenMemberCount++;
          m.breakFlash = 0.9;
          m.stress = 0;
          m.axialForce = 0;
          const ja = lookup.get(m.jointA);
          const jb = lookup.get(m.jointB);
          if (ja && jb) {
            const na = this.jointToNode.get(ja.id)!;
            const nb = this.jointToNode.get(jb.id)!;
            const mx = 0.5 * (this.pos[na * 2] + this.pos[nb * 2]);
            const my = 0.5 * (this.pos[na * 2 + 1] + this.pos[nb * 2 + 1]);
            if (!this.firstFailurePos) {
              this.firstFailurePos = { x: mx, y: my };
            }
            this.spawnFractureDebris(
              mx,
              my,
              0,
              -1.0,
              m.materialId === 'pier' ? 'concrete' : m.materialId,
              2
            );
          }
        }
      }

      // Fracture overloaded deck Q4 elements at yield
      for (let e = 0; e < this.numDeckElems; e++) {
        if (this.deckElemBroken[e]) continue;
        const f = this.deckElemFields[e];
        if (f.utilization > 1.0) {
          this.deckElemBroken[e] = 1;
          this.brokenDeckElemCount++;
          if (!this.firstFailurePos) {
            this.firstFailurePos = { x: f.centroidX, y: f.centroidY };
          }
        }
      }

      // Check column collapse: once at least half the cross-section depth fails, cleanly sever the column
      const collapseThreshold = Math.ceil(this.ny * 0.5);
      for (let col = 0; col < this.nx; col++) {
        if (this.columnCollapsed[col]) continue;
        let brokenInCol = 0;
        for (let row = 0; row < this.ny; row++) {
          if (this.deckElemBroken[col * this.ny + row]) brokenInCol++;
        }
        if (brokenInCol >= collapseThreshold && this.ny > 1) {
          this.collapseDeckColumn(col);
        }
      }

      // Progressive realistic collapse: unseat overloaded abutment bearings & shatter long falling slabs
      const hasCollapsed = this.columnCollapsed.some((c) => c !== 0);
      if (hasCollapsed) {
        for (const s of this.supports) {
          if (s.detached || (s.kind !== 'pin' && s.kind !== 'roller')) continue;
          const ix = s.nodeIndex * 2;
          const slip = Math.abs(this.pos[ix] - this.restPos[ix]);
          const isLeft = s.nodeIndex === this.deckNodeIndex(0, 0);
          const c0 = isLeft ? 0 : Math.max(0, this.nx - 2);
          const c1 = isLeft ? Math.min(this.nx, 2) : this.nx;
          const n0 = this.deckNodeIndex(c0, this.ny);
          const n1 = this.deckNodeIndex(c1, this.ny);
          const dx = this.pos[n1 * 2] - this.pos[n0 * 2];
          const dy = this.pos[n1 * 2 + 1] - this.pos[n0 * 2 + 1];
          const slope = Math.abs(dx) > 1e-4 ? dy / dx : 0;
          const nearCollapsed = isLeft
            ? Boolean(this.columnCollapsed[0] || this.columnCollapsed[1])
            : Boolean(this.columnCollapsed[this.nx - 1] || this.columnCollapsed[this.nx - 2]);

          const shouldUnseat =
            s.kind === 'roller'
              ? slip > 0.22 || Math.abs(slope) > 0.25 || nearCollapsed
              : Math.abs(slope) > 0.30 || nearCollapsed;

          if (shouldUnseat) {
            s.detached = true;
            this.spawnFractureDebris(
              this.restPos[ix],
              this.restPos[ix + 1],
              isLeft ? 0.6 : -0.6,
              -0.8,
              'concrete',
              3
            );
          }
        }

        // Staggered secondary slab fracture so collapsing spans shatter into multiple tumbling pieces
        if (this.testElapsedSec >= this.nextSecondaryBreakAt) {
          const maxChunkM = this.deckMaterialId === 'steel' ? 6.2 : 4.2;
          const maxChunkCols = Math.max(4, Math.round((maxChunkM / this.level.span) * this.nx));

          let bestRunStart = -1;
          let bestRunEnd = -1;
          let bestRunLen = 0;

          let col = 0;
          while (col < this.nx) {
            if (this.columnCollapsed[col]) {
              col++;
              continue;
            }
            const rStart = col;
            while (col < this.nx && !this.columnCollapsed[col]) col++;
            const rEnd = col - 1;
            const rLen = rEnd - rStart + 1;
            if (rLen <= maxChunkCols || rLen < 6) continue;

            // Only shatter chunks that are actively falling, sharply tilted, or striking the water
            let minVy = 0;
            let minY = Infinity;
            for (let c = rStart; c <= rEnd + 1; c++) {
              const ni = this.deckNodeIndex(c, 0);
              if (this.vel[ni * 2 + 1] < minVy) minVy = this.vel[ni * 2 + 1];
              if (this.pos[ni * 2 + 1] < minY) minY = this.pos[ni * 2 + 1];
            }
            const nl = this.deckNodeIndex(rStart, this.ny);
            const nr = this.deckNodeIndex(rEnd + 1, this.ny);
            const rdx = this.pos[nr * 2] - this.pos[nl * 2];
            const rdy = this.pos[nr * 2 + 1] - this.pos[nl * 2 + 1];
            const rSlope = Math.abs(rdx) > 1e-4 ? Math.abs(rdy / rdx) : 0;

            const active = minVy < -1.6 || rSlope > 0.20 || minY <= this.level.waterY + 0.6;
            if (active && rLen > bestRunLen) {
              bestRunLen = rLen;
              bestRunStart = rStart;
              bestRunEnd = rEnd;
            }
          }

          if (bestRunLen > 0) {
            // Bias split toward highest interior deck stress (fallback to ~45% along chunk)
            let splitCol = bestRunStart + Math.max(2, Math.round(bestRunLen * 0.45));
            let peakStress = -1;
            for (let c = bestRunStart + 2; c <= bestRunEnd - 2; c++) {
              let colMax = 0;
              for (let r = 0; r < this.ny; r++) {
                const vm = this.deckElemFields[c * this.ny + r]?.vonMises ?? 0;
                if (vm > colMax) colMax = vm;
              }
              if (colMax > peakStress) {
                peakStress = colMax;
                splitCol = c;
              }
            }
            this.collapseDeckColumn(splitCol);
            this.nextSecondaryBreakAt = this.testElapsedSec + 0.13;
          }
        }
      }
    }

    // Outcome check
    if (this.mode === 'test') {
      const anyCrashed = this.vehicles.some((v) => v.crashed);
      const anyDeckCollapsed = this.columnCollapsed.some((c) => c !== 0);
      if (anyCrashed || anyDeckCollapsed) {
        this.outcome = 'failed';
        this.pendingBonusLaunches?.clear();
        return;
      }
      if (this.outcome === 'running') {
        const allConvoySpawned = this.convoySpawned.every(Boolean);
        const convoyVehicles = this.vehicles.filter((v) => v.fromConvoy);
        if (allConvoySpawned && convoyVehicles.length > 0 && convoyVehicles.every((v) => v.passed)) {
          this.outcome = 'passed';
          const maxSingleContractKg = convoyVehicles.reduce((m, v) => Math.max(m, v.spec.mass), 0);
          this.maxPassedConvoyLoadKg = Math.max(
            this.maxPassedConvoyLoadKg || 0,
            maxSingleContractKg
          );
          this.maxPassedByTierKg[1] = Math.max(
            this.maxPassedByTierKg[1] || 0,
            maxSingleContractKg
          );
        }
      }
    }
  }

  getNodeWorldPos(joint: BridgeJoint): { x: number; y: number } {
    const ni = this.jointToNode.get(joint.id);
    if (ni !== undefined && this.pos.length > ni * 2 + 1) {
      return { x: this.pos[ni * 2], y: this.pos[ni * 2 + 1] };
    }
    return { x: joint.x, y: joint.y };
  }

  exportSetupSnapshot(zoom = 1.0): BridgeSetupSnapshot {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const useBlueprint = this.mode === 'test' && this.savedBlueprint !== null;
    const srcFree = useBlueprint ? this.savedBlueprint!.freeJoints : this.freeJoints;
    const srcMembers = useBlueprint ? this.savedBlueprint!.members : this.members;

    const lookup = new Map<number, BridgeJoint>();
    for (const j of this.deckStationJoints.values()) lookup.set(j.id, j);
    for (const j of this.anchorJoints) lookup.set(j.id, j);
    for (const j of srcFree) lookup.set(j.id, j);

    const members: BridgeSetupMember[] = [];
    let cost = 0;
    for (const m of srcMembers) {
      const a = lookup.get(m.jointA);
      const b = lookup.get(m.jointB);
      if (!a || !b) continue;
      members.push({
        ax: r3(a.x),
        ay: r3(a.y),
        aKind: a.kind,
        bx: r3(b.x),
        by: r3(b.y),
        bKind: b.kind,
        materialId: m.materialId,
      });
      cost += m.restLength * MEMBER_MATERIALS[m.materialId].costPerM;
    }

    return {
      schemaVersion: 1,
      savedAt: new Date().toISOString(),
      bridgeType: this.lastTemplate,
      customized: this.activeTemplate === 'custom',
      levelId: this.level.id,
      span: this.level.span,
      canyonDepth: this.level.canyonDepth,
      waterY: this.level.waterY,
      deckMaterialId: this.deckMaterialId,
      stationCount: this.stationCount,
      supportPoints: this.stationCount + 1,
      memberMaterialOverride: this.appliedUniformMaterial,
      resolution: this.resolution,
      breakable: this.breakable,
      zoom: r3(zoom),
      cost: this.getBuildCost(),
      members,
    };
  }

  importSetupSnapshot(snapshot: Partial<BridgeSetupSnapshot>): boolean {
    if (!snapshot || !Array.isArray(snapshot.members)) return false;
    if (typeof snapshot.span === 'number' && Math.abs(snapshot.span - this.level.span) > 0.25) {
      return false;
    }
    if (this.mode === 'test') this.stopTest();

    if (snapshot.deckMaterialId && snapshot.deckMaterialId in DECK_MATERIALS) {
      this.deckMaterialId = snapshot.deckMaterialId;
    }
    if (typeof snapshot.stationCount === 'number' && Number.isFinite(snapshot.stationCount)) {
      this.stationCount = Math.max(2, Math.min(16, Math.round(snapshot.stationCount)));
    }
    const validTemplates: TemplateId[] = [
      'none',
      'pier',
      'warren',
      'pratt',
      'howe',
      'arch',
      'tied-arch',
      'cable-stayed',
      'suspension',
    ];
    if (snapshot.bridgeType && validTemplates.includes(snapshot.bridgeType)) {
      this.lastTemplate = snapshot.bridgeType;
    }
    this.activeTemplate = snapshot.customized
      ? 'custom'
      : snapshot.bridgeType && validTemplates.includes(snapshot.bridgeType)
      ? snapshot.bridgeType
      : 'custom';
    this.appliedUniformMaterial =
      snapshot.memberMaterialOverride && snapshot.memberMaterialOverride in MEMBER_MATERIALS
        ? snapshot.memberMaterialOverride
        : null;

    this.deckStationJoints.clear();
    this.buildDeckMeshAndStations(false);
    this.buildLevelAnchors();
    this.nextJointId = 1;
    this.nextMemberId = 1;

    const newFree: BridgeJoint[] = [];
    const newMembers: BridgeMember[] = [];

    const resolve = (x: number, y: number, kind: BridgeJoint['kind']): BridgeJoint => {
      if (kind === 'deck-top' || kind === 'deck-bot') {
        const list = kind === 'deck-top' ? this.topStations : this.botStations;
        let best = list[0];
        let bestD = Infinity;
        for (const st of list) {
          const d = Math.hypot(st.x - x, st.y - y);
          if (d < bestD) {
            bestD = d;
            best = st;
          }
        }
        return this.getOrCreateDeckStationJoint(best);
      }
      if (kind === 'anchor') {
        let best = this.anchorJoints[0];
        let bestD = Infinity;
        for (const a of this.anchorJoints) {
          const d = Math.hypot(a.x - x, a.y - y);
          if (d < bestD) {
            bestD = d;
            best = a;
          }
        }
        if (best) return best;
      }
      const existing = newFree.find((j) => Math.hypot(j.x - x, j.y - y) < 0.06);
      if (existing) return existing;
      const fj: BridgeJoint = { id: this.allocJointId(), x, y, fixed: false, kind: 'free' };
      newFree.push(fj);
      return fj;
    };

    for (const sm of snapshot.members) {
      if (!sm || !(sm.materialId in MEMBER_MATERIALS)) continue;
      if (
        typeof sm.ax !== 'number' ||
        typeof sm.ay !== 'number' ||
        typeof sm.bx !== 'number' ||
        typeof sm.by !== 'number'
      ) {
        continue;
      }
      const ja = resolve(sm.ax, sm.ay, sm.aKind);
      const jb = resolve(sm.bx, sm.by, sm.bKind);
      if (ja.id === jb.id) continue;
      const L = Math.hypot(jb.x - ja.x, jb.y - ja.y);
      if (L < 0.05) continue;
      newMembers.push({
        id: this.allocMemberId(),
        jointA: ja.id,
        jointB: jb.id,
        materialId: sm.materialId,
        restLength: L,
        broken: false,
        stress: 0,
        strain: 0,
        utilization: 0,
        axialForce: 0,
        slack: false,
        breakFlash: 0,
      });
    }

    this.freeJoints = newFree;
    this.members = newMembers;
    this.undoStack = [];
    this.savedBlueprint = null;
    this.pruneOrphanJoints();
    this.rebuildCoupledSystem();
    return true;
  }

  restoreActiveBonusSession(
    bonusTollsEarned: number,
    maxPassedLoadKg: number,
    maxPassedByTierKg?: Record<number, number>
  ): void {
    this.savedBlueprint = this.cloneBlueprint();
    this.mode = 'test';
    this.outcome = 'passed';
    this.vehicles = [];
    this.debris = [];
    this.splashes = [];
    this.bonusTollsEarned = Math.max(0, Math.round(bonusTollsEarned));
    const roundedMax = Math.max(0, Math.round(maxPassedLoadKg));
    this.maxPassedConvoyLoadKg = roundedMax;
    this.maxPassedByTierKg =
      maxPassedByTierKg && Object.keys(maxPassedByTierKg).length > 0
        ? { ...maxPassedByTierKg }
        : roundedMax > 0
        ? { 1: roundedMax }
        : {};
    this.pendingBonusLaunches?.clear();
    this.updateFieldsAndReactions(0);
  }

  getTelemetry(fps: number): BridgeTelemetry {
    const passedCount = this.vehicles.filter((v) => v.fromConvoy && v.passed).length;
    const costBreakdown = this.getCostBreakdown();
    const halfSpan = 0.5 * this.level.span;
    const onBridgeVehicles = this.vehicles.filter(
      (u) =>
        !u.crashed &&
        !u.passed &&
        u.x + u.spec.length * 0.45 >= -halfSpan &&
        u.x - u.spec.length * 0.45 <= halfSpan
    );
    const activeOnBridgeCount = onBridgeVehicles.length;
    const activeOnBridgeLoadKg = onBridgeVehicles.reduce((sum, u) => sum + u.spec.mass, 0);
    let activeConvoyLoadKg = activeOnBridgeLoadKg;
    if (this.pendingBonusLaunches && this.pendingBonusLaunches.size > 0) {
      activeConvoyLoadKg = 0;
      for (const entry of this.pendingBonusLaunches.values()) {
        activeConvoyLoadKg += entry.loadKg;
      }
    }
    return {
      fps,
      stepMs: this.lastStepMs,
      mode: this.mode,
      outcome: this.outcome,
      levelId: this.level.id,
      deckPeakStressMPa: this.deckPeakStress / 1e6,
      deckPeakUtil: this.deckPeakUtil,
      deckMaxDeflectionMm: this.deckMaxDeflection * 1000,
      deckDisplayScaleMPa: this.deckMaterial.displayStressScale / 1e6,
      deckYieldStressMPa: this.deckMaterial.yieldStress / 1e6,
      membersPeakStressMPa: this.membersPeakStress / 1e6,
      membersPeakUtil: this.membersPeakUtil,
      memberCount: this.members.length,
      brokenMemberCount: this.brokenMemberCount,
      brokenDeckElemCount: this.brokenDeckElemCount,
      cost: costBreakdown.totalCost,
      supportsCost: costBreakdown.supportsCost,
      deckCost: costBreakdown.deckCost,
      stationsCost: costBreakdown.stationsCost,
      tollsEarned: this.tollsEarned,
      bonusTollsEarned: this.bonusTollsEarned,
      activeOnBridgeCount,
      passedSoloBonusKinds: [...this.passedSoloBonusKinds],
      maxPassedConvoyLoadKg: this.maxPassedConvoyLoadKg || 0,
      maxPassedByTierKg: { ...this.maxPassedByTierKg },
      activeConvoyLoadKg,
      activeOnBridgeLoadKg,
      netProfit: this.tollsEarned - costBreakdown.totalCost,
      budget: this.budgetOverride ?? this.level.budget,
      totalElements: this.numDeckElems + this.members.length,
      totalDofs: this.numNodes * 2,
      activeVehicles: this.vehicles.filter((v) => !v.crashed && !v.passed).length,
      passedVehicles: passedCount,
      totalConvoy: this.activeConvoy.length,
      comboWave: this.comboWave,
      reactions: this.reactions,
    };
  }
}

export { BRIDGE_LEVELS };
