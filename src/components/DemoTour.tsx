import { useCallback, useEffect, useRef, useState } from 'react';
import type { BridgeOutcome } from '../engine/bridgeTypes';

export type DemoScene =
  | 'showcase'
  | 'briefing'
  | 'build-template'
  | 'build-material'
  | 'build-scope'
  | 'build-deck'
  | 'build-ready-test'
  | 'bonus-intro'
  | 'bonus-convoy'
  | 'bonus-coach'
  | 'bonus-risk';

interface DemoAction {
  type: 'hover' | 'click';
  target: string;
  atPct: number;
}

interface DemoPostAction {
  type: 'hover' | 'click';
  target: string;
}

interface DemoStep {
  id: number;
  scene: DemoScene;
  audio: string;
  caption: string;
  actions: DemoAction[];
  afterAudioActions?: DemoPostAction[];
  waitForBonus?: boolean;
}

const DEMO_STEPS: DemoStep[] = [
  {
    id: 1,
    scene: 'showcase',
    audio: 'step-01.mp3',
    caption:
      'Welcome to Finite! Watch this bridge bend under live traffic — under the hood is a real-time 2D finite element physics solver: an engineering design lab and load-packing puzzle.',
    actions: [{ type: 'hover', target: 'fea-canvas', atPct: 0.12 }],
  },
  {
    id: 2,
    scene: 'briefing',
    audio: 'step-02.mp3',
    caption:
      'Every mission starts on the Engineering Contract docked in the upper sky so the river stays clear below. Check span, clearance zone, fleet, budget cap, and payout — or issue a Change Order anytime.',
    actions: [
      { type: 'hover', target: 'briefing-specs', atPct: 0.06 },
      { type: 'hover', target: 'briefing-fleet', atPct: 0.34 },
      { type: 'hover', target: 'briefing-payout', atPct: 0.62 },
      { type: 'hover', target: 'briefing-reroll', atPct: 0.82 },
    ],
    afterAudioActions: [{ type: 'click', target: 'briefing-start' }],
  },
  {
    id: 3,
    scene: 'build-template',
    audio: 'step-03.mp3',
    caption:
      'Keep your build cost within Company Cash while the top banner updates profit live. Step 1, Bridge Templates: compare an economical center Pier against a stronger Warren truss.',
    actions: [
      { type: 'hover', target: 'bankroll-card', atPct: 0.06 },
      { type: 'hover', target: 'econ-banner', atPct: 0.26 },
      { type: 'hover', target: 'tile-template', atPct: 0.48 },
      { type: 'click', target: 'tpl-pier', atPct: 0.62 },
      { type: 'click', target: 'tpl-warren', atPct: 0.80 },
    ],
  },
  {
    id: 4,
    scene: 'build-material',
    audio: 'step-04.mp3',
    caption:
      'Step 2 — Timber ($90/m) is lightest & cheapest; Concrete Pier ($240/m) is heaviest with 3,600 kN crushing capacity for vertical piers; Steel is ~4× lighter than concrete & strongest in tension.',
    actions: [
      { type: 'hover', target: 'tile-material', atPct: 0.04 },
      { type: 'hover', target: 'mat-timber', atPct: 0.18 },
      { type: 'hover', target: 'mat-pier', atPct: 0.42 },
      { type: 'hover', target: 'mat-steel', atPct: 0.72 },
    ],
  },
  {
    id: 5,
    scene: 'build-scope',
    audio: 'step-05.mp3',
    caption:
      'Pick All, Top, Under, or Single to mix materials smartly — heavy concrete piers underneath and lightweight timber or steel on top so the span won’t sag. Click bars to paint, or drag to brace!',
    actions: [
      { type: 'hover', target: 'scope-all', atPct: 0.12 },
      { type: 'hover', target: 'scope-under', atPct: 0.30 },
      { type: 'hover', target: 'scope-top', atPct: 0.46 },
      { type: 'hover', target: 'scope-single', atPct: 0.64 },
    ],
  },
  {
    id: 6,
    scene: 'build-deck',
    audio: 'step-06.mp3',
    caption:
      'Step 3 picks Roadway Deck: Timber (light), Concrete (mid-game value), or Steel (heavy semis & cranes). Step 4 tunes Support Points along the span to spread heavy axle loads.',
    actions: [
      { type: 'hover', target: 'tile-deck', atPct: 0.05 },
      { type: 'hover', target: 'deck-timber', atPct: 0.16 },
      { type: 'hover', target: 'deck-concrete', atPct: 0.30 },
      { type: 'hover', target: 'deck-steel', atPct: 0.46 },
      { type: 'click', target: 'tile-supports', atPct: 0.62 },
      { type: 'hover', target: 'supports-slider', atPct: 0.78 },
    ],
  },
  {
    id: 7,
    scene: 'build-ready-test',
    audio: 'step-07.mp3',
    caption:
      'Our economical pier bridge is under budget — hit Drive Test! The dock collapses automatically while vehicles cross with fading engine audio, overhead weight signage, and live FEA stress.',
    actions: [
      { type: 'click', target: 'drive-test', atPct: 0.08 },
      { type: 'hover', target: 'econ-banner', atPct: 0.55 },
    ],
    waitForBonus: true,
  },
  {
    id: 8,
    scene: 'bonus-intro',
    audio: 'step-08.mp3',
    caption:
      'Contract passed — base profit banked safe! Now the Bonus Round brain teaser starts: earn extra cash by clearing and dimming as many vehicles as possible across Solo, 2×, 3×, and larger tiers.',
    actions: [
      { type: 'hover', target: 'bonus-dock', atPct: 0.06 },
      { type: 'hover', target: 'bonus-kpi-safe', atPct: 0.26 },
      { type: 'hover', target: 'bonus-kpi-pot', atPct: 0.48 },
      { type: 'hover', target: 'bonus-vehicle-row', atPct: 0.70 },
    ],
  },
  {
    id: 9,
    scene: 'bonus-convoy',
    audio: 'step-09.mp3',
    caption:
      "In Solo, heavier trucks clear lighter ones too, while 2× and larger convoys unlock every vehicle fresh. Watch your Max Passed limit: staying under it is a safe bet with standard pay — and we'll let you double-check before launching — while pushing heavier loads past Max Passed triggers a Boundary Kicker of up to double bonus!",
    actions: [
      { type: 'hover', target: 'tier-1', atPct: 0.04 },
      { type: 'click', target: 'tier-2', atPct: 0.16 },
      { type: 'hover', target: 'bonus-max-passed', atPct: 0.32 },
      { type: 'click', target: 'bonus-veh-pickup', atPct: 0.56 },
      { type: 'click', target: 'bonus-veh-car', atPct: 0.66 },
      { type: 'hover', target: 'staging-load', atPct: 0.76 },
      { type: 'click', target: 'send-convoy', atPct: 0.90 },
    ],
  },
  {
    id: 10,
    scene: 'bonus-coach',
    audio: 'step-10.mp3',
    caption:
      'After finishing a convoy tier, the Score Coach either congratulates you on picking the best possible combos — or shows the exact combinations that would have earned more under your load cap.',
    actions: [
      { type: 'hover', target: 'coach-modal', atPct: 0.08 },
      { type: 'hover', target: 'coach-you', atPct: 0.36 },
      { type: 'hover', target: 'coach-best', atPct: 0.68 },
    ],
  },
  {
    id: 11,
    scene: 'bonus-risk',
    audio: 'step-11.mp3',
    caption:
      'Overload the bridge and a collapse forfeits your bonus pot plus a 50% repair bill. Knowing when to hit Cash Out is half the puzzle — reinvest in the Shop to unlock Steel, Cables, and iconic spans!',
    actions: [
      { type: 'hover', target: 'collapse-risk', atPct: 0.10 },
      { type: 'hover', target: 'cash-out', atPct: 0.46 },
      { type: 'hover', target: 'bankroll-card', atPct: 0.76 },
    ],
  },
];

