import type { BridgeTool, DeckMaterialId, TemplateId, VehicleKind } from '../engine/bridgeTypes';
import type { CareerShopItemId } from '../engine/career';
import { VEHICLE_SPRITE_META } from '../renderer/vehicleSpriteMeta';

export function getVehicleWeightTier(massKg: number): { color: string; bars: number } {
  if (massKg < 5000) return { color: '#38bdf8', bars: 1 };
  if (massKg < 15000) return { color: '#fbbf24', bars: 2 };
  if (massKg < 25000) return { color: '#fb923c', bars: 3 };
  return { color: '#fb7185', bars: 4 };
}

export function VehiclePictogram({
  kind,
  maxWidth = 84,
  maxHeight = 32,
}: {
  kind: VehicleKind;
  maxWidth?: number;
  maxHeight?: number;
}) {
  const meta = VEHICLE_SPRITE_META[kind];
  let h = maxHeight;
  let w = h * meta.aspect;
  if (w > maxWidth) {
    w = maxWidth;
    h = w / meta.aspect;
  }

  return (
    <span
      className="veh-picto"
      style={{ position: 'relative', display: 'inline-block', width: w, height: h, flexShrink: 0 }}
      aria-hidden="true"
    >
      {meta.wheels.map((wh, idx) => {
        const d = wh.rNorm * 2 * h;
        const left = wh.u * w - wh.rNorm * h;
        const top = wh.v * h - wh.rNorm * h;
        return (
          <img
            key={idx}
            src={`${import.meta.env.BASE_URL}sprites/${kind}-wheel.png`}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              left,
              top,
              width: d,
              height: d,
              pointerEvents: 'none',
              userSelect: 'none',
            }}
          />
        );
      })}
      <img
        src={`${import.meta.env.BASE_URL}sprites/${kind}-body.png`}
        alt=""
        draggable={false}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      />
    </span>
  );
}

const STEEL = '#38bdf8';
const STEEL_BRIGHT = '#7dd3fc';
const CABLE = '#e2e8f0';
const AMBER = '#fbbf24';
const CONCRETE = '#cbd5e1';
const ROAD = '#94a3b8';
const BANK = '#334155';
const WATER = 'rgba(14, 165, 233, 0.28)';
const WATER_LINE = 'rgba(125, 211, 252, 0.55)';
const NODE = '#f8fafc';

function CanyonScene({ deckY = 44, showWater = true }: { deckY?: number; showWater?: boolean }) {
  return (
    <g>
      {showWater && (
        <>
          <rect x="26" y="59" width="148" height="13" fill={WATER} />
          <path d="M26 59 Q50 56.5 74 59 T122 59 T174 59" stroke={WATER_LINE} strokeWidth="1" fill="none" />
        </>
      )}
      <polygon points={`0,${deckY} 28,${deckY} 36,72 0,72`} fill={BANK} />
      <polygon points={`172,${deckY} 200,${deckY} 200,72 164,72`} fill={BANK} />
      <line x1="0" y1={deckY} x2="200" y2={deckY} stroke={ROAD} strokeWidth="3.2" />
      <line x1="0" y1={deckY} x2="200" y2={deckY} stroke="#0f172a" strokeWidth="1" strokeDasharray="4 4" opacity="0.55" />
    </g>
  );
}

function Joints({ pts, r = 1.9 }: { pts: [number, number][]; r?: number }) {
  return (
    <>
      {pts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill={NODE} stroke="#0f172a" strokeWidth="0.9" />
      ))}
    </>
  );
}

