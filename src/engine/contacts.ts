import type { FEMBody } from './types';

export const SPECULATIVE_MARGIN = 0.032;
export const AABB_MARGIN = 0.035;
const DEDUP_DIST_SQ = 0.04 * 0.04;

export interface Contact {
  /** Deterministic cache key for warm-starting */
  key: string;
  bodyA: FEMBody;
  nodeA: number;
  /** null if contacting a static world plane (floor or side wall) */
  bodyB: FEMBody | null;
  edgeV1: number;
  edgeV2: number;
  /** Parameter t in [0, 1] along edge (edgeV1 -> edgeV2) */
  t: number;
  /** Unit normal pointing from B (or wall) toward A */
  nx: number;
  ny: number;
  /** Signed distance: negative = penetrating, positive = speculative gap */
  gap: number;
  /** World contact point (on A) */
  px: number;
  py: number;
  /** Combined Coulomb friction coefficient */
  friction: number;
}

export function updateBodyAABB(body: FEMBody): void {
  const pos = body.pos;
  const n = body.numNodes;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 2];
    const y = pos[i * 2 + 1];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  body.aabb.minX = minX;
  body.aabb.minY = minY;
  body.aabb.maxX = maxX;
  body.aabb.maxY = maxY;
}

function pointInTri(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number
): boolean {
  const c1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  const c2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
  const c3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
  return c1 >= -1e-9 && c2 >= -1e-9 && c3 >= -1e-9;
}

function pointInBody(px: number, py: number, body: FEMBody): boolean {
  const { aabb, pos, elements, numElements, elementType } = body;
  if (px < aabb.minX || px > aabb.maxX || py < aabb.minY || py > aabb.maxY) {
    return false;
  }

  if (elementType === 'q4') {
    for (let e = 0; e < numElements; e++) {
      const i0 = elements[e * 4];
      const i1 = elements[e * 4 + 1];
      const i2 = elements[e * 4 + 2];
      const i3 = elements[e * 4 + 3];
      const x0 = pos[i0 * 2];
      const y0 = pos[i0 * 2 + 1];
      const x1 = pos[i1 * 2];
      const y1 = pos[i1 * 2 + 1];
      const x2 = pos[i2 * 2];
      const y2 = pos[i2 * 2 + 1];
      const x3 = pos[i3 * 2];
      const y3 = pos[i3 * 2 + 1];
      const eminX = x0 < x1 ? (x0 < x2 ? (x0 < x3 ? x0 : x3) : (x2 < x3 ? x2 : x3)) : (x1 < x2 ? (x1 < x3 ? x1 : x3) : (x2 < x3 ? x2 : x3));
      const emaxX = x0 > x1 ? (x0 > x2 ? (x0 > x3 ? x0 : x3) : (x2 > x3 ? x2 : x3)) : (x1 > x2 ? (x1 > x3 ? x1 : x3) : (x2 > x3 ? x2 : x3));
      if (px < eminX || px > emaxX) continue;
      const eminY = y0 < y1 ? (y0 < y2 ? (y0 < y3 ? y0 : y3) : (y2 < y3 ? y2 : y3)) : (y1 < y2 ? (y1 < y3 ? y1 : y3) : (y2 < y3 ? y2 : y3));
      const emaxY = y0 > y1 ? (y0 > y2 ? (y0 > y3 ? y0 : y3) : (y2 > y3 ? y2 : y3)) : (y1 > y2 ? (y1 > y3 ? y1 : y3) : (y2 > y3 ? y2 : y3));
      if (py < eminY || py > emaxY) continue;
      if (pointInTri(px, py, x0, y0, x1, y1, x2, y2) || pointInTri(px, py, x0, y0, x2, y2, x3, y3)) {
        return true;
      }
    }
    return false;
  }

  for (let e = 0; e < numElements; e++) {
    const i0 = elements[e * 3];
    const i1 = elements[e * 3 + 1];
    const i2 = elements[e * 3 + 2];
    const x0 = pos[i0 * 2];
    const y0 = pos[i0 * 2 + 1];
    const x1 = pos[i1 * 2];
    const y1 = pos[i1 * 2 + 1];
    const x2 = pos[i2 * 2];
    const y2 = pos[i2 * 2 + 1];
    const eminX = x0 < x1 ? (x0 < x2 ? x0 : x2) : (x1 < x2 ? x1 : x2);
    const emaxX = x0 > x1 ? (x0 > x2 ? x0 : x2) : (x1 > x2 ? x1 : x2);
    if (px < eminX || px > emaxX) continue;
    const eminY = y0 < y1 ? (y0 < y2 ? y0 : y2) : (y1 < y2 ? y1 : y2);
    const emaxY = y0 > y1 ? (y0 > y2 ? y0 : y2) : (y1 > y2 ? y1 : y2);
    if (py < eminY || py > emaxY) continue;
    if (pointInTri(px, py, x0, y0, x1, y1, x2, y2)) {
      return true;
    }
  }
  return false;
}

