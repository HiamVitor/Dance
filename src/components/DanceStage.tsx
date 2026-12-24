import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronLeft,
  Expand,
  ExternalLink,
  EyeOff,
  Film,
  Flame,
  Gauge,
  Hand,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Search,
  Share2,
  Shrink,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  SwitchCamera,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from 'lucide-react';
import { PoseLandmarker } from '@mediapipe/tasks-vision';
import { resolveStepPose } from '../data/moves';
import { calculateStars, formatDuration, MOVE_DEFINITIONS } from '../data/songs';
import { DanceAudioEngine } from '../lib/audioEngine';
import { comparePoseLandmarks, syntheticPoseToLandmarks } from '../lib/poseSimilarity';
import { loadStoredData } from '../lib/storage';
import { useTrackPreview } from '../lib/trackPreview';
import { shareOrDownloadResultCard } from '../lib/shareCard';
import {
  applyAiChoreoToSong,
  configureYouTubeIframe,
  extractYouTubeIdClient,
  findBestYouTubeForSong,
  generateAiChoreo,
  getChoreoCycleDuration,
  loadYouTubeIframeApi,
  resolveYouTubeOEmbedClient,
  YTPlayerInstance,
} from '../lib/youtubeChoreo';
import {
  createPoseLandmarker,
  drawKinectSkeleton,
  evaluatePoseMove,
  FramingStatus,
  getFramingStatus,
  HandTrailPoint,
  isPersonVisibleOnCamera,
  PixelMotionDetector,
} from '../lib/poseTracker';
import {
  AiChoreoRecord,
  CameraPipSize,
  ChoreographyStep,
  Judgment,
  MatchMode,
  MatchResult,
  PlayerProfile,
  RoomState,
  Song,
  TimelineSegment,
  TrackingMode,
} from '../types/game';
import { AiSyncProgressBar } from './AiSyncProgressBar';
import { AvatarBadge } from './AvatarBadge';
import { FramingSilhouette } from './FramingSilhouette';
import { PictogramConveyor } from './PictogramConveyor';

interface DanceStageProps {
  song: Song;
  profile: PlayerProfile;
  room: RoomState | null;
  autoStartSignal?: number | null;
  savedAiChoreo?: AiChoreoRecord;
  onSaveAiChoreo?: (songId: string, record: AiChoreoRecord) => void;
  onExit: () => void;
  onFinishMatch: (result: MatchResult) => void;
  onReportRoomScore: (payload: {
    score: number;
    combo: number;
    maxCombo: number;
    stars: number;
    perfects: number;
    supers: number;
    goods: number;
    oks: number;
    misses: number;
    lastJudgment?: string | null;
  }) => void;
  onReportRoomFinish: (payload: {
    score: number;
    combo: number;
    maxCombo: number;
    stars: number;
    perfects: number;
    supers: number;
    goods: number;
    oks: number;
    misses: number;
  }) => void;
  onSendReaction?: (text: string) => void;
  onGoToRoom: () => void;
  playlistQueue?: Song[];
  playlistIndex?: number;
  onNextInPlaylist?: () => void;
}

type StagePhase = 'ready' | 'calibrating' | 'countdown' | 'playing' | 'paused' | 'results';

interface JudgmentBanner {
  id: number;
  label: Judgment;
  points: number;
  hint?: string;
  isYeah?: boolean;
}

const JUDGMENT_STYLE: Record<Judgment, { color: string; text: string }> = {
  PERFECT: { color: '#F5B700', text: 'PERFECT!' },
  SUPER: { color: '#10B981', text: 'SUPER!' },
  GOOD: { color: '#3B82F6', text: 'GOOD' },
  OK: { color: '#CBD5E1', text: 'OK' },
  X: { color: '#FF4D5A', text: 'X' },
};

const COUNTDOWN_COLORS: Record<number, string> = {
  3: '#FF2E88',
  2: '#06B6D4',
  1: '#FDE047',
  0: '#10B981',
};

