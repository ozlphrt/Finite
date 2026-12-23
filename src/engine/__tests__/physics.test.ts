import { describe, expect, it } from 'vitest';
import { BandedCholesky, DenseCholesky } from '../linalg';
import { BLOCK_MATERIALS, SHELF_MATERIALS } from '../materials';
import { createBlockBody } from '../mesher';
import { createShelf, applyShelfSupports, SHELF_NX, SHELF_NY, shelfNodeIndex } from '../shelf';
import {
  computeCSTF,
  computeQ4CenterF,
  corotationalElementStep,
  corotationalStrainFromF,
  polarDecomp2x2,
} from '../fem';
import { FEMWorld } from '../world';
import type { CSTMeta, Q4Meta } from '../types';

describe('Linear Algebra Solvers', () => {
  it('BandedCholesky solves SPD banded system accurately', () => {
    const n = 40;
    const bw = 6;
    const solver = new BandedCholesky(n, bw);
    const A = Array.from({ length: n }, () => new Float64Array(n));
    for (let i = 0; i < n; i++) {
      const diag = 12 + (i % 5);
      A[i][i] = diag;
      solver.add(i, i, diag);
      for (let j = i + 1; j < Math.min(n, i + bw + 1); j++) {
        const val = -0.35 / (j - i);
        A[i][j] = val;
        A[j][i] = val;
        solver.add(i, j, val);
      }
    }
    const rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) rhs[i] = Math.sin(i * 1.3) + 0.5;
    expect(solver.factorize()).toBe(true);
    const x = new Float64Array(n);
    solver.solve(rhs, x);

    let maxErr = 0;
    for (let i = 0; i < n; i++) {
      let ax = 0;
      for (let j = 0; j < n; j++) ax += A[i][j] * x[j];
      maxErr = Math.max(maxErr, Math.abs(ax - rhs[i]));
    }
    expect(maxErr).toBeLessThan(1e-10);
  });

  it('DenseCholesky solves SPD system and solveUnit matches identity columns', () => {
    const n = 16;
    const solver = new DenseCholesky(n);
    const A = Array.from({ length: n }, () => new Float64Array(n));
    for (let i = 0; i < n; i++) {
      A[i][i] = 10 + i * 0.2;
      solver.add(i, i, A[i][i]);
      for (let j = i + 1; j < n; j++) {
        const v = Math.cos(i + j * 1.7) * 0.25;
        A[i][j] = v;
        A[j][i] = v;
        solver.add(i, j, v);
      }
    }
    expect(solver.factorize()).toBe(true);
    const col = new Float64Array(n);
    solver.solveUnit(5, col);
    let maxErr = 0;
    for (let i = 0; i < n; i++) {
      let ax = 0;
      for (let j = 0; j < n; j++) ax += A[i][j] * col[j];
      maxErr = Math.max(maxErr, Math.abs(ax - (i === 5 ? 1 : 0)));
    }
    expect(maxErr).toBeLessThan(1e-10);
  });
});