export function ShopPictogram({ id }: { id: CareerShopItemId }) {
  switch (id) {
    case 'tpl:pratt': {
      const top: [number, number][] = [
        [52, 20],
        [76, 20],
        [100, 20],
        [124, 20],
        [148, 20],
      ];
      const bot: [number, number][] = [
        [28, 44],
        [52, 44],
        [76, 44],
        [100, 44],
        [124, 44],
        [148, 44],
        [172, 44],
      ];
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          <CanyonScene deckY={44} />
          <g stroke={STEEL} strokeWidth="2.4" strokeLinecap="round" fill="none">
            <polyline points="28,44 52,20 148,20 172,44" />
            <line x1="52" y1="20" x2="52" y2="44" />
            <line x1="76" y1="20" x2="76" y2="44" />
            <line x1="100" y1="20" x2="100" y2="44" />
            <line x1="124" y1="20" x2="124" y2="44" />
            <line x1="148" y1="20" x2="148" y2="44" />
          </g>
          <g stroke={AMBER} strokeWidth="1.9" strokeLinecap="round">
            <line x1="52" y1="20" x2="76" y2="44" />
            <line x1="76" y1="20" x2="100" y2="44" />
            <line x1="124" y1="20" x2="100" y2="44" />
            <line x1="148" y1="20" x2="124" y2="44" />
          </g>
          <Joints pts={[...top, ...bot]} r={1.8} />
        </svg>
      );
    }

    case 'tpl:howe': {
      const bot: [number, number][] = [
        [52, 48],
        [76, 48],
        [100, 48],
        [124, 48],
        [148, 48],
      ];
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          <CanyonScene deckY={26} />
          <g stroke={STEEL} strokeWidth="2.4" strokeLinecap="round" fill="none">
            <polyline points="28,26 52,48 148,48 172,26" />
            <line x1="52" y1="26" x2="52" y2="48" />
            <line x1="76" y1="26" x2="76" y2="48" />
            <line x1="100" y1="26" x2="100" y2="48" />
            <line x1="124" y1="26" x2="124" y2="48" />
            <line x1="148" y1="26" x2="148" y2="48" />
          </g>
          <g stroke={AMBER} strokeWidth="1.9" strokeLinecap="round">
            <line x1="52" y1="48" x2="76" y2="26" />
            <line x1="76" y1="48" x2="100" y2="26" />
            <line x1="124" y1="48" x2="100" y2="26" />
            <line x1="148" y1="48" x2="124" y2="26" />
          </g>
          <Joints pts={[[28, 26], [52, 26], [76, 26], [100, 26], [124, 26], [148, 26], [172, 26], ...bot]} r={1.8} />
        </svg>
      );
    }

    case 'tpl:arch': {
      const archPts: [number, number][] = [
        [30, 56],
        [48, 43],
        [72, 33],
        [100, 29],
        [128, 33],
        [152, 43],
        [170, 56],
      ];
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          <CanyonScene deckY={24} />
          <g stroke={STEEL} strokeWidth="1.8" strokeLinecap="round">
            {archPts.slice(1, -1).map(([x, y], i) => (
              <line key={i} x1={x} y1={y} x2={x} y2={24} />
            ))}
          </g>
          <path
            d="M30,56 Q100,10 170,56"
            stroke={AMBER}
            strokeWidth="4.2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M30,56 Q100,10 170,56"
            stroke="#fef3c7"
            strokeWidth="1"
            strokeLinecap="round"
            fill="none"
            opacity="0.7"
          />
          <Joints pts={archPts} r={1.9} />
        </svg>
      );
    }

    case 'tpl:tied-arch': {
      const hangers = [52, 68, 84, 100, 116, 132, 148];
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          <CanyonScene deckY={48} />
          <g stroke={CABLE} strokeWidth="1.4" opacity="0.92">
            {hangers.map((x) => {
              const t = (x - 100) / 72;
              const yArch = 14 + t * t * 34;
              return <line key={x} x1={x} y1={yArch} x2={x} y2={48} />;
            })}
          </g>
          <path
            d="M28,48 Q100,-18 172,48"
            stroke={STEEL_BRIGHT}
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M28,48 Q100,-18 172,48"
            stroke="#e0f2fe"
            strokeWidth="1"
            fill="none"
            opacity="0.7"
          />
          <Joints pts={[[28, 48], [172, 48]]} r={2.3} />
        </svg>
      );
    }

    case 'tpl:cable-stayed': {
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          <CanyonScene deckY={46} />
          {/* Twin bank concrete towers */}
          <rect x="26" y="10" width="5.5" height="38" rx="1.2" fill={CONCRETE} />
          <rect x="168.5" y="10" width="5.5" height="38" rx="1.2" fill={CONCRETE} />
          {/* Inland anchor back-stays */}
          <g stroke={AMBER} strokeWidth="1.5">
            <line x1="28.7" y1="13" x2="8" y2="46" />
            <line x1="171.2" y1="13" x2="192" y2="46" />
          </g>
          {/* Fan stays */}
          <g stroke={CABLE} strokeWidth="1.45" opacity="0.95">
            <line x1="28.7" y1="13" x2="54" y2="46" />
            <line x1="28.7" y1="13" x2="72" y2="46" />
            <line x1="28.7" y1="13" x2="90" y2="46" />
            <line x1="171.2" y1="13" x2="110" y2="46" />
            <line x1="171.2" y1="13" x2="128" y2="46" />
            <line x1="171.2" y1="13" x2="146" y2="46" />
          </g>
          <Joints pts={[[28.7, 13], [171.2, 13], [8, 46], [192, 46]]} r={2.1} />
        </svg>
      );
    }

    case 'tpl:suspension': {
      const xs = [46, 62, 78, 94, 106, 122, 138, 154];
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          <CanyonScene deckY={48} />
          {/* Twin bank concrete towers */}
          <rect x="27" y="10" width="5.5" height="40" rx="1.2" fill={CONCRETE} />
          <rect x="167.5" y="10" width="5.5" height="40" rx="1.2" fill={CONCRETE} />
          {/* Vertical suspenders */}
          <g stroke={STEEL_BRIGHT} strokeWidth="1.15" opacity="0.88">
            {xs.map((x) => {
              const t = (x - 100) / 70;
              const y = 39 - t * t * 26;
              return <line key={x} x1={x} y1={y} x2={x} y2={48} />;
            })}
          </g>
          {/* Main sweeping catenary cable + backstays */}
          <path
            d="M6,48 L30,13 Q100,64 170,13 L194,48"
            stroke={AMBER}
            strokeWidth="2.8"
            strokeLinecap="round"
            fill="none"
          />
          <Joints pts={[[6, 48], [30, 13], [170, 13], [194, 48]]} r={2.2} />
        </svg>
      );
    }

    case 'mat:masonry': {
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          <g transform="translate(20, 20)">
            <rect x="0" y="0" width="160" height="28" rx="2" fill="#44403c" stroke="#1c1917" strokeWidth="1.2" />
            {[2, 34, 66, 98, 130].map((x, i) => (
              <rect
                key={x}
                x={x}
                y="2"
                width="29"
                height="24"
                rx="1"
                fill={i % 2 === 0 ? '#bdb5aa' : '#a8a095'}
                stroke="#292524"
                strokeWidth="0.9"
              />
            ))}
            <line x1="2" y1="4" x2="158" y2="4" stroke="#f5f0e8" strokeWidth="1.4" opacity="0.45" />
          </g>
          <rect x="64" y="54" width="72" height="13" rx="6.5" fill="rgba(214,207,199,0.22)" stroke="#d6cfc7" strokeWidth="0.9" />
          <text x="100" y="63.5" textAnchor="middle" fill="#f5f0e8" fontSize="8" fontWeight="800" fontFamily="ui-monospace, monospace">
            4.5× COMP ARCH
          </text>
        </svg>
      );
    }

    case 'mat:corten': {
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          <g transform="translate(18, 20)">
            <rect x="0" y="0" width="164" height="7" rx="1.2" fill="#4f6294" stroke="#0b1024" strokeWidth="1" />
            <rect x="0" y="25" width="164" height="7" rx="1.2" fill="#374670" stroke="#0b1024" strokeWidth="1" />
            <rect x="0" y="7" width="164" height="18" fill="#1d2744" />
            {[22, 52, 82, 112, 142].map((x) => (
              <rect key={x} x={x} y="7" width="4" height="18" fill="#818cf8" />
            ))}
            <line x1="2" y1="1.5" x2="162" y2="1.5" stroke="#c7d2fe" strokeWidth="1.2" opacity="0.65" />
          </g>
          <rect x="62" y="54" width="76" height="13" rx="6.5" fill="rgba(99,102,241,0.28)" stroke="#818cf8" strokeWidth="0.9" />
          <text x="100" y="63.5" textAnchor="middle" fill="#e0e7ff" fontSize="8" fontWeight="800" fontFamily="ui-monospace, monospace">
            1.5× ALLOY BOX
          </text>
        </svg>
      );
    }

    case 'deck:composite': {
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          <rect x="14" y="21" width="172" height="12" rx="1.5" fill="#cbd5e1" stroke="#334155" strokeWidth="1" />
          <line x1="16" y1="24" x2="184" y2="24" stroke="#f8fafc" strokeWidth="1.2" opacity="0.7" />
          <rect x="14" y="33" width="172" height="15" rx="1.5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.2" />
          <line x1="14" y1="33" x2="186" y2="33" stroke="#93c5fd" strokeWidth="1.5" strokeDasharray="4 4" />
          {[32, 60, 88, 116, 144, 170].map((x) => (
            <line key={x} x1={x} y1="34" x2={x} y2="48" stroke="#64748b" strokeWidth="2" />
          ))}
          <text x="100" y="61" textAnchor="middle" fill="#bfdbfe" fontSize="7.8" fontWeight="800" fontFamily="ui-monospace, monospace">
            RC SLAB + STEEL GIRDER
          </text>
        </svg>
      );
    }

    case 'mat:steel': {
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          {/* Zoomed-in riveted steel I-beam / lattice girder */}
          <g transform="translate(18, 20)">
            <rect x="0" y="0" width="164" height="7" rx="1.5" fill={STEEL} stroke="#0f172a" strokeWidth="1" />
            <rect x="0" y="27" width="164" height="7" rx="1.5" fill={STEEL} stroke="#0f172a" strokeWidth="1" />
            <rect x="0" y="7" width="164" height="20" fill="#1e293b" />
            <path
              d="M6,27 L22,7 L38,27 L54,7 L70,27 L86,7 L102,27 L118,7 L134,27 L150,7 L158,17"
              stroke={STEEL_BRIGHT}
              strokeWidth="2.4"
              strokeLinejoin="round"
              fill="none"
            />
            {[10, 34, 58, 82, 106, 130, 154].map((x) => (
              <g key={x} fill="#e0f2fe">
                <circle cx={x} cy="3.5" r="1.2" />
                <circle cx={x} cy="30.5" r="1.2" />
              </g>
            ))}
          </g>
          {/* 3× strength tag */}
          <rect x="74" y="55" width="52" height="13" rx="6.5" fill="rgba(56,189,248,0.22)" stroke={STEEL} strokeWidth="0.9" />
          <text x="100" y="64.5" textAnchor="middle" fill="#e0f2fe" fontSize="8" fontWeight="800" fontFamily="ui-monospace, monospace">
            3× WOOD
          </text>
        </svg>
      );
    }

    case 'mat:cable': {
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          {/* Tension arrows */}
          <path d="M16,18 H38 M21,13 L16,18 L21,23" stroke={AMBER} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <path d="M184,18 H162 M179,13 L184,18 L179,23" stroke={AMBER} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <text x="100" y="21" textAnchor="middle" fill="#fde68a" fontSize="8.5" fontWeight="800" fontFamily="ui-monospace, monospace">
            16 m REACH
          </text>
          {/* Braided wire rope */}
          <rect x="14" y="34" width="172" height="8" rx="4" fill="#64748b" stroke="#0f172a" strokeWidth="1" />
          <path
            d="M18,41 L28,35 M30,41 L40,35 M42,41 L52,35 M54,41 L64,35 M66,41 L76,35 M124,41 L134,35 M136,41 L146,35 M148,41 L158,35 M160,41 L170,35 M172,41 L182,35"
            stroke="#f1f5f9"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          {/* Steel turnbuckle collar */}
          <rect x="82" y="30" width="36" height="16" rx="3" fill={STEEL} stroke="#0f172a" strokeWidth="1.2" />
          <rect x="88" y="33" width="24" height="10" rx="2" fill="#0f172a" opacity="0.55" />
          <circle cx="85.5" cy="38" r="1.4" fill="#e0f2fe" />
          <circle cx="114.5" cy="38" r="1.4" fill="#e0f2fe" />
          {/* Pull label */}
          <text x="100" y="61" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontWeight="700" fontFamily="ui-monospace, monospace">
            PULL-ONLY WIRE ROPE
          </text>
        </svg>
      );
    }

    case 'deck:steel': {
      return (
        <svg viewBox="0 0 200 72" className="shop-svg" aria-hidden="true">
          {/* Stylized heavy truck on top of steel deck */}
          <g transform="translate(56, 15)">
            <rect x="0" y="3" width="54" height="19" rx="2" fill={AMBER} stroke="#0f172a" strokeWidth="1" />
            <rect x="57" y="8" width="21" height="14" rx="2" fill="#f59e0b" stroke="#0f172a" strokeWidth="1" />
            <rect x="64" y="10" width="11" height="6" rx="1" fill="#0f172a" opacity="0.7" />
            <circle cx="12" cy="24" r="4.5" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.2" />
            <circle cx="24" cy="24" r="4.5" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.2" />
            <circle cx="67" cy="24" r="4.5" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.2" />
            <text x="27" y="16" textAnchor="middle" fill="#451a03" fontSize="8.5" fontWeight="900" fontFamily="ui-monospace, monospace">
              34 t
            </text>
          </g>
          {/* Armored ribbed steel roadway slab */}
          <rect x="14" y="45" width="172" height="14" rx="2" fill={STEEL} stroke="#0f172a" strokeWidth="1.2" />
          <line x1="14" y1="48" x2="186" y2="48" stroke="#e0f2fe" strokeWidth="1.5" />
          {[28, 46, 64, 82, 100, 118, 136, 154, 172].map((x) => (
            <line key={x} x1={x} y1="49" x2={x} y2="59" stroke="#0c4a6e" strokeWidth="1.6" />
          ))}
          <text x="100" y="68" textAnchor="middle" fill="#7dd3fc" fontSize="7.5" fontWeight="800" fontFamily="ui-monospace, monospace">
            HEAVY-DUTY ROADWAY
          </text>
        </svg>
      );
    }
  }
}

