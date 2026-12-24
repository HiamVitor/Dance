import { CheckCircle2, Loader2 } from 'lucide-react';

interface AiSyncProgressBarProps {
  progress: number;
  label: string;
  accentColor?: string;
  compact?: boolean;
  mappedSteps?: number;
  totalSteps?: number;
  fromCache?: boolean;
}

export function AiSyncProgressBar({
  progress,
  label,
  accentColor = '#3B82F6',
  compact = false,
  mappedSteps,
  totalSteps,
  fromCache = false,
}: AiSyncProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const showSteps =
    typeof mappedSteps === 'number' && typeof totalSteps === 'number' && totalSteps > 0;

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={
        compact
          ? `w-full rounded-xl bg-[#0B0D12]/80 border ${
              fromCache ? 'border-[#10B981]/45' : 'border-[#F5B700]/35'
            } px-3 py-2 space-y-1.5`
          : `w-full max-w-sm rounded-xl bg-[#0B0D12]/85 border ${
              fromCache ? 'border-[#10B981]/50' : 'border-[#F5B700]/40'
            } px-3.5 py-2.5 space-y-1.5 backdrop-blur-sm shadow-lg`
      }
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
        <span
          className={`inline-flex items-center gap-1.5 truncate ${
            fromCache ? 'text-[#6EE7B7]' : 'text-[#FDE047]'
          }`}
        >
          {fromCache ? (
            <CheckCircle2 size={12} className="shrink-0" />
          ) : (
            <Loader2 size={12} className="animate-spin shrink-0" />
          )}
          <span className="truncate">{label}</span>
        </span>
        <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
          {showSteps && (
            <span className="text-[10px] text-[#CBD5E1]">
              {Math.min(mappedSteps, totalSteps)}/{totalSteps}
            </span>
          )}
          <span className="text-[#F5F7FA]">{clamped}%</span>
        </div>
      </div>
      <div className="h-2 w-full rounded-full bg-white/12 overflow-hidden">
        <div
          className="h-full rounded-full transition-[width] duration-300 ease-out"
          style={{
            width: `${Math.max(4, clamped)}%`,
            background: fromCache
              ? 'linear-gradient(90deg, #10B981, #6EE7B7)'
              : `linear-gradient(90deg, ${accentColor}, #FDE047)`,
          }}
        />
      </div>
    </div>
  );
}
