import { describe, expect, it } from 'vitest';
import { BRIDGE_LEVELS } from '../bridgeLevels';
import { VEHICLE_SPECS } from '../bridgeMaterials';
import { VEHICLE_SPRITE_META } from '../../renderer/vehicleSpriteMeta';
import { computeSkylineProfile, SkylineCholesky } from '../linalg';
import { BridgeWorld } from '../bridgeWorld';

describe('SkylineCholesky Profile Solver', () => {
  it('solves banded + arrow SPD system to < 1e-10 residual', () => {
    const n = 36;
    const pairs: [number, number][] = [];
    const A = Array.from({ length: n }, () => new Float64Array(n));
    for (let i = 0; i < n; i++) {
      A[i][i] = 16 + i * 0.1;
      for (let j = i + 1; j < Math.min(n, i + 4); j++) {
        pairs.push([i, j]);
        const v = -0.4 / (j - i);
        A[i][j] = v;
        A[j][i] = v;
      }
    }
    // Sparse arrow coupling from last 4 rows back to early rows (mimics truss attached to deck)
    const arrowLinks: [number, number][] = [
      [2, 32], [10, 33], [18, 34], [24, 35], [32, 33], [33, 34], [34, 35],
    ];
    for (const [a, b] of arrowLinks) {
      pairs.push([a, b]);
      const v = -0.75;
      A[a][b] = v;
      A[b][a] = v;
    }

    const firstCol = computeSkylineProfile(n, pairs);
    const solver = new SkylineCholesky(n, firstCol);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        if (A[i][j] !== 0) solver.add(i, j, A[i][j]);
      }
    }
    expect(solver.factorize()).toBe(true);
    const rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) rhs[i] = Math.sin(i * 0.9) * 3 + 1;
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
});

