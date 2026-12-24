import { getLevelById } from './bridgeLevels';
import { VEHICLE_LIST, VEHICLE_SPECS } from './bridgeMaterials';
import type {
  BridgeLevel,
  ConvoyEntry,
  DeckMaterialId,
  MemberMaterialId,
  TemplateId,
  VehicleKind,
} from './bridgeTypes';

export const CAREER_STORAGE_KEY = 'finite-career-v1';
export const STARTING_CASH = 4000;
export const CLEANUP_FEE_RATE = 0.12;
export const BONUS_MAINTENANCE_RATE = 0.50;
export const EMERGENCY_LOAN_AMOUNT = 3500;
export const EMERGENCY_LOAN_THRESHOLD = 1500;

export type GameMode = 'career' | 'sandbox';

export type CareerShopItemId =
  | 'mat:steel'
  | 'mat:cable'
  | 'deck:steel'
  | 'tpl:pratt'
  | 'tpl:howe'
  | 'tpl:arch'
  | 'tpl:tied-arch'
  | 'tpl:cable-stayed'
  | 'tpl:suspension';

export interface CareerShopItem {
  id: CareerShopItemId;
  name: string;
  category: 'material' | 'deck' | 'template';
  price: number;
  description: string;
  badge: string;
  strength: number; // 1..5 visual bar rating
  bestFor: string;
}

export interface CareerContract {
  id: string;
  index: number;
  title: string;
  client: string;
  siteSummary: string;
  spacingLabel: string;
  spacingKind: 'single' | 'close' | 'simultaneous';
  convoy: ConvoyEntry[];
  completionBonus: number;
  recommendedDeck: DeckMaterialId;
  defaultStations: number;
}

export interface CareerState {
  cash: number;
  debt: number;
  unlockedIds: CareerShopItemId[];
  completedContractIds: string[];
  bestProfitByContract: Record<string, number>;
  totalEarned: number;
  totalMaintenancePaid: number;
  totalBridgesCollapsed: number;
  activeContractId: string;
  careerSeed: number;
}

export const CAREER_SHOP_ITEMS: CareerShopItem[] = [
  {
    id: 'tpl:pratt',
    name: 'Pratt Truss',
    category: 'template',
    price: 4500,
    description: 'Strong overhead frame that holds steady across mid-sized rivers.',
    badge: 'Template',
    strength: 3,
    bestFor: 'Mid Rivers',
  },
  {
    id: 'tpl:howe',
    name: 'Under-Deck Truss',
    category: 'template',
    price: 6500,
    description: 'Support frame hidden under the road so the view above stays open.',
    badge: 'Template',
    strength: 3,
    bestFor: 'Deep Valleys',
  },
  {
    id: 'tpl:arch',
    name: 'Under-Deck Arch',
    category: 'template',
    price: 12000,
    description: 'Curved arch braces against cliff walls — no water pillars needed.',
    badge: 'Template',
    strength: 4,
    bestFor: 'No-Pier Gorges',
  },
  {
    id: 'tpl:tied-arch',
    name: 'Bowstring Arch',
    category: 'template',
    price: 16000,
    description: 'Graceful overhead rainbow arch that hangs the road underneath.',
    badge: 'Template',
    strength: 4,
    bestFor: 'Wide Channels',
  },
  {
    id: 'tpl:cable-stayed',
    name: 'Cable-Stayed',
    category: 'template',
    price: 24000,
    description: 'Twin bank towers with fan-shaped steel cables lifting the road.',
    badge: 'Template',
    strength: 5,
    bestFor: 'Long Heavy Spans',
  },
  {
    id: 'tpl:suspension',
    name: 'Suspension Bridge',
    category: 'template',
    price: 32000,
    description: 'Classic Golden-Gate style hanging cables for the widest crossings.',
    badge: 'Template',
    strength: 5,
    bestFor: 'Widest Crossings',
  },
  {
    id: 'mat:steel',
    name: 'Steel Struts',
    category: 'material',
    price: 9000,
    description: 'Heavy-duty metal beams — 3× stronger than wood for longer spans.',
    badge: 'Build Mat',
    strength: 4,
    bestFor: '3× Wood Power',
  },
  {
    id: 'mat:cable',
    name: 'Steel Cables',
    category: 'material',
    price: 15000,
    description: 'Long braided steel ropes that pull up the road from tall towers.',
    badge: 'Build Mat',
    strength: 4,
    bestFor: '16 m Reach',
  },
  {
    id: 'deck:steel',
    name: 'Steel Deck',
    category: 'deck',
    price: 20000,
    description: 'Armored steel roadway built to carry 26–34 t semis and cranes.',
    badge: 'Deck',
    strength: 5,
    bestFor: '34 t Trucks',
  },
];

