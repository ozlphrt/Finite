import { useCallback, useEffect, useRef, useState } from 'react';
import type { BridgeOutcome } from '../engine/bridgeTypes';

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
  audio: string;
  caption: string;
  actions: DemoAction[];
  afterAudioActions?: DemoPostAction[];
  waitForBonus?: boolean;
}

const DEMO_STEPS: DemoStep[] = [
  {
    id: 1,
    audio: 'step-01.mp3',
    caption:
      'Welcome to Finite! Under the hood is a real-time 2D finite element physics engine — combining an engineering design challenge and a high-stakes load-packing puzzle.',
    actions: [
      { type: 'hover', target: 'briefing-modal', atPct: 0.04 },
      { type: 'hover', target: 'briefing-title', atPct: 0.42 },
      { type: 'hover', target: 'briefing-fleet', atPct: 0.72 },
    ],
  },
  {
    id: 2,
    audio: 'step-02.mp3',
    caption:
      'Every mission begins on the Briefing screen: inspect span, pier pads, spacing mode, required vehicle weights, tolls, total payout, available cash, and the 12% fail fee.',
    actions: [
      { type: 'hover', target: 'briefing-specs', atPct: 0.08 },
      { type: 'hover', target: 'briefing-fleet', atPct: 0.36 },
      { type: 'hover', target: 'briefing-payout', atPct: 0.68 },
    ],
  },
  {
    id: 3,
    audio: 'step-03.mp3',
    caption:
      'Hit New Site for procedurally varied spans, pier pads, and fleets. Visit the Shop to unlock stronger materials and templates. Now let’s step into Build Mode.',
    actions: [
      { type: 'hover', target: 'briefing-reroll', atPct: 0.1 },
      { type: 'hover', target: 'briefing-shop', atPct: 0.46 },
      { type: 'hover', target: 'briefing-start', atPct: 0.8 },
    ],
    afterAudioActions: [{ type: 'click', target: 'briefing-start' }],
  },
  {
    id: 4,
    audio: 'step-04.mp3',
    caption:
      'The left dock tracks your Company Cash while the top banner updates Build Cost, Payout, and Est. Profit live. Step 1: compare a compact Pier against a Warren truss.',
    actions: [
      { type: 'hover', target: 'bankroll-card', atPct: 0.06 },
      { type: 'hover', target: 'econ-banner', atPct: 0.3 },
      { type: 'click', target: 'tile-template', atPct: 0.54 },
      { type: 'click', target: 'tpl-pier', atPct: 0.68 },
      { type: 'click', target: 'tpl-warren', atPct: 0.84 },
    ],
  },
  {
    id: 5,
    audio: 'step-05.mp3',
    caption:
      'Step 2 — Timber vs. Steel vs. Concrete: Timber ($90/m) is lightest & cheapest; Concrete Pier ($240/m) is heaviest with 3,600 kN crushing strength for vertical piers; Steel ($180/m) is ~4× lighter than concrete & strongest in tension for upper trusses.',
    actions: [
      { type: 'click', target: 'tile-material', atPct: 0.04 },
      { type: 'hover', target: 'mat-timber', atPct: 0.2 },
      { type: 'hover', target: 'mat-pier', atPct: 0.44 },
      { type: 'hover', target: 'mat-steel', atPct: 0.7 },
    ],
  },
  {
    id: 6,
    audio: 'step-06.mp3',
    caption:
      'Mix materials freely! Paint All, only Top, only Under-deck, or pick Single and click any bar. Heavy concrete piers underneath + lighter timber or steel on top avoids sagging from self-weight.',
    actions: [
      { type: 'hover', target: 'scope-seg', atPct: 0.06 },
      { type: 'hover', target: 'scope-under', atPct: 0.24 },
      { type: 'hover', target: 'scope-top', atPct: 0.38 },
      { type: 'hover', target: 'scope-single', atPct: 0.52 },
    ],
    afterAudioActions: [
      { type: 'click', target: 'tile-template' },
      { type: 'click', target: 'tpl-pier' },
    ],
  },
  {
    id: 7,
    audio: 'step-07.mp3',
    caption:
      'Step 3 picks your Roadway Deck — Timber for light cars, Concrete for mid-game value, Steel for 26–34 t semis & cranes. Step 4 tunes Support Points spacing along the span.',
    actions: [
      { type: 'click', target: 'tile-deck', atPct: 0.05 },
      { type: 'click', target: 'deck-timber', atPct: 0.22 },
      { type: 'hover', target: 'deck-concrete', atPct: 0.38 },
      { type: 'hover', target: 'deck-steel', atPct: 0.52 },
      { type: 'click', target: 'tile-supports', atPct: 0.66 },
      { type: 'hover', target: 'supports-slider', atPct: 0.8 },
    ],
  },
  {
    id: 8,
    audio: 'step-08.mp3',
    caption:
      'Ready? Hit Drive Test! The left dock collapses automatically while vehicles roll across with spatial engine sound, clear weight badges, and live FEA stress.',
    actions: [{ type: 'hover', target: 'drive-test', atPct: 0.08 }],
    afterAudioActions: [{ type: 'click', target: 'drive-test' }],
    waitForBonus: true,
  },
  {
    id: 9,
    audio: 'step-09.mp3',
    caption:
      'Contract passed — base profit is banked safely! Now the Bonus Round brain teaser starts: earn extra credits by clearing and dimming as many vehicles as possible across Solo, 2×, 3×, and larger tiers.',
    actions: [
      { type: 'hover', target: 'bonus-dock', atPct: 0.05 },
      { type: 'hover', target: 'bonus-kpi-safe', atPct: 0.28 },
      { type: 'hover', target: 'bonus-vehicle-row', atPct: 0.62 },
    ],
  },
  {
    id: 10,
    audio: 'step-10.mp3',
    caption:
      'In Solo (1×), each vehicle crosses once — and crossing also dims all lighter Solo vehicles automatically. Switch to 2×, 3×, or larger tiers above to unlock every vehicle fresh!',
    actions: [
      { type: 'hover', target: 'tier-1', atPct: 0.08 },
      { type: 'hover', target: 'bonus-vehicle-row', atPct: 0.34 },
      { type: 'hover', target: 'tier-2', atPct: 0.64 },
      { type: 'hover', target: 'tier-3', atPct: 0.8 },
    ],
  },
  {
    id: 11,
    audio: 'step-11.mp3',
    caption:
      'Bigger convoys earn bigger multipliers! Compare Max Passed vs Convoy Load — slower trucks start ahead so faster cars overtake at midspan for collective pressure. Let’s send a 2-vehicle convoy!',
    actions: [
      { type: 'click', target: 'tier-2', atPct: 0.06 },
      { type: 'hover', target: 'staging-load', atPct: 0.28 },
      { type: 'click', target: 'bonus-veh-pickup', atPct: 0.56 },
      { type: 'click', target: 'bonus-veh-car', atPct: 0.76 },
    ],
    afterAudioActions: [{ type: 'click', target: 'send-convoy' }],
  },
  {
    id: 12,
    audio: 'step-12.mp3',
    caption:
      'Push too far and a collapse forfeits your unbanked bonus pot plus a 50% maintenance bill. Knowing when to Cash Out is half the mastery — reinvest in the Shop and build something brilliant!',
    actions: [
      { type: 'hover', target: 'collapse-risk', atPct: 0.1 },
      { type: 'hover', target: 'bonus-kpi-pot', atPct: 0.38 },
      { type: 'hover', target: 'cash-out', atPct: 0.68 },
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
  const step = DEMO_STEPS[stepIdx] ?? DEMO_STEPS[0];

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
        <p className="demo-caption">{step.caption}</p>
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
