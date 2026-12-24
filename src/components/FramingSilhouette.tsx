import { FramingStatus } from '../lib/poseTracker';

interface FramingSilhouetteProps {
  status: FramingStatus;
  compact?: boolean;
}

const COLOR_MAP: Record<FramingStatus, string> = {
  perfect: '#10B981',
  too_close: '#F5B700',
  move_center: '#F5B700',
  missing: 'rgba(255,255,255,0.6)',
};

const LABEL_MAP: Record<FramingStatus, string> = {
  perfect: 'Corpo enquadrado',
  too_close: 'Afaste um passo',
  move_center: 'Centralize na câmera',
  missing: 'Posicione seu corpo',
};

export function FramingSilhouette({ status, compact = false }: FramingSilhouetteProps) {
  const stroke = COLOR_MAP[status];
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-2">
      <svg
        viewBox="0 0 120 180"
        className={`${compact ? 'h-[78%]' : 'h-[82%]'} w-auto drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] transition-colors duration-200`}
        aria-hidden="true"
      >
        <g
          fill="none"
          stroke={stroke}
          strokeWidth={status === 'perfect' ? '2.6' : '2.1'}
          strokeDasharray={status === 'perfect' ? undefined : '5 4'}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={status === 'perfect' ? 0.92 : 0.72}
        >
          {/* Head */}
          <circle cx="60" cy="24" r="14" />
          {/* Shoulders & Torso */}
          <path d="M36 52 Q60 40 84 52 L80 100 L40 100 Z" />
          {/* Arms */}
          <path d="M36 54 L20 96" />
          <path d="M84 54 L100 96" />
          {/* Legs */}
          <path d="M46 100 L42 164" />
          <path d="M74 100 L78 164" />
        </g>
      </svg>
      {!compact && (
        <span
          className="mt-1 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-bold tracking-tight"
          style={{ color: status === 'missing' ? '#E2E8F0' : stroke }}
        >
          {LABEL_MAP[status]}
        </span>
      )}
    </div>
  );
}