export function TemplateMiniIcon({ id }: { id: TemplateId }) {
  return (
    <svg viewBox="0 0 64 24" className="tpl-mini-svg" aria-hidden="true">
      {/* Roadway baseline */}
      {id === 'howe' || id === 'arch' ? (
        <line x1="2" y1="7" x2="62" y2="7" stroke="currentColor" strokeWidth="1.8" opacity="0.9" />
      ) : (
        <line x1="2" y1="18" x2="62" y2="18" stroke="currentColor" strokeWidth="1.8" opacity="0.9" />
      )}

      {id === 'none' && (
        <g stroke="currentColor" strokeLinecap="round" opacity="0.65">
          <rect x="2" y="16" width="6" height="6" rx="1" fill="currentColor" stroke="none" opacity="0.6" />
          <rect x="56" y="16" width="6" height="6" rx="1" fill="currentColor" stroke="none" opacity="0.6" />
        </g>
      )}

      {id === 'pier' && (
        <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="32" y1="18" x2="32" y2="23" strokeWidth="3.2" />
          <line x1="16" y1="18" x2="32" y2="23" opacity="0.7" />
          <line x1="48" y1="18" x2="32" y2="23" opacity="0.7" />
        </g>
      )}

      {id === 'warren' && (
        <g stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" fill="none">
          <line x1="14" y1="7" x2="50" y2="7" />
          <polyline points="6,18 14,7 23,18 32,7 41,18 50,7 58,18" />
        </g>
      )}

      {id === 'pratt' && (
        <g stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" fill="none">
          <polyline points="6,18 14,7 50,7 58,18" />
          <line x1="14" y1="7" x2="14" y2="18" />
          <line x1="26" y1="7" x2="26" y2="18" />
          <line x1="38" y1="7" x2="38" y2="18" />
          <line x1="50" y1="7" x2="50" y2="18" />
          <line x1="14" y1="7" x2="26" y2="18" opacity="0.8" />
          <line x1="50" y1="7" x2="38" y2="18" opacity="0.8" />
        </g>
      )}

      {id === 'howe' && (
        <g stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" fill="none">
          <polyline points="6,7 14,19 50,19 58,7" />
          <line x1="14" y1="7" x2="14" y2="19" />
          <line x1="26" y1="7" x2="26" y2="19" />
          <line x1="38" y1="7" x2="38" y2="19" />
          <line x1="50" y1="7" x2="50" y2="19" />
          <line x1="14" y1="19" x2="26" y2="7" opacity="0.8" />
          <line x1="50" y1="19" x2="38" y2="7" opacity="0.8" />
        </g>
      )}

      {id === 'arch' && (
        <g stroke="currentColor" fill="none">
          <path d="M8,21 Q32,1 56,21" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="18" y1="14" x2="18" y2="7" strokeWidth="1.1" />
          <line x1="32" y1="11" x2="32" y2="7" strokeWidth="1.1" />
          <line x1="46" y1="14" x2="46" y2="7" strokeWidth="1.1" />
        </g>
      )}

      {id === 'tied-arch' && (
        <g stroke="currentColor" fill="none">
          <path d="M8,18 Q32,-4 56,18" strokeWidth="2" strokeLinecap="round" />
          <line x1="18" y1="11" x2="18" y2="18" strokeWidth="1.1" />
          <line x1="25" y1="8" x2="25" y2="18" strokeWidth="1.1" />
          <line x1="32" y1="7" x2="32" y2="18" strokeWidth="1.1" />
          <line x1="39" y1="8" x2="39" y2="18" strokeWidth="1.1" />
          <line x1="46" y1="11" x2="46" y2="18" strokeWidth="1.1" />
        </g>
      )}

      {id === 'cable-stayed' && (
        <g stroke="currentColor" strokeLinecap="round">
          <line x1="12" y1="4" x2="12" y2="18" strokeWidth="2.2" />
          <line x1="52" y1="4" x2="52" y2="18" strokeWidth="2.2" />
          <line x1="12" y1="5" x2="4" y2="18" strokeWidth="1.1" />
          <line x1="12" y1="5" x2="24" y2="18" strokeWidth="1.1" />
          <line x1="12" y1="5" x2="31" y2="18" strokeWidth="1.1" />
          <line x1="52" y1="5" x2="60" y2="18" strokeWidth="1.1" />
          <line x1="52" y1="5" x2="40" y2="18" strokeWidth="1.1" />
          <line x1="52" y1="5" x2="33" y2="18" strokeWidth="1.1" />
        </g>
      )}

      {id === 'suspension' && (
        <g stroke="currentColor" fill="none" strokeLinecap="round">
          <line x1="12" y1="4" x2="12" y2="18" strokeWidth="2.2" />
          <line x1="52" y1="4" x2="52" y2="18" strokeWidth="2.2" />
          <path d="M3,18 L12,5 Q32,24 52,5 L61,18" strokeWidth="1.5" />
          <line x1="20" y1="11" x2="20" y2="18" strokeWidth="0.9" />
          <line x1="26" y1="14" x2="26" y2="18" strokeWidth="0.9" />
          <line x1="32" y1="15" x2="32" y2="18" strokeWidth="0.9" />
          <line x1="38" y1="14" x2="38" y2="18" strokeWidth="0.9" />
          <line x1="44" y1="11" x2="44" y2="18" strokeWidth="0.9" />
        </g>
      )}
    </svg>
  );
}