function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { qx: number; qy: number; t: number; distSq: number } {
  const ex = bx - ax;
  const ey = by - ay;
  const lenSq = ex * ex + ey * ey;
  let t = 0;
  if (lenSq > 1e-12) {
    t = ((px - ax) * ex + (py - ay) * ey) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const qx = ax + t * ex;
  const qy = ay + t * ey;
  const dx = px - qx;
  const dy = py - qy;
  return { qx, qy, t, distSq: dx * dx + dy * dy };
}

function testVerticesAgainstBody(
  bodyA: FEMBody,
  bodyB: FEMBody,
  pairContacts: Contact[]
): void {
  const aPos = bodyA.pos;
  const bPos = bodyB.pos;
  const bEdges = bodyB.boundaryEdges;
  const numEdges = bEdges.length / 2;
  const bAabb = bodyB.aabb;
  const friction = Math.sqrt(bodyA.material.friction * bodyB.material.friction);

  const minX = bAabb.minX - SPECULATIVE_MARGIN;
  const maxX = bAabb.maxX + SPECULATIVE_MARGIN;
  const minY = bAabb.minY - SPECULATIVE_MARGIN;
  const maxY = bAabb.maxY + SPECULATIVE_MARGIN;

  for (let i = 0; i < bodyA.boundaryNodes.length; i++) {
    const nodeA = bodyA.boundaryNodes[i];
    const px = aPos[nodeA * 2];
    const py = aPos[nodeA * 2 + 1];

    if (px < minX || px > maxX || py < minY || py > maxY) continue;

    let bestDistSq = Infinity;
    let bestE = -1;
    let bestT = 0;
    let bestQx = 0;
    let bestQy = 0;
    let bestV1 = 0;
    let bestV2 = 0;
    let bestOutNx = 0;
    let bestOutNy = 1;

    for (let e = 0; e < numEdges; e++) {
      const v1 = bEdges[e * 2];
      const v2 = bEdges[e * 2 + 1];
      const ax = bPos[v1 * 2];
      const ay = bPos[v1 * 2 + 1];
      const bx = bPos[v2 * 2];
      const by = bPos[v2 * 2 + 1];
      const res = closestPointOnSegment(px, py, ax, ay, bx, by);
      if (res.distSq < bestDistSq) {
        bestDistSq = res.distSq;
        bestE = e;
        bestT = res.t;
        bestQx = res.qx;
        bestQy = res.qy;
        bestV1 = v1;
        bestV2 = v2;
        const ex = bx - ax;
        const ey = by - ay;
        const elen = Math.hypot(ex, ey);
        if (elen > 1e-12) {
          // CCW outward normal
          bestOutNx = ey / elen;
          bestOutNy = -ex / elen;
        }
      }
    }

    if (bestE === -1) continue;
    const dist = Math.sqrt(bestDistSq);
    const dxToEdge = px - bestQx;
    const dyToEdge = py - bestQy;
    const alignEdge = dxToEdge * bestOutNx + dyToEdge * bestOutNy;
    const maybeInside = dist < 0.14 && alignEdge <= 0.05 * dist;
    const inside = maybeInside ? pointInBody(px, py, bodyB) : false;

    let nx: number;
    let ny: number;
    let gap: number;

    if (inside) {
      gap = -dist;
      if (dist > 1e-9) {
        nx = (bestQx - px) / dist;
        ny = (bestQy - py) / dist;
      } else {
        nx = bestOutNx;
        ny = bestOutNy;
      }
    } else {
      if (dist >= SPECULATIVE_MARGIN) continue;
      if (dist > 1e-9) {
        const dx = px - bestQx;
        const dy = py - bestQy;
        const align = dx * bestOutNx + dy * bestOutNy;
        if (align < -0.05 * dist) continue;
        if (bestT > 0.001 && bestT < 0.999) {
          nx = bestOutNx;
          ny = bestOutNy;
        } else {
          nx = dx / dist;
          ny = dy / dist;
        }
      } else {
        nx = bestOutNx;
        ny = bestOutNy;
      }
      gap = dist;
    }

    pairContacts.push({
      key: `${bodyA.id}:${nodeA}:${bodyB.id}:${bestE}`,
      bodyA,
      nodeA,
      bodyB,
      edgeV1: bestV1,
      edgeV2: bestV2,
      t: bestT,
      nx,
      ny,
      gap,
      px,
      py,
      friction,
    });
  }
}

function deduplicateContacts(candidates: Contact[], out: Contact[]): void {
  // Keep deepest gap when two contacts for the same pair are very close
  candidates.sort((a, b) => a.gap - b.gap);
  const kept: Contact[] = [];
  for (const c of candidates) {
    let duplicate = false;
    for (const k of kept) {
      const dx = c.px - k.px;
      const dy = c.py - k.py;
      if (dx * dx + dy * dy < DEDUP_DIST_SQ && c.nx * k.nx + c.ny * k.ny > 0.7) {
        duplicate = true;
        break;
      }
    }
    if (!duplicate) {
      kept.push(c);
      out.push(c);
    }
  }
}

export function detectContacts(
  bodies: FEMBody[],
  floorY: number,
  wallX: number
): Contact[] {
  for (let i = 0; i < bodies.length; i++) {
    updateBodyAABB(bodies[i]);
  }

  const contacts: Contact[] = [];
  const wallFriction = 0.65;

  // Floor and side wall contacts for non-shelf bodies
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.isShelf) continue;
    const pos = b.pos;
    const fric = Math.sqrt(b.material.friction * wallFriction);

    for (let k = 0; k < b.boundaryNodes.length; k++) {
      const node = b.boundaryNodes[k];
      const px = pos[node * 2];
      const py = pos[node * 2 + 1];

      const floorGap = py - floorY;
      if (floorGap < SPECULATIVE_MARGIN) {
        contacts.push({
          key: `${b.id}:${node}:floor`,
          bodyA: b,
          nodeA: node,
          bodyB: null,
          edgeV1: -1,
          edgeV2: -1,
          t: 0,
          nx: 0,
          ny: 1,
          gap: floorGap,
          px,
          py,
          friction: fric,
        });
      }

      const leftGap = px - (-wallX);
      if (leftGap < SPECULATIVE_MARGIN) {
        contacts.push({
          key: `${b.id}:${node}:wallL`,
          bodyA: b,
          nodeA: node,
          bodyB: null,
          edgeV1: -1,
          edgeV2: -1,
          t: 0,
          nx: 1,
          ny: 0,
          gap: leftGap,
          px,
          py,
          friction: fric * 0.4,
        });
      }

      const rightGap = wallX - px;
      if (rightGap < SPECULATIVE_MARGIN) {
        contacts.push({
          key: `${b.id}:${node}:wallR`,
          bodyA: b,
          nodeA: node,
          bodyB: null,
          edgeV1: -1,
          edgeV2: -1,
          t: 0,
          nx: -1,
          ny: 0,
          gap: rightGap,
          px,
          py,
          friction: fric * 0.4,
        });
      }
    }
  }

  // Body-body contacts
  const pairCandidates: Contact[] = [];
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (
        a.aabb.maxX + AABB_MARGIN < b.aabb.minX ||
        b.aabb.maxX + AABB_MARGIN < a.aabb.minX ||
        a.aabb.maxY + AABB_MARGIN < b.aabb.minY ||
        b.aabb.maxY + AABB_MARGIN < a.aabb.minY
      ) {
        continue;
      }
      pairCandidates.length = 0;
      testVerticesAgainstBody(a, b, pairCandidates);
      testVerticesAgainstBody(b, a, pairCandidates);
      if (pairCandidates.length > 0) {
        deduplicateContacts(pairCandidates, contacts);
      }
    }
  }

  return contacts;
}
