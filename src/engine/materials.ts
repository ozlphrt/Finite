import type { MaterialDef } from './types';

/**
 * Game-scaled Young's moduli so elastic bending is visibly satisfying
 * (roughly 1-12% of span under stacked loads) while preserving authentic
 * material stiffness ordering and stress distributions.
 */
export const SHELF_MATERIALS: Record<string, MaterialDef> = {
  wood: {
    id: 'wood',
    name: 'Pine Wood',
    youngsModulus: 4.0e7,
    poissonRatio: 0.30,
    density: 600,
    yieldStress: 0.8e6,
    displayStressScale: 0.65e6,
    friction: 0.60,
    colorHint: '#d97706',
  },
  rubber: {
    id: 'rubber',
    name: 'Elastomer',
    youngsModulus: 1.0e7,
    poissonRatio: 0.42,
    density: 1100,
    yieldStress: 0.45e6,
    displayStressScale: 0.35e6,
    friction: 0.85,
    colorHint: '#10b981',
  },
  acrylic: {
    id: 'acrylic',
    name: 'Acrylic',
    youngsModulus: 2.2e7,
    poissonRatio: 0.35,
    density: 1180,
    yieldStress: 0.6e6,
    displayStressScale: 0.5e6,
    friction: 0.45,
    colorHint: '#38bdf8',
  },
  aluminum: {
    id: 'aluminum',
    name: 'Aluminum',
    youngsModulus: 1.2e8,
    poissonRatio: 0.33,
    density: 2700,
    yieldStress: 1.6e6,
    displayStressScale: 1.2e6,
    friction: 0.45,
    colorHint: '#94a3b8',
  },
  steel: {
    id: 'steel',
    name: 'Spring Steel',
    youngsModulus: 3.0e8,
    poissonRatio: 0.30,
    density: 7800,
    yieldStress: 3.0e6,
    displayStressScale: 2.2e6,
    friction: 0.40,
    colorHint: '#cbd5e1',
  },
};

export const BLOCK_MATERIALS: Record<string, MaterialDef> = {
  timber: {
    id: 'timber',
    name: 'Timber',
    youngsModulus: 2.0e7,
    poissonRatio: 0.30,
    density: 350,
    yieldStress: 0.25e6,
    displayStressScale: 0.08e6,
    friction: 0.60,
    colorHint: '#f59e0b',
  },
  rubber: {
    id: 'rubber',
    name: 'Rubber',
    youngsModulus: 2.5e6,
    poissonRatio: 0.42,
    density: 450,
    yieldStress: 0.12e6,
    displayStressScale: 0.045e6,
    friction: 0.85,
    colorHint: '#22c55e',
  },
  stone: {
    id: 'stone',
    name: 'Concrete',
    youngsModulus: 6.0e7,
    poissonRatio: 0.22,
    density: 900,
    yieldStress: 0.55e6,
    displayStressScale: 0.14e6,
    friction: 0.65,
    colorHint: '#94a3b8',
  },
  lead: {
    id: 'lead',
    name: 'Cast Iron',
    youngsModulus: 1.0e8,
    poissonRatio: 0.30,
    density: 1800,
    yieldStress: 0.85e6,
    displayStressScale: 0.22e6,
    friction: 0.50,
    colorHint: '#64748b',
  },
};

export const SHELF_MATERIAL_LIST = Object.values(SHELF_MATERIALS);
export const BLOCK_MATERIAL_LIST = Object.values(BLOCK_MATERIALS);