describe('Corotational Frame Invariance', () => {
  it('yields zero internal force and zero strain for rigidly rotated Q4 shelf', () => {
    const shelf = createShelf(1, SHELF_MATERIALS.wood);
    const angle = (73 * Math.PI) / 180;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const tx = 2.5;
    const ty = -1.3;

    const Xe = new Float64Array(8);
    const xe = new Float64Array(8);
    const rot = new Float64Array(8);
    const fLoc = new Float64Array(8);
    const fOut = new Float64Array(8);
    const Krot = new Float64Array(64);

    let maxForce = 0;
    let maxStrain = 0;
    for (let e = 0; e < shelf.numElements; e++) {
      for (let a = 0; a < 4; a++) {
        const n = shelf.elements[e * 4 + a];
        const rx = shelf.restPos[n * 2];
        const ry = shelf.restPos[n * 2 + 1];
        Xe[a * 2] = rx;
        Xe[a * 2 + 1] = ry;
        xe[a * 2] = tx + c * rx - s * ry;
        xe[a * 2 + 1] = ty + s * rx + c * ry;
      }
      const meta = shelf.elemMeta[e] as Q4Meta;
      const F = computeQ4CenterF(xe, meta);
      const R = polarDecomp2x2(F.f00, F.f01, F.f10, F.f11);
      corotationalElementStep(4, shelf.elemStiffness0[e], R.c, R.s, xe, Xe, rot, fLoc, fOut, Krot);
      for (let i = 0; i < 8; i++) maxForce = Math.max(maxForce, Math.abs(fOut[i]));
      const str = corotationalStrainFromF(F.f00, F.f01, F.f10, F.f11, R.c, R.s);
      maxStrain = Math.max(maxStrain, Math.abs(str.exx), Math.abs(str.eyy), Math.abs(str.gammaXY));
    }
    expect(maxForce).toBeLessThan(1e-6);
    expect(maxStrain).toBeLessThan(1e-9);
  });

  it('yields zero internal force and zero strain for rigidly rotated CST L-shape block', () => {
    const angle = (73 * Math.PI) / 180;
    const block = createBlockBody(
      2,
      { shapeKind: 'L-shape', material: BLOCK_MATERIALS.stone, angle, seed: 101 },
      2.5,
      -1.3
    );
    const Xe = new Float64Array(6);
    const xe = new Float64Array(6);
    const rot = new Float64Array(6);
    const fLoc = new Float64Array(6);
    const fOut = new Float64Array(6);
    const Krot = new Float64Array(36);

    let maxForce = 0;
    let maxStrain = 0;
    for (let e = 0; e < block.numElements; e++) {
      for (let a = 0; a < 3; a++) {
        const n = block.elements[e * 3 + a];
        Xe[a * 2] = block.restPos[n * 2];
        Xe[a * 2 + 1] = block.restPos[n * 2 + 1];
        xe[a * 2] = block.pos[n * 2];
        xe[a * 2 + 1] = block.pos[n * 2 + 1];
      }
      const meta = block.elemMeta[e] as CSTMeta;
      const F = computeCSTF(xe, meta);
      const R = polarDecomp2x2(F.f00, F.f01, F.f10, F.f11);
      corotationalElementStep(3, block.elemStiffness0[e], R.c, R.s, xe, Xe, rot, fLoc, fOut, Krot);
      for (let i = 0; i < 6; i++) maxForce = Math.max(maxForce, Math.abs(fOut[i]));
      const str = corotationalStrainFromF(F.f00, F.f01, F.f10, F.f11, R.c, R.s);
      maxStrain = Math.max(maxStrain, Math.abs(str.exx), Math.abs(str.eyy), Math.abs(str.gammaXY));
    }
    expect(maxForce).toBeLessThan(1e-6);
    expect(maxStrain).toBeLessThan(1e-9);
  });
});

describe('Analytical Beam Deflection Benchmarks', () => {
  it('simply-supported shelf matches analytical beam theory and stress signs', () => {
    const world = new FEMWorld(SHELF_MATERIALS.wood, 0.22);
    world.gravity = 0;
    world.setSupportPreset('simply-supported');
    const P = 1000;
    const midCol = Math.floor(SHELF_NX / 2);
    const loadNode = shelfNodeIndex(midCol, SHELF_NY, SHELF_NY);
    world.setExternalNodeForce(world.shelf.id, loadNode, 0, -P);

    // Increase damping slightly to converge rapidly to static equilibrium
    world.shelf.alphaM = 8.0;
    for (let i = 0; i < 400; i++) {
      world.substep(1 / 120);
    }

    const numDefl = world.shelf.restPos[loadNode * 2 + 1] - world.shelf.pos[loadNode * 2 + 1];
    const L = 4.0;
    const h = 0.22;
    const E = SHELF_MATERIALS.wood.youngsModulus;
    const nu = SHELF_MATERIALS.wood.poissonRatio;
    const G = E / (2 * (1 + nu));
    const I = (1 * h * h * h) / 12;
    const A = h;
    const kappa = 5 / 6;
    const timoshenkoDefl = (P * L * L * L) / (48 * E * I) + (P * L) / (4 * kappa * G * A);

    const ratio = numDefl / timoshenkoDefl;
    console.log(
      `Simply-supported deflection: num=${(numDefl * 1000).toFixed(2)}mm, Timoshenko=${(timoshenkoDefl * 1000).toFixed(2)}mm, ratio=${ratio.toFixed(3)}`
    );
    expect(ratio).toBeGreaterThan(0.88);
    expect(ratio).toBeLessThan(1.12);

    // Check stress signs near quarter-span: top in compression (<0), bottom in tension (>0)
    const nx = world.shelf.nx ?? SHELF_NX;
    const ny = world.shelf.ny ?? SHELF_NY;
    const colQ = Math.round(nx * 0.28);
    const elemBot = colQ * ny + 0;
    const elemTop = colQ * ny + (ny - 1);
    expect(world.shelf.elemFields[elemTop].signedStress).toBeLessThan(0);
    expect(world.shelf.elemFields[elemBot].signedStress).toBeGreaterThan(0);
  });

  it('cantilever shelf matches analytical beam theory and reverses stress signs', () => {
    const world = new FEMWorld(SHELF_MATERIALS.wood, 0.22);
    world.gravity = 0;
    world.setSupportPreset('cantilever-left');
    const P = 400;
    const tipNode = shelfNodeIndex(SHELF_NX, SHELF_NY, SHELF_NY);
    world.setExternalNodeForce(world.shelf.id, tipNode, 0, -P);

    world.shelf.alphaM = 8.0;
    for (let i = 0; i < 600; i++) {
      world.substep(1 / 120);
    }

    const numDefl = world.shelf.restPos[tipNode * 2 + 1] - world.shelf.pos[tipNode * 2 + 1];
    const L = 4.0;
    const h = 0.22;
    const E = SHELF_MATERIALS.wood.youngsModulus;
    const nu = SHELF_MATERIALS.wood.poissonRatio;
    const G = E / (2 * (1 + nu));
    const I = (1 * h * h * h) / 12;
    const A = h;
    const kappa = 5 / 6;
    const timoshenkoDefl = (P * L * L * L) / (3 * E * I) + (P * L) / (kappa * G * A);

    const ratio = numDefl / timoshenkoDefl;
    console.log(
      `Cantilever deflection: num=${(numDefl * 1000).toFixed(2)}mm, Timoshenko=${(timoshenkoDefl * 1000).toFixed(2)}mm, ratio=${ratio.toFixed(3)}`
    );
    expect(ratio).toBeGreaterThan(0.85);
    expect(ratio).toBeLessThan(1.15);

    // Near fixed wall: top in tension (>0), bottom in compression (<0)
    const nx = world.shelf.nx ?? SHELF_NX;
    const ny = world.shelf.ny ?? SHELF_NY;
    const colNearWall = Math.max(1, Math.round(nx * 0.07));
    const elemBot = colNearWall * ny + 0;
    const elemTop = colNearWall * ny + (ny - 1);
    expect(world.shelf.elemFields[elemTop].signedStress).toBeGreaterThan(0);
    expect(world.shelf.elemFields[elemBot].signedStress).toBeLessThan(0);
  });
});

