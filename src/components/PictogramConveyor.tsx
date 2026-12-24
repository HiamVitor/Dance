import { MOVE_DEFINITIONS } from '../data/moves';
import { getChoreoCycleDuration } from '../lib/youtubeChoreo';
import { ChoreographyStep } from '../types/game';
import { MovePictogram } from './MovePictogram';

interface PictogramConveyorProps {
  steps: ChoreographyStep[];
  elapsedSec: number;
  bpm: number;
  accentColor: string;
  compact?: boolean;
  isPlaying?: boolean;
  playbackRate?: number;
  hasAiChoreo?: boolean;
  liveMatchPct?: number;
  cameraPresence?: 'ok' | 'no_person' | 'not_dancing';
}

export function PictogramConveyor({
  steps,
  elapsedSec,
  bpm,
  accentColor,
  compact = false,
  isPlaying = true,
  playbackRate = 1,
  hasAiChoreo = false,
  liveMatchPct = 0,
  cameraPresence = 'ok',
}: PictogramConveyorProps) {
  if (!steps || steps.length === 0) return null;

  const cycleSec = getChoreoCycleDuration(steps);
  const loopedT = ((elapsedSec % cycleSec) + cycleSec) % cycleSec;
  const beatDur = 60 / Math.max(60, bpm);
  const beatPhase = (elapsedSec % beatDur) / beatDur;
  const beatGlow = Math.pow(Math.max(0, 1 - beatPhase * 1.9), 2);

  // Locate current step index synced to the live video/song elapsedSec
  let currentIdx = steps.findIndex(
    (s) => loopedT >= s.timeSec && loopedT < s.timeSec + s.durationSec
  );
  if (currentIdx < 0) {
    const nextIdx = steps.findIndex((s) => loopedT < s.timeSec + s.durationSec);
    currentIdx = nextIdx >= 0 ? nextIdx : steps.length - 1;
  }

  const curStep = steps[currentIdx];
  const stepFrac = Math.max(
    0,
    Math.min(1, (loopedT - curStep.timeSec) / Math.max(0.5, curStep.durationSec))
  );

  // Live animation phase synced to BPM + video playback rate (freezes cleanly when paused!)
  const cycleBeats = curStep?.move === 'macarena_pose' || curStep?.move === 'robot_pop' ? 4 : 2;
  const liveCycleDur = Math.max(0.4, (beatDur * cycleBeats) / Math.max(0.25, playbackRate));
  const activePhase = isPlaying
    ? (((elapsedSec % liveCycleDur) + liveCycleDur) % liveCycleDur) / liveCycleDur
    : 0.28;

  const visibleCount = 4;
  const slotW = compact ? 66 : 76;
  const gap = 8;

  const upcoming = Array.from({ length: visibleCount }, (_, i) => {
    const idx = (currentIdx + i) % steps.length;
    return { step: steps[idx], slot: i, key: `${currentIdx}-${i}-${idx}` };
  });

  const isGoldNow = Boolean(curStep?.isGold);
  // Real-time feedback border on active move card (Just Dance feel without taking eyes off conveyor!)
  const activeBorderColor = isGoldNow
    ? '#FDE047'
    : !isPlaying
    ? '#FFFFFF'
    : cameraPresence !== 'ok'
    ? '#FF4D5A'
    : liveMatchPct >= 68
    ? '#10B981'
    : liveMatchPct >= 42
    ? '#FDE047'
    : '#FFFFFF';

  const activeGlowColor = isGoldNow
    ? 'rgba(253,224,71,0.82)'
    : cameraPresence !== 'ok' && isPlaying
    ? 'rgba(255,77,90,0.55)'
    : liveMatchPct >= 68
    ? 'rgba(16,185,129,0.72)'
    : accentColor;

  return (
    <div className="relative flex items-center select-none pointer-events-none max-w-full">
      {/* Authentic Just Dance non-overlapping conveyor with glowing beat-anchor line */}
      <div
        className="relative flex items-center overflow-hidden py-1 px-0.5"
        style={{ gap: `${gap}px` }}
      >
        {upcoming.map(({ step, slot, key }) => {
          const def = MOVE_DEFINITIONS[step.move];
          const isNow = slot === 0;
          const opacity = isNow ? 1 : slot === 1 ? 0.94 : slot === 2 ? 0.68 : 0.4;
          const scale = isNow
            ? 1 + beatGlow * 0.045
            : slot === 1
            ? 0.95 - (1 - stepFrac) * 0.015
            : slot === 2
            ? 0.89
            : 0.84;
          // Subtle right-to-left beat anticipation glide without ever clipping or overlapping slot 0!
          const glideX = isNow ? 0 : Math.round((1 - stepFrac) * 4 * (slot === 1 ? 1 : 0.7));
          const cardPhase = isNow ? activePhase : (activePhase * 0.6 + slot * 0.18) % 1;
          const aiDriven = Boolean(step.customPose || hasAiChoreo);

          return (
            <div key={key} className="relative flex items-center shrink-0">
              <div
                className="relative shrink-0 flex flex-col items-center justify-center rounded-2xl backdrop-blur-md py-1.5 px-1 transition-[border-color,box-shadow,opacity] duration-150 overflow-hidden"
                style={{
                  width: `${slotW}px`,
                  opacity,
                  transform: `translate3d(${glideX}px, 0, 0) scale(${scale})`,
                  borderWidth: isNow ? '2px' : '1px',
                  borderStyle: 'solid',
                  background: step.isGold
                    ? 'linear-gradient(180deg, rgba(245,183,0,0.44), rgba(120,53,15,0.68))'
                    : isNow
                    ? 'linear-gradient(180deg, rgba(24,30,48,0.95), rgba(10,14,24,0.98))'
                    : 'rgba(11,13,18,0.66)',
                  borderColor: isNow
                    ? activeBorderColor
                    : step.isGold
                    ? 'rgba(253,224,71,0.62)'
                    : 'rgba(255,255,255,0.16)',
                  boxShadow: isNow
                    ? `0 0 ${12 + beatGlow * 14}px ${activeGlowColor}`
                    : 'none',
                }}
              >
                <MovePictogram
                  move={step.move}
                  customPose={step.customPose}
                  phase={cardPhase}
                  color={step.isGold ? '#FDE047' : accentColor}
                  isGold={step.isGold}
                  isAiGenerated={aiDriven}
                  active={isNow}
                  size={compact ? 42 : 48}
                />
                <span
                  className="text-[9.5px] font-extrabold italic tracking-tight truncate max-w-full px-1 mt-0.5 leading-none"
                  style={{
                    color: step.isGold ? '#FEF08A' : isNow ? '#FFFFFF' : '#CBD5E1',
                    textShadow: '0 1px 4px rgba(0,0,0,0.95)',
                  }}
                >
                  {step.isGold ? '★ ' : ''}
                  {def?.shortLabel ?? step.move}
                </span>

                {/* Live step progress fill bar inside active Just Dance card */}
                {isNow && (
                  <div className="w-full h-[3.5px] bg-white/18 rounded-full overflow-hidden mt-1">
                    <div
                      className="h-full rounded-full transition-[width] duration-100 ease-linear"
                      style={{
                        width: `${Math.round(stepFrac * 100)}%`,
                        backgroundColor: isGoldNow
                          ? '#FDE047'
                          : cameraPresence !== 'ok' && isPlaying
                          ? '#FF4D5A'
                          : liveMatchPct >= 68
                          ? '#10B981'
                          : accentColor,
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Glowing vertical Just Dance Beat Line directly separating active step from incoming cue */}
              {isNow && (
                <div
                  className="ml-1.5 h-14 w-[3px] rounded-full shrink-0"
                  style={{
                    background: isGoldNow
                      ? 'linear-gradient(180deg, transparent, #FDE047, transparent)'
                      : `linear-gradient(180deg, transparent, ${activeGlowColor}, #FFFFFF, transparent)`,
                    boxShadow: `0 0 ${8 + beatGlow * 10}px ${activeGlowColor}`,
                    opacity: 0.72 + beatGlow * 0.28,
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
