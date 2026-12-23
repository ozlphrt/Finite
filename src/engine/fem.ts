import type { CSTMeta, ElementField, MaterialDef, Q4Meta } from './types';

export interface Polar2x2 {
  c: number;
  s: number;
}

/**
 * Exact 2D polar decomposition R = [[c, -s], [s, c]] of deformation gradient
 * F = [[f00, f01], [f10, f11]].
 */
export function polarDecomp2x2(f00: number, f01: number, f10: number, f11: number): Polar2x2 {
  const a = f00 + f11;
  const b = f10 - f01;
  const r = Math.hypot(a, b);
  if (r < 1e-9) {
    return { c: 1, s: 0 };
  }
  return { c: a / r, s: b / r };
}

/**
 * Plane-stress constitutive coefficients:
 *   C = [c11, c12, 0;
 *        c12, c11, 0;
 *        0,   0,   c33]
 */
export function planeStressCoeffs(E: number, nu: number): { c11: number; c12: number; c33: number } {
  const c0 = E / (1 - nu * nu);
  return {
    c11: c0,
    c12: c0 * nu,
    c33: c0 * 0.5 * (1 - nu),
  };
}

/**
 * Compute plane-stress field quantities from symmetric small/corotational strain
 * (exx, eyy, gammaXY = 2*exy).
 */
export function writeElementFieldFromStrain(
  out: ElementField,
  exx: number,
  eyy: number,
  gammaXY: number,
  c11: number,
  c12: number,
  c33: number,
  yieldStress: number,
  centroidX: number,
  centroidY: number
): void {
  const sxx = c11 * exx + c12 * eyy;
  const syy = c12 * exx + c11 * eyy;
  const sxy = c33 * gammaXY;

  // von Mises stress for plane stress: sqrt(sxx^2 - sxx*syy + syy^2 + 3*sxy^2)
  const vmSq = sxx * sxx - sxx * syy + syy * syy + 3 * sxy * sxy;
  const vonMises = Math.sqrt(vmSq > 0 ? vmSq : 0);

  // Principal stresses
  const avg = 0.5 * (sxx + syy);
  const diff = 0.5 * (sxx - syy);
  const rad = Math.hypot(diff, sxy);
  const sigma1 = avg + rad;
  const sigma2 = avg - rad;
  const signedStress = Math.abs(sigma1) >= Math.abs(sigma2) ? sigma1 : sigma2;
  const principalAngle = 0.5 * Math.atan2(2 * sxy, sxx - syy);

  const exy = 0.5 * gammaXY;
  const strainMag = Math.sqrt(exx * exx + eyy * eyy + 2 * exy * exy);

  out.vonMises = vonMises;
  out.signedStress = signedStress;
  out.strainMag = strainMag;
  out.sigma1 = sigma1;
  out.sigma2 = sigma2;
  out.principalAngle = principalAngle;
  out.utilization = vonMises / yieldStress;
  out.centroidX = centroidX;
  out.centroidY = centroidY;
}

export function computeElementFieldFromStrain(
  exx: number,
  eyy: number,
  gammaXY: number,
  material: MaterialDef,
  centroidX: number,
  centroidY: number
): ElementField {
  const { c11, c12, c33 } = planeStressCoeffs(material.youngsModulus, material.poissonRatio);
  const out: ElementField = {
    vonMises: 0,
    signedStress: 0,
    strainMag: 0,
    sigma1: 0,
    sigma2: 0,
    principalAngle: 0,
    utilization: 0,
    centroidX: 0,
    centroidY: 0,
  };
  writeElementFieldFromStrain(out, exx, eyy, gammaXY, c11, c12, c33, material.yieldStress, centroidX, centroidY);
  return out;
}

/**
 * Build Q4 Selective Reduced Integration (SRI) rest stiffness matrix (8x8)
 * and center gradient/B metadata for a rectangular quad of size (dx, dy).
 * Node order is CCW: 0=bottom-left, 1=bottom-right, 2=top-right, 3=top-left.
 *
 * SRI uses 2x2 Gauss quadrature for normal stress terms and 1x1 center
 * quadrature for the shear term to eliminate shear locking in slender beams
 * while preventing hourglassing.
 */
