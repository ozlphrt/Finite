export interface SymmetricSolver {
  readonly size: number;
  zero(): void;
  add(i: number, j: number, val: number): void;
  setDirichlet(dof: number): void;
  factorize(): boolean;
  solve(rhs: Float64Array, out: Float64Array): void;
  solveUnit(dof: number, out: Float64Array): void;
}

/**
 * Lower-triangular banded Cholesky solver for SPD matrices with half-bandwidth `b`.
 * Entry (i, j) with 0 <= i - j <= b is stored at data[i * stride + (i - j)],
 * where stride = b + 1.
 */
export class BandedCholesky implements SymmetricSolver {
  readonly size: number;
  readonly bandwidth: number;
  readonly stride: number;
  readonly data: Float64Array;
  private readonly y: Float64Array;

  constructor(size: number, bandwidth: number) {
    this.size = size;
    this.bandwidth = Math.min(bandwidth, Math.max(0, size - 1));
    this.stride = this.bandwidth + 1;
    this.data = new Float64Array(size * this.stride);
    this.y = new Float64Array(size);
  }

  zero(): void {
    this.data.fill(0);
  }

  add(i: number, j: number, val: number): void {
    if (val === 0) return;
    if (i < j) {
      const tmp = i;
      i = j;
      j = tmp;
    }
    const diff = i - j;
    if (diff > this.bandwidth) return;
    this.data[i * this.stride + diff] += val;
  }

  setDirichlet(dof: number): void {
    const stride = this.stride;
    const bw = this.bandwidth;
    const d = this.data;
    // Clear row entries (i = dof, j < dof)
    const jMin = Math.max(0, dof - bw);
    const rowOff = dof * stride;
    for (let j = jMin; j < dof; j++) {
      d[rowOff + (dof - j)] = 0;
    }
    // Clear column entries (i > dof, j = dof)
    const iMax = Math.min(this.size - 1, dof + bw);
    for (let i = dof + 1; i <= iMax; i++) {
      d[i * stride + (i - dof)] = 0;
    }
    // Set diagonal to 1
    d[rowOff] = 1.0;
  }

  factorize(): boolean {
    const n = this.size;
    const bw = this.bandwidth;
    const stride = this.stride;
    const d = this.data;
    let ok = true;

    for (let i = 0; i < n; i++) {
      const jStart = i > bw ? i - bw : 0;
      const rowI = i * stride;
      const offI = rowI + i;
      for (let j = jStart; j <= i; j++) {
        const rowJ = j * stride;
        const offJ = rowJ + j;
        let sum = d[offI - j];
        const kStart = i > bw ? i - bw : 0;
        for (let k = kStart; k < j; k++) {
          sum -= d[offI - k] * d[offJ - k];
        }
        if (i === j) {
          if (!(sum > 1e-12)) {
            ok = false;
            sum = 1e-12;
          }
          d[rowI] = Math.sqrt(sum);
        } else {
          d[offI - j] = sum / d[rowJ];
        }
      }
    }
    return ok;
  }

  solve(rhs: Float64Array, out: Float64Array): void {
    const n = this.size;
    const bw = this.bandwidth;
    const stride = this.stride;
    const d = this.data;
    const y = this.y;

    // Forward substitution: L y = rhs
    for (let i = 0; i < n; i++) {
      let sum = rhs[i];
      const jStart = i > bw ? i - bw : 0;
      const rowI = i * stride;
      const offI = rowI + i;
      for (let j = jStart; j < i; j++) {
        sum -= d[offI - j] * y[j];
      }
      y[i] = sum / d[rowI];
    }

    // Backward substitution: L^T out = y
    for (let i = n - 1; i >= 0; i--) {
      let sum = y[i];
      const jEnd = i + bw < n ? i + bw : n - 1;
      for (let j = i + 1; j <= jEnd; j++) {
        sum -= d[j * stride + (j - i)] * out[j];
      }
      out[i] = sum / d[i * stride];
    }
  }

  solveUnit(dof: number, out: Float64Array): void {
    const n = this.size;
    const bw = this.bandwidth;
    const stride = this.stride;
    const d = this.data;
    const y = this.y;

    for (let i = 0; i < dof; i++) {
      y[i] = 0;
    }

    // Forward substitution starting at `dof`
    y[dof] = 1.0 / d[dof * stride];
    for (let i = dof + 1; i < n; i++) {
      let sum = 0;
      const jStart = i - bw > dof ? i - bw : dof;
      const rowI = i * stride;
      const offI = rowI + i;
      for (let j = jStart; j < i; j++) {
        sum -= d[offI - j] * y[j];
      }
      y[i] = sum / d[rowI];
    }

    // Backward substitution: L^T out = y
    for (let i = n - 1; i >= 0; i--) {
      let sum = y[i];
      const jEnd = i + bw < n ? i + bw : n - 1;
      for (let j = i + 1; j <= jEnd; j++) {
        sum -= d[j * stride + (j - i)] * out[j];
      }
      out[i] = sum / d[i * stride];
    }
  }
}