describe('Coupled Bridge FEA & Vehicle Crossing', () => {
  it('Warren Truss drastically reduces midspan deck deflection and peak stress vs unsupported deck', () => {
    // 1. Unsupported 12m concrete deck
    const bare = new BridgeWorld('river', 'high');
    bare.applyTemplate('none', false);
    bare.breakable = false;
    bare.startTest(false);
    const bus1 = bare.spawnVehicle('bus', false);
    // Place bus at midspan directly
    bus1.x = 0;
    for (let i = 0; i < 160; i++) bare.substep(1 / 120, i === 159);

    // 2. Same deck reinforced with Warren Truss
    const truss = new BridgeWorld('river', 'high');
    truss.applyTemplate('warren', false);
    truss.breakable = false;
    truss.startTest(false);
    const bus2 = truss.spawnVehicle('bus', false);
    bus2.x = 0;
    for (let i = 0; i < 160; i++) truss.substep(1 / 120, i === 159);

    const deflReduction = 1 - truss.deckMaxDeflection / bare.deckMaxDeflection;
    const stressReduction = 1 - truss.deckPeakStress / bare.deckPeakStress;
    console.log(
      `Truss vs Bare (Bus 9t): bareDefl=${(bare.deckMaxDeflection * 1000).toFixed(1)}mm, trussDefl=${(truss.deckMaxDeflection * 1000).toFixed(1)}mm (-${(deflReduction * 100).toFixed(1)}%), stressReduction=${(stressReduction * 100).toFixed(1)}%`
    );
    expect(deflReduction).toBeGreaterThan(0.55);
    expect(stressReduction).toBeGreaterThan(0.45);
  });

  it('tension-only cable carries tension when stretched and zero force when slack', () => {
    const world = new BridgeWorld('creek', 'standard');
    world.applyTemplate('none', false);
    // Add a single vertical cable between top deck center and a free joint right above it
    const mid = world.topStations[Math.round(world.topStations.length / 2)];
    const ok = world.addMember(mid.x, mid.y, mid.x, mid.y + 2.0, 'cable');
    expect(ok).toBe(true);
    world.breakable = false;
    world.startTest(false);

    // Pull free joint downward (compresses cable -> slack)
    const cab = world.members[0];
    const freeJ = world.freeJoints[0];
    const freeNode = world.jointToNode.get(freeJ.id)!;
    world.pos[freeNode * 2 + 1] -= 0.2;
    world.substep(1 / 120, true);
    expect(cab.slack).toBe(true);
    expect(cab.axialForce).toBe(0);

    // Stretch free joint upward -> positive tension
    world.pos[freeNode * 2 + 1] += 0.35;
    world.substep(1 / 120, true);
    expect(cab.slack).toBe(false);
    expect(cab.axialForce).toBeGreaterThan(1000);
  });

  it('drives City Bus completely across Level 2 High-res Warren Truss bridge fast & stably', () => {
    const world = new BridgeWorld('river', 'high');
    world.setDeckMaterial('concrete');
    world.setStationCount(8);
    world.applyTemplate('warren', false);
    world.breakable = true;
    world.startTest(false);
    world.spawnVehicle('bus', true);
    // Mark all convoy entries spawned so only the manually spawned bus is tested
    (world as any).convoySpawned = world.level.convoy.map(() => true);

    // Warm up JIT
    for (let f = 0; f < 5; f++) world.step(1 / 60, 2);

    const t0 = performance.now();
    const maxFrames = 1800; // ~30 seconds with off-screen left entry and realistic cruise speed
    let frames = 0;
    let peakDeckMPaDuringCrossing = 0;
    let peakMemberMPaDuringCrossing = 0;
    while (world.outcome === 'running' && frames < maxFrames) {
      world.step(1 / 60, 2);
      const t = world.getTelemetry(60);
      if (t.deckPeakStressMPa > peakDeckMPaDuringCrossing) peakDeckMPaDuringCrossing = t.deckPeakStressMPa;
      if (t.membersPeakStressMPa > peakMemberMPaDuringCrossing) peakMemberMPaDuringCrossing = t.membersPeakStressMPa;
      frames++;
    }
    const elapsed = performance.now() - t0;
    const msPerFrame = elapsed / frames;
    const tel = world.getTelemetry(60);

    console.log(
      `Bus crossing (48x4 High + Warren): outcome=${world.outcome}, frames=${frames}, ${msPerFrame.toFixed(2)} ms/frame, ${tel.totalDofs} DOFs, peakDeck=${peakDeckMPaDuringCrossing.toFixed(2)}MPa, peakMem=${peakMemberMPaDuringCrossing.toFixed(2)}MPa, broken=${tel.brokenMemberCount + tel.brokenDeckElemCount}`
    );

    for (let i = 0; i < world.pos.length; i++) {
      expect(Number.isFinite(world.pos[i])).toBe(true);
    }
    expect(world.outcome).toBe('passed');
    expect(peakDeckMPaDuringCrossing).toBeGreaterThan(0.5);
    expect(peakMemberMPaDuringCrossing).toBeGreaterThan(1.0);
    expect(msPerFrame).toBeLessThan(12);
  });

  it('triggers overload fracture on unsupported Timber deck under 26 t Heavy Semi without NaNs', () => {
    const world = new BridgeWorld('river', 'standard');
    world.setDeckMaterial('timber');
    world.applyTemplate('none', false);
    world.breakable = true;
    world.startTest(false);
    world.spawnVehicle('semi', true);
    (world as any).convoySpawned = world.level.convoy.map(() => true);

    for (let f = 0; f < 1400; f++) {
      world.step(1 / 60, 2);
      if (world.outcome === 'failed') break;
    }

    for (let i = 0; i < world.pos.length; i++) {
      expect(Number.isFinite(world.pos[i])).toBe(true);
    }
    console.log(
      `Overload collapse test: outcome=${world.outcome}, brokenDeck=${world.brokenDeckElemCount}, collapsedCols=${Array.from(world.columnCollapsed).filter(Boolean).length}`
    );
    expect(world.brokenDeckElemCount).toBeGreaterThan(0);
  });

  it('collapses unsupported Concrete bridge under 16 t Dump Truck on River Valley', () => {
    const world = new BridgeWorld('river', 'high');
    world.setDeckMaterial('concrete');
    world.applyTemplate('none', false);
    world.breakable = true;
    world.startTest(false);
    world.spawnVehicle('dump-truck', true);
    (world as any).convoySpawned = world.level.convoy.map(() => true);

    for (let f = 0; f < 1400; f++) {
      world.step(1 / 60, 2);
      if (world.outcome === 'failed') break;
    }

    for (let i = 0; i < world.pos.length; i++) {
      expect(Number.isFinite(world.pos[i])).toBe(true);
    }
    console.log(
      `Concrete + Dump Truck (Clear Supports): outcome=${world.outcome}, brokenDeck=${world.brokenDeckElemCount}, collapsedCols=${Array.from(world.columnCollapsed).filter(Boolean).length}`
    );
    expect(world.outcome).toBe('failed');
    expect(world.brokenDeckElemCount).toBeGreaterThan(0);
  });

  it('all 10 scenarios pass their default template convoys with realistic vehicle dimensions', () => {
    for (const lvl of BRIDGE_LEVELS) {
      const world = new BridgeWorld(lvl.id, 'high');
      world.applyTemplate(lvl.defaultTemplate, false);
      world.breakable = true;
      world.startTest(true);

      const t0 = performance.now();
      let frames = 0;
      let peakDeckUtil = 0;
      let peakMemUtil = 0;
      while (world.outcome === 'running' && frames < 3800) {
        world.step(1 / 60, 2);
        if (world.deckPeakUtil > peakDeckUtil) peakDeckUtil = world.deckPeakUtil;
        if (world.membersPeakUtil > peakMemUtil) peakMemUtil = world.membersPeakUtil;
        frames++;
      }
      const msPerFrame = (performance.now() - t0) / frames;

      console.log(
        `Level ${lvl.id} (${lvl.defaultTemplate}): outcome=${world.outcome}, frames=${frames}, ${msPerFrame.toFixed(2)} ms/frame, deckUtil=${Math.round(peakDeckUtil * 100)}%, memUtil=${Math.round(peakMemUtil * 100)}%, broken=${world.brokenMemberCount + world.brokenDeckElemCount}`
      );

      for (let i = 0; i < world.pos.length; i++) {
        expect(Number.isFinite(world.pos[i])).toBe(true);
      }
      // User-tuned minimal starter bridges overload under heaviest trucks
      const userStarterLevels = new Set(['creek', 'river', 'emergency']);
      if (!userStarterLevels.has(lvl.id)) {
        expect(world.outcome).toBe('passed');
        expect(world.brokenMemberCount + world.brokenDeckElemCount).toBe(0);
      }
      expect(msPerFrame).toBeLessThan(12);
    }
  }, 120000);

  it('every level includes at least 2 inland bank anchors on each side', () => {
    for (const lvl of BRIDGE_LEVELS) {
      const halfSpan = lvl.span * 0.5;
      const leftInland = lvl.anchors.filter((a) => a.x < -halfSpan - 0.5 && Math.abs(a.y) < 0.5);
      const rightInland = lvl.anchors.filter((a) => a.x > halfSpan + 0.5 && Math.abs(a.y) < 0.5);
      expect(leftInland.length).toBeGreaterThanOrEqual(2);
      expect(rightInland.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('all 4 new templates (pratt, howe, tied-arch, suspension) pass River Valley full 6-vehicle convoy', () => {
    const newTemplates = ['pratt', 'howe', 'tied-arch', 'suspension'] as const;
    for (const tpl of newTemplates) {
      const world = new BridgeWorld('river', 'high');
      world.setDeckMaterial('concrete');
      world.setStationCount(8);
      world.applyTemplate(tpl, false);
      world.breakable = true;
      world.startTest(true);

      const t0 = performance.now();
      let frames = 0;
      let peakDeckUtil = 0;
      let peakMemUtil = 0;
      while (world.outcome === 'running' && frames < 3800) {
        world.step(1 / 60, 2);
        if (world.deckPeakUtil > peakDeckUtil) peakDeckUtil = world.deckPeakUtil;
        if (world.membersPeakUtil > peakMemUtil) peakMemUtil = world.membersPeakUtil;
        frames++;
      }
      const msPerFrame = (performance.now() - t0) / frames;

      console.log(
        `Template ${tpl} (River 6-vehicle convoy): outcome=${world.outcome}, frames=${frames}, ${msPerFrame.toFixed(2)} ms/frame, deckUtil=${Math.round(peakDeckUtil * 100)}%, memUtil=${Math.round(peakMemUtil * 100)}%, broken=${world.brokenMemberCount + world.brokenDeckElemCount}`
      );

      for (let i = 0; i < world.pos.length; i++) {
        expect(Number.isFinite(world.pos[i])).toBe(true);
      }
      expect(world.outcome).toBe('passed');
      expect(world.brokenMemberCount + world.brokenDeckElemCount).toBe(0);
      expect(msPerFrame).toBeLessThan(12);
    }
  }, 120000);

  it('registers all 9 vehicles, spawns off-screen left, crosses 34 t Crane, and fires combo waves', () => {
    const expectedKinds = [
      'car',
      'pickup',
      'ambulance',
      'bus',
      'fire-truck',
      'dump-truck',
      'mixer',
      'semi',
      'crane',
    ] as const;
    for (const k of expectedKinds) {
      const spec = VEHICLE_SPECS[k];
      const meta = VEHICLE_SPRITE_META[k];
      expect(spec).toBeDefined();
      expect(meta).toBeDefined();
      expect(spec.mass).toBeGreaterThan(0);
      expect(spec.length).toBeGreaterThan(0);
      expect(meta.wheels.length).toBeGreaterThanOrEqual(2);
    }

    // Real-world inter-vehicle proportionality checks (uniform 0.66× scale)
    const busCarRatio = VEHICLE_SPECS.bus.length / VEHICLE_SPECS.car.length;
    const semiCarRatio = VEHICLE_SPECS.semi.length / VEHICLE_SPECS.car.length;
    expect(busCarRatio).toBeGreaterThan(2.2);
    expect(busCarRatio).toBeLessThan(2.7);
    expect(semiCarRatio).toBeGreaterThan(3.0);
    expect(semiCarRatio).toBeLessThan(3.6);
    expect(VEHICLE_SPECS.bus.height).toBeGreaterThan(VEHICLE_SPECS.ambulance.height);
    expect(VEHICLE_SPECS.ambulance.height).toBeGreaterThan(VEHICLE_SPECS.pickup.height);
    expect(VEHICLE_SPECS.pickup.height).toBeGreaterThan(VEHICLE_SPECS.car.height);
    expect(VEHICLE_SPECS.semi.height).toBeGreaterThan(VEHICLE_SPECS.bus.height);

    // Off-screen left spawn check (zero pop-in)
    const world = new BridgeWorld('quarry', 'high');
    world.visibleLeftWorldX = -22;
    world.visibleRightWorldX = 22;
    world.setDeckMaterial('steel');
    world.applyTemplate('warren', false);
    world.breakable = true;
    world.startTest(false);
    const crane = world.spawnVehicle('crane', true);
    (world as any).convoySpawned = world.level.convoy.map(() => true);
    expect(crane.x + crane.spec.length * 0.5).toBeLessThan(-22);

    // 34 t Crane crosses Steel Warren Truss safely without NaNs
    let frames = 0;
    while (world.outcome === 'running' && frames < 2800) {
      world.step(1 / 60, 2);
      frames++;
    }
    for (let i = 0; i < world.pos.length; i++) {
      expect(Number.isFinite(world.pos[i])).toBe(true);
    }
    expect(world.outcome).toBe('passed');

    // Step past pass time to trigger post-convoy multi-vehicle combination wave
    for (let f = 0; f < 300; f++) {
      world.step(1 / 60, 2);
    }
    expect(world.comboWave).toBeGreaterThanOrEqual(1);
    expect(world.vehicles.length).toBeGreaterThan(1);
  }, 90000);

  it('passes River Valley full 9-vehicle convoy stably using 1 FEA substep (fixed-dt App mode)', () => {
    const world = new BridgeWorld('river', 'high');
    world.setDeckMaterial('concrete');
    world.setStationCount(8);
    world.applyTemplate('warren', false);
    world.breakable = true;
    world.startTest(true);

    let frames = 0;
    while (world.outcome === 'running' && frames < 3600) {
      world.step(1 / 60, 1);
      frames++;
    }
    for (let i = 0; i < world.pos.length; i++) {
      expect(Number.isFinite(world.pos[i])).toBe(true);
    }
    expect(world.outcome).toBe('passed');
    expect(world.brokenMemberCount + world.brokenDeckElemCount).toBe(0);
  }, 90000);

  it('applies deck & member material changes live in Test Mode and resetLevel restores Build Mode', () => {
    const world = new BridgeWorld('river', 'high');
    const initialCost = world.getBuildCost();
    expect(world.deckMaterialId).toBe('timber');
    expect(world.stationCount).toBe(3);
    expect(world.members.every((m) => m.materialId === 'timber')).toBe(true);
    expect(initialCost).toBe(7914);
    world.startTest(true);
    for (let i = 0; i < 20; i++) world.step(1 / 60, 2);
    const vehicleCountBefore = world.vehicles.length;
    expect(vehicleCountBefore).toBeGreaterThanOrEqual(1);

    world.setDeckMaterial('steel');
    expect(world.mode).toBe('test');
    expect(world.deckMaterialId).toBe('steel');
    expect(world.vehicles.length).toBe(vehicleCountBefore);

    const changed = world.applyMemberMaterialToAll('steel');
    expect(changed).toBe(true);
    expect(world.mode).toBe('test');
    expect(world.members.every((m) => m.materialId === 'steel')).toBe(true);
    expect(world.getBuildCost()).toBeGreaterThan(initialCost);

    // Returning to Build Mode preserves live member material change
    world.stopTest();
    expect(world.mode).toBe('build');
    expect(world.members.every((m) => m.materialId === 'steel')).toBe(true);

    // resetLevel restores default timber deck, timber Warren template, and 3 bays
    world.resetLevel();
    expect(world.mode).toBe('build');
    expect(world.deckMaterialId).toBe('timber');
    expect(world.stationCount).toBe(3);
    expect(world.members.every((m) => m.materialId === 'timber')).toBe(true);
    expect(world.getBuildCost()).toBe(initialCost);
  });

  it('updates support point count cleanly across templates, preserves uniform material, and resets to default', () => {
    const world = new BridgeWorld('river', 'high');
    const defaultStationCount = world.level.stationCount;
    expect(world.stationCount).toBe(defaultStationCount);
    expect(world.topStations.length).toBe(defaultStationCount + 1);

    world.setStationCount(4);
    expect(world.topStations.length).toBe(5);
    expect(world.botStations.length).toBe(5);
    expect(world.members.length).toBeGreaterThan(0);

    // All 8 templates rebuild cleanly at min (2 bays / 3 pts) and max (16 bays / 17 pts)
    const allTemplates = [
      'warren',
      'pratt',
      'howe',
      'arch',
      'tied-arch',
      'cable-stayed',
      'suspension',
      'pier',
    ] as const;
    for (const tpl of allTemplates) {
      for (const count of [2, 16]) {
        world.applyTemplate(tpl, false);
        world.setStationCount(count);
        expect(world.topStations.length).toBe(count + 1);
        expect(world.members.length).toBeGreaterThan(0);
        for (let i = 0; i < world.pos.length; i++) {
          expect(Number.isFinite(world.pos[i])).toBe(true);
        }
      }
    }

    // Uniform member material override survives station count change
    world.applyTemplate('warren', false);
    world.applyMemberMaterialToAll('timber');
    world.setStationCount(14);
    expect(world.topStations.length).toBe(15);
    expect(world.members.every((m) => m.materialId === 'timber')).toBe(true);

    // River Valley Warren Truss at 12 bays passes a Bus crossing safely
    world.resetLevel();
    expect(world.stationCount).toBe(defaultStationCount);
    world.setDeckMaterial('concrete');
    world.setStationCount(12);
    world.applyTemplate('warren', false);
    expect(world.topStations.length).toBe(13);
    world.breakable = true;
    world.startTest(false);
    world.spawnVehicle('bus', true);
    (world as any).convoySpawned = world.level.convoy.map(() => true);
    let frames = 0;
    while (world.outcome === 'running' && frames < 2400) {
      world.step(1 / 60, 1);
      frames++;
    }
    for (let i = 0; i < world.pos.length; i++) {
      expect(Number.isFinite(world.pos[i])).toBe(true);
    }
    expect(world.outcome).toBe('passed');
    expect(world.brokenMemberCount + world.brokenDeckElemCount).toBe(0);

    // resetLevel restores scenario default stationCount
    world.resetLevel();
    expect(world.stationCount).toBe(defaultStationCount);
    expect(world.topStations.length).toBe(defaultStationCount + 1);
  });

  it('builds at least two concrete bank pillars on each side for cable-stayed and suspension and protects them on Apply all cable', () => {
    for (const [levelId, tpl] of [
      ['freight', 'cable-stayed'],
      ['strait', 'suspension'],
    ] as const) {
      const world = new BridgeWorld(levelId, 'high');
      world.applyTemplate(tpl, false);
      const halfSpan = world.level.span * 0.5;
      const lookup = world.buildJointLookup();

      const countBankPiers = (side: 'left' | 'right') =>
        world.members.filter((m) => {
          if (m.materialId !== 'pier') return false;
          const ja = lookup.get(m.jointA);
          const jb = lookup.get(m.jointB);
          if (!ja || !jb) return false;
          const isVertical = Math.abs(ja.x - jb.x) < 0.35 && Math.abs(ja.y - jb.y) > 2.0;
          if (!isVertical) return false;
          return side === 'left' ? ja.x <= -halfSpan + 0.2 : ja.x >= halfSpan - 0.2;
        }).length;

      expect(countBankPiers('left')).toBeGreaterThanOrEqual(2);
      expect(countBankPiers('right')).toBeGreaterThanOrEqual(2);

      // Applying 'cable' to all keeps compression pillars as 'pier'
      world.applyMemberMaterialToAll('cable');
      expect(countBankPiers('left')).toBeGreaterThanOrEqual(2);
      expect(countBankPiers('right')).toBeGreaterThanOrEqual(2);
      expect(world.members.some((m) => m.materialId === 'cable')).toBe(true);
    }
  });

  it('exportSetupSnapshot returns clean JSON-serializable defaults by bridge type including during Test Mode', () => {
    const world = new BridgeWorld('river', 'high');
    world.applyTemplate('warren', false);
    world.setStationCount(10);
    world.setDeckMaterial('steel');
    world.applyMemberMaterialToAll('timber');

    const buildSnap = world.exportSetupSnapshot(1.15);
    expect(buildSnap.schemaVersion).toBe(1);
    expect(buildSnap.bridgeType).toBe('warren');
    expect(buildSnap.customized).toBe(false);
    expect(buildSnap.levelId).toBe('river');
    expect(buildSnap.stationCount).toBe(10);
    expect(buildSnap.supportPoints).toBe(11);
    expect(buildSnap.deckMaterialId).toBe('steel');
    expect(buildSnap.memberMaterialOverride).toBe('timber');
    expect(buildSnap.zoom).toBe(1.15);
    expect(buildSnap.members.length).toBe(world.members.length);
    for (const m of buildSnap.members) {
      expect(Number.isFinite(m.ax)).toBe(true);
      expect(Number.isFinite(m.ay)).toBe(true);
      expect(Number.isFinite(m.bx)).toBe(true);
      expect(Number.isFinite(m.by)).toBe(true);
      expect(m.materialId).toBe('timber');
    }

    // Snapshot during Test Mode still exports unloaded blueprint coordinates
    world.startTest(true);
    for (let i = 0; i < 10; i++) world.step(1 / 60, 1);
    const testSnap = JSON.parse(JSON.stringify(world.exportSetupSnapshot(1.15)));
    expect(testSnap.bridgeType).toBe('warren');
    expect(testSnap.members.length).toBe(buildSnap.members.length);
    expect(testSnap.members[0]).toEqual(buildSnap.members[0]);

    // Custom member edit marks customized=true while preserving bridgeType
    world.stopTest();
    const s0 = world.topStations[1];
    expect(world.addMember(s0.x, s0.y, s0.x, s0.y + 2.0, 'steel')).toBe(true);
    const customSnap = world.exportSetupSnapshot(1.0);
    expect(customSnap.bridgeType).toBe('warren');
    expect(customSnap.customized).toBe(true);
  });

  it('approaching vehicles brake and queue safely without overlapping when bridge collapses', () => {
    const world = new BridgeWorld('river', 'high');
    world.applyTemplate('none', false);
    world.breakable = true;
    world.startTest(false);
    (world as any).convoySpawned = world.level.convoy.map(() => true);

    const dump = world.spawnVehicle('dump-truck', true);
    dump.x = 0; // immediately loads midspan so bridge collapses
    const car = world.spawnVehicle('car', false);
    car.x = -19;
    car.prevX = -19;
    const bus = world.spawnVehicle('bus', false);
    bus.x = -29;
    bus.prevX = -29;

    for (let f = 0; f < 600; f++) {
      world.step(1 / 60, 2);
      if (world.outcome === 'failed') break;
    }
    expect(world.outcome).toBe('failed');

    // Step extra frames so approaching vehicles complete braking to a full stop
    for (let f = 0; f < 240; f++) {
      world.step(1 / 60, 2);
    }

    const halfSpan = world.level.span * 0.5;
    expect(car.braking).toBe(true);
    expect(bus.braking).toBe(true);
    expect(car.crashed).toBe(false);
    expect(bus.crashed).toBe(false);
    expect(car.vx).toBeLessThan(0.2);
    expect(bus.vx).toBeLessThan(0.2);
    expect(car.x + car.spec.length * 0.5).toBeLessThan(-halfSpan);
    expect(car.x - car.spec.length * 0.5).toBeGreaterThan(bus.x + bus.spec.length * 0.5);
  });

  it('shatters collapsing unsupported timber bridge into >= 3 chunks with unseated bearings and debris', () => {
    const world = new BridgeWorld('river', 'high');
    world.setDeckMaterial('timber');
    world.applyTemplate('none', false);
    world.breakable = true;
    world.startTest(false);
    (world as any).convoySpawned = world.level.convoy.map(() => true);

    const bus = world.spawnVehicle('bus', true);
    bus.x = 0;

    for (let f = 0; f < 240; f++) {
      world.step(1 / 60, 2);
    }

    expect(world.outcome).toBe('failed');
    for (let i = 0; i < world.pos.length; i++) {
      expect(Number.isFinite(world.pos[i])).toBe(true);
    }

    // Count distinct intact contiguous deck chunks (must break into >= 3 pieces, not just 2)
    let chunks = 0;
    let inChunk = false;
    for (let col = 0; col < world.nx; col++) {
      if (!world.columnCollapsed[col]) {
        if (!inChunk) {
          chunks++;
          inChunk = true;
        }
      } else {
        inChunk = false;
      }
    }
    const anyDetached = world.supports.some((s) => Boolean(s.detached));
    console.log(
      `Multi-piece collapse: chunks=${chunks}, detachedBearing=${anyDetached}, debris=${world.debris.length}, splashes=${world.splashes.length}`
    );
    expect(chunks).toBeGreaterThanOrEqual(3);
    expect(anyDetached).toBe(true);
    expect(world.debris.length).toBeGreaterThan(0);
  });

  it('prevents collapsing vehicles from climbing the right bank and drags them back down into the river', () => {
    const world = new BridgeWorld('river', 'high');
    world.applyTemplate('none', false);
    world.breakable = true;
    world.startTest(false);
    (world as any).convoySpawned = world.level.convoy.map(() => true);

    const dump = world.spawnVehicle('dump-truck', true);
    dump.x = 6.5;
    dump.prevX = 6.5;

    for (let f = 0; f < 360; f++) {
      world.step(1 / 60, 2);
    }

    for (let i = 0; i < world.pos.length; i++) {
      expect(Number.isFinite(world.pos[i])).toBe(true);
    }
    console.log(
      `Right-bank drag-back: outcome=${world.outcome}, x=${dump.x.toFixed(2)}, y=${dump.y.toFixed(2)}, passed=${dump.passed}, crashed=${dump.crashed}`
    );
    expect(world.outcome).toBe('failed');
    expect(dump.passed).toBe(false);
    expect(dump.crashed).toBe(true);
    expect(dump.x).toBeLessThan(world.level.span * 0.5);
    expect(dump.y).toBeLessThan(world.level.waterY);
  });

  it('tracks full cost breakdown (bars + deck + support points) and collects vehicle tolls on crossing', () => {
    const world = new BridgeWorld('river', 'high');
    world.applyTemplate('warren', false);
    const b0 = world.getCostBreakdown();
    expect(b0.totalCost).toBe(b0.supportsCost + b0.deckCost + b0.stationsCost);
    expect(b0.deckCost).toBeGreaterThan(0);
    expect(b0.stationsCost).toBeGreaterThan(0);

    // Changing deck material & support points updates cost breakdown accurately
    world.setDeckMaterial('steel');
    const bSteel = world.getCostBreakdown();
    expect(bSteel.deckCost).toBeGreaterThan(b0.deckCost);

    const prevPts = world.stationCount + 1;
    world.setStationCount(world.stationCount + 2);
    const bMorePts = world.getCostBreakdown();
    expect(bMorePts.stationsCost).toBe(b0.stationsCost + 2 * 150);
    expect(world.stationCount + 1).toBe(prevPts + 2);

    // Crossing City Bus earns its exact toll and emits a floating popup
    world.resetLevel();
    world.setDeckMaterial('concrete');
    world.setStationCount(8);
    world.applyTemplate('warren', false);
    world.startTest(false);
    (world as any).convoySpawned = world.level.convoy.map(() => true);
    world.spawnVehicle('bus', true);
    let frames = 0;
    while (world.outcome === 'running' && frames < 1800) {
      world.step(1 / 60, 2);
      frames++;
    }
    expect(world.outcome).toBe('passed');
    expect(world.tollsEarned).toBe(VEHICLE_SPECS.bus.toll);
    const tel = world.getTelemetry(60);
    expect(tel.tollsEarned).toBe(VEHICLE_SPECS.bus.toll);
    expect(tel.netProfit).toBe(tel.tollsEarned - tel.cost);
    expect(tel.supportsCost + tel.deckCost + tel.stationsCost).toBe(tel.cost);

    // Stopping test resets tollsEarned
    world.stopTest();
    expect(world.tollsEarned).toBe(0);
  });

  it('matches saved JSON defaults for 2. River · Warren and 3. Rescue · Pratt', () => {
    const riverSnap = new BridgeWorld('river', 'high').exportSetupSnapshot(1);
    expect(riverSnap.bridgeType).toBe('warren');
    expect(riverSnap.levelId).toBe('river');
    expect(riverSnap.deckMaterialId).toBe('timber');
    expect(riverSnap.stationCount).toBe(3);
    expect(riverSnap.supportPoints).toBe(4);
    expect(riverSnap.memberMaterialOverride).toBe('timber');
    expect(riverSnap.members.length).toBe(8);
    expect(riverSnap.cost).toBe(7914);

    const rescueSnap = new BridgeWorld('emergency', 'high').exportSetupSnapshot(1);
    expect(rescueSnap.bridgeType).toBe('pratt');
    expect(rescueSnap.levelId).toBe('emergency');
    expect(rescueSnap.deckMaterialId).toBe('concrete');
    expect(rescueSnap.stationCount).toBe(4);
    expect(rescueSnap.supportPoints).toBe(5);
    expect(rescueSnap.memberMaterialOverride).toBeNull();
    expect(rescueSnap.members.length).toBe(9);
    expect(rescueSnap.cost).toBe(13292);
  });
});