export function buildQ4SRIElement(
  dx: number,
  dy: number,
  material: MaterialDef
): { K0: Float64Array; meta: Q4Meta } {
  const { c11, c12, c33 } = planeStressCoeffs(material.youngsModulus, material.poissonRatio);
  const K0 = new Float64Array(64);

  const xiSign = [-1, 1, 1, -1];
  const etaSign = [-1, -1, 1, 1];

  const invDx = 2.0 / dx;
  const invDy = 2.0 / dy;
  const detJ = 0.25 * dx * dy;
  const B = new Float64Array(24); // 3x8

  const addGaussContribution = (xi: number, eta: number, weight: number, includeNorm: boolean, includeShear: boolean) => {
    B.fill(0);
    for (let a = 0; a < 4; a++) {
      const dNdXi = 0.25 * xiSign[a] * (1 + etaSign[a] * eta);
      const dNdEta = 0.25 * etaSign[a] * (1 + xiSign[a] * xi);
      const dNdx = dNdXi * invDx;
      const dNdy = dNdEta * invDy;
      const col = a * 2;
      B[col] = dNdx; // exx
      B[8 + col + 1] = dNdy; // eyy
      B[16 + col] = dNdy; // gammaXY
      B[16 + col + 1] = dNdx;
    }

    const wJ = weight * detJ;
    const n11 = includeNorm ? c11 : 0;
    const n12 = includeNorm ? c12 : 0;
    const n33 = includeShear ? c33 : 0;

    for (let i = 0; i < 8; i++) {
      const b0i = B[i];
      const b1i = B[8 + i];
      const b2i = B[16 + i];
      const cb0 = n11 * b0i + n12 * b1i;
      const cb1 = n12 * b0i + n11 * b1i;
      const cb2 = n33 * b2i;
      const rowOff = i * 8;
      for (let j = 0; j < 8; j++) {
        K0[rowOff + j] += wJ * (cb0 * B[j] + cb1 * B[8 + j] + cb2 * B[16 + j]);
      }
    }
  };

  // 2x2 Gauss points for normal terms
  const g = 1 / Math.sqrt(3);
  addGaussContribution(-g, -g, 1, true, false);
  addGaussContribution(g, -g, 1, true, false);
  addGaussContribution(g, g, 1, true, false);
  addGaussContribution(-g, g, 1, true, false);

  // 1x1 center Gauss point for shear term (weight = 4)
  addGaussContribution(0, 0, 4, false, true);

  // Center shape function derivatives at (0, 0)
  const dNdX = new Float64Array(4);
  const dNdY = new Float64Array(4);
  const BCenter = new Float64Array(24);
  for (let a = 0; a < 4; a++) {
    const gx = 0.25 * xiSign[a] * invDx;
    const gy = 0.25 * etaSign[a] * invDy;
    dNdX[a] = gx;
    dNdY[a] = gy;
    const col = a * 2;
    BCenter[col] = gx;
    BCenter[8 + col + 1] = gy;
    BCenter[16 + col] = gy;
    BCenter[16 + col + 1] = gx;
  }

  return {
    K0,
    meta: {
      kind: 'q4',
      dx,
      dy,
      area: dx * dy,
      BCenter,
      dNdX,
      dNdY,
    },
  };
}

/**
 * Build Constant Strain Triangle (CST) rest stiffness matrix (6x6) and metadata.
 * Triangle vertices (x0,y0), (x1,y1), (x2,y2) should be CCW (positive area).
 */
export function buildCSTElement(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  material: MaterialDef
): { K0: Float64Array; meta: CSTMeta } {
  const e1x = x1 - x0;
  const e1y = y1 - y0;
  const e2x = x2 - x0;
  const e2y = y2 - y0;
  const det = e1x * e2y - e2x * e1y;
  const area = 0.5 * Math.abs(det);
  if (Math.abs(det) < 1e-12) {
    throw new Error('Degenerate CST element with near-zero area');
  }

  const invDet = 1.0 / det;
  const dmInv00 = e2y * invDet;
  const dmInv01 = -e2x * invDet;
  const dmInv10 = -e1y * invDet;
  const dmInv11 = e1x * invDet;

  // Shape function gradients in rest frame
  // N1 -> (dmInv00, dmInv01), N2 -> (dmInv10, dmInv11), N0 -> -(grad N1 + grad N2)
  const gx1 = dmInv00;
  const gy1 = dmInv01;
  const gx2 = dmInv10;
  const gy2 = dmInv11;
  const gx0 = -(gx1 + gx2);
  const gy0 = -(gy1 + gy2);

  const B = new Float64Array([
    gx0, 0, gx1, 0, gx2, 0,
    0, gy0, 0, gy1, 0, gy2,
    gy0, gx0, gy1, gx1, gy2, gx2,
  ]);

  const { c11, c12, c33 } = planeStressCoeffs(material.youngsModulus, material.poissonRatio);
  const K0 = new Float64Array(36);
  for (let i = 0; i < 6; i++) {
    const b0i = B[i];
    const b1i = B[6 + i];
    const b2i = B[12 + i];
    const cb0 = c11 * b0i + c12 * b1i;
    const cb1 = c12 * b0i + c11 * b1i;
    const cb2 = c33 * b2i;
    const rowOff = i * 6;
    for (let j = 0; j < 6; j++) {
      K0[rowOff + j] = area * (cb0 * B[j] + cb1 * B[6 + j] + cb2 * B[12 + j]);
    }
  }

  return {
    K0,
    meta: {
      kind: 'cst',
      area,
      dmInv00,
      dmInv01,
      dmInv10,
      dmInv11,
      B,
    },
  };
}

/**
 * Compute corotational R = polarDecomp(F) and rotated stiffness K_rot = R~ K0 R~^T
 * plus internal restoring force f_int = -R~ K0 (R~^T x_e - X_e) for an nNode element.
 *
 * Workspace arrays avoid per-element heap allocation in the hot physics loop.
 */