describe('Multi-Block Stacking & Equilibrium', () => {
  it('stacks 3 distinct shapes stably with valid stress and reaction equilibrium', () => {
    const world = new FEMWorld(SHELF_MATERIALS.wood, 0.22);
    world.setSupportPreset('simply-supported');
    world.spawnBlock(
      { shapeKind: 'plank', material: BLOCK_MATERIALS.timber, angle: 0, seed: 11 },
      -0.4,
      0.35
    );
    world.spawnBlock(
      { shapeKind: 'L-shape', material: BLOCK_MATERIALS.stone, angle: 0, seed: 22 },
      -0.45,
      0.85
    );
    world.spawnBlock(
      { shapeKind: 'polygon', material: BLOCK_MATERIALS.lead, angle: 0.1, seed: 33 },
      0.65,
      0.55
    );

    const dt = 1 / 120;
    for (let i = 0; i < 360; i++) {
      world.substep(dt, i === 359);
    }

    // All positions and velocities finite, no tunneling below shelf
    for (const body of world.allBodies) {
      for (let i = 0; i < body.pos.length; i++) {
        expect(Number.isFinite(body.pos[i])).toBe(true);
        expect(Number.isFinite(body.vel[i])).toBe(true);
      }
    }
    for (const block of world.blocks) {
      expect(block.aabb.minY).toBeGreaterThan(-0.35);
      expect(block.peakStress).toBeGreaterThan(100);
    }

    expect(world.shelf.peakStress).toBeGreaterThan(1000);
    expect(world.shelf.maxDeflection).toBeGreaterThan(0.005);

    const telemetry = world.getTelemetry(60);
    const totalWeightN = (world.shelf.totalMass + telemetry.totalBlockMassKg) * world.gravity;
    const errRatio = Math.abs(telemetry.totalReactionN - totalWeightN) / totalWeightN;
    console.log(
      `Stack test: shelfPeak=${telemetry.shelfPeakStressMPa.toFixed(3)}MPa, defl=${telemetry.shelfMaxDeflectionMm.toFixed(1)}mm, objPeak=${telemetry.objectsPeakStressMPa.toFixed(3)}MPa, R=${telemetry.totalReactionN.toFixed(0)}N vs W=${totalWeightN.toFixed(0)}N (err=${(errRatio * 100).toFixed(2)}%)`
    );
    expect(errRatio).toBeLessThan(0.08);
  });

  it('supports switching preset safely without NaNs', () => {
    const shelf = createShelf(1, SHELF_MATERIALS.wood);
    applyShelfSupports(shelf, 'three-point');
    expect(shelf.supports.length).toBe(3);
    applyShelfSupports(shelf, 'center-pillar');
    expect(shelf.supports.length).toBeGreaterThanOrEqual(3);
  });
});