export function MaterialSwatchIcon({
  kind,
  compact = false,
}: {
  kind: BridgeTool;
  compact?: boolean;
}) {
  const cls = compact ? 'swatch-svg compact' : 'swatch-svg';
  switch (kind) {
    case 'timber':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <rect x="3" y="4" width="54" height="12" rx="2" fill="#b45309" stroke="#451a03" strokeWidth="1.2" />
          <rect x="3" y="4" width="54" height="4" rx="1.2" fill="#f59e0b" opacity="0.55" />
          <path d="M6,10 H24 M28,13 H52 M12,13.5 H22 M36,8.5 H50" stroke="#78350f" strokeWidth="1" strokeLinecap="round" />
          {/* Iron splice plate + hex bolts */}
          <rect x="24" y="3" width="12" height="14" rx="1" fill="#334155" stroke="#0f172a" strokeWidth="1" />
          <circle cx="27.5" cy="7" r="1.2" fill="#e2e8f0" />
          <circle cx="32.5" cy="7" r="1.2" fill="#e2e8f0" />
          <circle cx="27.5" cy="13" r="1.2" fill="#e2e8f0" />
          <circle cx="32.5" cy="13" r="1.2" fill="#e2e8f0" />
        </svg>
      );
    case 'masonry':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <rect x="3" y="4" width="54" height="12" rx="1.5" fill="#44403c" stroke="#1c1917" strokeWidth="1" />
          {[5, 19, 33, 47].map((x, i) => (
            <rect
              key={x}
              x={x}
              y="5.5"
              width="12"
              height="9"
              rx="0.6"
              fill={i % 2 === 0 ? '#bdb5aa' : '#9c9388'}
            />
          ))}
          <line x1="5" y1="6.3" x2="55" y2="6.3" stroke="#f5f0e8" strokeWidth="0.9" opacity="0.55" />
        </svg>
      );
    case 'corten':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <rect x="3" y="3" width="54" height="3.8" rx="0.8" fill="#4f6294" stroke="#0b1024" strokeWidth="0.9" />
          <rect x="3" y="13.2" width="54" height="3.8" rx="0.8" fill="#374670" stroke="#0b1024" strokeWidth="0.9" />
          <rect x="3" y="6.8" width="54" height="6.4" fill="#1d2744" />
          {[14, 29, 44].map((x) => (
            <rect key={x} x={x} y="6.8" width="2.2" height="6.4" fill="#818cf8" />
          ))}
          <line x1="4" y1="4.1" x2="56" y2="4.1" stroke="#c7d2fe" strokeWidth="0.8" opacity="0.65" />
        </svg>
      );
    case 'steel':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <rect x="3" y="3" width="54" height="3.5" rx="0.8" fill="#38bdf8" stroke="#0f172a" strokeWidth="0.9" />
          <rect x="3" y="13.5" width="54" height="3.5" rx="0.8" fill="#0284c7" stroke="#0f172a" strokeWidth="0.9" />
          <rect x="3" y="6.5" width="54" height="7" fill="#1e293b" />
          <path d="M6,13.5 L14,6.5 L22,13.5 L30,6.5 L38,13.5 L46,6.5 L54,13.5" stroke="#7dd3fc" strokeWidth="1.4" strokeLinejoin="round" fill="none" />
          {[9, 21, 33, 45, 51].map((x) => (
            <g key={x} fill="#e0f2fe">
              <circle cx={x} cy="4.75" r="0.8" />
              <circle cx={x} cy="15.25" r="0.8" />
            </g>
          ))}
        </svg>
      );
    case 'cable':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <rect x="3" y="7.5" width="54" height="5" rx="2.5" fill="#94a3b8" stroke="#0f172a" strokeWidth="0.9" />
          <path d="M6,12 L11,8 M12,12 L17,8 M18,12 L23,8 M38,12 L43,8 M44,12 L49,8 M50,12 L55,8" stroke="#f8fafc" strokeWidth="1.2" strokeLinecap="round" />
          <rect x="24" y="5.5" width="12" height="9" rx="2" fill="#38bdf8" stroke="#0f172a" strokeWidth="1" />
          <rect x="26.5" y="7.5" width="7" height="5" rx="1" fill="#0c4a6e" />
        </svg>
      );
    case 'pier':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <rect x="14" y="2" width="32" height="4" rx="1" fill="#cbd5e1" stroke="#334155" strokeWidth="0.9" />
          <rect x="19" y="6" width="22" height="12" rx="1" fill="#94a3b8" stroke="#334155" strokeWidth="0.9" />
          <line x1="19" y1="12" x2="41" y2="12" stroke="#64748b" strokeWidth="0.9" />
          <circle cx="24" cy="9" r="0.9" fill="#475569" />
          <circle cx="36" cy="9" r="0.9" fill="#475569" />
          <circle cx="24" cy="15" r="0.9" fill="#475569" />
          <circle cx="36" cy="15" r="0.9" fill="#475569" />
          <rect x="15" y="16" width="30" height="3" rx="0.8" fill="#cbd5e1" stroke="#334155" strokeWidth="0.8" />
        </svg>
      );
    case 'erase':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <line x1="5" y1="10" x2="55" y2="10" stroke="#fb7185" strokeWidth="3" strokeDasharray="5 4" strokeLinecap="round" opacity="0.65" />
          <circle cx="30" cy="10" r="7" fill="rgba(244,63,94,0.22)" stroke="#fb7185" strokeWidth="1.2" />
          <path d="M26.5,6.5 L33.5,13.5 M33.5,6.5 L26.5,13.5" stroke="#fecdd3" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
  }
}