let sharedDemoAudioCtx: AudioContext | null = null;
const decodedBufferCache = new Map<string, AudioBuffer>();

function getDemoAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedDemoAudioCtx) {
    try {
      sharedDemoAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedDemoAudioCtx;
}

export function unlockDemoAudio(): void {
  const ctx = getDemoAudioCtx();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => undefined);
  }
}

async function loadDemoBuffer(fileName: string): Promise<AudioBuffer | null> {
  if (decodedBufferCache.has(fileName)) {
    return decodedBufferCache.get(fileName)!;
  }
  const ctx = getDemoAudioCtx();
  if (!ctx) return null;
  try {
    const url = `${import.meta.env.BASE_URL}demo/${fileName}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    const buf = await ctx.decodeAudioData(arr);
    decodedBufferCache.set(fileName, buf);
    return buf;
  } catch {
    return null;
  }
}

interface DemoTourProps {
  active: boolean;
  outcome: BridgeOutcome;
  bonusPhaseActive: boolean;
  onEnterScene: (scene: DemoScene) => void;
  onStop: () => void;
  onAudioDuck: (ducked: boolean) => void;
}

interface HighlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function pickFallbackFemaleVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const preferred = [
    /ava/i,
    /aria/i,
    /jenny/i,
    /sonia/i,
    /samantha/i,
    /google uk english female/i,
    /google us english/i,
    /zira/i,
  ];
  for (const re of preferred) {
    const found = voices.find((v) => re.test(v.name) && /en/i.test(v.lang));
    if (found) return found;
  }
  return voices.find((v) => /en/i.test(v.lang)) ?? null;
}

export function DemoTour({
  active,
  bonusPhaseActive,
  onEnterScene,
  onStop,
  onAudioDuck,
}: DemoTourProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [cursorPos, setCursorPos] = useState({ x: -80, y: -80 });
  const [clicking, setClicking] = useState(false);
  const [highlight, setHighlight] = useState<HighlightRect | null>(null);
  const [progress, setProgress] = useState(0);

  const bonusRef = useRef(bonusPhaseActive);
  bonusRef.current = bonusPhaseActive;
  const onEnterSceneRef = useRef(onEnterScene);
  onEnterSceneRef.current = onEnterScene;
  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;
  const onDuckRef = useRef(onAudioDuck);
  onDuckRef.current = onAudioDuck;

  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const rafRef = useRef<number | null>(null);
  const runIdRef = useRef(0);

  const clearRuntime = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.onended = null;
        sourceRef.current.stop();
        sourceRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = '';
      audioElRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    if (!active) {
      runIdRef.current++;
      clearRuntime();
      onDuckRef.current(false);
      setStepIdx(0);
      setHighlight(null);
      setProgress(0);
      return;
    }
    unlockDemoAudio();
    setStepIdx(0);
    onDuckRef.current(true);
    return () => {
      runIdRef.current++;
      clearRuntime();
      onDuckRef.current(false);
    };
  }, [active, clearRuntime]);

  useEffect(() => {
    if (!active) return;
    const step = DEMO_STEPS[stepIdx];
    if (!step) {
      onStopRef.current();
      return;
    }

    const myRunId = ++runIdRef.current;
    clearRuntime();
    setProgress(0);
    setHighlight(null);

    // Deterministically switch the app to the exact matching screen for this chapter
    onEnterSceneRef.current(step.scene);

    // Prefetch next step's MP3 cleanly in the background
    const nextStep = DEMO_STEPS[stepIdx + 1];
    if (nextStep) {
      loadDemoBuffer(nextStep.audio).catch(() => undefined);
    }

    const waitMs = (ms: number): Promise<void> =>
      new Promise((resolve) => {
        const tid = window.setTimeout(resolve, ms);
        timersRef.current.push(tid);
      });

    const moveToTarget = (targetKey: string, doClick: boolean): void => {
      if (runIdRef.current !== myRunId) return;
      if (targetKey === 'fea-canvas') {
        setHighlight(null);
        setCursorPos({ x: window.innerWidth * 0.5, y: window.innerHeight * 0.52 });
        return;
      }
      const el = document.querySelector<HTMLElement>(`[data-demo="${targetKey}"]`);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const tx = rect.left + rect.width * 0.5;
      const ty = rect.top + rect.height * 0.5;
      setCursorPos({ x: tx, y: ty });
      setHighlight({
        left: rect.left - 4,
        top: rect.top - 4,
        width: rect.width + 8,
        height: rect.height + 8,
      });

      if (doClick) {
        const clickTimer = window.setTimeout(() => {
          if (runIdRef.current !== myRunId) return;
          setClicking(true);
          el.click();
          const relTimer = window.setTimeout(() => {
            if (runIdRef.current !== myRunId) return;
            setClicking(false);
          }, 340);
          timersRef.current.push(relTimer);
        }, 560);
        timersRef.current.push(clickTimer);
      }
    };

    const scheduleStepActions = (durationMs: number): void => {
      const safeDur = Math.max(2000, durationMs);
      for (const act of step.actions) {
        const delayMs = Math.max(120, Math.round(act.atPct * safeDur));
        const tid = window.setTimeout(() => {
          moveToTarget(act.target, act.type === 'click');
        }, delayMs);
        timersRef.current.push(tid);
      }
    };

    const runPostAudioAndAdvance = async (): Promise<void> => {
      if (runIdRef.current !== myRunId) return;
      setProgress(1);

      if (step.afterAudioActions && step.afterAudioActions.length > 0) {
        for (const post of step.afterAudioActions) {
          if (runIdRef.current !== myRunId) return;
          moveToTarget(post.target, post.type === 'click');
          await waitMs(post.type === 'click' ? 1150 : 650);
        }
      }

      if (step.waitForBonus) {
        const startWait = performance.now();
        while (runIdRef.current === myRunId && !bonusRef.current) {
          if (performance.now() - startWait > 28000) break;
          await waitMs(300);
        }
      }

      if (runIdRef.current !== myRunId) return;
      await waitMs(650);
      if (runIdRef.current !== myRunId) return;

      if (stepIdx < DEMO_STEPS.length - 1) {
        setStepIdx((i) => i + 1);
      } else {
        onStopRef.current();
      }
    };

    const fallbackHtmlOrSpeech = (): void => {
      if (runIdRef.current !== myRunId) return;
      const src = `${import.meta.env.BASE_URL}demo/${step.audio}`;
      const audio = new Audio(src);
      audioElRef.current = audio;
      let actionsScheduled = false;
      let ended = false;

      const finishOnce = () => {
        if (ended || runIdRef.current !== myRunId) return;
        ended = true;
        runPostAudioAndAdvance();
      };

      const startProgressLoop = () => {
        const tick = () => {
          if (runIdRef.current !== myRunId || ended) return;
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setProgress(Math.min(1, audio.currentTime / audio.duration));
            if (!actionsScheduled) {
              actionsScheduled = true;
              scheduleStepActions(audio.duration * 1000);
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      };

      audio.addEventListener('loadedmetadata', () => {
        if (runIdRef.current !== myRunId) return;
        if (!actionsScheduled && Number.isFinite(audio.duration) && audio.duration > 0) {
          actionsScheduled = true;
          scheduleStepActions(audio.duration * 1000);
        }
      });
      audio.addEventListener('ended', finishOnce);

      const useSpeechFallback = () => {
        if (runIdRef.current !== myRunId || ended) return;
        const estMs = Math.max(8000, step.caption.length * 68);
        if (!actionsScheduled) {
          actionsScheduled = true;
          scheduleStepActions(estMs);
        }
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          const utter = new SpeechSynthesisUtterance(step.caption);
          const v = pickFallbackFemaleVoice();
          if (v) utter.voice = v;
          utter.rate = 0.96;
          utter.onend = finishOnce;
          utter.onerror = finishOnce;
          try {
            window.speechSynthesis.speak(utter);
            return;
          } catch {
            // fall through
          }
        }
        const tid = window.setTimeout(finishOnce, estMs);
        timersRef.current.push(tid);
      };

      audio.addEventListener('error', useSpeechFallback);
      audio
        .play()
        .then(startProgressLoop)
        .catch(useSpeechFallback);
    };

    const startWebAudio = async (): Promise<void> => {
      // Allow one clean layout/paint cycle after onEnterScene before moving cursor & starting audio
      await waitMs(120);
      if (runIdRef.current !== myRunId) return;

      const ctx = getDemoAudioCtx();
      if (ctx && ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // ignore
        }
      }
      const buf = await loadDemoBuffer(step.audio);
      if (runIdRef.current !== myRunId) return;
      if (!ctx || !buf || ctx.state !== 'running') {
        fallbackHtmlOrSpeech();
        return;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      sourceRef.current = src;

      const durSec = buf.duration;
      const startTime = ctx.currentTime;
      scheduleStepActions(durSec * 1000);

      let ended = false;
      src.onended = () => {
        if (ended || runIdRef.current !== myRunId) return;
        ended = true;
        runPostAudioAndAdvance();
      };

      const tickProgress = () => {
        if (runIdRef.current !== myRunId || ended) return;
        const elapsed = Math.max(0, ctx.currentTime - startTime);
        setProgress(Math.min(1, durSec > 0 ? elapsed / durSec : 1));
        rafRef.current = requestAnimationFrame(tickProgress);
      };

      src.start(0);
      rafRef.current = requestAnimationFrame(tickProgress);
    };

    startWebAudio();

    return () => {
      clearRuntime();
    };
  }, [active, stepIdx, clearRuntime]);

  if (!active) return null;

  return (
    <div className="demo-overlay" aria-live="polite">
      {highlight && (
        <div
          className="demo-target-ring"
          style={{
            left: highlight.left,
            top: highlight.top,
            width: highlight.width,
            height: highlight.height,
          }}
        />
      )}

      <div
        className={`demo-cursor ${clicking ? 'clicking' : ''}`}
        style={{
          transform: `translate(${cursorPos.x}px, ${cursorPos.y}px)`,
        }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 28 28" width="28" height="28">
          <path
            d="M4 3 L23 13 L14.5 15.5 L11.5 24 Z"
            fill="#f8fafc"
            stroke="#0f172a"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
        {clicking && <span className="demo-click-ring" />}
      </div>

      <div className="demo-bar glass">
        <div className="demo-progress-track" aria-hidden="true">
          <div
            className="demo-progress-fill"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
        <div className="demo-bar-meta">
          <span className="demo-pill">DEMO</span>
          <span className="demo-step">
            {stepIdx + 1} / {DEMO_STEPS.length}
          </span>
        </div>
        <div className="demo-bar-actions">
          <button
            type="button"
            className="glass-btn demo-ctrl-btn"
            disabled={stepIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            ◀ Back
          </button>
          <button
            type="button"
            className="glass-btn demo-ctrl-btn"
            onClick={() => {
              if (stepIdx < DEMO_STEPS.length - 1) setStepIdx((i) => i + 1);
              else onStopRef.current();
            }}
          >
            {stepIdx < DEMO_STEPS.length - 1 ? 'Next →' : 'Finish'}
          </button>
          <button
            type="button"
            className="glass-btn demo-ctrl-btn"
            onClick={() => onStopRef.current()}
            aria-label="Stop demo"
          >
            Stop ×
          </button>
        </div>
      </div>
    </div>
  );
}