export const CAREER_CONTRACTS: CareerContract[] = [
  {
    id: 'creek',
    index: 1,
    title: 'Creek Crossing',
    client: 'Pinewood Township',
    siteSummary: '18 m shallow creek · 1 riverbed pier pad',
    spacingLabel: 'Single-File',
    spacingKind: 'single',
    convoy: [
      { kind: 'car', delaySec: 0 },
      { kind: 'pickup', delaySec: 2.2 },
      { kind: 'car', delaySec: 4.6 },
      { kind: 'ambulance', delaySec: 7.2 },
    ],
    completionBonus: 6800,
    recommendedDeck: 'timber',
    defaultStations: 2,
  },
  {
    id: 'river',
    index: 2,
    title: 'River Valley',
    client: 'Valley Transit Dept.',
    siteSummary: '24 m river crossing · 1 riverbed pier pad',
    spacingLabel: 'Spaced Convoy',
    spacingKind: 'single',
    convoy: [
      { kind: 'car', delaySec: 0 },
      { kind: 'pickup', delaySec: 2.0 },
      { kind: 'ambulance', delaySec: 4.2 },
      { kind: 'bus', delaySec: 6.8 },
    ],
    completionBonus: 11300,
    recommendedDeck: 'timber',
    defaultStations: 3,
  },
  {
    id: 'emergency',
    index: 3,
    title: 'Rescue Corridor',
    client: 'Regional Fire Authority',
    siteSummary: '22 m river · 2 offset riverbed pier pads',
    spacingLabel: 'Close Convoy',
    spacingKind: 'close',
    convoy: [
      { kind: 'ambulance', delaySec: 0 },
      { kind: 'bus', delaySec: 1.8 },
      { kind: 'fire-truck', delaySec: 3.8 },
    ],
    completionBonus: 15900,
    recommendedDeck: 'concrete',
    defaultStations: 4,
  },
  {
    id: 'canyon',
    index: 4,
    title: 'Deep Canyon',
    client: 'Highland Timber Co.',
    siteSummary: '28 m gorge · NO river piers allowed',
    spacingLabel: 'Canyon Haul',
    spacingKind: 'close',
    convoy: [
      { kind: 'pickup', delaySec: 0 },
      { kind: 'bus', delaySec: 2.2 },
      { kind: 'dump-truck', delaySec: 4.8 },
    ],
    completionBonus: 24000,
    recommendedDeck: 'concrete',
    defaultStations: 6,
  },
  {
    id: 'gorge',
    index: 5,
    title: 'Granite Gorge',
    client: 'Sierra Mining Corp.',
    siteSummary: '26 m sheer gorge · NO river piers allowed',
    spacingLabel: 'Twin-Truck Convoy',
    spacingKind: 'close',
    convoy: [
      { kind: 'fire-truck', delaySec: 0 },
      { kind: 'dump-truck', delaySec: 2.0 },
      { kind: 'dump-truck', delaySec: 4.2 },
    ],
    completionBonus: 25500,
    recommendedDeck: 'concrete',
    defaultStations: 6,
  },
  {
    id: 'harbor',
    index: 6,
    title: 'Harbor Channel',
    client: 'Port Logistics Board',
    siteSummary: '26 m shipping channel · NO river piers',
    spacingLabel: 'Simultaneous Heavy',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'bus', delaySec: 0 },
      { kind: 'dump-truck', delaySec: 1.6 },
      { kind: 'mixer', delaySec: 3.4 },
    ],
    completionBonus: 29000,
    recommendedDeck: 'concrete',
    defaultStations: 6,
  },
  {
    id: 'freight',
    index: 7,
    title: 'Heavy Freight',
    client: 'Continental Rail-Link',
    siteSummary: '28 m valley · 1 center pier pad',
    spacingLabel: 'Freight Platoon',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'dump-truck', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.8 },
      { kind: 'semi', delaySec: 3.8 },
    ],
    completionBonus: 31500,
    recommendedDeck: 'concrete',
    defaultStations: 8,
  },
  {
    id: 'strait',
    index: 8,
    title: 'Coastal Strait',
    client: 'Maritime Highway Trust',
    siteSummary: '30 m long-span strait · 1 center pier pad',
    spacingLabel: 'Long-Span Platoon',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'bus', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.6 },
      { kind: 'semi', delaySec: 3.6 },
      { kind: 'semi', delaySec: 6.2 },
    ],
    completionBonus: 37500,
    recommendedDeck: 'concrete',
    defaultStations: 8,
  },
  {
    id: 'quarry',
    index: 9,
    title: 'Quarry Mega Haul',
    client: 'Apex Aggregates',
    siteSummary: '24 m industrial pit · 2 riverbed pier pads',
    spacingLabel: 'Simultaneous Crane',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'dump-truck', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.5 },
      { kind: 'crane', delaySec: 3.2 },
    ],
    completionBonus: 40000,
    recommendedDeck: 'concrete',
    defaultStations: 8,
  },
  {
    id: 'sandbox',
    index: 10,
    title: 'Grand Engineering Finale',
    client: 'National DOT Commission',
    siteSummary: '28 m flagship span · 3 riverbed pier pads',
    spacingLabel: 'Full Heavy Fleet',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'fire-truck', delaySec: 0 },
      { kind: 'dump-truck', delaySec: 1.4 },
      { kind: 'mixer', delaySec: 2.8 },
      { kind: 'semi', delaySec: 4.4 },
      { kind: 'crane', delaySec: 6.4 },
    ],
    completionBonus: 50500,
    recommendedDeck: 'concrete',
    defaultStations: 8,
  },
];

export function getContractById(id: string): CareerContract {
  return CAREER_CONTRACTS.find((c) => c.id === id) ?? CAREER_CONTRACTS[0];
}