describe('High-Resolution Mesh, RCM Bandwidth & Performance', () => {
  it('RCM reordering keeps half-bandwidth well below dense size for High and Ultra blocks', () => {
    const highL = createBlockBody(
      1,
      { shapeKind: 'L-shape', material: BLOCK_MATERIALS.stone, angle: 0, seed: 55 },
      0,
      0,
      2
    );
    const ultraPoly = createBlockBody(
      2,
      { shapeKind: 'polygon', material: BLOCK_MATERIALS.timber, angle: 0, seed: 77 },
      0,
      0,
      3
    );
    console.log(
      `RCM high L-shape: nodes=${highL.numNodes}, elems=${highL.numElements}, bw=${highL.dofBandwidth}/${highL.numNodes * 2}`
    );
    console.log(
      `RCM ultra poly: nodes=${ultraPoly.numNodes}, elems=${ultraPoly.numElements}, bw=${ultraPoly.dofBandwidth}/${ultraPoly.numNodes * 2}`
    );
    expect(highL.dofBandwidth).toBeDefined();
    expect(highL.dofBandwidth!).toBeLessThan(highL.numNodes * 2 * 0.65);
    expect(ultraPoly.dofBandwidth!).toBeLessThan(ultraPoly.numNodes * 2 * 0.65);
    expect(highL.numElements).toBeGreaterThan(30);
    expect(ultraPoly.numElements).toBeGreaterThan(80);
  });

  it('switches standard -> high -> ultra cleanly preserving block count and finite state', () => {
    const world = new FEMWorld(SHELF_MATERIALS.wood, 0.22, 'standard');
    world.spawnWelcomeStack();
    const origShelfSupports = world.shelf.supports.length;
    const origCount = world.blocks.length;
    const stdElems = world.getTelemetry(60).totalElements;

    world.setResolution('high');
    const highElems = world.getTelemetry(60).totalElements;
    expect(world.blocks.length).toBe(origCount);
    expect(world.shelf.supports.length).toBe(origShelfSupports);
    expect(highElems).toBeGreaterThan(stdElems * 2.5);

    world.setResolution('ultra');
    const ultraElems = world.getTelemetry(60).totalElements;
    expect(world.blocks.length).toBe(origCount);
    expect(world.shelf.supports.length).toBe(origShelfSupports);
    expect(ultraElems).toBeGreaterThan(highElems * 1.5);

    for (const b of world.allBodies) {
      for (let i = 0; i < b.pos.length; i++) {
        expect(Number.isFinite(b.pos[i])).toBe(true);
      }
    }
    console.log(`Resolution scaling elems: standard=${stdElems}, high=${highElems}, ultra=${ultraElems}`);
  });

  it('benchmarks 6 high-resolution stacked shapes on the 56x6 shelf', () => {
    const world = new FEMWorld(SHELF_MATERIALS.wood, 0.22, 'high');
    world.spawnBlock({ shapeKind: 'L-shape', material: BLOCK_MATERIALS.stone, angle: 0, seed: 101 }, -1.1, 0.48);
    world.spawnBlock({ shapeKind: 'arch', material: BLOCK_MATERIALS.timber, angle: 0, seed: 202 }, 0.0, 0.36);
    world.spawnBlock({ shapeKind: 'polygon', material: BLOCK_MATERIALS.lead, angle: 0.2, seed: 303 }, 1.1, 0.48);
    world.spawnBlock({ shapeKind: 'plank', material: BLOCK_MATERIALS.timber, angle: 0, seed: 404 }, 0.0, 0.92);
    world.spawnBlock({ shapeKind: 'T-shape', material: BLOCK_MATERIALS.stone, angle: 0, seed: 505 }, -0.45, 1.45);
    world.spawnBlock({ shapeKind: 'wedge', material: BLOCK_MATERIALS.rubber, angle: 0, seed: 606 }, 0.45, 1.38);

    // Warm up JIT before measuring
    for (let f = 0; f < 5; f++) {
      world.step(1 / 60, 2);
    }
    const t0 = performance.now();
    const frames = 30; // 60 substeps at 2 substeps/frame
    for (let f = 0; f < frames; f++) {
      world.step(1 / 60, 2);
    }
    const elapsedMs = performance.now() - t0;
    const msPerFrame = elapsedMs / frames;
    const tel = world.getTelemetry(60);
    console.log(
      `High-res 6-block benchmark: ${tel.totalElements} elems, ${tel.totalDofs} DOFs, ${msPerFrame.toFixed(2)} ms/frame (2 substeps), shelfPeak=${tel.shelfPeakStressMPa.toFixed(3)}MPa, objPeak=${tel.objectsPeakStressMPa.toFixed(3)}MPa`
    );

    for (const b of world.allBodies) {
      for (let i = 0; i < b.pos.length; i++) {
        expect(Number.isFinite(b.pos[i])).toBe(true);
        expect(Number.isFinite(b.vel[i])).toBe(true);
      }
    }
    for (const block of world.blocks) {
      expect(block.aabb.minY).toBeGreaterThan(-0.55);
      expect(block.peakStress).toBeGreaterThan(50);
    }
    expect(world.shelf.peakStress).toBeGreaterThan(1000);
  });
});
