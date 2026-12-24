import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Download,
  FlipHorizontal2,
  Link2,
  Loader2,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Youtube,
} from 'lucide-react';
import { PoseLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  landmarksToPoseCoords,
  MOVE_DEFINITIONS,
  POSE_KEYS,
  poseCoordsToCustomFrame,
  PoseCoords,
  resolveStepPose,
} from '../data/moves';
import { formatDuration } from '../data/songs';
import { searchPresetYouTubeSongs } from '../data/youtubePresets';
import {
  createPoseLandmarker,
  drawKinectSkeleton,
  FramingStatus,
  getFramingStatus,
  HandTrailPoint,
} from '../lib/poseTracker';
import { comparePoseLandmarks, syntheticPoseToLandmarks } from '../lib/poseSimilarity';
import {
  buildCustomSongFromYouTube,
  configureYouTubeIframe,
  generateAiChoreo,
  getChoreoCycleDuration,
  loadYouTubeIframeApi,
  resolveYouTubeOEmbedClient,
  YouTubeArtistMeta,
  YouTubeSearchResponse,
  YTPlayerInstance,
  YouTubeVideoMeta,
} from '../lib/youtubeChoreo';
import {
  AiChoreoRecord,
  ChoreographyStep,
  CustomPoseFrame,
  Difficulty,
  Judgment,
  MoveId,
  Song,
} from '../types/game';
import { AiSyncProgressBar } from './AiSyncProgressBar';
import { FramingSilhouette } from './FramingSilhouette';
import { MovePictogram } from './MovePictogram';
import { PictogramConveyor } from './PictogramConveyor';
import { exportChoreoJson } from '../lib/shareCard';

interface AiChoreoAnalysis {
  bpm: number;
  style: string;
  difficulty: Difficulty;
  coachSummary: string;
  signatureMoves?: string[];
  videoAnalyzed?: boolean;
  source?: 'youtube_video' | 'mp4_skeleton' | 'ai_text';
  steps: ChoreographyStep[];
}

interface AiFeedback {
  headline: string;
  strength: string;
  tips: string[];
}

interface SessionSummary {
  videoTitle: string;
  mode: 'youtube' | 'direct';
  avgMatchPct: number;
  bestMatchPct: number;
  armsPct: number;
  legsPct: number;
  symmetryPct: number;
  perfectCount: number;
  superCount: number;
  goodCount: number;
  missCount: number;
  worstMoves: string[];
}

interface YouTubeCompareViewProps {
  onSaveCustomSong?: (song: Song, aiRecord: AiChoreoRecord) => void;
}

const VERIFIED_PICKS: YouTubeVideoMeta[] = [
  {
    videoId: 'hcm55lU9knw',
    title: 'Michel Teló - Ai Se Eu Te Pego',
    author: 'Michel Teló',
    thumbnailUrl: 'https://i.ytimg.com/vi/hcm55lU9knw/hqdefault.jpg',
    watchUrl: 'https://www.youtube.com/watch?v=hcm55lU9knw',
  },
  {
    videoId: '9bZkp7q19f0',
    title: 'PSY - GANGNAM STYLE',
    author: 'officialpsy',
    thumbnailUrl: 'https://i.ytimg.com/vi/9bZkp7q19f0/hqdefault.jpg',
    watchUrl: 'https://www.youtube.com/watch?v=9bZkp7q19f0',
  },
  {
    videoId: 'OPf0YbXqDm0',
    title: 'Mark Ronson - Uptown Funk ft. Bruno Mars',
    author: 'MarkRonsonVEVO',
    thumbnailUrl: 'https://i.ytimg.com/vi/OPf0YbXqDm0/hqdefault.jpg',
    watchUrl: 'https://www.youtube.com/watch?v=OPf0YbXqDm0',
  },
  {
    videoId: '4NRXx6U8ABQ',
    title: 'The Weeknd - Blinding Lights',
    author: 'TheWeekndVEVO',
    thumbnailUrl: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/hqdefault.jpg',
    watchUrl: 'https://www.youtube.com/watch?v=4NRXx6U8ABQ',
  },
  {
    videoId: 'kJQP7kiw5Fk',
    title: 'Luis Fonsi - Despacito ft. Daddy Yankee',
    author: 'LuisFonsiVEVO',
    thumbnailUrl: 'https://i.ytimg.com/vi/kJQP7kiw5Fk/hqdefault.jpg',
    watchUrl: 'https://www.youtube.com/watch?v=kJQP7kiw5Fk',
  },
];

function colorForPct(pct: number): string {
  if (pct >= 82) return '#F5B700';
  if (pct >= 68) return '#10B981';
  if (pct >= 48) return '#3B82F6';
  return '#FF4D5A';
}

function judgmentForPct(pct: number): Judgment {
  if (pct >= 78) return 'PERFECT';
  if (pct >= 62) return 'SUPER';
  if (pct >= 46) return 'GOOD';
  if (pct >= 28) return 'OK';
  return 'X';
}

function smoothPoseCoords(prev: PoseCoords | null, cur: PoseCoords, prevWeight = 0.35): PoseCoords {
  if (!prev) return cur;
  const curWeight = 1 - prevWeight;
  const out = { ...cur };
  for (const k of POSE_KEYS) {
    out[k] = [
      prev[k][0] * prevWeight + cur[k][0] * curWeight,
      prev[k][1] * prevWeight + cur[k][1] * curWeight,
    ];
  }
  out.torsoLean = prev.torsoLean * prevWeight + cur.torsoLean * curWeight;
  out.hipShift = prev.hipShift * prevWeight + cur.hipShift * curWeight;
  return out;
}