export function getContractTolls(contract: CareerContract): number {
  return contract.convoy.reduce((sum, entry) => sum + VEHICLE_SPECS[entry.kind].toll, 0);
}

export function getContractPayout(contract: CareerContract): number {
  return getContractTolls(contract) + contract.completionBonus;
}

export function getNextContract(id: string): CareerContract | null {
  const idx = CAREER_CONTRACTS.findIndex((c) => c.id === id);
  if (idx === -1 || idx >= CAREER_CONTRACTS.length - 1) return null;
  return CAREER_CONTRACTS[idx + 1];
}

export function getSimultaneousMultiplier(onBridgeCount: number): number {
  if (onBridgeCount >= 3) return 2.0;
  if (onBridgeCount === 2) return 1.5;
  return 1.0;
}

export function calcMainCollapseFee(buildCost: number): number {
  return Math.max(250, Math.round(buildCost * CLEANUP_FEE_RATE));
}

export function calcBonusMaintenanceBill(buildCost: number): number {
  return Math.max(600, Math.round(buildCost * BONUS_MAINTENANCE_RATE));
}

export function getShopItem(id: CareerShopItemId): CareerShopItem | undefined {
  return CAREER_SHOP_ITEMS.find((it) => it.id === id);
}

export function getMemberMaterialShopId(id: MemberMaterialId): CareerShopItemId | null {
  if (id === 'steel') return 'mat:steel';
  if (id === 'cable') return 'mat:cable';
  return null;
}

export function getDeckMaterialShopId(id: DeckMaterialId): CareerShopItemId | null {
  if (id === 'steel') return 'deck:steel';
  return null;
}

export function getTemplateShopId(id: TemplateId): CareerShopItemId | null {
  switch (id) {
    case 'pratt':
    case 'howe':
    case 'arch':
    case 'tied-arch':
    case 'cable-stayed':
    case 'suspension':
      return `tpl:${id}`;
    default:
      return null;
  }
}

export function isMemberMaterialUnlocked(state: CareerState, id: MemberMaterialId): boolean {
  const shopId = getMemberMaterialShopId(id);
  return shopId === null || state.unlockedIds.includes(shopId);
}

export function isDeckMaterialUnlocked(state: CareerState, id: DeckMaterialId): boolean {
  const shopId = getDeckMaterialShopId(id);
  return shopId === null || state.unlockedIds.includes(shopId);
}

export function isTemplateUnlocked(state: CareerState, id: TemplateId): boolean {
  const shopId = getTemplateShopId(id);
  return shopId === null || state.unlockedIds.includes(shopId);
}

export function isContractUnlocked(state: CareerState, contractId: string): boolean {
  const idx = CAREER_CONTRACTS.findIndex((c) => c.id === contractId);
  if (idx <= 0) return true;
  if (state.completedContractIds.includes(contractId)) return true;
  const prevId = CAREER_CONTRACTS[idx - 1].id;
  return state.completedContractIds.includes(prevId);
}

export function canAffordAnyUnlock(state: CareerState): boolean {
  return CAREER_SHOP_ITEMS.some(
    (item) => !state.unlockedIds.includes(item.id) && state.cash >= item.price
  );
}

export function createInitialCareerState(): CareerState {
  return {
    cash: STARTING_CASH,
    debt: 0,
    unlockedIds: [],
    completedContractIds: [],
    bestProfitByContract: {},
    totalEarned: 0,
    totalMaintenancePaid: 0,
    totalBridgesCollapsed: 0,
    activeContractId: CAREER_CONTRACTS[0].id,
    careerSeed: Math.floor(Math.random() * 0xffffffff) >>> 0,
  };
}

export function loadCareerState(): CareerState {
  try {
    if (typeof localStorage === 'undefined') return createInitialCareerState();
    const raw = localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return createInitialCareerState();
    const parsed = JSON.parse(raw) as Partial<CareerState>;
    const base = createInitialCareerState();
    return {
      cash: typeof parsed.cash === 'number' && Number.isFinite(parsed.cash) ? parsed.cash : base.cash,
      debt: typeof parsed.debt === 'number' && Number.isFinite(parsed.debt) ? parsed.debt : 0,
      unlockedIds: Array.isArray(parsed.unlockedIds) ? parsed.unlockedIds : [],
      completedContractIds: Array.isArray(parsed.completedContractIds)
        ? parsed.completedContractIds
        : [],
      bestProfitByContract:
        parsed.bestProfitByContract && typeof parsed.bestProfitByContract === 'object'
          ? parsed.bestProfitByContract
          : {},
      totalEarned: typeof parsed.totalEarned === 'number' ? parsed.totalEarned : 0,
      totalMaintenancePaid:
        typeof parsed.totalMaintenancePaid === 'number' ? parsed.totalMaintenancePaid : 0,
      totalBridgesCollapsed:
        typeof parsed.totalBridgesCollapsed === 'number' ? parsed.totalBridgesCollapsed : 0,
      activeContractId:
        typeof parsed.activeContractId === 'string' &&
        CAREER_CONTRACTS.some((c) => c.id === parsed.activeContractId)
          ? parsed.activeContractId
          : base.activeContractId,
      careerSeed:
        typeof parsed.careerSeed === 'number' && Number.isFinite(parsed.careerSeed)
          ? parsed.careerSeed >>> 0
          : base.careerSeed,
    };
  } catch {
    return createInitialCareerState();
  }
}