export function DeckSwatchIcon({
  kind,
  compact = false,
}: {
  kind: DeckMaterialId;
  compact?: boolean;
}) {
  const cls = compact ? 'swatch-svg compact' : 'swatch-svg';
  switch (kind) {
    case 'timber':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <rect x="3" y="4" width="54" height="3" rx="0.8" fill="#475569" />
          <rect x="3" y="7" width="54" height="9" rx="1.2" fill="#d97706" stroke="#451a03" strokeWidth="1" />
          {[12, 21, 30, 39, 48].map((x) => (
            <line key={x} x1={x} y1="7" x2={x} y2="16" stroke="#78350f" strokeWidth="1.1" />
          ))}
          <line x1="5" y1="10" x2="55" y2="10" stroke="#fcd34d" strokeWidth="0.9" opacity="0.55" />
        </svg>
      );
    case 'concrete':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <rect x="3" y="4" width="54" height="3.2" rx="0.8" fill="#334155" />
          <line x1="6" y1="5.6" x2="54" y2="5.6" stroke="#facc15" strokeWidth="0.8" strokeDasharray="4 4" opacity="0.7" />
          <rect x="3" y="7.2" width="54" height="9" rx="1.2" fill="#cbd5e1" stroke="#475569" strokeWidth="1" />
          {[10, 20, 30, 40, 50].map((x) => (
            <circle key={x} cx={x} cy="12" r="1" fill="#64748b" />
          ))}
        </svg>
      );
    case 'composite':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <rect x="3" y="4" width="54" height="3" rx="0.8" fill="#334155" />
          <rect x="3" y="7" width="54" height="4.5" fill="#cbd5e1" stroke="#475569" strokeWidth="0.8" />
          <rect x="3" y="11.5" width="54" height="5.2" rx="0.8" fill="#1e293b" stroke="#0f172a" strokeWidth="0.9" />
          <line x1="4" y1="11.5" x2="56" y2="11.5" stroke="#93c5fd" strokeWidth="0.9" strokeDasharray="3 3" />
          {[13, 25, 37, 49].map((x) => (
            <line key={x} x1={x} y1="11.8" x2={x} y2="16.5" stroke="#64748b" strokeWidth="1.2" />
          ))}
        </svg>
      );
    case 'steel':
      return (
        <svg viewBox="0 0 60 20" className={cls} aria-hidden="true">
          <rect x="3" y="4" width="54" height="3.2" rx="0.8" fill="#1e293b" />
          <line x1="6" y1="5.6" x2="54" y2="5.6" stroke="#e2e8f0" strokeWidth="0.8" strokeDasharray="4 4" opacity="0.7" />
          <rect x="3" y="7.2" width="54" height="9" rx="1.2" fill="#38bdf8" stroke="#0c4a6e" strokeWidth="1" />
          {[10, 18, 26, 34, 42, 50].map((x) => (
            <line key={x} x1={x} y1="7.5" x2={x} y2="16" stroke="#0c4a6e" strokeWidth="1.2" />
          ))}
          <line x1="4" y1="8.6" x2="56" y2="8.6" stroke="#e0f2fe" strokeWidth="0.9" opacity="0.8" />
        </svg>
      );
  }
}

