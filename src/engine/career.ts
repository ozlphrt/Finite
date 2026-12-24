import { getLevelById } from './bridgeLevels';
import { VEHICLE_LIST, VEHICLE_SPECS } from './bridgeMaterials';
import type {
  BridgeLevel,
  BridgeSetupSnapshot,
  ClearanceZone,
  ConvoyEntry,
  DeckMaterialId,
  MemberMaterialId,
  TemplateId,
  VehicleKind,
} from './bridgeTypes';

export const CAREER_STORAGE_KEY = 'finite-career-v1';
export const BRIDGES_STORAGE_KEY = 'finite-bridges-v1';
export const SESSION_STORAGE_KEY = 'finite-session-v1';
const CAREER_COOKIE_KEY = 'finite_career_v1';
const IDB_DB_NAME = 'finite-career-db';
const IDB_STORE_NAME = 'kv';
export const STARTING_CASH = 4000;
export const CLEANUP_FEE_RATE = 0.12;
export const BONUS_MAINTENANCE_RATE = 0.50;
export const EMERGENCY_LOAN_AMOUNT = 3500;
export const EMERGENCY_LOAN_THRESHOLD = 1500;

export type GameMode = 'career' | 'sandbox';

export type CareerShopItemId =
  | 'mat:masonry'
  | 'mat:steel'
  | 'mat:corten'
  | 'mat:cable'
  | 'deck:composite'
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

export interface ContractSiteConfig {
  span: number;
  canyonDepth: number;
  waterY: number;
  pierCount: number; // 0, 1, 2, or 3 symmetric riverbed pads
}

export interface SiteConstraint {
  clearance: ClearanceZone;
  label: string;
  maxBudget?: number;
  hint: string;
  recommendedUnlock?: CareerShopItemId;
}

export interface CareerContract {
  id: string;
  levelId: string; // maps to a base BRIDGE_LEVELS entry
  index: number; // 1..30 for curated, 31+ for Endless
  chapter: string;
  title: string;
  client: string;
  siteSummary: string;
  spacingLabel: string;
  spacingKind: 'single' | 'close' | 'simultaneous';
  convoy: ConvoyEntry[];
  completionBonus: number;
  recommendedDeck: DeckMaterialId;
  defaultStations: number;
  siteConfig?: ContractSiteConfig;
  constraint?: SiteConstraint;
  isEndless?: boolean;
}

export const CURATED_CONTRACT_COUNT = 30;
export const ENDLESS_ID_PREFIX = 'endless-';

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
    id: 'mat:masonry',
    name: 'Cut Granite',
    category: 'material',
    price: 5500,
    description: 'Dressed stone blocks with massive compression power for cliff arches — avoid tension.',
    badge: 'Member',
    strength: 3,
    bestFor: '4.5× Comp Arch',
  },
  {
    id: 'mat:steel',
    name: 'A36 Carbon Steel',
    category: 'material',
    price: 9000,
    description: 'Heavy-duty metal beams — 3× stronger than wood for longer spans.',
    badge: 'Member',
    strength: 4,
    bestFor: '3× Wood Power',
  },
  {
    id: 'mat:cable',
    name: 'Braided Wire Rope',
    category: 'material',
    price: 15000,
    description: 'Long braided steel ropes that pull up the road from tall towers.',
    badge: 'Member',
    strength: 4,
    bestFor: '16 m Reach',
  },
  {
    id: 'mat:corten',
    name: 'HSS Corten Steel',
    category: 'material',
    price: 18000,
    description: 'Weathering high-strength alloy box girders that resist buckling on 9 m heavy struts.',
    badge: 'Member',
    strength: 5,
    bestFor: '1.5× Alloy Box',
  },
  {
    id: 'deck:composite',
    name: 'Composite Deck',
    category: 'deck',
    price: 12500,
    description: 'Concrete roadway bonded to steel plate girders — ideal bridge between RC and Steel.',
    badge: 'Deck',
    strength: 4,
    bestFor: 'RC + Steel Girder',
  },
  {
    id: 'deck:steel',
    name: 'Orthotropic Steel',
    category: 'deck',
    price: 20000,
    description: 'Armored steel roadway built to carry 26–34 t semis and cranes.',
    badge: 'Deck',
    strength: 5,
    bestFor: '34 t Trucks',
  },
];

