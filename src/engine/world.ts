import { detectContacts, updateBodyAABB, type Contact } from './contacts';
import {
  computeCSTF,
  computeQ4CenterF,
  corotationalElementStep,
  corotationalStrainFromF,
  planeStressCoeffs,
  polarDecomp2x2,
  writeElementFieldFromStrain,
} from './fem';
import { BandedCholesky, DenseCholesky, type SymmetricSolver } from './linalg';
import { BLOCK_MATERIALS, SHELF_MATERIALS } from './materials';
import { createBlockBody, pickRandomShapeSpec } from './mesher';
import {
  applyShelfSupports,
  createShelf,
  DEFAULT_RESOLUTION,
  DEFAULT_SHELF_THICKNESS,
  rebuildShelfMaterialOrThickness,
  RESOLUTION_PRESETS,
  SHELF_NX,
  SHELF_NY,
  shelfNodeIndex,
} from './shelf';
import type {
  CSTMeta,
  FEMBody,
  MaterialDef,
  MeshResolution,
  Q4Meta,
  QueuedShapeSpec,
  SimTelemetry,
  SupportBracketSummary,
  SupportPreset,
} from './types';

export const WORLD_GRAVITY = 9.81;
export const WORLD_FLOOR_Y = -1.6;
export const WORLD_WALL_X = 3.4;

const PGS_ITERATIONS = 18;
const BAUMGARTE_BETA = 0.25;
const PENETRATION_SLOP = 0.0015;
const WARM_START_FACTOR = 0.75;
const MAX_SPEED = 18.0;

interface CachedImpulse {
  ln: number;
  lt: number;
}

export interface GrabState {
  bodyId: number;
  nodeIndex: number;
  targetX: number;
  targetY: number;
  stiffness: number;
  damping: number;
}

interface BodySolverBuffers {
  solver: SymmetricSolver;
  fInt: Float64Array;
  fExt: Float64Array;
  rhs: Float64Array;
  dv: Float64Array;
  vFree: Float64Array;
  vAct: Float64Array;
  Kv: Float64Array;
  contactImpulse: Float64Array;
  /** Cached smoothed contact force (for reaction readout) */
  smoothedContactForce: Float64Array;
  /** Cached columns A^-1 e_dof for active contact DOFs */
  activeCols: Map<number, Float64Array>;
  /** Reusable pool of column arrays to avoid per-substep allocations */
  colPool: Float64Array[];
  colPoolUsed: number;
}

/**
 * Reusable element-level scratch buffers for Q4 and CST corotation
 */
const q4Xe = new Float64Array(8);
const q4xe = new Float64Array(8);
const q4Rot = new Float64Array(8);
const q4FLoc = new Float64Array(8);
const q4FOut = new Float64Array(8);
const q4Krot = new Float64Array(64);
const q4Nodes = new Int32Array(4);

const cstXe = new Float64Array(6);
const cstxe = new Float64Array(6);
const cstRot = new Float64Array(6);
const cstFLoc = new Float64Array(6);
const cstFOut = new Float64Array(6);
const cstKrot = new Float64Array(36);
const cstNodes = new Int32Array(3);

export class FEMWorld {
  shelf: FEMBody;
  blocks: FEMBody[] = [];
  resolution: MeshResolution = DEFAULT_RESOLUTION;
  supportPreset: SupportPreset = 'simply-supported';
  customSupportCols: number[] = [0, SHELF_NX];
  gravity = WORLD_GRAVITY;
  lastContacts: Contact[] = [];
  grab: GrabState | null = null;
  lastStepMs = 0;

  private nextBodyId = 1;
  private buffers = new Map<number, BodySolverBuffers>();
  private warmStart = new Map<string, CachedImpulse>();
  private externalNodeForces = new Map<number, { nodeIndex: number; fx: number; fy: number }[]>();
  private lastShelfReactions: SupportBracketSummary[] = [];
  private smoothedShelfReactions = new Map<string, { fx: number; fy: number }>();

  constructor(
    shelfMaterial: MaterialDef = SHELF_MATERIALS.wood,
    thickness = DEFAULT_SHELF_THICKNESS,
    resolution: MeshResolution = DEFAULT_RESOLUTION
  ) {
    this.resolution = resolution;
    const preset = RESOLUTION_PRESETS[resolution];
    this.customSupportCols = [0, preset.shelfNx];
    this.shelf = createShelf(
      this.nextBodyId++,
      shelfMaterial,
      thickness,
      undefined,
      preset.shelfNx,
      preset.shelfNy
    );
    applyShelfSupports(this.shelf, this.supportPreset, this.customSupportCols);
    this.allocateBuffers(this.shelf);
    this.updateBodyFields(this.shelf);
    this.updateShelfReactionsSummary();
  }

  private allocateBuffers(body: FEMBody): BodySolverBuffers {
    const nDof = body.numNodes * 2;
    const useBanded = body.dofBandwidth !== undefined && body.dofBandwidth < nDof * 0.65;
    const solver: SymmetricSolver = useBanded
      ? new BandedCholesky(nDof, body.dofBandwidth!)
      : new DenseCholesky(nDof);

    const buf: BodySolverBuffers = {
      solver,
      fInt: new Float64Array(nDof),
      fExt: new Float64Array(nDof),
      rhs: new Float64Array(nDof),
      dv: new Float64Array(nDof),
      vFree: new Float64Array(nDof),
      vAct: new Float64Array(nDof),
      Kv: new Float64Array(nDof),
      contactImpulse: new Float64Array(nDof),
      smoothedContactForce: new Float64Array(nDof),
      activeCols: new Map(),
      colPool: [],
      colPoolUsed: 0,
    };
    this.buffers.set(body.id, buf);
    return buf;
  }

  getSupportReactions(): SupportBracketSummary[] {
    return this.lastShelfReactions;
  }