export function StationsMiniIcon({ count }: { count: number }) {
  const dots = Math.max(2, Math.min(7, Math.round(count / 2) + (count >= 11 ? 1 : 0)));
  const xs: number[] = [];
  for (let i = 0; i < dots; i++) {
    xs.push(6 + (i / (dots - 1)) * 36);
  }
  return (
    <svg viewBox="0 0 48 16" className="stations-mini-svg" aria-hidden="true">
      <line x1="3" y1="8" x2="45" y2="8" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" />
      {xs.map((x, i) => (
        <circle key={i} cx={x} cy="8" r="2.3" fill="#38bdf8" stroke="#0f172a" strokeWidth="0.8" />
      ))}
    </svg>
  );
}

export function SupportsPreviewSvg({ count }: { count: number }) {
  const n = Math.max(2, Math.min(17, Math.round(count)));
  const x0 = 20;
  const x1 = 190;
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    pts.push(x0 + (i / (n - 1)) * (x1 - x0));
  }
  return (
    <svg viewBox="0 0 210 30" className="supports-preview-svg" aria-hidden="true">
      {/* Banks */}
      <polygon points="0,12 20,12 24,30 0,30" fill="#334155" />
      <polygon points="190,12 210,12 210,30 186,30" fill="#334155" />
      {/* Roadway */}
      <line x1="0" y1="12" x2="210" y2="12" stroke="#94a3b8" strokeWidth="3" />
      {/* Vertical station guide ticks + glowing support nodes */}
      {pts.map((x, i) => (
        <g key={i}>
          <line x1={x} y1="12" x2={x} y2="24" stroke="#38bdf8" strokeWidth="1" opacity="0.4" />
          <circle cx={x} cy="12" r={n > 12 ? 2.4 : 3} fill="#38bdf8" stroke="#0f172a" strokeWidth="1" />
        </g>
      ))}
    </svg>
  );
}

