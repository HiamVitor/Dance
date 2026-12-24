import { MOVE_DEFINITIONS, resolveStepPose } from '../data/moves';
import { CustomStepPose, MoveDefinition, MoveId } from '../types/game';

interface MovePictogramProps {
  move: MoveId;
  customPose?: CustomStepPose;
  phase?: number;
  color: string;
  isGold?: boolean;
  isAiGenerated?: boolean;
  size?: number;
  active?: boolean;
}

function renderMotionArrow(
  arrowType: MoveDefinition['arrowType'],
  accent: string,
  gloveColor: string
) {
  const sw = 3.4;
  switch (arrowType) {
    case 'up':
      return (
        <g stroke={accent} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.88">
          <path d="M14 42 V20 M8 26 L14 20 L20 26" />
          <path d="M86 42 V20 M80 26 L86 20 L92 26" />
        </g>
      );
    case 'down':
      return (
        <g stroke={accent} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.88">
          <path d="M14 26 V48 M8 42 L14 48 L20 42" />
          <path d="M86 26 V48 M80 42 L86 48 L92 42" />
        </g>
      );
    case 'left':
      return (
        <g stroke={gloveColor} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.9">
          <path d="M30 34 H8 M14 27 L7 34 L14 41" />
        </g>
      );
    case 'right':
      return (
        <g stroke={accent} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.9">
          <path d="M70 34 H92 M86 27 L93 34 L86 41" />
        </g>
      );
    case 'sides':
      return (
        <g strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.88">
          <path d="M22 38 H6 M12 32 L6 38 L12 44" stroke={gloveColor} />
          <path d="M78 38 H94 M88 32 L94 38 L88 44" stroke={accent} />
        </g>
      );
    case 'clap':
      return (
        <g strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.88">
          <path d="M8 30 H22 M17 24 L23 30 L17 36" stroke={gloveColor} />
          <path d="M92 30 H78 M83 24 L77 30 L83 36" stroke={accent} />
        </g>
      );
    case 'circle':
      return (
        <g stroke={accent} strokeWidth={sw} strokeLinecap="round" fill="none" opacity="0.88">
          <path d="M78 16 A11 11 0 1 1 70 30" />
          <path d="M67 26 L70 31 L75 28" strokeLinejoin="round" />
        </g>
      );
    case 'hip':
      return (
        <g stroke={accent} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.88">
          <path d="M24 68 Q50 79 76 68" />
          <path d="M28 64 L22 68 L26 74" stroke={gloveColor} />
          <path d="M72 64 L78 68 L74 74" />
        </g>
      );
    case 'diagonal':
      return (
        <g strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.88">
          <path d="M76 32 L90 16 M82 16 L91 15 L91 24" stroke={accent} />
          <path d="M24 58 L10 74 M10 66 L9 75 L18 75" stroke={gloveColor} />
        </g>
      );
  }
}