export const CAREER_CONTRACTS: CareerContract[] = [
  // Ch. 1 — Rural Crossings (1–5)
  {
    id: 'creek',
    levelId: 'creek',
    index: 1,
    chapter: 'Rural Crossings',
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
    constraint: {
      clearance: 'none',
      label: 'Tight Municipal Cap',
      maxBudget: 3800,
      hint: 'Timber deck + center concrete pier fits cleanly under cap.',
    },
  },
  {
    id: 'river',
    levelId: 'river',
    index: 2,
    chapter: 'Rural Crossings',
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
    constraint: {
      clearance: 'none',
      label: 'County Cost Cap',
      maxBudget: 5800,
      hint: 'Pair economical timber trussing or a center pier to carry the bus.',
    },
  },
  {
    id: 'emergency',
    levelId: 'emergency',
    index: 3,
    chapter: 'Rural Crossings',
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
    constraint: {
      clearance: 'none',
      label: 'Dual-Pier Corridor',
      maxBudget: 8600,
      hint: 'Upgrade to concrete deck across dual piers for fire-truck axles.',
    },
  },
  {
    id: 'millstream',
    levelId: 'emergency',
    index: 4,
    chapter: 'Rural Crossings',
    title: 'Millstream Run',
    client: 'Cedar Ridge Council',
    siteSummary: '24 m valley stream · 2 pier pads',
    spacingLabel: 'Close Convoy',
    spacingKind: 'close',
    convoy: [
      { kind: 'pickup', delaySec: 0 },
      { kind: 'ambulance', delaySec: 1.8 },
      { kind: 'bus', delaySec: 3.8 },
      { kind: 'fire-truck', delaySec: 6.0 },
    ],
    completionBonus: 18200,
    recommendedDeck: 'concrete',
    defaultStations: 4,
    siteConfig: { span: 24, canyonDepth: 5.8, waterY: -4.2, pierCount: 2 },
    constraint: {
      clearance: 'under-only',
      label: 'Medevac Airspace',
      hint: 'Keep the sky clear above the deck — use piers or an under-deck truss.',
      recommendedUnlock: 'tpl:howe',
    },
  },
  {
    id: 'timber-pass',
    levelId: 'river',
    index: 5,
    chapter: 'Rural Crossings',
    title: 'Timberline Pass',
    client: 'Northwoods Forestry',
    siteSummary: '22 m crossing · NO river piers',
    spacingLabel: 'Close Convoy',
    spacingKind: 'close',
    convoy: [
      { kind: 'bus', delaySec: 0 },
      { kind: 'fire-truck', delaySec: 2.0 },
      { kind: 'bus', delaySec: 4.2 },
    ],
    completionBonus: 20800,
    recommendedDeck: 'concrete',
    defaultStations: 4,
    siteConfig: { span: 22, canyonDepth: 6.0, waterY: -4.4, pierCount: 0 },
    constraint: {
      clearance: 'above-only',
      label: 'Log Flume Channel',
      hint: 'Clear the river completely — build an overhead truss above the road.',
      recommendedUnlock: 'tpl:pratt',
    },
  },

  // Ch. 2 — Deep Gorges (6–10)
  {
    id: 'canyon',
    levelId: 'canyon',
    index: 6,
    chapter: 'Deep Gorges',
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
    constraint: {
      clearance: 'under-only',
      label: 'Scenic Gorge Airspace',
      hint: 'Preserve the canyon view above deck — brace into cliffs with an arch.',
      recommendedUnlock: 'tpl:arch',
    },
  },
  {
    id: 'gorge',
    levelId: 'gorge',
    index: 7,
    chapter: 'Deep Gorges',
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
    constraint: {
      clearance: 'none',
      label: 'Steel-Grade Gorge',
      maxBudget: 15500,
      hint: 'Timber struggles with back-to-back dump trucks — step up to steel struts.',
      recommendedUnlock: 'mat:steel',
    },
  },
  {
    id: 'redrock',
    levelId: 'gorge',
    index: 8,
    chapter: 'Deep Gorges',
    title: 'Redrock Span',
    client: 'Canyonlands Logistics',
    siteSummary: '26 m cliff gap · NO river piers',
    spacingLabel: 'Close Heavy',
    spacingKind: 'close',
    convoy: [
      { kind: 'bus', delaySec: 0 },
      { kind: 'fire-truck', delaySec: 1.8 },
      { kind: 'dump-truck', delaySec: 3.8 },
      { kind: 'dump-truck', delaySec: 6.0 },
    ],
    completionBonus: 28000,
    recommendedDeck: 'concrete',
    defaultStations: 6,
    siteConfig: { span: 26, canyonDepth: 7.8, waterY: -6.2, pierCount: 0 },
    constraint: {
      clearance: 'above-only',
      label: 'Whitewater Rapids',
      hint: 'Keep below the deck clear — an overhead bowstring arch shines here.',
      recommendedUnlock: 'tpl:tied-arch',
    },
  },
  {
    id: 'harbor',
    levelId: 'harbor',
    index: 9,
    chapter: 'Deep Gorges',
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
    completionBonus: 31500,
    recommendedDeck: 'concrete',
    defaultStations: 6,
    constraint: {
      clearance: 'above-only',
      label: 'Vessel Clearance',
      hint: 'Protect shipping draft below — suspend the road from an overhead arch.',
      recommendedUnlock: 'tpl:tied-arch',
    },
  },
  {
    id: 'basalt-rift',
    levelId: 'canyon',
    index: 10,
    chapter: 'Deep Gorges',
    title: 'Basalt Rift',
    client: 'Volcanic Quarry Group',
    siteSummary: '28 m basalt chasm · NO river piers',
    spacingLabel: 'Simultaneous Heavy',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'fire-truck', delaySec: 0 },
      { kind: 'dump-truck', delaySec: 1.6 },
      { kind: 'mixer', delaySec: 3.4 },
    ],
    completionBonus: 34500,
    recommendedDeck: 'concrete',
    defaultStations: 6,
    siteConfig: { span: 28, canyonDepth: 7.6, waterY: -6.0, pierCount: 0 },
    constraint: {
      clearance: 'under-only',
      label: 'Helipad Approach',
      hint: 'No overhead steel allowed — cut granite excels in arch compression.',
      recommendedUnlock: 'mat:masonry',
    },
  },

  // Ch. 3 — Industrial Freight (11–15)
  {
    id: 'freight',
    levelId: 'freight',
    index: 11,
    chapter: 'Industrial Freight',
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
    completionBonus: 36500,
    recommendedDeck: 'concrete',
    defaultStations: 8,
    constraint: {
      clearance: 'none',
      label: 'Freight Cost Cap',
      maxBudget: 19500,
      hint: 'Mix concrete piers underneath with steel trusses above to stay under cap.',
      recommendedUnlock: 'mat:steel',
    },
  },
  {
    id: 'foundry-run',
    levelId: 'quarry',
    index: 12,
    chapter: 'Industrial Freight',
    title: 'Foundry Crossing',
    client: 'Ironworks Transit',
    siteSummary: '26 m industrial canal · 2 pier pads',
    spacingLabel: 'Freight Platoon',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'bus', delaySec: 0 },
      { kind: 'dump-truck', delaySec: 1.6 },
      { kind: 'mixer', delaySec: 3.4 },
      { kind: 'semi', delaySec: 5.4 },
    ],
    completionBonus: 39500,
    recommendedDeck: 'concrete',
    defaultStations: 8,
    siteConfig: { span: 26, canyonDepth: 6.4, waterY: -4.8, pierCount: 2 },
    constraint: {
      clearance: 'under-only',
      label: 'Overhead Crane Way',
      hint: 'Gantry cranes swing above — composite deck boosts capacity under strict height.',
      recommendedUnlock: 'deck:composite',
    },
  },
  {
    id: 'iron-basin',
    levelId: 'harbor',
    index: 13,
    chapter: 'Industrial Freight',
    title: 'Iron Basin',
    client: 'Pacific Freight Line',
    siteSummary: '28 m freight channel · NO river piers',
    spacingLabel: 'Simultaneous Heavy',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'fire-truck', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.6 },
      { kind: 'semi', delaySec: 3.6 },
    ],
    completionBonus: 45000,
    recommendedDeck: 'steel',
    defaultStations: 8,
    siteConfig: { span: 28, canyonDepth: 6.8, waterY: -4.2, pierCount: 0 },
    constraint: {
      clearance: 'above-only',
      label: 'Barge Channel',
      hint: 'Unobstructed channel below — braided steel cables open long-span reach.',
      recommendedUnlock: 'mat:cable',
    },
  },
  {
    id: 'strait',
    levelId: 'strait',
    index: 14,
    chapter: 'Industrial Freight',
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
    completionBonus: 46500,
    recommendedDeck: 'concrete',
    defaultStations: 8,
    constraint: {
      clearance: 'none',
      label: 'Maritime Bond Cap',
      maxBudget: 26500,
      hint: 'Twin bank towers with fan stays carry 30 m efficiently under bond.',
      recommendedUnlock: 'tpl:cable-stayed',
    },
  },
  {
    id: 'rail-viaduct',
    levelId: 'quarry',
    index: 15,
    chapter: 'Industrial Freight',
    title: 'Rail Viaduct',
    client: 'Metro Freight Authority',
    siteSummary: '30 m heavy corridor · 2 pier pads',
    spacingLabel: 'Heavy Platoon',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'dump-truck', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.5 },
      { kind: 'mixer', delaySec: 3.2 },
      { kind: 'semi', delaySec: 5.0 },
    ],
    completionBonus: 51000,
    recommendedDeck: 'steel',
    defaultStations: 8,
    siteConfig: { span: 30, canyonDepth: 6.8, waterY: -5.0, pierCount: 2 },
    constraint: {
      clearance: 'under-only',
      label: 'Electrified Catenary',
      hint: 'Overhead power wires forbid high trusses — pair steel deck with under-bracing.',
      recommendedUnlock: 'deck:steel',
    },
  },

  // Ch. 4 — Heavy Cranes (16–20)
  {
    id: 'quarry',
    levelId: 'quarry',
    index: 16,
    chapter: 'Heavy Cranes',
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
    completionBonus: 56500,
    recommendedDeck: 'concrete',
    defaultStations: 8,
    constraint: {
      clearance: 'none',
      label: 'Quarry Cap · 34 t Crane',
      maxBudget: 25500,
      hint: 'A steel deck resists the 34 t mobile crane axles cleanly within budget.',
      recommendedUnlock: 'deck:steel',
    },
  },
  {
    id: 'copper-pit',
    levelId: 'freight',
    index: 17,
    chapter: 'Heavy Cranes',
    title: 'Copper Pit Haul',
    client: 'Redwood Minerals',
    siteSummary: '28 m open pit · 1 center pier pad',
    spacingLabel: 'Crane Convoy',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'fire-truck', delaySec: 0 },
      { kind: 'dump-truck', delaySec: 1.5 },
      { kind: 'mixer', delaySec: 3.2 },
      { kind: 'crane', delaySec: 5.2 },
    ],
    completionBonus: 60000,
    recommendedDeck: 'steel',
    defaultStations: 8,
    siteConfig: { span: 28, canyonDepth: 7.0, waterY: -5.2, pierCount: 1 },
    constraint: {
      clearance: 'under-only',
      label: 'Pit Haulage Clearance',
      hint: 'Keep overhead clearance open for draglines — rely on arch + pier below.',
      recommendedUnlock: 'tpl:arch',
    },
  },
  {
    id: 'shipyard',
    levelId: 'harbor',
    index: 18,
    chapter: 'Heavy Cranes',
    title: 'Shipyard Quay',
    client: 'Harbor Heavy Lift',
    siteSummary: '30 m drydock channel · NO river piers',
    spacingLabel: 'Simultaneous Crane',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'bus', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.5 },
      { kind: 'semi', delaySec: 3.2 },
      { kind: 'crane', delaySec: 5.2 },
    ],
    completionBonus: 64000,
    recommendedDeck: 'steel',
    defaultStations: 8,
    siteConfig: { span: 30, canyonDepth: 6.6, waterY: -4.0, pierCount: 0 },
    constraint: {
      clearance: 'above-only',
      label: 'Drydock Mast Clearance',
      hint: 'Zero water interference — lift heavy cranes cleanly with a cable-stayed span.',
      recommendedUnlock: 'tpl:cable-stayed',
    },
  },
  {
    id: 'glacier-gap',
    levelId: 'strait',
    index: 19,
    chapter: 'Heavy Cranes',
    title: 'Glacier Gap',
    client: 'Northern Hydro Board',
    siteSummary: '32 m glacial valley · 1 pier pad',
    spacingLabel: 'Simultaneous Heavy',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'dump-truck', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.5 },
      { kind: 'semi', delaySec: 3.2 },
      { kind: 'crane', delaySec: 5.2 },
    ],
    completionBonus: 68500,
    recommendedDeck: 'steel',
    defaultStations: 10,
    siteConfig: { span: 32, canyonDepth: 7.4, waterY: -5.2, pierCount: 1 },
    constraint: {
      clearance: 'none',
      label: 'Hydro Budget Cap',
      maxBudget: 32500,
      hint: 'High-tension steel cables trim dead weight across the 32 m glacial gap.',
      recommendedUnlock: 'mat:cable',
    },
  },
  {
    id: 'sandbox',
    levelId: 'sandbox',
    index: 20,
    chapter: 'Heavy Cranes',
    title: 'Grand Basin Crossing',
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
    completionBonus: 73000,
    recommendedDeck: 'concrete',
    defaultStations: 8,
    constraint: {
      clearance: 'under-only',
      label: 'National Air Corridor',
      hint: 'Keep airspace clear — combine 3 concrete piers with a steel deck & under-truss.',
      recommendedUnlock: 'deck:steel',
    },
  },

  // Ch. 5 — Long-Span Straits (21–25)
  {
    id: 'fjord',
    levelId: 'harbor',
    index: 21,
    chapter: 'Long-Span Straits',
    title: 'Emerald Fjord',
    client: 'Coastline Transit Corp.',
    siteSummary: '32 m coastal fjord · NO river piers',
    spacingLabel: 'Long-Span Heavy',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'mixer', delaySec: 0 },
      { kind: 'semi', delaySec: 1.8 },
      { kind: 'crane', delaySec: 3.8 },
    ],
    completionBonus: 82500,
    recommendedDeck: 'steel',
    defaultStations: 10,
    siteConfig: { span: 32, canyonDepth: 7.2, waterY: -4.2, pierCount: 0 },
    constraint: {
      clearance: 'above-only',
      label: 'Deep Fjord Shipping',
      hint: 'No piers in deep water — hang the steel roadway from suspension cables.',
      recommendedUnlock: 'tpl:suspension',
    },
  },
  {
    id: 'bay-arch',
    levelId: 'strait',
    index: 22,
    chapter: 'Long-Span Straits',
    title: 'Crescent Bay',
    client: 'Bayshore Authority',
    siteSummary: '34 m wide bay · 1 center pier pad',
    spacingLabel: 'Heavy Platoon',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'dump-truck', delaySec: 0 },
      { kind: 'semi', delaySec: 1.6 },
      { kind: 'semi', delaySec: 3.4 },
      { kind: 'crane', delaySec: 5.4 },
    ],
    completionBonus: 86500,
    recommendedDeck: 'steel',
    defaultStations: 10,
    siteConfig: { span: 34, canyonDepth: 7.6, waterY: -4.6, pierCount: 1 },
    constraint: {
      clearance: 'none',
      label: 'Bay Authority Cap',
      maxBudget: 36000,
      hint: 'Cable-stayed geometry keeps steel tonnage efficient across 34 m.',
      recommendedUnlock: 'tpl:cable-stayed',
    },
  },
  {
    id: 'wind-strait',
    levelId: 'canyon',
    index: 23,
    chapter: 'Long-Span Straits',
    title: 'Gale Strait',
    client: 'Offshore Wind Trust',
    siteSummary: '34 m open strait · NO river piers',
    spacingLabel: 'Simultaneous Crane',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'fire-truck', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.5 },
      { kind: 'semi', delaySec: 3.2 },
      { kind: 'crane', delaySec: 5.0 },
    ],
    completionBonus: 94500,
    recommendedDeck: 'steel',
    defaultStations: 10,
    siteConfig: { span: 34, canyonDepth: 7.8, waterY: -5.4, pierCount: 0 },
    constraint: {
      clearance: 'above-only',
      label: 'Offshore Vessel Lane',
      hint: 'Turbine barges need full under-deck clearance — build a suspension span.',
      recommendedUnlock: 'tpl:suspension',
    },
  },
  {
    id: 'titan-creek',
    levelId: 'quarry',
    index: 24,
    chapter: 'Long-Span Straits',
    title: 'Titan Gorge',
    client: 'Heavy Lift Syndicate',
    siteSummary: '36 m industrial span · 2 pier pads',
    spacingLabel: 'Twin Cranes',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'bus', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.5 },
      { kind: 'semi', delaySec: 3.2 },
      { kind: 'crane', delaySec: 5.0 },
      { kind: 'crane', delaySec: 7.0 },
    ],
    completionBonus: 97000,
    recommendedDeck: 'steel',
    defaultStations: 12,
    siteConfig: { span: 36, canyonDepth: 7.6, waterY: -5.4, pierCount: 2 },
    constraint: {
      clearance: 'under-only',
      label: 'Heavy Airlift Zone',
      hint: 'Twin cranes with open sky — Corten alloy box struts resist heavy buckling.',
      recommendedUnlock: 'mat:corten',
    },
  },
  {
    id: 'abyss-span',
    levelId: 'canyon',
    index: 25,
    chapter: 'Long-Span Straits',
    title: 'Abyss Crossing',
    client: 'Alpine Highway Commission',
    siteSummary: '36 m deep chasm · NO river piers',
    spacingLabel: 'Full Heavy Haul',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'dump-truck', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.5 },
      { kind: 'semi', delaySec: 3.2 },
      { kind: 'crane', delaySec: 5.0 },
      { kind: 'semi', delaySec: 7.0 },
    ],
    completionBonus: 105000,
    recommendedDeck: 'steel',
    defaultStations: 12,
    siteConfig: { span: 36, canyonDepth: 8.2, waterY: -6.2, pierCount: 0 },
    constraint: {
      clearance: 'none',
      label: 'Chasm Tender Cap',
      maxBudget: 42000,
      hint: 'Balance long catenary cables against budget across the 36 m chasm.',
      recommendedUnlock: 'tpl:suspension',
    },
  },

  // Ch. 6 — Master Engineering (26–30)
  {
    id: 'steel-delta',
    levelId: 'strait',
    index: 26,
    chapter: 'Master Engineering',
    title: 'Steel Delta',
    client: 'Delta Port Consortium',
    siteSummary: '36 m shipping delta · 1 pier pad',
    spacingLabel: 'Twin Cranes',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'fire-truck', delaySec: 0 },
      { kind: 'dump-truck', delaySec: 1.5 },
      { kind: 'mixer', delaySec: 3.0 },
      { kind: 'crane', delaySec: 4.8 },
      { kind: 'crane', delaySec: 6.8 },
    ],
    completionBonus: 113500,
    recommendedDeck: 'steel',
    defaultStations: 12,
    siteConfig: { span: 36, canyonDepth: 7.6, waterY: -4.8, pierCount: 1 },
    constraint: {
      clearance: 'none',
      label: 'Delta Cost Cap',
      maxBudget: 42000,
      hint: 'Twin cranes push every member — optimize material mix to stay under cap.',
    },
  },
  {
    id: 'obsidian-chasm',
    levelId: 'gorge',
    index: 27,
    chapter: 'Master Engineering',
    title: 'Obsidian Chasm',
    client: 'Summit Energy Group',
    siteSummary: '36 m volcanic rift · NO river piers',
    spacingLabel: 'Twin Cranes',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'mixer', delaySec: 0 },
      { kind: 'semi', delaySec: 1.6 },
      { kind: 'semi', delaySec: 3.2 },
      { kind: 'crane', delaySec: 5.0 },
      { kind: 'crane', delaySec: 7.0 },
    ],
    completionBonus: 118500,
    recommendedDeck: 'steel',
    defaultStations: 12,
    siteConfig: { span: 36, canyonDepth: 8.4, waterY: -6.4, pierCount: 0 },
    constraint: {
      clearance: 'under-only',
      label: 'Geothermal Flight Path',
      hint: 'Zero above-deck steel — reinforce the cliff arch with deep steel bracing.',
      recommendedUnlock: 'tpl:arch',
    },
  },
  {
    id: 'golden-channel',
    levelId: 'strait',
    index: 28,
    chapter: 'Master Engineering',
    title: 'Golden Channel',
    client: 'Trans-Bay Authority',
    siteSummary: '38 m flagship strait · NO river piers',
    spacingLabel: 'Twin Cranes',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'dump-truck', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.5 },
      { kind: 'semi', delaySec: 3.1 },
      { kind: 'crane', delaySec: 4.9 },
      { kind: 'crane', delaySec: 6.9 },
    ],
    completionBonus: 129500,
    recommendedDeck: 'steel',
    defaultStations: 12,
    siteConfig: { span: 38, canyonDepth: 8.0, waterY: -4.8, pierCount: 0 },
    constraint: {
      clearance: 'above-only',
      label: 'Golden Shipping Lane',
      hint: 'Deep-draft channel forbids piers — build an iconic 38 m suspension span.',
      recommendedUnlock: 'tpl:suspension',
    },
  },
  {
    id: 'leviathan-cut',
    levelId: 'canyon',
    index: 29,
    chapter: 'Master Engineering',
    title: 'Leviathan Cut',
    client: 'Continental Mega-Link',
    siteSummary: '38 m sheer canyon · NO river piers',
    spacingLabel: 'Mega Platoon',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'fire-truck', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.5 },
      { kind: 'semi', delaySec: 3.0 },
      { kind: 'semi', delaySec: 4.6 },
      { kind: 'crane', delaySec: 6.4 },
      { kind: 'crane', delaySec: 8.4 },
    ],
    completionBonus: 136500,
    recommendedDeck: 'steel',
    defaultStations: 12,
    siteConfig: { span: 38, canyonDepth: 8.6, waterY: -6.6, pierCount: 0 },
    constraint: {
      clearance: 'above-only',
      label: 'Mega-Channel + Cap',
      maxBudget: 50000,
      hint: 'Open channel below and strict tender cap — suspension cables under $50k.',
      recommendedUnlock: 'tpl:suspension',
    },
  },
  {
    id: 'apex-finale',
    levelId: 'sandbox',
    index: 30,
    chapter: 'Master Engineering',
    title: 'Apex Crossing',
    client: 'Global DOT Commission',
    siteSummary: '38 m grand finale · 2 pier pads',
    spacingLabel: 'Master Fleet',
    spacingKind: 'simultaneous',
    convoy: [
      { kind: 'dump-truck', delaySec: 0 },
      { kind: 'mixer', delaySec: 1.4 },
      { kind: 'mixer', delaySec: 2.9 },
      { kind: 'semi', delaySec: 4.5 },
      { kind: 'crane', delaySec: 6.2 },
      { kind: 'crane', delaySec: 8.1 },
    ],
    completionBonus: 148000,
    recommendedDeck: 'steel',
    defaultStations: 12,
    siteConfig: { span: 38, canyonDepth: 8.2, waterY: -5.4, pierCount: 2 },
    constraint: {
      clearance: 'none',
      label: 'Master DOT Tender',
      maxBudget: 52000,
      hint: 'Full heavy fleet across 38 m — use every tool in your firm under $52k.',
    },
  },
];

