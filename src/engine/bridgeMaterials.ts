import { VEHICLE_SPRITE_META } from '../renderer/vehicleSpriteMeta';
import type {
  BridgeResolutionPreset,
  DeckMaterialDef,
  DeckMaterialId,
  MemberMaterialDef,
  MemberMaterialId,
  VehicleKind,
  VehicleSpec,
} from './bridgeTypes';
import type { MeshResolution } from './types';

export const BRIDGE_DECK_THICKNESS = 0.44;
export const SUPPORT_POINT_COST = 150;

export const BRIDGE_RESOLUTION_PRESETS: Record<MeshResolution, BridgeResolutionPreset> = {
  standard: { id: 'standard', label: 'Standard', nx: 40, ny: 3 },
  high: { id: 'high', label: 'High', nx: 60, ny: 4 },
  ultra: { id: 'ultra', label: 'Ultra', nx: 80, ny: 5 },
};

export const DECK_MATERIALS: Record<DeckMaterialId, DeckMaterialDef> = {
  timber: {
    id: 'timber',
    name: 'Timber',
    youngsModulus: 6.5e8,
    poissonRatio: 0.30,
    density: 550,
    yieldStress: 3.8e6,
    displayStressScale: 3.5e6,
    costPerM: 120,
    colorHint: '#d97706',
  },
  concrete: {
    id: 'concrete',
    name: 'Concrete',
    youngsModulus: 1.8e9,
    poissonRatio: 0.22,
    density: 1100,
    yieldStress: 6.5e6,
    displayStressScale: 6.0e6,
    costPerM: 180,
    colorHint: '#94a3b8',
  },
  steel: {
    id: 'steel',
    name: 'Steel Deck',
    youngsModulus: 4.2e9,
    poissonRatio: 0.30,
    density: 1750,
    yieldStress: 15.0e6,
    displayStressScale: 13.5e6,
    costPerM: 300,
    colorHint: '#38bdf8',
  },
};

export const MEMBER_MATERIALS: Record<MemberMaterialId, MemberMaterialDef> = {
  timber: {
    id: 'timber',
    name: 'Timber Brace',
    shortName: 'Timber',
    youngsModulus: 2.8e9,
    area: 0.065,
    density: 550,
    yieldStress: 9.0e6,
    compFactor: 0.75,
    maxLen: 6.5,
    costPerM: 90,
    tensionOnly: false,
    thicknessPx: 5.5,
    colorHint: '#f59e0b',
  },
  steel: {
    id: 'steel',
    name: 'Steel Strut',
    shortName: 'Steel',
    youngsModulus: 1.0e10,
    area: 0.065,
    density: 1800,
    yieldStress: 26.0e6,
    compFactor: 0.85,
    maxLen: 7.5,
    costPerM: 180,
    tensionOnly: false,
    thicknessPx: 5.0,
    colorHint: '#94a3b8',
  },
  cable: {
    id: 'cable',
    name: 'Steel Cable',
    shortName: 'Cable',
    youngsModulus: 8.5e9,
    area: 0.038,
    density: 900,
    yieldStress: 35.0e6,
    compFactor: 0,
    maxLen: 16.0,
    costPerM: 140,
    tensionOnly: true,
    thicknessPx: 2.8,
    colorHint: '#38bdf8',
  },
  pier: {
    id: 'pier',
    name: 'Concrete Pier',
    shortName: 'Pier',
    youngsModulus: 6.5e9,
    area: 0.24,
    density: 1800,
    yieldStress: 15.0e6,
    compFactor: 1.0,
    maxLen: 10.5,
    costPerM: 240,
    tensionOnly: false,
    thicknessPx: 10.5,
    colorHint: '#cbd5e1',
  },
};

function makeVehicleSpec(
  kind: VehicleKind,
  name: string,
  shortName: string,
  mass: number,
  tonnageLabel: string,
  length: number,
  speed: number,
  toll: number,
  bodyColor: string,
  accentColor: string
): VehicleSpec {
  const meta = VEHICLE_SPRITE_META[kind];
  const height = length / meta.aspect;
  const w0 = meta.wheels[0];
  const wheelRadius = height * w0.rNorm;
  // Local chassis origin is at center of sprite; +y is UP
  const wheelAttachY = -(w0.v - 0.5) * height;
  const axleOffsets = meta.wheels.map((w) => (w.u - 0.5) * length);

  return {
    kind,
    name,
    shortName,
    mass,
    tonnageLabel,
    axleOffsets,
    wheelRadius,
    wheelAttachY,
    length,
    height,
    speed,
    toll,
    bodyColor,
    accentColor,
  };
}

/**
 * Uniform 0.66× real-world proportional vehicle sizing (~30% larger than the
 * compact pass) while preserving exact authentic vehicle masses. Heights,
 * wheel radii, and axle offsets are derived directly from VEHICLE_SPRITE_META
 * so physics tires align sub-pixel with the photorealistic sprite wheel wells.
 */
export const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  car: makeVehicleSpec('car', 'Sedan', 'Car', 1500, '1.5 t', 3.05, 4.6, 150, '#2563eb', '#93c5fd'),
  pickup: makeVehicleSpec('pickup', '4×4 Pickup', 'Pickup', 3200, '3.2 t', 3.65, 4.2, 300, '#857563', '#d6cfc7'),
  ambulance: makeVehicleSpec('ambulance', 'Ambulance', 'Amb', 4500, '4.5 t', 4.10, 4.0, 450, '#f8fafc', '#ef4444'),
  bus: makeVehicleSpec('bus', 'City Bus', 'Bus', 9000, '9.0 t', 7.50, 3.5, 900, '#d97706', '#fef3c7'),
  'fire-truck': makeVehicleSpec('fire-truck', 'Fire Engine', 'Fire', 14000, '14 t', 6.35, 3.3, 1400, '#dc2626', '#fca5a5'),
  'dump-truck': makeVehicleSpec('dump-truck', 'Dump Truck', 'Dump', 16000, '16 t', 5.15, 2.9, 1800, '#ea580c', '#fed7aa'),
  mixer: makeVehicleSpec('mixer', 'Cement Mixer', 'Mixer', 22000, '22 t', 5.60, 2.7, 2600, '#f59e0b', '#fef3c7'),
  semi: makeVehicleSpec('semi', 'Heavy Semi', 'Semi', 26000, '26 t', 10.0, 2.5, 3400, '#dc2626', '#fecaca'),
  crane: makeVehicleSpec('crane', 'Mobile Crane', 'Crane', 34000, '34 t', 7.80, 2.2, 5000, '#eab308', '#1e293b'),
};

export const DECK_MATERIAL_LIST = Object.values(DECK_MATERIALS);
export const MEMBER_MATERIAL_LIST = Object.values(MEMBER_MATERIALS);
export const VEHICLE_LIST = Object.values(VEHICLE_SPECS);