export function DanceStage({
  song: baseSong,
  profile,
  room,
  autoStartSignal,
  savedAiChoreo,
  onSaveAiChoreo,
  onExit,
  onFinishMatch,
  onReportRoomScore,
  onReportRoomFinish,
  onSendReaction,
  onGoToRoom,
  playlistQueue,
  playlistIndex,
  onNextInPlaylist,
}: DanceStageProps) {
  const [localAiChoreo, setLocalAiChoreo] = useState<AiChoreoRecord | undefined>(savedAiChoreo);
  useEffect(() => {
    setLocalAiChoreo(savedAiChoreo);
  }, [baseSong.id, savedAiChoreo]);

  const song = useMemo(
    () => (localAiChoreo ? applyAiChoreoToSong(baseSong, localAiChoreo) : baseSong),
    [baseSong, localAiChoreo]
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const localMediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const realAudioRef = useRef<HTMLAudioElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const ytPrimingRef = useRef(false);
  const ytRetryTimerRef = useRef<number | null>(null);
  const ytFallbackTimerRef = useRef<number | null>(null);
  const mutedRef = useRef(false);
  const isVideoPlayingRef = useRef(false);
  const lastMediaElapsedRef = useRef(0);
  const lastElapsedPushRef = useRef(0);
  const lastDetectAtRef = useRef(0);
  const lastFramingStatusRef = useRef<FramingStatus>('missing');
  const lastBodyInFrameRef = useRef(false);
  const finishSongRef = useRef<() => void>(() => {});
  const captureYtDurationRef = useRef<(sec: number | undefined | null) => void>(() => {});
  const startYouTubePlaybackRef = useRef<(seekSec?: number) => void>(() => {});
  const clearYtRetryTimersRef = useRef<() => void>(() => {});
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const brightnessCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const motionDetectorRef = useRef<PixelMotionDetector | null>(null);
  const audioRef = useRef<DanceAudioEngine | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const leftTrailRef = useRef<HandTrailPoint[]>([]);
  const rightTrailRef = useRef<HandTrailPoint[]>([]);
  const lastVideoTimeRef = useRef(-1);
  const lastLandmarksRef = useRef<ReturnType<PoseLandmarker['detectForVideo']>['landmarks'][0] | null>(null);
  const prevWristsRef = useRef<{ lx: number; ly: number; rx: number; ry: number } | null>(null);
  const prevBodySampleRef = useRef<{
    t: number;
    lw: [number, number];
    rw: [number, number];
    le: [number, number] | null;
    re: [number, number] | null;
    shCenter: [number, number];
    hipCenter: [number, number] | null;
    la: [number, number] | null;
    ra: [number, number] | null;
  } | null>(null);
  const lastBodySpeedRef = useRef(0);
  const lastPoseMotionScoreRef = useRef(0);
  const liveEnergyRef = useRef(0);
  const liveMatchSmoothedRef = useRef(0);
  const lastMatchPushRef = useRef(0);
  const bestMoveScoreRef = useRef(0);
  const lastStepIndexRef = useRef(-1);
  const lastStepEvalKeyRef = useRef(-1);
  const lastStepRef = useRef<ChoreographyStep | undefined>(undefined);
  const evaluatedStepRef = useRef<Set<number>>(new Set());
  const stepTotalFramesRef = useRef(0);
  const stepPersonFramesRef = useRef(0);
  const stepActiveFramesRef = useRef(0);
  const stepScoreSumRef = useRef(0);
  const stepScoreSamplesRef = useRef(0);
  const stepMaxWristVelRef = useRef(0);
  const stepMaxMotionRef = useRef(0);
  const stepMotionSumRef = useRef(0);
  const stepMotionCountRef = useRef(0);
  const lastPersonSeenAtRef = useRef(0);
  const lastPresenceRef = useRef<'ok' | 'no_person' | 'not_dancing'>('ok');
  const lowLightRef = useRef(false);
  // 3s camera auto-calibration refs
  const calibStartMsRef = useRef(0);
  const calibLastUiPushRef = useRef(0);
  const calibFramesRef = useRef(0);
  const calibVisibleFramesRef = useRef(0);
  const calibHipFramesRef = useRef(0);
  const calibShoulderWSumRef = useRef(0);
  const calibLumSumRef = useRef(0);
  const calibLumCountRef = useRef(0);
  const calibratedShoulderWRef = useRef<number | null>(null);
  // Smart pause when participant leaves camera
  const absentSinceRef = useRef<number | null>(null);
  const autoPausedRef = useRef(false);
  const returnStableSinceRef = useRef<number | null>(null);
  const lastSmartCountRef = useRef<number | null>(null);
  const gameStartMsRef = useRef(0);
  const pauseAccumMsRef = useRef(0);
  const pausedAtRef = useRef<number | null>(null);
  const lastReportRef = useRef(0);
  const lastLightCheckRef = useRef(0);

  const [phase, setPhase] = useState<StagePhase>('ready');
  const [countdownNum, setCountdownNum] = useState(3);
  const [calibUi, setCalibUi] = useState<{
    progress: number;
    secondsLeft: number;
    light: 'ok' | 'low';
    distance: 'ideal' | 'close' | 'far' | 'missing';
    suggestedMode: 'corpo' | 'bracos';
  }>({ progress: 0, secondsLeft: 3, light: 'ok', distance: 'missing', suggestedMode: 'corpo' });
  const [smartPaused, setSmartPaused] = useState(false);
  const [smartResumeCountdown, setSmartResumeCountdown] = useState<number | null>(null);
  const [yeahCount, setYeahCount] = useState(0);
  const yeahCountRef = useRef(0);
  const prevBestScoreRef = useRef(0);
  const [newRecordAlert, setNewRecordAlert] = useState(false);
  const newRecordFiredRef = useRef(false);
  const [sectionFlash, setSectionFlash] = useState<{ id: number; text: string; isChorus: boolean } | null>(null);
  const lastSectionNameRef = useRef<string | null>(null);
  const [displayResultScore, setDisplayResultScore] = useState(0);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [trackingMode, setTrackingMode] = useState<TrackingMode>('loading');
  const [cameraPip, setCameraPip] = useState<CameraPipSize>('mini');
  const [bodyInFrame, setBodyInFrame] = useState(false);
  const [framingStatus, setFramingStatus] = useState<FramingStatus>('missing');
  const [cameraPresence, setCameraPresence] = useState<'ok' | 'no_person' | 'not_dancing'>('ok');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [slowMo, setSlowMo] = useState(false);
  const [syncOffsetMs, setSyncOffsetMs] = useState(0);
  const [showSyncPanel, setShowSyncPanel] = useState(false);
  const [upperBodyOnly, setUpperBodyOnly] = useState(false);
  const [coachMode, setCoachMode] = useState<'solo' | 'duo'>('solo');
  const [activeDancer, setActiveDancer] = useState<'p1' | 'p2'>('p1');
  const [lowLight, setLowLight] = useState(false);
  const [muted, setMuted] = useState(false);
  mutedRef.current = muted;
  const [elapsedSec, setElapsedSec] = useState(0);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [liveMatchPct, setLiveMatchPct] = useState(0);
  const [burst, setBurst] = useState({ key: 0, color: '#F5B700' });
  const [practiceRange, setPracticeRange] = useState<{ startSec: number; endSec: number; label: string } | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const stageShellRef = useRef<HTMLDivElement | null>(null);
  const syncOffsetRef = useRef(0);
  const slowMoRef = useRef(false);
  const upperBodyRef = useRef(false);
  const coachModeRef = useRef<'solo' | 'duo'>('solo');
  const activeDancerRef = useRef<'p1' | 'p2'>('p1');
  const practiceRangeRef = useRef<{ startSec: number; endSec: number; label: string } | null>(null);
  const energyAccumRef = useRef({ sum: 0, count: 0 });
  const activeSecondsRef = useRef(0);
  const timelineRef = useRef<TimelineSegment[]>([]);
  const autoUpgradedRef = useRef<Set<string>>(new Set());
  syncOffsetRef.current = syncOffsetMs;
  slowMoRef.current = slowMo;
  upperBodyRef.current = upperBodyOnly;
  coachModeRef.current = coachMode;
  activeDancerRef.current = activeDancer;
  practiceRangeRef.current = practiceRange;
  lowLightRef.current = lowLight;

  // YouTube-only stage state (no animated coach doll)
  const [manualYoutubeId, setManualYoutubeId] = useState<string | null>(null);
  const [ytSearching, setYtSearching] = useState(false);
  const [ytInput, setYtInput] = useState('');
  const [showYtPicker, setShowYtPicker] = useState(false);
  const [ytPlaybackState, setYtPlaybackState] = useState<number>(-1);
  const [ytNeedsPlay, setYtNeedsPlay] = useState(false);
  const [ytNeedsUnmute, setYtNeedsUnmute] = useState(false);
  const [waitingForVideo, setWaitingForVideo] = useState(false);
  const [syncingAi, setSyncingAi] = useState(false);
  const [syncProgress, setSyncProgress] = useState(0);
  const [syncStageLabel, setSyncStageLabel] = useState('Sincronizando dança com IA...');
  const [syncMappedSteps, setSyncMappedSteps] = useState<number | undefined>(undefined);
  const [syncTotalSteps, setSyncTotalSteps] = useState<number | undefined>(undefined);
  const [syncFromCache, setSyncFromCache] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const activeYoutubeId = manualYoutubeId ?? localAiChoreo?.youtubeVideoId ?? baseSong.youtubeVideoId ?? null;
  const ytSearchHref = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${baseSong.title} ${baseSong.artist} Just Dance`
  )}`;

  // Optional user-loaded local video or MP3 file
  const [localMediaUrl, setLocalMediaUrl] = useState<string | null>(null);
  const [localMediaType, setLocalMediaType] = useState<'video' | 'audio' | null>(null);
  const [localMediaName, setLocalMediaName] = useState<string | null>(null);
  const [localDurationSec, setLocalDurationSec] = useState<number | null>(null);

  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [counts, setCounts] = useState({ perfects: 0, supers: 0, goods: 0, oks: 0, misses: 0 });
  const [judgmentBanner, setJudgmentBanner] = useState<JudgmentBanner | null>(null);
  const [finalResult, setFinalResult] = useState<MatchResult | null>(null);

  // Real MP3 track preview fetched from Deezer API (used only for cover art on ready card)
  const { preview: realPreview } = useTrackPreview(song);
  const preferRealMusic = true;
  const hasRealAudio = Boolean(realPreview?.ok && realPreview.previewUrl);

  // Real YouTube video duration captured from YT.Player API
  const [ytDurationSec, setYtDurationSec] = useState<number | null>(
    savedAiChoreo?.durationSec && savedAiChoreo.durationSec >= 10 ? savedAiChoreo.durationSec : null
  );
  const ytDurationRef = useRef<number | null>(ytDurationSec);
  const localAiChoreoRef = useRef<AiChoreoRecord | undefined>(localAiChoreo);
  const onSaveAiChoreoRef = useRef(onSaveAiChoreo);
  localAiChoreoRef.current = localAiChoreo;
  onSaveAiChoreoRef.current = onSaveAiChoreo;
  ytDurationRef.current = ytDurationSec;

  useEffect(() => {
    const aiDur =
      localAiChoreoRef.current?.youtubeVideoId === activeYoutubeId &&
      localAiChoreoRef.current?.durationSec &&
      localAiChoreoRef.current.durationSec >= 10
        ? localAiChoreoRef.current.durationSec
        : null;
    ytDurationRef.current = aiDur;
    setYtDurationSec(aiDur);
  }, [baseSong.id, activeYoutubeId]);

  const captureYtDuration = useCallback(
    (rawSec: number | undefined | null) => {
      if (!rawSec || !Number.isFinite(rawSec) || rawSec < 10) return;
      const rounded = Math.min(900, Math.round(rawSec));
      if (ytDurationRef.current !== rounded) {
        ytDurationRef.current = rounded;
        setYtDurationSec(rounded);
      }
      const curAi = localAiChoreoRef.current;
      if (curAi && (!curAi.durationSec || Math.abs(curAi.durationSec - rounded) >= 2)) {
        const updated: AiChoreoRecord = { ...curAi, durationSec: rounded };
        localAiChoreoRef.current = updated;
        setLocalAiChoreo(updated);
        onSaveAiChoreoRef.current?.(baseSong.id, updated);
      }
    },
    [baseSong.id]
  );

  const scoreStateRef = useRef({ score: 0, combo: 0, maxCombo: 0, perfects: 0, supers: 0, goods: 0, oks: 0, misses: 0 });
  const phaseRef = useRef<StagePhase>('ready');
  const trackingModeRef = useRef<TrackingMode>('loading');
  const localMediaTypeRef = useRef<'video' | 'audio' | null>(null);
  const realAudioUrlRef = useRef<string | null>(null);
  const preferRealRef = useRef(true);
  const activeYoutubeIdRef = useRef<string | null>(activeYoutubeId);
  const isYoutubeActive = Boolean(activeYoutubeId);
  const effectiveDuration =
    localMediaType && localDurationSec && localDurationSec >= 10
      ? Math.min(900, Math.round(localDurationSec))
      : isYoutubeActive && ytDurationSec && ytDurationSec >= 10
      ? Math.min(900, Math.round(ytDurationSec))
      : isYoutubeActive && localAiChoreo?.durationSec && localAiChoreo.durationSec >= 10
      ? Math.min(900, Math.round(localAiChoreo.durationSec))
      : song.durationSec;

  phaseRef.current = phase;
  trackingModeRef.current = trackingMode;
  localMediaTypeRef.current = localMediaType;
  realAudioUrlRef.current = hasRealAudio ? realPreview!.previewUrl! : null;
  preferRealRef.current = preferRealMusic;
  activeYoutubeIdRef.current = activeYoutubeId;

  // Cleanup local object URL on unmount
  useEffect(() => {
    return () => {
      if (localMediaUrl) URL.revokeObjectURL(localMediaUrl);
    };
  }, [localMediaUrl]);

  // Screen Wake Lock so mobile screen stays on while dancing
  useEffect(() => {
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    const requestWakeLock = async () => {
      try {
        if (nav.wakeLock && (phase === 'playing' || phase === 'countdown')) {
          wakeLockRef.current = await nav.wakeLock.request('screen');
        } else if (wakeLockRef.current) {
          await wakeLockRef.current.release();
          wakeLockRef.current = null;
        }
      } catch {
        // Wake lock unsupported or denied
      }
    };
    requestWakeLock();
    return () => {
      wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [phase]);

  // Initialize Web Audio synth engine
  useEffect(() => {
    const engine = new DanceAudioEngine();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(async (mode: 'user' | 'environment') => {
    setCameraError(null);
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Navegador sem suporte à câmera. Use o Modo Toque no Ritmo.');
      setTrackingMode('tap');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode,
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      if (!motionDetectorRef.current) {
        motionDetectorRef.current = new PixelMotionDetector();
      }

      if (!landmarkerRef.current) {
        setTrackingMode('loading');
        try {
          landmarkerRef.current = await createPoseLandmarker();
          setTrackingMode('mediapipe');
        } catch {
          setTrackingMode('motion');
        }
      } else {
        setTrackingMode('mediapipe');
      }
    } catch {
      setCameraError(
        'Permita o uso da câmera para ativar o sensor corporal ou dance no Modo Toque.'
      );
      setTrackingMode('tap');
    }
  }, [stopCamera]);

  useEffect(() => {
    startCamera(facingMode);
    return () => {
      stopCamera();
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, [facingMode, startCamera, stopCamera]);

  const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localMediaUrl) URL.revokeObjectURL(localMediaUrl);
    const url = URL.createObjectURL(file);
    const isVideo = file.type.startsWith('video/');
    setLocalMediaUrl(url);
    setLocalMediaType(isVideo ? 'video' : 'audio');
    setLocalMediaName(file.name);
    setLocalDurationSec(null);
    e.target.value = '';
  };

  const clearLocalMedia = () => {
    if (localMediaUrl) URL.revokeObjectURL(localMediaUrl);
    setLocalMediaUrl(null);
    setLocalMediaType(null);
    setLocalMediaName(null);
    setLocalDurationSec(null);
  };

  const applyJudgment = useCallback(
    (judgment: Judgment, step?: ChoreographyStep, hint?: string, realPct?: number) => {
      const prev = scoreStateRef.current;
      const ratio =
        typeof realPct === 'number'
          ? Math.max(0, Math.min(1, realPct / 100))
          : judgment === 'PERFECT'
          ? 0.9
          : judgment === 'SUPER'
          ? 0.68
          : judgment === 'GOOD'
          ? 0.48
          : judgment === 'OK'
          ? 0.28
          : 0;
      const basePts =
        judgment === 'PERFECT'
          ? Math.round(320 + ratio * 120)
          : judgment === 'SUPER'
          ? Math.round(220 + ratio * 110)
          : judgment === 'GOOD'
          ? Math.round(130 + ratio * 90)
          : judgment === 'OK'
          ? Math.round(55 + ratio * 65)
          : 0;
      // Only genuinely dancing steps (GOOD/SUPER/PERFECT) grow combo; OK holds streak; X resets it
      const nextCombo =
        judgment === 'X' ? 0 : judgment === 'OK' ? prev.combo : prev.combo + 1;
      const mult = nextCombo >= 10 ? 1.5 : nextCombo >= 5 ? 1.25 : 1;
      const goldBonus = step?.isGold && judgment !== 'X' ? 1.35 : 1;
      const gained = Math.round(basePts * mult * goldBonus);

      const next = {
        score: prev.score + gained,
        combo: nextCombo,
        maxCombo: Math.max(prev.maxCombo, nextCombo),
        perfects: prev.perfects + (judgment === 'PERFECT' ? 1 : 0),
        supers: prev.supers + (judgment === 'SUPER' ? 1 : 0),
        goods: prev.goods + (judgment === 'GOOD' ? 1 : 0),
        oks: prev.oks + (judgment === 'OK' ? 1 : 0),
        misses: prev.misses + (judgment === 'X' ? 1 : 0),
      };

      const isYeah = Boolean(step?.isGold && judgment === 'PERFECT');
      if (isYeah) {
        yeahCountRef.current += 1;
        setYeahCount(yeahCountRef.current);
      }

      scoreStateRef.current = next;
      setScore(next.score);
      setCombo(next.combo);
      setMaxCombo(next.maxCombo);
      setCounts({
        perfects: next.perfects,
        supers: next.supers,
        goods: next.goods,
        oks: next.oks,
        misses: next.misses,
      });
      setJudgmentBanner({ id: Date.now() + Math.random(), label: judgment, points: gained, hint, isYeah });

      if (prevBestScoreRef.current > 0 && next.score > prevBestScoreRef.current && !newRecordFiredRef.current) {
        newRecordFiredRef.current = true;
        setNewRecordAlert(true);
        window.setTimeout(() => setNewRecordAlert(false), 2600);
      }

      if (step) {
        const pct = Math.round(
          Math.max(
            0,
            Math.min(100, typeof realPct === 'number' ? realPct : liveMatchSmoothedRef.current)
          )
        );
        timelineRef.current.push({
          index: timelineRef.current.length,
          label: step.label || MOVE_DEFINITIONS[step.move].shortLabel,
          section: step.section,
          timeSec: step.timeSec,
          judgment,
          pct,
        });
      }

      if (isYeah || judgment === 'PERFECT' || judgment === 'SUPER') {
        setBurst({ key: Date.now() + Math.random(), color: isYeah ? '#FDE047' : JUDGMENT_STYLE[judgment].color });
      }
      audioRef.current?.playJudgment(judgment);

      if (room) {
        const now = Date.now();
        if (now - lastReportRef.current > 200 || judgment === 'PERFECT') {
          lastReportRef.current = now;
          onReportRoomScore({
            ...next,
            stars: calculateStars(next.score),
            lastJudgment: judgment,
          });
        }
      }
    },
    [room, onReportRoomScore]
  );

  const finishSong = useCallback(() => {
    audioRef.current?.stop();
    localMediaRef.current?.pause();
    realAudioRef.current?.pause();
    audioRef.current?.playVictory();
    const s = scoreStateRef.current;
    const stars = calculateStars(s.score);
    const dur = Math.max(15, Math.round(activeSecondsRef.current || song.durationSec));
    const bpmFactor = Math.max(0.75, Math.min(1.5, song.bpm / 115));
    const avgEnergy = energyAccumRef.current.count > 0 ? energyAccumRef.current.sum / energyAccumRef.current.count : 0.14;
    const energyFactor = upperBodyRef.current ? 0.72 : 1.0 + Math.min(0.45, avgEnergy * 1.4);
    const calories = Math.max(4, Math.round((dur / 60) * 6.8 * bpmFactor * energyFactor));
    const mode: MatchMode =
      coachModeRef.current === 'duo'
        ? activeDancerRef.current === 'p1'
          ? 'duo_p1'
          : 'duo_p2'
        : upperBodyRef.current
        ? 'solo_bracos'
        : 'solo_corpo';
    const result: MatchResult = {
      songId: song.id,
      score: s.score,
      stars,
      maxCombo: s.maxCombo,
      perfects: s.perfects,
      supers: s.supers,
      goods: s.goods,
      oks: s.oks,
      misses: s.misses,
      isNewRecord: false,
      calories,
      mode,
      durationSec: dur,
      timeline: [...timelineRef.current],
    };
    setShareStatus(null);
    setFinalResult(result);
    setPhase('results');
    onFinishMatch(result);
    if (room) {
      onReportRoomFinish({
        ...s,
        stars,
      });
    }
  }, [song.id, song.bpm, song.durationSec, onFinishMatch, room, onReportRoomFinish]);

  const startCountdown = useCallback(() => {
    audioRef.current?.unlock();
    // Always start each song with audio active unless user toggles mute during play
    mutedRef.current = false;
    setMuted(false);
    audioRef.current?.setMuted(false);
    const startAt = practiceRangeRef.current?.startSec ?? 0;
    if (localMediaRef.current) {
      localMediaRef.current.muted = false;
      localMediaRef.current.pause();
      localMediaRef.current.currentTime = startAt;
    }
    if (realAudioRef.current) {
      realAudioRef.current.muted = false;
      realAudioRef.current.pause();
      realAudioRef.current.currentTime = startAt;
    }
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        // Unlock YouTube audio permission synchronously inside the user click gesture
        ytPrimingRef.current = true;
        ytPlayerRef.current.unMute();
        ytPlayerRef.current.setVolume?.(100);
        if (startAt > 0) {
          ytPlayerRef.current.seekTo(startAt, true);
        }
        ytPlayerRef.current.playVideo();
      } catch {
        ytPrimingRef.current = false;
      }
    }
    setYtNeedsPlay(false);
    setYtNeedsUnmute(false);
    setWaitingForVideo(Boolean(activeYoutubeIdRef.current || localMediaTypeRef.current === 'video'));
    isVideoPlayingRef.current = !(activeYoutubeIdRef.current || localMediaTypeRef.current === 'video');
    lastMediaElapsedRef.current = startAt;
    scoreStateRef.current = {
      score: 0,
      combo: 0,
      maxCombo: 0,
      perfects: 0,
      supers: 0,
      goods: 0,
      oks: 0,
      misses: 0,
    };
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setCounts({ perfects: 0, supers: 0, goods: 0, oks: 0, misses: 0 });
    setElapsedSec(startAt);
    setCurrentStepIdx(0);
    setFinalResult(null);
    setJudgmentBanner(null);
    setShareStatus(null);
    evaluatedStepRef.current.clear();
    timelineRef.current = [];
    energyAccumRef.current = { sum: 0, count: 0 };
    activeSecondsRef.current = 0;
    lastStepIndexRef.current = -1;
    lastStepEvalKeyRef.current = -1;
    lastStepRef.current = undefined;
    bestMoveScoreRef.current = 0;
    stepTotalFramesRef.current = 0;
    stepPersonFramesRef.current = 0;
    stepActiveFramesRef.current = 0;
    stepScoreSumRef.current = 0;
    stepScoreSamplesRef.current = 0;
    stepMaxWristVelRef.current = 0;
    stepMaxMotionRef.current = 0;
    stepMotionSumRef.current = 0;
    stepMotionCountRef.current = 0;
    prevBodySampleRef.current = null;
    lastBodySpeedRef.current = 0;
    lastPoseMotionScoreRef.current = 0;
    lastPersonSeenAtRef.current = 0;
    lastPresenceRef.current = 'ok';
    setCameraPresence('ok');
    setLiveMatchPct(0);
    liveMatchSmoothedRef.current = 0;
    yeahCountRef.current = 0;
    setYeahCount(0);
    prevBestScoreRef.current = loadStoredData().records[song.id]?.bestScore ?? 0;
    newRecordFiredRef.current = false;
    setNewRecordAlert(false);
    lastSectionNameRef.current = null;
    setSectionFlash(null);
    absentSinceRef.current = null;
    autoPausedRef.current = false;
    returnStableSinceRef.current = null;
    lastSmartCountRef.current = null;
    setSmartPaused(false);
    setSmartResumeCountdown(null);
    pauseAccumMsRef.current = 0;
    pausedAtRef.current = null;
    // Run quick 3s camera auto-calibration when camera tracking is ready
    const canCalibrate =
      trackingModeRef.current !== 'tap' &&
      Boolean(videoRef.current && videoRef.current.readyState >= 2);
    if (canCalibrate) {
      calibStartMsRef.current = performance.now();
      calibLastUiPushRef.current = 0;
      calibFramesRef.current = 0;
      calibVisibleFramesRef.current = 0;
      calibHipFramesRef.current = 0;
      calibShoulderWSumRef.current = 0;
      calibLumSumRef.current = 0;
      calibLumCountRef.current = 0;
      setCalibUi({ progress: 0, secondsLeft: 3, light: 'ok', distance: 'missing', suggestedMode: upperBodyRef.current ? 'bracos' : 'corpo' });
      setCameraPip('medium');
      setPhase('calibrating');
    } else {
      // Minimize camera PiP automatically when dance starts so choreography is the main view!
      setCameraPip('mini');
      setCountdownNum(3);
      setPhase('countdown');
    }
  }, []);

  const finishCalibrationAndStart = useCallback(() => {
    const visFrames = calibVisibleFramesRef.current;
    if (visFrames >= 3) {
      calibratedShoulderWRef.current = calibShoulderWSumRef.current / visFrames;
      const hipRatio = calibHipFramesRef.current / visFrames;
      if (hipRatio < 0.25) {
        setUpperBodyOnly(true);
      } else if (hipRatio >= 0.45) {
        setUpperBodyOnly(false);
      }
    }
    setCameraPip('mini');
    setCountdownNum(3);
    setPhase('countdown');
  }, []);

  const triggerSmartPause = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    pausedAtRef.current = performance.now();
    audioRef.current?.stop();
    localMediaRef.current?.pause();
    realAudioRef.current?.pause();
    try {
      ytPlayerRef.current?.pauseVideo();
    } catch {
      // Ignore
    }
    autoPausedRef.current = true;
    absentSinceRef.current = null;
    returnStableSinceRef.current = null;
    lastSmartCountRef.current = null;
    setSmartPaused(true);
    setSmartResumeCountdown(null);
    setPhase('paused');
  }, []);

  const resumeFromPause = useCallback(() => {
    if (pausedAtRef.current !== null) {
      pauseAccumMsRef.current += performance.now() - pausedAtRef.current;
      pausedAtRef.current = null;
    }
    autoPausedRef.current = false;
    absentSinceRef.current = null;
    returnStableSinceRef.current = null;
    lastSmartCountRef.current = null;
    setSmartPaused(false);
    setSmartResumeCountdown(null);
    setPhase('playing');
    if (localMediaTypeRef.current && localMediaRef.current) {
      localMediaRef.current.play().catch(() => {});
    } else if (activeYoutubeIdRef.current && ytPlayerRef.current) {
      try {
        if (!mutedRef.current) {
          ytPlayerRef.current.unMute();
          ytPlayerRef.current.setVolume?.(100);
        }
        ytPlayerRef.current.playVideo();
      } catch {
        // Ignore
      }
    } else if (preferRealRef.current && realAudioUrlRef.current && realAudioRef.current) {
      realAudioRef.current.play().catch(() => {
        audioRef.current?.startSong(song);
      });
    } else {
      audioRef.current?.startSong(song);
    }
  }, [song]);

  const clearYtRetryTimers = useCallback(() => {
    if (ytRetryTimerRef.current !== null) {
      window.clearTimeout(ytRetryTimerRef.current);
      ytRetryTimerRef.current = null;
    }
    if (ytFallbackTimerRef.current !== null) {
      window.clearTimeout(ytFallbackTimerRef.current);
      ytFallbackTimerRef.current = null;
    }
  }, []);

  const startYouTubePlayback = useCallback(
    (seekSec?: number) => {
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;
      ytPrimingRef.current = false;
      clearYtRetryTimers();
      setYtNeedsPlay(false);
      setYtNeedsUnmute(false);
      try {
        if (mutedRef.current) {
          player.mute();
        } else {
          player.unMute();
          player.setVolume?.(100);
        }
        if (typeof seekSec === 'number' && seekSec >= 0) {
          player.seekTo(seekSec, true);
        }
        player.playVideo();
      } catch {
        setYtNeedsPlay(true);
        return;
      }

      // Retry with audio active (never silently mute the video while buffering)
      ytRetryTimerRef.current = window.setTimeout(() => {
        if (phaseRef.current !== 'playing') return;
        const p = ytPlayerRef.current;
        if (!p) return;
        try {
          const st = p.getPlayerState?.();
          if (st !== 1 && st !== 3) {
            if (!mutedRef.current) {
              p.unMute();
              p.setVolume?.(100);
            }
            p.playVideo();
          }
        } catch {
          // Ignore
        }
      }, 1200);

      // If browser still blocks autoplay with sound, show one-click unlock button
      ytFallbackTimerRef.current = window.setTimeout(() => {
        if (phaseRef.current !== 'playing') return;
        const p = ytPlayerRef.current;
        if (!p) return;
        try {
          const st = p.getPlayerState?.();
          if (st !== 1 && st !== 3) {
            setYtNeedsPlay(true);
          }
        } catch {
          setYtNeedsPlay(true);
        }
      }, 2600);
    },
    [clearYtRetryTimers]
  );

  // Auto-start when room host triggers countdown
  useEffect(() => {
    if (autoStartSignal && phaseRef.current === 'ready') {
      startCountdown();
    }
  }, [autoStartSignal, startCountdown]);

  // Countdown progression (do NOT depend on `muted` so toggling audio never resets countdown)
  useEffect(() => {
    if (phase !== 'countdown') return;
    audioRef.current?.playCountdownBeep(false);
    const t1 = window.setTimeout(() => {
      setCountdownNum(2);
      audioRef.current?.playCountdownBeep(false);
    }, 850);
    const t2 = window.setTimeout(() => {
      setCountdownNum(1);
      audioRef.current?.playCountdownBeep(false);
    }, 1700);
    const t3 = window.setTimeout(() => {
      setCountdownNum(0);
      audioRef.current?.playCountdownBeep(true);
    }, 2550);
    const t4 = window.setTimeout(() => {
      gameStartMsRef.current = performance.now();
      setPhase('playing');
      const startAt = practiceRangeRef.current?.startSec ?? 0;
      if (localMediaTypeRef.current && localMediaRef.current) {
        localMediaRef.current.muted = mutedRef.current;
        localMediaRef.current.play().catch(() => {
          audioRef.current?.startSong(song);
        });
      } else if (activeYoutubeIdRef.current) {
        if (ytPlayerRef.current && ytReadyRef.current) {
          startYouTubePlayback(startAt);
        } else {
          // Player still booting; onReady will immediately call startYouTubePlayback
          setYtNeedsPlay(false);
        }
      } else if (preferRealRef.current && realAudioUrlRef.current && realAudioRef.current) {
        realAudioRef.current.muted = mutedRef.current;
        realAudioRef.current.currentTime = startAt;
        realAudioRef.current.play().catch(() => {
          audioRef.current?.startSong(song);
        });
      } else {
        audioRef.current?.startSong(song);
      }
    }, 3150);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [phase, song, startYouTubePlayback]);

  // Reset manual picker state when changing song & auto-find YouTube video if missing
  useEffect(() => {
    setManualYoutubeId(null);
    setYtInput('');
    setShowYtPicker(false);
    setSyncError(null);
  }, [baseSong.id]);

  useEffect(() => {
    if (activeYoutubeId || localMediaType === 'video') return;
    let alive = true;
    setYtSearching(true);
    findBestYouTubeForSong(baseSong.title, baseSong.artist)
      .then((found) => {
        if (!alive) return;
        if (found?.videoId) {
          setManualYoutubeId(found.videoId);
          setSyncError(null);
        }
      })
      .finally(() => {
        if (alive) setYtSearching(false);
      });
    return () => {
      alive = false;
    };
  }, [baseSong.id, baseSong.title, baseSong.artist, activeYoutubeId, localMediaType]);

  // Keep latest callbacks in refs so the YouTube IFrame Player NEVER tears down mid-song
  finishSongRef.current = finishSong;
  captureYtDurationRef.current = captureYtDuration;
  startYouTubePlaybackRef.current = startYouTubePlayback;
  clearYtRetryTimersRef.current = clearYtRetryTimers;

  // Mount YouTube IFrame Player ONLY when the video ID or media mode actually changes
  useEffect(() => {
    clearYtRetryTimersRef.current();
    ytReadyRef.current = false;
    setYtPlaybackState(-1);
    setYtNeedsPlay(false);
    setYtNeedsUnmute(false);

    if (!activeYoutubeId || localMediaType === 'video') {
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // Ignore teardown issues
      }
      ytPlayerRef.current = null;
      if (ytContainerRef.current) ytContainerRef.current.innerHTML = '';
      return;
    }

    let alive = true;
    loadYouTubeIframeApi().then(() => {
      if (!alive || !ytContainerRef.current || !window.YT?.Player) return;
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // Ignore
      }
      const container = ytContainerRef.current;
      container.innerHTML = '';
      const mount = document.createElement('div');
      mount.style.width = '100%';
      mount.style.height = '100%';
      container.appendChild(mount);

      const player = new window.YT.Player(mount, {
        width: '100%',
        height: '100%',
        videoId: activeYoutubeId,
        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1,
          controls: 1,
          iv_load_policy: 3,
          fs: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            if (!alive) return;
            ytReadyRef.current = true;
            configureYouTubeIframe(ev.target ?? ytPlayerRef.current);
            try {
              ev.target?.setVolume?.(100);
              if (mutedRef.current) ev.target?.mute?.();
              else ev.target?.unMute?.();
            } catch {
              // Ignore
            }
            captureYtDurationRef.current(ev.target?.getDuration?.());
            if (phaseRef.current === 'playing') {
              const startAt = practiceRangeRef.current?.startSec ?? 0;
              startYouTubePlaybackRef.current(startAt);
            }
          },
          onStateChange: (ev) => {
            if (!alive) return;
            setYtPlaybackState(ev.data);
            captureYtDurationRef.current(ev.target?.getDuration?.() ?? ytPlayerRef.current?.getDuration?.());
            if (ev.data === 1) {
              // If we were just priming audio during countdown/calibration, pause cleanly at startAt
              if (ytPrimingRef.current && phaseRef.current !== 'playing') {
                ytPrimingRef.current = false;
                try {
                  const startAt = practiceRangeRef.current?.startSec ?? 0;
                  ev.target?.pauseVideo?.();
                  ev.target?.seekTo?.(startAt, true);
                  if (!mutedRef.current) {
                    ev.target?.unMute?.();
                    ev.target?.setVolume?.(100);
                  }
                } catch {
                  // Ignore
                }
                return;
              }
              ytPrimingRef.current = false;
              clearYtRetryTimersRef.current();
              setYtNeedsPlay(false);
              try {
                if (!mutedRef.current) {
                  ev.target?.unMute?.();
                  ev.target?.setVolume?.(100);
                  setYtNeedsUnmute(Boolean(ev.target?.isMuted?.()));
                } else {
                  setYtNeedsUnmute(false);
                }
              } catch {
                // Ignore
              }
            }
            if (ev.data === 0 && phaseRef.current === 'playing') {
              finishSongRef.current();
            }
          },
          onError: (ev) => {
            if (!alive) return;
            clearYtRetryTimersRef.current();
            setYtNeedsPlay(false);
            setYtNeedsUnmute(false);
            const code = ev?.data;
            if (code === 101 || code === 150) {
              setSyncError('O dono deste vídeo bloqueou reprodução fora do YouTube. Escolha outro vídeo ou cole um link "Just Dance" incorporável.');
            } else if (code === 100) {
              setSyncError('Vídeo não encontrado ou privado no YouTube. Cole outro link.');
            } else {
              setSyncError('Não foi possível reproduzir este vídeo do YouTube. Cole outro link abaixo.');
            }
            setShowYtPicker(true);
          },
        },
      });
      ytPlayerRef.current = player;
      configureYouTubeIframe(player);
    });

    return () => {
      alive = false;
      clearYtRetryTimersRef.current();
      ytReadyRef.current = false;
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // Ignore
      }
      ytPlayerRef.current = null;
      if (ytContainerRef.current) ytContainerRef.current.innerHTML = '';
    };
  }, [activeYoutubeId, localMediaType]);

  const handleApplyYoutubeUrl = useCallback(async () => {
    const id = extractYouTubeIdClient(ytInput);
    if (!id) {
      setSyncError('Link inválido. Cole uma URL do YouTube (ex.: youtube.com/watch?v=...) ou o ID de 11 caracteres.');
      return;
    }
    setSyncError(null);
    setManualYoutubeId(id);
    setShowYtPicker(false);
    setYtInput('');

    const meta = await resolveYouTubeOEmbedClient(`https://www.youtube.com/watch?v=${id}`);
    const baseRecord: AiChoreoRecord = localAiChoreoRef.current
      ? {
          ...localAiChoreoRef.current,
          youtubeVideoId: id,
          youtubeTitle: meta?.title ?? localAiChoreoRef.current.youtubeTitle ?? baseSong.title,
          youtubeAuthor: meta?.author ?? localAiChoreoRef.current.youtubeAuthor ?? baseSong.artist,
          youtubeThumbnail: meta?.thumbnailUrl ?? localAiChoreoRef.current.youtubeThumbnail,
        }
      : {
          youtubeVideoId: id,
          youtubeTitle: meta?.title ?? `${baseSong.title} - ${baseSong.artist}`,
          youtubeAuthor: meta?.author ?? baseSong.artist,
          youtubeThumbnail: meta?.thumbnailUrl ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          durationSec: baseSong.durationSec,
          videoAnalyzed: false,
          source: 'ai_text',
          bpm: baseSong.bpm,
          style: baseSong.genre,
          difficulty: baseSong.difficulty,
          coachSummary: 'Vídeo do YouTube vinculado pelo usuário.',
          signatureMoves: [],
          steps: baseSong.steps,
          generatedAt: Date.now(),
        };
    localAiChoreoRef.current = baseRecord;
    setLocalAiChoreo(baseRecord);
    onSaveAiChoreoRef.current?.(baseSong.id, baseRecord);
  }, [ytInput, baseSong]);

  const handleSyncYouTubeAi = useCallback(
    async (switchToVideo = false) => {
      setSyncingAi(true);
      setSyncError(null);
      setSyncProgress(8);
      setSyncStageLabel('Verificando cache local...');
      setSyncMappedSteps(undefined);
      setSyncTotalSteps(undefined);
      setSyncFromCache(false);
      try {
        let videoId = activeYoutubeIdRef.current ?? undefined;
        let videoTitle = localAiChoreo?.youtubeTitle ?? `${baseSong.title} - ${baseSong.artist}`;
        let videoAuthor = localAiChoreo?.youtubeAuthor ?? baseSong.artist;
        let thumbnailUrl = localAiChoreo?.youtubeThumbnail;

        if (!videoId) {
          setSyncStageLabel('Buscando vídeo no YouTube...');
          setSyncProgress(14);
          const found = await findBestYouTubeForSong(baseSong.title, baseSong.artist);
          if (found) {
            videoId = found.videoId;
            videoTitle = found.title;
            videoAuthor = found.author;
            thumbnailUrl = found.thumbnailUrl;
          }
        }

        const realDuration = ytDurationRef.current ?? baseSong.durationSec;
        const aiRes = await generateAiChoreo({
          videoId,
          title: videoTitle,
          author: videoAuthor,
          durationSec: realDuration,
          thumbnailUrl,
          onProgress: (info) => {
            setSyncProgress(info.pct);
            setSyncStageLabel(info.label);
            setSyncMappedSteps(info.mappedSteps);
            setSyncTotalSteps(info.totalSteps);
            setSyncFromCache(Boolean(info.fromCache));
          },
        });

        if (!aiRes.ok) {
          setSyncError(aiRes.message);
          return;
        }

        const syncedDuration = ytDurationRef.current ?? realDuration;
        const record: AiChoreoRecord = {
          ...aiRes.record,
          durationSec: syncedDuration >= 10 ? Math.min(900, Math.round(syncedDuration)) : undefined,
        };
        setLocalAiChoreo(record);
        onSaveAiChoreo?.(baseSong.id, record);
        if (switchToVideo && record.youtubeVideoId) {
          setManualYoutubeId(record.youtubeVideoId);
          setShowYtPicker(false);
        }
        await new Promise((r) => window.setTimeout(r, aiRes.fromCache ? 480 : 280));
      } finally {
        setSyncingAi(false);
        setSyncProgress(0);
        setSyncFromCache(false);
        setSyncMappedSteps(undefined);
        setSyncTotalSteps(undefined);
      }
    },
    [baseSong, localAiChoreo, onSaveAiChoreo]
  );

  // Auto-upgrade legacy v1 AI choreographies that lack real customPose keyframes once per song
  useEffect(() => {
    if (phase !== 'ready' || syncingAi || localMediaName) return;
    const ai = localAiChoreoRef.current;
    if (!ai || !ai.youtubeVideoId || ai.source === 'mp4_skeleton') return;
    const hasCustomPoses = ai.steps.some((st) => Boolean(st.customPose?.start && st.customPose?.end));
    if (hasCustomPoses) return;
    if (autoUpgradedRef.current.has(baseSong.id)) return;
    autoUpgradedRef.current.add(baseSong.id);
    handleSyncYouTubeAi(false);
  }, [baseSong.id, phase, syncingAi, localMediaName, handleSyncYouTubeAi]);

  // Main render + tracking loop
  useEffect(() => {
    let rafId = 0;
    if (!brightnessCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 18;
      brightnessCanvasRef.current = c;
    }

    const loop = (now: number) => {
      const video = videoRef.current;
      const canvas = overlayCanvasRef.current;
      const currentPhase = phaseRef.current;
      const mode = trackingModeRef.current;

      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const targetW = Math.max(1, Math.round(rect.width));
        const targetH = Math.max(1, Math.round(rect.height));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
      }

      let activeStep: ChoreographyStep | undefined;
      let stepIdx = 0;
      let scoringActive = false;
      if (currentPhase === 'playing') {
        const rate = slowMoRef.current ? 0.75 : 1;
        const loopRange = practiceRangeRef.current;
        const baseStartSec = loopRange?.startSec ?? 0;

        let ytState: number | undefined;
        let mediaActive = true;
        let elapsed = lastMediaElapsedRef.current;

        if (localMediaTypeRef.current === 'video' && localMediaRef.current) {
          const vid = localMediaRef.current;
          mediaActive = !vid.paused && !vid.ended && vid.readyState >= 2;
          if (mediaActive) {
            if (vid.playbackRate !== rate) vid.playbackRate = rate;
            elapsed = vid.currentTime;
            lastMediaElapsedRef.current = elapsed;
          }
        } else if (activeYoutubeIdRef.current) {
          mediaActive = false;
          if (ytPlayerRef.current && ytReadyRef.current) {
            try {
              captureYtDuration(ytPlayerRef.current.getDuration?.());
              ytState = ytPlayerRef.current.getPlayerState?.();
              if (ytState === 1) {
                mediaActive = true;
                elapsed = ytPlayerRef.current.getCurrentTime?.() ?? lastMediaElapsedRef.current;
                lastMediaElapsedRef.current = elapsed;
              } else if (ytState === 2) {
                elapsed = ytPlayerRef.current.getCurrentTime?.() ?? lastMediaElapsedRef.current;
                lastMediaElapsedRef.current = elapsed;
              }
            } catch {
              mediaActive = false;
            }
          }
        } else {
          elapsed = Math.max(
            baseStartSec,
            baseStartSec + ((now - gameStartMsRef.current - pauseAccumMsRef.current) / 1000) * rate
          );
          lastMediaElapsedRef.current = elapsed;
        }

        if (isVideoPlayingRef.current !== mediaActive) {
          isVideoPlayingRef.current = mediaActive;
          setWaitingForVideo(!mediaActive);
        }

        if (!mediaActive) {
          // Hold game clock, presence timers, and step evaluation until video starts playing
          gameStartMsRef.current = now - pauseAccumMsRef.current;
          absentSinceRef.current = null;
          activeStep = song.steps[lastStepIndexRef.current >= 0 ? lastStepIndexRef.current : 0];
        } else {
          scoringActive = true;
          if (realAudioRef.current && !realAudioRef.current.paused && realAudioRef.current.playbackRate !== rate) {
            realAudioRef.current.playbackRate = rate;
          }

          // A-B Loop Practice Mode: wrap cleanly inside [startSec, endSec]
          if (loopRange && elapsed >= loopRange.endSec) {
            elapsed = loopRange.startSec;
            lastMediaElapsedRef.current = elapsed;
            gameStartMsRef.current = now;
            pauseAccumMsRef.current = 0;
            evaluatedStepRef.current.clear();
            if (localMediaRef.current) localMediaRef.current.currentTime = loopRange.startSec;
            if (realAudioRef.current) realAudioRef.current.currentTime = loopRange.startSec;
            if (ytPlayerRef.current) {
              try {
                ytPlayerRef.current.seekTo(loopRange.startSec, true);
              } catch {
                // Ignore seek error
              }
            }
          }

          const syncedElapsed = Math.max(0, elapsed + syncOffsetRef.current / 1000);
          // Throttle elapsed UI updates to ~4Hz so React never starves the YouTube decoder
          if (now - lastElapsedPushRef.current >= 250) {
            lastElapsedPushRef.current = now;
            setElapsedSec(syncedElapsed);
          }
          if (!loopRange) {
            activeSecondsRef.current = Math.max(activeSecondsRef.current, elapsed);
          }

          const drivenByYouTube =
            Boolean(activeYoutubeIdRef.current) &&
            (ytState === 1 || ytState === 2 || ytState === 3);

          if (!loopRange && !drivenByYouTube && elapsed >= effectiveDuration) {
            finishSong();
            return;
          }

          const totalSteps = song.steps.length;
          const cycleSec = getChoreoCycleDuration(song.steps);
          const cycleIdx = Math.floor(syncedElapsed / cycleSec);
          const loopedTime = syncedElapsed % cycleSec;

          if (totalSteps > 0) {
            const wrappedIdx = song.steps.findIndex(
              (st) => loopedTime >= st.timeSec && loopedTime < st.timeSec + st.durationSec
            );
            if (wrappedIdx >= 0) {
              stepIdx = wrappedIdx;
              activeStep = song.steps[wrappedIdx];
            } else {
              const fallbackIdx = song.steps.findIndex((st) => loopedTime < st.timeSec + st.durationSec);
              stepIdx = fallbackIdx >= 0 ? fallbackIdx : totalSteps - 1;
              activeStep = song.steps[stepIdx];
            }
            if (stepIdx !== lastStepIndexRef.current) {
              setCurrentStepIdx(stepIdx);
            }
          }

          const evalKey = cycleIdx * 1000 + stepIdx;
          if (lastStepEvalKeyRef.current >= 0 && lastStepEvalKeyRef.current !== evalKey) {
            const prevKey = lastStepEvalKeyRef.current;
            if (!evaluatedStepRef.current.has(prevKey)) {
              evaluatedStepRef.current.add(prevKey);
              const prevStep = lastStepRef.current;
              if (mode !== 'tap') {
                const totalFrames = stepTotalFramesRef.current;
                if (totalFrames >= 6) {
                  const personRatio = stepPersonFramesRef.current / Math.max(1, totalFrames);
                  const activeRatio = stepActiveFramesRef.current / Math.max(1, totalFrames);
                  const avgActiveScore =
                    stepScoreSamplesRef.current > 0
                      ? stepScoreSumRef.current / stepScoreSamplesRef.current
                      : 0;
                  const avgOverStep = stepScoreSumRef.current / Math.max(1, totalFrames);
                  // Sustained dancing score across the entire step — single twitches can never score!
                  const sustainedScore = Math.max(
                    0,
                    Math.min(1, avgActiveScore * 0.55 + avgOverStep * 0.45)
                  );
                  const stepPct = Math.round(sustainedScore * 100);

                  const personPresent =
                    mode === 'mediapipe'
                      ? personRatio >= 0.35 && stepPersonFramesRef.current >= 4
                      : !lowLightRef.current && stepPersonFramesRef.current >= 4;
                  const actuallyDancing =
                    stepActiveFramesRef.current >= 3 && activeRatio >= 0.25;

                  if (!personPresent) {
                    applyJudgment('X', prevStep, 'Apareça na câmera para pontuar', 0);
                  } else if (!actuallyDancing) {
                    applyJudgment('X', prevStep, 'Dance para pontuar', stepPct);
                  } else {
                    const judgment: Judgment =
                      sustainedScore >= 0.72
                        ? 'PERFECT'
                        : sustainedScore >= 0.54
                        ? 'SUPER'
                        : sustainedScore >= 0.36
                        ? 'GOOD'
                        : sustainedScore >= 0.22
                        ? 'OK'
                        : 'X';
                    const hint = judgment === 'X' ? 'Mexa-se mais para pontuar' : undefined;
                    applyJudgment(judgment, prevStep, hint, stepPct);
                  }
                }
              }
              bestMoveScoreRef.current = 0;
              stepTotalFramesRef.current = 0;
              stepPersonFramesRef.current = 0;
              stepActiveFramesRef.current = 0;
              stepScoreSumRef.current = 0;
              stepScoreSamplesRef.current = 0;
              stepMaxWristVelRef.current = 0;
              stepMaxMotionRef.current = 0;
              stepMotionSumRef.current = 0;
              stepMotionCountRef.current = 0;
            }
          }
          lastStepIndexRef.current = stepIdx;
          lastStepEvalKeyRef.current = evalKey;
          lastStepRef.current = activeStep;
        }
      }

      // Camera detection & skeleton draw inside PiP canvas
      if (video && canvas && video.readyState >= 2 && mode !== 'tap') {
        // Low-light check every ~1.2s
        if (now - lastLightCheckRef.current > 1200 && brightnessCanvasRef.current) {
          lastLightCheckRef.current = now;
          const bCtx = brightnessCanvasRef.current.getContext('2d', { willReadFrequently: true });
          if (bCtx) {
            bCtx.drawImage(video, 0, 0, 24, 18);
            const data = bCtx.getImageData(0, 0, 24, 18).data;
            let lumSum = 0;
            for (let i = 0; i < data.length; i += 4) {
              lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            }
            setLowLight(lumSum / (24 * 18) < 48);
          }
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          const motion = motionDetectorRef.current?.sample(video) ?? { total: 0, upper: 0, left: 0, right: 0 };
          liveEnergyRef.current = liveEnergyRef.current * 0.7 + motion.total * 0.3;
          if (scoringActive) {
            energyAccumRef.current.sum += liveEnergyRef.current;
            energyAccumRef.current.count += 1;
          }

          if (mode === 'mediapipe' && landmarkerRef.current) {
            // Cap pose inference to ~20fps so YouTube video decoding stays smooth without buffering
            let didFreshDetect = false;
            if (video.currentTime !== lastVideoTimeRef.current && now - lastDetectAtRef.current >= 50) {
              lastVideoTimeRef.current = video.currentTime;
              lastDetectAtRef.current = now;
              didFreshDetect = true;
              try {
                const res = landmarkerRef.current.detectForVideo(video, now);
                lastLandmarksRef.current = res.landmarks[0] ?? null;
              } catch {
                lastLandmarksRef.current = null;
              }
            }

            if (scoringActive && didFreshDetect) {
              stepTotalFramesRef.current += 1;
            }

            const lm = lastLandmarksRef.current;
            const visible = Boolean(lm && isPersonVisibleOnCamera(lm, upperBodyRef.current));

            if (lm && visible) {
              const fStatus = getFramingStatus(lm, upperBodyRef.current);
              if (lastFramingStatusRef.current !== fStatus) {
                lastFramingStatusRef.current = fStatus;
                setFramingStatus(fStatus);
              }
              const nextInFrame = fStatus === 'perfect';
              if (lastBodyInFrameRef.current !== nextInFrame) {
                lastBodyInFrameRef.current = nextInFrame;
                setBodyInFrame(nextInFrame);
              }
              lastPersonSeenAtRef.current = now;

              const lw = lm[15];
              const rw = lm[16];
              const le = lm[13];
              const re = lm[14];
              const ls = lm[11];
              const rs = lm[12];
              const lh = lm[23];
              const rh = lm[24];
              const la = lm[27];
              const ra = lm[28];

              let wristVel = 0;
              if (lw && rw) {
                const mirrored = facingMode === 'user';
                const lx = mirrored ? (1 - lw.x) * canvas.width : lw.x * canvas.width;
                const ly = lw.y * canvas.height;
                const rx = mirrored ? (1 - rw.x) * canvas.width : rw.x * canvas.width;
                const ry = rw.y * canvas.height;

                if (didFreshDetect) {
                  if (prevWristsRef.current) {
                    wristVel =
                      Math.hypot(lw.x - prevWristsRef.current.lx, lw.y - prevWristsRef.current.ly) +
                      Math.hypot(rw.x - prevWristsRef.current.rx, rw.y - prevWristsRef.current.ry);
                  }
                  prevWristsRef.current = { lx: lw.x, ly: lw.y, rx: rw.x, ry: rw.y };

                  // Frame-rate independent, scale-normalized body velocity (in shoulder-widths/sec)
                  if (ls && rs) {
                    const shoulderW = Math.max(0.08, Math.hypot(ls.x - rs.x, ls.y - rs.y));
                    const shCenter: [number, number] = [(ls.x + rs.x) / 2, (ls.y + rs.y) / 2];
                    const hipCenter: [number, number] | null =
                      lh && rh && (lh.visibility ?? 0) >= 0.3 && (rh.visibility ?? 0) >= 0.3
                        ? [(lh.x + rh.x) / 2, (lh.y + rh.y) / 2]
                        : null;
                    const curSample = {
                      t: now,
                      lw: [lw.x, lw.y] as [number, number],
                      rw: [rw.x, rw.y] as [number, number],
                      le: le && (le.visibility ?? 0) >= 0.35 ? ([le.x, le.y] as [number, number]) : null,
                      re: re && (re.visibility ?? 0) >= 0.35 ? ([re.x, re.y] as [number, number]) : null,
                      shCenter,
                      hipCenter,
                      la: la && (la.visibility ?? 0) >= 0.3 ? ([la.x, la.y] as [number, number]) : null,
                      ra: ra && (ra.visibility ?? 0) >= 0.3 ? ([ra.x, ra.y] as [number, number]) : null,
                    };
                    const prev = prevBodySampleRef.current;
                    if (prev) {
                      const dt = Math.max(0.03, Math.min(0.25, (now - prev.t) / 1000));
                      let wSum = 0;
                      let wTotal = 0;
                      const addJoint = (
                        cur: [number, number] | null,
                        prv: [number, number] | null,
                        weight: number
                      ) => {
                        if (!cur || !prv) return;
                        const speed = Math.hypot(cur[0] - prv[0], cur[1] - prv[1]) / shoulderW / dt;
                        // Cap absurd tracking jumps so a single glitch frame never inflates score
                        wSum += Math.min(8, speed) * weight;
                        wTotal += weight;
                      };
                      const upperOnly = upperBodyRef.current;
                      addJoint(curSample.lw, prev.lw, upperOnly ? 1.0 : 0.9);
                      addJoint(curSample.rw, prev.rw, upperOnly ? 1.0 : 0.9);
                      addJoint(curSample.le, prev.le, upperOnly ? 0.6 : 0.55);
                      addJoint(curSample.re, prev.re, upperOnly ? 0.6 : 0.55);
                      addJoint(curSample.shCenter, prev.shCenter, 0.35);
                      if (!upperOnly) {
                        addJoint(curSample.hipCenter, prev.hipCenter, 0.55);
                        addJoint(curSample.la, prev.la, 0.4);
                        addJoint(curSample.ra, prev.ra, 0.4);
                      }
                      const rawSpeed = wTotal > 0 ? wSum / wTotal : 0;
                      lastBodySpeedRef.current = lastBodySpeedRef.current * 0.35 + rawSpeed * 0.65;
                    }
                    prevBodySampleRef.current = curSample;
                  }
                }

                leftTrailRef.current.push({ x: lx, y: ly, alpha: 1 });
                rightTrailRef.current.push({ x: rx, y: ry, alpha: 1 });
                if (leftTrailRef.current.length > 8) leftTrailRef.current.shift();
                if (rightTrailRef.current.length > 8) rightTrailRef.current.shift();
              }

              leftTrailRef.current.forEach((p) => (p.alpha *= 0.82));
              rightTrailRef.current.forEach((p) => (p.alpha *= 0.82));

              const skeletonColor = activeStep?.isGold ? '#F5B700' : song.accentColor;
              drawKinectSkeleton(
                ctx,
                lm,
                canvas.width,
                canvas.height,
                skeletonColor,
                leftTrailRef.current,
                rightTrailRef.current,
                facingMode === 'user'
              );

              if (scoringActive && activeStep) {
                absentSinceRef.current = null;

                if (didFreshDetect) {
                  const upperOnly = upperBodyRef.current;
                  const deadzone = upperOnly ? 0.55 : 0.65;
                  const activeSpeed = Math.max(0, lastBodySpeedRef.current - deadzone);
                  const bodyMoveScore = Math.max(
                    0,
                    Math.min(1, activeSpeed / (upperOnly ? 2.4 : 2.6))
                  );
                  const pixelMoveScore = Math.max(0, Math.min(1, (motion.total - 0.065) / 0.28));
                  const movementScore = Math.max(
                    bodyMoveScore,
                    bodyMoveScore * 0.8 + pixelMoveScore * 0.25
                  );
                  lastPoseMotionScoreRef.current = movementScore;

                  stepPersonFramesRef.current += 1;
                  stepMaxWristVelRef.current = Math.max(stepMaxWristVelRef.current, wristVel);
                  stepMaxMotionRef.current = Math.max(stepMaxMotionRef.current, movementScore);
                  stepMotionSumRef.current += movementScore;
                  stepMotionCountRef.current += 1;

                  const isDancingNow = movementScore >= 0.1;
                  const nextPresence: 'ok' | 'not_dancing' = isDancingNow ? 'ok' : 'not_dancing';
                  if (lastPresenceRef.current !== nextPresence) {
                    lastPresenceRef.current = nextPresence;
                    setCameraPresence(nextPresence);
                  }

                  if (isDancingNow) {
                    const poseScore = evaluatePoseMove(activeStep.move, lm, movementScore * 0.3);
                    const beatDur = (60 / Math.max(60, song.bpm)) * 2;
                    const phaseT =
                      ((lastStepIndexRef.current >= 0 ? lastStepIndexRef.current : 0) * 0.17 +
                        (now * 0.001) / beatDur) %
                      1;
                    const refLm = syntheticPoseToLandmarks(resolveStepPose(activeStep, phaseT));
                    const sim = comparePoseLandmarks(refLm, lm, facingMode === 'user', {
                      upperBodyOnly: upperOnly,
                    });
                    const simScore = sim.overallPct / 100;
                    const hasRealCustomPose = Boolean(
                      activeStep.customPose?.start && activeStep.customPose?.end
                    );
                    // On real AI/MP4-extracted choreography, blend movement + pose match.
                    // On generic YouTube steps, drive score primarily by real dancing movement.
                    const frameScore = hasRealCustomPose
                      ? Math.max(0, Math.min(1, movementScore * 0.55 + simScore * 0.45))
                      : Math.max(
                          0,
                          Math.min(1, movementScore * 0.8 + Math.max(poseScore, simScore) * 0.2)
                        );
                    stepActiveFramesRef.current += 1;
                    stepScoreSumRef.current += frameScore;
                    stepScoreSamplesRef.current += 1;
                    liveMatchSmoothedRef.current =
                      liveMatchSmoothedRef.current * 0.65 + frameScore * 100 * 0.35;
                  } else {
                    // Rapidly drop HUD % to 0 when the user stops moving
                    liveMatchSmoothedRef.current =
                      liveMatchSmoothedRef.current < 3 ? 0 : liveMatchSmoothedRef.current * 0.65;
                  }
                }

                if (now - lastMatchPushRef.current > 150) {
                  lastMatchPushRef.current = now;
                  setLiveMatchPct(Math.round(liveMatchSmoothedRef.current));
                }
              } else if (currentPhase === 'calibrating') {
                const ls = lm[11];
                const rs = lm[12];
                const lh = lm[23];
                const rh = lm[24];
                const shoulderW = ls && rs ? Math.hypot(ls.x - rs.x, ls.y - rs.y) : 0;
                const hipsVisible = Boolean(lh && rh && (lh.visibility ?? 0) >= 0.45 && (rh.visibility ?? 0) >= 0.45);
                calibVisibleFramesRef.current += 1;
                calibShoulderWSumRef.current += shoulderW;
                if (hipsVisible) calibHipFramesRef.current += 1;
              } else if (currentPhase === 'paused' && autoPausedRef.current) {
                if (returnStableSinceRef.current === null) {
                  returnStableSinceRef.current = now;
                }
                const backMs = now - returnStableSinceRef.current;
                if (backMs >= 600) {
                  const left = Math.ceil(Math.max(0, 3600 - backMs) / 1000);
                  if (left <= 0) {
                    resumeFromPause();
                  } else if (lastSmartCountRef.current !== left) {
                    lastSmartCountRef.current = left;
                    setSmartResumeCountdown(left);
                  }
                }
              }
            } else {
              prevWristsRef.current = null;
              prevBodySampleRef.current = null;
              lastBodySpeedRef.current = 0;
              lastPoseMotionScoreRef.current = 0;
              if (lastFramingStatusRef.current !== 'missing') {
                lastFramingStatusRef.current = 'missing';
                setFramingStatus('missing');
              }
              if (lastBodyInFrameRef.current !== false) {
                lastBodyInFrameRef.current = false;
                setBodyInFrame(false);
              }
              if (scoringActive) {
                liveMatchSmoothedRef.current *= 0.7;
                if (lastPresenceRef.current !== 'no_person') {
                  lastPresenceRef.current = 'no_person';
                  setCameraPresence('no_person');
                }
                if (now - lastMatchPushRef.current > 150) {
                  lastMatchPushRef.current = now;
                  setLiveMatchPct(0);
                }
                if (absentSinceRef.current === null) {
                  absentSinceRef.current = now;
                } else if (now - absentSinceRef.current >= 3500) {
                  triggerSmartPause();
                }
              } else if (currentPhase === 'paused' && autoPausedRef.current) {
                returnStableSinceRef.current = null;
                if (lastSmartCountRef.current !== null) {
                  lastSmartCountRef.current = null;
                  setSmartResumeCountdown(null);
                }
              }
            }

            if (currentPhase === 'calibrating') {
              calibFramesRef.current += 1;
              const elapsedCalib = now - calibStartMsRef.current;
              const progress = Math.min(100, (elapsedCalib / 3000) * 100);
              const secondsLeft = Math.max(1, Math.ceil((3000 - elapsedCalib) / 1000));
              if (now - calibLastUiPushRef.current > 120) {
                calibLastUiPushRef.current = now;
                const vis = calibVisibleFramesRef.current;
                const avgW = vis > 0 ? calibShoulderWSumRef.current / vis : 0;
                const hipRatio = vis > 0 ? calibHipFramesRef.current / vis : 0;
                const distance: 'ideal' | 'close' | 'far' | 'missing' =
                  vis === 0 ? 'missing' : avgW > 0.36 ? 'close' : avgW < 0.11 ? 'far' : 'ideal';
                setCalibUi({
                  progress,
                  secondsLeft,
                  light: lowLightRef.current ? 'low' : 'ok',
                  distance,
                  suggestedMode: vis > 0 && hipRatio < 0.25 ? 'bracos' : 'corpo',
                });
              }
              if (elapsedCalib >= 3000) {
                finishCalibrationAndStart();
              }
            }
          } else if (mode === 'motion') {
            const hasActiveMotion = !lowLightRef.current && motion.total >= 0.085;
            if (lastBodyInFrameRef.current !== hasActiveMotion) {
              lastBodyInFrameRef.current = hasActiveMotion;
              setBodyInFrame(hasActiveMotion);
            }
            const ringR = Math.min(canvas.width, canvas.height) * (0.22 + liveEnergyRef.current * 0.14);
            ctx.beginPath();
            ctx.arc(canvas.width / 2, canvas.height / 2, ringR, 0, Math.PI * 2);
            ctx.strokeStyle = song.accentColor;
            ctx.globalAlpha = 0.25 + liveEnergyRef.current * 0.6;
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.globalAlpha = 1;

            if (currentPhase === 'calibrating') {
              calibFramesRef.current += 1;
              const elapsedCalib = now - calibStartMsRef.current;
              const progress = Math.min(100, (elapsedCalib / 3000) * 100);
              const secondsLeft = Math.max(1, Math.ceil((3000 - elapsedCalib) / 1000));
              if (now - calibLastUiPushRef.current > 120) {
                calibLastUiPushRef.current = now;
                setCalibUi({
                  progress,
                  secondsLeft,
                  light: lowLightRef.current ? 'low' : 'ok',
                  distance: hasActiveMotion ? 'ideal' : 'missing',
                  suggestedMode: upperBodyRef.current ? 'bracos' : 'corpo',
                });
              }
              if (elapsedCalib >= 3000) {
                finishCalibrationAndStart();
              }
            } else if (scoringActive && activeStep) {
              stepTotalFramesRef.current += 1;
              stepMaxMotionRef.current = Math.max(stepMaxMotionRef.current, motion.total);
              stepMotionSumRef.current += motion.total;
              stepMotionCountRef.current += 1;

              if (hasActiveMotion) {
                absentSinceRef.current = null;
                stepPersonFramesRef.current += 1;
                if (lastPresenceRef.current !== 'ok') {
                  lastPresenceRef.current = 'ok';
                  setCameraPresence('ok');
                }
                const m = activeStep.move;
                const zoneRaw =
                  m === 'side_step_left' || m === 'ymca_c'
                    ? motion.left * 0.75 + motion.total * 0.45
                    : m === 'side_step_right' || m === 'assim_heart'
                    ? motion.right * 0.75 + motion.total * 0.45
                    : m === 'hands_up_jump' ||
                      m === 'double_wave' ||
                      m === 'clap_high' ||
                      m === 'nossa_hands' ||
                      m === 'ymca_y' ||
                      m === 'ymca_a' ||
                      m === 'star_jump'
                    ? motion.upper * 0.75 + motion.total * 0.45
                    : motion.total * 1.15;
                const frameScore = Math.max(0, Math.min(1, (zoneRaw - 0.085) / 0.28));
                if (frameScore >= 0.1) {
                  stepActiveFramesRef.current += 1;
                  stepScoreSumRef.current += frameScore;
                  stepScoreSamplesRef.current += 1;
                }
                liveMatchSmoothedRef.current =
                  liveMatchSmoothedRef.current * 0.72 + frameScore * 100 * 0.28;
              } else {
                liveMatchSmoothedRef.current =
                  liveMatchSmoothedRef.current < 3 ? 0 : liveMatchSmoothedRef.current * 0.75;
                if (lastPresenceRef.current !== 'not_dancing') {
                  lastPresenceRef.current = 'not_dancing';
                  setCameraPresence('not_dancing');
                }
                if (absentSinceRef.current === null) {
                  absentSinceRef.current = now;
                } else if (now - absentSinceRef.current >= 5500) {
                  triggerSmartPause();
                }
              }

              if (now - lastMatchPushRef.current > 150) {
                lastMatchPushRef.current = now;
                setLiveMatchPct(Math.round(liveMatchSmoothedRef.current));
              }
            } else if (currentPhase === 'paused' && autoPausedRef.current) {
              if (hasActiveMotion) {
                if (returnStableSinceRef.current === null) {
                  returnStableSinceRef.current = now;
                }
                const backMs = now - returnStableSinceRef.current;
                const left = Math.ceil(Math.max(0, 3000 - backMs) / 1000);
                if (left <= 0) {
                  resumeFromPause();
                } else if (lastSmartCountRef.current !== left) {
                  lastSmartCountRef.current = left;
                  setSmartResumeCountdown(left);
                }
              } else {
                returnStableSinceRef.current = null;
                if (lastSmartCountRef.current !== null) {
                  lastSmartCountRef.current = null;
                  setSmartResumeCountdown(null);
                }
              }
            }
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [song, facingMode, effectiveDuration, applyJudgment, finishSong, captureYtDuration, finishCalibrationAndStart, triggerSmartPause, resumeFromPause]);

  const handleTogglePause = () => {
    if (phase === 'playing') {
      pausedAtRef.current = performance.now();
      autoPausedRef.current = false;
      absentSinceRef.current = null;
      returnStableSinceRef.current = null;
      setSmartPaused(false);
      setSmartResumeCountdown(null);
      audioRef.current?.stop();
      localMediaRef.current?.pause();
      realAudioRef.current?.pause();
      try {
        ytPlayerRef.current?.pauseVideo();
      } catch {
        // Ignore
      }
      setPhase('paused');
    } else if (phase === 'paused') {
      resumeFromPause();
    }
  };

  const handleUnlockYouTubeWithSound = () => {
    setMuted(false);
    setYtNeedsPlay(false);
    setYtNeedsUnmute(false);
    clearYtRetryTimers();
    audioRef.current?.unlock();
    audioRef.current?.setMuted(false);
    if (localMediaRef.current) {
      localMediaRef.current.muted = false;
      localMediaRef.current.play().catch(() => {});
    }
    if (realAudioRef.current) {
      realAudioRef.current.muted = false;
      realAudioRef.current.play().catch(() => {});
    }
    try {
      ytPlayerRef.current?.unMute();
      ytPlayerRef.current?.setVolume?.(100);
      ytPlayerRef.current?.playVideo();
    } catch {
      // Ignore
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (!next) {
      setYtNeedsUnmute(false);
    }
    audioRef.current?.setMuted(next);
    if (localMediaRef.current) {
      localMediaRef.current.muted = next;
    }
    if (realAudioRef.current) {
      realAudioRef.current.muted = next;
    }
    try {
      if (next) ytPlayerRef.current?.mute();
      else {
        ytPlayerRef.current?.unMute();
        ytPlayerRef.current?.setVolume?.(100);
      }
    } catch {
      // Ignore
    }
  };

  const handleTapMove = () => {
    if (phase !== 'playing' || !isVideoPlayingRef.current) return;
    const step = song.steps[currentStepIdx];
    if (!step) return;
    const cycleSec = getChoreoCycleDuration(song.steps);
    const cycleIdx = Math.floor(elapsedSec / cycleSec);
    const loopedTime = elapsedSec % cycleSec;
    const evalKey = cycleIdx * 1000 + currentStepIdx;
    if (evaluatedStepRef.current.has(evalKey)) return;
    evaluatedStepRef.current.add(evalKey);
    const offset = Math.abs(loopedTime - (step.timeSec + step.durationSec * 0.45));
    const ratio = offset / step.durationSec;
    const judgment: Judgment =
      ratio < 0.28 ? 'PERFECT' : ratio < 0.45 ? 'SUPER' : ratio < 0.65 ? 'GOOD' : 'OK';
    if (navigator.vibrate) navigator.vibrate(25);
    applyJudgment(judgment, step);
  };

  const cycleCameraPip = () => {
    setCameraPip((prev) =>
      prev === 'mini' ? 'medium' : prev === 'medium' ? 'full' : prev === 'full' ? 'hidden' : 'mini'
    );
  };

  const currentStep = song.steps[currentStepIdx] ?? song.steps[0];
  const nextStep = song.steps[currentStepIdx + 1];
  const currentMove = MOVE_DEFINITIONS[currentStep?.move ?? 'step_touch_clap'];
  const currentStepLabel = currentStep?.label || currentMove.label;
  const currentStepTip = currentStep?.tip || currentMove.tip;
  const nextStepLabel = nextStep ? nextStep.label || MOVE_DEFINITIONS[nextStep.move].shortLabel : undefined;
  const beatIndex = Math.floor(elapsedSec * (Math.max(60, song.bpm) / 60)) % 4;
  const progressPct = Math.min(100, (elapsedSec / Math.max(1, effectiveDuration)) * 100);
  const scoreBarPct = Math.min(100, (score / 12000) * 100);
  const stars = calculateStars(score);
  const sortedRoomPlayers = room ? [...room.players].sort((a, b) => b.score - a.score) : [];

  // Mini camera sits neatly at top-right like Just Dance Kinect camera preview — clear of coach, lyrics & conveyor!
  const pipClass =
    cameraPip === 'full'
      ? 'inset-0 rounded-none border-0 z-10'
      : cameraPip === 'medium'
      ? 'top-3 right-3 sm:top-4 sm:right-4 w-36 sm:w-48 aspect-[4/3] rounded-2xl border-2 z-20'
      : cameraPip === 'hidden'
      ? 'opacity-0 pointer-events-none w-1 h-1 top-0 right-0'
      : 'top-3 right-3 sm:top-4 sm:right-4 w-24 sm:w-32 aspect-[3/4] sm:aspect-[4/3] rounded-xl border-2 z-20';

  const toggleFullscreen = () => {
    setIsFullscreen((prev) => {
      const next = !prev;
      const el = stageShellRef.current;
      if (next && el?.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      } else if (!next && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      return next;
    });
  };

  const isChorusNow = Boolean(
    currentStep?.section && /refrão|refrao|chorus|drop/i.test(currentStep.section)
  );
  const beatDurSec = 60 / Math.max(60, song.bpm);
  const beatPulse = phase === 'playing' ? Math.pow(Math.max(0, 1 - ((elapsedSec % beatDurSec) / beatDurSec) * 2), 2) : 0;
  const isMegastar = stars >= 7;
  const isSuperstar = stars === 6;

  // Trigger brief Just Dance section banner on transitions (Verso -> Refrão -> Ponte)
  useEffect(() => {
    if (phase !== 'playing') return;
    const sec = currentStep?.section?.trim();
    if (!sec) return;
    if (lastSectionNameRef.current && lastSectionNameRef.current !== sec) {
      setSectionFlash({
        id: Date.now(),
        text: sec.toUpperCase(),
        isChorus: /refrão|refrao|chorus|drop/i.test(sec),
      });
    }
    lastSectionNameRef.current = sec;
  }, [phase, currentStep?.section]);

  // Smooth Just Dance score count-up on Results screen
  useEffect(() => {
    if (phase !== 'results' || !finalResult) return;
    const target = finalResult.score;
    const startMs = performance.now();
    const dur = 850;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - startMs) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayResultScore(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, finalResult]);

  return (
    <div
      ref={stageShellRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#05070E] flex flex-col p-2 sm:p-3 gap-2 overflow-hidden'
          : 'space-y-4 pb-24 md:pb-8'
      }
    >
      {/* Hidden local video/audio picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*"
        className="hidden"
        onChange={handleLocalFileChange}
      />

      {/* Audio-only hidden player if user attached MP3 */}
      {localMediaType === 'audio' && localMediaUrl && (
        <audio
          ref={(el) => {
            localMediaRef.current = el;
          }}
          src={localMediaUrl}
          onLoadedMetadata={(e) => setLocalDurationSec(e.currentTarget.duration)}
          onEnded={finishSong}
          muted={muted}
          className="hidden"
        />
      )}

      {/* Real official MP3 music stream (loops seamlessly for the whole round) */}
      {hasRealAudio && realPreview?.previewUrl && (
        <audio
          ref={realAudioRef}
          src={realPreview.previewUrl}
          preload="auto"
          playsInline
          loop
          muted={muted}
          className="hidden"
        />
      )}

      {/* Compact Stage Header */}
      <div className="flex items-center justify-between gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => {
            audioRef.current?.stop();
            localMediaRef.current?.pause();
            realAudioRef.current?.pause();
            if (document.fullscreenElement) {
              document.exitFullscreen().catch(() => {});
            }
            onExit();
          }}
          className="min-h-[44px] inline-flex items-center gap-1 rounded-xl bg-[#121620] border border-white/10 px-3 text-xs font-semibold text-[#F5F7FA] hover:bg-white/10 transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <ChevronLeft size={16} />
          <span className="hidden sm:inline">Voltar</span>
        </button>

        <div className="text-center min-w-0">
          <div className="text-sm sm:text-base font-bold text-[#F5F7FA] truncate">
            {song.title}
          </div>
          <div className="text-[11px] text-[#94A3B8] truncate tabular-nums">
            {song.artist} · {song.bpm} BPM · {trackingMode === 'mediapipe' ? 'Sensor corporal' : trackingMode === 'motion' ? 'Sensor de movimento' : trackingMode === 'loading' ? 'Preparando câmera...' : 'Modo toque'}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (coachMode === 'solo') {
                setCoachMode('duo');
                setActiveDancer('p1');
              } else if (activeDancer === 'p1') {
                setActiveDancer('p2');
              } else {
                setCoachMode('solo');
              }
            }}
            title="Alternar Solo / Duo P1 / Duo P2"
            className={`min-h-[42px] px-2.5 rounded-xl border text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
              coachMode === 'duo'
                ? 'bg-[#06B6D4]/22 border-[#06B6D4]/60 text-[#67E8F9]'
                : 'bg-[#121620] border-white/10 text-[#F5F7FA] hover:bg-white/10'
            }`}
          >
            {coachMode === 'solo' ? 'Solo' : activeDancer === 'p1' ? 'Duo P1' : 'Duo P2'}
          </button>
          <button
            type="button"
            onClick={() => setUpperBodyOnly((u) => !u)}
            title="Modo só braços / selfie"
            className={`min-h-[42px] px-2.5 rounded-xl border text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
              upperBodyOnly
                ? 'bg-[#10B981]/22 border-[#10B981]/60 text-[#6EE7B7]'
                : 'bg-[#121620] border-white/10 text-[#F5F7FA] hover:bg-white/10'
            }`}
          >
            {upperBodyOnly ? 'Braços' : 'Corpo'}
          </button>
          <button
            type="button"
            onClick={() => setSlowMo((s) => !s)}
            title="Treino em câmera lenta (0,75x)"
            aria-label="Alternar velocidade"
            className={`min-h-[42px] px-2.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer tabular-nums ${
              slowMo
                ? 'bg-[#F5B700]/22 border-[#F5B700]/60 text-[#FDE047]'
                : 'bg-[#121620] border-white/10 text-[#F5F7FA] hover:bg-white/10'
            }`}
          >
            <Gauge size={14} />
            <span>{slowMo ? '0.75×' : '1×'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowSyncPanel((v) => !v)}
            title="Ajuste fino de sincronia"
            aria-label="Ajustar sincronia"
            className={`min-h-[42px] min-w-[42px] rounded-xl border flex items-center justify-center transition cursor-pointer ${
              showSyncPanel || syncOffsetMs !== 0
                ? 'bg-[#3B82F6]/22 border-[#3B82F6]/60 text-[#93C5FD]'
                : 'bg-[#121620] border-white/10 text-[#F5F7FA] hover:bg-white/10'
            }`}
          >
            <SlidersHorizontal size={16} />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            className={`min-h-[42px] min-w-[42px] rounded-xl border flex items-center justify-center transition cursor-pointer ${
              isFullscreen
                ? 'bg-[#FF4D5A]/22 border-[#FF4D5A]/60 text-[#FCA5A5]'
                : 'bg-[#121620] border-white/10 text-[#F5F7FA] hover:bg-white/10'
            }`}
          >
            {isFullscreen ? <Shrink size={16} /> : <Expand size={16} />}
          </button>
          <button
            type="button"
            onClick={cycleCameraPip}
            title="Tamanho da câmera"
            aria-label="Alternar tamanho da câmera"
            className="min-h-[42px] min-w-[42px] rounded-xl bg-[#121620] border border-white/10 flex items-center justify-center text-[#F5F7FA] hover:bg-white/10 transition cursor-pointer"
          >
            {cameraPip === 'hidden' ? <EyeOff size={16} /> : cameraPip === 'full' ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Ativar som' : 'Silenciar som'}
            className="min-h-[42px] min-w-[42px] rounded-xl bg-[#121620] border border-white/10 flex items-center justify-center text-[#F5F7FA] hover:bg-white/10 transition cursor-pointer"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
            aria-label="Trocar câmera"
            className="hidden sm:flex min-h-[42px] min-w-[42px] rounded-xl bg-[#121620] border border-white/10 items-center justify-center text-[#F5F7FA] hover:bg-white/10 transition cursor-pointer"
          >
            <SwitchCamera size={16} />
          </button>
          {(phase === 'playing' || phase === 'paused') && (
            <button
              type="button"
              onClick={handleTogglePause}
              aria-label={phase === 'paused' ? 'Retomar' : 'Pausar'}
              className="min-h-[42px] min-w-[42px] rounded-xl bg-[#121620] border border-white/10 flex items-center justify-center text-[#F5F7FA] hover:bg-white/10 transition cursor-pointer"
            >
              {phase === 'paused' ? <Play size={16} /> : <Pause size={16} />}
            </button>
          )}
        </div>
      </div>

      {/* Compact Sync Offset Calibration Bar */}
      {showSyncPanel && (
        <div className="rounded-xl bg-[#121620] border border-white/12 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#CBD5E1]">
            <strong className="text-[#F5F7FA]">Ajuste de sincronia:</strong> compense atraso de câmera ou fone Bluetooth
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSyncOffsetMs((v) => Math.max(-300, v - 50))}
              className="min-h-[36px] px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-xs font-bold text-[#F5F7FA] cursor-pointer"
            >
              −50ms
            </button>
            <span className="font-mono text-xs font-bold text-[#FDE047] w-16 text-center tabular-nums">
              {syncOffsetMs > 0 ? `+${syncOffsetMs}` : syncOffsetMs}ms
            </span>
            <button
              type="button"
              onClick={() => setSyncOffsetMs((v) => Math.min(300, v + 50))}
              className="min-h-[36px] px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-xs font-bold text-[#F5F7FA] cursor-pointer"
            >
              +50ms
            </button>
            {syncOffsetMs !== 0 && (
              <button
                type="button"
                onClick={() => setSyncOffsetMs(0)}
                className="min-h-[36px] px-2.5 rounded-lg text-[11px] font-medium text-[#94A3B8] hover:text-white cursor-pointer"
              >
                Zerar
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Choreography Video Stage */}
      <div className={`grid ${isFullscreen ? 'flex-1 min-h-0' : ''} lg:grid-cols-12 gap-4 items-stretch`}>
        <div
          className={`${room && !isFullscreen ? 'lg:col-span-9' : 'lg:col-span-12'} relative overflow-hidden rounded-2xl bg-[#07090D] border transition-shadow duration-150 ${
            isMegastar && phase === 'playing'
              ? 'border-[#FDE047]'
              : isSuperstar && phase === 'playing'
              ? 'border-[#C084FC]'
              : currentStep?.isGold && phase === 'playing'
              ? 'border-[#F5B700]/90'
              : 'border-white/10'
          } ${
            isFullscreen
              ? 'h-full w-full'
              : 'aspect-video max-h-[64vh] w-full mx-auto'
          }`}
          style={{
            boxShadow:
              phase === 'playing'
                ? currentStep?.isGold
                  ? `inset 0 0 ${22 + beatPulse * 18}px rgba(253,224,71,0.55), 0 0 ${12 + beatPulse * 18}px rgba(253,224,71,0.45)`
                  : `0 0 ${6 + beatPulse * (isChorusNow ? 22 : 12)}px ${isMegastar ? '#FDE047' : isSuperstar ? '#A855F7' : song.accentColor}${isChorusNow ? '88' : '40'}`
                : undefined,
          }}
        >
          {/* PRIMARY MAIN VIEW: Local Video OR Pure YouTube Video (never animated doll) */}
          {localMediaType === 'video' && localMediaUrl ? (
            <video
              ref={(el) => {
                localMediaRef.current = el;
              }}
              src={localMediaUrl}
              playsInline
              muted={muted}
              onLoadedMetadata={(e) => setLocalDurationSec(e.currentTarget.duration)}
              onEnded={finishSong}
              className="h-full w-full object-cover"
            />
          ) : activeYoutubeId ? (
            <div ref={ytContainerRef} className="h-full w-full bg-black" />
          ) : (
            <div
              className="h-full w-full flex items-center justify-center relative"
              style={{
                background: `radial-gradient(circle at 50% 40%, ${song.accentColor}26 0%, #07090D 68%)`,
              }}
            >
              {song.coverImage && (
                <img
                  src={song.coverImage}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 h-full w-full object-cover opacity-18 blur-md"
                />
              )}
            </div>
          )}

          {/* MINIMIZED CAMERA PiP (Top-Right Sensor Preview) */}
          <div
            className={`absolute overflow-hidden bg-[#0B0D12]/90 shadow-[0_8px_28px_rgba(0,0,0,0.55)] transition-all duration-300 ${pipClass} ${
              bodyInFrame ? 'border-[#10B981]' : 'border-white/40'
            }`}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`h-full w-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''} ${trackingMode === 'tap' ? 'opacity-20' : 'opacity-92'}`}
            />
            <canvas
              ref={overlayCanvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />
            {trackingMode !== 'tap' && phase === 'ready' && cameraPip !== 'hidden' && (
              <FramingSilhouette status={framingStatus} compact={cameraPip === 'mini'} />
            )}
            {cameraPip !== 'hidden' && cameraPip !== 'full' && (
              <div className="pointer-events-none absolute top-1 left-1 right-1 flex items-center justify-between text-[9px] font-bold px-1 text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                <span>{bodyInFrame ? 'OK' : 'CAM'}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    cycleCameraPip();
                  }}
                  aria-label="Redimensionar câmera"
                  className="pointer-events-auto rounded bg-black/60 px-1 py-0.5 text-[9px] text-white hover:bg-black/85 cursor-pointer"
                >
                  {cameraPip === 'mini' ? '+' : '×'}
                </button>
              </div>
            )}
          </div>

          {/* One-click Video / Sound Unlock Pill when Browser Blocks Autoplay */}
          {phase === 'playing' && activeYoutubeId && !localMediaType && (ytNeedsPlay || ytNeedsUnmute) && (
            <div className="pointer-events-auto absolute bottom-14 left-1/2 -translate-x-1/2 z-40">
              <button
                type="button"
                onClick={handleUnlockYouTubeWithSound}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-full bg-[#FF4D5A] px-5 py-2 text-xs sm:text-sm font-bold text-[#0B0D12] shadow-[0_6px_28px_rgba(255,77,90,0.65)] hover:bg-[#FF636E] active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
              >
                {ytNeedsPlay ? <Play size={15} fill="currentColor" /> : <Volume2 size={15} />}
                {ytNeedsPlay ? 'Tocar vídeo com som' : 'Ativar som do vídeo'}
              </button>
            </div>
          )}

          {/* Subtle waiting / buffering indicator cleanly above YouTube scrubber */}
          {phase === 'playing' && waitingForVideo && !ytNeedsPlay && (
            <div className="pointer-events-none absolute bottom-20 left-1/2 -translate-x-1/2 z-30">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0B0D12]/85 border border-white/15 px-4 py-1.5 text-xs font-medium text-[#E2E8F0] backdrop-blur-sm whitespace-nowrap">
                <Loader2 size={13} className="animate-spin text-[#F5B700]" />
                {lastMediaElapsedRef.current < 1
                  ? 'Aguardando o vídeo começar para contar pontos...'
                  : 'Vídeo carregando — pontuação pausada'}
              </div>
            </div>
          )}

          {/* Authentic Just Dance Top-Left Score & Star Bar — kept below YouTube title band */}
          <div
            className={`pointer-events-none absolute left-3 sm:left-4 z-20 space-y-1.5 min-w-[168px] sm:min-w-[218px] transition-[top] duration-200 ${
              activeYoutubeId && !localMediaType
                ? 'top-14 sm:top-16'
                : 'top-3 sm:top-4'
            }`}
          >
            <div className="flex items-baseline justify-between gap-3 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
              <span className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-white truncate max-w-[110px]">
                {profile.name}
              </span>
              {combo >= 2 && (
                <span className="font-mono text-xs font-extrabold text-[#FDE047] tabular-nums">
                  {combo}x
                </span>
              )}
            </div>

            {/* Glowing Just Dance Tier Score Bar (Normal -> Superstar -> Megastar) */}
            <div className="relative h-3.5 sm:h-4 w-full rounded-full bg-black/60 border border-white/60 overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.7)]">
              <div
                className={`h-full rounded-full transition-[width] duration-200 ease-out ${
                  isMegastar ? 'jd-megastar-bar' : ''
                }`}
                style={{
                  width: `${Math.max(score > 0 ? 4 : 0, scoreBarPct)}%`,
                  background: isMegastar
                    ? undefined
                    : isSuperstar
                    ? 'linear-gradient(90deg, #A855F7, #EC4899, #FDE047)'
                    : `linear-gradient(90deg, ${song.accentColor}, #38BDF8, #FDE047)`,
                  boxShadow: `0 0 14px ${isMegastar ? '#FDE047' : isSuperstar ? '#EC4899' : song.accentColor}`,
                }}
              />
              <span className="absolute inset-0 flex items-center justify-end pr-2 font-mono text-[10px] sm:text-[11px] font-extrabold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] tabular-nums leading-none">
                {score.toLocaleString('pt-BR')}
              </span>
            </div>

            {/* Five pulsing Just Dance Stars + Superstar / Megastar badge */}
            <div className="flex items-center gap-1 pt-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
              {[1, 2, 3, 4, 5].map((n) => {
                const earned = n <= Math.min(5, stars);
                const starColor = isMegastar
                  ? 'text-[#FDE047] fill-[#FDE047] drop-shadow-[0_0_10px_rgba(253,224,71,1)]'
                  : isSuperstar
                  ? 'text-[#E879F9] fill-[#E879F9] drop-shadow-[0_0_9px_rgba(232,121,249,0.95)]'
                  : 'text-[#38BDF8] fill-[#38BDF8] drop-shadow-[0_0_8px_rgba(56,189,248,0.9)]';
                return (
                  <Star
                    key={`${n}-${earned ? 'on' : 'off'}-${stars >= 6 ? stars : 0}`}
                    size={16}
                    className={earned ? `animate-jd-star ${starColor}` : 'text-white/30 fill-black/35'}
                  />
                );
              })}
              {isMegastar ? (
                <span className="ml-1 text-[10px] font-black italic uppercase tracking-wide text-[#FDE047] drop-shadow">
                  Megastar!
                </span>
              ) : isSuperstar ? (
                <span className="ml-1 text-[10px] font-black italic uppercase tracking-wide text-[#E879F9] drop-shadow">
                  Superstar!
                </span>
              ) : null}
              {phase === 'playing' && trackingMode !== 'tap' && (
                <span
                  className={`ml-auto font-mono text-[10px] font-extrabold tabular-nums ${
                    liveMatchPct >= 68
                      ? 'text-[#10B981]'
                      : liveMatchPct >= 36
                      ? 'text-[#FDE047]'
                      : 'text-[#94A3B8]'
                  }`}
                >
                  {currentStep?.customPose ? 'IA' : 'MOV'} {liveMatchPct}%
                </span>
              )}
            </div>

            {/* Compact floating multiplayer ranking when in fullscreen or mobile room */}
            {room && phase === 'playing' && (
              <div className="pt-1.5 space-y-1 max-w-[190px]">
                {sortedRoomPlayers.slice(0, 3).map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[10px] backdrop-blur-sm ${
                      p.id === profile.id ? 'bg-[#FF4D5A]/30 text-white' : 'bg-black/45 text-[#E2E8F0]'
                    }`}
                  >
                    <span className="font-mono font-bold text-[#FDE047] tabular-nums">{idx + 1}º</span>
                    <span className="truncate flex-1 font-semibold">{p.name}</span>
                    <span className="font-mono tabular-nums">{p.score.toLocaleString('pt-BR')}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Floating quick room cheer buttons + live rising reaction feed */}
          {room && phase === 'playing' && onSendReaction && (
            <div className="absolute left-3 bottom-28 sm:bottom-24 z-20 flex items-center gap-1">
              {['Boa!', 'Insano!', 'Fogo!'].map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onSendReaction(label)}
                  className="rounded-lg bg-black/55 hover:bg-black/80 border border-white/20 px-2 py-1 text-[10px] font-bold text-white backdrop-blur-sm transition cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {room && room.reactions.length > 0 && phase === 'playing' && (
            <div className="pointer-events-none absolute right-3 bottom-28 sm:bottom-24 z-20 flex flex-col items-end gap-1.5 max-w-[180px]">
              {room.reactions.slice(-3).map((r) => (
                <div
                  key={r.id}
                  className="animate-reaction rounded-xl bg-black/70 border border-white/20 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm shadow-lg"
                >
                  <span style={{ color: r.playerColor }}>{r.playerName}:</span> {r.text}
                </div>
              ))}
            </div>
          )}

          {/* Active A-B Practice Loop Banner */}
          {practiceRange && (phase === 'playing' || phase === 'countdown' || phase === 'paused') && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-xl bg-[#3B82F6]/90 border border-white/25 px-3 py-1.5 text-[11px] font-semibold text-white shadow-lg backdrop-blur-sm">
              <Repeat size={13} />
              <span className="whitespace-nowrap">
                Treino: {practiceRange.label} ({formatDuration(practiceRange.startSec)}–{formatDuration(practiceRange.endSec)})
              </span>
              <button
                type="button"
                onClick={() => {
                  practiceRangeRef.current = null;
                  setPracticeRange(null);
                }}
                className="ml-1 rounded-md bg-black/30 px-2 py-0.5 text-[10px] hover:bg-black/50 cursor-pointer whitespace-nowrap"
              >
                Sair
              </button>
            </div>
          )}

          {/* Iconic Just Dance Gold Move Sweep Banner */}
          {phase === 'playing' && currentStep?.isGold && (
            <div
              key={`gold-${currentStep.index}`}
              className="pointer-events-none animate-jd-gold absolute left-1/2 top-[22%] z-20 px-6 py-1.5 text-center"
            >
              <div className="font-display text-2xl sm:text-4xl font-black italic tracking-wide text-[#FEF08A] drop-shadow-[0_4px_20px_rgba(245,183,0,0.95)] whitespace-nowrap">
                ★ PASSO DOURADO ★
              </div>
              <div className="text-[11px] font-bold tracking-wider uppercase text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                +35% pontos
              </div>
            </div>
          )}

          {/* Live New Record Banner */}
          {newRecordAlert && phase === 'playing' && (
            <div className="pointer-events-none animate-jd-record absolute top-14 left-1/2 z-30 rounded-xl bg-gradient-to-r from-[#F5B700] via-[#FDE047] to-[#F5B700] px-4 py-1 text-xs font-black italic uppercase tracking-wider text-[#0B0D12] shadow-[0_0_24px_rgba(253,224,71,0.9)] whitespace-nowrap">
              👑 Novo recorde!
            </div>
          )}

          {/* Brief Just Dance Section Transition Flash (Verso -> Refrão -> Ponte) */}
          {sectionFlash && phase === 'playing' && (
            <div
              key={sectionFlash.id}
              className="pointer-events-none animate-jd-section absolute left-1/2 top-[28%] z-20 text-center"
            >
              <div
                className="font-display text-3xl sm:text-5xl font-black italic tracking-widest whitespace-nowrap drop-shadow-[0_6px_22px_rgba(0,0,0,0.9)]"
                style={{
                  color: sectionFlash.isChorus ? '#FDE047' : '#38BDF8',
                  WebkitTextStroke: '1.5px rgba(255,255,255,0.92)',
                }}
              >
                {sectionFlash.text}
              </div>
            </div>
          )}

          {/* Giant Angled Just Dance Judgment / YEAH! Gold Burst */}
          {judgmentBanner && (
            <div
              key={judgmentBanner.id}
              className={`pointer-events-none absolute left-1/2 top-[38%] z-30 text-center ${
                judgmentBanner.isYeah ? 'animate-jd-yeah' : 'animate-judgment'
              }`}
            >
              <div
                className={`font-display font-black italic tracking-tight drop-shadow-[0_6px_24px_rgba(0,0,0,0.95)] ${
                  judgmentBanner.isYeah ? 'text-6xl sm:text-8xl' : 'text-5xl sm:text-7xl'
                }`}
                style={{
                  color: judgmentBanner.isYeah ? '#FDE047' : JUDGMENT_STYLE[judgmentBanner.label].color,
                  WebkitTextStroke: judgmentBanner.isYeah ? '3px #FFFFFF' : '2px rgba(255,255,255,0.9)',
                  textShadow: judgmentBanner.isYeah ? '0 0 28px rgba(253,224,71,0.95)' : undefined,
                }}
              >
                {judgmentBanner.isYeah ? 'YEAH!' : JUDGMENT_STYLE[judgmentBanner.label].text}
              </div>
              {judgmentBanner.points > 0 ? (
                <div className="font-mono text-sm sm:text-base font-extrabold text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] tabular-nums">
                  +{judgmentBanner.points}
                </div>
              ) : (
                judgmentBanner.hint && (
                  <div className="mx-auto mt-1 inline-block rounded-lg bg-black/75 border border-[#FF4D5A]/50 px-2.5 py-0.5 text-[11px] font-bold text-[#FCA5A5] drop-shadow">
                    {judgmentBanner.hint}
                  </div>
                )
              )}
            </div>
          )}

          {/* Ready Screen Overlay */}
          {phase === 'ready' && (
            <div className="absolute inset-0 z-30 bg-[#0B0D12]/60 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center space-y-4">
              <div className="flex flex-wrap items-center justify-center gap-2">
                {trackingMode !== 'tap' && (
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                      bodyInFrame
                        ? 'bg-[#10B981]/20 border-[#10B981]/40 text-[#6EE7B7]'
                        : 'bg-[#0B0D12]/75 border-white/20 text-[#E2E8F0]'
                    }`}
                  >
                    <Camera size={14} />
                    {bodyInFrame ? 'Corpo detectado' : 'Apoie o celular a ~1,5m'}
                  </div>
                )}
                {lowLight && trackingMode !== 'tap' && (
                  <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5B700]/20 border border-[#F5B700]/40 px-3 py-1.5 text-xs font-medium text-[#FDE047]">
                    <Sun size={14} />
                    Pouca luz na câmera
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="max-w-sm rounded-xl bg-[#0B0D12]/90 border border-white/15 p-3.5 text-xs text-[#E2E8F0] space-y-1.5">
                  <div className="flex items-center justify-center gap-1.5 text-[#FF4D5A] font-semibold">
                    <CameraOff size={15} />
                    Câmera indisponível
                  </div>
                  <p className="text-[#CBD5E1]">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => startCamera(facingMode)}
                    className="underline text-[#F5F7FA] cursor-pointer"
                  >
                    Tentar câmera novamente
                  </button>
                </div>
              )}

              <div className="space-y-2 max-w-md flex flex-col items-center">
                {realPreview?.coverUrl && (
                  <img
                    src={realPreview.coverUrl}
                    alt={`Capa oficial de ${song.title}`}
                    referrerPolicy="no-referrer"
                    className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl object-cover border border-white/20 shadow-xl"
                  />
                )}
                <div className="text-xs text-[#F5B700] font-medium">
                  {song.edition} · {song.genre}
                </div>
                <h2 className="text-2xl sm:text-4xl font-bold text-[#F5F7FA]">
                  {song.title}
                </h2>
                <p className="text-xs sm:text-sm text-[#CBD5E1]">
                  {song.artist} · {song.difficulty} · {formatDuration(effectiveDuration)}
                </p>
                {!localMediaName && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                    {activeYoutubeId ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSyncYouTubeAi(true)}
                          disabled={syncingAi}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5B700]/20 border border-[#F5B700]/50 px-3 py-1.5 text-[11px] font-semibold text-[#FDE047] hover:bg-[#F5B700]/30 transition cursor-pointer disabled:opacity-60"
                        >
                          {syncingAi ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Sparkles size={13} />
                          )}
                          {syncingAi
                            ? 'Sincronizando passos...'
                            : localAiChoreo
                            ? `Passos sincronizados (${localAiChoreo.steps.length})`
                            : 'Sincronizar passos com IA'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowYtPicker((v) => !v)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/20 px-3 py-1.5 text-[11px] font-medium text-[#F5F7FA] hover:bg-white/15 transition cursor-pointer"
                        >
                          <Youtube size={13} />
                          {showYtPicker ? 'Fechar link' : 'Trocar vídeo'}
                        </button>
                      </>
                    ) : ytSearching ? (
                      <div className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/20 px-3.5 py-2 text-xs text-[#FDE047]">
                        <Loader2 size={14} className="animate-spin" />
                        Buscando vídeo no YouTube...
                      </div>
                    ) : null}
                  </div>
                )}

                {/* Inline YouTube URL picker when no video is linked yet or user wants to swap */}
                {!localMediaName && (!activeYoutubeId || showYtPicker) && !ytSearching && (
                  <div className="w-full max-w-md pt-1 space-y-2">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleApplyYoutubeUrl();
                      }}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="text"
                        value={ytInput}
                        onChange={(e) => setYtInput(e.target.value)}
                        placeholder="Cole o link do vídeo do YouTube..."
                        className="flex-1 min-h-[42px] rounded-xl bg-[#0B0D12]/90 border border-white/20 px-3 text-xs text-[#F5F7FA] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#FF4D5A]"
                      />
                      <button
                        type="submit"
                        className="min-h-[42px] px-4 rounded-xl bg-[#FF4D5A] text-xs font-bold text-[#0B0D12] hover:bg-[#FF636E] transition cursor-pointer whitespace-nowrap"
                      >
                        Abrir vídeo
                      </button>
                    </form>
                    <div className="flex items-center justify-center gap-3 text-[11px]">
                      <a
                        href={ytSearchHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#FDE047] hover:underline font-medium"
                      >
                        <Search size={12} />
                        Buscar “{baseSong.title}” no YouTube
                        <ExternalLink size={11} />
                      </a>
                    </div>
                  </div>
                )}

                {syncingAi && (
                  <div className="w-full flex justify-center pt-1">
                    <AiSyncProgressBar
                      progress={syncProgress}
                      label={syncStageLabel}
                      accentColor={song.accentColor}
                      mappedSteps={syncMappedSteps}
                      totalSteps={syncTotalSteps}
                      fromCache={syncFromCache}
                    />
                  </div>
                )}
                {syncError && (
                  <p className="text-[11px] text-[#FCA5A5] max-w-sm">{syncError}</p>
                )}
                {localAiChoreo?.signatureMoves && localAiChoreo.signatureMoves.length > 0 && (
                  <div className="max-w-md pt-1 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#FDE047]">
                      Passos principais detectados
                    </div>
                    <div className="text-[11px] text-[#E2E8F0]">
                      {localAiChoreo.signatureMoves.join(' · ')}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {(activeYoutubeId || localMediaType === 'video') && (
                  <button
                    type="button"
                    onClick={startCountdown}
                    className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-[#FF4D5A] px-7 py-3 text-sm font-bold text-[#0B0D12] hover:bg-[#FF636E] active:scale-[0.98] transition cursor-pointer"
                  >
                    <Play size={18} fill="currentColor" />
                    Começar (câmera mini)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-[#0B0D12]/80 border border-white/20 px-4 py-3 text-xs font-semibold text-[#F5F7FA] hover:bg-white/10 transition cursor-pointer"
                >
                  <Film size={15} />
                  {localMediaName ? 'Trocar vídeo/MP3' : 'Carregar vídeo / MP3'}
                </button>
                {trackingMode !== 'tap' && (activeYoutubeId || localMediaType === 'video') && (
                  <button
                    type="button"
                    onClick={() => setTrackingMode('tap')}
                    className="min-h-[48px] inline-flex items-center gap-1.5 rounded-xl bg-[#0B0D12]/80 border border-white/20 px-4 py-3 text-xs font-semibold text-[#F5F7FA] hover:bg-white/10 transition cursor-pointer"
                  >
                    <Hand size={15} />
                    Modo toque
                  </button>
                )}
              </div>

              {localMediaName && (
                <div className="inline-flex items-center gap-2 rounded-xl bg-[#10B981]/15 border border-[#10B981]/35 px-3 py-1.5 text-xs text-[#6EE7B7]">
                  <span className="truncate max-w-[220px]">
                    {localMediaType === 'video' ? 'Vídeo carregado:' : 'Áudio carregado:'} {localMediaName}
                  </span>
                  <button
                    type="button"
                    onClick={clearLocalMedia}
                    aria-label="Remover arquivo"
                    className="hover:text-white cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <p className="text-[11px] text-[#94A3B8] max-w-sm">
                Ao iniciar, apenas o vídeo do YouTube ocupa o palco e sua câmera fica minimizada no canto.
              </p>
            </div>
          )}

          {/* 3-Second Camera Auto-Calibration Overlay */}
          {phase === 'calibrating' && (
            <div className="absolute inset-0 z-30 bg-[#0B0D12]/80 backdrop-blur-sm flex flex-col items-center justify-center p-5 text-center gap-3.5">
              <div className="font-mono text-4xl sm:text-5xl font-black text-[#FDE047] tabular-nums drop-shadow">
                {calibUi.secondsLeft}
              </div>
              <div className="space-y-1">
                <h3 className="text-base sm:text-xl font-bold text-[#F5F7FA]">
                  Fique parado na frente da câmera
                </h3>
                <p className="text-xs text-[#CBD5E1]">
                  Medindo iluminação, distância e enquadramento...
                </p>
              </div>
              <div className="w-full max-w-xs h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-150 ease-linear"
                  style={{
                    width: `${Math.max(4, calibUi.progress)}%`,
                    background: `linear-gradient(90deg, ${song.accentColor}, #FDE047)`,
                  }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold">
                <span
                  className={`rounded-lg border px-2.5 py-1 ${
                    calibUi.light === 'ok'
                      ? 'bg-[#10B981]/18 border-[#10B981]/45 text-[#6EE7B7]'
                      : 'bg-[#F5B700]/18 border-[#F5B700]/45 text-[#FDE047]'
                  }`}
                >
                  Luz: {calibUi.light === 'ok' ? 'Boa' : 'Baixa'}
                </span>
                <span
                  className={`rounded-lg border px-2.5 py-1 ${
                    calibUi.distance === 'ideal'
                      ? 'bg-[#10B981]/18 border-[#10B981]/45 text-[#6EE7B7]'
                      : 'bg-[#FF4D5A]/18 border-[#FF4D5A]/45 text-[#FCA5A5]'
                  }`}
                >
                  Distância:{' '}
                  {calibUi.distance === 'ideal'
                    ? 'Ideal'
                    : calibUi.distance === 'close'
                    ? 'Afaste-se'
                    : calibUi.distance === 'far'
                    ? 'Aproxime-se'
                    : 'Sem pessoa'}
                </span>
                <span className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[#F5F7FA]">
                  Modo: {calibUi.suggestedMode === 'bracos' ? 'Braços' : 'Corpo inteiro'}
                </span>
              </div>
              <button
                type="button"
                onClick={finishCalibrationAndStart}
                className="min-h-[40px] rounded-xl bg-white/10 border border-white/20 px-4 py-1.5 text-xs font-semibold text-[#F5F7FA] hover:bg-white/15 cursor-pointer"
              >
                Pular calibração
              </button>
            </div>
          )}

          {/* Color-coded Just Dance Countdown Overlay (3 -> 2 -> 1 -> DANÇA!) */}
          {phase === 'countdown' && (
            <div className="absolute inset-0 z-30 bg-[#0B0D12]/48 flex items-center justify-center">
              <div
                key={countdownNum}
                className="animate-judgment font-display text-7xl sm:text-9xl font-black italic tracking-tight"
                style={{
                  color: COUNTDOWN_COLORS[countdownNum] ?? '#FDE047',
                  WebkitTextStroke: '3px rgba(255,255,255,0.95)',
                  textShadow: `0 8px 34px ${COUNTDOWN_COLORS[countdownNum] ?? '#FDE047'}`,
                }}
              >
                {countdownNum > 0 ? countdownNum : 'DANÇA!'}
              </div>
            </div>
          )}

          {/* Paused / Smart-Pause Overlay */}
          {phase === 'paused' && (
            <div className="absolute inset-0 z-30 bg-[#0B0D12]/78 backdrop-blur-sm flex flex-col items-center justify-center gap-3.5 p-6 text-center">
              {smartPaused ? (
                <>
                  {smartResumeCountdown !== null ? (
                    <div
                      key={`smart-${smartResumeCountdown}`}
                      className="animate-judgment font-display text-6xl sm:text-7xl font-black text-[#FDE047]"
                    >
                      {smartResumeCountdown}
                    </div>
                  ) : (
                    <Camera size={32} className="text-[#FDE047]" />
                  )}
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#F5F7FA]">
                    {smartResumeCountdown !== null ? 'Voltando em...' : 'Você saiu da câmera'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#CBD5E1] max-w-xs">
                    {smartResumeCountdown !== null
                      ? 'Mantenha-se no enquadramento para continuar a música.'
                      : 'Volte para a frente da câmera para retomar automaticamente.'}
                  </p>
                </>
              ) : (
                <h2 className="text-3xl font-bold text-[#F5F7FA]">Pausado</h2>
              )}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="min-h-[46px] px-6 rounded-xl bg-[#FF4D5A] text-sm font-semibold text-[#0B0D12] cursor-pointer"
                >
                  {smartPaused ? 'Retomar agora' : 'Retomar'}
                </button>
                <button
                  type="button"
                  onClick={startCountdown}
                  className="min-h-[46px] px-5 rounded-xl bg-white/10 border border-white/15 text-sm font-semibold text-[#F5F7FA] cursor-pointer"
                >
                  Reiniciar
                </button>
              </div>
            </div>
          )}

          {/* Results Overlay (Just Dance Tier + Title + Color-Coded Bars) */}
          {phase === 'results' && finalResult && (() => {
            const tierLabel =
              finalResult.stars >= 7
                ? 'MEGASTAR!'
                : finalResult.stars === 6
                ? 'SUPERSTAR!'
                : finalResult.stars === 5
                ? 'Desempenho Máximo'
                : 'Música concluída';
            const dancerTitle =
              yeahCount >= 2
                ? 'Mestre do Passo Dourado'
                : finalResult.maxCombo >= 15
                ? 'Rei do Combo'
                : finalResult.perfects >= finalResult.supers && finalResult.perfects >= 6
                ? 'Ritmo Perfeito'
                : finalResult.stars >= 5
                ? 'Estrela do Refrão'
                : 'Na Batida';
            const totalJudged = Math.max(
              1,
              finalResult.perfects + finalResult.supers + finalResult.goods + finalResult.oks + finalResult.misses
            );
            const breakdown = [
              { label: 'YEAH!', count: yeahCount, color: '#FDE047' },
              { label: 'PERFECT', count: finalResult.perfects, color: '#F5B700' },
              { label: 'SUPER', count: finalResult.supers, color: '#10B981' },
              { label: 'GOOD', count: finalResult.goods, color: '#3B82F6' },
              { label: 'OK', count: finalResult.oks, color: '#CBD5E1' },
              { label: 'X', count: finalResult.misses, color: '#FF4D5A' },
            ];
            return (
            <div className="absolute inset-0 z-30 bg-[#0B0D12]/92 backdrop-blur-md flex flex-col items-center justify-center p-5 sm:p-8 text-center overflow-y-auto">
              <div className="w-full max-w-md space-y-4">
                <div className="space-y-1">
                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-black italic uppercase tracking-wider ${
                      finalResult.stars >= 7
                        ? 'text-[#FDE047]'
                        : finalResult.stars === 6
                        ? 'text-[#E879F9]'
                        : 'text-[#38BDF8]'
                    }`}
                  >
                    <Trophy size={15} />
                    {tierLabel}
                  </div>
                  <h2 className="text-4xl sm:text-5xl font-black italic text-[#F5F7FA] font-mono tabular-nums">
                    {displayResultScore.toLocaleString('pt-BR')} <span className="text-xl text-[#94A3B8]">pts</span>
                  </h2>
                  <p className="text-xs font-semibold text-[#FDE047]">{dancerTitle}</p>
                  <p className="text-[11px] text-[#94A3B8]">
                    {song.title} · {song.artist}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[#CBD5E1]">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        size={28}
                        className={
                          n <= Math.min(5, finalResult.stars)
                            ? finalResult.stars >= 7
                              ? 'animate-jd-star text-[#FDE047] fill-[#FDE047] drop-shadow-[0_0_10px_rgba(253,224,71,0.9)]'
                              : finalResult.stars === 6
                              ? 'animate-jd-star text-[#E879F9] fill-[#E879F9]'
                              : 'animate-jd-star text-[#38BDF8] fill-[#38BDF8]'
                            : 'text-white/15'
                        }
                      />
                    ))}
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono font-bold text-[#FB923C] tabular-nums">
                    <Flame size={14} />
                    {finalResult.calories ?? 0} kcal
                  </span>
                </div>

                {/* Just Dance Color-Coded Evaluation Bars */}
                <div className="rounded-xl bg-[#121620] border border-white/10 p-3 space-y-1.5 tabular-nums text-left">
                  {breakdown.map((row) => (
                    <div key={row.label} className="flex items-center gap-2 text-[11px]">
                      <span
                        className="w-16 font-black italic tracking-tight shrink-0"
                        style={{ color: row.color }}
                      >
                        {row.label}
                      </span>
                      <div className="h-2.5 flex-1 rounded-full bg-white/8 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width] duration-500 ease-out"
                          style={{
                            width: `${row.count > 0 ? Math.max(8, (row.count / totalJudged) * 100) : 0}%`,
                            backgroundColor: row.color,
                          }}
                        />
                      </div>
                      <span className="w-7 text-right font-mono font-bold text-[#F5F7FA] shrink-0">
                        {row.count}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Per-Section Performance Timeline */}
                {finalResult.timeline && finalResult.timeline.length > 0 && (() => {
                  const tl = finalResult.timeline;
                  const best = tl.reduce((acc, cur) => (cur.pct > acc.pct ? cur : acc), tl[0]);
                  const worst = tl.reduce((acc, cur) => (cur.pct < acc.pct ? cur : acc), tl[0]);
                  return (
                    <div className="rounded-xl bg-[#121620] border border-white/10 p-3 text-left space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] text-[#CBD5E1]">
                        <span className="font-semibold text-[#F5F7FA]">Mapa de desempenho por trecho</span>
                        <span className="font-mono tabular-nums">{tl.length} passos</span>
                      </div>
                      <div className="flex h-3 w-full gap-0.5 rounded-md overflow-hidden bg-black/40">
                        {tl.map((seg) => (
                          <div
                            key={seg.index}
                            title={`${seg.label} (${formatDuration(seg.timeSec)}) · ${seg.judgment}`}
                            className="flex-1 h-full"
                            style={{ backgroundColor: JUDGMENT_STYLE[seg.judgment].color }}
                          />
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#6EE7B7] truncate">
                          Melhor: <strong>{best.label}</strong> ({formatDuration(best.timeSec)})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const startSec = Math.max(0, Math.floor(worst.timeSec - 2));
                            const endSec = Math.min(effectiveDuration, Math.max(startSec + 10, Math.ceil(worst.timeSec + 10)));
                            const nextRange = { startSec, endSec, label: worst.label };
                            practiceRangeRef.current = nextRange;
                            setPracticeRange(nextRange);
                            startCountdown();
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#FF4D5A]/15 border border-[#FF4D5A]/40 px-2.5 py-1 text-[11px] font-semibold text-[#FCA5A5] hover:bg-[#FF4D5A]/25 cursor-pointer whitespace-nowrap"
                        >
                          <Repeat size={12} />
                          Treinar: {worst.label} ({formatDuration(worst.timeSec)})
                        </button>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  {playlistQueue &&
                    playlistIndex !== undefined &&
                    playlistIndex < playlistQueue.length - 1 &&
                    onNextInPlaylist && (
                      <button
                        type="button"
                        onClick={onNextInPlaylist}
                        className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-5 py-2.5 text-sm font-bold text-[#0B0D12] hover:bg-[#34D399] cursor-pointer"
                      >
                        <SkipForward size={16} />
                        Próxima da playlist ({playlistIndex + 2}/{playlistQueue.length})
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => {
                      practiceRangeRef.current = null;
                      setPracticeRange(null);
                      startCountdown();
                    }}
                    className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#FF4D5A] px-5 py-2.5 text-sm font-semibold text-[#0B0D12] hover:bg-[#FF636E] cursor-pointer"
                  >
                    <RotateCcw size={16} />
                    Dançar de novo
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setShareStatus('Gerando...');
                      const st = await shareOrDownloadResultCard(song, finalResult, profile.name);
                      setShareStatus(
                        st === 'shared' ? 'Compartilhado!' : st === 'downloaded' ? 'Imagem salva!' : 'Erro ao gerar'
                      );
                      window.setTimeout(() => setShareStatus(null), 2200);
                    }}
                    className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 text-xs font-semibold text-[#F5F7FA] hover:bg-white/15 cursor-pointer"
                  >
                    <Share2 size={15} />
                    {shareStatus || 'Compartilhar card'}
                  </button>
                  {room ? (
                    <button
                      type="button"
                      onClick={onGoToRoom}
                      className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#F5F7FA] px-5 py-2.5 text-sm font-semibold text-[#0B0D12] cursor-pointer"
                    >
                      <Users size={16} />
                      Ver pódio da sala
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onExit}
                      className="min-h-[46px] rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 text-xs font-semibold text-[#F5F7FA] cursor-pointer"
                    >
                      Outras músicas
                    </button>
                  )}
                </div>
              </div>
            </div>
            );
          })()}

          {/* Bottom bar kept strictly below the YouTube video so built-in lyrics & pictograms never get covered */}
        </div>

        {/* Live Multiplayer 6-Player Leaderboard Rail */}
        {room && (
          <aside className="lg:col-span-3 rounded-2xl bg-[#121620] border border-white/10 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-white/8 pb-2.5">
              <span className="text-xs font-semibold text-[#F5F7FA]">
                Placar ao vivo
              </span>
              <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                {room.code}
              </span>
            </div>
            <div className="space-y-2">
              {sortedRoomPlayers.map((p, idx) => (
                <div
                  key={p.id}
                  className={`flex items-center gap-2.5 rounded-xl p-2 ${
                    p.id === profile.id ? 'bg-white/10' : 'bg-[#0B0D12]/60'
                  }`}
                >
                  <span
                    className={`font-mono text-xs font-bold w-4 tabular-nums ${
                      idx === 0 ? 'text-[#F5B700]' : 'text-[#94A3B8]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <AvatarBadge color={p.color} icon={p.avatarIcon} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#F5F7FA] truncate">
                      {p.name}
                    </div>
                    <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
                      {p.score.toLocaleString('pt-BR')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {phase === 'playing' && (
              <div className="mt-auto pt-2 border-t border-white/8 text-[11px] text-[#94A3B8]">
                {counts.perfects} perfect · combo máx {maxCombo}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Unobstructed Cue + Conveyor Strip BELOW YouTube video */}
      {(phase === 'playing' || phase === 'countdown') && (
        <div className="rounded-2xl bg-[#121620] border border-white/10 px-3.5 py-3 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                {currentStep?.section && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#FDE047]">
                    {currentStep.section}
                  </span>
                )}
                <div className="flex items-center gap-1">
                  {[0, 1, 2, 3].map((b) => (
                    <span
                      key={b}
                      className={`h-1.5 w-1.5 rounded-full transition-transform duration-100 ${
                        b === beatIndex ? 'bg-[#FDE047] scale-125' : 'bg-white/25'
                      }`}
                    />
                  ))}
                </div>
                {phase === 'playing' && trackingMode !== 'tap' && cameraPresence !== 'ok' && (
                  <span className="rounded-md bg-[#FF4D5A]/20 border border-[#FF4D5A]/45 px-2 py-0.5 text-[10px] font-semibold text-[#FCA5A5]">
                    {cameraPresence === 'no_person' ? 'Apareça na câmera' : 'Dance para pontuar'}
                  </span>
                )}
                {syncingAi ? (
                  <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-semibold text-[#FDE047]">
                    <Loader2 size={11} className="animate-spin" />
                    IA gerando passos...
                  </span>
                ) : (
                  <div className="ml-auto flex items-center gap-1.5">
                    {!localAiChoreo && activeYoutubeId && (
                      <button
                        type="button"
                        onClick={() => handleSyncYouTubeAi(true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#F5B700]/18 border border-[#F5B700]/45 px-2 py-1 text-[10px] font-semibold text-[#FDE047] hover:bg-[#F5B700]/28 cursor-pointer"
                      >
                        <Sparkles size={11} />
                        Sincronizar IA
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="text-sm sm:text-base font-bold text-[#F5F7FA] truncate">
                {currentStep?.lyricHint ? `“${currentStep.lyricHint}” · ` : ''}
                {currentStepLabel}
              </div>
              <div className="text-xs text-[#94A3B8] truncate">{currentStepTip}</div>
              {syncingAi && (
                <div className="pt-1.5">
                  <AiSyncProgressBar
                    progress={syncProgress}
                    label={syncStageLabel}
                    accentColor={song.accentColor}
                    mappedSteps={syncMappedSteps}
                    totalSteps={syncTotalSteps}
                    fromCache={syncFromCache}
                    compact
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 overflow-hidden">
              <PictogramConveyor
                steps={song.steps}
                elapsedSec={Math.max(0, elapsedSec + syncOffsetMs / 1000)}
                bpm={song.bpm}
                accentColor={song.accentColor}
                isPlaying={phase === 'playing'}
                playbackRate={slowMo ? 0.75 : 1}
                hasAiChoreo={Boolean(localAiChoreo)}
                liveMatchPct={liveMatchPct}
                cameraPresence={cameraPresence}
                compact
              />
              {trackingMode === 'tap' && phase === 'playing' && (
                <button
                  type="button"
                  onClick={handleTapMove}
                  className="min-h-[42px] px-4 rounded-xl bg-[#FF4D5A] text-xs font-bold text-[#0B0D12] cursor-pointer whitespace-nowrap shrink-0"
                >
                  Bater
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="h-1.5 flex-1 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-150 ease-linear"
                style={{
                  width: `${progressPct}%`,
                  background: `linear-gradient(90deg, ${song.accentColor}, #FDE047)`,
                }}
              />
            </div>
            <span className="font-mono text-[11px] font-bold text-white/90 tabular-nums shrink-0">
              {formatDuration(elapsedSec)} / {formatDuration(effectiveDuration)}
            </span>
          </div>
        </div>
      )}


    </div>
  );
}
