import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BrokenBridgeIcon,
  CashStackIcon,
  DeckSwatchIcon,
  getVehicleWeightTier,
  InlineIcon,
  MaterialSwatchIcon,
  ShopPictogram,
  StationsMiniIcon,
  SupportsPreviewSvg,
  TemplateMiniIcon,
  TrophyBannerIcon,
  VehiclePictogram,
} from './components/BridgePictograms';
import {
  DECK_MATERIAL_LIST,
  MEMBER_MATERIAL_LIST,
  MEMBER_MATERIALS,
  SUPPORT_POINT_COST,
  VEHICLE_LIST,
  VEHICLE_SPECS,
} from './engine/bridgeMaterials';
import type {
  BridgeTelemetry,
  BridgeTool,
  DeckMaterialId,
  TemplateId,
  VehicleKind,
} from './engine/bridgeTypes';
import { BridgeWorld } from './engine/bridgeWorld';
import { VehicleAudioEngine } from './audio/vehicleAudio';
import { DemoTour, unlockDemoAudio, type DemoScene } from './components/DemoTour';
import {
  BONUS_CONVOY_TIERS,
  BONUS_TOLL_SCALE,
  buildBonusRoundCoaching,
  calcBonusConvoyReward,
  calcBonusMaintenanceBill,
  calcBoundaryKicker,
  calcMainCollapseFee,
  calcSafeBetOpportunity,
  CAREER_SHOP_ITEMS,
  CAREER_STORAGE_KEY,
  clearSavedBridgeForContract,
  createEmptyBonusUsage,
  createInitialBonusUsageForContract,
  CURATED_CONTRACT_COUNT,
  EMERGENCY_LOAN_AMOUNT,
  EMERGENCY_LOAN_THRESHOLD,
  exportFullSaveBundle,
  getAvailableCountForTier,
  getBonusVehicleToll,
  getConservativeCapForTier,
  getContractById,
  getContractPayout,
  CAREER_CONTRACTS,
  getConvoySizeMultiplier,
  getDeckMaterialShopId,
  getEndlessContract,
  getHighestUnlockedEndlessIndex,
  getLatestMilestoneContractId,
  getMemberMaterialShopId,
  getNextContract,
  getNextLightestConvoyKg,
  getShopItem,
  getTemplateShopId,
  hasCareerProgress,
  importFullSaveBundle,
  isBonusTierPlayable,
  isContractUnlocked,
  isDeckMaterialUnlocked,
  isEndlessContractId,
  isLocalStorageAvailable,
  isMemberMaterialUnlocked,
  isTemplateUnlocked,
  isVehicleUsedInTier,
  loadBackupFromIDB,
  loadCareerState,
  loadLocalSession,
  loadSavedBridges,
  makeEndlessContractId,
  markLighterSoloVehiclesCleared,
  parseEndlessIndex,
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
  summarizeFleet,
  takeEmergencyLoan,
  type BonusUsageByTier,
  type CareerShopItemId,
  type CareerState,
  type GameMode,
  type SafeBetOpportunity,
} from './engine/career';
import type { VizMode } from './engine/types';
import {
  computeBridgeViewport,
  getStaticDpr,
  getTargetDpr,
  renderBridgeWorld,
  renderStaticBackgroundIfNeeded,
  type ViewportTransform,
} from './renderer/bridgeRenderer';

const CAREER_TEMPLATE_OPTIONS: { id: TemplateId; label: string; short: string }[] = [
  { id: 'pier', label: 'Pier & Brace', short: 'Pier' },
  { id: 'warren', label: 'Warren Truss', short: 'Warren' },
  { id: 'pratt', label: 'Pratt Truss', short: 'Pratt' },
  { id: 'howe', label: 'Under-Deck Truss', short: 'Howe' },
  { id: 'arch', label: 'Under-Deck Arch', short: 'Arch' },
  { id: 'tied-arch', label: 'Bowstring Arch', short: 'Bowstring' },
  { id: 'cable-stayed', label: 'Cable-Stayed', short: 'Cable' },
  { id: 'suspension', label: 'Suspension', short: 'Susp.' },
];

type SettlementModalState =
  | null
  | { kind: 'main-collapse'; buildCost: number; cleanupFee: number }
  | {
      kind: 'bonus-collapse';
      buildCost: number;
      baseNetProfit: number;
      forfeitedBonus: number;
      maintenanceBill: number;
    }
  | {
      kind: 'cash-out';
      contractId: string;
      baseNetProfit: number;
      bonusEarned: number;
      totalProfit: number;
    };

function formatCash(amount: number): string {
  const abs = Math.abs(Math.round(amount)).toLocaleString();
  return amount < 0 ? `-$${abs}` : `$${abs}`;
}

function formatLoadTons(kg: number): string {
  if (kg <= 0) return '0 t';
  const t = Math.round(kg / 100) / 10;
  return `${t % 1 === 0 ? t.toFixed(0) : t.toFixed(1)} t`;
}

function formatSignedCash(amount: number): string {
  const abs = Math.abs(Math.round(amount)).toLocaleString();
  return amount >= 0 ? `+$${abs}` : `-$${abs}`;
}

const MEMBER_STRENGTH: Record<string, number> = {
  timber: 2,
  masonry: 3,
  pier: 3,
  steel: 4,
  corten: 5,
  cable: 4,
};
const DECK_STRENGTH: Record<string, number> = {
  timber: 1,
  concrete: 2,
  composite: 3,
  steel: 4,
};