export function isEndlessContractId(id: string): boolean {
  return parseEndlessIndex(id) !== null;
}

export function parseEndlessIndex(id: string): number | null {
  if (!id.startsWith(ENDLESS_ID_PREFIX)) return null;
  const num = Number(id.slice(ENDLESS_ID_PREFIX.length));
  if (!Number.isInteger(num) || num < CURATED_CONTRACT_COUNT + 1) return null;
  return num;
}

export function makeEndlessContractId(index: number): string {
  return `${ENDLESS_ID_PREFIX}${Math.max(CURATED_CONTRACT_COUNT + 1, Math.round(index))}`;
}

const ENDLESS_TITLES = [
  'Frontier Span',
  'Summit Gorge',
  'Harbor Gate',
  'Granite Cut',
  'Cascade Crossing',
  'Storm Strait',
  'Foundry Reach',
  'Iron Narrows',
  'Delta Link',
  'Glacier Cut',
];

const ENDLESS_CLIENTS = [
  'Global Freight Syndicate',
  'Regional Transit Board',
  'Alpine Energy Corp.',
  'Maritime Port Trust',
  'Apex Heavy Haul',
];

export function getEndlessContract(index: number, seed = 0): CareerContract {
  const safeIdx = Math.max(CURATED_CONTRACT_COUNT + 1, Math.round(index));
  const id = makeEndlessContractId(safeIdx);
  const rng = mulberry32(((seed >>> 0) ^ hashString(id)) >>> 0);

  const spans = [28, 30, 32, 34, 36, 38];
  const span = spans[Math.floor(rng() * spans.length)];
  const canyonDepth = Math.round((6.2 + rng() * 2.4) * 10) / 10;
  const waterY = Math.round(Math.min(-3.4, -canyonDepth + 1.5) * 10) / 10;
  const pierRoll = rng();
  const pierCount = pierRoll < 0.34 ? 0 : pierRoll < 0.68 ? 1 : pierRoll < 0.90 ? 2 : 3;
  const levelId =
    pierCount === 0
      ? safeIdx % 2 === 0
        ? 'harbor'
        : 'canyon'
      : pierCount === 1
      ? 'strait'
      : 'quarry';

  const heavyPool: VehicleKind[] = ['fire-truck', 'dump-truck', 'mixer', 'semi', 'crane'];
  const convoySize = Math.min(6, 4 + (safeIdx >= 35 ? 1 : 0) + (safeIdx >= 42 ? 1 : 0));
  const convoy: ConvoyEntry[] = [];
  let t = 0;
  for (let i = 0; i < convoySize; i++) {
    let kind: VehicleKind;
    if (i === convoySize - 1) {
      kind = 'crane';
    } else if (i === convoySize - 2 && safeIdx >= 33) {
      kind = rng() < 0.55 ? 'crane' : 'semi';
    } else {
      kind = heavyPool[Math.floor(rng() * heavyPool.length)];
    }
    convoy.push({ kind, delaySec: i === 0 ? 0 : Math.round(t * 10) / 10 });
    t += 1.3 + rng() * 0.5;
  }

  const pierText =
    pierCount === 0 ? 'NO river piers' : pierCount === 1 ? '1 pier pad' : `${pierCount} pier pads`;
  const titleBase = ENDLESS_TITLES[(safeIdx + Math.floor(rng() * ENDLESS_TITLES.length)) % ENDLESS_TITLES.length];
  const constraintRoll = rng();
  const baseCap = Math.round((span * 1350 + (pierCount === 0 ? 5500 : 1500)) / 100) * 100;
  const constraint: SiteConstraint =
    pierCount === 0 && constraintRoll < 0.65
      ? {
          clearance: 'above-only',
          label: 'Deep Shipping Lane',
          maxBudget: constraintRoll < 0.3 ? baseCap : undefined,
          hint: 'Clear channel below — build an overhead arch, cable-stayed, or suspension span.',
        }
      : constraintRoll < 0.55
      ? {
          clearance: 'under-only',
          label: 'Restricted Airspace',
          hint: 'Keep airspace above deck clear — use under-deck trusses, arches, or piers.',
        }
      : {
          clearance: 'none',
          label: 'Firm Tender Cap',
          maxBudget: baseCap,
          hint: `Deliver the heavy crossing within the $${baseCap.toLocaleString()} engineering cap.`,
        };

  return {
    id,
    levelId,
    index: safeIdx,
    chapter: 'Endless Firm ∞',
    title: `${titleBase} #${safeIdx}`,
    client: ENDLESS_CLIENTS[safeIdx % ENDLESS_CLIENTS.length],
    siteSummary: `${span} m span · ${pierText}`,
    spacingLabel: 'Endless Heavy',
    spacingKind: 'simultaneous',
    convoy,
    completionBonus: 162000 + (safeIdx - CURATED_CONTRACT_COUNT) * 8500,
    recommendedDeck: 'steel',
    defaultStations: span >= 34 ? 12 : 10,
    siteConfig: { span, canyonDepth, waterY, pierCount },
    constraint,
    isEndless: true,
  };
}