  setResolution(res: MeshResolution): void {
    if (res === this.resolution) return;
    const oldNx = this.shelf.nx ?? SHELF_NX;
    const nextPreset = RESOLUTION_PRESETS[res];
    this.resolution = res;

    // Preserve normalized custom support column positions
    this.customSupportCols = this.customSupportCols.map((c) =>
      Math.max(0, Math.min(nextPreset.shelfNx, Math.round((c / oldNx) * nextPreset.shelfNx)))
    );

    const prevShelfId = this.shelf.id;
    const nextShelf = createShelf(
      this.nextBodyId++,
      this.shelf.material,
      this.shelf.thickness ?? DEFAULT_SHELF_THICKNESS,
      this.shelf.span,
      nextPreset.shelfNx,
      nextPreset.shelfNy
    );
    applyShelfSupports(nextShelf, this.supportPreset, this.customSupportCols);
    this.buffers.delete(prevShelfId);
    this.shelf = nextShelf;
    this.allocateBuffers(this.shelf);
    this.updateBodyFields(this.shelf);

    // Live-remesh existing blocks at their current centroid and average polar rotation
    const remeshed: FEMBody[] = [];
    for (const old of this.blocks) {
      this.buffers.delete(old.id);
      if (!old.spec) continue;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < old.numNodes; i++) {
        cx += old.pos[i * 2];
        cy += old.pos[i * 2 + 1];
      }
      cx /= old.numNodes;
      cy /= old.numNodes;

      // Estimate current rotation angle via polar decomposition of average node orientation
      let sumC = 0;
      let sumS = 0;
      for (let e = 0; e < old.numElements; e++) {
        const i0 = old.elements[e * 3];
        const i1 = old.elements[e * 3 + 1];
        const i2 = old.elements[e * 3 + 2];
        cstxe[0] = old.pos[i0 * 2]; cstxe[1] = old.pos[i0 * 2 + 1];
        cstxe[2] = old.pos[i1 * 2]; cstxe[3] = old.pos[i1 * 2 + 1];
        cstxe[4] = old.pos[i2 * 2]; cstxe[5] = old.pos[i2 * 2 + 1];
        const meta = old.elemMeta[e] as CSTMeta;
        const F = computeCSTF(cstxe, meta);
        const R = polarDecomp2x2(F.f00, F.f01, F.f10, F.f11);
        sumC += R.c;
        sumS += R.s;
      }
      const angle = Math.atan2(sumS, sumC);
      const spec: QueuedShapeSpec = { ...old.spec, angle };
      const rebuilt = createBlockBody(this.nextBodyId++, spec, cx, cy, nextPreset.blockSubdiv);
      this.allocateBuffers(rebuilt);
      this.updateBodyFields(rebuilt);
      remeshed.push(rebuilt);
    }