export default function App() {
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<BridgeWorld | null>(null);
  const vpRef = useRef<ViewportTransform | null>(null);
  const audioRef = useRef<VehicleAudioEngine | null>(null);
  if (!audioRef.current) {
    audioRef.current = new VehicleAudioEngine();
  }
  const [initialSession] = useState(() => loadLocalSession());
  const [muted, setMuted] = useState<boolean>(initialSession.muted);
  const [demoActive, setDemoActive] = useState<boolean>(false);
  const demoActiveRef = useRef<boolean>(false);
  demoActiveRef.current = demoActive;
  const [demoScene, setDemoScene] = useState<DemoScene | null>(null);
  const [demoShowcaseView, setDemoShowcaseView] = useState<boolean>(false);
  const demoShowcaseRef = useRef<boolean>(false);
  demoShowcaseRef.current = demoShowcaseView;
  const [welcomeOpen, setWelcomeOpen] = useState<boolean>(true);
  const welcomeOpenRef = useRef<boolean>(true);
  welcomeOpenRef.current = welcomeOpen;

  const [gameMode, setGameMode] = useState<GameMode>(initialSession.gameMode);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [career, setCareer] = useState<CareerState>(() => loadCareerState());
  const [briefingOpen, setBriefingOpen] = useState<boolean>(false);
  const [contractSigned, setContractSigned] = useState<boolean>(false);
  const [confirmWelcomeReset, setConfirmWelcomeReset] = useState<boolean>(false);
  const contractLocked = gameMode === 'career' && (briefingOpen || !contractSigned);
  const contractLockedRef = useRef<boolean>(contractLocked);
  contractLockedRef.current = contractLocked;
  const [shopOpen, setShopOpen] = useState<boolean>(false);
  const [budgetModalOpen, setBudgetModalOpen] = useState<boolean>(false);
  const [costPanelOpen, setCostPanelOpen] = useState<boolean>(true);
  const [animatedBudgetLeft, setAnimatedBudgetLeft] = useState<number>(0);
  const [budgetDeltaBadge, setBudgetDeltaBadge] = useState<{ amount: number; key: number } | null>(null);
  const prevBudgetLeftRef = useRef<number | null>(null);
  const budgetDeltaTimerRef = useRef<number | null>(null);
  const budgetAnimRafRef = useRef<number | null>(null);
  const [shopToast, setShopToast] = useState<string | null>(null);
  const [bonusPhaseActive, setBonusPhaseActive] = useState<boolean>(false);
  const [bonusUsage, setBonusUsage] = useState<BonusUsageByTier>(() => createEmptyBonusUsage());
  const [bonusTier, setBonusTier] = useState<number>(1);
  const [bonusHistoryByTier, setBonusHistoryByTier] = useState<Record<number, VehicleKind[][]>>({});
  const [dismissedCoachTiers, setDismissedCoachTiers] = useState<number[]>([]);
  const [stagedBonusVehicles, setStagedBonusVehicles] = useState<VehicleKind[]>([]);
  const [safeBetPending, setSafeBetPending] = useState<{
    tier: number;
    kinds: VehicleKind[];
    loadKg: number;
    safeReward: number;
    provenCapKg: number;
    opportunity: SafeBetOpportunity;
  } | null>(null);
  const [skipSafeBetModal, setSkipSafeBetModal] = useState<boolean>(false);
  const bonusTierRef = useRef<number>(1);
  bonusTierRef.current = bonusTier;
  const bonusHistoryRef = useRef<Record<number, VehicleKind[][]>>(bonusHistoryByTier);
  bonusHistoryRef.current = bonusHistoryByTier;
  const preCollapseBonusRef = useRef<{
    contractId: string;
    baseNetProfit: number;
    bonusUsage: BonusUsageByTier;
    bonusTier: number;
    bonusHistoryByTier: Record<number, VehicleKind[][]>;
    maxPassedLoadKg: number;
    maxPassedByTierKg: Record<number, number>;
  } | null>(null);
  const maxPassedLoadRef = useRef<number>(0);
  const [contractBaseNetProfit, setContractBaseNetProfit] = useState<number>(0);
  const [settlementModal, setSettlementModal] = useState<SettlementModalState>(null);
  const [confirmResetCareer, setConfirmResetCareer] = useState<boolean>(false);
  const [contractsModalOpen, setContractsModalOpen] = useState<boolean>(false);

  if (!worldRef.current) {
    // Monumental, solid, live hybrid mega-bridge for the Welcome screen
    const w = new BridgeWorld('strait', 'high');
    w.loadWelcomeShowcase();
    worldRef.current = w;
  } else if (Object.getPrototypeOf(worldRef.current) !== BridgeWorld.prototype) {
    Object.setPrototypeOf(worldRef.current, BridgeWorld.prototype);
  }

  const vizMode: VizMode = 'vonMises';
  const [activeTool, setActiveTool] = useState<BridgeTool>('timber');
  type MaterialApplyScope = 'all' | 'top' | 'under' | 'single';
  const [materialScope, setMaterialScope] = useState<MaterialApplyScope>('all');
  const [deckMaterialId, setDeckMaterialId] = useState<DeckMaterialId>(
    () => worldRef.current!.deckMaterialId
  );
  const [stationCount, setStationCount] = useState<number>(() => worldRef.current!.stationCount);
  const [paused, setPaused] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1.0);
  const [collapseModalOpen, setCollapseModalOpen] = useState<boolean>(false);
  const [spotlightLab, setSpotlightLab] = useState<boolean>(false);
  type PanelSectionKey = 'template' | 'buildMat' | 'deckMat' | 'stations';
  const [activePanelTab, setActivePanelTab] = useState<PanelSectionKey | null>(() =>
    typeof window !== 'undefined' && window.innerHeight <= 560 ? null : 'template'
  );
  const [renderedPanelTab, setRenderedPanelTab] = useState<PanelSectionKey>('template');
  useEffect(() => {
    if (activePanelTab !== null) setRenderedPanelTab(activePanelTab);
  }, [activePanelTab]);
  const togglePanelTab = (key: PanelSectionKey) =>
    setActivePanelTab((prev) => (prev === key ? null : key));
  const prevOutcomeRef = useRef<BridgeTelemetry['outcome']>('idle');
  const spotlightTimerRef = useRef<number | null>(null);

  const [telemetry, setTelemetry] = useState<BridgeTelemetry>(() =>
    worldRef.current!.getTelemetry(60)
  );

  const careerRef = useRef(career);
  careerRef.current = career;
  const gameModeRef = useRef(gameMode);
  gameModeRef.current = gameMode;
  const bonusPhaseRef = useRef(bonusPhaseActive);
  bonusPhaseRef.current = bonusPhaseActive;
  const baseProfitRef = useRef(contractBaseNetProfit);
  baseProfitRef.current = contractBaseNetProfit;
  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;
  const shopToastTimerRef = useRef<number | null>(null);

  const bonusUsageRef = useRef<BonusUsageByTier>(bonusUsage);
  bonusUsageRef.current = bonusUsage;
  const mutedRef = useRef<boolean>(muted);
  mutedRef.current = muted;
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;

  const persistCurrentBridge = useCallback(() => {
    if (
      gameModeRef.current !== 'career' ||
      welcomeOpenRef.current ||
      demoActiveRef.current ||
      demoShowcaseRef.current
    ) {
      return;
    }
    const world = worldRef.current;
    if (!world) return;
    saveBridgeForContract(world.level.id, world.exportSetupSnapshot(zoomRef.current));
  }, []);

  const buildLocalSessionSnapshot = useCallback(() => {
    const world = worldRef.current;
    const activeBonus =
      bonusPhaseRef.current &&
      gameModeRef.current === 'career' &&
      world &&
      !demoActiveRef.current &&
      !demoShowcaseRef.current
        ? {
            contractId: world.level.id,
            baseNetProfit: baseProfitRef.current,
            bonusPot: world.bonusTollsEarned,
            bonusUsage: bonusUsageRef.current,
            bonusTier: bonusTierRef.current,
            bonusHistoryByTier: bonusHistoryRef.current,
            maxPassedLoadKg: world.maxPassedConvoyLoadKg || 0,
            maxPassedByTierKg: { ...world.maxPassedByTierKg },
          }
        : null;
    return {
      muted: mutedRef.current,
      gameMode: gameModeRef.current,
      activeBonus,
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    if (welcomeOpen) return;
    saveCareerState(career);
  }, [career, welcomeOpen]);

  // Hydrate backup progress from IndexedDB if localStorage & cookies are empty
  useEffect(() => {
    if (hasCareerProgress(careerRef.current) || Object.keys(loadSavedBridges()).length > 0) return;
    let cancelled = false;
    loadBackupFromIDB()
      .then((backup) => {
        if (cancelled) return;
        let restored = false;
        if (backup.career && hasCareerProgress(backup.career)) {
          saveCareerState(backup.career);
          careerRef.current = backup.career;
          setCareer(backup.career);
          restored = true;
        }
        if (backup.bridges && Object.keys(backup.bridges).length > 0) {
          for (const [cid, snap] of Object.entries(backup.bridges)) {
            saveBridgeForContract(cid, snap);
          }
          restored = true;
        }
        if (backup.session?.activeBonus) {
          saveLocalSession(backup.session);
          restored = true;
        }
        if (restored) {
          setCareer((c) => ({ ...c }));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (welcomeOpen || demoActive || demoShowcaseView) return;
    saveLocalSession(buildLocalSessionSnapshot());
  }, [
    muted,
    gameMode,
    bonusPhaseActive,
    bonusUsage,
    bonusTier,
    bonusHistoryByTier,
    contractBaseNetProfit,
    telemetry.bonusTollsEarned,
    telemetry.maxPassedConvoyLoadKg,
    welcomeOpen,
    demoActive,
    demoShowcaseView,
    buildLocalSessionSnapshot,
  ]);

  useEffect(() => {
    const flush = () => {
      saveCareerState(careerRef.current);
      persistCurrentBridge();
      if (!welcomeOpenRef.current && !demoActiveRef.current && !demoShowcaseRef.current) {
        saveLocalSession(buildLocalSessionSnapshot());
      }
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, [persistCurrentBridge, buildLocalSessionSnapshot]);

  // Keep career state synced across tabs on the same origin
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === CAREER_STORAGE_KEY || e.key === null) {
        const next = loadCareerState();
        careerRef.current = next;
        setCareer(next);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // When a Solo (1x) bonus vehicle crosses, also clear all lighter vehicles for Solo (1x) only
  const passedSoloKey = telemetry.passedSoloBonusKinds.join(',');
  useEffect(() => {
    if (!bonusPhaseActive || !passedSoloKey) return;
    const kinds = passedSoloKey.split(',') as VehicleKind[];
    setBonusUsage((prev) => {
      let next = prev;
      for (const kind of kinds) {
        next = markLighterSoloVehiclesCleared(next, kind);
      }
      if (next !== prev && bonusTier === 1 && !isBonusTierPlayable(next, 1)) {
        const nextPlayable = BONUS_CONVOY_TIERS.find((t) => t > 1 && isBonusTierPlayable(next, t));
        if (nextPlayable) setBonusTier(nextPlayable);
      }
      return next;
    });
  }, [bonusPhaseActive, passedSoloKey, bonusTier]);

  const optsRef = useRef({
    vizMode,
    colorScaleMode: 'yield' as const,
    activeTool,
    showMesh: true,
    showStressTicks: false,
    showGhost: true,
    showReactions: false,
    paused,
    panelOpen: !(welcomeOpen || demoShowcaseView),
    zoom,
  });
  optsRef.current = {
    vizMode,
    colorScaleMode: 'yield' as const,
    activeTool,
    showMesh: true,
    showStressTicks: false,
    showGhost: true,
    showReactions: false,
    paused,
    panelOpen: !(welcomeOpen || demoShowcaseView),
    zoom,
  };

  const pointerWorldRef = useRef<{ x: number; y: number } | null>(null);
  const pointerOverRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const bgCanvas = bgCanvasRef.current;
    const canvas = canvasRef.current;
    if (!bgCanvas || !canvas) return;
    const bgCtx = bgCanvas.getContext('2d', { alpha: false });
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!bgCtx || !ctx) return;

    const FIXED_DT = 1 / 60;
    let rafId = 0;
    let lastTime = performance.now();
    let accum = 0;
    let fpsAccum = 0;
    let fpsFrames = 0;
    let currentFps = 60;
    let simEma = 0;
    let drawEma = 0;
    let telemetryTimer = 0;
    let viewW = 1;
    let viewH = 1;
    let staticKey = '';
    const SHOWCASE_FLEET: VehicleKind[] = [
      'bus',
      'pickup',
      'semi',
      'car',
      'fire-truck',
      'dump-truck',
      'ambulance',
      'mixer',
      'crane',
    ];
    let welcomeSpawnTimer = 0;
    let showcaseIdx = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      const w = Math.max(1, Math.round(parent ? parent.clientWidth : window.innerWidth));
      const h = Math.max(1, Math.round(parent ? parent.clientHeight : window.innerHeight));
      viewW = w;
      viewH = h;

      const sDpr = getStaticDpr();
      if (bgCanvas.width !== Math.round(w * sDpr) || bgCanvas.height !== Math.round(h * sDpr)) {
        bgCanvas.width = Math.round(w * sDpr);
        bgCanvas.height = Math.round(h * sDpr);
        staticKey = '';
      }
      bgCtx.setTransform(sDpr, 0, 0, sDpr, 0, 0);

      const dpr = getTargetDpr(w, h);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const world = worldRef.current!;
      const opts = optsRef.current;
      vpRef.current = computeBridgeViewport(
        w,
        h,
        world.level.span,
        world.level.canyonDepth,
        opts.panelOpen,
        opts.zoom
      );
      world.visibleLeftWorldX = vpRef.current.screenToWorldX(0);
      world.visibleRightWorldX = vpRef.current.screenToWorldX(w);
    };

    resize();
    window.addEventListener('resize', resize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      ro = new ResizeObserver(resize);
      ro.observe(canvas.parentElement);
    }

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const world = worldRef.current!;
      const opts = optsRef.current;

      let simMs = 0;
      if (!opts.paused && world.mode === 'test') {
        accum = Math.min(accum + Math.min(rawDt, 0.05), FIXED_DT * 2.5);
        const maxSteps = rawDt > 0.032 ? 1 : 2;
        const s0 = performance.now();
        let steps = 0;
        while (accum >= FIXED_DT && steps < maxSteps) {
          world.step(FIXED_DT, 1);
          accum -= FIXED_DT;
          steps++;
        }
        simMs = performance.now() - s0;
      } else {
        accum = 0;
      }
      const interpAlpha =
        !opts.paused && world.mode === 'test' ? Math.max(0, Math.min(1, accum / FIXED_DT)) : 1;

      if ((welcomeOpenRef.current || demoShowcaseRef.current) && world.mode === 'test') {
        welcomeSpawnTimer += rawDt;
        const active = world.vehicles.filter((v) => !v.passed && !v.crashed);
        const minX = active.reduce((m, v) => Math.min(m, v.x - v.spec.length * 0.5), Infinity);
        if (welcomeSpawnTimer >= 4.2 && active.length < 3 && minX > -12) {
          world.spawnShowcaseVehicle(SHOWCASE_FLEET[showcaseIdx++ % SHOWCASE_FLEET.length]);
          welcomeSpawnTimer = 0;
        }
      }

      const renderOpts = {
        vizMode: opts.vizMode,
        colorScaleMode: opts.colorScaleMode,
        activeTool: opts.activeTool,
        showMesh: opts.showMesh,
        showStressTicks: opts.showStressTicks,
        showGhost: opts.showGhost,
        showReactions: opts.showReactions,
        pointerWorld: pointerWorldRef.current,
        pointerOverCanvas: !contractLockedRef.current && pointerOverRef.current,
        dragStart: contractLockedRef.current ? null : dragStartRef.current,
        timeSec: now * 0.001,
        panelOpen: opts.panelOpen,
        zoom: opts.zoom,
        interpAlpha,
      };

      const d0 = performance.now();
      staticKey = renderStaticBackgroundIfNeeded(bgCtx, viewW, viewH, world, renderOpts, staticKey);
      vpRef.current = renderBridgeWorld(ctx, viewW, viewH, world, {
        ...renderOpts,
        skipBackground: true,
      });
      const drawMs = performance.now() - d0;
      simEma = simEma === 0 ? simMs : simEma + (simMs - simEma) * 0.15;
      drawEma = drawEma === 0 ? drawMs : drawEma + (drawMs - drawEma) * 0.15;

      fpsAccum += rawDt;
      fpsFrames++;
      if (fpsAccum >= 0.25) {
        currentFps = Math.round(fpsFrames / fpsAccum);
        fpsAccum = 0;
        fpsFrames = 0;
      }

      world.visibleLeftWorldX = vpRef.current.screenToWorldX(0);
      world.visibleRightWorldX = vpRef.current.screenToWorldX(viewW);

      audioRef.current?.update(world, opts.paused);

      telemetryTimer += rawDt;
      if (telemetryTimer >= 0.22) {
        telemetryTimer = 0;
        setTelemetry(world.getTelemetry(currentFps));
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      if (ro) ro.disconnect();
      audioRef.current?.dispose();
    };
  }, []);

  // Outcome transitions: settle Career contracts/bonuses or trigger Sandbox collapse modal
  useEffect(() => {
    if (welcomeOpenRef.current || demoShowcaseRef.current) return;
    const prev = prevOutcomeRef.current;
    prevOutcomeRef.current = telemetry.outcome;

    if (gameModeRef.current === 'career') {
      if (telemetry.outcome === 'passed' && prev === 'running' && !bonusPhaseRef.current) {
        const currentCareer = careerRef.current;
        const contractId = worldRef.current!.level.id;
        const res = settleMainContractPass(
          currentCareer,
          contractId,
          telemetryRef.current.cost,
          currentCareer.careerSeed
        );
        saveCareerState(res.state);
        careerRef.current = res.state;
        setCareer(res.state);
        setContractBaseNetProfit(res.netProfit);
        const contract = getContractById(contractId, currentCareer.careerSeed);
        const initialUsage = createInitialBonusUsageForContract(contract);
        setBonusUsage(initialUsage);
        const startTier = BONUS_CONVOY_TIERS.find((t) => isBonusTierPlayable(initialUsage, t)) ?? 2;
        setBonusTier(startTier);
        setBonusHistoryByTier({});
        setDismissedCoachTiers([]);
        setStagedBonusVehicles([]);
        setSafeBetPending(null);
        setSkipSafeBetModal(false);
        setBonusPhaseActive(true);
        setCollapseModalOpen(false);
        setSpotlightLab(false);
        return;
      }

      if (telemetry.outcome === 'failed' && prev !== 'failed') {
        const wasBonus = bonusPhaseRef.current || prev === 'passed';
        const costAtCollapse = telemetryRef.current.cost;
        const forfeited = worldRef.current!.bonusTollsEarned;
        const baseProfit = baseProfitRef.current;

        const timer = window.setTimeout(() => {
          if (wasBonus) {
            const res = settleBonusCollapse(careerRef.current, costAtCollapse, forfeited);
            saveCareerState(res.state);
            careerRef.current = res.state;
            setCareer(res.state);
            setBonusPhaseActive(false);
            setSafeBetPending(null);
            setSkipSafeBetModal(false);
            setSettlementModal({
              kind: 'bonus-collapse',
              buildCost: costAtCollapse,
              baseNetProfit: baseProfit,
              forfeitedBonus: res.forfeitedBonus,
              maintenanceBill: res.maintenanceBill,
            });
          } else {
            const res = settleMainContractCollapse(careerRef.current, costAtCollapse);
            saveCareerState(res.state);
            careerRef.current = res.state;
            setCareer(res.state);
            setActivePanelTab('buildMat');
            setSpotlightLab(true);
            setSettlementModal({
              kind: 'main-collapse',
              buildCost: costAtCollapse,
              cleanupFee: res.cleanupFee,
            });
          }
        }, wasBonus ? 1050 : 950);
        return () => window.clearTimeout(timer);
      }
      return;
    }

    // Sandbox flow
    if (telemetry.outcome === 'failed' && prev !== 'failed') {
      const timer = window.setTimeout(() => {
        setCollapseModalOpen(true);
        setActivePanelTab('buildMat');
        setSpotlightLab(true);
      }, 1100);
      return () => window.clearTimeout(timer);
    }
    if (telemetry.outcome !== 'failed') {
      setCollapseModalOpen(false);
    }
  }, [telemetry.outcome]);

  useEffect(() => {
    return () => {
      if (spotlightTimerRef.current !== null) window.clearTimeout(spotlightTimerRef.current);
      if (shopToastTimerRef.current !== null) window.clearTimeout(shopToastTimerRef.current);
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const world = worldRef.current!;
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        setCollapseModalOpen(false);
        setBudgetModalOpen(false);
        setSafeBetPending(null);
        setSpotlightLab(false);
        setBriefingOpen(false);
        setShopOpen(false);
        setSettlementModal(null);
      } else if (k === ' ') {
        if (briefingOpen || shopOpen || settlementModal) return;
        e.preventDefault();
        if (world.mode === 'build') {
          world.breakable = true;
          world.startTest(true);
        } else if (!bonusPhaseRef.current) {
          world.stopTest();
        }
        setTelemetry(world.getTelemetry(telemetry.fps));
      } else if ((e.ctrlKey || e.metaKey) && k === 'z') {
        e.preventDefault();
        world.undo();
        setTelemetry(world.getTelemetry(telemetry.fps));
      } else if (k === 'p') {
        setPaused((p) => !p);
      } else if (k === '1' || k === '2' || k === '3' || k === '4') {
        const map: Record<string, BridgeTool> = { '1': 'steel', '2': 'timber', '3': 'cable', '4': 'pier' };
        const chosen = map[k];
        if (gameModeRef.current === 'career' && chosen !== 'erase' && !isMemberMaterialUnlocked(careerRef.current, chosen)) {
          setShopOpen(true);
        } else {
          setActiveTool(chosen);
        }
      } else if (k === '5' || k === 'x') setActiveTool('erase');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [telemetry.fps, briefingOpen, shopOpen, settlementModal]);

  const clientToWorld = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    const vp = vpRef.current;
    if (!canvas || !vp) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: vp.screenToWorldX(clientX - rect.left),
      y: vp.screenToWorldY(clientY - rect.top),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const world = worldRef.current!;
    if (world.mode !== 'build') return;
    if (contractLocked) {
      showShopHint('✍ Sign the contract before placing materials');
      return;
    }
    const w = clientToWorld(e.clientX, e.clientY);
    if (!w) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerWorldRef.current = w;
    pointerOverRef.current = true;

    if (activeTool === 'erase') {
      world.removeMemberNear(w.x, w.y, 0.5);
      persistCurrentBridge();
      setTelemetry(world.getTelemetry(telemetry.fps));
      return;
    }

    dragStartRef.current = { x: w.x, y: w.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (contractLocked) return;
    const w = clientToWorld(e.clientX, e.clientY);
    if (!w) return;
    pointerWorldRef.current = w;
    pointerOverRef.current = true;
    const world = worldRef.current!;
    if (world.mode === 'build' && activeTool === 'erase' && e.buttons === 1) {
      if (world.removeMemberNear(w.x, w.y, 0.45)) {
        persistCurrentBridge();
        setTelemetry(world.getTelemetry(telemetry.fps));
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (contractLocked) {
      dragStartRef.current = null;
      return;
    }
    const world = worldRef.current!;
    if (world.mode === 'build' && dragStartRef.current && activeTool !== 'erase') {
      const start = dragStartRef.current;
      const end = clientToWorld(e.clientX, e.clientY);
      if (end) {
        if (Math.hypot(end.x - start.x, end.y - start.y) < 0.35) {
          const res = world.paintMemberNear(end.x, end.y, activeTool, 0.55);
          if (res.painted) {
            persistCurrentBridge();
            setTelemetry(world.getTelemetry(telemetry.fps));
          } else if (res.reason) {
            showShopHint(res.reason);
          }
        } else {
          if (world.addMember(start.x, start.y, end.x, end.y, activeTool)) {
            persistCurrentBridge();
            setTelemetry(world.getTelemetry(telemetry.fps));
          } else {
            const err = world.getMemberPlacementError(start.x, start.y, end.x, end.y, activeTool);
            if (err) showShopHint(err);
          }
        }
      }
    }
    dragStartRef.current = null;
  };

  const clearCollapseGuide = () => {
    setCollapseModalOpen(false);
    setBudgetModalOpen(false);
    setSettlementModal(null);
    setBonusPhaseActive(false);
    setBonusUsage(createEmptyBonusUsage());
    setBonusTier(1);
    setBonusHistoryByTier({});
    setDismissedCoachTiers([]);
    setStagedBonusVehicles([]);
    setSafeBetPending(null);
    setSkipSafeBetModal(false);
    preCollapseBonusRef.current = null;
    setSpotlightLab(false);
    if (spotlightTimerRef.current !== null) {
      window.clearTimeout(spotlightTimerRef.current);
      spotlightTimerRef.current = null;
    }
  };

  const showShopHint = (msg: string) => {
    setShopToast(msg);
    if (shopToastTimerRef.current !== null) window.clearTimeout(shopToastTimerRef.current);
    shopToastTimerRef.current = window.setTimeout(() => {
      setShopToast(null);
      shopToastTimerRef.current = null;
    }, 2200);
  };

  const loadCareerContract = (
    contractId: string,
    openBriefing = true,
    seedOverride?: number,
    restoreSaved = true
  ) => {
    clearCollapseGuide();
    audioRef.current?.stopAll();
    const useSeed = seedOverride ?? careerRef.current.careerSeed;
    const resolved = resolveProceduralContract(contractId, useSeed);
    const { contract, levelOverride } = resolved;
    const world = worldRef.current!;
    world.breakable = true;
    world.loadBareContract(
      contract.levelId,
      isDeckMaterialUnlocked(careerRef.current, contract.recommendedDeck)
        ? contract.recommendedDeck
        : 'timber',
      contract.convoy,
      contract.defaultStations,
      levelOverride
    );
    let restoredBridge = false;
    if (restoreSaved && !seedOverride) {
      const saved = loadSavedBridges()[contract.id];
      if (saved && world.importSetupSnapshot(saved)) {
        restoredBridge = saved.members.length > 0;
      }
    }
    setContractsModalOpen(false);
    setCareer((prev) => {
      const next = {
        ...prev,
        activeContractId: contract.id,
        careerSeed: useSeed,
      };
      saveCareerState(next);
      careerRef.current = next;
      return next;
    });
    setDeckMaterialId(world.deckMaterialId);
    setActiveTool(isMemberMaterialUnlocked(careerRef.current, 'steel') ? 'steel' : 'timber');
    setStationCount(world.stationCount);
    setPaused(false);
    setZoom(1.0);
    setBriefingOpen(openBriefing);
    setContractSigned(!openBriefing || restoredBridge);
    setTelemetry(world.getTelemetry(telemetry.fps));
    return restoredBridge;
  };

  const handleRerollSite = () => {
    clearSavedBridgeForContract(worldRef.current!.level.id);
    const nextSeed = (careerRef.current.careerSeed + 1013904223) >>> 0;
    loadCareerContract(worldRef.current!.level.id, true, nextSeed, false);
    showShopHint('📋 Change Order issued — project requirements updated');
  };

  const handleToggleMute = () => {
    audioRef.current?.unlock();
    setMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMuted(next);
      return next;
    });
  };

  const handleStartDemo = () => {
    unlockDemoAudio();
    audioRef.current?.unlock();
    audioRef.current?.setDucking(true);
    setGameMode('career');
    setWelcomeOpen(false);
    setShopOpen(false);
    setDemoActive(true);
  };

  const handleDemoScene = useCallback((scene: DemoScene) => {
    setDemoScene(scene);
    const world = worldRef.current!;
    const baseContract = getContractById('creek');

    const ensureCreekBuild = (tpl?: TemplateId) => {
      world.breakable = true;
      world.loadBareContract(
        baseContract.id,
        'timber',
        baseContract.convoy,
        baseContract.defaultStations
      );
      if (tpl && tpl !== 'none') {
        world.applyTemplate(tpl, false);
        if (tpl !== 'pier' && !isMemberMaterialUnlocked(careerRef.current, 'steel')) {
          world.replaceMemberMaterial('steel', 'timber');
        }
      }
      setDeckMaterialId('timber');
      setActiveTool('timber');
      setStationCount(world.stationCount);
      setPaused(false);
      setZoom(1.0);
    };

    if (scene === 'showcase') {
      setWelcomeOpen(false);
      setDemoShowcaseView(true);
      setBriefingOpen(false);
      setShopOpen(false);
      setBonusPhaseActive(false);
      setSettlementModal(null);
      setCollapseModalOpen(false);
      setSpotlightLab(false);
      if (world.level.id !== 'strait' || world.mode !== 'test') {
        world.loadWelcomeShowcase();
      }
      setTelemetry(world.getTelemetry(telemetryRef.current.fps));
      return;
    }

    setWelcomeOpen(false);
    setDemoShowcaseView(false);
    setShopOpen(false);
    setSettlementModal(null);
    setCollapseModalOpen(false);
    setSpotlightLab(false);

    if (scene === 'briefing') {
      audioRef.current?.stopAll();
      setBonusPhaseActive(false);
      setBonusUsage(createEmptyBonusUsage());
      setBonusTier(1);
      setStagedBonusVehicles([]);
      setSafeBetPending(null);
      setSkipSafeBetModal(false);
      ensureCreekBuild();
      setContractSigned(false);
      setBriefingOpen(true);
      setActivePanelTab(null);
      setTelemetry(world.getTelemetry(telemetryRef.current.fps));
      return;
    }

    setBriefingOpen(false);
    setContractSigned(true);

    if (scene === 'build-template') {
      audioRef.current?.stopAll();
      setBonusPhaseActive(false);
      if (world.level.id !== 'creek' || world.mode !== 'build') {
        ensureCreekBuild();
      }
      setActivePanelTab('template');
      setTelemetry(world.getTelemetry(telemetryRef.current.fps));
      return;
    }

    if (scene === 'build-material' || scene === 'build-scope') {
      audioRef.current?.stopAll();
      setBonusPhaseActive(false);
      if (world.level.id !== 'creek' || world.mode !== 'build' || world.activeTemplate !== 'warren') {
        ensureCreekBuild('warren');
      }
      setMaterialScope('all');
      setActivePanelTab('buildMat');
      setTelemetry(world.getTelemetry(telemetryRef.current.fps));
      return;
    }

    if (scene === 'build-deck') {
      audioRef.current?.stopAll();
      setBonusPhaseActive(false);
      if (world.level.id !== 'creek' || world.mode !== 'build' || world.activeTemplate !== 'pier') {
        ensureCreekBuild('pier');
      }
      setActivePanelTab('deckMat');
      setTelemetry(world.getTelemetry(telemetryRef.current.fps));
      return;
    }

    if (scene === 'build-ready-test') {
      audioRef.current?.stopAll();
      setBonusPhaseActive(false);
      ensureCreekBuild('pier');
      setActivePanelTab(null);
      setTelemetry(world.getTelemetry(telemetryRef.current.fps));
      return;
    }

    // Bonus scenes ('bonus-intro' | 'bonus-convoy' | 'bonus-coach' | 'bonus-risk')
    if (!bonusPhaseRef.current) {
      ensureCreekBuild('pier');
      world.mode = 'test';
      world.outcome = 'passed';
      const initialUsage = createInitialBonusUsageForContract(baseContract);
      setContractBaseNetProfit(getContractPayout(baseContract) - world.getBuildCost());
      setBonusUsage(initialUsage);
      setBonusTier(1);
      setBonusHistoryByTier({});
      setDismissedCoachTiers([]);
      setStagedBonusVehicles([]);
      setSafeBetPending(null);
      setSkipSafeBetModal(false);
      setBonusPhaseActive(true);
    }
    if (scene === 'bonus-coach') {
      ensureCreekBuild('pier');
      world.restoreActiveBonusSession(620, 17500);
      setContractBaseNetProfit(getContractPayout(baseContract) - world.getBuildCost());
      const coachUsage = createInitialBonusUsageForContract(baseContract);
      coachUsage[2] = ['fire-truck', 'car', 'bus', 'ambulance', 'dump-truck', 'pickup', 'mixer', 'semi'];
      setBonusUsage(coachUsage);
      setBonusTier(2);
      setBonusHistoryByTier({ 2: [['fire-truck', 'car'], ['bus', 'ambulance']] });
      setDismissedCoachTiers([]);
      setStagedBonusVehicles([]);
      setBonusPhaseActive(true);
    } else if (scene === 'bonus-risk') {
      setDismissedCoachTiers([2]);
    }
    setTelemetry(world.getTelemetry(telemetryRef.current.fps));
  }, []);

  const handleStopDemo = useCallback(() => {
    setDemoActive(false);
    setDemoScene(null);
    audioRef.current?.setDucking(false);
    if (demoShowcaseRef.current) {
      setDemoShowcaseView(false);
      loadCareerContract(careerRef.current.activeContractId, true);
    }
  }, []);

  const handleDemoAudioDuck = useCallback((ducked: boolean) => {
    audioRef.current?.setDucking(ducked);
  }, []);

  const handleWelcomeContinue = () => {
    audioRef.current?.unlock();
    const savedSession = loadLocalSession();
    const savedBonus = savedSession.activeBonus;
    const latestId = getLatestMilestoneContractId(careerRef.current);
    const targetId = savedBonus ? savedBonus.contractId : latestId;
    const hasSavedBridge = (loadSavedBridges()[targetId]?.members?.length ?? 0) > 0;
    setWelcomeOpen(false);
    setGameMode('career');
    if (savedBonus && savedBonus.contractId === targetId) {
      loadCareerContract(targetId, false, undefined, true);
      const world = worldRef.current!;
      world.restoreActiveBonusSession(
        savedBonus.bonusPot,
        savedBonus.maxPassedLoadKg,
        savedBonus.maxPassedByTierKg
      );
      setContractBaseNetProfit(savedBonus.baseNetProfit);
      setBonusUsage(savedBonus.bonusUsage);
      setBonusTier(savedBonus.bonusTier);
      setBonusHistoryByTier(savedBonus.bonusHistoryByTier);
      setDismissedCoachTiers([]);
      setStagedBonusVehicles([]);
      setBonusPhaseActive(true);
      setTelemetry(world.getTelemetry(telemetry.fps));
      return;
    }
    loadCareerContract(targetId, !hasSavedBridge, undefined, true);
  };

  const handleWelcomeNewGame = () => {
    audioRef.current?.unlock();
    const fresh = resetCareerState();
    careerRef.current = fresh;
    setCareer(fresh);
    setConfirmWelcomeReset(false);
    setWelcomeOpen(false);
    setGameMode('career');
    loadCareerContract(fresh.activeContractId, true, fresh.careerSeed);
  };

  const handleWelcomeDemo = () => {
    setWelcomeOpen(false);
    handleStartDemo();
  };

  const handleSwitchGameMode = (nextMode: GameMode) => {
    if (nextMode === gameMode) return;
    clearCollapseGuide();
    setShopOpen(false);
    setGameMode(nextMode);
    if (nextMode === 'career') {
      loadCareerContract(careerRef.current.activeContractId, true);
    } else {
      setBriefingOpen(false);
      const world = worldRef.current!;
      world.loadLevel(world.level.id);
      setDeckMaterialId(world.deckMaterialId);
      setActiveTool(world.level.defaultMemberMaterial ?? 'steel');
      setStationCount(world.stationCount);
      setPaused(false);
      setZoom(1.0);
      setTelemetry(world.getTelemetry(telemetry.fps));
    }
  };

  const handleDismissCollapseModal = () => {
    clearCollapseGuide();
  };

  const handleReinforceFromModal = () => {
    handleStopTest();
    setCollapseModalOpen(false);
    setSettlementModal(null);
    setBonusPhaseActive(false);
    preCollapseBonusRef.current = null;
    setActivePanelTab('buildMat');
    setSpotlightLab(true);
    if (spotlightTimerRef.current !== null) window.clearTimeout(spotlightTimerRef.current);
    spotlightTimerRef.current = window.setTimeout(() => {
      setSpotlightLab(false);
      spotlightTimerRef.current = null;
    }, 3500);
  };

  const handleRebuildFromBonusCollapse = () => {
    const world = worldRef.current!;
    const snap = preCollapseBonusRef.current;
    audioRef.current?.stopAll();
    world.stopTest();
    if (snap && snap.contractId === world.level.id) {
      world.restoreActiveBonusSession(0, snap.maxPassedLoadKg, snap.maxPassedByTierKg);
      prevOutcomeRef.current = 'passed';
      setContractBaseNetProfit(snap.baseNetProfit);
      setBonusUsage(snap.bonusUsage);
      setBonusTier(snap.bonusTier);
      setBonusHistoryByTier(snap.bonusHistoryByTier);
      setDismissedCoachTiers([]);
      setStagedBonusVehicles([]);
      setSafeBetPending(null);
      setSettlementModal(null);
      setCollapseModalOpen(false);
      setBonusPhaseActive(true);
      setPaused(false);
      setTelemetry(world.getTelemetry(telemetry.fps));
      return;
    }
    handleReinforceFromModal();
  };

  const handleSupportPoints = (points: number) => {
    if (contractLocked) {
      showShopHint('✍ Sign the contract first');
      return;
    }
    if (collapseModalOpen) setCollapseModalOpen(false);
    const world = worldRef.current!;
    world.setStationCount(points - 1);
    setStationCount(world.stationCount);
    setPaused(false);
    persistCurrentBridge();
    setTelemetry(world.getTelemetry(telemetry.fps));
  };

  const handleToolSelect = (tool: BridgeTool) => {
    if (contractLocked) {
      showShopHint('✍ Sign the contract first');
      return;
    }
    if (gameMode === 'career' && tool !== 'erase' && !isMemberMaterialUnlocked(career, tool)) {
      const shopId = getMemberMaterialShopId(tool);
      const item = shopId ? getShopItem(shopId) : undefined;
      showShopHint(item ? `Unlock ${item.name} in Shop ($${item.price.toLocaleString()})` : 'Locked');
      setShopOpen(true);
      return;
    }
    if (collapseModalOpen) setCollapseModalOpen(false);
    setActiveTool(tool);
    if (tool !== 'erase' && materialScope !== 'single') {
      const world = worldRef.current!;
      if (world.applyMemberMaterialToScope(tool, materialScope)) {
        persistCurrentBridge();
        setTelemetry(world.getTelemetry(telemetry.fps));
      }
    }
  };

  const handleTemplate = (tpl: TemplateId) => {
    if (contractLocked) {
      showShopHint('✍ Sign the contract first');
      return;
    }
    const world = worldRef.current!;
    if (tpl !== 'none' && !world.isTemplateAllowed(tpl)) {
      const msg = world.getConstraintViolation(tpl);
      if (msg) showShopHint(msg);
      return;
    }
    if (gameMode === 'career' && tpl !== 'none' && !isTemplateUnlocked(career, tpl)) {
      const shopId = getTemplateShopId(tpl);
      const item = shopId ? getShopItem(shopId) : undefined;
      showShopHint(item ? `Unlock ${item.name} in Shop ($${item.price.toLocaleString()})` : 'Locked');
      setShopOpen(true);
      return;
    }
    if (tpl === 'none') {
      world.clearUserStructure();
    } else {
      world.applyTemplate(tpl);
      // In Career mode, downgrade steel bars to timber if Steel isn't unlocked yet
      if (gameMode === 'career' && tpl !== 'pier' && !isMemberMaterialUnlocked(career, 'steel')) {
        if (world.replaceMemberMaterial('steel', 'timber')) {
          setActiveTool('timber');
        }
      }
      // In Career mode, downgrade cable bars when Steel Cables aren't unlocked yet
      if (gameMode === 'career' && !isMemberMaterialUnlocked(career, 'cable')) {
        const fallbackMat = isMemberMaterialUnlocked(career, 'steel') ? 'steel' : 'timber';
        world.replaceMemberMaterial('cable', fallbackMat);
      }
    }
    persistCurrentBridge();
    setTelemetry(world.getTelemetry(telemetry.fps));
  };

  const handleStartTest = () => {
    if (contractLocked) {
      showShopHint('✍ Sign the contract first');
      return;
    }
    const world = worldRef.current!;
    const cap = Number.isFinite(world.level.budget) ? world.level.budget : undefined;
    if (gameMode === 'career' && cap !== undefined && world.getBuildCost() > cap) {
      showShopHint(`Build cost exceeds contract cap ($${cap.toLocaleString()})`);
      return;
    }
    if (gameMode === 'career' && world.getBuildCost() > careerRef.current.cash) {
      showShopHint(
        `Need $${world.getBuildCost().toLocaleString()} cash to build (you have ${formatCash(careerRef.current.cash)})`
      );
      return;
    }
    audioRef.current?.unlock();
    persistCurrentBridge();
    clearCollapseGuide();
    setBriefingOpen(false);
    setShopOpen(false);
    world.breakable = true;
    world.startTest(true);
    setPaused(false);
    setTelemetry(world.getTelemetry(telemetry.fps));
  };

  const handleReplayTest = () => {
    const world = worldRef.current!;
    const cap = Number.isFinite(world.level.budget) ? world.level.budget : undefined;
    if (gameMode === 'career' && cap !== undefined && world.getBuildCost() > cap) {
      showShopHint(`Build cost exceeds contract cap ($${cap.toLocaleString()})`);
      return;
    }
    if (gameMode === 'career' && world.getBuildCost() > careerRef.current.cash) {
      showShopHint(
        `Need $${world.getBuildCost().toLocaleString()} cash to build (you have ${formatCash(careerRef.current.cash)})`
      );
      return;
    }
    audioRef.current?.unlock();
    clearCollapseGuide();
    setBriefingOpen(false);
    setShopOpen(false);
    world.breakable = true;
    world.startTest(true);
    setPaused(false);
    setTelemetry(world.getTelemetry(telemetry.fps));
  };

  const handleStopTest = () => {
    audioRef.current?.stopAll();
    const world = worldRef.current!;
    world.stopTest();
    setPaused(false);
    setTelemetry(world.getTelemetry(telemetry.fps));
  };

  const handleDeckMaterial = (id: DeckMaterialId) => {
    if (contractLocked) {
      showShopHint('✍ Sign the contract first');
      return;
    }
    if (gameMode === 'career' && !isDeckMaterialUnlocked(career, id)) {
      const shopId = getDeckMaterialShopId(id);
      const item = shopId ? getShopItem(shopId) : undefined;
      showShopHint(item ? `Unlock ${item.name} in Shop ($${item.price.toLocaleString()})` : 'Locked');
      setShopOpen(true);
      return;
    }
    if (collapseModalOpen) setCollapseModalOpen(false);
    const world = worldRef.current!;
    world.setDeckMaterial(id);
    setDeckMaterialId(id);
    persistCurrentBridge();
    setTelemetry(world.getTelemetry(telemetry.fps));
  };

  const handleSelectBonusTier = (tier: number) => {
    setBonusTier(tier);
    setStagedBonusVehicles([]);
    setSafeBetPending(null);
  };

  const executeBonusLaunch = (tier: number, kinds: VehicleKind[], provenCapKg: number) => {
    const world = worldRef.current!;
    if (!bonusPhaseActive || world.outcome === 'failed') return;
    if (kinds.length !== tier) return;

    // Snapshot exact pre-launch state so Rebuild & Retry can resume right before the collapse
    preCollapseBonusRef.current = {
      contractId: world.level.id,
      baseNetProfit: baseProfitRef.current,
      bonusUsage: Object.fromEntries(
        Object.entries(bonusUsage).map(([k, v]) => [Number(k), [...v]])
      ) as BonusUsageByTier,
      bonusTier: tier,
      bonusHistoryByTier: Object.fromEntries(
        Object.entries(bonusHistoryByTier).map(([k, v]) => [Number(k), v.map((g) => [...g])])
      ) as Record<number, VehicleKind[][]>,
      maxPassedLoadKg: world.maxPassedConvoyLoadKg || 0,
      maxPassedByTierKg: { ...world.maxPassedByTierKg },
    };

    const loadKg = kinds.reduce((sum, k) => sum + VEHICLE_SPECS[k].mass, 0);
    const tierMult = getConvoySizeMultiplier(tier);
    const kicker = calcBoundaryKicker(loadKg, provenCapKg);
    const totalMult = BONUS_TOLL_SCALE * tierMult * kicker.kickerMultiplier;
    const badgeLabel = kicker.isKicker
      ? tier === 1
        ? `🔥 ${kicker.label}`
        : `${tierMult}× · 🔥 +${Math.round(kicker.kickerBonusRate * 100)}%`
      : tier === 1
      ? undefined
      : `${tierMult}×`;

    audioRef.current?.unlock();
    world.spawnBonusConvoy(kinds, totalMult, badgeLabel);
    const nextUsage = recordBonusConvoyUsage(bonusUsage, tier, kinds);
    setBonusUsage(nextUsage);

    if (tier === 1) {
      if (!isBonusTierPlayable(nextUsage, 1)) {
        const nextPlayable = BONUS_CONVOY_TIERS.find((t) => t > 1 && isBonusTierPlayable(nextUsage, t));
        if (nextPlayable) setBonusTier(nextPlayable);
      }
    } else {
      setBonusHistoryByTier((prev) => ({
        ...prev,
        [tier]: [...(prev[tier] ?? []), kinds],
      }));
      setDismissedCoachTiers((prev) => prev.filter((t) => t !== tier));
      setStagedBonusVehicles([]);
    }

    setSafeBetPending(null);
    setPaused(false);
    setTelemetry(world.getTelemetry(telemetry.fps));
  };

  const handleBonusVehicleClick = (kind: VehicleKind) => {
    const world = worldRef.current!;
    if (!bonusPhaseActive || world.outcome === 'failed') return;
    if (isVehicleUsedInTier(bonusUsage, bonusTier, kind)) return;

    if (bonusTier === 1) {
      const loadKg = VEHICLE_SPECS[kind].mass;
      if (!demoActive && !skipSafeBetModal && tierCapKg > 0 && loadKg <= tierCapKg) {
        const opportunity = calcSafeBetOpportunity([kind], 1, tierCapKg, bonusUsage[1] ?? []);
        if (opportunity) {
          setSafeBetPending({
            tier: 1,
            kinds: [kind],
            loadKg,
            safeReward: calcBonusConvoyReward([kind], 1),
            provenCapKg: tierCapKg,
            opportunity,
          });
          return;
        }
      }
      executeBonusLaunch(1, [kind], tierCapKg);
      return;
    }

    setStagedBonusVehicles((prev) => {
      if (prev.includes(kind)) {
        return prev.filter((k) => k !== kind);
      }
      if (prev.length >= bonusTier) {
        return prev;
      }
      return [...prev, kind].sort(
        (a, b) => VEHICLE_SPECS[a].speed - VEHICLE_SPECS[b].speed
      );
    });
  };

  const handleLaunchStagedConvoy = () => {
    const world = worldRef.current!;
    if (!bonusPhaseActive || world.outcome === 'failed') return;
    if (stagedBonusVehicles.length !== bonusTier) return;

    const launched = [...stagedBonusVehicles];
    const loadKg = launched.reduce((sum, k) => sum + VEHICLE_SPECS[k].mass, 0);
    if (!demoActive && !skipSafeBetModal && tierCapKg > 0 && loadKg <= tierCapKg) {
      const opportunity = calcSafeBetOpportunity(launched, bonusTier, tierCapKg, bonusUsage[bonusTier] ?? []);
      if (opportunity) {
        setSafeBetPending({
          tier: bonusTier,
          kinds: launched,
          loadKg,
          safeReward: calcBonusConvoyReward(launched, bonusTier),
          provenCapKg: tierCapKg,
          opportunity,
        });
        return;
      }
    }
    executeBonusLaunch(bonusTier, launched, tierCapKg);
  };

  const handleCashOutBonus = () => {
    const world = worldRef.current!;
    const bonusEarned = world.bonusTollsEarned;
    const contractId = world.level.id;
    const res = settleBonusCashOut(careerRef.current, contractId, contractBaseNetProfit, bonusEarned);
    saveCareerState(res.state);
    careerRef.current = res.state;
    setCareer(res.state);
    setBonusPhaseActive(false);
    setBonusUsage(createEmptyBonusUsage());
    setBonusTier(1);
    setBonusHistoryByTier({});
    setDismissedCoachTiers([]);
    setStagedBonusVehicles([]);
    setSafeBetPending(null);
    setSkipSafeBetModal(false);
    preCollapseBonusRef.current = null;
    world.stopTest();
    setSettlementModal({
      kind: 'cash-out',
      contractId,
      baseNetProfit: contractBaseNetProfit,
      bonusEarned,
      totalProfit: res.totalProfit,
    });
    setTelemetry(world.getTelemetry(telemetry.fps));
  };

  const handleBuyShopItem = (itemId: CareerShopItemId) => {
    const res = purchaseShopItem(careerRef.current, itemId);
    if (res.ok) {
      saveCareerState(res.state);
      careerRef.current = res.state;
      setCareer(res.state);
      const item = getShopItem(itemId);
      showShopHint(item ? `✓ Unlocked ${item.name}` : '✓ Unlocked');
    } else if (res.reason) {
      showShopHint(res.reason);
    }
  };

  const handleTakeEmergencyLoan = () => {
    setCareer((prev) => {
      const next = takeEmergencyLoan(prev);
      saveCareerState(next);
      careerRef.current = next;
      return next;
    });
    showShopHint(`+$${EMERGENCY_LOAN_AMOUNT.toLocaleString()} emergency loan added`);
  };

  const handleExportSave = () => {
    persistCurrentBridge();
    saveCareerState(careerRef.current);
    saveLocalSession(buildLocalSessionSnapshot());
    const bundle = exportFullSaveBundle();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'finite-save.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showShopHint('✓ Exported finite-save.json');
  };

  const handleImportSaveFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importFullSaveBundle(String(reader.result ?? ''));
      if (!res.ok || !res.career) {
        showShopHint(res.error ?? 'Import failed');
        return;
      }
      setCareer(res.career);
      careerRef.current = res.career;
      const loadedSession = loadLocalSession();
      setMuted(loadedSession.muted);
      setGameMode('career');
      setShopOpen(false);
      loadCareerContract(res.career.activeContractId, false, undefined, true);
      showShopHint('✓ Save imported');
    };
    reader.readAsText(file);
  };

  const handleResetCareer = () => {
    const fresh = resetCareerState();
    setCareer(fresh);
    setConfirmResetCareer(false);
    setShopOpen(false);
    loadCareerContract(fresh.activeContractId, true, fresh.careerSeed, false);
  };

  const isBuild = telemetry.mode === 'build';
  const overBudget = Number.isFinite(telemetry.budget) && telemetry.cost > telemetry.budget;
  const cannotAffordBuild = !demoActive && gameMode === 'career' && telemetry.cost > career.cash;

  const hasSavedProgress =
    hasCareerProgress(career) ||
    Object.keys(loadSavedBridges()).length > 0 ||
    loadLocalSession().activeBonus !== null;

  const activeContract = demoActive
    ? getContractById('creek')
    : resolveProceduralContract(worldRef.current!.level.id, career.careerSeed).contract;
  const siteConstraint = gameMode === 'career' ? activeContract.constraint : undefined;
  const contractMaxBudget = siteConstraint?.maxBudget;
  const overBudgetCap =
    !demoActive &&
    gameMode === 'career' &&
    contractMaxBudget !== undefined &&
    telemetry.cost > contractMaxBudget;
  const effectiveBudgetLimit =
    gameMode === 'career'
      ? contractMaxBudget !== undefined
        ? Math.min(contractMaxBudget, career.cash)
        : career.cash
      : telemetry.budget;
  const budgetLeftTarget = Number.isFinite(effectiveBudgetLimit)
    ? effectiveBudgetLimit - telemetry.cost
    : null;
  const budgetLimitTag =
    gameMode === 'career' && contractMaxBudget !== undefined && contractMaxBudget <= career.cash
      ? 'Cap Left'
      : 'Budget Left';

  useEffect(() => {
    if (budgetLeftTarget === null) {
      prevBudgetLeftRef.current = null;
      return;
    }
    const prev = prevBudgetLeftRef.current;
    prevBudgetLeftRef.current = budgetLeftTarget;
    if (prev === null) {
      setAnimatedBudgetLeft(budgetLeftTarget);
      return;
    }
    const delta = Math.round(budgetLeftTarget - prev);
    if (delta !== 0 && isBuild && !welcomeOpen && !contractLocked && !demoShowcaseView) {
      setBudgetDeltaBadge({ amount: delta, key: Date.now() });
      if (budgetDeltaTimerRef.current !== null) window.clearTimeout(budgetDeltaTimerRef.current);
      budgetDeltaTimerRef.current = window.setTimeout(() => {
        setBudgetDeltaBadge(null);
        budgetDeltaTimerRef.current = null;
      }, 1100);
    }
    if (budgetAnimRafRef.current !== null) cancelAnimationFrame(budgetAnimRafRef.current);
    const startVal = animatedBudgetLeft;
    const startTime = performance.now();
    const duration = 280;
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedBudgetLeft(Math.round(startVal + (budgetLeftTarget - startVal) * eased));
      if (t < 1) {
        budgetAnimRafRef.current = requestAnimationFrame(tick);
      } else {
        budgetAnimRafRef.current = null;
      }
    };
    budgetAnimRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (budgetAnimRafRef.current !== null) {
        cancelAnimationFrame(budgetAnimRafRef.current);
        budgetAnimRafRef.current = null;
      }
    };
  }, [budgetLeftTarget, isBuild, welcomeOpen, contractLocked, demoShowcaseView]);

  const contractPayout = getContractPayout(activeContract);
  const projectedProfit = contractPayout - telemetry.cost;
  const fleetSummary = summarizeFleet(activeContract.convoy);
  const bonusTierMult = getConvoySizeMultiplier(bonusTier);
  const stagedLoadKg = stagedBonusVehicles.reduce(
    (sum, k) => sum + VEHICLE_SPECS[k].mass,
    0
  );
  const activeConvoyLoadKg = telemetry.activeConvoyLoadKg ?? 0;
  const activeOnBridgeLoadKg = telemetry.activeOnBridgeLoadKg ?? 0;
  const maxPassedLoadKg = telemetry.maxPassedConvoyLoadKg ?? 0;
  const maxPassedByTierKg = telemetry.maxPassedByTierKg ?? {};
  const tierCapKg = getConservativeCapForTier(bonusTier, maxPassedByTierKg, maxPassedLoadKg);
  const tierCapLabel = formatLoadTons(tierCapKg);
  maxPassedLoadRef.current = maxPassedLoadKg;
  const maxPassedLoadLabel = formatLoadTons(maxPassedLoadKg);
  const stagedKicker = calcBoundaryKicker(stagedLoadKg, tierCapKg);
  const stagedReward = calcBonusConvoyReward(stagedBonusVehicles, bonusTier, tierCapKg);
  const currentTierHistory = bonusHistoryByTier[bonusTier] ?? [];
  const currentTierPlayable = isBonusTierPlayable(bonusUsage, bonusTier);
  const currentNextLightestKg = getNextLightestConvoyKg(bonusTier, bonusUsage[bonusTier] ?? []);
  const currentTierDone =
    gameMode === 'career' &&
    bonusPhaseActive &&
    !settlementModal &&
    bonusTier >= 2 &&
    currentTierHistory.length >= 1 &&
    activeConvoyLoadKg === 0 &&
    tierCapKg > 0 &&
    (!currentTierPlayable ||
      (currentNextLightestKg !== null && currentNextLightestKg > tierCapKg));
  const coachingCapArg =
    Object.keys(maxPassedByTierKg).length > 0 ? maxPassedByTierKg : maxPassedLoadKg;
  const activeCoachReport =
    currentTierDone &&
    !dismissedCoachTiers.includes(bonusTier) &&
    (!demoActive || demoScene === 'bonus-coach')
      ? buildBonusRoundCoaching({ [bonusTier]: currentTierHistory }, coachingCapArg)[0] ?? null
      : null;
  const nextPlayableTier =
    BONUS_CONVOY_TIERS.find((t) => t > bonusTier && isBonusTierPlayable(bonusUsage, t)) ??
    BONUS_CONVOY_TIERS.find((t) => t !== bonusTier && t > 1 && isBonusTierPlayable(bonusUsage, t)) ??
    BONUS_CONVOY_TIERS.find((t) => t !== bonusTier && isBonusTierPlayable(bonusUsage, t));
  const isShowingDrivingLoad = stagedLoadKg === 0 && activeConvoyLoadKg > 0;
  const displayLoadKg = isShowingDrivingLoad ? activeConvoyLoadKg : stagedLoadKg;
  const displayLoadLabel = formatLoadTons(displayLoadKg);
  const displayDeltaKg = displayLoadKg - tierCapKg;
  const displayKicker = calcBoundaryKicker(displayLoadKg, tierCapKg);
  const getConvoyLoadTier = (kg: number) =>
    kg === 0
      ? { color: '#94a3b8', bars: 0 }
      : kg <= 12000
      ? { color: '#7dd3fc', bars: 1 }
      : kg <= 25000
      ? { color: '#fbbf24', bars: 2 }
      : kg <= 45000
      ? { color: '#fb923c', bars: 3 }
      : { color: '#fb7185', bars: 4 };
  const displayLoadTier = getConvoyLoadTier(displayLoadKg);
  const estBonusRisk = calcBonusMaintenanceBill(telemetry.cost);
  const estCleanupFee = calcMainCollapseFee(telemetry.cost);
  const nextContract = getNextContract(activeContract.id, career.careerSeed);
  const curatedCompletedCount = CAREER_CONTRACTS.filter((c) =>
    career.completedContractIds.includes(c.id)
  ).length;
  const endlessCompletedIds = career.completedContractIds
    .filter((id) => isEndlessContractId(id))
    .sort((a, b) => (parseEndlessIndex(a) ?? 0) - (parseEndlessIndex(b) ?? 0));
  const endlessCompletedCount = endlessCompletedIds.length;
  const highestUnlockedEndless = getHighestUnlockedEndlessIndex(career);
  const campaignFinaleId = CAREER_CONTRACTS[CAREER_CONTRACTS.length - 1].id;

  const rawTpl = worldRef.current!.activeTemplate;
  const activeTemplateLabel =
    rawTpl === 'none'
      ? 'Bare Deck'
      : rawTpl === 'custom'
      ? 'Custom'
      : CAREER_TEMPLATE_OPTIONS.find((t) => t.id === rawTpl)?.short ?? rawTpl;
  const activeBuildMatLabel =
    activeTool === 'erase'
      ? 'Erase'
      : MEMBER_MATERIAL_LIST.find((m) => m.id === activeTool)?.shortName ?? activeTool;
  const activeDeckMatLabel =
    DECK_MATERIAL_LIST.find((m) => m.id === deckMaterialId)?.name.split(' ')[0] ?? deckMaterialId;
  const costPct = contractPayout > 0 ? Math.min(100, (telemetry.cost / contractPayout) * 100) : 100;
  const profitPct = projectedProfit > 0 ? Math.max(0, 100 - costPct) : 0;

  return (
    <div className="app-shell">
      <canvas ref={bgCanvasRef} className="fea-canvas-bg" aria-hidden="true" />
      <canvas
        ref={canvasRef}
        data-demo="fea-canvas"
        className={`fea-canvas ${isBuild && !contractLocked ? (activeTool === 'erase' ? 'mode-supports' : 'mode-drop') : 'mode-test'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          pointerOverRef.current = false;
        }}
        onWheel={(e) => {
          const factor = e.deltaY > 0 ? 0.92 : 1.08;
          setZoom((z) => Math.max(0.55, Math.min(1.8, z * factor)));
        }}
      />

      {/* Welcome Page (Upper sky — live minimalist bridge & traffic remain visible below) */}
      {welcomeOpen && (
        <div className="welcome-overlay" role="region" aria-label="Welcome to Finite">
          <div className="welcome-card">
            <span className="welcome-eyebrow">2D Finite Element Bridge Lab</span>
            <h1 className="welcome-title">Finite</h1>
            <p className="welcome-sub">
              Engineer economical bridges. Master the convoy load puzzle.
            </p>
            <div className="welcome-actions">
              {hasSavedProgress ? (
                <>
                  <button
                    type="button"
                    className="glass-btn-primary welcome-btn"
                    onClick={handleWelcomeContinue}
                  >
                    Continue
                    <span className="welcome-btn-meta">
                      {(() => {
                        const savedBonus = welcomeOpen ? loadLocalSession().activeBonus : null;
                        const targetId = savedBonus
                          ? savedBonus.contractId
                          : getLatestMilestoneContractId(career);
                        const c = getContractById(targetId, career.careerSeed);
                        return `#${c.index}${c.isEndless ? ' ∞' : ''}${savedBonus ? ' Bonus' : ''}`;
                      })()} · {formatCash(career.cash)}
                    </span>
                  </button>
                  {!confirmWelcomeReset ? (
                    <button
                      type="button"
                      className="glass-btn welcome-btn"
                      onClick={() => setConfirmWelcomeReset(true)}
                    >
                      Start New Game
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="glass-btn welcome-btn"
                        style={{ borderColor: 'rgba(251, 113, 133, 0.55)', color: '#fecdd3' }}
                        onClick={handleWelcomeNewGame}
                      >
                        Confirm Reset
                      </button>
                      <button
                        type="button"
                        className="glass-btn welcome-btn"
                        onClick={() => setConfirmWelcomeReset(false)}
                      >
                        Cancel
                      </button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="glass-btn-primary welcome-btn"
                    onClick={handleWelcomeNewGame}
                  >
                    Start New Game
                  </button>
                  <button
                    type="button"
                    className="glass-btn welcome-btn"
                    disabled
                    title={
                      !isLocalStorageAvailable()
                        ? 'Browser localStorage is blocked (e.g. private mode or restricted embed)'
                        : 'No saved career progress found in this browser/URL'
                    }
                  >
                    Continue
                  </button>
                  <button
                    type="button"
                    className="glass-btn welcome-btn"
                    onClick={() => importInputRef.current?.click()}
                    title="Restore progress from a finite-save.json backup"
                  >
                    Import Save
                  </button>
                </>
              )}
              <button
                type="button"
                className="glass-btn welcome-btn"
                onClick={handleWelcomeDemo}
              >
                ▶ Demo
              </button>
            </div>
            {!hasSavedProgress && (
              <p className="welcome-storage-note">
                {!isLocalStorageAvailable()
                  ? 'Browser localStorage is blocked here (private mode or restricted preview) — use Import/Export Save.'
                  : `No local save on ${typeof window !== 'undefined' ? window.location.host : 'this URL'} yet — progress auto-saves per browser & URL.`}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Left Dock: Mode Switch + Bankroll + Collapsible Step-by-Step Build Panel */}
      {!welcomeOpen && !demoShowcaseView && (
      <div className={`hud-top-left ${spotlightLab ? 'spotlight-host' : ''} ${bonusPhaseActive ? 'bonus-active' : ''}`}>
        <div className="mode-switch glass" role="tablist" aria-label="Game mode">
          <button
            type="button"
            className={`mode-switch-btn ${gameMode === 'career' ? 'active' : ''}`}
            onClick={() => handleSwitchGameMode('career')}
          >
            Career
          </button>
          <button
            type="button"
            className={`mode-switch-btn ${gameMode === 'sandbox' ? 'active' : ''}`}
            onClick={() => handleSwitchGameMode('sandbox')}
          >
            Sandbox
          </button>
          <button
            type="button"
            className="demo-launch-btn"
            onClick={handleStartDemo}
            title="Watch narrated interactive demo"
          >
            ▶ Demo
          </button>
          <button
            type="button"
            className={`audio-toggle-btn ${muted ? 'muted' : ''}`}
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            title={muted ? 'Unmute SFX' : 'Mute SFX'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>

        {gameMode === 'career' && (
          <div className="bankroll-card glass" data-demo="bankroll-card" aria-label="Company bankroll">
            <div className="bankroll-head">
              <span>Company Cash</span>
              <span className="bankroll-done-note">
                {curatedCompletedCount >= CURATED_CONTRACT_COUNT
                  ? endlessCompletedCount > 0
                    ? `∞ +${endlessCompletedCount} done`
                    : `✓ ${CURATED_CONTRACT_COUNT}/${CURATED_CONTRACT_COUNT} done`
                  : `✓ ${curatedCompletedCount}/${CURATED_CONTRACT_COUNT} done`}
              </span>
            </div>
            <div className="bankroll-row">
              <CashStackIcon />
              <div className={`bankroll-value ${career.cash < 0 ? 'bad' : ''}`}>
                {formatCash(career.cash)}
              </div>
              {career.debt > 0 && (
                <span className="debt-tag">Loan ${career.debt.toLocaleString()}</span>
              )}
              <button
                type="button"
                className="progress-pill progress-pill-btn"
                onClick={() => setContractsModalOpen(true)}
                title="Browse all 30 contracts & Endless Firm"
              >
                {activeContract.isEndless
                  ? `∞ LVL ${activeContract.index}`
                  : `LVL ${activeContract.index}/${CURATED_CONTRACT_COUNT}`}{' '}
                <span aria-hidden="true">▾</span>
              </button>
            </div>
            {contractMaxBudget !== undefined && contractMaxBudget < career.cash && (
              <button
                type="button"
                className={`bankroll-cap-row ${overBudgetCap ? 'over' : ''}`}
                onClick={() => setBudgetModalOpen(true)}
                title="Contract spending cap — click for full cost breakdown"
              >
                <span className="bankroll-cap-label">Contract Cap</span>
                <strong className="bankroll-cap-val">${contractMaxBudget.toLocaleString()}</strong>
              </button>
            )}
          </div>
        )}

        {/* 2×2 Pictorial Build Matrix + Active Option Drawer (smooth sliding collapse on Drive Test) */}
        <div
          className={`controls-panel-collapse ${(isBuild || spotlightLab) && !contractLocked ? 'open' : ''}`}
          aria-hidden={!((isBuild || spotlightLab) && !contractLocked)}
        >
        <div className="controls-panel-collapse-inner">
        <aside
          className={`controls-panel glass ${spotlightLab ? 'spotlight-active' : ''}`}
          aria-label="Bridge Engineering Controls"
        >
          <div className="build-matrix-grid" role="tablist" aria-label="Bridge build steps">
            {/* Tile 1: Template */}
            <button
              type="button"
              role="tab"
              data-demo="tile-template"
              aria-selected={activePanelTab === 'template'}
              className={`matrix-tile ${activePanelTab === 'template' ? 'active' : ''}`}
              onClick={() => togglePanelTab('template')}
            >
              <span className="matrix-tile-head">
                <span className="step-num">1</span>
                <span className="matrix-tile-title">Template</span>
              </span>
              <span className="matrix-tile-cost">
                ${telemetry.supportsCost.toLocaleString()}
              </span>
              <span className="matrix-tile-sub">
                <TemplateMiniIcon id={rawTpl === 'custom' ? 'warren' : rawTpl} />
                <span>{activeTemplateLabel}</span>
              </span>
            </button>

            {/* Tile 2: Build Material */}
            <button
              type="button"
              role="tab"
              data-demo="tile-material"
              aria-selected={activePanelTab === 'buildMat'}
              className={`matrix-tile spotlight-target ${activePanelTab === 'buildMat' ? 'active' : ''} ${spotlightLab ? 'lit' : ''}`}
              onClick={() => togglePanelTab('buildMat')}
            >
              <span className="matrix-tile-head">
                <span className={spotlightLab ? 'spotlight-badge' : 'step-num'}>
                  {spotlightLab ? '1' : '2'}
                </span>
                <span className="matrix-tile-title">Members</span>
              </span>
              <span className="matrix-tile-cost">
                {activeTool === 'erase'
                  ? 'Erase'
                  : `$${MEMBER_MATERIAL_LIST.find((m) => m.id === activeTool)?.costPerM ?? 0}/m`}
              </span>
              <span className="matrix-tile-sub">
                <MaterialSwatchIcon kind={activeTool} compact />
                <span>{activeBuildMatLabel}</span>
              </span>
            </button>

            {/* Tile 3: Deck Material */}
            <button
              type="button"
              role="tab"
              data-demo="tile-deck"
              aria-selected={activePanelTab === 'deckMat'}
              className={`matrix-tile spotlight-target ${activePanelTab === 'deckMat' ? 'active' : ''} ${spotlightLab ? 'lit' : ''}`}
              onClick={() => togglePanelTab('deckMat')}
            >
              <span className="matrix-tile-head">
                <span className={spotlightLab ? 'spotlight-badge' : 'step-num'}>
                  {spotlightLab ? '2' : '3'}
                </span>
                <span className="matrix-tile-title">Deck</span>
              </span>
              <span className="matrix-tile-cost">
                ${telemetry.deckCost.toLocaleString()}
              </span>
              <span className="matrix-tile-sub">
                <DeckSwatchIcon kind={deckMaterialId} compact />
                <span>{activeDeckMatLabel}</span>
              </span>
            </button>

            {/* Tile 4: Support Points */}
            <button
              type="button"
              role="tab"
              data-demo="tile-supports"
              aria-selected={activePanelTab === 'stations'}
              className={`matrix-tile spotlight-target ${activePanelTab === 'stations' ? 'active' : ''} ${spotlightLab ? 'lit' : ''}`}
              onClick={() => togglePanelTab('stations')}
            >
              <span className="matrix-tile-head">
                <span className={spotlightLab ? 'spotlight-badge' : 'step-num'}>
                  {spotlightLab ? '3' : '4'}
                </span>
                <span className="matrix-tile-title">Nodes</span>
              </span>
              <span className="matrix-tile-cost">
                ${telemetry.stationsCost.toLocaleString()}
              </span>
              <span className="matrix-tile-sub">
                <StationsMiniIcon count={stationCount + 1} />
                <span>{stationCount + 1} nodes</span>
              </span>
            </button>
          </div>

          <div
            className={`matrix-drawer-collapse ${activePanelTab ? 'open' : ''}`}
            aria-hidden={!activePanelTab}
          >
            <div className="matrix-drawer-inner">
              <div className="matrix-drawer" role="tabpanel">
                <div className="matrix-drawer-head">
                  <span>
                    {renderedPanelTab === 'template'
                      ? '1 · Bridge Template'
                      : renderedPanelTab === 'buildMat'
                      ? '2 · Structural Members'
                      : renderedPanelTab === 'deckMat'
                      ? '3 · Roadway Deck'
                      : '4 · Deck Nodes'}
                  </span>
                  <button
                    type="button"
                    className="matrix-drawer-close"
                    onClick={() => setActivePanelTab(null)}
                    aria-label="Collapse section"
                    title="Collapse"
                  >
                    ×
                  </button>
                </div>

                {renderedPanelTab === 'template' && (
                <>
                  <div className="btn-grid">
                    {CAREER_TEMPLATE_OPTIONS.map((tpl) => {
                      const unlocked = gameMode === 'sandbox' || isTemplateUnlocked(career, tpl.id);
                      const allowed = worldRef.current!.isTemplateAllowed(tpl.id);
                      const shopId = getTemplateShopId(tpl.id);
                      const shopItem = shopId ? getShopItem(shopId) : undefined;
                      const estCost = unlocked
                        ? worldRef.current!.estimateTemplateCost(
                            tpl.id,
                            gameMode === 'career' && !isMemberMaterialUnlocked(career, 'steel')
                          )
                        : 0;
                      const zoneTag =
                        worldRef.current!.level.clearanceZone === 'under-only'
                          ? '⬇ Under Only'
                          : '⬆ Above Only';
                      return (
                        <button
                          key={tpl.id}
                          data-demo={`tpl-${tpl.id}`}
                          className={`chip-btn tpl-chip ${worldRef.current!.activeTemplate === tpl.id ? 'active' : ''} ${!unlocked ? 'locked' : ''} ${!allowed ? 'restricted' : ''}`}
                          onClick={() => handleTemplate(tpl.id)}
                          title={
                            !allowed
                              ? `${worldRef.current!.getConstraintViolation(tpl.id)}`
                              : unlocked
                              ? `${tpl.label} · ~$${estCost.toLocaleString()}`
                              : `Unlock in Shop ($${shopItem?.price.toLocaleString()})`
                          }
                        >
                          <TemplateMiniIcon id={tpl.id} />
                          <span className="chip-big-cost">
                            {!allowed
                              ? zoneTag
                              : unlocked
                              ? `$${estCost.toLocaleString()}`
                              : `🔒 $${((shopItem?.price ?? 0) / 1000).toFixed(1)}k`}
                          </span>
                          <div className="tpl-chip-label">{tpl.short}</div>
                        </button>
                      );
                    })}
                  </div>
                  {gameMode === 'career' && (
                    <button
                      type="button"
                      className="shop-inline-btn"
                      onClick={() => setShopOpen(true)}
                    >
                      🛒 Unlock more in Shop →
                    </button>
                  )}
                </>
              )}

              {renderedPanelTab === 'buildMat' && (
                <>
                  <div className="scope-seg" data-demo="scope-seg" role="group" aria-label="Member apply scope">
                    {(
                      [
                        ['all', 'All'],
                        ['top', 'Top'],
                        ['under', 'Under'],
                        ['single', 'Single'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        data-demo={`scope-${id}`}
                        className={`scope-seg-btn ${materialScope === id ? 'active' : ''}`}
                        onClick={() => setMaterialScope(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="drawer-tip">Click any bar to paint · drag to draw</div>
                  <div className="btn-grid">
                    {MEMBER_MATERIAL_LIST.map((m) => {
                      const unlocked = gameMode === 'sandbox' || isMemberMaterialUnlocked(career, m.id);
                      const shopId = getMemberMaterialShopId(m.id);
                      const shopItem = shopId ? getShopItem(shopId) : undefined;
                      return (
                        <button
                          key={m.id}
                          data-demo={`mat-${m.id}`}
                          className={`chip-btn mat-chip ${activeTool === m.id ? 'active' : ''} ${!unlocked ? 'locked' : ''}`}
                          onClick={() => handleToolSelect(m.id)}
                          title={`${m.name} · ${m.behaviorTag}`}
                        >
                          <MaterialSwatchIcon kind={m.id} />
                          <span className="chip-big-cost">
                            {unlocked
                              ? `$${m.costPerM}/m`
                              : `🔒 $${((shopItem?.price ?? 0) / 1000).toFixed(1)}k`}
                          </span>
                          <div className="chip-meter-row">
                            <span className="chip-name">{m.shortName}</span>
                            <span className="mini-str-pips" aria-hidden="true">
                              {[1, 2, 3, 4, 5].map((p) => (
                                <i key={p} className={p <= (MEMBER_STRENGTH[m.id] ?? 2) ? 'on' : ''} />
                              ))}
                            </span>
                          </div>
                          <span className="chip-behavior-tag">{m.behaviorTag}</span>
                        </button>
                      );
                    })}
                    <button
                      className={`chip-btn erase-chip ${activeTool === 'erase' ? 'active danger' : ''}`}
                      style={{ gridColumn: 'span 2' }}
                      onClick={() => handleToolSelect('erase')}
                    >
                      <MaterialSwatchIcon kind="erase" compact />
                      <span>Erase Member (X)</span>
                    </button>
                  </div>
                </>
              )}

              {renderedPanelTab === 'deckMat' && (
                <div className="btn-grid">
                  {DECK_MATERIAL_LIST.map((m) => {
                    const unlocked = gameMode === 'sandbox' || isDeckMaterialUnlocked(career, m.id);
                    const shopId = getDeckMaterialShopId(m.id);
                    const shopItem = shopId ? getShopItem(shopId) : undefined;
                    const deckTotal = Math.round(worldRef.current!.level.span * m.costPerM);
                    return (
                      <button
                        key={m.id}
                        data-demo={`deck-${m.id}`}
                        className={`chip-btn mat-chip ${deckMaterialId === m.id ? 'active' : ''} ${!unlocked ? 'locked' : ''}`}
                        onClick={() => handleDeckMaterial(m.id)}
                        title={`${m.name} · ${m.behaviorTag}`}
                      >
                        <DeckSwatchIcon kind={m.id} compact />
                        <span className="chip-big-cost sm">
                          {unlocked
                            ? `$${deckTotal.toLocaleString()}`
                            : `🔒 $${((shopItem?.price ?? 0) / 1000).toFixed(1)}k`}
                        </span>
                        <div className="chip-meter-row">
                          <span className="chip-name">{m.name.split(' ')[0]}</span>
                          <span className="mini-str-pips" aria-hidden="true">
                            {[1, 2, 3, 4].map((p) => (
                              <i key={p} className={p <= (DECK_STRENGTH[m.id] ?? 1) ? 'on' : ''} />
                            ))}
                          </span>
                        </div>
                        <span className="chip-behavior-tag">{m.behaviorTag}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {renderedPanelTab === 'stations' && (
                <>
                  <div className="supports-preview-box">
                    <SupportsPreviewSvg count={stationCount + 1} />
                  </div>
                  <div className="stations-cost-hero">
                    <strong className="stations-big-cost">
                      ${((stationCount + 1) * SUPPORT_POINT_COST).toLocaleString()}
                    </strong>
                    <span>
                      {stationCount + 1} deck nodes · ${SUPPORT_POINT_COST}/node
                    </span>
                  </div>
                  <div className="cad-slider-card" data-demo="supports-slider" style={{ marginTop: 0 }}>
                    <div className="cad-slider-head">
                      <span className="cad-slider-label">Spacing</span>
                      <span className="cad-slider-badge">
                        {stationCount + 1} nodes · ${((stationCount + 1) * SUPPORT_POINT_COST).toLocaleString()}
                      </span>
                    </div>
                    <div className="cad-slider-row">
                      <button
                        type="button"
                        className="cad-step-btn"
                        disabled={stationCount <= 2}
                        onClick={() => handleSupportPoints(stationCount)}
                        aria-label="Decrease deck nodes"
                      >
                        −
                      </button>
                      <input
                        type="range"
                        className="cad-range"
                        min={3}
                        max={17}
                        step={1}
                        value={stationCount + 1}
                        style={
                          { '--pct': `${((stationCount - 2) / 14) * 100}%` } as React.CSSProperties
                        }
                        onChange={(e) => handleSupportPoints(Number(e.target.value))}
                        aria-label="Number of bridge deck nodes"
                      />
                      <button
                        type="button"
                        className="cad-step-btn"
                        disabled={stationCount >= 16}
                        onClick={() => handleSupportPoints(stationCount + 2)}
                        aria-label="Increase deck nodes"
                      >
                        +
                      </button>
                    </div>
                    <div className="cad-slider-ticks" aria-hidden="true">
                      <span>3</span>
                      <span>6</span>
                      <span>9</span>
                      <span>13</span>
                      <span>17</span>
                    </div>
                  </div>
                </>
              )}
              </div>
            </div>
          </div>
        </aside>
        </div>
        </div>

        <div className={`left-action-collapse ${isBuild && !contractLocked ? 'open' : ''}`} aria-hidden={!(isBuild && !contractLocked)}>
          <div className="left-action-collapse-inner">
          <div className="left-action-row glass">
            <button
              className={`glass-btn-primary left-drive-btn ${overBudgetCap || cannotAffordBuild ? 'over-limit' : ''}`}
              data-demo="drive-test"
              onClick={() => {
                if (overBudgetCap || cannotAffordBuild) {
                  setBudgetModalOpen(true);
                } else {
                  handleStartTest();
                }
              }}
              title={
                overBudgetCap
                  ? 'Click for detailed cost vs. budget breakdown'
                  : cannotAffordBuild
                  ? 'Click for detailed cost vs. cash breakdown'
                  : 'Run vehicle load test'
              }
            >
              {overBudgetCap
                ? `Over Cap (+$${(telemetry.cost - contractMaxBudget!).toLocaleString()}) ⓘ`
                : cannotAffordBuild
                ? `Over Cash (${formatCash(career.cash - telemetry.cost)}) ⓘ`
                : '▶ Drive Test'}
            </button>
            {gameMode === 'career' && (
              <button
                className="glass-btn left-briefing-btn"
                onClick={() => setBriefingOpen(true)}
                title="View engineering contract & site clauses"
              >
                📋 Contract
              </button>
            )}
          </div>
          </div>
        </div>
      </div>
      )}

      {/* Prominent Large Cost / Contract Payout Scoreboard + Persistent Fleet Strip */}
      {!welcomeOpen && !demoShowcaseView && (gameMode === 'career' ? (
        !bonusPhaseActive && !briefingOpen && (
        <div
          className={`economy-banner career-banner glass ${!isBuild ? 'mode-test' : ''}`}
          data-demo="econ-banner"
          aria-label="Contract objective and economics"
        >
          <div className="fleet-strip">
            <span className="spacing-pill" data-kind={activeContract.spacingKind}>
              {activeContract.spacingLabel}
            </span>
            {siteConstraint && siteConstraint.clearance !== 'none' && (
              <span className={`clearance-pill ${siteConstraint.clearance}`}>
                {siteConstraint.clearance === 'under-only' ? '⬇ Under Only' : '⬆ Above Only'}
              </span>
            )}
            {fleetSummary.map((item) => {
              const spec = VEHICLE_SPECS[item.kind];
              return (
                <span key={item.kind} className="fleet-chip" title={`${spec.name} · ${spec.tonnageLabel}`}>
                  {item.count > 1 ? <b>{item.count}×</b> : null}
                  <VehiclePictogram kind={item.kind} maxWidth={38} maxHeight={15} />
                  <small>{spec.tonnageLabel}</small>
                </span>
              );
            })}
          </div>
          <div className="econ-sep" />
          <div className="econ-col">
            <span className="econ-label"><InlineIcon kind="cost" /> Build Cost</span>
            <strong className={`econ-value sm ${projectedProfit < 0 || cannotAffordBuild || overBudgetCap ? 'bad' : 'cost'}`}>
              ${telemetry.cost.toLocaleString()}
            </strong>
            <span className="econ-sub">
              {contractMaxBudget !== undefined
                ? `Cap $${contractMaxBudget.toLocaleString()} · `
                : ''}
              Members ${telemetry.supportsCost.toLocaleString()} · Deck ${telemetry.deckCost.toLocaleString()} · Nodes ${telemetry.stationsCost.toLocaleString()}
            </span>
          </div>
          <div className="econ-sep" />
          <div className="econ-col">
            <span className="econ-label"><InlineIcon kind="payout" /> Payout</span>
            <strong className="econ-value sm toll">
              ${contractPayout.toLocaleString()}
            </strong>
            <span className="econ-sub">
              {telemetry.passedVehicles}/{telemetry.totalConvoy} crossed
            </span>
          </div>
          <div className="econ-sep" />
          <div className="econ-col">
            <span className="econ-label">
              <InlineIcon kind={projectedProfit >= 0 ? 'profit-up' : 'profit-down'} /> Est. Profit
            </span>
            <strong className={`econ-value sm ${projectedProfit >= 0 ? 'toll' : 'net-neg'}`}>
              {formatSignedCash(projectedProfit)}
            </strong>
            <span className="econ-sub">
              Fail fee -${estCleanupFee.toLocaleString()}
            </span>
          </div>
          {!isBuild && (
            <>
              <div className="econ-sep" />
              <div className="econ-col">
                <span className="econ-label">Live Load</span>
                <strong
                  className="econ-value sm"
                  style={{ color: activeOnBridgeLoadKg > 0 ? getConvoyLoadTier(activeOnBridgeLoadKg).color : '#94a3b8' }}
                >
                  {formatLoadTons(activeOnBridgeLoadKg)}
                </strong>
                <span className="econ-sub">
                  {telemetry.activeOnBridgeCount} on span
                </span>
              </div>
            </>
          )}
          <div className="margin-bar-track" aria-hidden="true">
            <span
              className={`margin-bar-cost ${projectedProfit < 0 ? 'over' : ''}`}
              style={{ width: `${costPct}%` }}
            />
            {profitPct > 0 && (
              <span className="margin-bar-profit" style={{ width: `${profitPct}%` }} />
            )}
          </div>
        </div>
        )
      ) : (
        <div
          className={`economy-banner glass ${!isBuild ? 'mode-test' : ''}`}
          aria-label="Bridge cost and tolls earned"
        >
          <div className="econ-col">
            <span className="econ-label">Bridge Cost</span>
            <strong className={`econ-value ${overBudget ? 'bad' : 'cost'}`}>
              ${telemetry.cost.toLocaleString()}
            </strong>
            <span className="econ-sub">
              Members ${telemetry.supportsCost.toLocaleString()} · Deck ${telemetry.deckCost.toLocaleString()} · Nodes ${telemetry.stationsCost.toLocaleString()}
            </span>
          </div>
          <div className="econ-sep" />
          <div className="econ-col">
            <span className="econ-label">Tolls Earned</span>
            <strong className="econ-value toll">
              ${telemetry.tollsEarned.toLocaleString()}
            </strong>
            <span className="econ-sub">
              {telemetry.passedVehicles}/{telemetry.totalConvoy} crossed
            </span>
          </div>
          <div className="econ-sep" />
          <div className="econ-col">
            <span className="econ-label">Net</span>
            <strong className={`econ-value ${telemetry.netProfit >= 0 ? 'toll' : 'net-neg'}`}>
              {telemetry.netProfit >= 0
                ? `+$${telemetry.netProfit.toLocaleString()}`
                : `-$${Math.abs(telemetry.netProfit).toLocaleString()}`}
            </strong>
            <span className="econ-sub">
              {telemetry.netProfit >= 0 ? 'Profitable' : 'To break even'}
            </span>
          </div>
        </div>
      ))}

      {/* Live Design-Phase Cost Breakdown Panel (Upper-Left Sky) */}
      {!welcomeOpen &&
        !demoShowcaseView &&
        !demoActive &&
        isBuild &&
        !contractLocked &&
        !briefingOpen &&
        !shopOpen &&
        !contractsModalOpen &&
        !budgetModalOpen &&
        !settlementModal &&
        worldRef.current && (() => {
          const world = worldRef.current!;
          const hasFiniteLimit = Number.isFinite(effectiveBudgetLimit);
          const maxSpend = effectiveBudgetLimit;
          const availableToSpend = hasFiniteLimit ? maxSpend - telemetry.cost : null;
          const limitingLabel =
            contractMaxBudget !== undefined && contractMaxBudget < career.cash
              ? 'Contract Cap'
              : 'Company Cash';
          const fmtMinus = (n: number) =>
            n > 0 ? `−$${Math.round(n).toLocaleString()}` : '$0';

          const grouped = new Map<
            string,
            { count: number; totalLen: number; totalCost: number; rate: number; name: string }
          >();
          for (const m of world.members) {
            const def = MEMBER_MATERIALS[m.materialId];
            const prev = grouped.get(m.materialId);
            const cost = m.restLength * def.costPerM;
            if (prev) {
              prev.count += 1;
              prev.totalLen += m.restLength;
              prev.totalCost += cost;
            } else {
              grouped.set(m.materialId, {
                count: 1,
                totalLen: m.restLength,
                totalCost: cost,
                rate: def.costPerM,
                name: def.name,
              });
            }
          }
          const memberEntries = Array.from(grouped.values());

          return (
            <aside className="live-cost-panel glass" aria-label="Live cost breakdown">
              <div className="live-cost-head">
                <span className="live-cost-title">Cost Breakdown</span>
                <button
                  type="button"
                  className="live-cost-toggle"
                  onClick={() => setCostPanelOpen((v) => !v)}
                  aria-expanded={costPanelOpen}
                  aria-label={costPanelOpen ? 'Collapse cost breakdown' : 'Expand cost breakdown'}
                >
                  {costPanelOpen ? '−' : '+'}
                </button>
              </div>
              <div className={`live-cost-collapse ${costPanelOpen ? 'open' : ''}`}>
                <div className="live-cost-collapse-inner">
                  <div className="live-cost-body">
                    {(gameMode === 'career' || hasFiniteLimit) && (
                      <div className="live-cost-group">
                        <div className="live-cost-sec">Spending Limit</div>
                        {gameMode === 'career' ? (
                          <>
                            <div className="live-cost-row">
                              <span className="live-cost-label">
                                <strong>Company Cash</strong>
                              </span>
                              <strong className="live-cost-val">{formatCash(career.cash)}</strong>
                            </div>
                            {contractMaxBudget !== undefined && (
                              <div className="live-cost-row">
                                <span className="live-cost-label">
                                  <strong>Contract Cap</strong>
                                </span>
                                <strong className="live-cost-val">${contractMaxBudget.toLocaleString()}</strong>
                              </div>
                            )}
                            <div className="live-cost-row limit-total">
                              <span className="live-cost-label">
                                <strong>Max Spend</strong>
                                <small>by {limitingLabel}</small>
                              </span>
                              <strong className="live-cost-val">{formatCash(maxSpend)}</strong>
                            </div>
                          </>
                        ) : (
                          <div className="live-cost-row limit-total">
                            <span className="live-cost-label">
                              <strong>Budget</strong>
                            </span>
                            <strong className="live-cost-val">{formatCash(maxSpend)}</strong>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="live-cost-group">
                      <div className="live-cost-sec">Incurred Costs</div>
                      <div className="live-cost-row">
                        <span className="live-cost-label">
                          <strong>Roadway Deck</strong>
                          <small>
                            {world.level.span} m {world.deckMaterial.name} @ ${world.deckMaterial.costPerM}/m
                          </small>
                        </span>
                        <strong className="live-cost-val">{fmtMinus(telemetry.deckCost)}</strong>
                      </div>
                      <div className="live-cost-row">
                        <span className="live-cost-label">
                          <strong>Deck Nodes</strong>
                          <small>{stationCount + 1} × ${SUPPORT_POINT_COST}</small>
                        </span>
                        <strong className="live-cost-val">{fmtMinus(telemetry.stationsCost)}</strong>
                      </div>
                      {memberEntries.length > 0 ? (
                        memberEntries.map((e) => (
                          <div key={e.name} className="live-cost-row">
                            <span className="live-cost-label">
                              <strong>{e.name}</strong>
                              <small>{e.count}× · {e.totalLen.toFixed(1)} m @ ${e.rate}/m</small>
                            </span>
                            <strong className="live-cost-val">{fmtMinus(e.totalCost)}</strong>
                          </div>
                        ))
                      ) : (
                        <div className="live-cost-row">
                          <span className="live-cost-label">
                            <strong>Members</strong>
                            <small>None placed</small>
                          </span>
                          <strong className="live-cost-val">$0</strong>
                        </div>
                      )}
                      <div className="live-cost-row total">
                        <span className="live-cost-label">
                          <strong>Total Incurred</strong>
                        </span>
                        <strong className="live-cost-val">{fmtMinus(telemetry.cost)}</strong>
                      </div>
                    </div>

                    {availableToSpend !== null && (
                      <div className={`live-cost-bottom ${availableToSpend >= 0 ? 'ok' : 'over'}`}>
                        <span>
                          {availableToSpend >= 0
                            ? 'Available'
                            : `Over ${limitingLabel === 'Contract Cap' ? 'Cap' : 'Cash'}`}
                        </span>
                        <strong>
                          {availableToSpend >= 0
                            ? `$${availableToSpend.toLocaleString()}`
                            : `−$${Math.abs(availableToSpend).toLocaleString()}`}
                        </strong>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </aside>
          );
        })()}

      {/* Large Animated Center Budget Left HUD (Design Mode) */}
      {!welcomeOpen &&
        !demoShowcaseView &&
        isBuild &&
        !contractLocked &&
        !shopOpen &&
        !contractsModalOpen &&
        !budgetModalOpen &&
        budgetLeftTarget !== null && (
          <button
            type="button"
            className={`budget-left-hud ${
              budgetLeftTarget < 0
                ? 'over'
                : effectiveBudgetLimit > 0 && budgetLeftTarget < effectiveBudgetLimit * 0.15
                ? 'low'
                : ''
            } ${budgetDeltaBadge ? 'pop' : ''}`}
            onClick={() => setBudgetModalOpen(true)}
            title="Click for detailed cost vs. budget breakdown"
            aria-label={`${budgetLimitTag}: ${formatCash(budgetLeftTarget)}`}
          >
            <span className="budget-left-head">
              <span className="budget-left-tag">{budgetLimitTag}</span>
              <span className="budget-left-of">/ ${effectiveBudgetLimit.toLocaleString()}</span>
            </span>
            <strong className="budget-left-val">{formatCash(animatedBudgetLeft)}</strong>
            {budgetDeltaBadge && (
              <span
                key={budgetDeltaBadge.key}
                className={`budget-left-delta ${budgetDeltaBadge.amount > 0 ? 'up' : 'down'}`}
              >
                {budgetDeltaBadge.amount > 0
                  ? `+$${budgetDeltaBadge.amount.toLocaleString()}`
                  : `-$${Math.abs(budgetDeltaBadge.amount).toLocaleString()}`}
              </span>
            )}
          </button>
        )}

      {/* Compact Frosted-Glass FPS Indicator (Top-Right) */}
      <div className="fps-hud" aria-label="Frames per second">
        <i
          className="fps-dot"
          style={{
            backgroundColor:
              telemetry.fps >= 50 ? '#34d399' : telemetry.fps >= 30 ? '#fbbf24' : '#fb7185',
          }}
          aria-hidden="true"
        />
        <span>{telemetry.fps} FPS</span>
      </div>

      {/* Unmistakable BONUS ROUND Screen (Career Mode after passing required fleet) */}
      {!welcomeOpen && !demoShowcaseView && gameMode === 'career' && bonusPhaseActive && !settlementModal && (
        <div className="bonus-dock glass" data-demo="bonus-dock" role="region" aria-label="Bonus round extra credits">
          <div className="bonus-title-banner">
            <div className="bonus-title-left">
              <span className="bonus-round-badge">★ BONUS ROUND</span>
              <span className="bonus-round-sub">
                Pick vehicles to earn extra credits — or cash out safely anytime
              </span>
            </div>
            <button type="button" className="primary-btn run bonus-cashout-btn" data-demo="cash-out" onClick={handleCashOutBonus}>
              Cash Out · {formatSignedCash(contractBaseNetProfit + telemetry.bonusTollsEarned)}
            </button>
          </div>

          <div className="bonus-dock-head">
            <div className="bonus-kpi-row">
              <div className="bonus-kpi safe" data-demo="bonus-kpi-safe">
                <span className="bonus-kpi-label">Banked Safe</span>
                <strong>{formatSignedCash(contractBaseNetProfit)}</strong>
              </div>
              <div className={`bonus-kpi pot ${telemetry.bonusTollsEarned > 0 ? 'lit' : ''}`} data-demo="bonus-kpi-pot">
                <span className="bonus-kpi-label">Bonus Earned</span>
                <strong>+${telemetry.bonusTollsEarned.toLocaleString()}</strong>
              </div>
              <div className="bonus-kpi risk" data-demo="collapse-risk">
                <span className="bonus-kpi-label">Collapse Risk</span>
                <strong>-${estBonusRisk.toLocaleString()}</strong>
              </div>
              <div
                className={`bonus-kpi maxload ${displayKicker.isKicker ? 'kicker-active' : ''}`}
                data-demo="bonus-max-passed"
              >
                <span className="bonus-kpi-label">
                  {displayKicker.isKicker
                    ? `🔥 ${displayKicker.label}`
                    : bonusTier >= 2 && tierCapKg < maxPassedLoadKg
                    ? `Max ≤ ${bonusTier}×`
                    : 'Max Passed'}
                </span>
                <strong>
                  {displayKicker.isKicker
                    ? `${(bonusTier >= 2 && tierCapKg < maxPassedLoadKg ? tierCapLabel : maxPassedLoadLabel).replace(' t', '')}→${displayLoadLabel}`
                    : `✓ ${bonusTier >= 2 && tierCapKg < maxPassedLoadKg ? tierCapLabel : maxPassedLoadLabel}`}
                </strong>
              </div>
              {bonusTier === 1 && activeConvoyLoadKg > 0 && (
                <div className="bonus-kpi driving">
                  <span className="bonus-kpi-label">Driving</span>
                  <strong>{formatLoadTons(activeConvoyLoadKg)}</strong>
                </div>
              )}
            </div>

            <div className="bonus-tier-strip" role="tablist" aria-label="Convoy size tier">
              {BONUS_CONVOY_TIERS.map((tier) => {
                const playable = isBonusTierPlayable(bonusUsage, tier);
                const avail = getAvailableCountForTier(bonusUsage, tier);
                const mult = getConvoySizeMultiplier(tier);
                return (
                  <button
                    key={tier}
                    type="button"
                    role="tab"
                    data-demo={`tier-${tier}`}
                    aria-selected={bonusTier === tier}
                    className={`bonus-tier-btn ${bonusTier === tier ? 'active' : ''} ${!playable ? 'exhausted' : ''}`}
                    onClick={() => handleSelectBonusTier(tier)}
                    title={
                      tier === 1
                        ? `Solo runs (1×): ${avail} unused vehicles left`
                        : `${tier}-vehicle convoy (${mult}×): ${avail} unused vehicles left in ${tier}× tier`
                    }
                  >
                    <strong>{tier === 1 ? 'Solo' : `${tier}×`}</strong>
                    <small>{!playable ? 'Done' : `${mult}×`}</small>
                  </button>
                );
              })}
            </div>
          </div>

          {bonusTier === 1 ? (
            <div className="bonus-helper-bar">
              <span>
                <strong>Solo (1×):</strong> Click a vehicle to send it alone. Crossing also clears all lighter solo vehicles — switch to{' '}
                <strong>2×, 3×…</strong> above to reuse every vehicle in convoys!
              </span>
            </div>
          ) : (
            <>
              {currentTierPlayable ? (
                <div className="bonus-staging-bar">
                  <div className="staging-slots">
                    {Array.from({ length: bonusTier }).map((_, idx) => {
                      const pickedKind = stagedBonusVehicles[idx];
                      if (pickedKind) {
                        return (
                          <button
                            key={idx}
                            type="button"
                            className="staging-slot filled"
                            onClick={() =>
                              setStagedBonusVehicles((prev) => prev.filter((k) => k !== pickedKind))
                            }
                            title={`Remove ${VEHICLE_SPECS[pickedKind].name} (${VEHICLE_SPECS[pickedKind].tonnageLabel})`}
                          >
                            <VehiclePictogram kind={pickedKind} maxWidth={26} maxHeight={12} />
                            <em className="slot-ton">{VEHICLE_SPECS[pickedKind].tonnageLabel}</em>
                          </button>
                        );
                      }
                      return (
                        <span key={idx} className="staging-slot empty">
                          +{idx + 1}
                        </span>
                      );
                    })}
                  </div>
                  <div className="staging-actions">
                    <div
                      className={`staging-load-box ${displayLoadKg > 0 ? 'active' : ''} ${isShowingDrivingLoad ? 'driving' : ''}`}
                      data-demo="staging-load"
                      style={displayLoadKg > 0 ? { borderColor: `${displayLoadTier.color}88` } : undefined}
                      aria-label={`Safe limit ${tierCapLabel}, ${isShowingDrivingLoad ? 'driving' : 'convoy'} load ${displayLoadLabel}`}
                    >
                      <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true">
                        <path
                          d="M5.4 5.2 A2.6 2.6 0 0 1 10.6 5.2"
                          fill="none"
                          stroke={displayLoadTier.color}
                          strokeWidth="1.7"
                          strokeLinecap="round"
                        />
                        <path
                          d="M3.6 5.4 L12.4 5.4 L14 13.6 L2 13.6 Z"
                          fill={displayLoadTier.color}
                        />
                      </svg>
                      <div className="staging-load-meta">
                        <span className="staging-load-label">
                          {isShowingDrivingLoad && <i className="staging-live-dot" aria-hidden="true" />}
                          {isShowingDrivingLoad ? 'Driving' : 'Convoy'}
                          {displayLoadKg > 0 && (
                            <span
                              className={`staging-load-delta ${
                                displayKicker.isKicker ? 'kicker' : 'safe'
                              }`}
                            >
                              {displayKicker.isKicker
                                ? `🔥 +${formatLoadTons(displayDeltaKg)} · ${displayKicker.label}`
                                : '✓ Safe Bet'}
                            </span>
                          )}
                        </span>
                        <strong className="staging-load-val" style={{ color: displayLoadKg > 0 ? displayLoadTier.color : '#94a3b8' }}>
                          {displayLoadLabel}
                        </strong>
                      </div>
                      <span className="veh-tier-bars" aria-hidden="true">
                        {[1, 2, 3, 4].map((b) => (
                          <i
                            key={b}
                            style={{
                              height: 5 + b * 3,
                              backgroundColor: b <= displayLoadTier.bars ? displayLoadTier.color : 'rgba(148, 163, 184, 0.24)',
                            }}
                          />
                        ))}
                      </span>
                    </div>
                    {stagedBonusVehicles.length > 0 && (
                      <button
                        type="button"
                        className="mini-link-btn"
                        onClick={() => setStagedBonusVehicles([])}
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      className={`bonus-launch-btn ${stagedKicker.isKicker ? 'kicker' : ''}`}
                      data-demo="send-convoy"
                      disabled={stagedBonusVehicles.length !== bonusTier}
                      onClick={handleLaunchStagedConvoy}
                    >
                      {stagedBonusVehicles.length === bonusTier
                        ? stagedKicker.isKicker
                          ? `🔥 Send ${bonusTier}-Convoy (+$${stagedReward.toLocaleString()} · ${bonusTierMult}× · ${stagedKicker.label})`
                          : `▶ Send ${bonusTier}-Convoy (+$${stagedReward.toLocaleString()} · ${bonusTierMult}×)`
                        : `Pick ${bonusTier - stagedBonusVehicles.length} more (${stagedBonusVehicles.length}/${bonusTier})`}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bonus-tier-done-bar">
                  <span className="coach-cap-note">✓ {bonusTier}× Done</span>
                  <div className="coach-strip-actions">
                    {currentTierDone && (
                      <button
                        type="button"
                        className="glass-btn demo-ctrl-btn"
                        onClick={() =>
                          setDismissedCoachTiers((prev) => prev.filter((t) => t !== bonusTier))
                        }
                      >
                        {bonusTier}× Coach
                      </button>
                    )}
                    {nextPlayableTier && (
                      <button
                        type="button"
                        className="glass-btn demo-ctrl-btn"
                        onClick={() => handleSelectBonusTier(nextPlayableTier)}
                      >
                        {nextPlayableTier}× →
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          <div className="bonus-vehicle-row" data-demo="bonus-vehicle-row">
            {VEHICLE_LIST.map((v) => {
              const tier = getVehicleWeightTier(v.mass);
              const usedInTier = isVehicleUsedInTier(bonusUsage, bonusTier, v.kind);
              const stagedIdx = stagedBonusVehicles.indexOf(v.kind);
              const isStaged = stagedIdx !== -1;
              const tierToll = getBonusVehicleToll(v.kind, bonusTier);
              const soloKicker =
                bonusTier === 1 && !usedInTier ? calcBoundaryKicker(v.mass, tierCapKg) : null;
              const soloIsKicker = Boolean(soloKicker?.isKicker);
              const displayToll = soloIsKicker
                ? calcBonusConvoyReward([v.kind], 1, tierCapKg)
                : tierToll;
              return (
                <button
                  key={v.kind}
                  type="button"
                  data-demo={`bonus-veh-${v.kind}`}
                  disabled={usedInTier}
                  className={`bonus-veh-btn ${usedInTier ? 'used' : ''} ${isStaged ? 'staged' : ''} ${soloIsKicker ? 'kicker-veh' : ''}`}
                  onClick={() => handleBonusVehicleClick(v.kind)}
                  title={
                    usedInTier
                      ? `${v.name} already used in ${bonusTier === 1 ? 'Solo' : `${bonusTier}-vehicle`} tier — choose another convoy size to reuse it`
                      : bonusTier === 1
                      ? soloIsKicker
                        ? `🔥 Push boundary! Send ${v.name} (${v.tonnageLabel}) solo for +$${displayToll.toLocaleString()} (${soloKicker!.label})`
                        : `Send ${v.name} (${v.tonnageLabel}) solo for +$${displayToll.toLocaleString()}`
                      : isStaged
                      ? `Remove ${v.name} from ${bonusTier}-vehicle convoy`
                      : `Add ${v.name} (${v.tonnageLabel}) to ${bonusTier}-vehicle convoy (+$${tierToll.toLocaleString()})`
                  }
                >
                  {isStaged && <span className="veh-order-badge">#{stagedIdx + 1}</span>}
                  {usedInTier && (
                    <span className="veh-used-stamp">
                      ✓ {bonusTier === 1 ? 'Solo' : `${bonusTier}×`}
                    </span>
                  )}
                  <div className="veh-weight-row">
                    <span className="bonus-veh-ton" style={{ color: tier.color }}>
                      {v.tonnageLabel}
                    </span>
                    <span className="veh-tier-bars" aria-hidden="true">
                      {[1, 2, 3, 4].map((b) => (
                        <i
                          key={b}
                          style={{
                            height: 3 + b * 2,
                            backgroundColor: b <= tier.bars ? tier.color : 'rgba(148, 163, 184, 0.22)',
                          }}
                        />
                      ))}
                    </span>
                  </div>
                  <div className="bonus-veh-stage">
                    <VehiclePictogram kind={v.kind} maxWidth={86} maxHeight={34} />
                  </div>
                  <span className="bonus-veh-name">{v.shortName}</span>
                  <span className={`bonus-veh-gain ${bonusTier > 1 || soloIsKicker ? 'boosted' : ''}`}>
                    +${displayToll.toLocaleString()}
                    {soloIsKicker ? (
                      <em>+{Math.round(soloKicker!.kickerBonusRate * 100)}%</em>
                    ) : bonusTier > 1 ? (
                      <em>{bonusTierMult}×</em>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact High-Legibility In-Game Pictorial Coach Popover */}
      {activeCoachReport && (
        <>
          <div
            className="modal-scrim"
            onClick={() =>
              setDismissedCoachTiers((prev) =>
                prev.includes(bonusTier) ? prev : [...prev, bonusTier]
              )
            }
            aria-hidden="true"
          />
          <div
            className="coach-modal"
            data-demo="coach-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Score coach"
          >
            <div className="collapse-modal-head">
              <span className="briefing-pill">
                {activeCoachReport.missedReward > 0 ? '💡' : '★'} {bonusTier}× Coach · ≤ {formatLoadTons(activeCoachReport.capKg)}
              </span>
              <button
                type="button"
                className="collapse-close"
                aria-label="Close coach"
                onClick={() =>
                  setDismissedCoachTiers((prev) =>
                    prev.includes(bonusTier) ? prev : [...prev, bonusTier]
                  )
                }
              >
                ×
              </button>
            </div>

            <div className="coach-hero">
              <strong className={`coach-hero-val ${activeCoachReport.missedReward > 0 ? 'more' : 'max'}`}>
                {activeCoachReport.missedReward > 0
                  ? `+$${activeCoachReport.missedReward.toLocaleString()} more was possible`
                  : `✓ Perfect! Best Possible · +$${activeCoachReport.userReward.toLocaleString()}`}
              </strong>
              <span className="coach-hero-sub">
                {activeCoachReport.missedReward > 0
                  ? `You +$${activeCoachReport.userReward.toLocaleString()} → Better +$${activeCoachReport.optimalReward.toLocaleString()}`
                  : `You picked the highest-scoring combos for ≤ ${formatLoadTons(activeCoachReport.capKg)}.`}
              </span>
            </div>

            {activeCoachReport.optimalGroups.length === 0 ? (
              <div className="coach-combo-row">
                <span className="coach-combo-ton">
                  Lightest {bonusTier}× &gt; {formatLoadTons(activeCoachReport.capKg)}
                </span>
              </div>
            ) : activeCoachReport.missedReward === 0 ? (
              <div className="coach-block" data-demo="coach-you">
                <div className="coach-block-head">
                  <span>Your Picks</span>
                  <span>+${activeCoachReport.userReward.toLocaleString()}</span>
                </div>
                {activeCoachReport.userGroups.map((g, i) => (
                  <div key={i} className="coach-combo-row best">
                    <span className="coach-combo-vehs">
                      {g.vehicles.map((k) => (
                        <VehiclePictogram
                          key={k}
                          kind={k}
                          maxWidth={bonusTier >= 5 ? 44 : 52}
                          maxHeight={bonusTier >= 5 ? 19 : 23}
                        />
                      ))}
                    </span>
                    <span className="coach-combo-nums">
                      <span className="coach-combo-ton">{formatLoadTons(g.totalKg)}</span>
                      <strong className="coach-combo-pay">+${g.reward.toLocaleString()}</strong>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="coach-block" data-demo="coach-you">
                  <div className="coach-block-head">
                    <span>You Played</span>
                    <span>+${activeCoachReport.userReward.toLocaleString()}</span>
                  </div>
                  {activeCoachReport.userGroups.map((g, i) => (
                    <div key={i} className="coach-combo-row">
                      <span className="coach-combo-vehs">
                        {g.vehicles.map((k) => (
                          <VehiclePictogram
                            key={k}
                            kind={k}
                            maxWidth={bonusTier >= 5 ? 44 : 52}
                            maxHeight={bonusTier >= 5 ? 19 : 23}
                          />
                        ))}
                      </span>
                      <span className="coach-combo-nums">
                        <span className="coach-combo-ton">{formatLoadTons(g.totalKg)}</span>
                        <strong className="coach-combo-pay">+${g.reward.toLocaleString()}</strong>
                      </span>
                    </div>
                  ))}
                </div>
                <div className="coach-block" data-demo="coach-best">
                  <div className="coach-block-head">
                    <span>Better Option</span>
                    <span>+${activeCoachReport.optimalReward.toLocaleString()}</span>
                  </div>
                  {activeCoachReport.optimalGroups.map((g, i) => (
                    <div key={i} className="coach-combo-row best">
                      <span className="coach-combo-vehs">
                        {g.vehicles.map((k) => (
                          <VehiclePictogram
                            key={k}
                            kind={k}
                            maxWidth={bonusTier >= 5 ? 44 : 52}
                            maxHeight={bonusTier >= 5 ? 19 : 23}
                          />
                        ))}
                      </span>
                      <span className="coach-combo-nums">
                        <span className="coach-combo-ton">{formatLoadTons(g.totalKg)}</span>
                        <strong className="coach-combo-pay">+${g.reward.toLocaleString()}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div className="coach-actions">
              {nextPlayableTier && (
                <button
                  type="button"
                  className="glass-btn-primary"
                  onClick={() => {
                    setDismissedCoachTiers((prev) =>
                      prev.includes(bonusTier) ? prev : [...prev, bonusTier]
                    );
                    handleSelectBonusTier(nextPlayableTier);
                  }}
                >
                  Try {nextPlayableTier}× Tier →
                </button>
              )}
              <button
                type="button"
                className="glass-btn"
                onClick={() =>
                  setDismissedCoachTiers((prev) =>
                    prev.includes(bonusTier) ? prev : [...prev, bonusTier]
                  )
                }
              >
                Continue
              </button>
            </div>
          </div>
        </>
      )}

      {/* Cost vs. Budget Breakdown Modal (clickable from Over Cap / Over Cash / Budget Left HUD) */}
      {budgetModalOpen && !welcomeOpen && !demoShowcaseView && (
        <>
          <div className="modal-scrim" onClick={() => setBudgetModalOpen(false)} aria-hidden="true" />
          <div
            className="coach-modal budget-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Cost vs budget breakdown"
          >
            <div className="collapse-modal-head">
              <span className="briefing-pill">
                Cost Breakdown · {activeContract.title}
              </span>
              <button
                type="button"
                className="collapse-close"
                aria-label="Close cost breakdown"
                onClick={() => setBudgetModalOpen(false)}
              >
                ×
              </button>
            </div>

            {(() => {
              const world = worldRef.current!;
              const maxSpend = effectiveBudgetLimit;
              const availableToSpend = maxSpend - telemetry.cost;
              const limitingLabel =
                contractMaxBudget !== undefined && contractMaxBudget < career.cash
                  ? 'Contract Cap'
                  : 'Company Cash';
              const fmtMinus = (n: number) =>
                n > 0 ? `−$${Math.round(n).toLocaleString()}` : '$0';

              const grouped = new Map<
                string,
                { count: number; totalLen: number; totalCost: number; rate: number; name: string }
              >();
              for (const m of world.members) {
                const def = MEMBER_MATERIALS[m.materialId];
                const prev = grouped.get(m.materialId);
                const cost = m.restLength * def.costPerM;
                if (prev) {
                  prev.count += 1;
                  prev.totalLen += m.restLength;
                  prev.totalCost += cost;
                } else {
                  grouped.set(m.materialId, {
                    count: 1,
                    totalLen: m.restLength,
                    totalCost: cost,
                    rate: def.costPerM,
                    name: def.name,
                  });
                }
              }
              const memberEntries = Array.from(grouped.values());

              const otherLimitNote =
                availableToSpend < 0
                  ? limitingLabel === 'Contract Cap' && telemetry.cost > career.cash
                    ? `Also $${(telemetry.cost - career.cash).toLocaleString()} over your ${formatCash(career.cash)} cash`
                    : limitingLabel === 'Company Cash' &&
                        contractMaxBudget !== undefined &&
                        telemetry.cost > contractMaxBudget
                      ? `Also $${(telemetry.cost - contractMaxBudget).toLocaleString()} over the $${contractMaxBudget.toLocaleString()} cap`
                      : null
                  : null;

              return (
                <>
                  {/* Block 1: Spending Limit */}
                  <div className="budget-rows">
                    <div className="budget-section-label">Spending Limit</div>
                    <div className="budget-row">
                      <span className="budget-row-label">
                        <strong>Company Cash</strong>
                      </span>
                      <strong className="budget-row-val">{formatCash(career.cash)}</strong>
                    </div>
                    {contractMaxBudget !== undefined && (
                      <div className="budget-row">
                        <span className="budget-row-label">
                          <strong>Contract Cap</strong>
                        </span>
                        <strong className="budget-row-val">${contractMaxBudget.toLocaleString()}</strong>
                      </div>
                    )}
                    <div className="budget-row limit-total">
                      <span className="budget-row-label">
                        <strong>Max You Can Spend</strong>
                        <small>limited by {limitingLabel}</small>
                      </span>
                      <strong className="budget-row-val">{formatCash(maxSpend)}</strong>
                    </div>
                  </div>

                  {/* Block 2: Incurred Costs */}
                  <div className="budget-rows">
                    <div className="budget-section-label">Incurred Costs</div>
                    <div className="budget-row">
                      <span className="budget-row-label">
                        <strong>Roadway Deck</strong>
                        <small>
                          {world.level.span} m {world.deckMaterial.name} @ ${world.deckMaterial.costPerM}/m
                        </small>
                      </span>
                      <strong className="budget-row-val">{fmtMinus(telemetry.deckCost)}</strong>
                    </div>
                    <div className="budget-row">
                      <span className="budget-row-label">
                        <strong>Deck Nodes</strong>
                        <small>{stationCount + 1} nodes @ ${SUPPORT_POINT_COST}/node</small>
                      </span>
                      <strong className="budget-row-val">{fmtMinus(telemetry.stationsCost)}</strong>
                    </div>
                    {memberEntries.length > 0 ? (
                      memberEntries.map((e) => (
                        <div key={e.name} className="budget-row">
                          <span className="budget-row-label">
                            <strong>{e.name}</strong>
                            <small>{e.count}× · {e.totalLen.toFixed(1)} m @ ${e.rate}/m</small>
                          </span>
                          <strong className="budget-row-val">{fmtMinus(e.totalCost)}</strong>
                        </div>
                      ))
                    ) : (
                      <div className="budget-row">
                        <span className="budget-row-label">
                          <strong>Structural Members</strong>
                          <small>None placed</small>
                        </span>
                        <strong className="budget-row-val">$0</strong>
                      </div>
                    )}
                    <div className="budget-row total">
                      <span>Total Incurred</span>
                      <strong>{fmtMinus(telemetry.cost)}</strong>
                    </div>
                  </div>

                  {/* Block 3: Bottom Line */}
                  <div className={`budget-available-box ${availableToSpend >= 0 ? 'ok' : 'over'}`}>
                    <span className="budget-available-label">
                      <strong>
                        {availableToSpend >= 0 ? 'Available to Spend' : `Over ${limitingLabel}`}
                      </strong>
                      {otherLimitNote && <small>{otherLimitNote}</small>}
                    </span>
                    <strong className="budget-available-val">
                      {availableToSpend >= 0
                        ? `$${availableToSpend.toLocaleString()}`
                        : `−$${Math.abs(availableToSpend).toLocaleString()}`}
                    </strong>
                  </div>
                </>
              );
            })()}

            <div className="coach-actions">
              <button
                type="button"
                className="glass-btn"
                onClick={() => {
                  setBudgetModalOpen(false);
                  setActivePanelTab('stations');
                }}
              >
                Tune Nodes (−${SUPPORT_POINT_COST}/node)
              </button>
              <button
                type="button"
                className="glass-btn"
                onClick={() => {
                  setBudgetModalOpen(false);
                  setActivePanelTab('buildMat');
                }}
              >
                Edit Members
              </button>
              <button
                type="button"
                className="glass-btn-primary"
                onClick={() => setBudgetModalOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </>
      )}

      {/* Safe Bet Confirmation Modal (when launching ≤ proven Max Passed load while a kicker option exists) */}
      {safeBetPending && !welcomeOpen && !demoShowcaseView && !settlementModal && (
        <>
          <div className="modal-scrim" onClick={() => setSafeBetPending(null)} aria-hidden="true" />
          <div
            className="coach-modal safe-bet-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Safe bet notice"
          >
            <div className="collapse-modal-head">
              <span className="briefing-pill">
                SAFE BET · ≤ {formatLoadTons(safeBetPending.provenCapKg)} PROVEN
              </span>
              <button
                type="button"
                className="collapse-close"
                aria-label="Close safe bet notice"
                onClick={() => setSafeBetPending(null)}
              >
                ×
              </button>
            </div>

            <div className="coach-hero">
              <strong className="coach-hero-val max">Playing It Safe</strong>
            </div>

            <p className="safe-bet-msg">
              Your <strong>{formatLoadTons(safeBetPending.loadKg)}</strong> run is within your proven{' '}
              <strong>{formatLoadTons(safeBetPending.provenCapKg)}</strong> limit, so it earns standard pay
              without the <strong>+25%–+100% Boundary Kicker</strong> for pushing heavier loads. Totally your choice!
            </p>

            <div className="coach-block">
              <div className="coach-block-head">
                <span>Your Safe Bet</span>
                <span>+${safeBetPending.safeReward.toLocaleString()}</span>
              </div>
              <div className="coach-combo-row">
                <span className="coach-combo-vehs">
                  {safeBetPending.kinds.map((k, idx) => (
                    <VehiclePictogram key={`${k}-${idx}`} kind={k} maxWidth={44} maxHeight={20} />
                  ))}
                </span>
                <span className="coach-combo-nums">
                  <span className="coach-combo-ton">{formatLoadTons(safeBetPending.loadKg)}</span>
                  <strong className="coach-combo-pay">+${safeBetPending.safeReward.toLocaleString()}</strong>
                </span>
              </div>
            </div>

            <div className="coach-block">
              <div className="coach-block-head">
                <span>🔥 Push Boundary · {safeBetPending.opportunity.kicker.label}</span>
                <span className="kicker-extra-pill">
                  +${safeBetPending.opportunity.extraReward.toLocaleString()} more
                </span>
              </div>
              <div className="coach-combo-row kicker-row">
                <span className="coach-combo-vehs">
                  {safeBetPending.opportunity.exampleKinds.map((k, idx) => (
                    <VehiclePictogram key={`${k}-${idx}`} kind={k} maxWidth={44} maxHeight={20} />
                  ))}
                </span>
                <span className="coach-combo-nums">
                  <span className="coach-combo-ton">
                    {formatLoadTons(safeBetPending.opportunity.exampleLoadKg)} (+{formatLoadTons(safeBetPending.opportunity.deltaOverCapKg)})
                  </span>
                  <strong className="coach-combo-pay">
                    +${safeBetPending.opportunity.exampleReward.toLocaleString()}
                  </strong>
                </span>
              </div>
            </div>

            <div className="coach-actions">
              <button
                type="button"
                className="glass-btn"
                onClick={() => setSafeBetPending(null)}
              >
                Pick Heavier Load
              </button>
              <button
                type="button"
                className="glass-btn-primary"
                onClick={() =>
                  executeBonusLaunch(
                    safeBetPending.tier,
                    safeBetPending.kinds,
                    safeBetPending.provenCapKg
                  )
                }
              >
                Send Safe Bet (+${safeBetPending.safeReward.toLocaleString()})
              </button>
            </div>

            <label className="safe-bet-skip">
              <input
                type="checkbox"
                checked={skipSafeBetModal}
                onChange={(e) => setSkipSafeBetModal(e.target.checked)}
              />
              Don't remind me for the rest of this round
            </label>
          </div>
        </>
      )}

      {/* Hidden file input shared by Welcome & Shop Import Save buttons */}
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={handleImportSaveFile}
      />

      {/* Toast Notification */}
      {shopToast && <div className="career-toast glass">{shopToast}</div>}

      {/* Upper-Sky Engineering Contract Document (NO scrim — river & canyon stay 100% visible) */}
      {!welcomeOpen && !demoShowcaseView && gameMode === 'career' && briefingOpen && !shopOpen && (
        <div
          className="career-modal briefing-modal contract-sheet"
          data-demo="briefing-modal"
          role="dialog"
          aria-modal="false"
          aria-labelledby="briefing-title"
        >
          <div className="contract-doc-head">
            <div className="contract-doc-meta">
              <span className="contract-ref">
                {activeContract.isEndless
                  ? `CONTRACT NO. ∞-${activeContract.index}`
                  : `CONTRACT NO. ${String(activeContract.index).padStart(2, '0')}/${CURATED_CONTRACT_COUNT}`}
              </span>
              <span className="contract-client">CLIENT: {activeContract.client}</span>
            </div>
            <div className="contract-doc-right">
              <span className="contract-seal">TENDER BRIEF</span>
              <button
                type="button"
                className="glass-btn briefing-head-btn"
                onClick={handleStartDemo}
                title="Play narrated interactive demo"
              >
                ▶ Demo
              </button>
              {contractSigned && (
                <button
                  type="button"
                  className="collapse-close"
                  onClick={() => setBriefingOpen(false)}
                  aria-label="Close contract"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          <div className="contract-title-row">
            <h2 id="briefing-title" data-demo="briefing-title" className="briefing-title">
              {activeContract.title}
            </h2>
            <div className="briefing-specs" data-demo="briefing-specs">
              {activeContract.siteSummary
                .split('·')
                .map((s) => s.trim())
                .filter(Boolean)
                .map((part) => (
                  <span key={part} className="briefing-spec-chip">
                    {part}
                  </span>
                ))}
              <span className="spacing-pill" data-kind={activeContract.spacingKind}>
                {activeContract.spacingLabel}
              </span>
            </div>
          </div>

          {siteConstraint && (
            <div className="contract-clauses">
              <div className="contract-clause-tags">
                {siteConstraint.clearance !== 'none' && (
                  <span className={`clearance-pill ${siteConstraint.clearance}`}>
                    {siteConstraint.clearance === 'under-only' ? '⬇ Under-Deck Only' : '⬆ Above-Deck Only'} · {siteConstraint.label}
                  </span>
                )}
                {siteConstraint.maxBudget !== undefined && (
                  <span className="clause-cap-pill">
                    Cap ${siteConstraint.maxBudget.toLocaleString()}
                  </span>
                )}
                <span className="contract-clause-hint">{siteConstraint.hint}</span>
              </div>
              {siteConstraint.recommendedUnlock &&
                !career.unlockedIds.includes(siteConstraint.recommendedUnlock) &&
                (() => {
                  const recItem = getShopItem(siteConstraint.recommendedUnlock);
                  if (!recItem) return null;
                  return (
                    <button
                      type="button"
                      className="clause-unlock-btn"
                      onClick={() => setShopOpen(true)}
                    >
                      🛒 Unlock {recItem.name}
                    </button>
                  );
                })()}
            </div>
          )}

          <div className="briefing-fleet-strip" data-demo="briefing-fleet">
            {activeContract.convoy.map((entry, idx) => {
              const spec = VEHICLE_SPECS[entry.kind];
              return (
                <div key={`${entry.kind}-${idx}`} className="briefing-veh-card compact">
                  <span className="b-veh-order">#{idx + 1}</span>
                  <VehiclePictogram kind={entry.kind} maxWidth={72} maxHeight={26} />
                  <div className="b-veh-inline">
                    <span className="b-veh-ton">{spec.tonnageLabel}</span>
                    <span className="b-veh-toll">+${spec.toll.toLocaleString()}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="contract-footer-row">
            <div className="briefing-payout-box compact" data-demo="briefing-payout">
              <div>
                <span>Payout</span>
                <strong>${contractPayout.toLocaleString()}</strong>
              </div>
              {contractMaxBudget !== undefined && (
                <div>
                  <span>Budget Cap</span>
                  <strong>${contractMaxBudget.toLocaleString()}</strong>
                </div>
              )}
              <div>
                <span>Your Cash</span>
                <strong>{formatCash(career.cash)}</strong>
              </div>
              <div>
                <span>Fail Fee</span>
                <strong>12%</strong>
              </div>
            </div>
            <div className="collapse-actions briefing-actions compact">
              <button
                type="button"
                className="glass-btn-primary"
                data-demo="briefing-start"
                onClick={() => {
                  setContractSigned(true);
                  setBriefingOpen(false);
                }}
              >
                {contractSigned ? 'Continue Building →' : '✍ Sign & Build →'}
              </button>
              <button
                type="button"
                className="glass-btn"
                data-demo="briefing-reroll"
                onClick={handleRerollSite}
                title="Issue a Change Order — revise project span, anchor layout & fleet requirements"
              >
                📋 Change Order
              </button>
              <button
                type="button"
                className="glass-btn"
                data-demo="briefing-shop"
                onClick={() => setShopOpen(true)}
              >
                🛒 Shop
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Engineering Shop Modal */}
      {gameMode === 'career' && shopOpen && (
        <>
          <div className="modal-scrim" onClick={() => setShopOpen(false)} aria-hidden="true" />
          <div className="career-modal wide shop-modal glass" role="dialog" aria-modal="true" aria-labelledby="shop-title">
            <div className="collapse-modal-head">
              <span className="shop-eyebrow">Engineering Catalog</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="shop-cash-pill">Cash {formatCash(career.cash)}</span>
                <button
                  type="button"
                  className="collapse-close"
                  onClick={() => setShopOpen(false)}
                  aria-label="Close shop"
                >
                  ×
                </button>
              </div>
            </div>
            <h2 id="shop-title" className="collapse-title">Upgrade Your Engineering Firm</h2>
            <p className="collapse-copy">
              Invest contract profits in stronger materials and long-span templates. Timber, RC Pier, RC Slab &amp; Warren Truss are included free.
            </p>
            <div className="shop-sections">
              {(() => {
                const templateItems = CAREER_SHOP_ITEMS.filter((i) => i.category === 'template');
                const materialItems = CAREER_SHOP_ITEMS.filter((i) => i.category === 'material');
                const deckItems = CAREER_SHOP_ITEMS.filter((i) => i.category === 'deck');
                const renderShopCard = (item: (typeof CAREER_SHOP_ITEMS)[number]) => {
                  const owned = career.unlockedIds.includes(item.id);
                  const canBuy = !owned && career.cash >= item.price;
                  return (
                    <div key={item.id} className={`shop-card ${owned ? 'owned' : ''}`}>
                      <div className="shop-visual">
                        <ShopPictogram id={item.id} />
                      </div>
                      <div className="shop-card-body">
                        <div className="shop-card-head">
                          <strong className="shop-name">{item.name}</strong>
                          <span className="shop-best-tag">{item.bestFor}</span>
                        </div>
                        <p className="shop-desc">{item.description}</p>
                        <div className="shop-card-foot">
                          <div className="strength-pips" aria-label={`Strength ${item.strength} of 5`}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <span
                                key={n}
                                className={`strength-pip ${n <= item.strength ? 'on' : ''}`}
                              />
                            ))}
                          </div>
                          <button
                            type="button"
                            className={`shop-buy-btn ${owned ? 'owned' : canBuy ? 'ready' : ''}`}
                            disabled={owned || !canBuy}
                            onClick={() => handleBuyShopItem(item.id)}
                          >
                            {owned
                              ? '✓ Owned'
                              : canBuy
                              ? `Unlock $${item.price.toLocaleString()}`
                              : `$${item.price.toLocaleString()}`}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                };
                return (
                  <>
                    <section className="shop-zone zone-template">
                      <div className="shop-section-head">
                        <span className="shop-section-title-wrap">
                          <span className="shop-zone-index">01</span>
                          <span className="shop-section-title">Bridge Templates</span>
                        </span>
                        <span className="shop-section-note">Pier &amp; Warren included</span>
                      </div>
                      <div className="shop-grid">{templateItems.map(renderShopCard)}</div>
                    </section>
                    <div className="shop-bottom-split">
                      <section className="shop-zone zone-material">
                        <div className="shop-section-head">
                          <span className="shop-section-title-wrap">
                            <span className="shop-zone-index">02</span>
                            <span className="shop-section-title">Structural Members</span>
                          </span>
                          <span className="shop-section-note">Timber &amp; RC Pier included</span>
                        </div>
                        <div className="shop-grid-2">{materialItems.map(renderShopCard)}</div>
                      </section>
                      <section className="shop-zone zone-deck">
                        <div className="shop-section-head">
                          <span className="shop-section-title-wrap">
                            <span className="shop-zone-index">03</span>
                            <span className="shop-section-title">Roadway Deck</span>
                          </span>
                          <span className="shop-section-note">Timber &amp; RC Slab included</span>
                        </div>
                        <div className="shop-grid-1">{deckItems.map(renderShopCard)}</div>
                      </section>
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="shop-footer">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {career.cash < EMERGENCY_LOAN_THRESHOLD && (
                  <button type="button" className="action-btn loan-btn" onClick={handleTakeEmergencyLoan}>
                    Take +${EMERGENCY_LOAN_AMOUNT.toLocaleString()} Loan
                  </button>
                )}
                {!confirmResetCareer ? (
                  <button
                    type="button"
                    className="chip-btn danger"
                    onClick={() => setConfirmResetCareer(true)}
                  >
                    Reset Career
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="chip-btn danger active"
                      onClick={handleResetCareer}
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => setConfirmResetCareer(false)}
                    >
                      Cancel
                    </button>
                  </>
                )}
                <button type="button" className="chip-btn" onClick={handleExportSave}>
                  Export Save
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => importInputRef.current?.click()}
                >
                  Import Save
                </button>
                <span style={{ fontSize: 10, color: 'rgba(226,232,240,0.58)' }}>
                  Auto-saved locally
                </span>
              </div>
              <button type="button" className="shop-done-btn" onClick={() => setShopOpen(false)}>
                Done
              </button>
            </div>
          </div>
        </>
      )}

      {/* 30-Level + Endless Firm Contracts Browser Modal */}
      {gameMode === 'career' && contractsModalOpen && (
        <>
          <div className="modal-scrim" onClick={() => setContractsModalOpen(false)} aria-hidden="true" />
          <div
            className="career-modal wide contracts-modal glass"
            role="dialog"
            aria-modal="true"
            aria-labelledby="contracts-modal-title"
          >
            <div className="collapse-modal-head">
              <span className="shop-eyebrow">Career Campaign · 30 Levels + Endless ∞</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="shop-cash-pill">
                  ✓ {curatedCompletedCount}/{CURATED_CONTRACT_COUNT}
                  {endlessCompletedCount > 0 ? ` · ∞ +${endlessCompletedCount}` : ''}
                </span>
                <button
                  type="button"
                  className="collapse-close"
                  onClick={() => setContractsModalOpen(false)}
                  aria-label="Close contracts"
                >
                  ×
                </button>
              </div>
            </div>
            <h2 id="contracts-modal-title" className="collapse-title">Select Contract</h2>

            <div className="contracts-scroll">
              {Array.from(new Set(CAREER_CONTRACTS.map((c) => c.chapter))).map((chapter, chIdx) => {
                const list = CAREER_CONTRACTS.filter((c) => c.chapter === chapter);
                const doneInCh = list.filter((c) => career.completedContractIds.includes(c.id)).length;
                return (
                  <section key={chapter} className="contracts-chapter">
                    <div className="contracts-chapter-head">
                      <span>
                        <b>Ch. {chIdx + 1}</b> · {chapter}
                      </span>
                      <span className="contracts-chapter-meta">
                        Levels {list[0].index}–{list[list.length - 1].index} · {doneInCh}/{list.length}
                      </span>
                    </div>
                    <div className="contracts-grid">
                      {list.map((c) => {
                        const unlocked = isContractUnlocked(career, c.id);
                        const done = career.completedContractIds.includes(c.id);
                        const current = activeContract.id === c.id;
                        const best = career.bestProfitByContract[c.id];
                        return (
                          <button
                            key={c.id}
                            type="button"
                            disabled={!unlocked}
                            className={`contract-tile ${done ? 'done' : ''} ${current ? 'current' : ''} ${!unlocked ? 'locked' : ''}`}
                            onClick={() => loadCareerContract(c.id, true)}
                            title={
                              unlocked
                                ? `#${c.index} ${c.title} · ${c.siteSummary}`
                                : `Complete Contract #${c.index - 1} to unlock`
                            }
                          >
                            <div className="contract-tile-top">
                              <span className="contract-tile-num">#{c.index}</span>
                              <span className="contract-tile-icon">
                                {done ? '✓' : unlocked ? (current ? '●' : '') : '🔒'}
                              </span>
                            </div>
                            <strong className="contract-tile-name">{c.title}</strong>
                            <span className="contract-tile-sub">
                              {done && best !== undefined
                                ? formatSignedCash(best)
                                : c.siteSummary.split('·')[0].trim()}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

              <section className="contracts-chapter endless-banner">
                <div className="contracts-chapter-head">
                  <span>
                    <b>∞</b> · Endless Firm (31+)
                  </span>
                  <span className="contracts-chapter-meta">
                    {highestUnlockedEndless !== null
                      ? `${endlessCompletedCount} cleared · Next #${highestUnlockedEndless}`
                      : 'Complete Contract #30 to unlock'}
                  </span>
                </div>
                {highestUnlockedEndless !== null ? (
                  <div className="endless-row">
                    <div className="endless-chips">
                      {endlessCompletedIds.slice(-6).map((eid) => {
                        const idx = parseEndlessIndex(eid)!;
                        return (
                          <button
                            key={eid}
                            type="button"
                            className="contract-tile done endless-chip"
                            onClick={() => loadCareerContract(eid, true)}
                          >
                            <span>✓ #{idx}</span>
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className="glass-btn-primary endless-launch-btn"
                      onClick={() =>
                        loadCareerContract(
                          makeEndlessContractId(highestUnlockedEndless),
                          true
                        )
                      }
                    >
                      Play Endless #{highestUnlockedEndless} (
                      {getEndlessContract(highestUnlockedEndless, career.careerSeed).title.split(' #')[0]}
                      ) →
                    </button>
                  </div>
                ) : (
                  <div className="endless-locked-note">
                    Finish the 30-level campaign to unlock infinite escalating procedural contracts.
                  </div>
                )}
              </section>
            </div>
          </div>
        </>
      )}

      {/* Career Settlement Modals (Main Collapse / Bonus Collapse / Cash-Out) */}
      {gameMode === 'career' && settlementModal?.kind === 'main-collapse' && (
        <>
          <div className="collapse-scrim" onClick={handleReinforceFromModal} aria-hidden="true" />
          <div className="collapse-modal glass" role="dialog" aria-modal="true" aria-labelledby="career-collapse-title">
            <svg className="collapse-pointer" viewBox="0 0 44 28" fill="none" aria-hidden="true">
              <path d="M42 14 H8 M16 5 L6 14 L16 23" stroke="#38bdf8" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <div className="collapse-modal-head">
              <span className="collapse-pill">✕ Contract Failed</span>
              <button type="button" className="collapse-close" onClick={handleReinforceFromModal} aria-label="Close">×</button>
            </div>
            <div className="modal-hero-row">
              <BrokenBridgeIcon />
              <div>
                <h2 id="career-collapse-title" className="collapse-title">Reinforce &amp; Retest</h2>
                <p className="collapse-copy">
                  A <strong>12% cleanup fee</strong> was charged — strengthen it at the lowest cost.
                </p>
              </div>
            </div>
            <div className="collapse-stats">
              <div className="collapse-stat">
                <span>Build Cost</span>
                <strong>${settlementModal.buildCost.toLocaleString()}</strong>
              </div>
              <div className="collapse-stat">
                <span>Cleanup Fee</span>
                <strong style={{ color: '#fb7185' }}>-${settlementModal.cleanupFee.toLocaleString()}</strong>
              </div>
              <div className="collapse-stat">
                <span>Passed</span>
                <strong>{telemetry.passedVehicles}/{telemetry.totalConvoy}</strong>
              </div>
              <div className="collapse-stat">
                <span>Cash Left</span>
                <strong style={{ color: career.cash < 0 ? '#fb7185' : '#7dd3fc' }}>{formatCash(career.cash)}</strong>
              </div>
            </div>
            <div className="collapse-guide-list">
              <div className="collapse-guide-item">
                <span className="collapse-guide-arrow">←</span>
                <span className="spotlight-badge">1</span>
                <MaterialSwatchIcon kind="steel" compact />
                <div className="collapse-guide-text">
                  <strong>Members</strong>
                  Upgrade bars or drag braces onto weak spans
                </div>
              </div>
              <div className="collapse-guide-item">
                <span className="collapse-guide-arrow">←</span>
                <span className="spotlight-badge">2</span>
                <DeckSwatchIcon kind="concrete" compact />
                <div className="collapse-guide-text">
                  <strong>Deck Material</strong>
                  Switch deck slab for higher yield strength
                </div>
              </div>
              <div className="collapse-guide-item">
                <span className="collapse-guide-arrow">←</span>
                <span className="spotlight-badge">3</span>
                <StationsMiniIcon count={7} />
                <div className="collapse-guide-text">
                  <strong>Deck Nodes</strong>
                  Add bays to distribute heavy axle loads
                </div>
              </div>
            </div>
            {career.cash < EMERGENCY_LOAN_THRESHOLD && (
              <button type="button" className="action-btn loan-btn" style={{ width: '100%' }} onClick={handleTakeEmergencyLoan}>
                Take +${EMERGENCY_LOAN_AMOUNT.toLocaleString()} Emergency Bank Loan
              </button>
            )}
            <div className="collapse-actions">
              <button type="button" className="primary-btn edit" onClick={handleReinforceFromModal}>
                Reinforce Bridge
              </button>
              <button
                type="button"
                className="action-btn"
                style={{ border: '1px solid rgba(148,163,184,0.25)', padding: '8px 12px' }}
                onClick={() => setShopOpen(true)}
              >
                🛒 Shop
              </button>
            </div>
          </div>
        </>
      )}

      {gameMode === 'career' && settlementModal?.kind === 'bonus-collapse' && (
        <>
          <div className="modal-scrim" aria-hidden="true" />
          <div
            className="career-modal glass"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bonus-collapse-title"
          >
            <div className="collapse-modal-head">
              <span className="collapse-pill">✕ Bonus Run Collapse</span>
            </div>
            <div className="modal-hero-row">
              <BrokenBridgeIcon />
              <div>
                <h2 id="bonus-collapse-title" className="collapse-title">Pushed Too Far!</h2>
                <p className="collapse-copy">
                  Base profit kept, bonus pot forfeited, and <strong>50% maintenance</strong> charged.
                </p>
              </div>
            </div>
            <div className="collapse-stats">
              <div className="collapse-stat">
                <span><InlineIcon kind="shield" /> Base Kept</span>
                <strong style={{ color: '#34d399' }}>{formatSignedCash(settlementModal.baseNetProfit)}</strong>
              </div>
              <div className="collapse-stat">
                <span>Bonus Lost</span>
                <strong style={{ color: '#fcd34d' }}>-${settlementModal.forfeitedBonus.toLocaleString()}</strong>
              </div>
              <div className="collapse-stat">
                <span><InlineIcon kind="wrench" /> Repair</span>
                <strong style={{ color: '#fb7185' }}>-${settlementModal.maintenanceBill.toLocaleString()}</strong>
              </div>
              <div className="collapse-stat">
                <span>Cash Now</span>
                <strong style={{ color: '#7dd3fc' }}>{formatCash(career.cash)}</strong>
              </div>
            </div>
            {career.cash < EMERGENCY_LOAN_THRESHOLD && (
              <button type="button" className="action-btn loan-btn" style={{ width: '100%' }} onClick={handleTakeEmergencyLoan}>
                Take +${EMERGENCY_LOAN_AMOUNT.toLocaleString()} Emergency Bank Loan
              </button>
            )}
            <div className="collapse-actions">
              {nextContract && (
                <button
                  type="button"
                  className="primary-btn run"
                  onClick={() => loadCareerContract(nextContract.id, true)}
                >
                  {activeContract.id === campaignFinaleId
                    ? `Next: Endless #${nextContract.index} →`
                    : `Next: ${nextContract.title} →`}
                </button>
              )}
              <button
                type="button"
                className="primary-btn edit"
                onClick={handleRebuildFromBonusCollapse}
              >
                Rebuild &amp; Retry
              </button>
              <button
                type="button"
                className="glass-btn"
                onClick={handleReinforceFromModal}
              >
                Edit Bridge
              </button>
            </div>
          </div>
        </>
      )}

      {gameMode === 'career' && settlementModal?.kind === 'cash-out' && (
        <>
          <div className="modal-scrim" aria-hidden="true" />
          <div
            className="career-modal glass"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cashout-title"
          >
            <div className="collapse-modal-head">
              <span className="outcome-pill passed">
                {settlementModal.contractId === campaignFinaleId
                  ? '🏆 Campaign Complete · Endless Unlocked!'
                  : '✓ Contract Complete'}
              </span>
            </div>
            <div className="modal-hero-row">
              <TrophyBannerIcon />
              <div>
                <h2 id="cashout-title" className="collapse-title">Profits Banked!</h2>
                <p className="collapse-copy">
                  Great engineering on <strong>{getContractById(settlementModal.contractId, career.careerSeed).title}</strong>.
                </p>
              </div>
            </div>
            {(() => {
              const b = Math.max(0, settlementModal.baseNetProfit);
              const bn = Math.max(0, settlementModal.bonusEarned);
              const tot = Math.max(1, b + bn);
              return (
                <div className="earnings-bar" aria-hidden="true">
                  <span className="earn-base" style={{ width: `${(b / tot) * 100}%` }} />
                  <span className="earn-bonus" style={{ width: `${(bn / tot) * 100}%` }} />
                </div>
              );
            })()}
            <div className="collapse-stats">
              <div className="collapse-stat">
                <span>Base Profit</span>
                <strong style={{ color: '#34d399' }}>{formatSignedCash(settlementModal.baseNetProfit)}</strong>
              </div>
              <div className="collapse-stat">
                <span>Bonus Banked</span>
                <strong style={{ color: '#fcd34d' }}>+${settlementModal.bonusEarned.toLocaleString()}</strong>
              </div>
              <div className="collapse-stat">
                <span>Total Earned</span>
                <strong style={{ color: '#34d399' }}>{formatSignedCash(settlementModal.totalProfit)}</strong>
              </div>
              <div className="collapse-stat">
                <span>Company Cash</span>
                <strong style={{ color: '#7dd3fc' }}>{formatCash(career.cash)}</strong>
              </div>
            </div>
            <div className="collapse-actions">
              {nextContract && (
                <button
                  type="button"
                  className="primary-btn run"
                  onClick={() => loadCareerContract(nextContract.id, true)}
                >
                  {activeContract.id === campaignFinaleId
                    ? `Next: Endless #${nextContract.index} →`
                    : `Next: ${nextContract.title} →`}
                </button>
              )}
              <button
                type="button"
                className="primary-btn edit"
                onClick={() => setShopOpen(true)}
              >
                🛒 Shop
              </button>
              <button
                type="button"
                className="action-btn"
                style={{ border: '1px solid rgba(148,163,184,0.28)', padding: '8px 12px' }}
                onClick={() => loadCareerContract(settlementModal.contractId, false)}
              >
                Optimize
              </button>
            </div>
          </div>
        </>
      )}

      {/* Sandbox Collapse Objective Modal pointing to right-panel reinforcement controls */}
      {gameMode === 'sandbox' && collapseModalOpen && (
        <>
          <div className="collapse-scrim" onClick={handleDismissCollapseModal} aria-hidden="true" />
          <div
            className="collapse-modal glass"
            role="dialog"
            aria-modal="true"
            aria-labelledby="collapse-modal-title"
          >
            <svg
              className="collapse-pointer"
              viewBox="0 0 44 28"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M42 14 H8 M16 5 L6 14 L16 23"
                stroke="#38bdf8"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div className="collapse-modal-head">
              <span className="collapse-pill">✕ Bridge Collapsed</span>
              <button
                type="button"
                className="collapse-close"
                onClick={handleDismissCollapseModal}
                aria-label="Close collapse dialog"
              >
                ×
              </button>
            </div>
            <h2 id="collapse-modal-title" className="collapse-title">
              Reinforce for Lowest Cost
            </h2>
            <p className="collapse-copy">
              Your bridge failed under load. Add or adjust supports to carry the full fleet across at the{' '}
              <strong>lowest cost possible</strong>.
            </p>
            <div className="collapse-stats">
              <div className="collapse-stat">
                <span>Cost</span>
                <strong>${telemetry.cost.toLocaleString()}</strong>
              </div>
              <div className="collapse-stat">
                <span>Tolls</span>
                <strong style={{ color: '#34d399' }}>
                  ${telemetry.tollsEarned.toLocaleString()}
                </strong>
              </div>
              <div className="collapse-stat">
                <span>Passed</span>
                <strong>
                  {telemetry.passedVehicles}/{telemetry.totalConvoy}
                </strong>
              </div>
              <div className="collapse-stat">
                <span>Broken</span>
                <strong style={{ color: '#fb7185' }}>
                  {telemetry.brokenMemberCount + telemetry.brokenDeckElemCount}
                </strong>
              </div>
            </div>
            <div className="collapse-guide-list">
              <div className="collapse-guide-item">
                <span className="collapse-guide-arrow">←</span>
                <span className="spotlight-badge">1</span>
                <div className="collapse-guide-text">
                  <strong>Members</strong>
                  Switch material or drag new bars onto the bridge
                </div>
              </div>
              <div className="collapse-guide-item">
                <span className="collapse-guide-arrow">←</span>
                <span className="spotlight-badge">2</span>
                <div className="collapse-guide-text">
                  <strong>Deck Material</strong>
                  Upgrade or lighten the road slab
                </div>
              </div>
              <div className="collapse-guide-item">
                <span className="collapse-guide-arrow">←</span>
                <span className="spotlight-badge">3</span>
                <div className="collapse-guide-text">
                  <strong>Deck Nodes</strong>
                  Tune truss &amp; pier spacing along the span
                </div>
              </div>
            </div>
            <div className="collapse-actions">
              <button
                type="button"
                className="primary-btn edit"
                onClick={handleReinforceFromModal}
              >
                Reinforce Bridge
              </button>
              <button
                type="button"
                className="action-btn"
                style={{ border: '1px solid rgba(148,163,184,0.25)', padding: '8px 12px' }}
                onClick={handleReplayTest}
              >
                ↻ Replay
              </button>
            </div>
          </div>
        </>
      )}
      <DemoTour
        active={demoActive}
        outcome={telemetry.outcome}
        bonusPhaseActive={bonusPhaseActive}
        onEnterScene={handleDemoScene}
        onStop={handleStopDemo}
        onAudioDuck={handleDemoAudioDuck}
      />

      {/* Landscape-only mobile rotate prompt */}
      <div className="portrait-lock-overlay" role="dialog" aria-modal="true" aria-label="Rotate device to landscape">
        <div className="portrait-lock-card">
          <svg className="portrait-lock-icon" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <rect x="20" y="8" width="24" height="44" rx="5" stroke="currentColor" strokeWidth="3" />
            <circle cx="32" cy="45" r="2" fill="currentColor" />
            <path d="M52 24 C56 28 56 36 52 40 M52 40 L48 36 M52 40 L56 36" stroke="#93c5fd" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <h2 className="portrait-lock-title">Rotate to Landscape</h2>
          <p className="portrait-lock-copy">
            Finite is built for wide-screen bridge engineering.
          </p>
        </div>
      </div>
    </div>
  );
}