export function getHighestUnlockedEndlessIndex(state: CareerState): number | null {
  const finaleId = CAREER_CONTRACTS[CAREER_CONTRACTS.length - 1].id;
  if (!state.completedContractIds.includes(finaleId)) return null;
  let maxDone = CURATED_CONTRACT_COUNT;
  for (const id of state.completedContractIds) {
    const idx = parseEndlessIndex(id);
    if (idx !== null && idx > maxDone) maxDone = idx;
  }
  return maxDone + 1;
}

/**
 * Returns the highest unlocked milestone contract for "Continue" — either the
 * latest unlocked Endless contract (#31+) or the furthest unlocked curated level.
 */
export function getLatestMilestoneContractId(state: CareerState): string {
  const endlessIdx = getHighestUnlockedEndlessIndex(state);
  if (endlessIdx !== null) return makeEndlessContractId(endlessIdx);
  for (let i = CAREER_CONTRACTS.length - 1; i >= 0; i--) {
    const c = CAREER_CONTRACTS[i];
    if (isContractUnlocked(state, c.id)) return c.id;
  }
  return CAREER_CONTRACTS[0].id;
}

export function getContractById(id: string, seed = 0): CareerContract {
  const endlessIdx = parseEndlessIndex(id);
  if (endlessIdx !== null) return getEndlessContract(endlessIdx, seed);
  return CAREER_CONTRACTS.find((c) => c.id === id) ?? CAREER_CONTRACTS[0];
}