export function CashStackIcon() {
  return (
    <svg viewBox="0 0 28 28" className="cash-icon-svg" aria-hidden="true">
      <rect x="2" y="10" width="20" height="12" rx="2.5" fill="#059669" stroke="#064e3b" strokeWidth="1.2" />
      <rect x="6" y="6" width="20" height="12" rx="2.5" fill="#10b981" stroke="#064e3b" strokeWidth="1.2" />
      <circle cx="16" cy="12" r="3.6" fill="#6ee7b7" opacity="0.85" />
      <text x="16" y="14.5" textAnchor="middle" fill="#064e3b" fontSize="6.8" fontWeight="900" fontFamily="ui-monospace, monospace">$</text>
      <circle cx="7" cy="21" r="4" fill="#fbbf24" stroke="#78350f" strokeWidth="1" />
      <circle cx="7" cy="21" r="2.2" fill="#fde68a" opacity="0.7" />
    </svg>
  );
}

export function TrophyBannerIcon() {
  return (
    <svg viewBox="0 0 44 36" className="trophy-svg" aria-hidden="true">
      <path d="M12 6 H32 V16 C32 22 27.5 25 22 25 C16.5 25 12 22 12 16 Z" fill="#fbbf24" stroke="#78350f" strokeWidth="1.4" />
      <path d="M12 9 H7 C7 15 9.5 17 12.5 17" fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M32 9 H37 C37 15 34.5 17 31.5 17" fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="19" y="25" width="6" height="4.5" fill="#d97706" />
      <rect x="14" y="29.5" width="16" height="4" rx="1.5" fill="#f59e0b" stroke="#78350f" strokeWidth="1.2" />
      <circle cx="22" cy="14" r="3" fill="#fef3c7" opacity="0.85" />
      <path d="M38 4 L39.2 6.8 L42 8 L39.2 9.2 L38 12 L36.8 9.2 L34 8 L36.8 6.8 Z" fill="#34d399" />
    </svg>
  );
}