export function YouTubeCompareView({ onSaveCustomSong }: YouTubeCompareViewProps = {}) {
  // Selection stage state
  const [viewMode, setViewMode] = useState<'picker' | 'stage' | 'results'>('picker');
  const [savedToSite, setSavedToSite] = useState(false);
  const [compareMode, setCompareMode] = useState<'youtube' | 'direct'>('youtube');
  const [inputUrl, setInputUrl] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<YouTubeVideoMeta[]>([]);
  const [searchArtist, setSearchArtist] = useState<YouTubeArtistMeta | null>(null);
  const [searchNextToken, setSearchNextToken] = useState<string | null>(null);
  const [loadingMoreSearch, setLoadingMoreSearch] = useState(false);
  const [searching, setSearching] = useState(false);
  const [resolvingUrl, setResolvingUrl] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);

  // Selected video & AI analysis
  const [selectedVideo, setSelectedVideo] = useState<YouTubeVideoMeta | null>(null);
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [localVideoName, setLocalVideoName] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AiChoreoAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);
  const [analyzeStageLabel, setAnalyzeStageLabel] = useState('IA analisando coreografia...');
  const [analyzeMappedSteps, setAnalyzeMappedSteps] = useState<number | undefined>(undefined);
  const [analyzeTotalSteps, setAnalyzeTotalSteps] = useState<number | undefined>(undefined);
  const [analyzeFromCache, setAnalyzeFromCache] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  // Camera & tracking state
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [trackingState, setTrackingState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [bodyInFrame, setBodyInFrame] = useState(false);
  const [framingStatus, setFramingStatus] = useState<FramingStatus>('missing');
  const [mirrorUser, setMirrorUser] = useState(true);
  const [showSync, setShowSync] = useState(false);
  const [syncOffsetMs, setSyncOffsetMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoTimeSec, setVideoTimeSec] = useState(0);
  const [videoDurationSec, setVideoDurationSec] = useState(0);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [liveCoachPose, setLiveCoachPose] = useState<PoseCoords | null>(null);
  const [capturedCount, setCapturedCount] = useState(0);
  const [capturedSteps, setCapturedSteps] = useState<ChoreographyStep[]>([]);
  const [upperBodyOnly, setUpperBodyOnly] = useState(false);
  const [coachMode, setCoachMode] = useState<'solo' | 'duo'>('solo');

  // Live comparison metrics
  const [liveMatch, setLiveMatch] = useState({
    overallPct: 0,
    armsPct: 0,
    legsPct: 0,
    symmetryPct: 0,
    refTracked: false,
  });
  const [judgmentFlash, setJudgmentFlash] = useState<{ id: number; label: Judgment; pct: number } | null>(null);

  // Results & AI Coaching
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [aiFeedback, setAiFeedback] = useState<AiFeedback | null>(null);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Refs for DOM & MediaPipe loops
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const refOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const camOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const userLandmarkerRef = useRef<PoseLandmarker | null>(null);
  const refLandmarkerRef = useRef<PoseLandmarker | null>(null);
  const userLmRef = useRef<NormalizedLandmark[] | null>(null);
  const refLmRef = useRef<NormalizedLandmark[] | null>(null);
  const userLeftTrail = useRef<HandTrailPoint[]>([]);
  const userRightTrail = useRef<HandTrailPoint[]>([]);
  const refLeftTrail = useRef<HandTrailPoint[]>([]);
  const refRightTrail = useRef<HandTrailPoint[]>([]);
  const lastCamTimeRef = useRef(-1);
  const lastRefTimeRef = useRef(-1);
  const smoothedPctRef = useRef(0);
  const lastUiPushRef = useRef(0);
  const capturedStepsRef = useRef<ChoreographyStep[]>([]);
  const pendingCaptureRef = useRef<{ startTime: number; startFrame: CustomPoseFrame } | null>(null);
  const lastCapturedAtRef = useRef(-1);
  const lastCoachPushRef = useRef(0);
  const lastSmoothedPoseRef = useRef<PoseCoords | null>(null);

  // Session accumulation refs
  const statsRef = useRef({
    samples: 0,
    sumOverall: 0,
    sumArms: 0,
    sumLegs: 0,
    sumSym: 0,
    bestPct: 0,
    perfectCount: 0,
    superCount: 0,
    goodCount: 0,
    okCount: 0,
    missCount: 0,
    lastStepIdx: -1,
    stepBestPct: 0,
    lastDirectJudgeMs: 0,
    moveScores: new Map<MoveId, { sum: number; count: number }>(),
  });

  const mirrorRef = useRef(mirrorUser);
  const syncOffsetRef = useRef(syncOffsetMs);
  const analysisRef = useRef(analysis);
  const compareModeRef = useRef(compareMode);
  const isPlayingRef = useRef(isPlaying);
  const viewModeRef = useRef(viewMode);
  const videoDurationRef = useRef(videoDurationSec);
  const upperBodyRef = useRef(upperBodyOnly);
  mirrorRef.current = mirrorUser;
  syncOffsetRef.current = syncOffsetMs;
  analysisRef.current = analysis;
  compareModeRef.current = compareMode;
  isPlayingRef.current = isPlaying;
  viewModeRef.current = viewMode;
  videoDurationRef.current = videoDurationSec;
  upperBodyRef.current = upperBodyOnly;

  const captureVideoDuration = useCallback((rawSec: number | undefined | null) => {
    if (!rawSec || !Number.isFinite(rawSec) || rawSec < 5) return;
    const rounded = Math.min(900, Math.round(rawSec));
    if (Math.abs(videoDurationRef.current - rounded) >= 1) {
      videoDurationRef.current = rounded;
      setVideoDurationSec(rounded);
    }
  }, []);

  const resetStats = () => {
    smoothedPctRef.current = 0;
    statsRef.current = {
      samples: 0,
      sumOverall: 0,
      sumArms: 0,
      sumLegs: 0,
      sumSym: 0,
      bestPct: 0,
      perfectCount: 0,
      superCount: 0,
      goodCount: 0,
      okCount: 0,
      missCount: 0,
      lastStepIdx: -1,
      stepBestPct: 0,
      lastDirectJudgeMs: performance.now(),
      moveScores: new Map(),
    };
    capturedStepsRef.current = [];
    pendingCaptureRef.current = null;
    lastCapturedAtRef.current = -1;
    lastSmoothedPoseRef.current = null;
    setCapturedCount(0);
    setCapturedSteps([]);
    setLiveCoachPose(null);
    setJudgmentFlash(null);
    setLiveMatch({ overallPct: 0, armsPct: 0, legsPct: 0, symmetryPct: 0, refTracked: false });
    setActiveStepIdx(0);
    setVideoTimeSec(0);
  };

  const clearCapturedSteps = () => {
    capturedStepsRef.current = [];
    pendingCaptureRef.current = null;
    lastCapturedAtRef.current = -1;
    lastSmoothedPoseRef.current = null;
    setCapturedCount(0);
    setCapturedSteps([]);
    setSavedToSite(false);
  };

  // Cleanup local video URL on unmount
  useEffect(() => {
    return () => {
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    };
  }, [localVideoUrl]);

  // Resolve pasted YouTube link (works with backend OR statically on GitHub Pages!)
  const handleLoadUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inputUrl.trim();
    if (!raw) return;
    setPickerError(null);
    setResolvingUrl(true);
    try {
      const isGithub = window.location.hostname.endsWith('github.io');
      if (!isGithub) {
        try {
          const res = await fetch(`/api/youtube/oembed?url=${encodeURIComponent(raw)}`);
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('application/json')) {
            const data = (await res.json()) as { ok: boolean; video?: YouTubeVideoMeta; message?: string };
            if (data.ok && data.video) {
              await openYouTubeVideo(data.video);
              return;
            }
          }
        } catch {
          // Fall through to client-side resolution
        }
      }
      const video = await resolveYouTubeOEmbedClient(raw);
      if (!video) {
        setPickerError('Link inválido. Cole uma URL do YouTube (ex.: youtube.com/watch?v=... ou youtu.be/...).');
        return;
      }
      await openYouTubeVideo(video);
    } finally {
      setResolvingUrl(false);
    }
  };

  // Real YouTube search via backend API, with verified preset fallback on static hosts (GitHub Pages)
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setPickerError(null);
    setSearching(true);
    setSearchResults([]);
    setSearchArtist(null);
    setSearchNextToken(null);
    const runPresetFallback = (note: string) => {
      const presetMatches = searchPresetYouTubeSongs(q, 80).map((p) => ({
        videoId: p.videoId,
        title: p.title,
        author: p.artist,
        thumbnailUrl: p.thumbnailUrl,
        watchUrl: p.watchUrl,
      }));
      if (presetMatches.length > 0) {
        setSearchResults(presetMatches);
        setPickerError(note);
      } else {
        setPickerError('Nenhum vídeo pronto encontrado para esse nome. Cole o link do YouTube no campo acima!');
      }
    };
    try {
      if (window.location.hostname.endsWith('github.io')) {
        runPresetFallback('Mostrando todos os vídeos verificados encontrados. Para outras músicas, cole o link do YouTube acima!');
        return;
      }
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}`);
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        runPresetFallback('Busca online indisponível sem servidor — mostrando vídeos verificados.');
        return;
      }
      const data = (await res.json()) as YouTubeSearchResponse;
      if (!data.ok || !data.results || data.results.length === 0) {
        runPresetFallback(data.message || 'Nenhum vídeo extra encontrado — mostrando sugestões verificadas.');
        return;
      }
      setSearchResults(data.results);
      setSearchArtist(data.artist ?? null);
      setSearchNextToken(data.nextToken ?? null);
    } catch {
      runPresetFallback('Busca online indisponível — mostrando vídeos verificados.');
    } finally {
      setSearching(false);
    }
  };

  const handleLoadMoreSearch = async () => {
    if (!searchNextToken || loadingMoreSearch) return;
    setLoadingMoreSearch(true);
    try {
      const res = await fetch(`/api/youtube/search?token=${encodeURIComponent(searchNextToken)}`);
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        setSearchNextToken(null);
        return;
      }
      const data = (await res.json()) as YouTubeSearchResponse;
      if (data.ok && Array.isArray(data.results) && data.results.length > 0) {
        setSearchResults((prev) => {
          const seen = new Set(prev.map((v) => v.videoId));
          return [...prev, ...data.results!.filter((v) => !seen.has(v.videoId))];
        });
        setSearchNextToken(data.nextToken ?? null);
      } else {
        setSearchNextToken(null);
      }
    } catch {
      setSearchNextToken(null);
    } finally {
      setLoadingMoreSearch(false);
    }
  };

  // Request Gemini AI to watch the YouTube video & extract real choreography poses (with instant cache)
  const runAiChoreoAnalysis = async (video: YouTubeVideoMeta, overrideDurationSec?: number) => {
    setAnalyzing(true);
    setAnalyzeProgress(10);
    setAnalyzeStageLabel('Verificando cache...');
    setAnalyzeMappedSteps(undefined);
    setAnalyzeTotalSteps(undefined);
    setAnalyzeFromCache(false);
    setAnalyzeError(null);
    setAnalysis(null);
    const dur =
      overrideDurationSec && overrideDurationSec >= 15
        ? Math.min(420, Math.round(overrideDurationSec))
        : videoDurationRef.current >= 15
        ? Math.min(420, Math.round(videoDurationRef.current))
        : 180;
    try {
      const result = await generateAiChoreo({
        videoId: video.videoId,
        title: video.title,
        author: video.author,
        durationSec: dur,
        thumbnailUrl: video.thumbnailUrl,
        onProgress: (info) => {
          setAnalyzeProgress(info.pct);
          setAnalyzeStageLabel(info.label);
          setAnalyzeMappedSteps(info.mappedSteps);
          setAnalyzeTotalSteps(info.totalSteps);
          setAnalyzeFromCache(Boolean(info.fromCache));
        },
      });
      if (!result.ok) {
        setAnalyzeError(result.message);
        return;
      }
      setAnalysis({
        bpm: result.record.bpm,
        style: result.record.style,
        difficulty: result.record.difficulty,
        coachSummary: result.record.coachSummary,
        signatureMoves: result.record.signatureMoves,
        videoAnalyzed: result.record.videoAnalyzed,
        source: result.record.source,
        steps: result.record.steps,
      });
      await new Promise((r) => window.setTimeout(r, result.fromCache ? 450 : 260));
    } finally {
      setAnalyzing(false);
      setAnalyzeProgress(0);
      setAnalyzeFromCache(false);
      setAnalyzeMappedSteps(undefined);
      setAnalyzeTotalSteps(undefined);
    }
  };

  const openYouTubeVideo = async (video: YouTubeVideoMeta) => {
    resetStats();
    videoDurationRef.current = 0;
    setVideoDurationSec(0);
    setSavedToSite(false);
    setCompareMode('youtube');
    setSelectedVideo(video);
    setViewMode('stage');
    setSummary(null);
    setAiFeedback(null);
    setFeedbackError(null);
    runAiChoreoAnalysis(video);
  };

  const buildCurrentExportBundle = (): { song: Song; record: AiChoreoRecord } | null => {
    if (compareMode === 'direct' && capturedStepsRef.current.length >= 2) {
      const steps = capturedStepsRef.current.map((s, idx) => ({ ...s, index: idx }));
      const totalDur = Math.max(
        20,
        Math.round(videoDurationRef.current || getChoreoCycleDuration(steps))
      );
      const cleanTitle = (localVideoName || 'Coreografia MP4').replace(/\.[^.]+$/, '').slice(0, 60);
      const safeId = `mp4-${Date.now().toString(36).slice(-6)}`;
      const record: AiChoreoRecord = {
        youtubeTitle: cleanTitle,
        youtubeAuthor: 'MP4 capturado',
        durationSec: totalDur,
        videoAnalyzed: true,
        source: 'mp4_skeleton',
        bpm: 116,
        style: 'Captura Real',
        difficulty: 'Médio',
        coachSummary: `Coreografia copiada frame a frame de "${cleanTitle}" (${steps.length} passos reais).`,
        steps,
        generatedAt: Date.now(),
      };
      const song: Song = {
        id: safeId,
        title: cleanTitle,
        artist: 'MP4 capturado',
        genre: 'Captura Real',
        edition: 'Vídeo Real',
        editionGroup: 'Clássicos',
        bpm: 116,
        durationSec: totalDur,
        difficulty: 'Médio',
        accentColor: '#F5B700',
        secondaryColor: '#121620',
        svgTheme: 'neon',
        musicStyle: 'synth',
        description: record.coachSummary,
        aiGenerated: true,
        steps,
      };
      return { song, record };
    }

    if (!selectedVideo || !analysis) return null;
    const realDuration =
      videoDurationRef.current >= 10 ? Math.min(900, Math.round(videoDurationRef.current)) : undefined;
    const record: AiChoreoRecord = {
      youtubeVideoId: selectedVideo.videoId,
      youtubeTitle: selectedVideo.title,
      youtubeAuthor: selectedVideo.author,
      youtubeThumbnail: selectedVideo.thumbnailUrl,
      durationSec: realDuration,
      videoAnalyzed: Boolean(analysis.videoAnalyzed),
      source: analysis.source ?? (analysis.videoAnalyzed ? 'youtube_video' : 'ai_text'),
      bpm: analysis.bpm,
      style: analysis.style,
      difficulty: analysis.difficulty,
      coachSummary: analysis.coachSummary,
      signatureMoves: analysis.signatureMoves,
      steps: analysis.steps,
      generatedAt: Date.now(),
    };
    const song = buildCustomSongFromYouTube(selectedVideo, record, realDuration);
    return { song, record };
  };

  const handleSaveToCatalog = () => {
    if (!onSaveCustomSong) return;
    const bundle = buildCurrentExportBundle();
    if (!bundle) return;
    onSaveCustomSong(bundle.song, bundle.record);
    setSavedToSite(true);
  };

  const handleExportCurrent = () => {
    const bundle = buildCurrentExportBundle();
    if (!bundle) return;
    exportChoreoJson(bundle.song, bundle.record);
  };

  const handleSelectLocalVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    const url = URL.createObjectURL(file);
    resetStats();
    videoDurationRef.current = 0;
    setVideoDurationSec(0);
    setCompareMode('direct');
    setSelectedVideo(null);
    setAnalysis(null);
    setAnalyzeError(null);
    setLocalVideoUrl(url);
    setLocalVideoName(file.name);
    setViewMode('stage');
    setSummary(null);
    setAiFeedback(null);
    setFeedbackError(null);
    e.target.value = '';
  };

  const stopCameraAndModels = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraReady(false);
    userLandmarkerRef.current?.close();
    userLandmarkerRef.current = null;
    refLandmarkerRef.current?.close();
    refLandmarkerRef.current = null;
  }, []);

  // Boot camera + MediaPipe PoseLandmarker(s) when entering stage
  useEffect(() => {
    if (viewMode !== 'stage') {
      stopCameraAndModels();
      return;
    }

    let cancelled = false;
    const init = async () => {
      setCameraError(null);
      setTrackingState('loading');

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Navegador sem suporte à câmera.');
        setTrackingState('error');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (camVideoRef.current) {
          camVideoRef.current.srcObject = stream;
          await camVideoRef.current.play().catch(() => {});
        }
        setCameraReady(true);

        const userLm = await createPoseLandmarker();
        if (cancelled) {
          userLm.close();
          return;
        }
        userLandmarkerRef.current = userLm;

        if (compareModeRef.current === 'direct') {
          const refLm = await createPoseLandmarker();
          if (cancelled) {
            refLm.close();
            return;
          }
          refLandmarkerRef.current = refLm;
        }
        setTrackingState('ready');
      } catch {
        if (!cancelled) {
          setCameraError('Permita o uso da câmera para a IA comparar seus movimentos.');
          setTrackingState('error');
        }
      }
    };

    init();
    return () => {
      cancelled = true;
      stopCameraAndModels();
    };
  }, [viewMode, compareMode, stopCameraAndModels]);

  // Mount YouTube IFrame Player in YouTube mode
  useEffect(() => {
    if (viewMode !== 'stage' || compareMode !== 'youtube' || !selectedVideo) return;
    let active = true;

    loadYouTubeIframeApi().then(() => {
      if (!active || !ytContainerRef.current || !window.YT?.Player) return;
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // Ignore teardown issues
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
        videoId: selectedVideo.videoId,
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
            configureYouTubeIframe(ev.target ?? ytPlayerRef.current);
            try {
              ev.target?.setVolume?.(100);
              ev.target?.unMute?.();
            } catch {
              // Ignore
            }
            captureVideoDuration(ev.target?.getDuration?.());
          },
          onStateChange: (ev) => {
            captureVideoDuration(ev.target?.getDuration?.() ?? ytPlayerRef.current?.getDuration?.());
            // 1 = playing, 2 = paused, 0 = ended
            setIsPlaying(ev.data === 1);
            if (ev.data === 0) {
              finishAndAnalyze();
            }
          },
          onError: () => {
            setAnalyzeError('O YouTube bloqueou a reprodução incorporada deste vídeo. Tente outro link ou use um MP4.');
          },
        },
      });
      ytPlayerRef.current = player;
      configureYouTubeIframe(player);
    });

    return () => {
      active = false;
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // Ignore teardown issues
      }
      ytPlayerRef.current = null;
      if (ytContainerRef.current) {
        ytContainerRef.current.innerHTML = '';
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, compareMode, selectedVideo?.videoId]);

  const recordJudgment = useCallback((pct: number, move?: MoveId) => {
    const label = judgmentForPct(pct);
    const st = statsRef.current;
    if (label === 'PERFECT') st.perfectCount++;
    else if (label === 'SUPER') st.superCount++;
    else if (label === 'GOOD') st.goodCount++;
    else if (label === 'OK') st.okCount++;
    else st.missCount++;

    if (move) {
      const cur = st.moveScores.get(move) ?? { sum: 0, count: 0 };
      cur.sum += pct;
      cur.count += 1;
      st.moveScores.set(move, cur);
    }

    setJudgmentFlash({ id: Date.now() + Math.random(), label, pct });
  }, []);

  const finishAndAnalyze = useCallback(async () => {
    try {
      ytPlayerRef.current?.pauseVideo();
      localVideoRef.current?.pause();
    } catch {
      // Ignore pause errors
    }
    setIsPlaying(false);

    const st = statsRef.current;
    const avg = (sum: number) => (st.samples > 0 ? Math.round(sum / st.samples) : 0);

    const worstMoves = Array.from(st.moveScores.entries())
      .map(([id, v]) => ({ id, avg: v.sum / v.count }))
      .sort((a, b) => a.avg - b.avg)
      .slice(0, 3)
      .map((item) => MOVE_DEFINITIONS[item.id]?.label ?? item.id);

    const result: SessionSummary = {
      videoTitle:
        compareModeRef.current === 'direct'
          ? localVideoName || 'Vídeo local MP4'
          : selectedVideo?.title || 'Vídeo do YouTube',
      mode: compareModeRef.current,
      avgMatchPct: avg(st.sumOverall),
      bestMatchPct: Math.round(st.bestPct),
      armsPct: avg(st.sumArms),
      legsPct: avg(st.sumLegs),
      symmetryPct: avg(st.sumSym),
      perfectCount: st.perfectCount,
      superCount: st.superCount,
      goodCount: st.goodCount,
      missCount: st.missCount,
      worstMoves,
    };

    setSummary(result);
    setViewMode('results');
    setLoadingFeedback(true);
    setFeedbackError(null);
    setAiFeedback(null);

    const buildLocalFeedback = (): AiFeedback => ({
      headline:
        result.avgMatchPct >= 75
          ? 'Show de sincronia!'
          : result.avgMatchPct >= 50
          ? 'Ótimo ritmo!'
          : 'Bom começo, continue praticando!',
      strength:
        result.armsPct >= result.legsPct
          ? `Seus braços lideraram com ${result.armsPct}% de precisão.`
          : `Suas pernas mandaram bem com ${result.legsPct}% de precisão.`,
      tips: [
        result.worstMoves.length > 0
          ? `Treine em câmera lenta: ${result.worstMoves[0]}.`
          : 'Mantenha o corpo inteiro enquadrado na câmera.',
        result.symmetryPct < 70
          ? 'Tente equilibrar melhor a amplitude entre o lado esquerdo e direito.'
          : 'Aumente a energia no refrão para chegar ao Megastar!',
      ],
    });

    try {
      if (window.location.hostname.endsWith('github.io')) {
        setAiFeedback(buildLocalFeedback());
        return;
      }
      const res = await fetch('/api/ai/dance-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result),
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        setAiFeedback(buildLocalFeedback());
        return;
      }
      const data = (await res.json()) as { ok: boolean; feedback?: AiFeedback; message?: string };
      if (!data.ok || !data.feedback) {
        setAiFeedback(buildLocalFeedback());
      } else {
        setAiFeedback(data.feedback);
      }
    } catch {
      setAiFeedback(buildLocalFeedback());
    } finally {
      setLoadingFeedback(false);
    }
  }, [localVideoName, selectedVideo?.title]);

  // Main real-time pose comparison loop (both YouTube + IA and Direct MP4 dual skeleton)
  useEffect(() => {
    if (viewMode !== 'stage') return;
    let rafId = 0;

    const loop = (now: number) => {
      const mode = compareModeRef.current;
      const camVideo = camVideoRef.current;
      const camCanvas = camOverlayRef.current;

      // Sync canvas backing size
      if (camCanvas) {
        const r = camCanvas.getBoundingClientRect();
        const w = Math.max(1, Math.round(r.width));
        const h = Math.max(1, Math.round(r.height));
        if (camCanvas.width !== w || camCanvas.height !== h) {
          camCanvas.width = w;
          camCanvas.height = h;
        }
      }

      // Track current video timestamp & real duration
      let tSec = 0;
      let playingNow = isPlayingRef.current;
      if (mode === 'youtube' && ytPlayerRef.current) {
        try {
          tSec = ytPlayerRef.current.getCurrentTime?.() || 0;
          captureVideoDuration(ytPlayerRef.current.getDuration?.());
          const pState = ytPlayerRef.current.getPlayerState?.();
          playingNow = pState === 1;
        } catch {
          // Player still booting
        }
      } else if (mode === 'direct' && localVideoRef.current) {
        tSec = localVideoRef.current.currentTime || 0;
        captureVideoDuration(localVideoRef.current.duration);
        playingNow = !localVideoRef.current.paused && !localVideoRef.current.ended;
      }

      // Detect pose on user's camera
      if (camVideo && camVideo.readyState >= 2 && userLandmarkerRef.current) {
        if (camVideo.currentTime !== lastCamTimeRef.current) {
          lastCamTimeRef.current = camVideo.currentTime;
          try {
            const res = userLandmarkerRef.current.detectForVideo(camVideo, now);
            userLmRef.current = res.landmarks[0] ?? null;
          } catch {
            // Keep last valid pose
          }
        }
      }

      // Detect pose on reference MP4 video (Direct mode!)
      let refTracked = false;
      if (mode === 'direct') {
        const refVideo = localVideoRef.current;
        const refCanvas = refOverlayRef.current;
        if (refCanvas) {
          const r = refCanvas.getBoundingClientRect();
          const w = Math.max(1, Math.round(r.width));
          const h = Math.max(1, Math.round(r.height));
          if (refCanvas.width !== w || refCanvas.height !== h) {
            refCanvas.width = w;
            refCanvas.height = h;
          }
        }

        if (refVideo && refVideo.readyState >= 2 && refLandmarkerRef.current) {
          if (refVideo.currentTime !== lastRefTimeRef.current) {
            lastRefTimeRef.current = refVideo.currentTime;
            try {
              const res = refLandmarkerRef.current.detectForVideo(refVideo, now);
              refLmRef.current = res.landmarks[0] ?? null;
            } catch {
              // Keep last reference pose
            }
          }
        }

        if (refLmRef.current && refCanvas) {
          refTracked = true;
          const rawCoachCoords = landmarksToPoseCoords(refLmRef.current, false);
          const coachCoords = rawCoachCoords
            ? smoothPoseCoords(lastSmoothedPoseRef.current, rawCoachCoords, 0.35)
            : null;
          if (coachCoords) {
            lastSmoothedPoseRef.current = coachCoords;
            if (now - lastCoachPushRef.current > 45) {
              lastCoachPushRef.current = now;
              setLiveCoachPose(coachCoords);
            }
          }

          // Sample real video dancer poses at 0.6s intervals (capped at 120 steps for localStorage safety)
          if (
            playingNow &&
            coachCoords &&
            capturedStepsRef.current.length < 120 &&
            tSec - lastCapturedAtRef.current >= 0.6
          ) {
            lastCapturedAtRef.current = tSec;
            const frame = poseCoordsToCustomFrame(coachCoords);
            if (!pendingCaptureRef.current) {
              pendingCaptureRef.current = { startTime: tSec, startFrame: frame };
            } else {
              const idx = capturedStepsRef.current.length;
              const startTime = pendingCaptureRef.current.startTime;
              const dur = Math.max(0.6, Math.min(4.0, tSec - startTime));
              capturedStepsRef.current.push({
                index: idx,
                beat: Math.round((startTime * 116) / 60),
                timeSec: Number(startTime.toFixed(1)),
                durationSec: Number(dur.toFixed(1)),
                move: 'hip_sway',
                label: `Passo ${idx + 1}`,
                tip: 'Copie exatamente o movimento capturado do vídeo.',
                section: idx < 4 ? 'Intro' : 'Vídeo',
                customPose: {
                  start: pendingCaptureRef.current.startFrame,
                  end: frame,
                },
              });
              pendingCaptureRef.current = { startTime: tSec, startFrame: frame };
              setCapturedCount(capturedStepsRef.current.length);
              setCapturedSteps([...capturedStepsRef.current]);
            }
          }

          const ctx = refCanvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, refCanvas.width, refCanvas.height);
            const lw = refLmRef.current[15];
            const rw = refLmRef.current[16];
            if (lw && rw) {
              refLeftTrail.current.push({ x: lw.x * refCanvas.width, y: lw.y * refCanvas.height, alpha: 1 });
              refRightTrail.current.push({ x: rw.x * refCanvas.width, y: rw.y * refCanvas.height, alpha: 1 });
              if (refLeftTrail.current.length > 6) refLeftTrail.current.shift();
              if (refRightTrail.current.length > 6) refRightTrail.current.shift();
            }
            refLeftTrail.current.forEach((p) => (p.alpha *= 0.8));
            refRightTrail.current.forEach((p) => (p.alpha *= 0.8));
            drawKinectSkeleton(
              ctx,
              refLmRef.current,
              refCanvas.width,
              refCanvas.height,
              '#F5B700',
              refLeftTrail.current,
              refRightTrail.current,
              false
            );
          }
        }
      }

      // Compute pose match score (either direct video skeleton vs user, OR real video-extracted pose vs user!)
      let matchResult = null;
      let currentStep: ChoreographyStep | undefined;
      let currentIdx = 0;
      let currentEvalKey = 0;

      const syncedTSec = Math.max(0, tSec + syncOffsetRef.current / 1000);

      if (mode === 'youtube' && analysisRef.current && analysisRef.current.steps.length > 0) {
        const steps = analysisRef.current.steps;
        const cycleSec = getChoreoCycleDuration(steps);
        const cycleIdx = Math.floor(syncedTSec / cycleSec);
        const loopedT = syncedTSec % cycleSec;
        const foundIdx = steps.findIndex((s) => loopedT >= s.timeSec && loopedT < s.timeSec + s.durationSec);
        const fallbackIdx = steps.findIndex((s) => loopedT < s.timeSec + s.durationSec);
        currentIdx = foundIdx >= 0 ? foundIdx : fallbackIdx >= 0 ? fallbackIdx : steps.length - 1;
        currentEvalKey = cycleIdx * 1000 + currentIdx;
        currentStep = steps[currentIdx];
        refTracked = true;

        if (userLmRef.current && currentStep) {
          const beatDur = (60 / Math.max(65, analysisRef.current.bpm)) * 2;
          const phase = ((syncedTSec % beatDur) + beatDur) % beatDur / beatDur;
          const targetPose = resolveStepPose(currentStep, phase);
          const targetLm = syntheticPoseToLandmarks(targetPose);
          matchResult = comparePoseLandmarks(targetLm, userLmRef.current, mirrorRef.current, {
            upperBodyOnly: upperBodyRef.current,
          });
        }
      } else if (mode === 'direct' && refLmRef.current && userLmRef.current) {
        matchResult = comparePoseLandmarks(refLmRef.current, userLmRef.current, mirrorRef.current, {
          upperBodyOnly: upperBodyRef.current,
        });
      }

      if (matchResult) {
        smoothedPctRef.current = smoothedPctRef.current * 0.72 + matchResult.overallPct * 0.28;
      }
      const displayPct = Math.round(smoothedPctRef.current);

      // Record live stats & trigger step judgments while playing
      if (playingNow && matchResult) {
        const st = statsRef.current;
        st.samples++;
        st.sumOverall += matchResult.overallPct;
        st.sumArms += matchResult.armsPct;
        st.sumLegs += matchResult.legsPct;
        st.sumSym += matchResult.symmetryPct;
        st.bestPct = Math.max(st.bestPct, matchResult.overallPct);
        st.stepBestPct = Math.max(st.stepBestPct, matchResult.overallPct);

        if (mode === 'youtube' && currentStep) {
          if (st.lastStepIdx >= 0 && st.lastStepIdx !== currentEvalKey) {
            const prevStepIdx = st.lastStepIdx % 1000;
            const prevStep = analysisRef.current?.steps[prevStepIdx];
            recordJudgment(Math.round(st.stepBestPct), prevStep?.move);
            st.stepBestPct = 0;
          }
          st.lastStepIdx = currentEvalKey;
        } else if (mode === 'direct') {
          if (now - st.lastDirectJudgeMs >= 3000) {
            st.lastDirectJudgeMs = now;
            recordJudgment(Math.round(st.stepBestPct));
            st.stepBestPct = 0;
          }
        }
      }

      // Draw user's live Kinect skeleton on camera PiP colored by match accuracy!
      if (camCanvas && userLmRef.current) {
        const ctx = camCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, camCanvas.width, camCanvas.height);
          const skeletonColor = matchResult ? colorForPct(displayPct) : '#3B82F6';
          const lw = userLmRef.current[15];
          const rw = userLmRef.current[16];
          if (lw && rw) {
            const lx = (1 - lw.x) * camCanvas.width;
            const ly = lw.y * camCanvas.height;
            const rx = (1 - rw.x) * camCanvas.width;
            const ry = rw.y * camCanvas.height;
            userLeftTrail.current.push({ x: lx, y: ly, alpha: 1 });
            userRightTrail.current.push({ x: rx, y: ry, alpha: 1 });
            if (userLeftTrail.current.length > 6) userLeftTrail.current.shift();
            if (userRightTrail.current.length > 6) userRightTrail.current.shift();
          }
          userLeftTrail.current.forEach((p) => (p.alpha *= 0.8));
          userRightTrail.current.forEach((p) => (p.alpha *= 0.8));
          drawKinectSkeleton(
            ctx,
            userLmRef.current,
            camCanvas.width,
            camCanvas.height,
            skeletonColor,
            userLeftTrail.current,
            userRightTrail.current,
            true
          );
        }
      } else if (camCanvas) {
        camCanvas.getContext('2d')?.clearRect(0, 0, camCanvas.width, camCanvas.height);
      }

      // Throttle React state updates (~8 fps) for silky-smooth mobile performance
      if (now - lastUiPushRef.current > 120) {
        lastUiPushRef.current = now;
        const nextFraming = getFramingStatus(userLmRef.current, upperBodyRef.current);
        setFramingStatus(nextFraming);
        setBodyInFrame(nextFraming === 'perfect');
        setVideoTimeSec(tSec);
        if (mode === 'youtube') {
          setActiveStepIdx(currentIdx);
        }
        if (matchResult) {
          setLiveMatch({
            overallPct: displayPct,
            armsPct: matchResult.armsPct,
            legsPct: matchResult.legsPct,
            symmetryPct: matchResult.symmetryPct,
            refTracked,
          });
        } else {
          setLiveMatch((prev) => (prev.refTracked === refTracked ? prev : { ...prev, refTracked }));
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [viewMode, recordJudgment, captureVideoDuration]);

  const handleTogglePlay = () => {
    if (compareMode === 'youtube') {
      if (isPlaying) ytPlayerRef.current?.pauseVideo();
      else ytPlayerRef.current?.playVideo();
    } else if (localVideoRef.current) {
      if (localVideoRef.current.paused) {
        localVideoRef.current.play().catch(() => {});
        setIsPlaying(true);
      } else {
        localVideoRef.current.pause();
        setIsPlaying(false);
      }
    }
  };

  const handleRestart = () => {
    resetStats();
    if (compareMode === 'youtube') {
      ytPlayerRef.current?.seekTo(0, true);
      ytPlayerRef.current?.playVideo();
    } else if (localVideoRef.current) {
      localVideoRef.current.currentTime = 0;
      localVideoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const currentStep = analysis?.steps[activeStepIdx];
  const matchColor = colorForPct(liveMatch.overallPct);
  const progressPct = videoDurationSec > 0 ? Math.min(100, (videoTimeSec / videoDurationSec) * 100) : 0;

  return (
    <div className="space-y-6 pb-28 md:pb-10">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={handleSelectLocalVideo}
      />

      {/* === PICKER VIEW === */}
      {viewMode === 'picker' && (
        <>
          <section className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5B700]">
              <Sparkles size={14} />
              YouTube + Comparação por IA
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[#F5F7FA]">
              Dance qualquer vídeo com a câmera
            </h1>
            <p className="text-sm text-[#94A3B8] max-w-2xl">
              Cole um link do YouTube ou pesquise uma coreografia para a IA mapear os passos e avaliar sua câmera em tempo real. Para comparar esqueleto-a-esqueleto quadro a quadro, carregue um vídeo MP4 do seu celular.
            </p>
          </section>

          <div className="grid lg:grid-cols-12 gap-4">
            {/* Paste YouTube URL */}
            <form
              onSubmit={handleLoadUrl}
              className="lg:col-span-7 rounded-2xl bg-[#121620] border border-white/10 p-4 sm:p-5 space-y-3"
            >
              <label htmlFor="yt-url" className="flex items-center gap-2 text-sm font-semibold text-[#F5F7FA]">
                <Link2 size={16} className="text-[#FF4D5A]" />
                Colar link do YouTube
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="yt-url"
                  type="text"
                  value={inputUrl}
                  onChange={(e) => setInputUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="flex-1 min-h-[46px] rounded-xl bg-[#0B0D12] border border-white/15 px-3.5 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#FF4D5A]"
                />
                <button
                  type="submit"
                  disabled={resolvingUrl || !inputUrl.trim()}
                  className="min-h-[46px] px-5 rounded-xl bg-[#FF4D5A] text-sm font-semibold text-[#0B0D12] hover:bg-[#FF636E] disabled:opacity-50 transition inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {resolvingUrl ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} fill="currentColor" />}
                  Comparar
                </button>
              </div>
            </form>

            {/* Direct MP4 Dual Skeleton Upload */}
            <div className="lg:col-span-5 rounded-2xl bg-[#121620] border border-[#F5B700]/30 p-4 sm:p-5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#FDE047]">
                  <Video size={16} />
                  MP4 Direto (Esqueleto IA × IA)
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Compara o esqueleto real do dançarino no vídeo com a sua câmera frame a frame (% de braços, pernas e inclinação).
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[46px] w-full rounded-xl bg-[#F5B700] text-sm font-bold text-[#0B0D12] hover:bg-[#FACC15] transition inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload size={16} />
                Escolher vídeo MP4 / WebM
              </button>
            </div>
          </div>

          {/* Search YouTube Dance Videos */}
          <form
            onSubmit={handleSearch}
            className="rounded-2xl bg-[#121620] border border-white/10 p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar coreografia no YouTube (ex: Just Dance Rasputin, Thriller...)"
                  className="w-full min-h-[46px] rounded-xl bg-[#0B0D12] border border-white/15 pl-10 pr-3.5 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !searchQuery.trim()}
                className="min-h-[46px] px-5 rounded-xl bg-[#F5F7FA] text-sm font-semibold text-[#0B0D12] hover:bg-white disabled:opacity-50 transition inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {searching ? <Loader2 size={16} className="animate-spin" /> : <Youtube size={16} />}
                Buscar com IA
              </button>
            </div>

            {pickerError && (
              <div className="rounded-xl bg-[#FF4D5A]/12 border border-[#FF4D5A]/30 px-3.5 py-2.5 text-xs text-[#FCA5A5]">
                {pickerError}
              </div>
            )}

            {searchArtist && (
              <div className="flex items-center gap-3 rounded-xl bg-[#0B0D12] border border-white/12 p-3">
                {searchArtist.avatarUrl && (
                  <img
                    src={searchArtist.avatarUrl}
                    alt={searchArtist.name}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="h-12 w-12 rounded-full object-cover border border-[#3B82F6]/60 bg-black shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#F5F7FA] truncate">{searchArtist.name}</div>
                  <div className="text-[11px] text-[#94A3B8] truncate">
                    {[searchArtist.handle, searchArtist.metaText].filter(Boolean).join(' · ') || 'Canal no YouTube'}
                  </div>
                </div>
                {searchResults.length > 0 && (
                  <span className="text-[11px] text-[#94A3B8] tabular-nums shrink-0">
                    {searchResults.length} vídeos
                  </span>
                )}
              </div>
            )}

            {searchResults.length > 0 && (
              <div className="space-y-3">
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {searchResults.map((vid) => (
                    <button
                      key={vid.videoId}
                      type="button"
                      onClick={() => openYouTubeVideo(vid)}
                      className="group text-left rounded-xl bg-[#0B0D12] border border-white/10 overflow-hidden hover:border-[#FF4D5A]/60 transition cursor-pointer flex flex-col"
                    >
                      <div className="aspect-video bg-gradient-to-br from-[#23192D] via-[#151A26] to-[#0B0D12] overflow-hidden relative">
                        <img
                          src={vid.thumbnailUrl || `/api/youtube/thumb/${vid.videoId}`}
                          alt={vid.title}
                          onError={(e) => {
                            const img = e.currentTarget;
                            const direct = `https://i.ytimg.com/vi/${vid.videoId}/hqdefault.jpg`;
                            if (!img.dataset.triedDirect) {
                              img.dataset.triedDirect = '1';
                              img.src = direct;
                            } else {
                              img.style.display = 'none';
                            }
                          }}
                          className="h-full w-full object-cover group-hover:scale-[1.03] transition"
                        />
                        {vid.durationText && (
                          <span className="absolute bottom-2 left-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                            {vid.durationText}
                          </span>
                        )}
                      </div>
                      <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                        <div className="text-xs font-semibold text-[#F5F7FA] line-clamp-2">{vid.title}</div>
                        <div className="space-y-0.5">
                          <div className="text-[11px] text-[#CBD5E1] truncate">{vid.author}</div>
                          {(vid.viewsText || vid.publishedText) && (
                            <div className="text-[10px] text-[#64748B] truncate">
                              {[vid.viewsText, vid.publishedText].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
                {searchNextToken && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={handleLoadMoreSearch}
                      disabled={loadingMoreSearch}
                      className="min-h-[40px] px-4 rounded-xl bg-white/8 border border-white/15 text-xs font-semibold text-[#F5F7FA] hover:bg-white/14 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
                    >
                      {loadingMoreSearch && <Loader2 size={14} className="animate-spin" />}
                      {loadingMoreSearch ? 'Carregando mais...' : 'Carregar mais vídeos'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </form>

          {/* Verified Ready-to-Dance YouTube Classics */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-[#F5F7FA]">
              Prontos para testar agora
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {VERIFIED_PICKS.map((vid) => (
                <button
                  key={vid.videoId}
                  type="button"
                  onClick={() => openYouTubeVideo(vid)}
                  className="group text-left flex items-center gap-3 rounded-xl bg-[#121620] border border-white/10 p-2.5 hover:border-[#FF4D5A]/50 transition cursor-pointer"
                >
                  <img
                    src={vid.thumbnailUrl}
                    alt={vid.title}
                    referrerPolicy="no-referrer"
                    className="h-16 w-28 rounded-lg object-cover shrink-0 bg-black"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-semibold text-[#F5F7FA] line-clamp-2 group-hover:text-[#FF4D5A] transition">
                      {vid.title}
                    </div>
                    <div className="text-[11px] text-[#94A3B8] truncate">{vid.author}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      {/* === STAGE VIEW === */}
      {viewMode === 'stage' && (
        <div className="space-y-4">
          {/* Compact Top Stage Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setViewMode('picker');
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#121620] border border-white/10 text-xs font-semibold text-[#F5F7FA] hover:bg-white/10 cursor-pointer whitespace-nowrap"
            >
              Trocar vídeo
            </button>

            <div className="text-center min-w-[140px] flex-1 px-2 order-3 sm:order-2 w-full sm:w-auto">
              <div className="text-sm font-bold text-[#F5F7FA] truncate">
                {compareMode === 'direct' ? localVideoName : selectedVideo?.title}
              </div>
              <div className="text-[11px] text-[#94A3B8] truncate">
                {compareMode === 'direct'
                  ? 'Comparação direta IA · Esqueleto × Esqueleto'
                  : analysis
                  ? `${analysis.style} · ${analysis.bpm} BPM · ${analysis.difficulty}`
                  : analyzing
                  ? 'IA analisando coreografia...'
                  : 'YouTube + IA'}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 order-2 sm:order-3">
              <button
                type="button"
                onClick={() => setUpperBodyOnly((v) => !v)}
                title="Alternar pontuação corpo inteiro ou só braços/selfie"
                className={`min-h-[44px] px-2.5 sm:px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  upperBodyOnly
                    ? 'bg-[#10B981]/20 border-[#10B981]/50 text-[#6EE7B7]'
                    : 'bg-[#121620] border-white/10 text-[#94A3B8] hover:text-[#F5F7FA]'
                }`}
              >
                {upperBodyOnly ? 'Braços' : 'Corpo'}
              </button>
              <button
                type="button"
                onClick={() => setCoachMode((m) => (m === 'solo' ? 'duo' : 'solo'))}
                title="Alternar boneco Solo ou Duo"
                className={`min-h-[44px] px-2.5 sm:px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  coachMode === 'duo'
                    ? 'bg-[#06B6D4]/20 border-[#06B6D4]/50 text-[#67E8F9]'
                    : 'bg-[#121620] border-white/10 text-[#94A3B8] hover:text-[#F5F7FA]'
                }`}
              >
                {coachMode === 'duo' ? 'Duo' : 'Solo'}
              </button>
              <button
                type="button"
                onClick={() => setShowSync((v) => !v)}
                title="Ajuste fino de sincronia"
                aria-label="Ajustar sincronia"
                className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition cursor-pointer ${
                  showSync || syncOffsetMs !== 0
                    ? 'bg-[#3B82F6]/22 border-[#3B82F6]/60 text-[#93C5FD]'
                    : 'bg-[#121620] border-white/10 text-[#F5F7FA] hover:bg-white/10'
                }`}
              >
                <SlidersHorizontal size={16} />
              </button>
              <button
                type="button"
                onClick={() => setMirrorUser((m) => !m)}
                title="Espelhar câmera"
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  mirrorUser
                    ? 'bg-white/12 border-white/30 text-[#F5F7FA]'
                    : 'bg-[#121620] border-white/10 text-[#94A3B8]'
                }`}
              >
                <FlipHorizontal2 size={15} />
                <span className="hidden sm:inline">Espelho</span>
              </button>
            </div>
          </div>

          {showSync && (
            <div className="rounded-xl bg-[#121620] border border-white/12 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#CBD5E1]">
                <strong className="text-[#F5F7FA]">Sincronia:</strong> compense atraso de áudio Bluetooth ou câmera
              </span>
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

          {/* Honest Technical Note on YouTube Cross-Origin Mode */}
          {compareMode === 'youtube' && (
            <div className="rounded-xl bg-[#121620] border border-white/10 px-3.5 py-2 text-[11px] text-[#CBD5E1] flex flex-wrap items-center justify-between gap-2">
              <span>
                O YouTube bloqueia leitura direta de pixels; a IA analisa os passos do vídeo para comparar com o esqueleto da sua câmera.
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[#FDE047] font-semibold underline cursor-pointer whitespace-nowrap"
              >
                Usar MP4 direto
              </button>
            </div>
          )}

          {/* Video + Live Camera PiP Split */}
          <div className="grid lg:grid-cols-12 gap-4 items-stretch">
            {/* Reference Video Area */}
            <div className="lg:col-span-8 relative rounded-2xl overflow-hidden bg-black border border-white/12 aspect-video">
              {compareMode === 'youtube' ? (
                <div ref={ytContainerRef} className="h-full w-full" />
              ) : (
                <>
                  <video
                    ref={localVideoRef}
                    src={localVideoUrl ?? undefined}
                    playsInline
                    onLoadedMetadata={(e) => captureVideoDuration(e.currentTarget.duration)}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onEnded={finishAndAnalyze}
                    className="h-full w-full object-contain bg-black"
                  />
                  <canvas
                    ref={refOverlayRef}
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  />
                  <div className="pointer-events-none absolute top-2.5 left-2.5 rounded-lg bg-black/65 border border-[#F5B700]/40 px-2.5 py-1 text-[10px] font-semibold text-[#FDE047]">
                    {liveMatch.refTracked ? 'Esqueleto IA do vídeo' : 'Aguardando dançarino no vídeo'}
                  </div>
                </>
              )}

              {/* Live Just Dance Angled Judgment Burst */}
              {judgmentFlash && (
                <div
                  key={judgmentFlash.id}
                  className="pointer-events-none animate-judgment absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 text-center"
                >
                  <div
                    className="font-display text-4xl sm:text-6xl font-black italic drop-shadow-[0_6px_22px_rgba(0,0,0,0.95)]"
                    style={{
                      color: colorForPct(judgmentFlash.pct),
                      WebkitTextStroke: '1.5px rgba(255,255,255,0.9)',
                    }}
                  >
                    {judgmentFlash.label === 'X' ? 'TENTE!' : `${judgmentFlash.label}!`}
                  </div>
                  <div className="font-mono text-sm font-extrabold text-white drop-shadow tabular-nums">
                    {judgmentFlash.pct}%
                  </div>
                </div>
              )}
            </div>

            {/* Live Camera Sensor & Match Meter */}
            <div className="lg:col-span-4 flex flex-col gap-3">
              <div
                className={`relative rounded-2xl overflow-hidden bg-[#07090D] border-2 aspect-[4/3] lg:aspect-auto lg:flex-1 min-h-[200px] ${
                  bodyInFrame ? 'border-[#10B981]' : 'border-white/15'
                }`}
              >
                <video
                  ref={camVideoRef}
                  playsInline
                  muted
                  autoPlay
                  className="h-full w-full object-cover -scale-x-100"
                />
                <canvas
                  ref={camOverlayRef}
                  className="pointer-events-none absolute inset-0 h-full w-full"
                />
                {cameraReady && !isPlaying && trackingState === 'ready' && (
                  <FramingSilhouette status={framingStatus} />
                )}
                <div className="pointer-events-none absolute top-2 left-2 right-2 flex items-center justify-between text-[10px] font-semibold">
                  <span className={`rounded-md px-2 py-0.5 ${bodyInFrame ? 'bg-[#10B981]/85 text-[#0B0D12]' : 'bg-black/65 text-[#E2E8F0]'}`}>
                    {cameraError
                      ? 'Sem câmera'
                      : trackingState === 'loading'
                      ? 'Preparando IA...'
                      : bodyInFrame
                      ? upperBodyOnly
                        ? 'Braços detectados'
                        : 'Corpo detectado'
                      : upperBodyOnly
                      ? 'Enquadre os ombros'
                      : 'Afaste ~1,5m'}
                  </span>
                  <span className="rounded-md bg-black/65 px-2 py-0.5 text-white font-mono tabular-nums">
                    {videoDurationSec > 0
                      ? `${formatDuration(videoTimeSec)} / ${formatDuration(videoDurationSec)}`
                      : videoTimeSec > 0
                      ? formatDuration(videoTimeSec)
                      : 'Pronto'}
                  </span>
                </div>

                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0D12]/90 p-4 text-center text-xs text-[#FCA5A5] gap-2">
                    <CameraOff size={22} />
                    <span>{cameraError}</span>
                  </div>
                )}

                {!cameraReady && !cameraError && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#0B0D12]/70 text-xs text-[#CBD5E1] gap-2">
                    <Camera size={16} />
                    Ativando câmera...
                  </div>
                )}
              </div>

              {/* Real-Time Similarity Gauge */}
              <div className="rounded-2xl bg-[#121620] border border-white/10 p-3.5 space-y-2.5">
                <div className="flex items-end justify-between">
                  <span className="text-xs font-medium text-[#94A3B8]">Sintonia com a IA</span>
                  <span
                    className="font-mono text-2xl font-extrabold tabular-nums leading-none"
                    style={{ color: liveMatch.overallPct > 0 ? matchColor : '#F5F7FA' }}
                  >
                    {liveMatch.overallPct}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width,background-color] duration-150"
                    style={{ width: `${liveMatch.overallPct}%`, backgroundColor: matchColor }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 pt-0.5 text-center tabular-nums">
                  <div className="rounded-lg bg-[#0B0D12]/70 py-1.5">
                    <div className="font-mono text-xs font-bold text-[#F5F7FA]">{liveMatch.armsPct}%</div>
                    <div className="text-[10px] text-[#94A3B8]">Braços</div>
                  </div>
                  <div className="rounded-lg bg-[#0B0D12]/70 py-1.5">
                    <div className="font-mono text-xs font-bold text-[#F5F7FA]">
                      {upperBodyOnly ? '—' : `${liveMatch.legsPct}%`}
                    </div>
                    <div className="text-[10px] text-[#94A3B8]">
                      {upperBodyOnly ? 'Pernas off' : 'Pernas'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#0B0D12]/70 py-1.5">
                    <div className="font-mono text-xs font-bold text-[#F5F7FA]">{liveMatch.symmetryPct}%</div>
                    <div className="text-[10px] text-[#94A3B8]">Simetria</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Real Video Duration Progress Bar */}
          {videoDurationSec > 0 && (
            <div className="flex items-center gap-3 px-0.5">
              <div className="h-1.5 flex-1 rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full bg-[#FF4D5A] transition-[width] duration-150 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className="font-mono text-xs text-[#CBD5E1] tabular-nums shrink-0">
                {formatDuration(videoTimeSec)} / {formatDuration(videoDurationSec)}
              </span>
            </div>
          )}

          {/* Controls & step summary (video-only mode, no animated doll) */}
          <div className="rounded-2xl bg-[#121620] border border-white/10 p-3.5">
            <div className="space-y-2.5 min-w-0">
              {compareMode === 'direct' ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-[#F5F7FA]">
                      Clonagem real de passos ({capturedCount}/120)
                    </div>
                    {capturedCount > 0 && (
                      <button
                        type="button"
                        onClick={clearCapturedSteps}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white/6 border border-white/12 text-[11px] font-semibold text-[#FCA5A5] hover:bg-[#FF4D5A]/18 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 size={12} />
                        Limpar captura
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#94A3B8]">
                    Captura suavizada a cada 0,6s. Toque em qualquer trecho abaixo para pular no vídeo e revisar o passo capturado.
                  </p>
                  {capturedSteps.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      {capturedSteps.map((seg) => {
                        const isActiveSeg =
                          videoTimeSec >= seg.timeSec && videoTimeSec < seg.timeSec + seg.durationSec;
                        return (
                          <button
                            key={`${seg.index}-${seg.timeSec}`}
                            type="button"
                            onClick={() => {
                              if (localVideoRef.current) {
                                localVideoRef.current.currentTime = seg.timeSec;
                                setVideoTimeSec(seg.timeSec);
                              }
                            }}
                            className={`shrink-0 min-h-[36px] px-2.5 rounded-lg border font-mono text-[11px] font-semibold tabular-nums cursor-pointer transition ${
                              isActiveSeg
                                ? 'bg-[#F5B700] border-[#F5B700] text-[#0B0D12]'
                                : 'bg-[#0B0D12] border-white/12 text-[#CBD5E1] hover:border-[#F5B700]/60'
                            }`}
                          >
                            {formatDuration(seg.timeSec)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {onSaveCustomSong && (
                      <button
                        type="button"
                        onClick={handleSaveToCatalog}
                        disabled={savedToSite || capturedCount < 2}
                        className={`min-h-[42px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                          savedToSite
                            ? 'bg-[#10B981]/20 border-[#10B981]/50 text-[#6EE7B7]'
                            : 'bg-[#F5B700] border-[#F5B700] text-[#0B0D12] hover:bg-[#FACC15]'
                        }`}
                      >
                        {savedToSite ? <Check size={14} /> : <Sparkles size={14} />}
                        {savedToSite
                          ? 'Passos reais salvos no site!'
                          : capturedCount < 2
                          ? 'Dê play no MP4 para capturar passos...'
                          : `Salvar ${capturedCount} passos reais no site`}
                      </button>
                    )}
                    {capturedCount >= 2 && (
                      <button
                        type="button"
                        onClick={handleExportCurrent}
                        className="min-h-[42px] px-3.5 rounded-xl bg-white/8 border border-white/15 text-xs font-medium text-[#E2E8F0] hover:bg-white/14 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download size={14} />
                        Exportar JSON
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  {analyzing && (
                    <AiSyncProgressBar
                      progress={analyzeProgress}
                      label={analyzeStageLabel}
                      accentColor="#3B82F6"
                      mappedSteps={analyzeMappedSteps}
                      totalSteps={analyzeTotalSteps}
                      fromCache={analyzeFromCache}
                      compact
                    />
                  )}
                  {analyzeError && <div className="text-xs text-[#FCA5A5]">{analyzeError}</div>}
                  {!analyzing && currentStep && (
                    <div className="flex items-center gap-3 min-w-0">
                      <MovePictogram move={currentStep.move} color="#3B82F6" isGold={currentStep.isGold} active size={48} />
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#FDE047]">
                          {currentStep.section || 'Passo atual'}
                          {currentStep.lyricHint ? ` · “${currentStep.lyricHint}”` : ''}
                        </div>
                        <div className="font-display text-base font-extrabold italic text-[#F5F7FA] truncate">
                          {currentStep.label || MOVE_DEFINITIONS[currentStep.move].label}
                        </div>
                        <div className="text-xs text-[#94A3B8] truncate">
                          {currentStep.tip || MOVE_DEFINITIONS[currentStep.move].tip}
                        </div>
                      </div>
                    </div>
                  )}
                  {!analyzing && analysis && analysis.steps.length > 0 && (
                    <div className="overflow-hidden">
                      <PictogramConveyor
                        steps={analysis.steps}
                        elapsedSec={Math.max(0, videoTimeSec + syncOffsetMs / 1000)}
                        bpm={analysis.bpm}
                        accentColor="#3B82F6"
                        isPlaying={isPlaying}
                        hasAiChoreo={Boolean(analysis)}
                        compact
                      />
                    </div>
                  )}
                  {!analyzing && analysis?.signatureMoves && analysis.signatureMoves.length > 0 && (
                    <div className="rounded-xl bg-[#0B0D12]/70 border border-white/8 px-3 py-2 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#FDE047]">
                        Passos principais do vídeo
                      </div>
                      <div className="text-xs text-[#E2E8F0]">
                        {analysis.signatureMoves.join(' · ')}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {!analyzing && analysis && selectedVideo && onSaveCustomSong && (
                      <button
                        type="button"
                        onClick={handleSaveToCatalog}
                        disabled={savedToSite}
                        className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                          savedToSite
                            ? 'bg-[#10B981]/20 border-[#10B981]/50 text-[#6EE7B7]'
                            : 'bg-[#F5B700]/18 border-[#F5B700]/45 text-[#FDE047] hover:bg-[#F5B700]/28'
                        }`}
                      >
                        {savedToSite ? <Check size={13} /> : <Sparkles size={13} />}
                        {savedToSite ? 'Salvo no site' : 'Salvar coreografia'}
                      </button>
                    )}
                    {!analyzing && analysis && selectedVideo && (
                      <button
                        type="button"
                        onClick={handleExportCurrent}
                        className="min-h-[40px] px-3.5 rounded-xl bg-white/8 border border-white/15 text-xs font-medium text-[#E2E8F0] hover:bg-white/14 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Download size={13} />
                        Exportar JSON
                      </button>
                    )}
                    {!analyzing && selectedVideo && videoDurationSec >= 15 && (
                      <button
                        type="button"
                        onClick={() => runAiChoreoAnalysis(selectedVideo, videoDurationSec)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-white/8 border border-white/15 text-xs font-medium text-[#E2E8F0] hover:bg-white/14 cursor-pointer whitespace-nowrap"
                      >
                        Reanalisar vídeo ({formatDuration(videoDurationSec)})
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Stage Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="min-h-[46px] px-6 rounded-xl bg-[#FF4D5A] text-sm font-bold text-[#0B0D12] hover:bg-[#FF636E] inline-flex items-center gap-2 cursor-pointer"
            >
              {isPlaying ? <Square size={15} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
              {isPlaying ? 'Pausar' : 'Iniciar vídeo'}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="min-h-[46px] px-4 rounded-xl bg-[#121620] border border-white/15 text-xs font-semibold text-[#F5F7FA] hover:bg-white/10 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={15} />
              Reiniciar
            </button>
            <button
              type="button"
              onClick={finishAndAnalyze}
              className="min-h-[46px] px-5 rounded-xl bg-[#F5F7FA] text-xs font-bold text-[#0B0D12] hover:bg-white inline-flex items-center gap-1.5 cursor-pointer ml-auto"
            >
              <Sparkles size={15} />
              Encerrar e ver análise da IA
            </button>
          </div>
        </div>
      )}

      {/* === RESULTS + AI COACH VIEW === */}
      {viewMode === 'results' && summary && (
        <div className="max-w-2xl mx-auto space-y-5">
          <div className="rounded-2xl bg-[#121620] border border-white/10 p-6 text-center space-y-4">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5B700]">
              <Sparkles size={15} />
              {summary.mode === 'direct' ? 'Comparação direta concluída' : 'Sessão YouTube + IA concluída'}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#F5F7FA]">
              {summary.videoTitle}
            </h2>
            <div
              className="font-mono text-5xl sm:text-6xl font-extrabold tabular-nums"
              style={{ color: colorForPct(summary.avgMatchPct) }}
            >
              {summary.avgMatchPct}%
            </div>
            <p className="text-xs text-[#94A3B8]">
              Sintonia média com o vídeo · Pico de {summary.bestMatchPct}%
            </p>

            <div className="grid grid-cols-3 gap-2.5 pt-2 tabular-nums">
              <div className="rounded-xl bg-[#0B0D12] border border-white/8 p-3">
                <div className="font-mono text-lg font-bold text-[#F5F7FA]">{summary.armsPct}%</div>
                <div className="text-[11px] text-[#94A3B8]">Braços</div>
              </div>
              <div className="rounded-xl bg-[#0B0D12] border border-white/8 p-3">
                <div className="font-mono text-lg font-bold text-[#F5F7FA]">{summary.legsPct}%</div>
                <div className="text-[11px] text-[#94A3B8]">Pernas</div>
              </div>
              <div className="rounded-xl bg-[#0B0D12] border border-white/8 p-3">
                <div className="font-mono text-lg font-bold text-[#F5F7FA]">{summary.symmetryPct}%</div>
                <div className="text-[11px] text-[#94A3B8]">Simetria</div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 pt-1 text-center tabular-nums">
              <div className="rounded-lg bg-[#0B0D12]/60 py-2">
                <div className="font-mono text-sm font-bold text-[#F5B700]">{summary.perfectCount}</div>
                <div className="text-[10px] text-[#94A3B8]">Perfect</div>
              </div>
              <div className="rounded-lg bg-[#0B0D12]/60 py-2">
                <div className="font-mono text-sm font-bold text-[#10B981]">{summary.superCount}</div>
                <div className="text-[10px] text-[#94A3B8]">Super</div>
              </div>
              <div className="rounded-lg bg-[#0B0D12]/60 py-2">
                <div className="font-mono text-sm font-bold text-[#3B82F6]">{summary.goodCount}</div>
                <div className="text-[10px] text-[#94A3B8]">Good</div>
              </div>
              <div className="rounded-lg bg-[#0B0D12]/60 py-2">
                <div className="font-mono text-sm font-bold text-[#FF4D5A]">{summary.missCount}</div>
                <div className="text-[10px] text-[#94A3B8]">Tente</div>
              </div>
            </div>
          </div>

          {/* Gemini Coach Feedback Card */}
          <div className="rounded-2xl bg-[#121620] border border-[#F5B700]/30 p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FDE047]">
              <Sparkles size={15} />
              Avaliação do Professor de IA
            </div>
            {loadingFeedback && (
              <div className="flex items-center gap-2 text-sm text-[#CBD5E1]">
                <Loader2 size={16} className="animate-spin" />
                Analisando seus movimentos capturados pela câmera...
              </div>
            )}
            {feedbackError && <p className="text-xs text-[#FCA5A5]">{feedbackError}</p>}
            {aiFeedback && (
              <div className="space-y-3">
                <h3 className="text-lg font-bold text-[#F5F7FA]">{aiFeedback.headline}</h3>
                <p className="text-sm text-[#CBD5E1]">{aiFeedback.strength}</p>
                <div className="space-y-2 pt-1">
                  {aiFeedback.tips.map((tip, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-[#E2E8F0]">
                      <Check size={14} className="text-[#10B981] shrink-0 mt-0.5" />
                      <span>{tip}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                resetStats();
                setViewMode('stage');
              }}
              className="min-h-[46px] px-6 rounded-xl bg-[#FF4D5A] text-sm font-bold text-[#0B0D12] inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw size={16} />
              Tentar de novo
            </button>
            {summary.mode === 'youtube' && analysis && selectedVideo && onSaveCustomSong && (
              <button
                type="button"
                onClick={handleSaveToCatalog}
                disabled={savedToSite}
                className={`min-h-[46px] px-5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${
                  savedToSite
                    ? 'bg-[#10B981]/20 border-[#10B981]/50 text-[#6EE7B7]'
                    : 'bg-[#F5B700]/20 border-[#F5B700]/50 text-[#FDE047] hover:bg-[#F5B700]/30'
                }`}
              >
                {savedToSite ? <Check size={16} /> : <Sparkles size={16} />}
                {savedToSite ? 'Salvo em Músicas' : 'Salvar coreografia no site'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode('picker')}
              className="min-h-[46px] px-5 rounded-xl bg-[#121620] border border-white/15 text-sm font-semibold text-[#F5F7FA] cursor-pointer"
            >
              Escolher outro vídeo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