export function saveCareerState(state: CareerState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function resetCareerState(): CareerState {
  const fresh = createInitialCareerState();
  saveCareerState(fresh);
  return fresh;
}

export function purchaseShopItem(
  state: CareerState,
  itemId: CareerShopItemId
): { state: CareerState; ok: boolean; reason?: string } {
  if (state.unlockedIds.includes(itemId)) {
    return { state, ok: false, reason: 'Already unlocked' };
  }
  const item = getShopItem(itemId);
  if (!item) return { state, ok: false, reason: 'Unknown item' };
  if (state.cash < item.price) {
    return { state, ok: false, reason: 'Insufficient funds' };
  }
  return {
    ok: true,
    state: {
      ...state,
      cash: state.cash - item.price,
      unlockedIds: [...state.unlockedIds, itemId],
    },
  };
}

export function settleMainContractPass(
  state: CareerState,
  contractId: string,
  buildCost: number
): { state: CareerState; payout: number; netProfit: number } {
  const contract = getContractById(contractId);
  const payout = getContractPayout(contract);
  const netProfit = payout - Math.round(buildCost);
  const prevBest = state.bestProfitByContract[contractId];
  const bestProfitByContract = {
    ...state.bestProfitByContract,
    [contractId]: prevBest === undefined ? netProfit : Math.max(prevBest, netProfit),
  };
  const completedContractIds = state.completedContractIds.includes(contractId)
    ? state.completedContractIds
    : [...state.completedContractIds, contractId];

  return {
    payout,
    netProfit,
    state: {
      ...state,
      cash: state.cash + netProfit,
      totalEarned: state.totalEarned + Math.max(0, netProfit),
      completedContractIds,
      bestProfitByContract,
    },
  };
}

export function settleMainContractCollapse(
  state: CareerState,
  buildCost: number
): { state: CareerState; cleanupFee: number } {
  const cleanupFee = calcMainCollapseFee(buildCost);
  return {
    cleanupFee,
    state: {
      ...state,
      cash: state.cash - cleanupFee,
      totalMaintenancePaid: state.totalMaintenancePaid + cleanupFee,
      totalBridgesCollapsed: state.totalBridgesCollapsed + 1,
    },
  };
}

export function settleBonusCashOut(
  state: CareerState,
  contractId: string,
  baseNetProfit: number,
  bonusPot: number
): { state: CareerState; totalProfit: number } {
  const roundedBonus = Math.max(0, Math.round(bonusPot));
  const totalProfit = baseNetProfit + roundedBonus;
  const prevBest = state.bestProfitByContract[contractId];
  const bestProfitByContract = {
    ...state.bestProfitByContract,
    [contractId]: prevBest === undefined ? totalProfit : Math.max(prevBest, totalProfit),
  };
  return {
    totalProfit,
    state: {
      ...state,
      cash: state.cash + roundedBonus,
      totalEarned: state.totalEarned + roundedBonus,
      bestProfitByContract,
    },
  };
}

export function settleBonusCollapse(
  state: CareerState,
  buildCost: number,
  forfeitedBonus: number
): { state: CareerState; maintenanceBill: number; forfeitedBonus: number } {
  const maintenanceBill = calcBonusMaintenanceBill(buildCost);
  const roundedForfeit = Math.max(0, Math.round(forfeitedBonus));
  return {
    maintenanceBill,
    forfeitedBonus: roundedForfeit,
    state: {
      ...state,
      cash: state.cash - maintenanceBill,
      totalMaintenancePaid: state.totalMaintenancePaid + maintenanceBill,
      totalBridgesCollapsed: state.totalBridgesCollapsed + 1,
    },
  };
}

export function takeEmergencyLoan(state: CareerState): CareerState {
  return {
    ...state,
    cash: state.cash + EMERGENCY_LOAN_AMOUNT,
    debt: state.debt + EMERGENCY_LOAN_AMOUNT,
  };
}

export function summarizeFleet(convoy: ConvoyEntry[]): { kind: VehicleKind; count: number }[] {
  const counts = new Map<VehicleKind, number>();
  for (const entry of convoy) {
    counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([kind, count]) => ({ kind, count }));
}

export const BONUS_TOLL_SCALE = 0.45;
export const BONUS_CONVOY_TIERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export type BonusUsageByTier = Record<number, VehicleKind[]>;

export function createEmptyBonusUsage(): BonusUsageByTier {
  return { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [], 8: [], 9: [] };
}

export function getConvoySizeMultiplier(tier: number): number {
  return 1 + Math.max(0, tier - 1) * 0.25;
}

export function getBonusVehicleToll(kind: VehicleKind, tier: number): number {
  return Math.round(VEHICLE_SPECS[kind].toll * BONUS_TOLL_SCALE * getConvoySizeMultiplier(tier));
}

export function isVehicleUsedInTier(
  usage: BonusUsageByTier,
  tier: number,
  kind: VehicleKind
): boolean {
  return (usage[tier] ?? []).includes(kind);
}

export function getAvailableCountForTier(
  usage: BonusUsageByTier,
  tier: number,
  totalVehicles = 9
): number {
  return Math.max(0, totalVehicles - (usage[tier]?.length ?? 0));
}

export function isBonusTierPlayable(
  usage: BonusUsageByTier,
  tier: number,
  totalVehicles = 9
): boolean {
  return getAvailableCountForTier(usage, tier, totalVehicles) >= tier;
}

export function recordBonusConvoyUsage(
  usage: BonusUsageByTier,
  tier: number,
  kinds: VehicleKind[]
): BonusUsageByTier {
  const existing = usage[tier] ?? [];
  if (kinds.length !== tier) return usage;
  const seen = new Set<VehicleKind>(existing);
  for (const k of kinds) {
    if (seen.has(k)) return usage;
    seen.add(k);
  }
  return {
    ...usage,
    [tier]: [...existing, ...kinds],
  };
}

export function calcBonusConvoyReward(kinds: VehicleKind[], tier: number): number {
  return kinds.reduce((sum, k) => sum + getBonusVehicleToll(k, tier), 0);
}

export function markLighterSoloVehiclesCleared(
  usage: BonusUsageByTier,
  crossedKind: VehicleKind
): BonusUsageByTier {
  const crossedMass = VEHICLE_SPECS[crossedKind].mass;
  const existing = new Set<VehicleKind>(usage[1] ?? []);
  let changed = false;
  for (const spec of VEHICLE_LIST) {
    if (spec.mass <= crossedMass && !existing.has(spec.kind)) {
      existing.add(spec.kind);
      changed = true;
    }
  }
  if (!changed) return usage;
  return { ...usage, 1: Array.from(existing) };
}

export function createInitialBonusUsageForContract(contract: CareerContract): BonusUsageByTier {
  let usage = createEmptyBonusUsage();
  for (const entry of contract.convoy) {
    usage = markLighterSoloVehiclesCleared(usage, entry.kind);
  }
  return usage;
}

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a deterministic, tier-balanced procedural variation of a contract
 * (span, depth, water level, anchor offsets, and fleet rhythm) without mutating
 * base CAREER_CONTRACTS or BRIDGE_LEVELS.
 */
export function resolveProceduralContract(
  contractId: string,
  seed: number
): { contract: CareerContract; levelOverride: Partial<BridgeLevel> } {
  const baseContract = getContractById(contractId);
  const baseLevel = getLevelById(contractId);
  const rng = mulberry32(((seed >>> 0) ^ hashString(contractId)) >>> 0);

  // Span ±2 m (even integer, clamped [16, 32])
  const spanDelta = (Math.floor(rng() * 3) - 1) * 2;
  const span = Math.max(16, Math.min(32, baseLevel.span + spanDelta));
  const halfSpan = span * 0.5;
  const oldHalfSpan = baseLevel.span * 0.5;

  // Canyon depth ±0.6 m, proportional water line
  const depthDelta = (rng() * 2 - 1) * 0.6;
  const canyonDepth = Math.round(Math.max(4.6, Math.min(9.5, baseLevel.canyonDepth + depthDelta)) * 10) / 10;
  const waterY = Math.round(Math.min(-3.2, -canyonDepth + 1.4) * 10) / 10;

  // Rebuild cliff anchors to fit new halfSpan & place riverbed pier pads at exact symmetric fractions (1/2, 1/3 & 2/3, 1/4–1/2–3/4…)
  const origPiers = baseLevel.anchors.filter((a) => a.kind === 'riverbed');
  const pierCount = origPiers.length;
  let pierIdx = 0;
  const anchors = baseLevel.anchors.map((a) => {
    if (a.kind === 'cliff') {
      const sign = a.x < 0 ? -1 : 1;
      const inland = Math.abs(a.x) - oldHalfSpan;
      const newX = Math.round(sign * (halfSpan + inland) * 2) / 2;
      const ratio = a.y < -0.5 ? Math.max(0.35, Math.min(0.95, Math.abs(a.y) / baseLevel.canyonDepth)) : 0;
      const newY = a.y < -0.5 ? Math.round(-canyonDepth * ratio * 10) / 10 : a.y;
      return { ...a, x: newX, y: newY };
    }
    const u = (pierIdx + 1) / (pierCount + 1) - 0.5;
    pierIdx++;
    const newX = Math.abs(u) < 1e-9 ? 0 : Math.round(u * span * 100) / 100;
    return { ...a, x: newX, y: Math.round((-canyonDepth + 0.9) * 10) / 10 };
  });

  // Vary fleet picks within the contract's weight tier while keeping peak mass class
  const maxBaseMass = Math.max(...baseContract.convoy.map((c) => VEHICLE_SPECS[c.kind].mass));
  const tierPool = VEHICLE_LIST.filter((v) => v.mass <= maxBaseMass).map((v) => v.kind);
  const peakKind = baseContract.convoy.reduce((best, c) =>
    VEHICLE_SPECS[c.kind].mass > VEHICLE_SPECS[best].mass ? c.kind : best
  , baseContract.convoy[0].kind);

  const convoy: ConvoyEntry[] = baseContract.convoy.map((entry, idx) => {
    const isPeakSlot = entry.kind === peakKind && idx === baseContract.convoy.length - 1;
    let kind: VehicleKind = entry.kind;
    if (!isPeakSlot && tierPool.length > 1 && rng() < 0.45) {
      kind = tierPool[Math.floor(rng() * tierPool.length)];
    }
    const delaySec =
      idx === 0
        ? 0
        : Math.round(Math.max(1.2, entry.delaySec + (rng() * 2 - 1) * 0.35) * 10) / 10;
    return { kind, delaySec };
  });

  const pierText =
    origPiers.length === 0
      ? 'NO river piers'
      : origPiers.length === 1
      ? '1 pier pad'
      : `${origPiers.length} pier pads`;
  const siteSummary = `${span} m span · ${pierText}`;

  return {
    contract: {
      ...baseContract,
      siteSummary,
      convoy,
    },
    levelOverride: {
      span,
      canyonDepth,
      waterY,
      anchors,
    },
  };
}

export interface ConvoyGroupSummary {
  vehicles: VehicleKind[];
  totalKg: number;
}

export interface OptimalPartitionResult {
  tier: number;
  groups: ConvoyGroupSummary[];
  peakKg: number;
  spreadKg: number;
}

export interface ScoredConvoyGroup {
  vehicles: VehicleKind[];
  totalKg: number;
  reward: number;
}

export interface MaxScorePackingResult {
  tier: number;
  maxCapKg: number;
  groups: ScoredConvoyGroup[];
  totalReward: number;
  peakKg: number;
}

export interface FullTierPotential {
  groups: ScoredConvoyGroup[];
  peakKg: number;
  deltaOverCapKg: number;
  totalReward: number;
  extraReward: number;
}

export interface TierCoachingReport {
  tier: number;
  tierLabel: string;
  capKg: number;
  userGroups: ScoredConvoyGroup[];
  userReward: number;
  optimalGroups: ScoredConvoyGroup[];
  optimalReward: number;
  missedReward: number;
  fullTierPotential: FullTierPotential | null;
  message: string;
}

export function getTierGroupLabel(tier: number): string {
  if (tier === 2) return 'Pairs';
  if (tier === 3) return 'Triplets';
  if (tier === 4) return 'Quads';
  return `${tier}-Convoys`;
}

function summarizeGroup(kinds: VehicleKind[]): ConvoyGroupSummary {
  const sorted = [...kinds].sort((a, b) => VEHICLE_SPECS[b].mass - VEHICLE_SPECS[a].mass);
  const totalKg = sorted.reduce((sum, k) => sum + VEHICLE_SPECS[k].mass, 0);
  return { vehicles: sorted, totalKg };
}

/**
 * Computes the exact minimax-peak (tie-break: min spread) partition of a vehicle pool
 * into equal-sized convoy groups of size `tier` (2, 3, or 4).
 */
export function computeOptimalConvoyPartition(
  tier: number,
  vehiclePool?: VehicleKind[]
): OptimalPartitionResult | null {
  if (tier < 2 || tier > 4) return null;
  const source: VehicleKind[] =
    vehiclePool && vehiclePool.length >= tier * 2
      ? vehiclePool.slice(0, Math.floor(vehiclePool.length / tier) * tier)
      : VEHICLE_LIST.slice(0, Math.floor(VEHICLE_LIST.length / tier) * tier).map((v) => v.kind);
  const groupCount = Math.floor(source.length / tier);
  if (groupCount < 2) return null;

  const n = groupCount * tier;
  const items = source.slice(0, n);
  const weights = items.map((k) => VEHICLE_SPECS[k].mass);
  const used = new Array<boolean>(n).fill(false);
  const currentGroups: number[][] = [];
  let bestGroups: number[][] = [];
  let bestPeak = Infinity;
  let bestSpread = Infinity;

  const pickGroupMembers = (
    groupIdx: number,
    memberIdx: number,
    startIdx: number,
    group: number[]
  ): void => {
    if (memberIdx === tier) {
      currentGroups.push(group.slice());
      if (groupIdx + 1 === groupCount) {
        let peak = -Infinity;
        let minW = Infinity;
        for (const g of currentGroups) {
          let sum = 0;
          for (const idx of g) sum += weights[idx];
          if (sum > peak) peak = sum;
          if (sum < minW) minW = sum;
        }
        const spread = peak - minW;
        if (peak < bestPeak || (peak === bestPeak && spread < bestSpread)) {
          bestPeak = peak;
          bestSpread = spread;
          bestGroups = currentGroups.map((g) => g.slice());
        }
      } else {
        // Canonical ordering: next group must start with the first unused item
        let firstUnused = 0;
        while (firstUnused < n && used[firstUnused]) firstUnused++;
        used[firstUnused] = true;
        pickGroupMembers(groupIdx + 1, 1, firstUnused + 1, [firstUnused]);
        used[firstUnused] = false;
      }
      currentGroups.pop();
      return;
    }

    for (let i = startIdx; i < n; i++) {
      if (used[i]) continue;
      used[i] = true;
      group.push(i);
      pickGroupMembers(groupIdx, memberIdx + 1, i + 1, group);
      group.pop();
      used[i] = false;
    }
  };

  used[0] = true;
  pickGroupMembers(0, 1, 1, [0]);
  used[0] = false;

  const groups = bestGroups
    .map((g) => summarizeGroup(g.map((idx) => items[idx])))
    .sort((a, b) => b.totalKg - a.totalKg);

  return {
    tier,
    groups,
    peakKg: bestPeak,
    spreadKg: bestSpread,
  };
}

function formatTonsShort(kg: number): string {
  const t = Math.round(kg / 100) / 10;
  return `${t % 1 === 0 ? t.toFixed(0) : t.toFixed(1)} t`;
}

export function getNextLightestConvoyKg(
  tier: number,
  usedKinds: VehicleKind[]
): number | null {
  if (tier < 2) return null;
  const used = new Set<VehicleKind>(usedKinds);
  const remaining = VEHICLE_LIST.filter((v) => !used.has(v.kind));
  if (remaining.length < tier) return null;
  return remaining.slice(0, tier).reduce((s, v) => s + v.mass, 0);
}

/**
 * Computes the exact maximum-earnings set of disjoint `tier`-vehicle convoys
 * whose individual total weights all stay within `maxCapKg`.
 */
export function computeMaxScorePacking(
  tier: number,
  maxCapKg: number
): MaxScorePackingResult {
  const n = VEHICLE_LIST.length;
  if (tier < 2 || tier > n || maxCapKg <= 0) {
    return { tier, maxCapKg, groups: [], totalReward: 0, peakKg: 0 };
  }

  interface Candidate {
    mask: number;
    firstIdx: number;
    vehicles: VehicleKind[];
    totalKg: number;
    reward: number;
  }

  const candidates: Candidate[] = [];
  const chosen: number[] = [];

  const gen = (start: number, mask: number, mass: number) => {
    if (chosen.length === tier) {
      if (mass <= maxCapKg) {
        const kinds = chosen.map((idx) => VEHICLE_LIST[idx].kind);
        const summary = summarizeGroup(kinds);
        candidates.push({
          mask,
          firstIdx: chosen[0],
          vehicles: summary.vehicles,
          totalKg: summary.totalKg,
          reward: calcBonusConvoyReward(kinds, tier),
        });
      }
      return;
    }
    for (let i = start; i <= n - (tier - chosen.length); i++) {
      const nextMass = mass + VEHICLE_LIST[i].mass;
      if (nextMass > maxCapKg) continue;
      chosen.push(i);
      gen(i + 1, mask | (1 << i), nextMass);
      chosen.pop();
    }
  };
  gen(0, 0, 0);

  if (candidates.length === 0) {
    return { tier, maxCapKg, groups: [], totalReward: 0, peakKg: 0 };
  }

  // Group candidates by reward descending (canonical DFS over disjoint subsets)
  let bestReward = 0;
  let bestPeak = Infinity;
  let bestMass = Infinity;
  let bestPick: Candidate[] = [];
  const cur: Candidate[] = [];

  const search = (idx: number, usedMask: number, rewardSum: number, peak: number, massSum: number) => {
    if (
      rewardSum > bestReward ||
      (rewardSum === bestReward && peak < bestPeak) ||
      (rewardSum === bestReward && peak === bestPeak && massSum < bestMass)
    ) {
      bestReward = rewardSum;
      bestPeak = peak;
      bestMass = massSum;
      bestPick = cur.slice();
    }
    for (let i = idx; i < candidates.length; i++) {
      const c = candidates[i];
      if ((usedMask & c.mask) !== 0) continue;
      cur.push(c);
      search(
        i + 1,
        usedMask | c.mask,
        rewardSum + c.reward,
        Math.max(peak, c.totalKg),
        massSum + c.totalKg
      );
      cur.pop();
    }
  };
  search(0, 0, 0, 0, 0);

  const groups: ScoredConvoyGroup[] = bestPick
    .map((c) => ({ vehicles: c.vehicles, totalKg: c.totalKg, reward: c.reward }))
    .sort((a, b) => b.reward - a.reward || b.totalKg - a.totalKg);

  return {
    tier,
    maxCapKg,
    groups,
    totalReward: bestReward,
    peakKg: bestPeak === Infinity ? 0 : bestPeak,
  };
}

/**
 * Finds the minimum-peak balanced partition using all `floor(9 / tier)` groups
 * of a multi-group tier (2×, 3×, 4×) that earns more than `currentBestReward`.
 * Helps players see how much bridge capacity & earnings they were short of fitting
 * the full tier.
 */
export function computeFullTierPotential(
  tier: number,
  capKg: number,
  currentBestReward: number
): FullTierPotential | null {
  const fullGroupCount = Math.floor(VEHICLE_LIST.length / tier);
  if (tier < 2 || fullGroupCount < 2) return null;

  const k = fullGroupCount * tier;
  const subsets: VehicleKind[][] = [];
  const chosen: VehicleKind[] = [];

  const buildSubsets = (startIdx: number) => {
    if (chosen.length === k) {
      subsets.push(chosen.slice());
      return;
    }
    for (let i = startIdx; i <= VEHICLE_LIST.length - (k - chosen.length); i++) {
      chosen.push(VEHICLE_LIST[i].kind);
      buildSubsets(i + 1);
      chosen.pop();
    }
  };
  buildSubsets(0);

  let bestPartition: OptimalPartitionResult | null = null;
  let bestReward = 0;

  for (const subset of subsets) {
    const totalReward = subset.reduce((s, kind) => s + getBonusVehicleToll(kind, tier), 0);
    if (totalReward <= currentBestReward) continue;

    const partition = computeOptimalConvoyPartition(tier, subset);
    if (!partition || partition.peakKg <= capKg) continue;

    if (
      !bestPartition ||
      partition.peakKg < bestPartition.peakKg ||
      (partition.peakKg === bestPartition.peakKg && totalReward > bestReward) ||
      (partition.peakKg === bestPartition.peakKg &&
        totalReward === bestReward &&
        partition.spreadKg < bestPartition.spreadKg)
    ) {
      bestPartition = partition;
      bestReward = totalReward;
    }
  }

  if (!bestPartition) return null;

  const groups: ScoredConvoyGroup[] = bestPartition.groups
    .map((g) => ({
      vehicles: g.vehicles,
      totalKg: g.totalKg,
      reward: calcBonusConvoyReward(g.vehicles, tier),
    }))
    .sort((a, b) => b.reward - a.reward || b.totalKg - a.totalKg);

  return {
    groups,
    peakKg: bestPartition.peakKg,
    deltaOverCapKg: bestPartition.peakKg - capKg,
    totalReward: bestReward,
    extraReward: bestReward - currentBestReward,
  };
}

/**
 * Generates score-maximizing post-round coaching comparing the player's choices
 * against the highest-earning disjoint convoy plan within their proven Max Passed limit.
 */
export function buildBonusRoundCoaching(
  historyByTier: Record<number, VehicleKind[][]>,
  maxPassedKg: number,
  collapsedTier?: number
): TierCoachingReport[] {
  const capKg = Math.max(0, Math.round(maxPassedKg));
  const reports: TierCoachingReport[] = [];

  const playedTiers = Object.keys(historyByTier)
    .map(Number)
    .filter((t) => t >= 2 && (historyByTier[t]?.length ?? 0) > 0)
    .sort((a, b) => a - b);

  for (const tier of playedTiers) {
    const rawGroups = historyByTier[tier] ?? [];
    const userGroups: ScoredConvoyGroup[] = rawGroups.map((kinds) => {
      const s = summarizeGroup(kinds);
      return {
        vehicles: s.vehicles,
        totalKg: s.totalKg,
        reward: calcBonusConvoyReward(kinds, tier),
      };
    });

    const isCollapsedTier = collapsedTier === tier;
    const passedUserGroups = isCollapsedTier ? userGroups.slice(0, -1) : userGroups;
    const userReward = passedUserGroups.reduce((s, g) => s + g.reward, 0);
    const opt = computeMaxScorePacking(tier, capKg);
    const missedReward = Math.max(0, opt.totalReward - userReward);
    const fullGroupCount = Math.floor(VEHICLE_LIST.length / tier);
    const fullTierPotential =
      fullGroupCount >= 2 && opt.groups.length < fullGroupCount
        ? computeFullTierPotential(tier, capKg, Math.max(userReward, opt.totalReward))
        : null;
    const tierLabel = getTierGroupLabel(tier);
    const capText = formatTonsShort(capKg);

    let message: string;
    if (opt.groups.length === 0) {
      const lightestKg = VEHICLE_LIST.slice(0, tier).reduce((s, v) => s + v.mass, 0);
      message = `Even the lightest ${tier}× combo (${formatTonsShort(lightestKg)}) was above your proven ${capText} limit — stick to smaller convoys or reinforce the bridge.`;
    } else if (missedReward > 0 && opt.groups.length > passedUserGroups.length) {
      message = `You could have earned +$${missedReward.toLocaleString()} more in ${tier}× ${tierLabel} by pairing heavy trucks with light cars — fitting ${opt.groups.length} safe convoys (all ≤ ${capText}) instead of ${passedUserGroups.length}.`;
    } else if (missedReward > 0) {
      message = `You could have earned +$${missedReward.toLocaleString()} more in ${tier}× ${tierLabel} by packing higher-value vehicles closer to your proven ${capText} limit.`;
    } else {
      message = `Spot-on ${tier}× ${tierLabel}! You earned the maximum +$${userReward.toLocaleString()} possible within your proven ${capText} limit.`;
    }

    reports.push({
      tier,
      tierLabel,
      capKg,
      userGroups,
      userReward,
      optimalGroups: opt.groups,
      optimalReward: opt.totalReward,
      missedReward,
      fullTierPotential,
      message,
    });
  }

  // If the player cashed out without trying any multi-vehicle convoy, show what 2× Pairs could have earned
  if (playedTiers.length === 0 && !collapsedTier && capKg > 0) {
    const opt2 = computeMaxScorePacking(2, capKg);
    if (opt2.groups.length > 0 && opt2.totalReward > 0) {
      const fullTierPotential =
        opt2.groups.length < 4
          ? computeFullTierPotential(2, capKg, opt2.totalReward)
          : null;
      reports.push({
        tier: 2,
        tierLabel: 'Pairs',
        capKg,
        userGroups: [],
        userReward: 0,
        optimalGroups: opt2.groups,
        optimalReward: opt2.totalReward,
        missedReward: opt2.totalReward,
        fullTierPotential,
        message: `Before cashing out, you could have earned an extra +$${opt2.totalReward.toLocaleString()} in 2× Pairs — ${opt2.groups.length} safe convoys, all ≤ ${formatTonsShort(capKg)}.`,
      });
    }
  }

  return reports.sort((a, b) => b.missedReward - a.missedReward);
}
