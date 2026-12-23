import type { VizMode } from '../engine/types';

type Stop = [number, number, number, number]; // [t, r, g, b]

const VON_MISES_STOPS: Stop[] = [
  [0.0, 20, 42, 92],     // deep blueprint slate-blue
  [0.2, 14, 116, 178],   // ocean blue-cyan
  [0.4, 22, 189, 152],   // crisp teal-emerald
  [0.62, 245, 202, 48],  // warm gold
  [0.82, 240, 82, 40],   // vermilion
  [1.0, 255, 232, 214],  // incandescent peak
];

const TENSION_COMP_STOPS: Stop[] = [
  [0.0, 0, 140, 255],    // electric cyan-blue compression
  [0.25, 37, 99, 235],   // cobalt compression
  [0.5, 51, 65, 85],     // neutral slate gray (neutral axis)
  [0.75, 245, 130, 32],  // vivid amber tension
  [1.0, 239, 38, 68],    // bright crimson tension
];

const STRAIN_STOPS: Stop[] = [
  [0.0, 22, 17, 68],     // deep indigo
  [0.25, 108, 30, 145],  // violet
  [0.5, 190, 56, 115],   // magenta
  [0.75, 244, 128, 44],  // plasma orange
  [1.0, 253, 236, 98],   // bright yellow
];

function lerpStops(stops: Stop[], t: number): [number, number, number] {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  for (let i = 0; i < stops.length - 1; i++) {
    const s0 = stops[i];
    const s1 = stops[i + 1];
    if (c >= s0[0] && c <= s1[0]) {
      const f = (c - s0[0]) / (s1[0] - s0[0]);
      return [
        Math.round(s0[1] + (s1[1] - s0[1]) * f),
        Math.round(s0[2] + (s1[2] - s0[2]) * f),
        Math.round(s0[3] + (s1[3] - s0[3]) * f),
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last[1], last[2], last[3]];
}

// Precomputed 256-entry LUTs for O(1) zero-allocation colormap lookups
const LUT_SIZE = 256;
const VON_MISES_LUT: string[] = new Array(LUT_SIZE);
const STRAIN_LUT: string[] = new Array(LUT_SIZE);
const TC_LUT: string[] = new Array(LUT_SIZE);

const VON_MISES_OVERLAY_LUT: string[] = new Array(LUT_SIZE);
const STRAIN_OVERLAY_LUT: string[] = new Array(LUT_SIZE);
const TC_OVERLAY_LUT: string[] = new Array(LUT_SIZE);

for (let i = 0; i < LUT_SIZE; i++) {
  const u = i / (LUT_SIZE - 1);
  const curved = Math.pow(u, 0.65);

  const [vr, vg, vb] = lerpStops(VON_MISES_STOPS, curved);
  const va = (0.18 + u * 0.66).toFixed(2);
  VON_MISES_LUT[i] = `rgb(${vr},${vg},${vb})`;
  VON_MISES_OVERLAY_LUT[i] = `rgba(${vr},${vg},${vb},${va})`;

  const [sr, sg, sb] = lerpStops(STRAIN_STOPS, curved);
  const sa = (0.18 + u * 0.66).toFixed(2);
  STRAIN_LUT[i] = `rgb(${sr},${sg},${sb})`;
  STRAIN_OVERLAY_LUT[i] = `rgba(${sr},${sg},${sb},${sa})`;

  const tcNorm = u * 2 - 1; // [-1, 1]
  const tcAbs = Math.abs(tcNorm);
  const tcCurved = Math.sign(tcNorm) * Math.pow(tcAbs, 0.65);
  const tcT = 0.5 + 0.5 * tcCurved;
  const [tr, tg, tb] = lerpStops(TENSION_COMP_STOPS, tcT);
  const ta = (0.10 + tcAbs * 0.74).toFixed(2);
  TC_LUT[i] = `rgb(${tr},${tg},${tb})`;
  TC_OVERLAY_LUT[i] = `rgba(${tr},${tg},${tb},${ta})`;
}

/**
 * Sample opaque colormap as CSS rgb string via O(1) precomputed LUT.
 * - For `vonMises` and `strain`: normalizedValue in [0, 1].
 * - For `tensionCompression`: normalizedValue in [-1, 1].
 */
export function sampleColormap(mode: VizMode, normalizedValue: number): string {
  if (mode === 'tensionCompression') {
    const t = (Math.max(-1, Math.min(1, normalizedValue)) + 1) * 0.5;
    return TC_LUT[Math.round(t * (LUT_SIZE - 1))];
  }
  const v = Math.max(0, Math.min(1, normalizedValue));
  const idx = Math.round(v * (LUT_SIZE - 1));
  return mode === 'vonMises' ? VON_MISES_LUT[idx] : STRAIN_LUT[idx];
}

/**
 * Sample stress-scaled translucent RGBA overlay so authentic wood, steel,
 * cable, and concrete textures remain clearly visible beneath the FEA heatmap.
 */
export function sampleStressOverlay(mode: VizMode, normalizedValue: number): string {
  if (mode === 'tensionCompression') {
    const t = (Math.max(-1, Math.min(1, normalizedValue)) + 1) * 0.5;
    return TC_OVERLAY_LUT[Math.round(t * (LUT_SIZE - 1))];
  }
  const v = Math.max(0, Math.min(1, normalizedValue));
  const idx = Math.round(v * (LUT_SIZE - 1));
  return mode === 'vonMises' ? VON_MISES_OVERLAY_LUT[idx] : STRAIN_OVERLAY_LUT[idx];
}

export function getColormapCssGradient(mode: VizMode): string {
  const stops =
    mode === 'vonMises'
      ? VON_MISES_STOPS
      : mode === 'tensionCompression'
      ? TENSION_COMP_STOPS
      : STRAIN_STOPS;
  const parts = stops.map(([t, r, g, b]) => `rgb(${r},${g},${b}) ${Math.round(t * 100)}%`);
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}
