import { describe, expect, it } from 'vitest';
import { BRIDGE_LEVELS } from '../bridgeLevels';
import {
  computeBucklingFactor,
  DECK_MATERIAL_LIST,
  MEMBER_MATERIAL_LIST,
  MEMBER_MATERIALS,
  VEHICLE_SPECS,
} from '../bridgeMaterials';
import { BridgeWorld } from '../bridgeWorld';
import {
  BONUS_TOLL_SCALE,
  buildBonusRoundCoaching,
  calcBonusConvoyReward,
  calcBonusMaintenanceBill,
  calcBoundaryKicker,
  calcMainCollapseFee,
  calcSafeBetOpportunity,
  CAREER_CONTRACTS,
  CAREER_SHOP_ITEMS,
  computeFullTierPotential,
  computeMaxScorePacking,
  computeOptimalConvoyPartition,
  createEmptyBonusUsage,
  createInitialBonusUsageForContract,
  createInitialCareerState,
  EMERGENCY_LOAN_AMOUNT,
  exportFullSaveBundle,
  getBonusVehicleToll,
  getConservativeCapForTier,
  getContractById,
  getContractPayout,
  getContractTolls,
  getConvoySizeMultiplier,
  getEndlessContract,
  getLatestMilestoneContractId,
  getNextContract,
  hasCareerProgress,
  importFullSaveBundle,
  isBonusTierPlayable,
  isContractUnlocked,
  isDeckMaterialUnlocked,
  isMemberMaterialUnlocked,
  isTemplateUnlocked,
  isVehicleUsedInTier,
  loadCareerState,
  loadLocalSession,
  loadSavedBridges,
  makeEndlessContractId,
  markLighterSoloVehiclesCleared,
  purchaseShopItem,
  recordBonusConvoyUsage,
  resetCareerState,
  resolveProceduralContract,
  saveBridgeForContract,
  saveCareerState,
  saveLocalSession,
  settleBonusCashOut,
  settleBonusCollapse,
  settleMainContractCollapse,
  settleMainContractPass,
  STARTING_CASH,
  takeEmergencyLoan,
} from '../career';