/**
 * Dense lower-triangular Cholesky solver for small-to-medium SPD matrices
 * (e.g. stacked FEM blocks with 12-60 DOFs).
 */
export class DenseCholesky implements SymmetricSolver {
  readonly size: number;
  readonly data: Float64Array;
  private readonly y: Float64Array;

  constructor(size: number) {
    this.size = size;
    this.data = new Float64Array(size * size);
    this.y = new Float64Array(size);
  }

  zero(): void {
    this.data.fill(0);
  }

  add(i: number, j: number, val: number): void {
    if (val === 0) return;
    if (i < j) {
      const tmp = i;
      i = j;
      j = tmp;
    }
    this.data[i * this.size + j] += val;
  }

  setDirichlet(dof: number): void {
    const n = this.size;
    const d = this.data;
    const rowOff = dof * n;
    for (let j = 0; j < dof; j++) {
      d[rowOff + j] = 0;
    }
    for (let i = dof + 1; i < n; i++) {
      d[i * n + dof] = 0;
    }
    d[rowOff + dof] = 1.0;
  }

  factorize(): boolean {
    const n = this.size;
    const d = this.data;
    let ok = true;

    for (let i = 0; i < n; i++) {
      const rowI = i * n;
      for (let j = 0; j <= i; j++) {
        const rowJ = j * n;
        let sum = d[rowI + j];
        for (let k = 0; k < j; k++) {
          sum -= d[rowI + k] * d[rowJ + k];
        }
        if (i === j) {
          if (!(sum > 1e-12)) {
            ok = false;
            sum = 1e-12;
          }
          d[rowI + i] = Math.sqrt(sum);
        } else {
          d[rowI + j] = sum / d[rowJ + j];
        }
      }
    }
    return ok;
  }

  solve(rhs: Float64Array, out: Float64Array): void {
    const n = this.size;
    const d = this.data;
    const y = this.y;

    for (let i = 0; i < n; i++) {
      let sum = rhs[i];
      const rowI = i * n;
      for (let j = 0; j < i; j++) {
        sum -= d[rowI + j] * y[j];
      }
      y[i] = sum / d[rowI + i];
    }

    for (let i = n - 1; i >= 0; i--) {
      let sum = y[i];
      for (let j = i + 1; j < n; j++) {
        sum -= d[j * n + i] * out[j];
      }
      out[i] = sum / d[i * n + i];
    }
  }

  solveUnit(dof: number, out: Float64Array): void {
    const n = this.size;
    const d = this.data;
    const y = this.y;

    for (let i = 0; i < dof; i++) {
      y[i] = 0;
    }

    y[dof] = 1.0 / d[dof * n + dof];
    for (let i = dof + 1; i < n; i++) {
      let sum = 0;
      const rowI = i * n;
      for (let j = dof; j < i; j++) {
        sum -= d[rowI + j] * y[j];
      }
      y[i] = sum / d[rowI + i];
    }

    for (let i = n - 1; i >= 0; i--) {
      let sum = y[i];
      for (let j = i + 1; j < n; j++) {
        sum -= d[j * n + i] * out[j];
      }
      out[i] = sum / d[i * n + i];
    }
  }
}

/**
 * Compute per-row smallest non-zero column index for a Skyline (variable-bandwidth)
 * symmetric matrix from a list of connected DOF pairs.
 */
export function computeSkylineProfile(numDofs: number, pairs: [number, number][]): Int32Array {
  const firstCol = new Int32Array(numDofs);
  for (let i = 0; i < numDofs; i++) {
    firstCol[i] = i;
  }
  for (let p = 0; p < pairs.length; p++) {
    let a = pairs[p][0];
    let b = pairs[p][1];
    if (a < b) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    if (b < firstCol[a]) {
      firstCol[a] = b;
    }
  }
  return firstCol;
}

/**
 * Variable-bandwidth (Skyline/Profile) lower-triangular Cholesky solver.
 * Stores row i entries for columns j in [firstCol[i], i] contiguously at
 * data[rowOffsets[i] + (j - firstCol[i])].
 *
 * Ideal for coupled Q4 continuum decks (narrow banded block) joined to
 * arbitrary sparse truss/cable/pier nodes appended after the deck DOFs.
 */