export function BrokenBridgeIcon() {
  return (
    <svg viewBox="0 0 88 34" className="broken-bridge-svg" aria-hidden="true">
      <rect x="14" y="24" width="60" height="10" fill="rgba(14,165,233,0.28)" />
      <path d="M14 24 Q28 22 44 24 T74 24" stroke="#38bdf8" strokeWidth="1.2" fill="none" opacity="0.7" />
      <polygon points="0,10 16,10 19,34 0,34" fill="#334155" />
      <polygon points="72,10 88,10 88,34 69,34" fill="#334155" />
      {/* Snapped left & right deck slabs */}
      <line x1="2" y1="10" x2="16" y2="10" stroke="#94a3b8" strokeWidth="3.2" />
      <line x1="16" y1="10" x2="39" y2="23" stroke="#fb7185" strokeWidth="3.2" strokeLinecap="round" />
      <line x1="72" y1="10" x2="86" y2="10" stroke="#94a3b8" strokeWidth="3.2" />
      <line x1="72" y1="10" x2="49" y2="22" stroke="#fb7185" strokeWidth="3.2" strokeLinecap="round" />
      {/* Fracture spark */}
      <path d="M44 13 L46.5 18 L51 17 L46 21 L47 26 L43 21.5 L38 22.5 L42 18.5 Z" fill="#fcd34d" />
    </svg>
  );
}

export function InlineIcon({
  kind,
}: {
  kind: 'cost' | 'payout' | 'profit-up' | 'profit-down' | 'shield' | 'wrench';
}) {
  switch (kind) {
    case 'cost':
      return (
        <svg viewBox="0 0 16 16" className="inline-svg-icon" aria-hidden="true">
          <rect x="2" y="5" width="12" height="8" rx="1.5" fill="none" stroke="#94a3b8" strokeWidth="1.5" />
          <path d="M5 5 V3.5 A3 3 0 0 1 11 3.5 V5" fill="none" stroke="#94a3b8" strokeWidth="1.5" />
        </svg>
      );
    case 'payout':
      return (
        <svg viewBox="0 0 16 16" className="inline-svg-icon" aria-hidden="true">
          <circle cx="8" cy="8" r="6" fill="rgba(52,211,153,0.22)" stroke="#34d399" strokeWidth="1.4" />
          <text x="8" y="10.8" textAnchor="middle" fill="#6ee7b7" fontSize="8" fontWeight="900" fontFamily="ui-monospace, monospace">$</text>
        </svg>
      );
    case 'profit-up':
      return (
        <svg viewBox="0 0 16 16" className="inline-svg-icon" aria-hidden="true">
          <path d="M2.5 11.5 L6.5 7.5 L9.5 10 L13.5 4.5" fill="none" stroke="#34d399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M10.5 4.5 H13.5 V7.5" fill="none" stroke="#34d399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'profit-down':
      return (
        <svg viewBox="0 0 16 16" className="inline-svg-icon" aria-hidden="true">
          <path d="M2.5 4.5 L6.5 8.5 L9.5 6 L13.5 11.5" fill="none" stroke="#fb7185" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M10.5 11.5 H13.5 V8.5" fill="none" stroke="#fb7185" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'shield':
      return (
        <svg viewBox="0 0 16 16" className="inline-svg-icon" aria-hidden="true">
          <path d="M8 2 L13 4 V8.2 C13 11.4 10.7 13.5 8 14.5 C5.3 13.5 3 11.4 3 8.2 V4 Z" fill="rgba(52,211,153,0.22)" stroke="#34d399" strokeWidth="1.3" />
        </svg>
      );
    case 'wrench':
      return (
        <svg viewBox="0 0 16 16" className="inline-svg-icon" aria-hidden="true">
          <path d="M10.5 2.5 A3.3 3.3 0 0 0 7.2 6.7 L3.2 10.7 A1.4 1.4 0 0 0 5.2 12.7 L9.2 8.7 A3.3 3.3 0 0 0 13.4 5.4 L11.4 7.4 L9.6 5.6 L11.6 3.6 Z" fill="rgba(251,113,133,0.25)" stroke="#fb7185" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      );
  }
}