export function MovePictogram({
  move,
  customPose,
  phase = 0.28,
  color,
  isGold = false,
  isAiGenerated = false,
  size = 44,
  active = false,
}: MovePictogramProps) {
  const safePhase = ((phase % 1) + 1) % 1;
  const p = resolveStepPose(
    { index: 0, beat: 0, move, customPose, timeSec: 0, durationSec: 2 },
    safePhase
  );
  const def = MOVE_DEFINITIONS[move];
  const aura = isGold ? '#FDE047' : color;
  const gloveColor = isGold ? '#FDE047' : '#FF2E88';
  const bodyFill = isGold ? '#FEF08A' : '#FFFFFF';
  const pt = ([x, y]: [number, number]): [number, number] => [x * 100, y * 100];

  const [hx, hy] = pt(p.head);
  const [lsx, lsy] = pt(p.lShoulder);
  const [rsx, rsy] = pt(p.rShoulder);
  const [lex, ley] = pt(p.lElbow);
  const [rex, rey] = pt(p.rElbow);
  const [lwx, lwy] = pt(p.lHand);
  const [rwx, rwy] = pt(p.rHand);
  const [lhx, lhy] = pt(p.lHip);
  const [rhx, rhy] = pt(p.rHip);
  const [lkx, lky] = pt(p.lKnee);
  const [rkx, rky] = pt(p.rKnee);
  const [lfx, lfy] = pt(p.lFoot);
  const [rfx, rfy] = pt(p.rFoot);

  const safeId = `picto-${move}-${isGold ? 'g' : 'n'}-${active ? 'a' : 'i'}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className="shrink-0"
      aria-hidden="true"
    >
      <defs>
        <filter id={`${safeId}-glow`} x="-35%" y="-35%" width="170%" height="170%">
          <feDropShadow dx="0" dy="0" stdDeviation={active ? '3.5' : '2'} floodColor={aura} floodOpacity="0.95" />
        </filter>
      </defs>

      {/* Subtle directional motion arrow behind silhouette */}
      {def && renderMotionArrow(def.arrowType, aura, gloveColor)}

      {/* Gold starburst halo on Gold Moves */}
      {isGold && (
        <circle
          cx="50"
          cy="50"
          r="39"
          fill="#F5B700"
          fillOpacity="0.16"
          stroke="#FDE047"
          strokeWidth="2"
          strokeDasharray="6 5"
        />
      )}

      {/* Outer colored sticker silhouette */}
      <g
        filter={`url(#${safeId}-glow)`}
        stroke={aura}
        strokeWidth="12"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        opacity="0.92"
      >
        <line x1={lsx} y1={lsy} x2={lex} y2={ley} />
        <line x1={lex} y1={ley} x2={lwx} y2={lwy} />
        <line x1={rsx} y1={rsy} x2={rex} y2={rey} />
        <line x1={rex} y1={rey} x2={rwx} y2={rwy} />
        <line x1={lhx} y1={lhy} x2={lkx} y2={lky} />
        <line x1={lkx} y1={lky} x2={lfx} y2={lfy} />
        <line x1={rhx} y1={rhy} x2={rkx} y2={rky} />
        <line x1={rkx} y1={rky} x2={rfx} y2={rfy} />
        <polygon points={`${lsx},${lsy} ${rsx},${rsy} ${rhx},${rhy} ${lhx},${lhy}`} />
        <ellipse cx={hx} cy={hy} rx="8.6" ry="9.8" />
      </g>

      {/* Crisp sculpted white dancer silhouette */}
      <g stroke={bodyFill} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <line x1={lsx} y1={lsy} x2={lex} y2={ley} />
        <line x1={lex} y1={ley} x2={lwx} y2={lwy} />
        <line x1={rsx} y1={rsy} x2={rex} y2={rey} />
        <line x1={rex} y1={rey} x2={rwx} y2={rwy} />
        <line x1={lhx} y1={lhy} x2={lkx} y2={lky} />
        <line x1={lkx} y1={lky} x2={lfx} y2={lfy} />
        <line x1={rhx} y1={rhy} x2={rkx} y2={rky} />
        <line x1={rkx} y1={rky} x2={rfx} y2={rfy} />
      </g>

      <polygon
        points={`${lsx},${lsy} ${rsx},${rsy} ${rhx},${rhy} ${lhx},${lhy}`}
        fill={bodyFill}
        stroke={bodyFill}
        strokeWidth="3"
        strokeLinejoin="round"
      />

      {/* Head oval with subtle visor band */}
      <ellipse cx={hx} cy={hy} rx="9" ry="10.2" fill={bodyFill} />
      <rect
        x={hx - 6.2}
        y={hy - 1.2}
        width="12.4"
        height="3.4"
        rx="1.7"
        fill={isGold ? '#FDE047' : gloveColor}
      />

      {/* Lead glowing Just Dance glove with directional motion arc */}
      <circle cx={lwx} cy={lwy} r="6.8" fill={gloveColor} stroke="#FFFFFF" strokeWidth="1.9" />
      <circle cx={rwx} cy={rwy} r="5.0" fill={bodyFill} stroke={aura} strokeWidth="1.7" />
      {active && (
        <circle
          cx={lwx}
          cy={lwy}
          r="10.2"
          fill="none"
          stroke={isGold ? '#FDE047' : gloveColor}
          strokeWidth="1.6"
          strokeDasharray="6 6"
          opacity="0.72"
        />
      )}

      {/* Subtle spark dot when animated from real video/AI customPose */}
      {isAiGenerated && (
        <circle cx={88} cy={14} r="3.8" fill="#FDE047" stroke="#0B0D12" strokeWidth="1.4" />
      )}
    </svg>
  );
}