export function getContractTolls(contract: CareerContract): number {
  return contract.convoy.reduce((sum, entry) => sum + VEHICLE_SPECS[entry.kind].toll, 0);
}

export function getContractPayout(contract: CareerContract): number {
  return getContractTolls(contract) + contract.completionBonus;
}

export function getNextContract(id: string, seed = 0): CareerContract {
  const endlessIdx = parseEndlessIndex(id);
  if (endlessIdx !== null) return getEndlessContract(endlessIdx + 1, seed);
  const idx = CAREER_CONTRACTS.findIndex((c) => c.id === id);
  if (idx === -1) return CAREER_CONTRACTS[0];
  if (idx >= CAREER_CONTRACTS.length - 1) {
    return getEndlessContract(CAREER_CONTRACTS.length + 1, seed);
  }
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
  if (id === 'masonry') return 'mat:masonry';
  if (id === 'steel') return 'mat:steel';
  if (id === 'corten') return 'mat:corten';
  if (id === 'cable') return 'mat:cable';
  return null;
}

export function getDeckMaterialShopId(id: DeckMaterialId): CareerShopItemId | null {
  if (id === 'composite') return 'deck:composite';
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
  const endlessIdx = parseEndlessIndex(contractId);
  if (endlessIdx !== null) {
    if (state.completedContractIds.includes(contractId)) return true;
    if (endlessIdx === CURATED_CONTRACT_COUNT + 1) {
      return state.completedContractIds.includes(CAREER_CONTRACTS[CAREER_CONTRACTS.length - 1].id);
    }
    return state.completedContractIds.includes(makeEndlessContractId(endlessIdx - 1));
  }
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

export interface SavedBonusSession {
  contractId: string;
  baseNetProfit: number;
  bonusPot: number;
  bonusUsage: BonusUsageByTier;
  bonusTier: number;
  bonusHistoryByTier: Record<number, VehicleKind[][]>;
  maxPassedLoadKg: number;
  maxPassedByTierKg?: Record<number, number>;
}

export interface LocalSessionState {
  muted: boolean;
  gameMode: GameMode;
  activeBonus: SavedBonusSession | null;
}

export interface FullSaveBundle {
  schemaVersion: 1;
  exportedAt: string;
  career: CareerState;
  bridges: Record<string, BridgeSetupSnapshot>;
  session: LocalSessionState;
}

function sanitizeCareerState(parsed: Partial<CareerState>): CareerState {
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
      (CAREER_CONTRACTS.some((c) => c.id === parsed.activeContractId) ||
        isEndlessContractId(parsed.activeContractId))
        ? parsed.activeContractId
        : base.activeContractId,
    careerSeed:
      typeof parsed.careerSeed === 'number' && Number.isFinite(parsed.careerSeed)
        ? parsed.careerSeed >>> 0
        : base.careerSeed,
  };
}

