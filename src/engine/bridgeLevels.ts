import type {
  BridgeJoint,
  BridgeLevel,
  BridgeMember,
  ConvoyEntry,
  DeckStation,
  MemberMaterialId,
  TemplateId,
} from './bridgeTypes';

/** Full 9-vehicle fleet sent on every scenario from lightest/fastest to heaviest/slowest. */
const FULL_FLEET_CONVOY: ConvoyEntry[] = [
  { kind: 'car', delaySec: 0.0 },
  { kind: 'pickup', delaySec: 1.8 },
  { kind: 'ambulance', delaySec: 3.8 },
  { kind: 'bus', delaySec: 6.2 },
  { kind: 'fire-truck', delaySec: 9.2 },
  { kind: 'dump-truck', delaySec: 12.4 },
  { kind: 'mixer', delaySec: 15.8 },
  { kind: 'semi', delaySec: 19.6 },
  { kind: 'crane', delaySec: 24.4 },
];

export const BRIDGE_LEVELS: BridgeLevel[] = [
  {
    id: 'creek',
    name: '1. Creek Crossing',
    shortName: '1. Creek',
    description: '18 m span with a center riverbed pad. Full 9-vehicle fleet (1.5 t → 34 t).',
    span: 18,
    canyonDepth: 5.4,
    waterY: -4.0,
    budget: 12000,
    defaultDeckMaterial: 'concrete',
    defaultTemplate: 'pier',
    stationCount: 2,
    convoy: FULL_FLEET_CONVOY,
    anchors: [
      { x: -14, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -11.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -9, y: -2.5, kind: 'cliff' },
      { x: 0, y: -4.5, kind: 'riverbed', label: 'Pier Pad' },
      { x: 9, y: -2.5, kind: 'cliff' },
      { x: 11.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: 14, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    ],
  },
  {
    id: 'river',
    name: '2. River Valley',
    shortName: '2. River',
    description: '24 m highway crossing. Full 9-vehicle fleet (1.5 t → 34 t).',
    span: 24,
    canyonDepth: 6.2,
    waterY: -4.6,
    budget: 24000,
    defaultDeckMaterial: 'timber',
    defaultTemplate: 'warren',
    defaultMemberMaterial: 'timber',
    stationCount: 3,
    convoy: FULL_FLEET_CONVOY,
    anchors: [
      { x: -17, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -14.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -12, y: -3.0, kind: 'cliff' },
      { x: 0, y: -5.2, kind: 'riverbed', label: 'Pier Pad' },
      { x: 12, y: -3.0, kind: 'cliff' },
      { x: 14.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: 17, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    ],
  },
  {
    id: 'emergency',
    name: '3. Rescue Corridor',
    shortName: '3. Rescue',
    description: '22 m emergency crossing with twin offset riverbed pads. Full 9-vehicle fleet (1.5 t → 34 t).',
    span: 22,
    canyonDepth: 5.8,
    waterY: -4.2,
    budget: 24000,
    defaultDeckMaterial: 'concrete',
    defaultTemplate: 'pratt',
    stationCount: 4,
    convoy: FULL_FLEET_CONVOY,
    anchors: [
      { x: -16, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -13.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -11, y: -2.8, kind: 'cliff' },
      { x: -3.67, y: -4.8, kind: 'riverbed', label: 'Pier Pad' },
      { x: 3.67, y: -4.8, kind: 'riverbed', label: 'Pier Pad' },
      { x: 11, y: -2.8, kind: 'cliff' },
      { x: 13.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: 16, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    ],
  },
  {
    id: 'canyon',
    name: '4. Deep Canyon',
    shortName: '4. Canyon',
    description: '28 m gorge with NO river piers. Full 9-vehicle fleet (1.5 t → 34 t).',
    span: 28,
    canyonDepth: 7.4,
    waterY: -6.0,
    budget: 36000,
    defaultDeckMaterial: 'concrete',
    defaultTemplate: 'arch',
    stationCount: 10,
    convoy: FULL_FLEET_CONVOY,
    anchors: [
      { x: -19, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -16.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -14, y: -3.0, kind: 'cliff' },
      { x: -14, y: -5.5, kind: 'cliff' },
      { x: 14, y: -3.0, kind: 'cliff' },
      { x: 14, y: -5.5, kind: 'cliff' },
      { x: 16.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: 19, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    ],
  },
  {
    id: 'gorge',
    name: '5. Granite Gorge',
    shortName: '5. Gorge',
    description: '26 m sheer gorge with NO river piers. Full 9-vehicle fleet (1.5 t → 34 t).',
    span: 26,
    canyonDepth: 7.8,
    waterY: -6.4,
    budget: 34000,
    defaultDeckMaterial: 'concrete',
    defaultTemplate: 'howe',
    stationCount: 10,
    convoy: FULL_FLEET_CONVOY,
    anchors: [
      { x: -18, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -15.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -13, y: -3.0, kind: 'cliff' },
      { x: -13, y: -5.6, kind: 'cliff' },
      { x: 13, y: -3.0, kind: 'cliff' },
      { x: 13, y: -5.6, kind: 'cliff' },
      { x: 15.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: 18, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    ],
  },
  {
    id: 'harbor',
    name: '6. Harbor Channel',
    shortName: '6. Harbor',
    description: '26 m coastal shipping channel with NO river piers. Full 9-vehicle fleet (1.5 t → 34 t).',
    span: 26,
    canyonDepth: 6.0,
    waterY: -3.2,
    budget: 42000,
    defaultDeckMaterial: 'steel',
    defaultTemplate: 'tied-arch',
    stationCount: 10,
    convoy: FULL_FLEET_CONVOY,
    anchors: [
      { x: -18, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -15.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -13, y: -2.6, kind: 'cliff' },
      { x: 13, y: -2.6, kind: 'cliff' },
      { x: 15.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: 18, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    ],
  },
  {
    id: 'freight',
    name: '7. Heavy Freight',
    shortName: '7. Freight',
    description: '28 m cable-stayed steel crossing. Full 9-vehicle fleet (1.5 t → 34 t).',
    span: 28,
    canyonDepth: 7.2,
    waterY: -5.6,
    budget: 54000,
    defaultDeckMaterial: 'steel',
    defaultTemplate: 'cable-stayed',
    stationCount: 10,
    convoy: FULL_FLEET_CONVOY,
    anchors: [
      { x: -19, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -16.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -14, y: -3.0, kind: 'cliff' },
      { x: 0, y: -6.0, kind: 'riverbed', label: 'Pier Pad' },
      { x: 14, y: -3.0, kind: 'cliff' },
      { x: 16.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: 19, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    ],
  },
  {
    id: 'strait',
    name: '8. Coastal Strait',
    shortName: '8. Strait',
    description: '30 m long-span suspension crossing. Full 9-vehicle fleet (1.5 t → 34 t).',
    span: 30,
    canyonDepth: 7.4,
    waterY: -4.2,
    budget: 62000,
    defaultDeckMaterial: 'steel',
    defaultTemplate: 'suspension',
    stationCount: 10,
    convoy: FULL_FLEET_CONVOY,
    anchors: [
      { x: -20, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -17.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -15, y: -3.2, kind: 'cliff' },
      { x: 0, y: -6.2, kind: 'riverbed', label: 'Pier Pad' },
      { x: 15, y: -3.2, kind: 'cliff' },
      { x: 17.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: 20, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    ],
  },
  {
    id: 'quarry',
    name: '9. Quarry Mega Haul',
    shortName: '9. Quarry',
    description: '24 m extreme heavy-haul span. Full 9-vehicle fleet (1.5 t → 34 t).',
    span: 24,
    canyonDepth: 6.4,
    waterY: -5.0,
    budget: 44000,
    defaultDeckMaterial: 'steel',
    defaultTemplate: 'warren',
    stationCount: 8,
    convoy: FULL_FLEET_CONVOY,
    anchors: [
      { x: -17, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -14.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -12, y: -3.0, kind: 'cliff' },
      { x: -4, y: -5.4, kind: 'riverbed', label: 'Pier Pad' },
      { x: 4, y: -5.4, kind: 'riverbed', label: 'Pier Pad' },
      { x: 12, y: -3.0, kind: 'cliff' },
      { x: 14.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: 17, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    ],
  },
  {
    id: 'sandbox',
    name: '10. Free Sandbox',
    shortName: '10. Sandbox',
    description: '28 m crossing with unlimited budget, 3 river pads & full 9-vehicle fleet (1.5 t → 34 t).',
    span: 28,
    canyonDepth: 6.4,
    waterY: -4.8,
    budget: Infinity,
    defaultDeckMaterial: 'concrete',
    defaultTemplate: 'warren',
    stationCount: 10,
    convoy: FULL_FLEET_CONVOY,
    anchors: [
      { x: -19, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -16.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: -14, y: -3.0, kind: 'cliff' },
      { x: -7, y: -5.4, kind: 'riverbed' },
      { x: 0, y: -5.4, kind: 'riverbed' },
      { x: 7, y: -5.4, kind: 'riverbed' },
      { x: 14, y: -3.0, kind: 'cliff' },
      { x: 16.5, y: 0, kind: 'cliff', label: 'Bank Anchor' },
      { x: 19, y: 0, kind: 'cliff', label: 'Bank Anchor' },
    ],
  },
];

export function getLevelById(id: string): BridgeLevel {
  return BRIDGE_LEVELS.find((l) => l.id === id) ?? BRIDGE_LEVELS[1];
}

export interface TemplateResult {
  freeJoints: BridgeJoint[];
  members: BridgeMember[];
}

export function buildTemplateMembers(
  level: BridgeLevel,
  templateId: TemplateId,
  topStations: DeckStation[],
  botStations: DeckStation[],
  anchorJoints: BridgeJoint[],
  getDeckStationJoint: (st: DeckStation) => BridgeJoint,
  allocJointId: () => number,
  allocMemberId: () => number
): TemplateResult {
  const freeJoints: BridgeJoint[] = [];
  const members: BridgeMember[] = [];

  if (templateId === 'none' || topStations.length < 3 || botStations.length < 3) {
    return { freeJoints, members };
  }

  const addFreeJoint = (x: number, y: number): BridgeJoint => {
    const j: BridgeJoint = {
      id: allocJointId(),
      x,
      y,
      fixed: false,
      kind: 'free',
    };
    freeJoints.push(j);
    return j;
  };

  const addMember = (a: BridgeJoint, b: BridgeJoint, materialId: MemberMaterialId) => {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 0.05) return;
    members.push({
      id: allocMemberId(),
      jointA: a.id,
      jointB: b.id,
      materialId,
      restLength: L,
      broken: false,
      stress: 0,
      strain: 0,
      utilization: 0,
      axialForce: 0,
      slack: false,
      breakFlash: 0,
    });
  };

  const n = topStations.length - 1;

  const findNearestAnchor = (
    tx: number,
    ty: number,
    belowRoadOnly = false
  ): BridgeJoint | null => {
    let best: BridgeJoint | null = null;
    let bestD = Infinity;
    for (const a of anchorJoints) {
      if (belowRoadOnly && a.y >= -0.5) continue;
      const d = Math.hypot(a.x - tx, a.y - ty);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  };

  const buildTwinBankTowers = (
    halfSpan: number,
    towerH: number
  ): { leftTop: BridgeJoint; rightTop: BridgeJoint } => {
    const jLeftBase = getDeckStationJoint(topStations[0]);
    const jRightBase = getDeckStationJoint(topStations[n]);
    const leftTop = addFreeJoint(jLeftBase.x, jLeftBase.y + towerH);
    const rightTop = addFreeJoint(jRightBase.x, jRightBase.y + towerH);

    // Front reinforced-concrete pylons seated on abutment foundations
    addMember(jLeftBase, leftTop, 'pier');
    addMember(jRightBase, rightTop, 'pier');

    // Left bank inland anchors sorted closest-to-abutment first
    const leftBankAnchors = anchorJoints
      .filter((a) => a.x < -halfSpan - 0.5 && Math.abs(a.y) < 0.5)
      .sort((a, b) => b.x - a.x);
    if (leftBankAnchors.length >= 1) {
      const leftInner = leftBankAnchors[0];
      const leftBackTop = addFreeJoint(leftInner.x, leftInner.y + towerH);
      addMember(leftInner, leftBackTop, 'pier');
      addMember(leftBackTop, leftTop, 'steel');
      addMember(leftBackTop, jLeftBase, 'steel');
      addMember(leftInner, leftTop, 'cable');
      for (let i = 1; i < leftBankAnchors.length; i++) {
        addMember(leftBankAnchors[i], leftBackTop, 'cable');
        addMember(leftBankAnchors[i], leftTop, 'cable');
      }
    }

    // Right bank inland anchors sorted closest-to-abutment first
    const rightBankAnchors = anchorJoints
      .filter((a) => a.x > halfSpan + 0.5 && Math.abs(a.y) < 0.5)
      .sort((a, b) => a.x - b.x);
    if (rightBankAnchors.length >= 1) {
      const rightInner = rightBankAnchors[0];
      const rightBackTop = addFreeJoint(rightInner.x, rightInner.y + towerH);
      addMember(rightInner, rightBackTop, 'pier');
      addMember(rightTop, rightBackTop, 'steel');
      addMember(rightBackTop, jRightBase, 'steel');
      addMember(rightInner, rightTop, 'cable');
      for (let i = 1; i < rightBankAnchors.length; i++) {
        addMember(rightBankAnchors[i], rightBackTop, 'cable');
        addMember(rightBankAnchors[i], rightTop, 'cable');
      }
    }

    return { leftTop, rightTop };
  };

  const addSymmetricCenterPier = (anchor: BridgeJoint): void => {
    if (n % 2 === 0) {
      addMember(anchor, getDeckStationJoint(botStations[n / 2]), 'pier');
    } else {
      const leftMid = (n - 1) / 2;
      const rightMid = (n + 1) / 2;
      addMember(anchor, getDeckStationJoint(botStations[leftMid]), 'pier');
      addMember(anchor, getDeckStationJoint(botStations[rightMid]), 'pier');
    }
  };

  const addSymmetricBayDiagonals = (
    k: number,
    bayCount: number,
    leftTop: BridgeJoint,
    rightTop: BridgeJoint,
    leftDeck: BridgeJoint,
    rightDeck: BridgeJoint
  ): void => {
    if (2 * k < bayCount - 1) {
      addMember(leftTop, rightDeck, 'steel');
    } else if (2 * k > bayCount - 1) {
      addMember(rightTop, leftDeck, 'steel');
    } else {
      addMember(leftTop, rightDeck, 'steel');
      addMember(rightTop, leftDeck, 'steel');
    }
  };

  if (templateId === 'pier') {
    const riverPads = anchorJoints
      .filter((a) => a.y < -0.5 && Math.abs(a.x) < level.span * 0.45)
      .sort((a, b) => a.x - b.x);
    if (riverPads.length === 1) {
      const centerAnchor = riverPads[0];
      addSymmetricCenterPier(centerAnchor);
      // Symmetric flanking knee braces reaching 1 and 2 stations out on each side
      if (n % 2 === 0) {
        const mid = n / 2;
        for (const offset of [1, 2]) {
          if (mid - offset >= 1 && mid + offset <= n - 1) {
            addMember(centerAnchor, getDeckStationJoint(botStations[mid - offset]), 'steel');
            addMember(centerAnchor, getDeckStationJoint(botStations[mid + offset]), 'steel');
          }
        }
      } else {
        const leftMid = (n - 1) / 2;
        const rightMid = (n + 1) / 2;
        for (const offset of [1, 2]) {
          if (leftMid - offset >= 1 && rightMid + offset <= n - 1) {
            addMember(centerAnchor, getDeckStationJoint(botStations[leftMid - offset]), 'steel');
            addMember(centerAnchor, getDeckStationJoint(botStations[rightMid + offset]), 'steel');
          }
        }
      }
    } else if (riverPads.length >= 2) {
      const pairCount = Math.floor(riverPads.length / 2);
      for (let i = 0; i < pairCount; i++) {
        const leftPad = riverPads[i];
        const rightPad = riverPads[riverPads.length - 1 - i];
        let bestIdx = 1;
        let bestD = Infinity;
        for (let s = 1; s < Math.max(2, Math.floor(n / 2) + 1); s++) {
          const d = Math.abs(botStations[s].x - leftPad.x);
          if (d < bestD) {
            bestD = d;
            bestIdx = s;
          }
        }
        const mirrorIdx = n - bestIdx;
        addMember(leftPad, getDeckStationJoint(botStations[bestIdx]), 'pier');
        addMember(rightPad, getDeckStationJoint(botStations[mirrorIdx]), 'pier');
        if (bestIdx - 1 >= 1 && mirrorIdx + 1 <= n - 1) {
          addMember(leftPad, getDeckStationJoint(botStations[bestIdx - 1]), 'steel');
          addMember(rightPad, getDeckStationJoint(botStations[mirrorIdx + 1]), 'steel');
        }
      }
      if (riverPads.length % 2 === 1) {
        addSymmetricCenterPier(riverPads[pairCount]);
      }
    } else {
      const leftA = findNearestAnchor(-level.span * 0.5, -3.0, true);
      const rightA = findNearestAnchor(level.span * 0.5, -3.0, true);
      if (leftA) {
        addMember(leftA, getDeckStationJoint(botStations[1]), 'pier');
        if (n >= 4) addMember(leftA, getDeckStationJoint(botStations[2]), 'steel');
      }
      if (rightA) {
        addMember(rightA, getDeckStationJoint(botStations[n - 1]), 'pier');
        if (n >= 4) addMember(rightA, getDeckStationJoint(botStations[n - 2]), 'steel');
      }
    }
  } else if (templateId === 'warren') {
    const h = Math.min(4.2, Math.max(2.6, level.span * 0.16));
    const topJoints: BridgeJoint[] = [];
    for (let i = 0; i < n; i++) {
      const a = topStations[i];
      const b = topStations[i + 1];
      const mx = 0.5 * (a.x + b.x);
      topJoints.push(addFreeJoint(mx, a.y + h));
    }
    for (let i = 0; i < topJoints.length - 1; i++) {
      addMember(topJoints[i], topJoints[i + 1], 'steel');
    }
    for (let i = 0; i < n; i++) {
      addMember(getDeckStationJoint(topStations[i]), topJoints[i], 'steel');
      addMember(topJoints[i], getDeckStationJoint(topStations[i + 1]), 'steel');
    }
    // Optional center support if there's a riverbed pad on Creek
    const centerAnchor = findNearestAnchor(0, -level.canyonDepth, true);
    if (centerAnchor && Math.abs(centerAnchor.x) < 0.8 && level.id === 'creek') {
      addSymmetricCenterPier(centerAnchor);
    }
  } else if (templateId === 'arch') {
    const halfSpan = level.span * 0.5;
    const leftCliff =
      findNearestAnchor(-halfSpan, -3.0, true) ?? findNearestAnchor(-halfSpan, -5.0, true);
    const rightCliff =
      findNearestAnchor(halfSpan, -3.0, true) ?? findNearestAnchor(halfSpan, -5.0, true);
    const springY = leftCliff ? Math.min(leftCliff.y, rightCliff ? rightCliff.y : leftCliff.y) : -3.2;
    const archRise = Math.max(1.8, Math.abs(springY) - 1.1);

    const archNodes: BridgeJoint[] = [];
    for (let i = 1; i < n; i++) {
      const st = botStations[i];
      const u = st.x / halfSpan;
      const y = springY + archRise * (1 - u * u);
      archNodes.push(addFreeJoint(st.x, Math.min(st.y - 0.55, y)));
    }

    if (leftCliff && archNodes.length > 0) {
      addMember(leftCliff, archNodes[0], 'steel');
    }
    for (let i = 0; i < archNodes.length - 1; i++) {
      addMember(archNodes[i], archNodes[i + 1], 'steel');
    }
    if (rightCliff && archNodes.length > 0) {
      addMember(archNodes[archNodes.length - 1], rightCliff, 'steel');
    }

    for (let i = 0; i < archNodes.length; i++) {
      const jDeck = getDeckStationJoint(botStations[i + 1]);
      addMember(archNodes[i], jDeck, 'steel');
      if (i + 1 < archNodes.length) {
        const jNextDeck = getDeckStationJoint(botStations[i + 2]);
        addSymmetricBayDiagonals(i, archNodes.length - 1, archNodes[i], archNodes[i + 1], jDeck, jNextDeck);
      }
    }
    if (leftCliff) {
      addMember(leftCliff, getDeckStationJoint(botStations[1]), 'steel');
    }
    if (rightCliff) {
      addMember(rightCliff, getDeckStationJoint(botStations[n - 1]), 'steel');
    }
  } else if (templateId === 'cable-stayed') {
    const halfSpan = level.span * 0.5;
    const towerH = Math.min(6.2, Math.max(4.6, level.span * 0.22));
    const { leftTop, rightTop } = buildTwinBankTowers(halfSpan, towerH);

    // Fan cables across both halves of the deck
    const halfFloor = Math.floor(n / 2);
    const halfCeil = Math.ceil(n / 2);
    for (let i = 1; i < n; i++) {
      const jDeck = getDeckStationJoint(topStations[i]);
      if (i <= halfFloor) {
        addMember(leftTop, jDeck, 'cable');
      }
      if (i >= halfCeil) {
        addMember(rightTop, jDeck, 'cable');
      }
    }

    // Central riverbed concrete pier when available
    const centerAnchor = findNearestAnchor(0, -level.canyonDepth, true);
    if (centerAnchor && Math.abs(centerAnchor.x) < 0.8) {
      addSymmetricCenterPier(centerAnchor);
    }
  } else if (templateId === 'pratt') {
    const h = Math.min(4.2, Math.max(2.6, level.span * 0.16));
    const topJoints: BridgeJoint[] = [];
    for (let i = 1; i < n; i++) {
      const st = topStations[i];
      topJoints.push(addFreeJoint(st.x, st.y + h));
    }
    if (topJoints.length > 0) {
      // Inclined portal end posts
      addMember(getDeckStationJoint(topStations[0]), topJoints[0], 'steel');
      addMember(getDeckStationJoint(topStations[n]), topJoints[topJoints.length - 1], 'steel');
      // Top chord & vertical posts
      for (let k = 0; k < topJoints.length; k++) {
        addMember(getDeckStationJoint(topStations[k + 1]), topJoints[k], 'steel');
        if (k + 1 < topJoints.length) {
          addMember(topJoints[k], topJoints[k + 1], 'steel');
        }
      }
      // Diagonals sloping symmetrically toward midspan (X-brace at exact center bay)
      for (let k = 0; k < topJoints.length - 1; k++) {
        addSymmetricBayDiagonals(
          k,
          topJoints.length - 1,
          topJoints[k],
          topJoints[k + 1],
          getDeckStationJoint(topStations[k + 1]),
          getDeckStationJoint(topStations[k + 2])
        );
      }
    }
  } else if (templateId === 'howe') {
    const halfSpan = level.span * 0.5;
    const d = Math.min(3.2, Math.max(2.1, level.canyonDepth * 0.44));
    const botJoints: BridgeJoint[] = [];
    for (let i = 1; i < n; i++) {
      const st = botStations[i];
      botJoints.push(addFreeJoint(st.x, st.y - d));
    }
    if (botJoints.length > 0) {
      addMember(getDeckStationJoint(botStations[0]), botJoints[0], 'steel');
      addMember(getDeckStationJoint(botStations[n]), botJoints[botJoints.length - 1], 'steel');

      const leftCliff = findNearestAnchor(-halfSpan, -3.0, true);
      const rightCliff = findNearestAnchor(halfSpan, -3.0, true);
      if (leftCliff) addMember(leftCliff, botJoints[0], 'steel');
      if (rightCliff) addMember(rightCliff, botJoints[botJoints.length - 1], 'steel');

      for (let k = 0; k < botJoints.length; k++) {
        addMember(getDeckStationJoint(botStations[k + 1]), botJoints[k], 'steel');
        if (k + 1 < botJoints.length) {
          addMember(botJoints[k], botJoints[k + 1], 'steel');
        }
      }
      for (let k = 0; k < botJoints.length - 1; k++) {
        addSymmetricBayDiagonals(
          k,
          botJoints.length - 1,
          botJoints[k],
          botJoints[k + 1],
          getDeckStationJoint(botStations[k + 1]),
          getDeckStationJoint(botStations[k + 2])
        );
      }
    }
  } else if (templateId === 'tied-arch') {
    const halfSpan = level.span * 0.5;
    const archH = Math.min(5.2, Math.max(3.4, level.span * 0.2));
    const archNodes: BridgeJoint[] = [];
    for (let i = 1; i < n; i++) {
      const st = topStations[i];
      const u = st.x / halfSpan;
      const y = Math.max(1.2, archH * (1 - u * u));
      archNodes.push(addFreeJoint(st.x, y));
    }
    if (archNodes.length > 0) {
      // Steel parabolic arch rib
      addMember(getDeckStationJoint(topStations[0]), archNodes[0], 'steel');
      for (let k = 0; k < archNodes.length - 1; k++) {
        addMember(archNodes[k], archNodes[k + 1], 'steel');
      }
      addMember(archNodes[archNodes.length - 1], getDeckStationJoint(topStations[n]), 'steel');

      // Vertical cable suspenders
      for (let k = 0; k < archNodes.length; k++) {
        addMember(archNodes[k], getDeckStationJoint(topStations[k + 1]), 'cable');
      }
      // Light steel web diagonals for asymmetric live-load stability
      for (let k = 0; k < archNodes.length - 1; k++) {
        addSymmetricBayDiagonals(
          k,
          archNodes.length - 1,
          archNodes[k],
          archNodes[k + 1],
          getDeckStationJoint(topStations[k + 1]),
          getDeckStationJoint(topStations[k + 2])
        );
      }
    }
  } else if (templateId === 'suspension') {
    const halfSpan = level.span * 0.5;
    const towerH = Math.min(6.4, Math.max(4.6, level.span * 0.23));
    const { leftTop, rightTop } = buildTwinBankTowers(halfSpan, towerH);

    // Parabolic main suspension catenary cable
    const sag = towerH * 0.72;
    const catNodes: BridgeJoint[] = [];
    for (let i = 1; i < n; i++) {
      const st = topStations[i];
      const u = st.x / halfSpan;
      const y = towerH - sag + sag * u * u;
      catNodes.push(addFreeJoint(st.x, y));
    }
    if (catNodes.length > 0) {
      addMember(leftTop, catNodes[0], 'cable');
      for (let k = 0; k < catNodes.length - 1; k++) {
        addMember(catNodes[k], catNodes[k + 1], 'cable');
      }
      addMember(catNodes[catNodes.length - 1], rightTop, 'cable');

      // Vertical cable suspenders
      for (let k = 0; k < catNodes.length; k++) {
        addMember(catNodes[k], getDeckStationJoint(topStations[k + 1]), 'cable');
      }
    }

    // Brooklyn-Bridge-style diagonal stiffening cable stays
    addMember(leftTop, getDeckStationJoint(topStations[1]), 'cable');
    if (n >= 4) {
      addMember(leftTop, getDeckStationJoint(topStations[2]), 'cable');
      addMember(rightTop, getDeckStationJoint(topStations[n - 2]), 'cable');
    }
    addMember(rightTop, getDeckStationJoint(topStations[n - 1]), 'cable');

    // Central riverbed concrete pier when available
    const centerAnchor = findNearestAnchor(0, -level.canyonDepth, true);
    if (centerAnchor && Math.abs(centerAnchor.x) < 0.8) {
      addSymmetricCenterPier(centerAnchor);
    }
  }

  return { freeJoints, members };
}