export class SkylineCholesky implements SymmetricSolver {
  readonly size: number;
  readonly firstCol: Int32Array;
  readonly rowOffsets: Int32Array;
  readonly data: Float64Array;
  private readonly y: Float64Array;

  constructor(size: number, firstCol: Int32Array) {
    this.size = size;
    this.firstCol = firstCol;
    this.rowOffsets = new Int32Array(size);
    let total = 0;
    for (let i = 0; i < size; i++) {
      const fc = firstCol[i] <= i ? (firstCol[i] >= 0 ? firstCol[i] : 0) : i;
      this.firstCol[i] = fc;
      this.rowOffsets[i] = total;
      total += i - fc + 1;
    }
    this.data = new Float64Array(total);
    this.y = new Float64Array(size);
  }

  zero(): void {
    this.data.fill(0);
  }

  add(i: number, j: number, val: number): void {
    if (val === 0) return;
    if (i < j) {
      const tmp = i;
      i = j;
      j = tmp;
    }
    const fc = this.firstCol[i];
    if (j < fc) return;
    this.data[this.rowOffsets[i] + (j - fc)] += val;
  }

  setDirichlet(dof: number): void {
    const d = this.data;
    const ro = this.rowOffsets;
    const fc = this.firstCol;
    const n = this.size;

    // Zero row `dof` (j < dof)
    const rStart = ro[dof];
    const rowLen = dof - fc[dof];
    for (let k = 0; k < rowLen; k++) {
      d[rStart + k] = 0;
    }
    // Zero column `dof` (i > dof where firstCol[i] <= dof)
    for (let i = dof + 1; i < n; i++) {
      const fci = fc[i];
      if (fci <= dof) {
        d[ro[i] + (dof - fci)] = 0;
      }
    }
    // Diagonal = 1
    d[rStart + rowLen] = 1.0;
  }

  factorize(): boolean {
    const n = this.size;
    const d = this.data;
    const ro = this.rowOffsets;
    const fc = this.firstCol;
    let ok = true;

    for (let i = 0; i < n; i++) {
      const fci = fc[i];
      const baseI = ro[i] - fci;
      for (let j = fci; j <= i; j++) {
        const fcj = fc[j];
        const baseJ = ro[j] - fcj;
        const kStart = fci > fcj ? fci : fcj;
        let sum = d[baseI + j];
        for (let k = kStart; k < j; k++) {
          sum -= d[baseI + k] * d[baseJ + k];
        }
        if (i === j) {
          if (!(sum > 1e-12)) {
            ok = false;
            sum = 1e-12;
          }
          d[baseI + i] = Math.sqrt(sum);
        } else {
          d[baseI + j] = sum / d[baseJ + j];
        }
      }
    }
    return ok;
  }

  solve(rhs: Float64Array, out: Float64Array): void {
    const n = this.size;
    const d = this.data;
    const ro = this.rowOffsets;
    const fc = this.firstCol;
    const y = this.y;

    // Forward substitution: L y = rhs
    for (let i = 0; i < n; i++) {
      const fci = fc[i];
      const baseI = ro[i] - fci;
      let sum = rhs[i];
      for (let j = fci; j < i; j++) {
        sum -= d[baseI + j] * y[j];
      }
      y[i] = sum / d[baseI + i];
    }

    // Backward substitution: L^T out = y (column-oriented scatter)
    out.set(y);
    for (let i = n - 1; i >= 0; i--) {
      const fci = fc[i];
      const baseI = ro[i] - fci;
      const xi = out[i] / d[baseI + i];
      out[i] = xi;
      for (let j = fci; j < i; j++) {
        out[j] -= d[baseI + j] * xi;
      }
    }
  }

  solveUnit(dof: number, out: Float64Array): void {
    const n = this.size;
    const d = this.data;
    const ro = this.rowOffsets;
    const fc = this.firstCol;
    const y = this.y;

    for (let i = 0; i < dof; i++) {
      y[i] = 0;
    }
    y[dof] = 1.0 / d[ro[dof] + (dof - fc[dof])];
    for (let i = dof + 1; i < n; i++) {
      const fci = fc[i];
      const baseI = ro[i] - fci;
      const jStart = fci > dof ? fci : dof;
      let sum = 0;
      for (let j = jStart; j < i; j++) {
        sum -= d[baseI + j] * y[j];
      }
      y[i] = sum / d[baseI + i];
    }

    out.set(y);
    for (let i = n - 1; i >= 0; i--) {
      const fci = fc[i];
      const baseI = ro[i] - fci;
      const xi = out[i] / d[baseI + i];
      out[i] = xi;
      for (let j = fci; j < i; j++) {
        out[j] -= d[baseI + j] * xi;
      }
    }
  }
}