    this.blocks = remeshed;
    this.warmStart.clear();
    this.smoothedShelfReactions.clear();
    this.lastContacts = [];
    this.grab = null;
    this.updateShelfReactionsSummary();
  }

  get allBodies(): FEMBody[] {
    return [this.shelf, ...this.blocks];
  }

  getBodyById(id: number): FEMBody | undefined {
    if (this.shelf.id === id) return this.shelf;
    return this.blocks.find((b) => b.id === id);
  }

  spawnBlock(spec: QueuedShapeSpec, x: number, y: number): FEMBody {
    const clampedX = Math.max(-WORLD_WALL_X + 0.45, Math.min(WORLD_WALL_X - 0.45, x));
    const clampedY = Math.max(WORLD_FLOOR_Y + 0.35, Math.min(3.5, y));
    const subdiv = RESOLUTION_PRESETS[this.resolution].blockSubdiv;
    const block = createBlockBody(this.nextBodyId++, spec, clampedX, clampedY, subdiv);
    this.blocks.push(block);
    this.allocateBuffers(block);
    this.updateBodyFields(block);
    return block;
  }

  spawnWelcomeStack(): void {
    this.clearBlocks();
    this.resetShelfState();
    // Place 3 distinct shapes so strain on both the shelf and blocks is immediately clear
    this.spawnBlock(
      { shapeKind: 'L-shape', material: BLOCK_MATERIALS.stone, angle: 0, seed: 4201 },
      -0.95,
      0.52
    );
    this.spawnBlock(
      { shapeKind: 'arch', material: BLOCK_MATERIALS.timber, angle: 0, seed: 7139 },
      0.25,
      0.38
    );
    this.spawnBlock(
      { shapeKind: 'polygon', material: BLOCK_MATERIALS.lead, angle: 0.25, seed: 1897 },
      0.22,
      1.02
    );
  }

  spawnRandomBlockAt(x: number, y: number): FEMBody {
    const spec = pickRandomShapeSpec('random', null, (Math.random() - 0.5) * 0.6);
    return this.spawnBlock(spec, x, y);
  }

  clearBlocks(): void {
    for (const b of this.blocks) {
      this.buffers.delete(b.id);
    }
    this.blocks = [];
    this.warmStart.clear();
    this.lastContacts = [];
    this.grab = null;
    this.smoothedShelfReactions.clear();
  }

  resetShelfState(): void {
    this.shelf.pos.set(this.shelf.restPos);
    this.shelf.vel.fill(0);
    this.shelf.lastIntForce.fill(0);
    const buf = this.buffers.get(this.shelf.id);
    if (buf) buf.smoothedContactForce.fill(0);
    this.smoothedShelfReactions.clear();
    this.updateBodyFields(this.shelf);
    this.updateShelfReactionsSummary();
  }

  setSupportPreset(preset: SupportPreset, customCols?: number[]): void {
    this.supportPreset = preset;
    if (customCols && customCols.length > 0) {
      this.customSupportCols = [...customCols].sort((a, b) => a - b);
    } else if (preset === 'custom' && this.customSupportCols.length === 0) {
      this.customSupportCols = [0, (this.shelf.nx ?? SHELF_NX) - 1];
    }
    applyShelfSupports(this.shelf, preset, this.customSupportCols);
    // Zero velocities on newly fixed DOFs immediately
    for (const s of this.shelf.supports) {
      const i = s.nodeIndex * 2;
      if (s.fixX) {
        this.shelf.pos[i] = this.shelf.restPos[i];
        this.shelf.vel[i] = 0;
      }
      if (s.fixY) {
        this.shelf.pos[i + 1] = this.shelf.restPos[i + 1];
        this.shelf.vel[i + 1] = 0;
      }
    }
    this.smoothedShelfReactions.clear();
    this.warmStart.clear();
    this.updateBodyFields(this.shelf);
    this.updateShelfReactionsSummary();
  }

  toggleCustomSupportAtColumn(rawCol: number): void {
    const nx = this.shelf.nx ?? SHELF_NX;
    const col = Math.max(0, Math.min(nx, rawCol));
    // If switching from a preset, initialize from current bottom brackets
    let cols = this.supportPreset === 'custom' ? [...this.customSupportCols] : this.getCurrentSupportBracketCols();
    const existingIdx = cols.findIndex((c) => Math.abs(c - col) <= 1);
    if (existingIdx !== -1) {
      if (cols.length > 1) {
        cols.splice(existingIdx, 1);
      }
    } else {
      cols.push(col);
    }
    cols = cols.sort((a, b) => a - b);
    this.setSupportPreset('custom', cols);
  }

  private getCurrentSupportBracketCols(): number[] {
    const nx = this.shelf.nx ?? SHELF_NX;
    const ny = this.shelf.ny ?? SHELF_NY;
    const cols: number[] = [];
    for (const s of this.shelf.supports) {
      const row = s.nodeIndex % (ny + 1);
      if (row === 0) {
        const col = Math.floor(s.nodeIndex / (ny + 1));
        if (cols.length === 0 || Math.abs(col - cols[cols.length - 1]) > 2) {
          cols.push(Math.min(nx - 1, col));
        }
      }
    }
    return cols.length > 0 ? cols : [0, nx - 1];
  }

  setShelfProperties(material: MaterialDef, thickness: number): void {
    const prevId = this.shelf.id;
    const rebuilt = rebuildShelfMaterialOrThickness(this.shelf, material, thickness);
    this.shelf = rebuilt;
    this.buffers.delete(prevId);
    this.allocateBuffers(this.shelf);
    this.warmStart.clear();
    this.smoothedShelfReactions.clear();
    this.updateBodyFields(this.shelf);
    this.updateShelfReactionsSummary();
  }

  /**
   * Apply a point external force to a body node (used by analytical beam tests and tools).
   */
  setExternalNodeForce(bodyId: number, nodeIndex: number, fx: number, fy: number): void {
    this.externalNodeForces.set(bodyId, [{ nodeIndex, fx, fy }]);
  }

  clearExternalNodeForces(): void {
    this.externalNodeForces.clear();
  }

  startGrab(bodyId: number, nodeIndex: number, targetX: number, targetY: number): void {
    const body = this.getBodyById(bodyId);
    if (!body) return;
    const stiffness = body.isShelf ? body.material.youngsModulus * 0.0025 : Math.max(800, body.totalMass * 80);
    const damping = body.isShelf ? Math.sqrt(stiffness * body.totalMass) * 0.35 : Math.sqrt(stiffness * body.totalMass) * 0.65;
    this.grab = {
      bodyId,
      nodeIndex,
      targetX,
      targetY,
      stiffness,
      damping,
    };
  }

  moveGrab(targetX: number, targetY: number): void {
    if (!this.grab) return;
    this.grab.targetX = targetX;
    this.grab.targetY = targetY;
  }

  endGrab(): void {
    this.grab = null;
  }

  /**
   * Find closest node to (wx, wy) on any block (or shelf if includeShelf=true).
   */
  pickBodyNode(
    wx: number,
    wy: number,
    includeShelf: boolean,
    blocksOnly: boolean,
    maxDist = 0.25
  ): { body: FEMBody; nodeIndex: number; dist: number } | null {
    let best: { body: FEMBody; nodeIndex: number; dist: number } | null = null;
    const candidates: FEMBody[] = [];
    if (!blocksOnly && includeShelf) candidates.push(this.shelf);
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      candidates.push(this.blocks[i]);
    }
    if (blocksOnly && includeShelf) candidates.push(this.shelf);

    for (const body of candidates) {
      if (
        wx < body.aabb.minX - maxDist ||
        wx > body.aabb.maxX + maxDist ||
        wy < body.aabb.minY - maxDist ||
        wy > body.aabb.maxY + maxDist
      ) {
        continue;
      }
      const pos = body.pos;
      let bestNode = -1;
      let bestD2 = maxDist * maxDist;
      for (let i = 0; i < body.numNodes; i++) {
        const dx = pos[i * 2] - wx;
        const dy = pos[i * 2 + 1] - wy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestNode = i;
        }
      }
      if (bestNode !== -1) {
        const dist = Math.sqrt(bestD2);
        if (!best || dist < best.dist) {
          best = { body, nodeIndex: bestNode, dist };
        }
      }
    }
    return best;
  }

  /**
   * Advance simulation by `substeps` substeps covering total duration `frameDt`.
   */
  step(frameDt: number, substeps = 2): void {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const clampedFrameDt = Math.min(Math.max(frameDt, 1e-4), 1 / 30);
    const dt = clampedFrameDt / substeps;

    for (let s = 0; s < substeps; s++) {
      this.substep(dt, s === substeps - 1);
    }

    const t1 = typeof performance !== 'undefined' ? performance.now() : 0;
    this.lastStepMs = t1 - t0;
  }

  substep(dt: number, updateFields = true): void {
    const bodies = this.allBodies;

    // 1. Assemble corotational stiffness/forces, apply BCs, factorize, solve v_free
    for (let bi = 0; bi < bodies.length; bi++) {
      const body = bodies[bi];
      const buf = this.buffers.get(body.id) ?? this.allocateBuffers(body);
      this.assembleAndSolveFree(body, buf, dt);
    }

    // 2. Contact detection
    const contacts = detectContacts(bodies, WORLD_FLOOR_Y, WORLD_WALL_X);
    this.lastContacts = contacts;

    // 3. Exact Delassus compliance PGS contact solve
    if (contacts.length > 0) {
      this.solveContactsDelassus(contacts, dt);
    } else {
      // Smoothly decay shelf contact force readout
      const shelfBuf = this.buffers.get(this.shelf.id);
      if (shelfBuf) {
        for (let i = 0; i < shelfBuf.smoothedContactForce.length; i++) {
          shelfBuf.smoothedContactForce[i] *= 0.85;
        }
      }
      for (let bi = 0; bi < bodies.length; bi++) {
        const body = bodies[bi];
        const buf = this.buffers.get(body.id)!;
        body.vel.set(buf.vFree);
      }
      this.warmStart.clear();
    }

    // 4. Integrate positions + enforce exact support coordinates
    for (let bi = 0; bi < bodies.length; bi++) {
      const body = bodies[bi];
      const pos = body.pos;
      const vel = body.vel;
      const n = body.numNodes;

      for (let i = 0; i < n; i++) {
        const ix = i * 2;
        const iy = ix + 1;
        let vx = vel[ix];
        let vy = vel[iy];
        if (!Number.isFinite(vx) || !Number.isFinite(vy)) {
          vx = 0;
          vy = 0;
        }
        const spd = Math.hypot(vx, vy);
        if (spd > MAX_SPEED) {
          const s = MAX_SPEED / spd;
          vx *= s;
          vy *= s;
        }
        vel[ix] = vx;
        vel[iy] = vy;
        pos[ix] += dt * vx;
        pos[iy] += dt * vy;
      }

      if (body.supports.length > 0) {
        for (const s of body.supports) {
          const ix = s.nodeIndex * 2;
          const iy = ix + 1;
          if (s.fixX) {
            pos[ix] = body.restPos[ix];
            vel[ix] = 0;
          }
          if (s.fixY) {
            pos[iy] = body.restPos[iy];
            vel[iy] = 0;
          }
        }
      }

      updateBodyAABB(body);
    }

    // 5. Update stress/strain fields & reaction force summary (once per frame when called from step())
    if (updateFields) {
      for (let bi = 0; bi < bodies.length; bi++) {
        this.updateBodyFields(bodies[bi]);
      }
      this.updateShelfReactionsSummary();
    }
  }

  private assembleAndSolveFree(body: FEMBody, buf: BodySolverBuffers, dt: number): void {
    const { solver, fInt, fExt, rhs, dv, vFree, Kv } = buf;
    const nNodes = body.numNodes;
    const nDof = nNodes * 2;
    const pos = body.pos;
    const restPos = body.restPos;
    const vel = body.vel;
    const mass = body.mass;
    const alphaM = body.alphaM;
    const alphaK = body.alphaK;
    const kScale = dt * (alphaK + dt);
    const kvScale = alphaK + dt;

    solver.zero();
    fInt.fill(0);
    fExt.fill(0);
    Kv.fill(0);

    // Lumped mass contribution on diagonal
    const mScale = 1 + dt * alphaM;
    for (let i = 0; i < nNodes; i++) {
      const md = mScale * mass[i];
      solver.add(i * 2, i * 2, md);
      solver.add(i * 2 + 1, i * 2 + 1, md);
      // Gravity
      fExt[i * 2 + 1] -= mass[i] * this.gravity;
    }

    // User pointer grab spring
    if (this.grab && this.grab.bodyId === body.id) {
      const idx = this.grab.nodeIndex * 2;
      const dx = this.grab.targetX - pos[idx];
      const dy = this.grab.targetY - pos[idx + 1];
      let fx = this.grab.stiffness * dx - this.grab.damping * vel[idx];
      let fy = this.grab.stiffness * dy - this.grab.damping * vel[idx + 1];
      const fMax = body.isShelf ? body.material.youngsModulus * 0.008 : Math.max(2500, body.totalMass * 220);
      const fMag = Math.hypot(fx, fy);
      if (fMag > fMax) {
        fx = (fx / fMag) * fMax;
        fy = (fy / fMag) * fMax;
      }
      fExt[idx] += fx;
      fExt[idx + 1] += fy;
    }

    // Optional external forces (used for testing / point loads)
    const extList = this.externalNodeForces.get(body.id);
    if (extList) {
      for (const ef of extList) {
        fExt[ef.nodeIndex * 2] += ef.fx;
        fExt[ef.nodeIndex * 2 + 1] += ef.fy;
      }
    }

    // Assemble corotational elements
    if (body.elementType === 'q4') {
      const elements = body.elements;
      for (let e = 0; e < body.numElements; e++) {
        const n0 = elements[e * 4];
        const n1 = elements[e * 4 + 1];
        const n2 = elements[e * 4 + 2];
        const n3 = elements[e * 4 + 3];
        q4Nodes[0] = n0;
        q4Nodes[1] = n1;
        q4Nodes[2] = n2;
        q4Nodes[3] = n3;

        for (let a = 0; a < 4; a++) {
          const ni = q4Nodes[a] * 2;
          q4Xe[a * 2] = restPos[ni];
          q4Xe[a * 2 + 1] = restPos[ni + 1];
          q4xe[a * 2] = pos[ni];
          q4xe[a * 2 + 1] = pos[ni + 1];
        }

        const meta = body.elemMeta[e] as Q4Meta;
        const F = computeQ4CenterF(q4xe, meta);
        const R = polarDecomp2x2(F.f00, F.f01, F.f10, F.f11);

        corotationalElementStep(4, body.elemStiffness0[e], R.c, R.s, q4xe, q4Xe, q4Rot, q4FLoc, q4FOut, q4Krot);

        for (let a = 0; a < 4; a++) {
          const gi = q4Nodes[a] * 2;
          fInt[gi] += q4FOut[a * 2];
          fInt[gi + 1] += q4FOut[a * 2 + 1];
          const vx = vel[gi];
          const vy = vel[gi + 1];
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
          void vx;
          void vy;
          Kv[gi] += kvx;
          Kv[gi + 1] += kvy;
        }
      }
    } else {
      const elements = body.elements;
      for (let e = 0; e < body.numElements; e++) {
        const n0 = elements[e * 3];
        const n1 = elements[e * 3 + 1];
        const n2 = elements[e * 3 + 2];
        cstNodes[0] = n0;
        cstNodes[1] = n1;
        cstNodes[2] = n2;

        for (let a = 0; a < 3; a++) {
          const ni = cstNodes[a] * 2;
          cstXe[a * 2] = restPos[ni];
          cstXe[a * 2 + 1] = restPos[ni + 1];
          cstxe[a * 2] = pos[ni];
          cstxe[a * 2 + 1] = pos[ni + 1];
        }

        const meta = body.elemMeta[e] as CSTMeta;
        const F = computeCSTF(cstxe, meta);
        const R = polarDecomp2x2(F.f00, F.f01, F.f10, F.f11);

        corotationalElementStep(3, body.elemStiffness0[e], R.c, R.s, cstxe, cstXe, cstRot, cstFLoc, cstFOut, cstKrot);

        for (let a = 0; a < 3; a++) {
          const gi = cstNodes[a] * 2;
          fInt[gi] += cstFOut[a * 2];
          fInt[gi + 1] += cstFOut[a * 2 + 1];
          let kvx = 0;
          let kvy = 0;
          for (let b = 0; b < 3; b++) {
            const gj = cstNodes[b] * 2;
            const r0 = a * 2;
            const c0 = b * 2;
            const k00 = cstKrot[r0 * 6 + c0];
            const k01 = cstKrot[r0 * 6 + c0 + 1];
            const k10 = cstKrot[(r0 + 1) * 6 + c0];
            const k11 = cstKrot[(r0 + 1) * 6 + c0 + 1];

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
    }

    // Cache internal forces before Dirichlet BCs for support reaction readout
    body.lastIntForce.set(fInt);

    // Build RHS: dt * (f_ext + f_int - alphaM * M * v - (alphaK + dt) * K_rot * v)
    for (let i = 0; i < nNodes; i++) {
      const ix = i * 2;
      const iy = ix + 1;
      const m = mass[i];
      rhs[ix] = dt * (fExt[ix] + fInt[ix] - alphaM * m * vel[ix] - kvScale * Kv[ix]);
      rhs[iy] = dt * (fExt[iy] + fInt[iy] - alphaM * m * vel[iy] - kvScale * Kv[iy]);
    }

    // Apply Dirichlet BCs
    if (body.supports.length > 0) {
      for (const s of body.supports) {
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
    }

    solver.factorize();
    solver.solve(rhs, dv);

    for (let i = 0; i < nDof; i++) {
      vFree[i] = vel[i] + dv[i];
    }
    if (body.supports.length > 0) {
      for (const s of body.supports) {
        const ix = s.nodeIndex * 2;
        const iy = ix + 1;
        if (s.fixX) vFree[ix] = 0;
        if (s.fixY) vFree[iy] = 0;
      }
    }
  }

  private solveContactsDelassus(contacts: Contact[], dt: number): void {
    const nc = contacts.length;
    const bodies = this.allBodies;

    // 1. Collect active nodes per body and compute exact compliance columns A^-1 e_dof
    const activeNodesPerBody = new Map<number, Set<number>>();
    const touchNode = (body: FEMBody, node: number) => {
      let s = activeNodesPerBody.get(body.id);
      if (!s) {
        s = new Set();
        activeNodesPerBody.set(body.id, s);
      }
      s.add(node);
    };

    for (let c = 0; c < nc; c++) {
      const ct = contacts[c];
      touchNode(ct.bodyA, ct.nodeA);
      if (ct.bodyB) {
        touchNode(ct.bodyB, ct.edgeV1);
        touchNode(ct.bodyB, ct.edgeV2);
      }
    }

    // Track reduced active DOFs and velocities in pooled flat arrays
    const activeBodies: FEMBody[] = [];
    for (const [bodyId, nodeSet] of activeNodesPerBody) {
      const body = this.getBodyById(bodyId);
      if (!body) continue;
      activeBodies.push(body);
      const buf = this.buffers.get(bodyId)!;
      buf.activeCols.clear();
      buf.colPoolUsed = 0;
      buf.contactImpulse.fill(0);
      const nDof = body.numNodes * 2;

      const allocCol = (): Float64Array => {
        if (buf.colPoolUsed < buf.colPool.length) {
          return buf.colPool[buf.colPoolUsed++];
        }
        const arr = new Float64Array(nDof);
        buf.colPool.push(arr);
        buf.colPoolUsed++;
        return arr;
      };

      for (const node of nodeSet) {
        const dofX = node * 2;
        const dofY = dofX + 1;
        const colX = allocCol();
        const colY = allocCol();
        buf.solver.solveUnit(dofX, colX);
        buf.solver.solveUnit(dofY, colY);
        buf.activeCols.set(dofX, colX);
        buf.activeCols.set(dofY, colY);
      }
    }

    // Reduced velocity buffer for all active nodes (updated directly by cached columns)
    const vActMap = new Map<number, Float64Array>();
    const activeNodeList = new Map<number, number[]>();
    for (const body of activeBodies) {
      const buf = this.buffers.get(body.id)!;
      buf.vAct.set(buf.vFree);
      vActMap.set(body.id, buf.vAct);
      activeNodeList.set(body.id, Array.from(activeNodesPerBody.get(body.id)!));
    }

    // Precompute diagonal compliance W_nn, W_tt, tangent vector, target velocity, and warm start
    const tx = new Float64Array(nc);
    const ty = new Float64Array(nc);
    const Wnn = new Float64Array(nc);
    const Wtt = new Float64Array(nc);
    const vTarget = new Float64Array(nc);
    const ln = new Float64Array(nc);
    const lt = new Float64Array(nc);
    const newWarmStart = new Map<string, CachedImpulse>();

    const diagCompliance = (
      ct: Contact,
      dirX: number,
      dirY: number
    ): number => {
      const bufA = this.buffers.get(ct.bodyA.id)!;
      const ax = ct.nodeA * 2;
      const ay = ax + 1;
      const cAx = bufA.activeCols.get(ax)!;
      const cAy = bufA.activeCols.get(ay)!;
      let w =
        dirX * (cAx[ax] * dirX + cAy[ax] * dirY) +
        dirY * (cAx[ay] * dirX + cAy[ay] * dirY);

      if (ct.bodyB) {
        const bufB = this.buffers.get(ct.bodyB.id)!;
        const w1 = 1 - ct.t;
        const w2 = ct.t;
        const b1x = ct.edgeV1 * 2;
        const b1y = b1x + 1;
        const b2x = ct.edgeV2 * 2;
        const b2y = b2x + 1;

        const c1x = bufB.activeCols.get(b1x)!;
        const c1y = bufB.activeCols.get(b1y)!;
        const c2x = bufB.activeCols.get(b2x)!;
        const c2y = bufB.activeCols.get(b2y)!;

        // Weighted impulse f = w1*dir on v1, w2*dir on v2
        const u1x = w1 * dirX;
        const u1y = w1 * dirY;
        const u2x = w2 * dirX;
        const u2y = w2 * dirY;

        // v_B = C_B * f evaluated at v1 and v2
        const vb1x = c1x[b1x] * u1x + c1y[b1x] * u1y + c2x[b1x] * u2x + c2y[b1x] * u2y;
        const vb1y = c1x[b1y] * u1x + c1y[b1y] * u1y + c2x[b1y] * u2x + c2y[b1y] * u2y;
        const vb2x = c1x[b2x] * u1x + c1y[b2x] * u1y + c2x[b2x] * u2x + c2y[b2x] * u2y;
        const vb2y = c1x[b2y] * u1x + c1y[b2y] * u1y + c2x[b2y] * u2x + c2y[b2y] * u2y;

        w += (w1 * vb1x + w2 * vb2x) * dirX + (w1 * vb1y + w2 * vb2y) * dirY;
      }
      return w;
    };

    // Pre-extract direct per-contact references so PGS loop performs zero Map.get() lookups
    const cVActA: Float64Array[] = new Array(nc);
    const cVActB: (Float64Array | null)[] = new Array(nc);
    const cColAx: Float64Array[] = new Array(nc);
    const cColAy: Float64Array[] = new Array(nc);
    const cColB1x: (Float64Array | null)[] = new Array(nc);
    const cColB1y: (Float64Array | null)[] = new Array(nc);
    const cColB2x: (Float64Array | null)[] = new Array(nc);
    const cColB2y: (Float64Array | null)[] = new Array(nc);
    const cNodesA: number[][] = new Array(nc);
    const cNodesB: (number[] | null)[] = new Array(nc);
    const cAx = new Int32Array(nc);
    const cB1x = new Int32Array(nc);
    const cB2x = new Int32Array(nc);
    const cNx = new Float64Array(nc);
    const cNy = new Float64Array(nc);
    const cW1 = new Float64Array(nc);
    const cW2 = new Float64Array(nc);
    const cFric = new Float64Array(nc);

    const applyDirect = (
      vAct: Float64Array,
      colX: Float64Array,
      colY: Float64Array,
      nodes: number[],
      ix: number,
      iy: number
    ) => {
      for (let k = 0; k < nodes.length; k++) {
        const jx = nodes[k] * 2;
        const jy = jx + 1;
        vAct[jx] += colX[jx] * ix + colY[jx] * iy;
        vAct[jy] += colX[jy] * ix + colY[jy] * iy;
      }
    };

    for (let c = 0; c < nc; c++) {
      const ct = contacts[c];
      const bufA = this.buffers.get(ct.bodyA.id)!;
      const ax = ct.nodeA * 2;
      cVActA[c] = vActMap.get(ct.bodyA.id)!;
      cColAx[c] = bufA.activeCols.get(ax)!;
      cColAy[c] = bufA.activeCols.get(ax + 1)!;
      cNodesA[c] = activeNodeList.get(ct.bodyA.id)!;
      cAx[c] = ax;
      cNx[c] = ct.nx;
      cNy[c] = ct.ny;
      cW1[c] = 1 - ct.t;
      cW2[c] = ct.t;
      cFric[c] = ct.friction;

      if (ct.bodyB) {
        const bufB = this.buffers.get(ct.bodyB.id)!;
        const b1x = ct.edgeV1 * 2;
        const b2x = ct.edgeV2 * 2;
        cVActB[c] = vActMap.get(ct.bodyB.id)!;
        cColB1x[c] = bufB.activeCols.get(b1x)!;
        cColB1y[c] = bufB.activeCols.get(b1x + 1)!;
        cColB2x[c] = bufB.activeCols.get(b2x)!;
        cColB2y[c] = bufB.activeCols.get(b2x + 1)!;
        cNodesB[c] = activeNodeList.get(ct.bodyB.id)!;
        cB1x[c] = b1x;
        cB2x[c] = b2x;
      } else {
        cVActB[c] = null;
        cColB1x[c] = null;
        cColB1y[c] = null;
        cColB2x[c] = null;
        cColB2y[c] = null;
        cNodesB[c] = null;
      }

      tx[c] = -ct.ny;
      ty[c] = ct.nx;
      Wnn[c] = diagCompliance(ct, ct.nx, ct.ny);
      Wtt[c] = diagCompliance(ct, tx[c], ty[c]);

      if (ct.gap < 0) {
        vTarget[c] = (-BAUMGARTE_BETA * Math.min(0, ct.gap + PENETRATION_SLOP)) / dt;
      } else {
        vTarget[c] = -ct.gap / dt;
      }

      // Warm-start from previous substep
      const cached = this.warmStart.get(ct.key);
      if (cached && ct.gap < 0.006) {
        const wln = cached.ln * WARM_START_FACTOR;
        const wlt = cached.lt * WARM_START_FACTOR;
        ln[c] = wln;
        lt[c] = wlt;
        const px = wln * cNx[c] + wlt * tx[c];
        const py = wln * cNy[c] + wlt * ty[c];
        applyDirect(cVActA[c], cColAx[c], cColAy[c], cNodesA[c], px, py);
        const vActB = cVActB[c];
        if (vActB) {
          const w1 = cW1[c];
          const w2 = cW2[c];
          applyDirect(vActB, cColB1x[c]!, cColB1y[c]!, cNodesB[c]!, -w1 * px, -w1 * py);
          applyDirect(vActB, cColB2x[c]!, cColB2y[c]!, cNodesB[c]!, -w2 * px, -w2 * py);
        }
      }
    }

    // 2. PGS Iterations (zero Map lookups in inner loop)
    for (let iter = 0; iter < PGS_ITERATIONS; iter++) {
      for (let c = 0; c < nc; c++) {
        const vActA = cVActA[c];
        const vActB = cVActB[c];
        const ax = cAx[c];
        const b1x = cB1x[c];
        const b2x = cB2x[c];
        const w1 = cW1[c];
        const w2 = cW2[c];
        const nxc = cNx[c];
        const nyc = cNy[c];
        const txc = tx[c];
        const tyc = ty[c];

        let vrx = vActA[ax];
        let vry = vActA[ax + 1];
        if (vActB) {
          vrx -= w1 * vActB[b1x] + w2 * vActB[b2x];
          vry -= w1 * vActB[b1x + 1] + w2 * vActB[b2x + 1];
        }

        // Normal impulse update
        const vn = vrx * nxc + vry * nyc;
        const wnn = Wnn[c];
        let dLn = 0;
        if (wnn > 1e-12) {
          const oldLn = ln[c];
          const nextLn = oldLn + (vTarget[c] - vn) / (wnn + 1e-9);
          const clamped = nextLn > 0 ? nextLn : 0;
          dLn = clamped - oldLn;
          ln[c] = clamped;
        }

        if (dLn !== 0) {
          const ix = dLn * nxc;
          const iy = dLn * nyc;
          applyDirect(vActA, cColAx[c], cColAy[c], cNodesA[c], ix, iy);
          if (vActB) {
            const nb = cNodesB[c]!;
            applyDirect(vActB, cColB1x[c]!, cColB1y[c]!, nb, -w1 * ix, -w1 * iy);
            applyDirect(vActB, cColB2x[c]!, cColB2y[c]!, nb, -w2 * ix, -w2 * iy);
          }
          // Refresh relative velocity at this contact after normal impulse
          vrx = vActA[ax];
          vry = vActA[ax + 1];
          if (vActB) {
            vrx -= w1 * vActB[b1x] + w2 * vActB[b2x];
            vry -= w1 * vActB[b1x + 1] + w2 * vActB[b2x + 1];
          }
        }

        // Tangent (Coulomb friction) impulse update
        const vt = vrx * txc + vry * tyc;
        const wtt = Wtt[c];
        if (wtt > 1e-12 && ln[c] > 0) {
          const maxF = cFric[c] * ln[c];
          const oldLt = lt[c];
          let nextLt = oldLt - vt / (wtt + 1e-9);
          if (nextLt > maxF) nextLt = maxF;
          else if (nextLt < -maxF) nextLt = -maxF;
          const dLt = nextLt - oldLt;
          lt[c] = nextLt;

          if (dLt !== 0) {
            const fx = dLt * txc;
            const fy = dLt * tyc;
            applyDirect(vActA, cColAx[c], cColAy[c], cNodesA[c], fx, fy);
            if (vActB) {
              const nb = cNodesB[c]!;
              applyDirect(vActB, cColB1x[c]!, cColB1y[c]!, nb, -w1 * fx, -w1 * fy);
              applyDirect(vActB, cColB2x[c]!, cColB2y[c]!, nb, -w2 * fx, -w2 * fy);
            }
          }
        } else if (ln[c] === 0 && lt[c] !== 0) {
          const dLt = -lt[c];
          lt[c] = 0;
          const fx = dLt * txc;
          const fy = dLt * tyc;
          applyDirect(vActA, cColAx[c], cColAy[c], cNodesA[c], fx, fy);
          if (vActB) {
            const nb = cNodesB[c]!;
            applyDirect(vActB, cColB1x[c]!, cColB1y[c]!, nb, -w1 * fx, -w1 * fy);
            applyDirect(vActB, cColB2x[c]!, cColB2y[c]!, nb, -w2 * fx, -w2 * fy);
          }
        }
      }
    }

    // 3. Accumulate full nodal impulses and do ONE back-solve per active body
    for (let c = 0; c < nc; c++) {
      const ct = contacts[c];
      const lni = ln[c];
      const lti = lt[c];
      newWarmStart.set(ct.key, { ln: lni, lt: lti });
      const px = lni * ct.nx + lti * tx[c];
      const py = lni * ct.ny + lti * ty[c];

      const bufA = this.buffers.get(ct.bodyA.id)!;
      bufA.contactImpulse[ct.nodeA * 2] += px;
      bufA.contactImpulse[ct.nodeA * 2 + 1] += py;

      if (ct.bodyB) {
        const bufB = this.buffers.get(ct.bodyB.id)!;
        const w1 = 1 - ct.t;
        const w2 = ct.t;
        bufB.contactImpulse[ct.edgeV1 * 2] -= w1 * px;
        bufB.contactImpulse[ct.edgeV1 * 2 + 1] -= w1 * py;
        bufB.contactImpulse[ct.edgeV2 * 2] -= w2 * px;
        bufB.contactImpulse[ct.edgeV2 * 2 + 1] -= w2 * py;
      }
    }

    this.warmStart = newWarmStart;

    for (let bi = 0; bi < bodies.length; bi++) {
      const body = bodies[bi];
      const buf = this.buffers.get(body.id)!;
      if (activeNodesPerBody.has(body.id)) {
        // Zero impulses on fixed DOFs
        if (body.supports.length > 0) {
          for (const s of body.supports) {
            const ix = s.nodeIndex * 2;
            const iy = ix + 1;
            if (s.fixX) buf.contactImpulse[ix] = 0;
            if (s.fixY) buf.contactImpulse[iy] = 0;
          }
        }
        buf.solver.solve(buf.contactImpulse, buf.dv);
        const nDof = body.numNodes * 2;
        for (let i = 0; i < nDof; i++) {
          body.vel[i] = buf.vFree[i] + buf.dv[i];
        }
        if (body.supports.length > 0) {
          for (const s of body.supports) {
            const ix = s.nodeIndex * 2;
            const iy = ix + 1;
            if (s.fixX) body.vel[ix] = 0;
            if (s.fixY) body.vel[iy] = 0;
          }
        }
      } else {
        body.vel.set(buf.vFree);
      }
    }

    // Track smoothed contact forces on shelf (for exact reaction force arrow readout)
    const shelfBuf = this.buffers.get(this.shelf.id);
    if (shelfBuf) {
      const invDt = 1 / dt;
      const scf = shelfBuf.smoothedContactForce;
      for (let i = 0; i < scf.length; i++) {
        const instForce = shelfBuf.contactImpulse[i] * invDt;
        scf[i] = 0.88 * scf[i] + 0.12 * instForce;
      }
    }
  }

  private updateBodyFields(body: FEMBody): void {
    const pos = body.pos;
    const elements = body.elements;
    const { c11, c12, c33 } = planeStressCoeffs(body.material.youngsModulus, body.material.poissonRatio);
    const yieldStress = body.material.yieldStress;
    let peakStress = 0;
    let peakUtil = 0;
    let peakStrain = 0;
    let peakX = 0;
    let peakY = 0;

    if (body.elementType === 'q4') {
      for (let e = 0; e < body.numElements; e++) {
        const n0 = elements[e * 4];
        const n1 = elements[e * 4 + 1];
        const n2 = elements[e * 4 + 2];
        const n3 = elements[e * 4 + 3];
        q4Nodes[0] = n0;
        q4Nodes[1] = n1;
        q4Nodes[2] = n2;
        q4Nodes[3] = n3;

        let cx = 0;
        let cy = 0;
        for (let a = 0; a < 4; a++) {
          const ni = q4Nodes[a] * 2;
          q4xe[a * 2] = pos[ni];
          q4xe[a * 2 + 1] = pos[ni + 1];
          cx += pos[ni];
          cy += pos[ni + 1];
        }
        cx *= 0.25;
        cy *= 0.25;

        const meta = body.elemMeta[e] as Q4Meta;
        const F = computeQ4CenterF(q4xe, meta);
        const R = polarDecomp2x2(F.f00, F.f01, F.f10, F.f11);
        const strain = corotationalStrainFromF(F.f00, F.f01, F.f10, F.f11, R.c, R.s);
        const field = body.elemFields[e];
        writeElementFieldFromStrain(
          field,
          strain.exx,
          strain.eyy,
          strain.gammaXY,
          c11,
          c12,
          c33,
          yieldStress,
          cx,
          cy
        );
        if (field.vonMises > peakStress) {
          peakStress = field.vonMises;
          peakUtil = field.utilization;
          peakX = cx;
          peakY = cy;
        }
        if (field.strainMag > peakStrain) peakStrain = field.strainMag;
      }

      // Shelf deflection along center/bottom row
      let maxDefl = 0;
      let maxDeflX = 0;
      let maxDeflY = 0;
      let maxDeflRestY = 0;
      for (let i = 0; i < body.numNodes; i++) {
        const dy = Math.abs(pos[i * 2 + 1] - body.restPos[i * 2 + 1]);
        if (dy > maxDefl) {
          maxDefl = dy;
          maxDeflX = pos[i * 2];
          maxDeflY = pos[i * 2 + 1];
          maxDeflRestY = body.restPos[i * 2 + 1];
        }
      }
      body.maxDeflection = maxDefl;
      body.maxDeflectionPos = { x: maxDeflX, y: maxDeflY, restY: maxDeflRestY };
    } else {
      for (let e = 0; e < body.numElements; e++) {
        const n0 = elements[e * 3];
        const n1 = elements[e * 3 + 1];
        const n2 = elements[e * 3 + 2];
        cstNodes[0] = n0;
        cstNodes[1] = n1;
        cstNodes[2] = n2;

        let cx = 0;
        let cy = 0;
        for (let a = 0; a < 3; a++) {
          const ni = cstNodes[a] * 2;
          cstxe[a * 2] = pos[ni];
          cstxe[a * 2 + 1] = pos[ni + 1];
          cx += pos[ni];
          cy += pos[ni + 1];
        }
        cx /= 3;
        cy /= 3;

        const meta = body.elemMeta[e] as CSTMeta;
        const F = computeCSTF(cstxe, meta);
        const R = polarDecomp2x2(F.f00, F.f01, F.f10, F.f11);
        const strain = corotationalStrainFromF(F.f00, F.f01, F.f10, F.f11, R.c, R.s);
        const field = body.elemFields[e];
        writeElementFieldFromStrain(
          field,
          strain.exx,
          strain.eyy,
          strain.gammaXY,
          c11,
          c12,
          c33,
          yieldStress,
          cx,
          cy
        );
        if (field.vonMises > peakStress) {
          peakStress = field.vonMises;
          peakUtil = field.utilization;
          peakX = cx;
          peakY = cy;
        }
        if (field.strainMag > peakStrain) peakStrain = field.strainMag;
      }
    }

    body.peakStress = peakStress;
    body.peakUtilization = peakUtil;
    body.peakStrain = peakStrain;
    body.peakStressPos = { x: peakX, y: peakY };
  }

  private updateShelfReactionsSummary(): void {
    const shelf = this.shelf;
    const ny = shelf.ny ?? SHELF_NY;
    const buf = this.buffers.get(shelf.id);
    const scf = buf ? buf.smoothedContactForce : null;
    const extList = this.externalNodeForces.get(shelf.id);

    shelf.reactionForces.clear();
    for (const s of shelf.supports) {
      const ix = s.nodeIndex * 2;
      const iy = ix + 1;
      let extFx = 0;
      let extFy = -shelf.mass[s.nodeIndex] * this.gravity;
      if (extList) {
        for (const ef of extList) {
          if (ef.nodeIndex === s.nodeIndex) {
            extFx += ef.fx;
            extFy += ef.fy;
          }
        }
      }
      if (scf) {
        extFx += scf[ix];
        extFy += scf[iy];
      }
      const rx = s.fixX ? -(shelf.lastIntForce[ix] + extFx) : 0;
      const ry = s.fixY ? -(shelf.lastIntForce[iy] + extFy) : 0;
      shelf.reactionForces.set(s.nodeIndex, { fx: rx, fy: ry });
    }

    // Group adjacent support nodes into visual brackets
    const byCol = new Map<number, { col: number; x: number; y: number; fx: number; fy: number; kind: SupportBracketSummary['kind'] }>();
    for (const s of shelf.supports) {
      const col = Math.floor(s.nodeIndex / (ny + 1));
      const rf = shelf.reactionForces.get(s.nodeIndex) ?? { fx: 0, fy: 0 };
      const existing = byCol.get(col);
      const px = shelf.pos[s.nodeIndex * 2];
      const py = shelf.pos[s.nodeIndex * 2 + 1];
      if (!existing) {
        byCol.set(col, { col, x: px, y: py, fx: rf.fx, fy: rf.fy, kind: s.kind });
      } else {
        existing.fx += rf.fx;
        existing.fy += rf.fy;
        // Anchor display at bottom node
        if (py < existing.y) {
          existing.y = py;
          existing.x = px;
        }
      }
    }

    const sortedCols = Array.from(byCol.values()).sort((a, b) => a.col - b.col);
    const brackets: SupportBracketSummary[] = [];
    let group: typeof sortedCols = [];

    const flush = () => {
      if (group.length === 0) return;
      let fx = 0;
      let fy = 0;
      let x = 0;
      let y = 0;
      for (const g of group) {
        fx += g.fx;
        fy += g.fy;
        x += g.x;
        y += g.y;
      }
      x /= group.length;
      y /= group.length;
      const colStart = group[0].col;
      const colEnd = group[group.length - 1].col;
      const key = `${colStart}-${colEnd}-${group[0].kind}`;
      const prev = this.smoothedShelfReactions.get(key);
      if (prev) {
        prev.fx = 0.85 * prev.fx + 0.15 * fx;
        prev.fy = 0.85 * prev.fy + 0.15 * fy;
      } else {
        this.smoothedShelfReactions.set(key, { fx, fy });
      }
      const sm = this.smoothedShelfReactions.get(key)!;
      brackets.push({
        x,
        y,
        fx: sm.fx,
        fy: sm.fy,
        kind: group[0].kind,
        colStart,
        colEnd,
      });
      group = [];
    };

    for (const c of sortedCols) {
      if (group.length === 0 || (c.col - group[group.length - 1].col <= 1 && c.kind === group[0].kind)) {
        group.push(c);
      } else {
        flush();
        group.push(c);
      }
    }
    flush();

    this.lastShelfReactions = brackets;
  }

  getShelfNodeAt(col: number, row: number): number {
    return shelfNodeIndex(col, row, this.shelf.ny ?? SHELF_NY);
  }

  getTelemetry(fps: number): SimTelemetry {
    let objectsPeakStress = 0;
    let objectsPeakUtil = 0;
    let objectsPeakStrain = 0;
    let totalBlockMass = 0;
    let totalElements = this.shelf.numElements;
    let totalDofs = this.shelf.numNodes * 2;

    for (const b of this.blocks) {
      totalBlockMass += b.totalMass;
      totalElements += b.numElements;
      totalDofs += b.numNodes * 2;
      if (b.peakStress > objectsPeakStress) objectsPeakStress = b.peakStress;
      if (b.peakUtilization > objectsPeakUtil) objectsPeakUtil = b.peakUtilization;
      if (b.peakStrain > objectsPeakStrain) objectsPeakStrain = b.peakStrain;
    }

    let totalReactionN = 0;
    for (const r of this.shelf.reactionForces.values()) {
      totalReactionN += r.fy;
    }

    return {
      fps,
      stepMs: this.lastStepMs,
      shelfPeakStressMPa: this.shelf.peakStress / 1e6,
      shelfPeakUtil: this.shelf.peakUtilization,
      shelfMaxDeflectionMm: this.shelf.maxDeflection * 1000,
      shelfMaxDeflectionPos: this.shelf.maxDeflectionPos,
      shelfYieldStressMPa: this.shelf.material.yieldStress / 1e6,
      shelfDisplayScaleMPa: this.shelf.material.displayStressScale / 1e6,
      objectsPeakStressMPa: objectsPeakStress / 1e6,
      objectsPeakUtil,
      objectsPeakStrainPct: objectsPeakStrain * 100,
      shelfPeakStrainPct: this.shelf.peakStrain * 100,
      totalBlockMassKg: totalBlockMass,
      shelfMassKg: this.shelf.totalMass,
      blockCount: this.blocks.length,
      totalElements,
      totalDofs,
      contactCount: this.lastContacts.length,
      totalReactionN,
      supportReactions: this.lastShelfReactions,
    };
  }
}