export function corotationalElementStep(
  nNodes: number,
  K0: Float64Array,
  c: number,
  s: number,
  xe: Float64Array,
  Xe: Float64Array,
  rotDisp: Float64Array,
  fLocal: Float64Array,
  fOut: Float64Array,
  KrotOut: Float64Array
): void {
  const nDof = nNodes * 2;

  // rotDisp = R^T * x_e - X_e
  // R^T = [[c, s], [-s, c]]
  for (let a = 0; a < nNodes; a++) {
    const i = a * 2;
    const x = xe[i];
    const y = xe[i + 1];
    rotDisp[i] = c * x + s * y - Xe[i];
    rotDisp[i + 1] = -s * x + c * y - Xe[i + 1];
  }

  // fLocal = -K0 * rotDisp
  for (let i = 0; i < nDof; i++) {
    let sum = 0;
    const rowOff = i * nDof;
    for (let j = 0; j < nDof; j++) {
      sum += K0[rowOff + j] * rotDisp[j];
    }
    fLocal[i] = -sum;
  }

  // fOut = R * fLocal  (R = [[c, -s], [s, c]])
  for (let a = 0; a < nNodes; a++) {
    const i = a * 2;
    const fx = fLocal[i];
    const fy = fLocal[i + 1];
    fOut[i] = c * fx - s * fy;
    fOut[i + 1] = s * fx + c * fy;
  }

  // KrotOut = R~ * K0 * R~^T (2x2 block rotation)
  const cc = c * c;
  const ss = s * s;
  const cs = c * s;
  for (let a = 0; a < nNodes; a++) {
    const r0 = a * 2;
    for (let b = 0; b < nNodes; b++) {
      const c0 = b * 2;
      const k00 = K0[r0 * nDof + c0];
      const k01 = K0[r0 * nDof + c0 + 1];
      const k10 = K0[(r0 + 1) * nDof + c0];
      const k11 = K0[(r0 + 1) * nDof + c0 + 1];

      // M = R * K_ab
      const m00 = c * k00 - s * k10;
      const m01 = c * k01 - s * k11;
      const m10 = s * k00 + c * k10;
      const m11 = s * k01 + c * k11;

      // (R * K_ab) * R^T  (R^T = [[c, s], [-s, c]])
      KrotOut[r0 * nDof + c0] = m00 * c - m01 * s;
      KrotOut[r0 * nDof + c0 + 1] = m00 * s + m01 * c;
      KrotOut[(r0 + 1) * nDof + c0] = m10 * c - m11 * s;
      KrotOut[(r0 + 1) * nDof + c0 + 1] = m10 * s + m11 * c;
    }
  }
  void cc;
  void ss;
  void cs;
}

/**
 * Compute deformation gradient F at the center of a Q4 element.
 */
export function computeQ4CenterF(
  xe: Float64Array,
  meta: Q4Meta
): { f00: number; f01: number; f10: number; f11: number } {
  const { dNdX, dNdY } = meta;
  let f00 = 0;
  let f01 = 0;
  let f10 = 0;
  let f11 = 0;
  for (let a = 0; a < 4; a++) {
    const x = xe[a * 2];
    const y = xe[a * 2 + 1];
    const gx = dNdX[a];
    const gy = dNdY[a];
    f00 += x * gx;
    f01 += x * gy;
    f10 += y * gx;
    f11 += y * gy;
  }
  return { f00, f01, f10, f11 };
}

/**
 * Compute deformation gradient F = Ds * DmInv of a CST triangle.
 */
export function computeCSTF(
  xe: Float64Array,
  meta: CSTMeta
): { f00: number; f01: number; f10: number; f11: number } {
  const ds00 = xe[2] - xe[0];
  const ds10 = xe[3] - xe[1];
  const ds01 = xe[4] - xe[0];
  const ds11 = xe[5] - xe[1];
  return {
    f00: ds00 * meta.dmInv00 + ds01 * meta.dmInv10,
    f01: ds00 * meta.dmInv01 + ds01 * meta.dmInv11,
    f10: ds10 * meta.dmInv00 + ds11 * meta.dmInv10,
    f11: ds10 * meta.dmInv01 + ds11 * meta.dmInv11,
  };
}

/**
 * Compute corotational strain (exx, eyy, gammaXY) from F and polar rotation R=(c,s):
 *   eps = 0.5 * (R^T F + F^T R) - I
 */
export function corotationalStrainFromF(
  f00: number,
  f01: number,
  f10: number,
  f11: number,
  c: number,
  s: number
): { exx: number; eyy: number; gammaXY: number } {
  // U = R^T * F, R^T = [[c, s], [-s, c]]
  const u00 = c * f00 + s * f10;
  const u01 = c * f01 + s * f11;
  const u10 = -s * f00 + c * f10;
  const u11 = -s * f01 + c * f11;
  return {
    exx: u00 - 1,
    eyy: u11 - 1,
    gammaXY: u01 + u10,
  };
}