describe('Engineering Career Economy & Progression', () => {
  it('defines 30 valid escalating contracts mapped to BRIDGE_LEVELS', () => {
    expect(CAREER_CONTRACTS.length).toBe(30);
    const levelIds = new Set(BRIDGE_LEVELS.map((l) => l.id));
    let prevPayout = 0;
    for (let i = 0; i < CAREER_CONTRACTS.length; i++) {
      const c = CAREER_CONTRACTS[i];
      expect(c.index).toBe(i + 1);
      expect(levelIds.has(c.levelId)).toBe(true);
      expect(c.convoy.length).toBeGreaterThanOrEqual(3);
      const payout = getContractPayout(c);
      expect(payout).toBeGreaterThan(getContractTolls(c));
      expect(payout).toBeGreaterThan(prevPayout);
      prevPayout = payout;
    }
  });

  it('supports Endless Mode (31+) chaining, gating, symmetry, and finite simulation', () => {
    const finale = CAREER_CONTRACTS[CAREER_CONTRACTS.length - 1];
    const seed = 424242;
    const e31 = getNextContract(finale.id, seed);
    const e32 = getNextContract(e31.id, seed);
    expect(e31.id).toBe(makeEndlessContractId(31));
    expect(e31.index).toBe(31);
    expect(e31.isEndless).toBe(true);
    expect(e32.id).toBe(makeEndlessContractId(32));
    expect(getContractPayout(e31)).toBeGreaterThan(getContractPayout(finale));
    expect(getContractPayout(e32)).toBeGreaterThan(getContractPayout(e31));

    let state = createInitialCareerState();
    expect(isContractUnlocked(state, e31.id)).toBe(false);
    expect(isContractUnlocked(state, e32.id)).toBe(false);
    state = { ...state, completedContractIds: [finale.id] };
    expect(isContractUnlocked(state, e31.id)).toBe(true);
    expect(isContractUnlocked(state, e32.id)).toBe(false);
    state = { ...state, completedContractIds: [finale.id, e31.id] };
    expect(isContractUnlocked(state, e32.id)).toBe(true);

    const res30 = resolveProceduralContract(finale.id, seed);
    const res31 = resolveProceduralContract(e31.id, seed);
    expect(res31.levelOverride.id).toBe(e31.id);
    const piers31 = (res31.levelOverride.anchors ?? []).filter((a) => a.kind === 'riverbed');
    const span31 = res31.levelOverride.span!;
    piers31.forEach((p, idx) => {
      const u = (idx + 1) / (piers31.length + 1) - 0.5;
      const expected = Math.abs(u) < 1e-9 ? 0 : Math.round(u * span31 * 100) / 100;
      expect(p.x).toBe(expected);
    });

    // Verify BridgeWorld loads & simulates both Level 30 and Endless #31 with finite nodal coordinates
    const world = new BridgeWorld('sandbox', 'high');
    for (const resolved of [res30, res31]) {
      world.loadBareContract(
        resolved.contract.levelId,
        resolved.contract.recommendedDeck,
        resolved.contract.convoy,
        resolved.contract.defaultStations,
        resolved.levelOverride
      );
      expect(world.level.id).toBe(resolved.contract.id);
      for (let i = 0; i < world.pos.length; i++) {
        expect(Number.isFinite(world.pos[i])).toBe(true);
      }
      world.applyTemplate('cable-stayed', false);
      world.startTest(true);
      for (let step = 0; step < 30; step++) world.step(1 / 60);
      for (let i = 0; i < world.pos.length; i++) {
        expect(Number.isFinite(world.pos[i])).toBe(true);
      }
    }

    // Sanity check direct deterministic lookup matches getNextContract
    expect(getEndlessContract(31, seed).title).toBe(e31.title);
  });

  it('round-trips bridge blueprints, bonus session resume, and full localStorage save bundles', () => {
    const store = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, String(v)); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
      },
    });
    try {
      const world = new BridgeWorld('river', 'high');
      world.setDeckMaterial('concrete');
      world.setStationCount(6);
      world.applyTemplate('warren', false);
      world.applyMemberMaterialToScope('timber', 'top');
      world.applyMemberMaterialToScope('steel', 'top');
      const snap = world.exportSetupSnapshot(1.1);
      const origCost = world.getBuildCost();
      const origMembers = world.members.length;

      const restored = new BridgeWorld('river', 'high');
      restored.loadBareContract('river', 'timber', world.activeConvoy, 3);
      expect(restored.importSetupSnapshot(snap)).toBe(true);
      expect(restored.deckMaterialId).toBe('concrete');
      expect(restored.stationCount).toBe(6);
      expect(restored.members.length).toBe(origMembers);
      expect(restored.getBuildCost()).toBe(origCost);

      restored.restoreActiveBonusSession(1450, 17500);
      expect(restored.mode).toBe('test');
      expect(restored.outcome).toBe('passed');
      expect(restored.bonusTollsEarned).toBe(1450);
      expect(restored.maxPassedConvoyLoadKg).toBe(17500);

      const career = { ...createInitialCareerState(), cash: 22500, activeContractId: 'river', completedContractIds: ['creek'] };
      saveCareerState(career);
      saveBridgeForContract('river', snap);
      saveLocalSession({
        muted: true,
        gameMode: 'career',
        activeBonus: {
          contractId: 'river',
          baseNetProfit: 9000,
          bonusPot: 1450,
          bonusUsage: createEmptyBonusUsage(),
          bonusTier: 2,
          bonusHistoryByTier: { 2: [['bus', 'car']] },
          maxPassedLoadKg: 17500,
        },
      });

      const bundleJson = JSON.stringify(exportFullSaveBundle());
      resetCareerState();
      expect(Object.keys(loadSavedBridges()).length).toBe(0);
      expect(loadLocalSession().activeBonus).toBeNull();
      expect(loadLocalSession().muted).toBe(true);

      const imp = importFullSaveBundle(bundleJson);
      expect(imp.ok).toBe(true);
      expect(imp.career?.cash).toBe(22500);
      expect(loadSavedBridges().river.members.length).toBe(origMembers);
      expect(loadLocalSession().activeBonus?.bonusPot).toBe(1450);
      expect(loadLocalSession().activeBonus?.maxPassedLoadKg).toBe(17500);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it('starts with Timber/Concrete/Pier/Warren free and gates advanced unlocks behind the shop', () => {
    let state = createInitialCareerState();
    expect(state.cash).toBe(STARTING_CASH);
    expect(isMemberMaterialUnlocked(state, 'timber')).toBe(true);
    expect(isMemberMaterialUnlocked(state, 'pier')).toBe(true);
    expect(isMemberMaterialUnlocked(state, 'steel')).toBe(false);
    expect(isMemberMaterialUnlocked(state, 'cable')).toBe(false);
    expect(isDeckMaterialUnlocked(state, 'timber')).toBe(true);
    expect(isDeckMaterialUnlocked(state, 'concrete')).toBe(true);
    expect(isDeckMaterialUnlocked(state, 'steel')).toBe(false);
    expect(isTemplateUnlocked(state, 'pier')).toBe(true);
    expect(isTemplateUnlocked(state, 'warren')).toBe(true);
    expect(isTemplateUnlocked(state, 'pratt')).toBe(false);
    expect(isContractUnlocked(state, 'creek')).toBe(true);
    expect(isContractUnlocked(state, 'river')).toBe(false);

    // Tighter starting cash ($4,000) prevents buying Steel Struts ($9,000) right at the start
    const steelItem = CAREER_SHOP_ITEMS.find((i) => i.id === 'mat:steel')!;
    expect(purchaseShopItem(state, 'mat:steel').ok).toBe(false);

    // After earning profits, Steel Struts can be unlocked
    state = { ...state, cash: state.cash + 8000 };
    const beforeBuy = state.cash;
    const buy = purchaseShopItem(state, 'mat:steel');
    expect(buy.ok).toBe(true);
    state = buy.state;
    expect(state.cash).toBe(beforeBuy - steelItem.price);
    expect(isMemberMaterialUnlocked(state, 'steel')).toBe(true);

    // Duplicate purchase rejected
    const dup = purchaseShopItem(state, 'mat:steel');
    expect(dup.ok).toBe(false);
  });

  it('handles main pass, 12% cleanup fee, bonus cash-out, 50% bonus maintenance bill, and emergency loan', () => {
    let state = createInitialCareerState();
    const c1 = getContractById('creek');
    const payout = getContractPayout(c1);

    // Main collapse charges 12% cleanup fee (min $250)
    expect(calcMainCollapseFee(1000)).toBe(250);
    expect(calcMainCollapseFee(5000)).toBe(600);
    const fail = settleMainContractCollapse(state, 5000);
    expect(fail.cleanupFee).toBe(600);
    expect(fail.state.cash).toBe(STARTING_CASH - 600);
    expect(fail.state.totalBridgesCollapsed).toBe(1);
    state = fail.state;

    // Main pass banks payout - buildCost and unlocks contract 2
    const pass = settleMainContractPass(state, 'creek', 3500);
    expect(pass.netProfit).toBe(payout - 3500);
    expect(pass.state.cash).toBe(state.cash + (payout - 3500));
    expect(isContractUnlocked(pass.state, 'river')).toBe(true);
    state = pass.state;

    // Bonus cash-out adds unbanked bonus pot on top of banked base profit
    const cashOut = settleBonusCashOut(state, 'creek', pass.netProfit, 1800);
    expect(cashOut.totalProfit).toBe(pass.netProfit + 1800);
    expect(cashOut.state.cash).toBe(state.cash + 1800);
    expect(cashOut.state.bestProfitByContract.creek).toBe(pass.netProfit + 1800);

    // Bonus collapse forfeits bonus and charges 50% maintenance (min $600), keeping base cash
    expect(calcBonusMaintenanceBill(1000)).toBe(600);
    expect(calcBonusMaintenanceBill(4000)).toBe(2000);
    const bFail = settleBonusCollapse(state, 4000, 2400);
    expect(bFail.maintenanceBill).toBe(2000);
    expect(bFail.forfeitedBonus).toBe(2400);
    expect(bFail.state.cash).toBe(state.cash - 2000);
    expect(bFail.state.totalMaintenancePaid).toBe(600 + 2000);

    // Emergency loan adds cash and tracks debt
    const loaned = takeEmergencyLoan(bFail.state);
    expect(loaned.cash).toBe(bFail.state.cash + EMERGENCY_LOAN_AMOUNT);
    expect(loaned.debt).toBe(EMERGENCY_LOAN_AMOUNT);
  });

  it('loads Contract 1 as a bare deck, passes economically with a center pier, and awards simultaneous bonus multipliers', () => {
    const c1 = getContractById('creek');
    const world = new BridgeWorld(c1.id, 'high');
    world.loadBareContract(c1.id, c1.recommendedDeck, c1.convoy, c1.defaultStations);

    expect(world.activeTemplate).toBe('none');
    expect(world.members.length).toBe(0);
    expect(world.autoComboWaves).toBe(false);
    expect(world.activeConvoy.length).toBe(4);

    // Build an economical center pier (Timber deck + single concrete pier + 3 pts)
    world.applyTemplate('pier', false);
    const buildCost = world.getBuildCost();
    const payout = getContractPayout(c1);
    expect(payout - buildCost).toBeGreaterThan(0);

    world.breakable = true;
    world.startTest(true);
    let frames = 0;
    while (world.outcome === 'running' && frames < 2400) {
      world.step(1 / 60, 2);
      frames++;
    }

    expect(world.outcome).toBe('passed');
    expect(world.brokenMemberCount + world.brokenDeckElemCount).toBe(0);
    expect(world.bonusTollsEarned).toBe(0);

    // Dispatch 2 bonus vehicles simultaneously -> both should get 1.5x bonus multiplier!
    const v1 = world.spawnBonusVehicle('car');
    const v2 = world.spawnBonusVehicle('pickup');
    // Place them side-by-side entering the span so both overlap on the bridge
    v1.x = -3.0;
    v1.prevX = -3.0;
    v2.x = -7.0;
    v2.prevX = -7.0;

    for (let f = 0; f < 900; f++) {
      world.step(1 / 60, 2);
      if (v1.passed && v2.passed) break;
    }

    expect(v1.passed).toBe(true);
    expect(v2.passed).toBe(true);
    const baseSum = VEHICLE_SPECS.car.toll + VEHICLE_SPECS.pickup.toll;
    expect(world.bonusTollsEarned).toBeGreaterThan(baseSum);
    expect(world.bonusTollsEarned).toBe(Math.round(baseSum * 1.5));
  });

  it('enforces per-convoy-size once-only vehicle usage and clears lighter vehicles after a Solo crossing', () => {
    let usage = createEmptyBonusUsage();

    // Ambulance used in 1x cannot be reused in 1x, but CAN be used in 2x
    usage = recordBonusConvoyUsage(usage, 1, ['ambulance']);
    expect(isVehicleUsedInTier(usage, 1, 'ambulance')).toBe(true);
    expect(recordBonusConvoyUsage(usage, 1, ['ambulance'])).toBe(usage);
    expect(isVehicleUsedInTier(usage, 2, 'ambulance')).toBe(false);

    // Ambulance used in 2x convoy cannot be reused in another 2x convoy, but IS free in 3x..9x
    usage = recordBonusConvoyUsage(usage, 2, ['car', 'ambulance']);
    expect(isVehicleUsedInTier(usage, 2, 'ambulance')).toBe(true);
    expect(recordBonusConvoyUsage(usage, 2, ['bus', 'ambulance'])).toBe(usage);
    for (const tier of [3, 4, 5, 6, 7, 8, 9]) {
      expect(isVehicleUsedInTier(usage, tier, 'ambulance')).toBe(false);
    }

    // After 8 of 9 vehicles used in Tier 2, only 1 remains so Tier 2 is no longer playable
    usage = recordBonusConvoyUsage(usage, 2, ['pickup', 'bus']);
    usage = recordBonusConvoyUsage(usage, 2, ['fire-truck', 'dump-truck']);
    usage = recordBonusConvoyUsage(usage, 2, ['mixer', 'semi']);
    expect(isBonusTierPlayable(usage, 2)).toBe(false);

    // Lighter-vehicle clearing on Solo (1x): Bus crossing clears car, pickup, ambulance, bus ONLY in Tier 1
    const cleared = markLighterSoloVehiclesCleared(createEmptyBonusUsage(), 'bus');
    expect(isVehicleUsedInTier(cleared, 1, 'car')).toBe(true);
    expect(isVehicleUsedInTier(cleared, 1, 'pickup')).toBe(true);
    expect(isVehicleUsedInTier(cleared, 1, 'ambulance')).toBe(true);
    expect(isVehicleUsedInTier(cleared, 1, 'bus')).toBe(true);
    expect(isVehicleUsedInTier(cleared, 1, 'fire-truck')).toBe(false);
    expect(isVehicleUsedInTier(cleared, 1, 'crane')).toBe(false);
    // All 9 vehicles remain enabled in convoy tiers 2x+
    expect(isVehicleUsedInTier(cleared, 2, 'car')).toBe(false);
    expect(isVehicleUsedInTier(cleared, 2, 'ambulance')).toBe(false);
    expect(isVehicleUsedInTier(cleared, 2, 'bus')).toBe(false);

    // Physics integration: spawnBonusConvoy records solo pass & awards exact tier multipliers
    const c1 = getContractById('creek');
    const world = new BridgeWorld(c1.id, 'high');
    world.loadBareContract(c1.id, c1.recommendedDeck, c1.convoy, c1.defaultStations);
    world.applyTemplate('pier', false);
    world.startTest(false);

    const solo = world.spawnBonusConvoy(['ambulance'], 1.0);
    solo[0].x = -2;
    solo[0].prevX = -2;
    for (let f = 0; f < 600; f++) {
      world.step(1 / 60, 2);
      if (solo[0].passed) break;
    }
    expect(solo[0].passed).toBe(true);
    expect(world.passedSoloBonusKinds).toContain('ambulance');
    expect(world.bonusTollsEarned).toBe(VEHICLE_SPECS.ambulance.toll);

    const beforeConvoy = world.bonusTollsEarned;
    const convoy = world.spawnBonusConvoy(['car', 'ambulance'], 1.5);
    convoy[0].x = -2;
    convoy[0].prevX = -2;
    convoy[1].x = -7;
    convoy[1].prevX = -7;
    for (let f = 0; f < 700; f++) {
      world.step(1 / 60, 2);
      if (convoy.every((v) => v.passed)) break;
    }
    expect(convoy.every((v) => v.passed)).toBe(true);
    expect(world.bonusTollsEarned - beforeConvoy).toBe(
      Math.round((VEHICLE_SPECS.car.toll + VEHICLE_SPECS.ambulance.toll) * 1.5)
    );

    // Pre-disabling contract-passed vehicles in Solo (1x)
    const creekInit = createInitialBonusUsageForContract(getContractById('creek'));
    expect(isVehicleUsedInTier(creekInit, 1, 'car')).toBe(true);
    expect(isVehicleUsedInTier(creekInit, 1, 'pickup')).toBe(true);
    expect(isVehicleUsedInTier(creekInit, 1, 'ambulance')).toBe(true);
    expect(isVehicleUsedInTier(creekInit, 1, 'bus')).toBe(false);
    expect(isVehicleUsedInTier(creekInit, 1, 'crane')).toBe(false);
    expect(isVehicleUsedInTier(creekInit, 2, 'car')).toBe(false);
    expect(isVehicleUsedInTier(creekInit, 2, 'ambulance')).toBe(false);

    const quarryInit = createInitialBonusUsageForContract(getContractById('quarry'));
    expect(isBonusTierPlayable(quarryInit, 1)).toBe(false);
    expect(isBonusTierPlayable(quarryInit, 2)).toBe(true);
  });

  it('starts slower vehicles first in multi-vehicle bonus convoys so faster ones catch up and overtake on the bridge', () => {
    const c2 = getContractById('river');
    const world = new BridgeWorld(c2.id, 'high');
    world.loadBareContract(c2.id, 'concrete', c2.convoy, 8);
    world.applyTemplate('warren', false);
    world.breakable = false;
    world.startTest(false);

    // Pickup (4.2 m/s) & Fire Truck (3.3 m/s): slower Fire Truck must lead, faster Pickup starts behind
    const convoy = world.spawnBonusConvoy(['pickup', 'fire-truck'], 1.5);
    expect(convoy.length).toBe(2);
    const [fire, pickup] = convoy;
    expect(fire.kind).toBe('fire-truck');
    expect(pickup.kind).toBe('pickup');
    expect(pickup.x).toBeLessThan(fire.x);

    const halfSpan = world.level.span * 0.5;
    let minCenterDistOnBridge = Infinity;
    let overtookOnBridge = false;

    for (let f = 0; f < 1200; f++) {
      world.step(1 / 60, 2);
      const bothOnBridge =
        fire.x >= -halfSpan &&
        fire.x <= halfSpan &&
        pickup.x >= -halfSpan &&
        pickup.x <= halfSpan;
      if (bothOnBridge) {
        minCenterDistOnBridge = Math.min(minCenterDistOnBridge, Math.abs(pickup.x - fire.x));
      }
      if (!overtookOnBridge && pickup.x > fire.x && fire.x <= halfSpan + 1.0) {
        overtookOnBridge = true;
      }
      if (fire.passed && pickup.passed) break;
    }

    expect(fire.passed).toBe(true);
    expect(pickup.passed).toBe(true);
    expect(minCenterDistOnBridge).toBeLessThan(2.0);
    expect(overtookOnBridge).toBe(true);
    expect(pickup.x).toBeGreaterThan(fire.x);
  });

  it('orders 3-vehicle bonus convoys slowest-first, converges tightly at midspan, and overtakes on the bridge', () => {
    const c6 = getContractById('harbor');
    const world = new BridgeWorld(c6.id, 'high');
    world.loadBareContract(c6.id, 'concrete', c6.convoy, 8);
    world.applyTemplate('tied-arch', false);
    world.breakable = false;
    world.startTest(false);

    // Selected fastest-first (car 4.6, ambulance 4.0, fire-truck 3.3) -> must launch fire -> amb -> car
    const convoy = world.spawnBonusConvoy(['car', 'ambulance', 'fire-truck'], 2.0);
    expect(convoy.map((v) => v.kind)).toEqual(['fire-truck', 'ambulance', 'car']);
    const [fire, amb, car] = convoy;
    expect(fire.x).toBeGreaterThan(amb.x);
    expect(amb.x).toBeGreaterThan(car.x);

    const halfSpan = world.level.span * 0.5;
    let checkedEntryOrder = false;
    let minSpreadOnBridge = Infinity;

    for (let f = 0; f < 1500; f++) {
      world.step(1 / 60, 2);
      if (!checkedEntryOrder && fire.x >= -halfSpan) {
        checkedEntryOrder = true;
        expect(fire.x).toBeGreaterThan(amb.x);
        expect(amb.x).toBeGreaterThan(car.x);
      }
      const allOnBridge =
        fire.x >= -halfSpan &&
        fire.x <= halfSpan &&
        amb.x >= -halfSpan &&
        amb.x <= halfSpan &&
        car.x >= -halfSpan &&
        car.x <= halfSpan;
      if (allOnBridge) {
        const spread = Math.max(fire.x, amb.x, car.x) - Math.min(fire.x, amb.x, car.x);
        minSpreadOnBridge = Math.min(minSpreadOnBridge, spread);
      }
      if (fire.passed && amb.passed && car.passed) break;
    }

    expect(checkedEntryOrder).toBe(true);
    expect(fire.passed && amb.passed && car.passed).toBe(true);
    expect(minSpreadOnBridge).toBeLessThan(2.5);
    expect(car.x).toBeGreaterThan(amb.x);
    expect(amb.x).toBeGreaterThan(fire.x);
    expect(world.getTelemetry(60).maxPassedConvoyLoadKg).toBe(20000);
  });

  it('tracks max passed convoy load only after all vehicles in a convoy cross', () => {
    const c1 = getContractById('creek');
    const world = new BridgeWorld(c1.id, 'high');
    world.loadBareContract(c1.id, 'concrete', c1.convoy, c1.defaultStations);
    world.applyTemplate('pier', false);
    world.breakable = true;
    world.startTest(true);

    for (let f = 0; f < 2400 && world.outcome === 'running'; f++) {
      world.step(1 / 60, 2);
    }
    expect(world.outcome).toBe('passed');
    expect(world.getTelemetry(60).maxPassedConvoyLoadKg).toBe(VEHICLE_SPECS.ambulance.mass);
    const baselineMax = world.getTelemetry(60).maxPassedConvoyLoadKg;

    const convoy = world.spawnBonusConvoy(['car', 'pickup', 'ambulance'], 2.0);
    expect(world.getTelemetry(60).activeConvoyLoadKg).toBe(9200);
    // Before all 3 finish, maxPassedConvoyLoadKg must NOT jump to 9200
    let sawPartialWithoutUpdate = false;
    for (let f = 0; f < 1600; f++) {
      world.step(1 / 60, 2);
      const passedCount = convoy.filter((v) => v.passed).length;
      if (passedCount > 0 && passedCount < convoy.length) {
        expect(world.getTelemetry(60).maxPassedConvoyLoadKg).toBe(baselineMax);
        expect(world.getTelemetry(60).activeConvoyLoadKg).toBe(9200);
        sawPartialWithoutUpdate = true;
      }
      if (passedCount === convoy.length) break;
    }
    expect(sawPartialWithoutUpdate).toBe(true);
    expect(convoy.every((v) => v.passed)).toBe(true);
    expect(world.getTelemetry(60).activeConvoyLoadKg).toBe(0);
    expect(world.getTelemetry(60).maxPassedConvoyLoadKg).toBe(9200);
  });

  it('supports mixed-material painting/scopes, rebalanced bonus economy, and procedural contract variations', () => {
    // 1. Mixed materials: concrete pier under deck + steel truss above deck
    const world = new BridgeWorld('river', 'high');
    world.setStationCount(4);
    world.applyTemplate('warren', false);
    const pierAnchor = world.anchorJoints.find((a) => a.x === 0 && a.y < -1);
    const centerBot = world.botStations.find((s) => Math.abs(s.x) < 0.01);
    if (pierAnchor && centerBot) {
      world.addMember(pierAnchor.x, pierAnchor.y, centerBot.x, centerBot.y, 'steel');
    }
    expect(world.applyMemberMaterialToScope('pier', 'under')).toBe(true);
    expect(world.applyMemberMaterialToScope('timber', 'top')).toBe(true);
    expect(world.applyMemberMaterialToScope('steel', 'top')).toBe(true);
    const lookup = world.buildJointLookup();
    const underMats = world.members
      .filter((m) => {
        const a = lookup.get(m.jointA);
        const b = lookup.get(m.jointB);
        return a && b && 0.5 * (a.y + b.y) < -0.1;
      })
      .map((m) => m.materialId);
    const topMats = world.members
      .filter((m) => {
        const a = lookup.get(m.jointA);
        const b = lookup.get(m.jointB);
        return a && b && 0.5 * (a.y + b.y) >= -0.1;
      })
      .map((m) => m.materialId);
    if (underMats.length > 0) expect(underMats.every((m) => m === 'pier')).toBe(true);
    expect(topMats.every((m) => m === 'steel')).toBe(true);

    // paintMemberNear switches a single bar back to timber without altering others
    const firstTop = world.members.find((m) => {
      const a = lookup.get(m.jointA);
      const b = lookup.get(m.jointB);
      return a && b && 0.5 * (a.y + b.y) >= -0.1 && m.restLength <= 6.5;
    });
    if (firstTop) {
      const a = lookup.get(firstTop.jointA)!;
      const b = lookup.get(firstTop.jointB)!;
      const res = world.paintMemberNear(0.5 * (a.x + b.x), 0.5 * (a.y + b.y), 'timber', 0.6);
      expect(res.painted).toBe(true);
      expect(world.members.some((m) => m.materialId === 'timber')).toBe(true);
      expect(world.members.some((m) => m.materialId === 'steel')).toBe(true);
    }

    // 2. Rebalanced bonus economy
    expect(getConvoySizeMultiplier(1)).toBe(1);
    expect(getConvoySizeMultiplier(3)).toBe(1.5);
    expect(getConvoySizeMultiplier(5)).toBe(2);
    expect(getBonusVehicleToll('car', 1)).toBe(Math.round(VEHICLE_SPECS.car.toll * BONUS_TOLL_SCALE));
    expect(calcBonusConvoyReward(['car', 'pickup', 'ambulance'], 3)).toBeLessThan(
      getContractPayout(getContractById('creek'))
    );

    // 3. Deterministic procedural contract variations
    const rA1 = resolveProceduralContract('river', 101);
    const rA2 = resolveProceduralContract('river', 101);
    const rB = resolveProceduralContract('river', 202);
    expect(rA1).toEqual(rA2);
    const differs =
      rA1.levelOverride.span !== rB.levelOverride.span ||
      rA1.levelOverride.canyonDepth !== rB.levelOverride.canyonDepth ||
      JSON.stringify(rA1.levelOverride.anchors) !== JSON.stringify(rB.levelOverride.anchors) ||
      JSON.stringify(rA1.contract.convoy) !== JSON.stringify(rB.contract.convoy);
    expect(differs).toBe(true);

    world.loadBareContract(
      rB.contract.id,
      rB.contract.recommendedDeck,
      rB.contract.convoy,
      rB.contract.defaultStations,
      rB.levelOverride
    );
    expect(world.level.span).toBe(rB.levelOverride.span);
  });

  it('keeps support portals and all templates mirror-symmetrical across every support count (3 to 17 pts)', () => {
    const templates = [
      'pier',
      'warren',
      'pratt',
      'howe',
      'arch',
      'tied-arch',
      'cable-stayed',
      'suspension',
    ] as const;
    const world = new BridgeWorld('river', 'high');
    const eps = 1e-6;

    for (let sc = 2; sc <= 16; sc++) {
      world.setStationCount(sc);
      const top = world.topStations;
      const bot = world.botStations;
      expect(top.length).toBe(sc + 1);
      expect(bot.length).toBe(sc + 1);

      for (let i = 0; i <= sc; i++) {
        expect(top[i].col + top[sc - i].col).toBe(world.nx);
        expect(Math.abs(top[i].x + top[sc - i].x)).toBeLessThan(eps);
        expect(Math.abs(bot[i].x + bot[sc - i].x)).toBeLessThan(eps);
      }

      for (const tpl of templates) {
        world.applyTemplate(tpl, false);
        const lookup = world.buildJointLookup();
        const segKey = (ax: number, ay: number, bx: number, by: number): string => {
          const r = (v: number) => Math.round(v * 1000) / 1000;
          const p1 = `${r(ax)},${r(ay)}`;
          const p2 = `${r(bx)},${r(by)}`;
          return p1 <= p2 ? `${p1}|${p2}` : `${p2}|${p1}`;
        };
        const segs = new Set<string>();
        for (const m of world.members) {
          const a = lookup.get(m.jointA);
          const b = lookup.get(m.jointB);
          expect(a && b).toBeTruthy();
          segs.add(segKey(a!.x, a!.y, b!.x, b!.y));
        }
        for (const m of world.members) {
          const a = lookup.get(m.jointA)!;
          const b = lookup.get(m.jointB)!;
          const mirrored = segKey(-a.x, a.y, -b.x, b.y);
          expect(
            segs.has(mirrored),
            `Template ${tpl} with stationCount=${sc} missing mirrored member for (${a.x},${a.y})->(${b.x},${b.y})`
          ).toBe(true);
        }
      }
    }
  });

  it('places riverbed pier pads at exact symmetric fractions (1/2, 1/3 & 2/3, 1/4–1/2–3/4) across procedural seeds', () => {
    const seeds = [0, 1, 42, 101, 202, 9999];
    for (const id of ['creek', 'river', 'freight', 'strait']) {
      for (const seed of seeds) {
        const res = resolveProceduralContract(id, seed);
        const piers = res.levelOverride.anchors!.filter((a) => a.kind === 'riverbed');
        expect(piers.length).toBe(1);
        expect(piers[0].x).toBe(0);
      }
    }

    for (const id of ['emergency', 'quarry']) {
      for (const seed of seeds) {
        const res = resolveProceduralContract(id, seed);
        const span = res.levelOverride.span!;
        const piers = res.levelOverride.anchors!
          .filter((a) => a.kind === 'riverbed')
          .sort((a, b) => a.x - b.x);
        expect(piers.length).toBe(2);
        const expected = Math.round((span / 6) * 100) / 100;
        expect(Math.abs(piers[0].x + expected)).toBeLessThan(1e-6);
        expect(Math.abs(piers[1].x - expected)).toBeLessThan(1e-6);
        expect(Math.abs(piers[0].x + piers[1].x)).toBeLessThan(1e-6);
      }
    }

    for (const seed of seeds) {
      const res = resolveProceduralContract('sandbox', seed);
      const span = res.levelOverride.span!;
      const piers = res.levelOverride.anchors!
        .filter((a) => a.kind === 'riverbed')
        .sort((a, b) => a.x - b.x);
      expect(piers.length).toBe(3);
      const q = Math.round((span / 4) * 100) / 100;
      expect(Math.abs(piers[0].x + q)).toBeLessThan(1e-6);
      expect(piers[1].x).toBe(0);
      expect(Math.abs(piers[2].x - q)).toBeLessThan(1e-6);
    }

    // Verify pier template stays mirror-symmetrical on 2-pad (quarry) and 3-pad (sandbox) spans
    for (const levelId of ['quarry', 'sandbox']) {
      const w = new BridgeWorld(levelId, 'high');
      for (let sc = 2; sc <= 10; sc++) {
        w.setStationCount(sc);
        w.applyTemplate('pier', false);
        const lookup = w.buildJointLookup();
        const segKey = (ax: number, ay: number, bx: number, by: number): string => {
          const r = (v: number) => Math.round(v * 1000) / 1000;
          const p1 = `${r(ax)},${r(ay)}`;
          const p2 = `${r(bx)},${r(by)}`;
          return p1 <= p2 ? `${p1}|${p2}` : `${p2}|${p1}`;
        };
        const segs = new Set(
          w.members.map((m) => {
            const a = lookup.get(m.jointA)!;
            const b = lookup.get(m.jointB)!;
            return segKey(a.x, a.y, b.x, b.y);
          })
        );
        for (const m of w.members) {
          const a = lookup.get(m.jointA)!;
          const b = lookup.get(m.jointB)!;
          expect(segs.has(segKey(-a.x, a.y, -b.x, b.y))).toBe(true);
        }
      }
    }
  });

  it('computes optimal balanced convoy partitions and single-combo puzzle hints', () => {
    // 3x all 9 vehicles -> 3 balanced triplets (min peak 44.5 t, spread 2.0 t)
    const tri9 = computeOptimalConvoyPartition(3)!;
    expect(tri9).not.toBeNull();
    expect(tri9.groups.length).toBe(3);
    expect(tri9.groups.every((g) => g.vehicles.length === 3)).toBe(true);
    expect(new Set(tri9.groups.flatMap((g) => g.vehicles)).size).toBe(9);
    expect(tri9.peakKg).toBe(44500);
    expect(tri9.spreadKg).toBe(2000);

    // 3x 6 lightest vehicles -> 2 balanced triplets
    const tri6 = computeOptimalConvoyPartition(3, ['car', 'pickup', 'ambulance', 'bus', 'fire-truck', 'dump-truck'])!;
    expect(tri6.groups.length).toBe(2);
    expect(tri6.peakKg).toBe(24500);

    // 2x 8 lightest vehicles -> 4 balanced pairs (peak 27.5 t)
    const pairs8 = computeOptimalConvoyPartition(2)!;
    expect(pairs8.groups.length).toBe(4);
    expect(pairs8.peakKg).toBe(27500);

    // 4x 8 lightest vehicles -> 2 balanced quads (peak 48.2 t, spread 0.2 t)
    const quads8 = computeOptimalConvoyPartition(4)!;
    expect(quads8.groups.length).toBe(2);
    expect(quads8.peakKg).toBe(48200);
    expect(quads8.spreadKg).toBe(200);

    // Max-score disjoint convoy packing & post-round coaching
    const pack2 = computeMaxScorePacking(2, 17500);
    expect(pack2.groups.length).toBe(3);
    expect(pack2.groups.every((g) => g.totalKg <= 17500)).toBe(true);
    const pack3 = computeMaxScorePacking(3, 25000);
    expect(pack3.groups.length).toBe(2);
    expect(pack3.groups.every((g) => g.totalKg <= 25000)).toBe(true);

    // Naive 2x selections leave money on the table -> coaching reports missedReward > 0
    const reports = buildBonusRoundCoaching(
      { 2: [['bus', 'car'], ['ambulance', 'pickup']] },
      17500
    );
    expect(reports.length).toBe(1);
    expect(reports[0].missedReward).toBeGreaterThan(0);
    expect(reports[0].message).toContain('could have earned');
    expect(reports[0].optimalGroups.length).toBe(3);

    // Exact optimal selections -> missedReward === 0
    const optReports = buildBonusRoundCoaching(
      { 2: pack2.groups.map((g) => g.vehicles) },
      17500
    );
    expect(optReports[0].missedReward).toBe(0);
  });

  it('computes Full-Tier Potential (min tonnage & extra earnings) for Coach popover', () => {
    // 3x with capKg = 40000: user hit optimal $6,886 under 40 t, full 3 triplets need <= 44.5 t
    const rep3 = buildBonusRoundCoaching(
      { 3: [['semi', 'bus', 'pickup'], ['crane', 'ambulance', 'car']] },
      40000
    )[0];
    expect(rep3.userReward).toBe(6886);
    expect(rep3.optimalReward).toBe(6886);
    expect(rep3.missedReward).toBe(0);
    expect(rep3.fullTierPotential).not.toBeNull();
    expect(rep3.fullTierPotential!.groups.length).toBe(3);
    expect(rep3.fullTierPotential!.peakKg).toBe(44500);
    expect(rep3.fullTierPotential!.deltaOverCapKg).toBe(4500);
    expect(rep3.fullTierPotential!.totalReward).toBe(10801);
    expect(rep3.fullTierPotential!.extraReward).toBe(3915);

    // 3x with capKg = 45000: all 3 triplets already fit within cap -> null
    const rep3Full = buildBonusRoundCoaching(
      { 3: [['crane', 'bus', 'car'], ['semi', 'fire-truck', 'pickup'], ['mixer', 'dump-truck', 'ambulance']] },
      45000
    )[0];
    expect(rep3Full.optimalGroups.length).toBe(3);
    expect(rep3Full.fullTierPotential).toBeNull();

    // 4x with capKg = 44000: 2 full quads (omitting crane) need <= 48.2 t
    const best1Quad = computeMaxScorePacking(4, 44000);
    const pot4 = computeFullTierPotential(4, 44000, best1Quad.totalReward);
    expect(pot4).not.toBeNull();
    expect(pot4!.groups.length).toBe(2);
    expect(pot4!.peakKg).toBe(48200);
  });

  it('builds an authentic Welcome suspension bridge with zero riverbed piers that survives Semi and Crane', () => {
    const world = new BridgeWorld('strait', 'high');
    world.loadWelcomeShowcase();

    // Zero riverbed anchors or riverbed pier members
    expect(world.level.anchors.filter((a) => a.kind === 'riverbed').length).toBe(0);
    expect(world.anchorJoints.filter((a) => a.y < -4.0).length).toBe(0);

    // Run live test with breakable = true across 26 t Semi and 34 t Crane
    world.breakable = true;
    world.startTest(false);
    const semi = world.spawnShowcaseVehicle('semi', -1.0);
    const crane = world.spawnShowcaseVehicle('crane', -14.0);
    let maxCableTension = 0;
    for (let f = 0; f < 1000; f++) {
      world.step(1 / 60, 2);
      for (const m of world.members) {
        if (m.materialId === 'cable' && m.axialForce > maxCableTension) {
          maxCableTension = m.axialForce;
        }
      }
      if (semi.passed && crane.passed) break;
    }

    expect(maxCableTension).toBeGreaterThan(1000);
    expect(world.brokenMemberCount).toBe(0);
    expect(world.brokenDeckElemCount).toBe(0);
    for (let i = 0; i < world.pos.length; i++) {
      expect(Number.isFinite(world.pos[i])).toBe(true);
    }
    expect(semi.passed).toBe(true);
    expect(crane.passed).toBe(true);
  });

  it('enforces organic site constraints (under-only, above-only, maxBudget) across 30+ levels and scaling', () => {
    let underCount = 0;
    let aboveCount = 0;
    let budgetCount = 0;
    for (const c of CAREER_CONTRACTS) {
      expect(c.constraint).toBeDefined();
      const con = c.constraint!;
      if (con.clearance === 'under-only') underCount++;
      if (con.clearance === 'above-only') {
        aboveCount++;
        const pierCount = c.siteConfig?.pierCount ?? 0;
        expect(pierCount).toBe(0);
      }
      if (con.maxBudget !== undefined) budgetCount++;
    }
    expect(underCount).toBeGreaterThanOrEqual(8);
    expect(aboveCount).toBeGreaterThanOrEqual(8);
    expect(budgetCount).toBeGreaterThanOrEqual(8);

    // Check resolveProceduralContract forwards clearanceZone, clearanceLabel, and scaled budget
    const resolvedCap = resolveProceduralContract('creek', 12345);
    expect(resolvedCap.levelOverride.budget).toBeDefined();
    expect(Number.isFinite(resolvedCap.levelOverride.budget)).toBe(true);
    const ratio = resolvedCap.levelOverride.span! / 18;
    const expectedCap = Math.round((3800 * ratio) / 100) * 100;
    expect(resolvedCap.contract.constraint?.maxBudget).toBe(expectedCap);
    expect(resolvedCap.levelOverride.budget).toBe(expectedCap);

    // Check Engine enforcement of under-only zone (millstream)
    const underRes = resolveProceduralContract('millstream', 100);
    const world = new BridgeWorld('emergency', 'high');
    world.loadBareContract(
      underRes.contract.levelId,
      underRes.contract.recommendedDeck,
      underRes.contract.convoy,
      underRes.contract.defaultStations,
      underRes.levelOverride
    );
    expect(world.level.clearanceZone).toBe('under-only');
    expect(world.isTemplateAllowed('warren')).toBe(false);
    expect(world.isTemplateAllowed('pratt')).toBe(false);
    expect(world.isTemplateAllowed('howe')).toBe(true);
    expect(world.isTemplateAllowed('arch')).toBe(true);
    expect(world.isTemplateAllowed('pier')).toBe(true);
    expect(world.addMember(0, 0, 0, 3.0, 'timber')).toBe(false);
    expect(world.addMember(0, -0.5, 0, -2.5, 'timber')).toBe(true);

    // Check Engine enforcement of above-only zone (harbor)
    const aboveRes = resolveProceduralContract('harbor', 100);
    world.loadBareContract(
      aboveRes.contract.levelId,
      aboveRes.contract.recommendedDeck,
      aboveRes.contract.convoy,
      aboveRes.contract.defaultStations,
      aboveRes.levelOverride
    );
    expect(world.level.clearanceZone).toBe('above-only');
    expect(world.isTemplateAllowed('howe')).toBe(false);
    expect(world.isTemplateAllowed('arch')).toBe(false);
    expect(world.isTemplateAllowed('pier')).toBe(false);
    expect(world.isTemplateAllowed('warren')).toBe(true);
    expect(world.isTemplateAllowed('tied-arch')).toBe(true);
    expect(world.isTemplateAllowed('suspension')).toBe(true);
    expect(world.addMember(0, -0.5, 0, -2.5, 'timber')).toBe(false);
    expect(world.addMember(0, 0, 0, 3.0, 'timber')).toBe(true);
  });

  it('models Johnson-Euler buckling, RC/granite tension-compression asymmetry, and all 6+4 materials cleanly', () => {
    // Stocky members have factor 1.0; slender struts decrease smoothly
    expect(computeBucklingFactor('timber', 2.5)).toBe(1.0);
    expect(computeBucklingFactor('cable', 12.0)).toBe(1.0);
    const tim55 = computeBucklingFactor('timber', 5.5);
    const cor55 = computeBucklingFactor('corten', 5.5);
    const rc55 = computeBucklingFactor('pier', 5.5);
    expect(tim55).toBeLessThan(1.0);
    expect(cor55).toBeGreaterThan(tim55);
    expect(rc55).toBe(1.0);

    // True compression dominance on RC Pier & Cut Granite
    expect(MEMBER_MATERIALS.pier.compFactor).toBeGreaterThan(3.0);
    expect(MEMBER_MATERIALS.masonry.compFactor).toBeGreaterThan(4.0);

    // Physics verification: Granite fractures in tension while surviving equal magnitude compression
    const world = new BridgeWorld('creek', 'standard');
    world.applyTemplate('none', false);
    const mid = world.topStations[Math.round(world.topStations.length / 2)];
    expect(world.addMember(mid.x, mid.y, mid.x, mid.y + 2.0, 'masonry')).toBe(true);
    world.breakable = true;
    world.startTest(false);
    const bar = world.members[0];
    const freeNode = world.jointToNode.get(world.freeJoints[0].id)!;
    const baseY = world.pos[freeNode * 2 + 1];
    // Compress by 2.0 mm (~5.2 MPa < 14.4 MPa compressive limit) -> must survive!
    world.pos[freeNode * 2 + 1] = baseY - 0.0020;
    world.substep(1 / 120, true);
    expect(bar.broken).toBe(false);
    expect(bar.utilization).toBeLessThan(0.5);

    // Pull in tension by 2.0 mm (~5.2 MPa > 3.2 MPa tensile limit) -> must crack & break!
    world.pos[freeNode * 2 + 1] = baseY + 0.0020;
    world.substep(1 / 120, true);
    expect(bar.broken).toBe(true);

    // All 6 build materials and 4 deck materials simulate stably with finite nodal coordinates
    expect(MEMBER_MATERIAL_LIST.length).toBe(6);
    expect(DECK_MATERIAL_LIST.length).toBe(4);
    for (const dMat of DECK_MATERIAL_LIST) {
      const w = new BridgeWorld('creek', 'standard');
      w.setDeckMaterial(dMat.id);
      w.applyTemplate('warren', false);
      w.startTest(false);
      for (let i = 0; i < 15; i++) w.step(1 / 60);
      for (let i = 0; i < w.pos.length; i++) {
        expect(Number.isFinite(w.pos[i])).toBe(true);
      }
    }

    // Shop gating covers new materials & composite deck
    const fresh = createInitialCareerState();
    expect(isMemberMaterialUnlocked(fresh, 'masonry')).toBe(false);
    expect(isMemberMaterialUnlocked(fresh, 'corten')).toBe(false);
    expect(isDeckMaterialUnlocked(fresh, 'composite')).toBe(false);
    const rich = { ...fresh, cash: 50000 };
    expect(purchaseShopItem(rich, 'mat:masonry').ok).toBe(true);
    expect(purchaseShopItem(rich, 'mat:corten').ok).toBe(true);
    expect(purchaseShopItem(rich, 'deck:composite').ok).toBe(true);
  });

  it('caps each coaching tier conservatively using only proven 1x..kx runs', () => {
    const world = new BridgeWorld('river', 'standard');
    world.loadBareContract('river', 'concrete', [{ kind: 'bus', delaySec: 0 }], 8);
    world.applyTemplate('warren', false);
    world.breakable = false;
    world.startTest(false);

    // 1) Spread-out 3x convoy: bus (9t) + amb (4.5t) + pickup (3.2t) = 16.7 t
    const c3 = world.spawnBonusConvoy(['bus', 'ambulance', 'pickup'], 1.5);
    c3.forEach((v, i) => {
      v.x = -2 - i * 4;
      v.prevX = v.x;
    });
    for (let f = 0; f < 900; f++) {
      world.step(1 / 60, 2);
      if (c3.every((v) => v.passed)) break;
    }
    expect(c3.every((v) => v.passed)).toBe(true);
    expect(world.maxPassedByTierKg[3]).toBe(16700);

    // 2) Concentrated 2x pair: bus (9t) + car (1.5t) = 10.5 t
    const c2 = world.spawnBonusConvoy(['bus', 'car'], 1.25);
    c2.forEach((v, i) => {
      v.x = -2 - i * 3;
      v.prevX = v.x;
    });
    for (let f = 0; f < 900; f++) {
      world.step(1 / 60, 2);
      if (c2.every((v) => v.passed)) break;
    }
    expect(c2.every((v) => v.passed)).toBe(true);
    expect(world.maxPassedByTierKg[2]).toBe(10500);
    expect(world.maxPassedConvoyLoadKg).toBe(16700);

    // Conservative cap for 2x MUST remain 10.5 t (NOT 16.7 t from spread-out 3x!)
    expect(getConservativeCapForTier(2, world.maxPassedByTierKg)).toBe(10500);
    expect(getConservativeCapForTier(3, world.maxPassedByTierKg)).toBe(16700);

    const coach2 = buildBonusRoundCoaching(
      { 2: [['bus', 'car'], ['ambulance', 'pickup']] },
      world.maxPassedByTierKg
    )[0];
    expect(coach2.capKg).toBe(10500);
    expect(coach2.missedReward).toBe(0);

    // A 16 t solo (1x) pass DOES safely raise the 2x cap to 16 t
    const raised = { ...world.maxPassedByTierKg, 1: 16000 };
    expect(getConservativeCapForTier(2, raised)).toBe(16000);
  });

  it('resolves Continue target to the latest achieved milestone contract (curated or Endless)', () => {
    let state = createInitialCareerState();
    expect(getLatestMilestoneContractId(state)).toBe('creek');

    // Completed #1..#4 even if activeContractId stayed on an earlier contract
    state = {
      ...state,
      activeContractId: 'creek',
      completedContractIds: ['creek', 'river', 'emergency', 'millstream'],
    };
    expect(getLatestMilestoneContractId(state)).toBe('timber-pass');

    // Completed finale (#30) -> Endless #31
    state = {
      ...state,
      completedContractIds: CAREER_CONTRACTS.map((c) => c.id),
    };
    expect(getLatestMilestoneContractId(state)).toBe(makeEndlessContractId(31));

    // Completed Endless #31 -> Endless #32
    state = {
      ...state,
      completedContractIds: [...state.completedContractIds, makeEndlessContractId(31)],
    };
    expect(getLatestMilestoneContractId(state)).toBe(makeEndlessContractId(32));
  });

  it('awards +25% to +100% Boundary Kickers for loads exceeding proven Max Passed', () => {
    // At or below proven cap -> safe bet, no kicker
    const safe = calcBoundaryKicker(10000, 12000);
    expect(safe.isKicker).toBe(false);
    expect(safe.kickerBonusRate).toBe(0);
    expect(safe.kickerMultiplier).toBe(1);
    const exact = calcBoundaryKicker(12000, 12000);
    expect(exact.isKicker).toBe(false);
    expect(exact.kickerMultiplier).toBe(1);

    // Slightly above cap -> at least +25% kicker
    const slight = calcBoundaryKicker(12500, 12000);
    expect(slight.isKicker).toBe(true);
    expect(slight.kickerBonusRate).toBeGreaterThanOrEqual(0.25);
    expect(slight.kickerMultiplier).toBeGreaterThanOrEqual(1.25);
    expect(slight.label).toContain('Kicker');

    // Way above cap (100% over) -> capped at +100% (2.0x)
    const huge = calcBoundaryKicker(30000, 12000);
    expect(huge.kickerBonusRate).toBe(1.0);
    expect(huge.kickerMultiplier).toBe(2.0);
    expect(huge.label).toBe('+100% Kicker');

    // calcBonusConvoyReward with provenCapKg matches per-vehicle rounding and beats safe pay
    const baseReward = calcBonusConvoyReward(['dump-truck', 'car'], 2);
    const kickerReward = calcBonusConvoyReward(['dump-truck', 'car'], 2, 12000);
    expect(kickerReward).toBeGreaterThan(baseReward);
    const k = calcBoundaryKicker(
      VEHICLE_SPECS['dump-truck'].mass + VEHICLE_SPECS.car.mass,
      12000
    );
    const expectedMult = BONUS_TOLL_SCALE * getConvoySizeMultiplier(2) * k.kickerMultiplier;
    expect(kickerReward).toBe(
      Math.round(VEHICLE_SPECS['dump-truck'].toll * expectedMult) +
        Math.round(VEHICLE_SPECS.car.toll * expectedMult)
    );
  });

  it('suggests a minimal boundary-pushing kicker option for safe bets when available', () => {
    // Solo (1x): car (1.5t) under 4.5t proven cap -> suggests next heavier solo truck (bus 9.0t)
    const soloOpp = calcSafeBetOpportunity(['car'], 1, 4500, ['car']);
    expect(soloOpp).not.toBeNull();
    expect(soloOpp!.exampleKinds).toEqual(['bus']);
    expect(soloOpp!.kicker.isKicker).toBe(true);
    expect(soloOpp!.extraReward).toBeGreaterThan(0);

    // Solo (1x): no unused heavier vehicle above cap -> null
    const soloNone = calcSafeBetOpportunity(['car'], 1, 40000, []);
    expect(soloNone).toBeNull();

    // 2x convoy: safe combo [car, pickup] = 4.7t under 10.5t proven cap -> 1-swap kicker above 10.5t
    const pairOpp = calcSafeBetOpportunity(['car', 'pickup'], 2, 10500, []);
    expect(pairOpp).not.toBeNull();
    expect(pairOpp!.exampleLoadKg).toBeGreaterThan(10500);
    expect(pairOpp!.kicker.isKicker).toBe(true);
    expect(pairOpp!.exampleReward).toBeGreaterThan(
      calcBonusConvoyReward(['car', 'pickup'], 2)
    );

    // When all remaining vehicles cannot exceed cap -> null
    const pairNone = calcSafeBetOpportunity(['car', 'pickup'], 2, 65000, []);
    expect(pairNone).toBeNull();
  });

  it('persists passed contract progress across reload via localStorage round-trip', () => {
    const store = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
      },
    });
    try {
      const initial = createInitialCareerState();
      expect(hasCareerProgress(initial)).toBe(false);

      const passed = settleMainContractPass(initial, 'creek', 2800);
      saveCareerState(passed.state);

      const reloaded = loadCareerState();
      expect(hasCareerProgress(reloaded)).toBe(true);
      expect(reloaded.cash).toBe(passed.state.cash);
      expect(reloaded.completedContractIds).toContain('creek');
      expect(getLatestMilestoneContractId(reloaded)).toBe('river');
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        Object.defineProperty(globalThis, 'localStorage', {
          configurable: true,
          value: prevStorage,
        });
      }
    }
  });

  it('uses symmetric pin-pin bearings on cliff-braced Howe truss and pin-roller on bare decks', () => {
    const world = new BridgeWorld('gorge', 'standard');
    world.setStationCount(6);
    world.applyTemplate('howe', false);
    const rightNode = world.deckNodeIndex(world.nx, 0);
    expect(world.supports.find((s) => s.nodeIndex === rightNode)?.kind).toBe('pin');

    world.breakable = false;
    world.startTest(false);
    for (let f = 0; f < 180; f++) {
      world.step(1 / 60, 2);
    }

    const half = world.level.span * 0.5;
    const allJoints = [
      ...world.deckStationJoints.values(),
      ...world.anchorJoints,
      ...world.freeJoints,
    ];
    const nodeMap = new Map(allJoints.map((j) => [j.id, j]));
    const leftEndMembers: number[] = [];
    const rightEndMembers: number[] = [];
    for (const m of world.members) {
      const a = nodeMap.get(m.jointA);
      const b = nodeMap.get(m.jointB);
      if (!a || !b) continue;
      const mx = 0.5 * (a.x + b.x);
      if (mx < -half + 2.5) leftEndMembers.push(m.utilization);
      else if (mx > half - 2.5) rightEndMembers.push(m.utilization);
    }
    expect(leftEndMembers.length).toBeGreaterThan(0);
    expect(leftEndMembers.length).toBe(rightEndMembers.length);

    leftEndMembers.sort((x, y) => x - y);
    rightEndMembers.sort((x, y) => x - y);
    for (let i = 0; i < leftEndMembers.length; i++) {
      expect(Math.abs(leftEndMembers[i] - rightEndMembers[i])).toBeLessThan(0.01);
    }

    // Bare unsupported deck reverts to textbook pin-roller
    world.stopTest();
    world.clearUserStructure();
    expect(world.supports.find((s) => s.nodeIndex === rightNode)?.kind).toBe('roller');
  });
});