export function isLocalStorageAvailable(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const probeKey = '__finite_storage_probe__';
    localStorage.setItem(probeKey, '1');
    localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

export function hasCareerProgress(state: CareerState): boolean {
  return (
    state.completedContractIds.length > 0 ||
    state.unlockedIds.length > 0 ||
    state.cash !== STARTING_CASH ||
    state.debt > 0 ||
    state.totalEarned > 0 ||
    state.totalBridgesCollapsed > 0 ||
    state.activeContractId !== 'creek'
  );
}

function writeCareerCookie(state: CareerState): void {
  try {
    if (typeof document === 'undefined') return;
    const encoded = encodeURIComponent(JSON.stringify(state));
    if (encoded.length > 3800) return; // keep safely under 4 KB cookie limit
    document.cookie = `${CAREER_COOKIE_KEY}=${encoded}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignore cookie errors
  }
}

function readCareerCookie(): CareerState | null {
  try {
    if (typeof document === 'undefined' || !document.cookie) return null;
    const prefix = `${CAREER_COOKIE_KEY}=`;
    const parts = document.cookie.split(';');
    for (const rawPart of parts) {
      const part = rawPart.trim();
      if (part.startsWith(prefix)) {
        const val = decodeURIComponent(part.slice(prefix.length));
        return sanitizeCareerState(JSON.parse(val) as Partial<CareerState>);
      }
    }
    return null;
  } catch {
    return null;
  }
}

function openCareerIDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbPut(key: string, value: unknown): void {
  try {
    if (typeof indexedDB === 'undefined') return;
    openCareerIDB()
      .then((db) => {
        if (!db) return;
        const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
        tx.objectStore(IDB_STORE_NAME).put(value, key);
        tx.oncomplete = () => db.close();
        tx.onerror = () => db.close();
      })
      .catch(() => undefined);
  } catch {
    // Ignore IndexedDB errors
  }
}

function idbGet<T>(key: string): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      openCareerIDB()
        .then((db) => {
          if (!db) {
            resolve(null);
            return;
          }
          const tx = db.transaction(IDB_STORE_NAME, 'readonly');
          const req = tx.objectStore(IDB_STORE_NAME).get(key);
          req.onsuccess = () => {
            db.close();
            resolve((req.result as T | undefined) ?? null);
          };
          req.onerror = () => {
            db.close();
            resolve(null);
          };
        })
        .catch(() => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

export async function loadBackupFromIDB(): Promise<{
  career: CareerState | null;
  bridges: Record<string, BridgeSetupSnapshot> | null;
  session: LocalSessionState | null;
}> {
  const [rawCareer, rawBridges, rawSession] = await Promise.all([
    idbGet<Partial<CareerState>>('career'),
    idbGet<Record<string, BridgeSetupSnapshot>>('bridges'),
    idbGet<Partial<LocalSessionState>>('session'),
  ]);
  const career = rawCareer && typeof rawCareer === 'object' ? sanitizeCareerState(rawCareer) : null;
  const bridges =
    rawBridges && typeof rawBridges === 'object' && !Array.isArray(rawBridges) ? rawBridges : null;
  const session: LocalSessionState | null =
    rawSession && typeof rawSession === 'object'
      ? {
          muted: Boolean(rawSession.muted),
          gameMode: rawSession.gameMode === 'sandbox' ? 'sandbox' : 'career',
          activeBonus: rawSession.activeBonus ?? null,
        }
      : null;
  return { career, bridges, session };
}

export function loadCareerState(): CareerState {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(CAREER_STORAGE_KEY);
      if (raw) {
        return sanitizeCareerState(JSON.parse(raw) as Partial<CareerState>);
      }
    }
  } catch {
    // Fall through to cookie backup
  }
  const fromCookie = readCareerCookie();
  if (fromCookie) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(fromCookie));
      }
    } catch {
      // Ignore storage errors
    }
    return fromCookie;
  }
  return createInitialCareerState();
}

export function saveCareerState(state: CareerState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota/privacy mode errors
  }
  writeCareerCookie(state);
  idbPut('career', state);
}

export function loadSavedBridges(): Record<string, BridgeSetupSnapshot> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(BRIDGES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, BridgeSetupSnapshot>;
  } catch {
    return {};
  }
}

export function saveBridgeForContract(contractId: string, snapshot: BridgeSetupSnapshot): void {
  const all = loadSavedBridges();
  all[contractId] = snapshot;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BRIDGES_STORAGE_KEY, JSON.stringify(all));
    }
  } catch {
    // Ignore storage quota/privacy mode errors
  }
  idbPut('bridges', all);
}

export function clearSavedBridgeForContract(contractId: string): void {
  const all = loadSavedBridges();
  if (!(contractId in all)) return;
  delete all[contractId];
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BRIDGES_STORAGE_KEY, JSON.stringify(all));
    }
  } catch {
    // Ignore storage errors
  }
  idbPut('bridges', all);
}

export function clearAllSavedBridges(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(BRIDGES_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  idbPut('bridges', {});
}

export function loadLocalSession(): LocalSessionState {
  const fallback: LocalSessionState = { muted: false, gameMode: 'career', activeBonus: null };
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalSessionState>;
    const activeBonus =
      parsed.activeBonus &&
      typeof parsed.activeBonus === 'object' &&
      typeof parsed.activeBonus.contractId === 'string' &&
      typeof parsed.activeBonus.baseNetProfit === 'number' &&
      typeof parsed.activeBonus.bonusPot === 'number' &&
      parsed.activeBonus.bonusUsage &&
      typeof parsed.activeBonus.bonusUsage === 'object'
        ? {
            contractId: parsed.activeBonus.contractId,
            baseNetProfit: parsed.activeBonus.baseNetProfit,
            bonusPot: Math.max(0, Math.round(parsed.activeBonus.bonusPot)),
            bonusUsage: parsed.activeBonus.bonusUsage,
            bonusTier:
              typeof parsed.activeBonus.bonusTier === 'number'
                ? Math.max(1, Math.min(9, Math.round(parsed.activeBonus.bonusTier)))
                : 1,
            bonusHistoryByTier:
              parsed.activeBonus.bonusHistoryByTier &&
              typeof parsed.activeBonus.bonusHistoryByTier === 'object'
                ? parsed.activeBonus.bonusHistoryByTier
                : {},
            maxPassedLoadKg:
              typeof parsed.activeBonus.maxPassedLoadKg === 'number'
                ? Math.max(0, Math.round(parsed.activeBonus.maxPassedLoadKg))
                : 0,
            maxPassedByTierKg:
              parsed.activeBonus.maxPassedByTierKg &&
              typeof parsed.activeBonus.maxPassedByTierKg === 'object' &&
              !Array.isArray(parsed.activeBonus.maxPassedByTierKg)
                ? parsed.activeBonus.maxPassedByTierKg
                : undefined,
          }
        : null;
    return {
      muted: Boolean(parsed.muted),
      gameMode: parsed.gameMode === 'sandbox' ? 'sandbox' : 'career',
      activeBonus,
    };
  } catch {
    return fallback;
  }
}

export function saveLocalSession(session: LocalSessionState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota/privacy mode errors
  }
  idbPut('session', session);
}

export function exportFullSaveBundle(): FullSaveBundle {
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    career: loadCareerState(),
    bridges: loadSavedBridges(),
    session: loadLocalSession(),
  };
}

export function importFullSaveBundle(
  rawJson: string
): { ok: boolean; career?: CareerState; error?: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<FullSaveBundle>;
    if (!parsed || typeof parsed !== 'object' || !parsed.career || typeof parsed.career !== 'object') {
      return { ok: false, error: 'Invalid save file format' };
    }
    const career = sanitizeCareerState(parsed.career);
    saveCareerState(career);
    try {
      if (typeof localStorage !== 'undefined') {
        if (parsed.bridges && typeof parsed.bridges === 'object' && !Array.isArray(parsed.bridges)) {
          localStorage.setItem(BRIDGES_STORAGE_KEY, JSON.stringify(parsed.bridges));
        } else {
          localStorage.removeItem(BRIDGES_STORAGE_KEY);
        }
      }
    } catch {
      // Ignore storage errors
    }
    const session: LocalSessionState = parsed.session
      ? {
          muted: Boolean(parsed.session.muted),
          gameMode: parsed.session.gameMode === 'sandbox' ? 'sandbox' : 'career',
          activeBonus: parsed.session.activeBonus ?? null,
        }
      : { muted: loadLocalSession().muted, gameMode: 'career', activeBonus: null };
    saveLocalSession(session);
    return { ok: true, career };
  } catch {
    return { ok: false, error: 'Could not parse save JSON' };
  }
}

export function resetCareerState(): CareerState {
  const fresh = createInitialCareerState();
  saveCareerState(fresh);
  clearAllSavedBridges();
  saveLocalSession({
    muted: loadLocalSession().muted,
    gameMode: 'career',
    activeBonus: null,
  });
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
  buildCost: number,
  seed = 0
): { state: CareerState; payout: number; netProfit: number } {
  const contract = getContractById(contractId, seed);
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

export interface BoundaryKickerInfo {
  isKicker: boolean;
  excessKg: number;
  excessPct: number;
  kickerBonusRate: number;
  kickerMultiplier: number;
  label: string;
}

export function calcBoundaryKicker(loadKg: number, provenCapKg: number): BoundaryKickerInfo {
  if (provenCapKg <= 0 || loadKg <= provenCapKg) {
    return {
      isKicker: false,
      excessKg: 0,
      excessPct: 0,
      kickerBonusRate: 0,
      kickerMultiplier: 1,
      label: '',
    };
  }
  const excessKg = Math.round(loadKg - provenCapKg);
  const excessPct = excessKg / provenCapKg;
  const rawRate = Math.min(1.0, 0.25 + 0.75 * excessPct);
  const kickerBonusRate = Math.round(rawRate * 20) / 20;
  const kickerMultiplier = Number((1 + kickerBonusRate).toFixed(2));
  const label = `+${Math.round(kickerBonusRate * 100)}% Kicker`;
  return {
    isKicker: true,
    excessKg,
    excessPct,
    kickerBonusRate,
    kickerMultiplier,
    label,
  };
}

export function calcBonusConvoyReward(
  kinds: VehicleKind[],
  tier: number,
  provenCapKg?: number
): number {
  const loadKg = kinds.reduce((s, k) => s + VEHICLE_SPECS[k].mass, 0);
  const kickerMult =
    provenCapKg !== undefined && provenCapKg > 0
      ? calcBoundaryKicker(loadKg, provenCapKg).kickerMultiplier
      : 1;
  const mult = BONUS_TOLL_SCALE * getConvoySizeMultiplier(tier) * kickerMult;
  return kinds.reduce((sum, k) => sum + Math.round(VEHICLE_SPECS[k].toll * mult), 0);
}

export interface SafeBetOpportunity {
  exampleKinds: VehicleKind[];
  exampleLoadKg: number;
  deltaOverCapKg: number;
  exampleReward: number;
  extraReward: number;
  kicker: BoundaryKickerInfo;
}

export function calcSafeBetOpportunity(
  kinds: VehicleKind[],
  tier: number,
  provenCapKg: number,
  usedInTier: VehicleKind[]
): SafeBetOpportunity | null {
  if (provenCapKg <= 0 || kinds.length !== tier) return null;
  const available = VEHICLE_LIST.filter((v) => !usedInTier.includes(v.kind));
  if (available.length < tier) return null;

  const safeReward = calcBonusConvoyReward(kinds, tier);
  let exampleKinds: VehicleKind[] | null = null;
  let exampleLoadKg = 0;

  if (tier === 1) {
    const heavier = available
      .filter((v) => v.mass > provenCapKg)
      .sort((a, b) => a.mass - b.mass);
    if (heavier.length === 0) return null;
    exampleKinds = [heavier[0].kind];
    exampleLoadKg = heavier[0].mass;
  } else {
    const inCombo = new Set<VehicleKind>(kinds);
    const currentLoadKg = kinds.reduce((s, k) => s + VEHICLE_SPECS[k].mass, 0);
    let bestSwapReward = -1;
    let bestSwapExcess = Infinity;

    for (let i = 0; i < kinds.length; i++) {
      const removedMass = VEHICLE_SPECS[kinds[i]].mass;
      for (const v of available) {
        if (inCombo.has(v.kind)) continue;
        const newLoadKg = currentLoadKg - removedMass + v.mass;
        if (newLoadKg <= provenCapKg) continue;
        const excess = newLoadKg - provenCapKg;
        const cand = kinds.map((k, idx) => (idx === i ? v.kind : k));
        const candReward = calcBonusConvoyReward(cand, tier, provenCapKg);
        if (
          excess < bestSwapExcess ||
          (excess === bestSwapExcess && candReward > bestSwapReward)
        ) {
          bestSwapExcess = excess;
          bestSwapReward = candReward;
          exampleKinds = cand;
          exampleLoadKg = newLoadKg;
        }
      }
    }

    if (!exampleKinds) {
      const heaviestAvail = [...available].sort((a, b) => b.mass - a.mass);
      const maxPossibleKg = heaviestAvail
        .slice(0, tier)
        .reduce((s, v) => s + v.mass, 0);
      if (maxPossibleKg <= provenCapKg) return null;

      const working = [...kinds].sort(
        (a, b) => VEHICLE_SPECS[a].mass - VEHICLE_SPECS[b].mass
      );
      const workingSet = new Set<VehicleKind>(working);
      let workingLoad = currentLoadKg;
      let lastReplacedIdx = -1;

      for (let i = 0; i < working.length && workingLoad <= provenCapKg; i++) {
        const upgrade = heaviestAvail.find((v) => !workingSet.has(v.kind));
        if (!upgrade) break;
        const oldKind = working[i];
        workingSet.delete(oldKind);
        workingSet.add(upgrade.kind);
        workingLoad += upgrade.mass - VEHICLE_SPECS[oldKind].mass;
        working[i] = upgrade.kind;
        lastReplacedIdx = i;
      }

      if (workingLoad <= provenCapKg) return null;

      if (lastReplacedIdx >= 0) {
        const lastKind = working[lastReplacedIdx];
        const baseWithoutLast = workingLoad - VEHICLE_SPECS[lastKind].mass;
        const lighterChoices = available
          .filter(
            (v) =>
              (!workingSet.has(v.kind) || v.kind === lastKind) &&
              baseWithoutLast + v.mass > provenCapKg
          )
          .sort((a, b) => a.mass - b.mass);
        if (lighterChoices.length > 0) {
          working[lastReplacedIdx] = lighterChoices[0].kind;
          workingLoad = baseWithoutLast + lighterChoices[0].mass;
        }
      }

      exampleKinds = working;
      exampleLoadKg = workingLoad;
    }

    exampleKinds = [...exampleKinds].sort(
      (a, b) => VEHICLE_SPECS[b].mass - VEHICLE_SPECS[a].mass
    );
  }

  const kicker = calcBoundaryKicker(exampleLoadKg, provenCapKg);
  const exampleReward = calcBonusConvoyReward(exampleKinds, tier, provenCapKg);
  return {
    exampleKinds,
    exampleLoadKg,
    deltaOverCapKg: Math.round(exampleLoadKg - provenCapKg),
    exampleReward,
    extraReward: Math.max(0, exampleReward - safeReward),
    kicker,
  };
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
  const baseContract = getContractById(contractId, seed);
  const baseLevel = getLevelById(baseContract.levelId);
  const rng = mulberry32(((seed >>> 0) ^ hashString(baseContract.id)) >>> 0);

  const srcSpan = baseContract.siteConfig?.span ?? baseLevel.span;
  const srcDepth = baseContract.siteConfig?.canyonDepth ?? baseLevel.canyonDepth;
  const srcPierCount =
    baseContract.siteConfig?.pierCount ??
    baseLevel.anchors.filter((a) => a.kind === 'riverbed').length;

  // Span ±2 m (even integer, clamped [16, 38])
  const spanDelta = (Math.floor(rng() * 3) - 1) * 2;
  const span = Math.max(16, Math.min(38, srcSpan + spanDelta));
  const halfSpan = span * 0.5;

  // Canyon depth ±0.6 m, proportional water line
  const depthDelta = (rng() * 2 - 1) * 0.6;
  const canyonDepth = Math.round(Math.max(4.6, Math.min(9.5, srcDepth + depthDelta)) * 10) / 10;
  const waterY = Math.round(Math.min(-3.2, -canyonDepth + 1.4) * 10) / 10;

  // Build clean symmetric cliff anchors & exact fractional riverbed pier pads (1/2, 1/3 & 2/3, 1/4–1/2–3/4)
  const midCliffY = Math.round(-canyonDepth * 0.48 * 10) / 10;
  const anchors: BridgeLevel['anchors'] = [
    { x: Math.round(-(halfSpan + 5) * 2) / 2, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    { x: Math.round(-(halfSpan + 2.5) * 2) / 2, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    { x: Math.round(-halfSpan * 2) / 2, y: midCliffY, kind: 'cliff' },
  ];
  for (let i = 0; i < srcPierCount; i++) {
    const u = (i + 1) / (srcPierCount + 1) - 0.5;
    const newX = Math.abs(u) < 1e-9 ? 0 : Math.round(u * span * 100) / 100;
    anchors.push({
      x: newX,
      y: Math.round((-canyonDepth + 0.9) * 10) / 10,
      kind: 'riverbed',
      label: 'Pier Pad',
    });
  }
  anchors.push(
    { x: Math.round(halfSpan * 2) / 2, y: midCliffY, kind: 'cliff' },
    { x: Math.round((halfSpan + 2.5) * 2) / 2, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    { x: Math.round((halfSpan + 5) * 2) / 2, y: 0, kind: 'cliff', label: 'Bank Anchor' }
  );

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
    srcPierCount === 0
      ? 'NO river piers'
      : srcPierCount === 1
      ? '1 pier pad'
      : `${srcPierCount} pier pads`;
  const siteSummary = `${span} m span · ${pierText}`;

  const baseConstraint = baseContract.constraint;
  const scaledMaxBudget =
    baseConstraint?.maxBudget !== undefined && srcSpan > 0
      ? Math.round((baseConstraint.maxBudget * (span / srcSpan)) / 100) * 100
      : undefined;
  const constraint: SiteConstraint | undefined = baseConstraint
    ? {
        ...baseConstraint,
        maxBudget: scaledMaxBudget,
      }
    : undefined;
  const clearanceZone: ClearanceZone = constraint?.clearance ?? 'none';
  const clearanceLabel = clearanceZone !== 'none' ? constraint?.label : undefined;

  return {
    contract: {
      ...baseContract,
      siteSummary,
      convoy,
      constraint,
    },
    levelOverride: {
      id: baseContract.id,
      span,
      canyonDepth,
      waterY,
      anchors,
      clearanceZone,
      clearanceLabel,
      budget: scaledMaxBudget ?? Infinity,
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
 * Returns the conservative proven load cap for a convoy tier `k`:
 * considers ONLY proven passes of equal or smaller convoy size (`1×..k×`),
 * so a spread-out `3×` pass never overestimates what a concentrated `2×` pair can bear.
 */
export function getConservativeCapForTier(
  tier: number,
  maxPassedByTierKg: Record<number, number> | undefined,
  fallbackMaxPassedKg = 0
): number {
  if (!maxPassedByTierKg || Object.keys(maxPassedByTierKg).length === 0) {
    return Math.max(0, Math.round(fallbackMaxPassedKg));
  }
  let cap = 0;
  for (let t = 1; t <= tier; t++) {
    const val = maxPassedByTierKg[t];
    if (typeof val === 'number' && Number.isFinite(val) && val > cap) {
      cap = val;
    }
  }
  return Math.max(0, Math.round(cap));
}

/**
 * Generates score-maximizing post-round coaching comparing the player's choices
 * against the highest-earning disjoint convoy plan within their proven Max Passed limit.
 * Passing `maxPassedByTierKg` enforces conservative per-tier caps (`1×..k×`).
 */
export function buildBonusRoundCoaching(
  historyByTier: Record<number, VehicleKind[][]>,
  maxPassedKg: number | Record<number, number>,
  collapsedTier?: number
): TierCoachingReport[] {
  const capForTier = (t: number) =>
    typeof maxPassedKg === 'number'
      ? Math.max(0, Math.round(maxPassedKg))
      : getConservativeCapForTier(t, maxPassedKg);
  const reports: TierCoachingReport[] = [];

  const playedTiers = Object.keys(historyByTier)
    .map(Number)
    .filter((t) => t >= 2 && (historyByTier[t]?.length ?? 0) > 0)
    .sort((a, b) => a - b);

  for (const tier of playedTiers) {
    const capKg = capForTier(tier);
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
  const fallbackCap2 = capForTier(2);
  if (playedTiers.length === 0 && !collapsedTier && fallbackCap2 > 0) {
    const opt2 = computeMaxScorePacking(2, fallbackCap2);
    if (opt2.groups.length > 0 && opt2.totalReward > 0) {
      const fullTierPotential =
        opt2.groups.length < 4
          ? computeFullTierPotential(2, fallbackCap2, opt2.totalReward)
          : null;
      reports.push({
        tier: 2,
        tierLabel: 'Pairs',
        capKg: fallbackCap2,
        userGroups: [],
        userReward: 0,
        optimalGroups: opt2.groups,
        optimalReward: opt2.totalReward,
        missedReward: opt2.totalReward,
        fullTierPotential,
        message: `Before cashing out, you could have earned an extra +$${opt2.totalReward.toLocaleString()} in 2× Pairs — ${opt2.groups.length} safe convoys, all ≤ ${formatTonsShort(fallbackCap2)}.`,
      });
    }
  }

  return reports.sort((a, b) => b.missedReward - a.missedReward);
}
