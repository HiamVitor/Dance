import { getPresetYouTubeId } from '../data/youtubePresets';
import { AiChoreoRecord, ChoreographyStep, Difficulty, MoveId, Song } from '../types/game';

export interface YouTubeVideoMeta {
  videoId: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  watchUrl: string;
  durationSec?: number;
  durationText?: string;
  viewsText?: string;
  publishedText?: string;
}

export interface YouTubeArtistMeta {
  name: string;
  avatarUrl?: string;
  bannerUrl?: string;
  handle?: string;
  metaText?: string;
}

export interface YouTubeSearchResponse {
  ok: boolean;
  results?: YouTubeVideoMeta[];
  artist?: YouTubeArtistMeta | null;
  nextToken?: string | null;
  message?: string;
}

export interface AiSyncProgressInfo {
  pct: number;
  label: string;
  mappedSteps?: number;
  totalSteps?: number;
  fromCache?: boolean;
}

export interface YTPlayerInstance {
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  mute: () => void;
  unMute: () => void;
  isMuted?: () => boolean;
  setVolume?: (volume: number) => void;
  getIframe?: () => HTMLIFrameElement;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          width?: string | number;
          height?: string | number;
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target?: YTPlayerInstance }) => void;
            onError?: (e: { data?: number }) => void;
          };
        }
      ) => YTPlayerInstance;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export function configureYouTubeIframe(player: YTPlayerInstance | null | undefined): void {
  try {
    const iframe = player?.getIframe?.();
    if (!iframe) return;
    iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
    iframe.setAttribute('allowfullscreen', 'true');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.display = 'block';
    iframe.style.border = '0';
  } catch {
    // Ignore if iframe handle is not yet attached
  }
}

let ytApiPromise: Promise<void> | null = null;

export function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const existing = document.getElementById('yt-iframe-api');
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      done();
    };
    if (!existing) {
      const tag = document.createElement('script');
      tag.id = 'yt-iframe-api';
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        ytApiPromise = null;
        done();
      };
      document.head.appendChild(tag);
    }
    const poll = window.setInterval(() => {
      if (window.YT?.Player) {
        window.clearInterval(poll);
        done();
      }
    }, 150);
    window.setTimeout(() => {
      window.clearInterval(poll);
      if (!window.YT?.Player) ytApiPromise = null;
      done();
    }, 8000);
  });
  return ytApiPromise;
}

// Persistent client-side AI choreography cache (instant reload across sessions)
const CHOREO_CACHE_KEY = 'pulso_ai_choreo_cache_v3';
const CHOREO_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CHOREO_CACHE_MAX = 25;

interface StoredCacheMap {
  [key: string]: { savedAt: number; record: AiChoreoRecord };
}

function buildChoreoCacheKey(videoId?: string, title?: string): string {
  const cleanId = (videoId ?? '').trim();
  if (cleanId) return `vid:${cleanId}`;
  return `ttl:${(title ?? '').toLowerCase().trim().slice(0, 80)}`;
}

function readChoreoCacheMap(): StoredCacheMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CHOREO_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredCacheMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeChoreoCacheMap(map: StoredCacheMap): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map)
      .filter(([, v]) => v && typeof v.savedAt === 'number' && v.record?.steps?.length > 0)
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, CHOREO_CACHE_MAX);
    const trimmed: StoredCacheMap = {};
    for (const [k, v] of entries) trimmed[k] = v;
    window.localStorage.setItem(CHOREO_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedAiChoreo(videoId?: string, title?: string): AiChoreoRecord | null {
  const map = readChoreoCacheMap();
  const key = buildChoreoCacheKey(videoId, title);
  const hit = map[key];
  if (!hit) return null;
  if (Date.now() - hit.savedAt > CHOREO_CACHE_TTL_MS) return null;
  if (!hit.record || !Array.isArray(hit.record.steps) || hit.record.steps.length === 0) return null;
  return hit.record;
}

export function saveCachedAiChoreo(record: AiChoreoRecord): void {
  if (!record || !Array.isArray(record.steps) || record.steps.length === 0) return;
  const map = readChoreoCacheMap();
  const key = buildChoreoCacheKey(record.youtubeVideoId, record.youtubeTitle);
  map[key] = { savedAt: Date.now(), record };
  writeChoreoCacheMap(map);
}

export function estimateChoreoStepCount(durationSec?: number): number {
  const dur = Number.isFinite(durationSec) && (durationSec ?? 0) >= 20 ? Math.min(420, Math.round(durationSec ?? 180)) : 180;
  return Math.max(12, Math.min(28, Math.round(dur / 8)));
}

const searchMemoryCache = new Map<string, YouTubeVideoMeta | null>();

export function extractYouTubeIdClient(raw: string): string | null {
  const s = (raw || '').trim();
  if (!s) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = u.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const parts = u.pathname.split('/').filter(Boolean);
    const idx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
    if (idx >= 0 && parts[idx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[idx + 1])) {
      return parts[idx + 1];
    }
  } catch {
    const m = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/);
    if (m) return m[1];
  }
  return null;
}

export async function resolveYouTubeOEmbedClient(rawUrl: string): Promise<YouTubeVideoMeta | null> {
  const videoId = extractYouTubeIdClient(rawUrl);
  if (!videoId) return null;
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  try {
    const res = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`);
    if (res.ok) {
      const data = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
      if (data.title) {
        return {
          videoId,
          title: data.title,
          author: data.author_name || 'YouTube',
          thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          watchUrl,
        };
      }
    }
  } catch {
    // Fall back to direct YouTube ID metadata
  }
  return {
    videoId,
    title: `Vídeo do YouTube (${videoId})`,
    author: 'YouTube',
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    watchUrl,
  };
}

function isStaticGitHubHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname.endsWith('github.io');
}

function buildLocalFallbackChoreo(params: {
  videoId?: string;
  title: string;
  author?: string;
  durationSec?: number;
  thumbnailUrl?: string;
}): AiChoreoRecord {
  const durationSec = Math.max(45, Math.min(420, Math.round(params.durationSec ?? 180)));
  const count = estimateChoreoStepCount(durationSec);
  const stepDur = durationSec / count;
  const lower = `${params.title} ${params.author ?? ''}`.toLowerCase();
  const isLatin = /sertanejo|funk|samba|axé|axe|latin|reggaeton|bailando|teló|telo|anitta/.test(lower);
  const isDisco = /disco|ymca|rasputin|pop|80s|retro/.test(lower);
  const bpm = isLatin ? 104 : isDisco ? 124 : 114;

  const palette: Array<{ move: MoveId; label: string; tip: string; section: string; isGold?: boolean }> = [
    { move: 'step_touch_clap', label: 'Passo e Palma', tip: 'Marque o passo para os lados batendo palmas no tempo.', section: 'Intro' },
    { move: 'shoulder_shimmy', label: 'Ombro no Ritmo', tip: 'Alterne os ombros rapidamente acompanhando a batida.', section: 'Verso' },
    { move: 'hip_sway', label: 'Balanço de Quadril', tip: 'Transfira o peso de um pé para o outro soltando o quadril.', section: 'Verso' },
    { move: 'side_step_left', label: 'Deslize à Esquerda', tip: 'Dê dois passos leves à esquerda abrindo os braços.', section: 'Verso' },
    { move: 'side_step_right', label: 'Deslize à Direita', tip: 'Volte para a direita com energia no tronco.', section: 'Pré-Refrão' },
    { move: 'double_wave', label: 'Onda Dupla', tip: 'Eleve os dois braços desenhando uma onda suave no ar.', section: 'Pré-Refrão' },
    { move: 'nossa_hands', label: 'Mãos no Alto', tip: 'Jogue as duas mãos para cima no tempo forte do refrão.', section: 'Refrão', isGold: true },
    { move: 'delicia_wave', label: 'Onda no Refrão', tip: 'Deslize o corpo de lado acompanhando o balanço da música.', section: 'Refrão' },
    { move: 'disco_point', label: 'Aponte e Gire', tip: 'Aponte na diagonal alternando os braços no compasso.', section: 'Refrão' },
    { move: 'clap_high', label: 'Palma Alta', tip: 'Bata palmas acima da cabeça acompanhando o ritmo.', section: 'Refrão' },
    { move: 'lasso_spin', label: 'Laço no Alto', tip: 'Gire o braço acima da cabeça enquanto marca o passo.', section: 'Ponte', isGold: true },
    { move: 'cross_chest_drop', label: 'Cruza no Peito', tip: 'Cruze os braços no peito e desça o quadril na batida.', section: 'Ponte' },
    { move: 'hands_up_jump', label: 'Salto Final', tip: 'Levante os braços com energia máxima para fechar!', section: 'Refrão Final', isGold: true },
  ];

  const steps: ChoreographyStep[] = Array.from({ length: count }, (_, idx) => {
    const template = palette[idx % palette.length];
    const progress = idx / Math.max(1, count - 1);
    const section =
      progress < 0.1
        ? 'Intro'
        : progress < 0.32
        ? 'Verso'
        : progress < 0.45
        ? 'Pré-Refrão'
        : progress < 0.72
        ? 'Refrão'
        : progress < 0.86
        ? 'Ponte'
        : 'Final';
    const isGold = Boolean(template.isGold && (idx === Math.floor(count * 0.48) || idx === Math.floor(count * 0.85)));
    return {
      index: idx,
      beat: Math.round(idx * (stepDur / (60 / bpm))),
      timeSec: Number((idx * stepDur).toFixed(2)),
      durationSec: Number(stepDur.toFixed(2)),
      move: template.move,
      label: template.label,
      tip: template.tip,
      section,
      isGold,
    };
  });

  return {
    youtubeVideoId: params.videoId,
    youtubeTitle: params.title,
    youtubeAuthor: params.author,
    youtubeThumbnail: params.thumbnailUrl,
    durationSec,
    videoAnalyzed: false,
    source: 'ai_text',
    bpm,
    style: isLatin ? 'Pop Latino' : isDisco ? 'Disco Pop' : 'Pop Dance',
    difficulty: 'Médio',
    coachSummary: 'Coreografia sincronizada localmente no navegador (modo GitHub Pages).',
    signatureMoves: ['Mãos no Alto', 'Onda Dupla', 'Aponte e Gire'],
    steps,
    generatedAt: Date.now(),
  };
}

export async function findBestYouTubeForSong(
  title: string,
  artist: string
): Promise<YouTubeVideoMeta | null> {
  const presetId = getPresetYouTubeId(title, artist);
  if (presetId) {
    return {
      videoId: presetId,
      title: `${title} - ${artist} (Just Dance)`,
      author: 'YouTube',
      thumbnailUrl: `https://i.ytimg.com/vi/${presetId}/hqdefault.jpg`,
      watchUrl: `https://www.youtube.com/watch?v=${presetId}`,
    };
  }
  const key = `${title.toLowerCase().trim()}|${artist.toLowerCase().trim()}`;
  if (searchMemoryCache.has(key)) return searchMemoryCache.get(key) ?? null;

  const queries = [
    `${title} ${artist} Just Dance choreography`,
    `${title} ${artist} official video`,
  ];

  for (const q of queries) {
    try {
      const res = await searchYouTubeVideosClient(q);
      if (res.ok && Array.isArray(res.results) && res.results.length > 0) {
        const chosen = res.results[0];
        searchMemoryCache.set(key, chosen);
        return chosen;
      }
    } catch {
      // Try next query
    }
  }

  searchMemoryCache.set(key, null);
  return null;
}

export interface SearchYouTubeResult extends YouTubeSearchResponse {
  source?: 'backend' | 'piped' | 'none';
}

const PIPED_MIRRORS = [
  'https://api.piped.private.coffee',
  'https://pipedapi.ducks.party',
];

function formatDurationSec(sec?: number): string | undefined {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return undefined;
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatViewsPt(views?: number): string | undefined {
  if (!views || !Number.isFinite(views) || views <= 0) return undefined;
  if (views >= 1_000_000_000) return `${(views / 1_000_000_000).toFixed(1).replace('.', ',')} bi`;
  if (views >= 1_000_000) return `${Math.round(views / 1_000_000)} mi`;
  if (views >= 1_000) return `${Math.round(views / 1_000)} mil`;
  return String(Math.round(views));
}

function mapPipedItems(rawItems: unknown): YouTubeVideoMeta[] {
  if (!Array.isArray(rawItems)) return [];
  const out: YouTubeVideoMeta[] = [];
  const seen = new Set<string>();
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const it = item as {
      type?: string;
      url?: string;
      title?: string;
      thumbnail?: string;
      uploaderName?: string;
      duration?: number;
      views?: number;
      uploadedDate?: string;
    };
    if (it.type && it.type !== 'stream') continue;
    const urlStr = typeof it.url === 'string' ? it.url : '';
    const m = urlStr.match(/[?&]v=([a-zA-Z0-9_-]{11})/) || urlStr.match(/\/([a-zA-Z0-9_-]{11})$/);
    const videoId = m?.[1];
    if (!videoId || seen.has(videoId)) continue;
    seen.add(videoId);
    const dur = typeof it.duration === 'number' && it.duration > 0 ? Math.round(it.duration) : undefined;
    out.push({
      videoId,
      title: typeof it.title === 'string' && it.title.trim() ? it.title.trim() : 'Vídeo do YouTube',
      author: typeof it.uploaderName === 'string' && it.uploaderName.trim() ? it.uploaderName.trim() : 'YouTube',
      thumbnailUrl:
        typeof it.thumbnail === 'string' && it.thumbnail.startsWith('https://')
          ? it.thumbnail
          : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
      durationSec: dur,
      durationText: formatDurationSec(dur),
      viewsText: formatViewsPt(it.views),
      publishedText: typeof it.uploadedDate === 'string' && it.uploadedDate.trim() ? it.uploadedDate.trim() : undefined,
    });
  }
  return out;
}

async function fetchPipedSearch(
  query: string,
  nextpage?: string,
  preferredMirror?: string
): Promise<SearchYouTubeResult | null> {
  const mirrors = preferredMirror
    ? [preferredMirror, ...PIPED_MIRRORS.filter((m) => m !== preferredMirror)]
    : PIPED_MIRRORS;

  for (const base of mirrors) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const endpoint = nextpage
        ? `${base}/nextpage/search?q=${encodeURIComponent(query)}&filter=videos&nextpage=${encodeURIComponent(nextpage)}`
        : `${base}/search?q=${encodeURIComponent(query)}&filter=videos`;
      const res = await fetch(endpoint, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timeout);
      if (!res.ok) continue;
      const json = (await res.json()) as { items?: unknown; nextpage?: string | null };
      const results = mapPipedItems(json.items);
      if (results.length === 0) continue;
      const nextTok =
        typeof json.nextpage === 'string' && json.nextpage.length > 0
          ? `piped:${JSON.stringify({ b: base, q: query, n: json.nextpage })}`
          : null;
      return {
        ok: true,
        results,
        artist: null,
        nextToken: nextTok,
        source: 'piped',
      };
    } catch {
      // Try next mirror
    }
  }
  return null;
}

function getApiBase(): string {
  const envBase = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL;
  return envBase ? envBase.replace(/\/+$/, '') : '';
}

export async function searchYouTubeVideosClient(
  query: string,
  options?: { nextToken?: string | null }
): Promise<SearchYouTubeResult> {
  const apiBase = getApiBase();
  const isGithub = isStaticGitHubHost();
  const nextToken = options?.nextToken ?? null;

  // Handle pagination tokens seamlessly across backend & Piped mirrors
  if (nextToken) {
    if (nextToken.startsWith('piped:')) {
      try {
        const parsed = JSON.parse(nextToken.slice('piped:'.length)) as {
          b: string;
          q: string;
          n: string;
        };
        const paged = await fetchPipedSearch(parsed.q, parsed.n, parsed.b);
        if (paged) return paged;
      } catch {
        // Ignore malformed token
      }
      return { ok: false, results: [], nextToken: null, source: 'none' };
    }

    const rawTok = nextToken.startsWith('backend:') ? nextToken.slice('backend:'.length) : nextToken;
    try {
      const res = await fetch(`${apiBase}/api/youtube/search?token=${encodeURIComponent(rawTok)}`);
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as YouTubeSearchResponse;
        if (data.ok && Array.isArray(data.results) && data.results.length > 0) {
          return {
            ...data,
            nextToken: data.nextToken ? `backend:${data.nextToken}` : null,
            source: 'backend',
          };
        }
      }
    } catch {
      // Ignore
    }
    return { ok: false, results: [], nextToken: null, source: 'none' };
  }

  const trimmed = query.trim();
  if (!trimmed) {
    return { ok: false, results: [], nextToken: null, source: 'none' };
  }

  // 1. Prefer our own backend when available (or when VITE_API_BASE_URL is set on GitHub Pages)
  if (!isGithub || apiBase) {
    try {
      const res = await fetch(`${apiBase}/api/youtube/search?q=${encodeURIComponent(trimmed)}`);
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as YouTubeSearchResponse;
        if (data.ok && Array.isArray(data.results) && data.results.length > 0) {
          return {
            ...data,
            nextToken: data.nextToken ? `backend:${data.nextToken}` : null,
            source: 'backend',
          };
        }
      }
    } catch {
      // Fall through to CORS-enabled public Piped mirrors
    }
  }

  // 2. Live YouTube search directly from static hosts (GitHub Pages) via CORS-enabled Piped mirrors
  const piped = await fetchPipedSearch(trimmed);
  if (piped) return piped;

  return { ok: false, results: [], nextToken: null, source: 'none' };
}

export async function generateAiChoreo(params: {
  videoId?: string;
  title: string;
  author?: string;
  durationSec?: number;
  thumbnailUrl?: string;
  forceRefresh?: boolean;
  onProgress?: (info: AiSyncProgressInfo) => void;
}): Promise<{ ok: true; record: AiChoreoRecord; fromCache: boolean } | { ok: false; message: string }> {
  const expectedTotal = estimateChoreoStepCount(params.durationSec);

  // Instant persistent cache hit
  if (!params.forceRefresh) {
    const cached = getCachedAiChoreo(params.videoId, params.title);
    if (cached && cached.steps.some((st) => Boolean(st.customPose?.start && st.customPose?.end))) {
      const mapped = cached.steps.length;
      params.onProgress?.({
        pct: 100,
        label: `Cache instantâneo · ${mapped} passos`,
        mappedSteps: mapped,
        totalSteps: mapped,
        fromCache: true,
      });
      return { ok: true, record: cached, fromCache: true };
    }
  }

  let estMapped = 0;
  params.onProgress?.({
    pct: 18,
    label: 'Enviando vídeo para a IA...',
    mappedSteps: 0,
    totalSteps: expectedTotal,
  });

  const ticker =
    typeof window !== 'undefined'
      ? window.setInterval(() => {
          estMapped = Math.min(expectedTotal - 2, estMapped + 1);
          const ratio = estMapped / Math.max(1, expectedTotal);
          params.onProgress?.({
            pct: Math.round(24 + ratio * 64),
            label: `Mapeando passos (${estMapped}/${expectedTotal})...`,
            mappedSteps: estMapped,
            totalSteps: expectedTotal,
          });
        }, 520)
      : null;

  // On static GitHub Pages (no Node backend), build synced choreography locally in the browser
  if (isStaticGitHubHost()) {
    const localRecord = buildLocalFallbackChoreo(params);
    saveCachedAiChoreo(localRecord);
    params.onProgress?.({
      pct: 100,
      label: `Pronto · ${localRecord.steps.length} passos (modo estático)`,
      mappedSteps: localRecord.steps.length,
      totalSteps: localRecord.steps.length,
      fromCache: false,
    });
    return { ok: true, record: localRecord, fromCache: false };
  }

  try {
    const res = await fetch('/api/ai/analyze-choreo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videoId: params.videoId ?? '',
        title: params.title,
        author: params.author ?? '',
        durationSec: Math.max(30, Math.min(420, Math.round(params.durationSec ?? 180))),
      }),
    });

    if (ticker !== null && typeof window !== 'undefined') window.clearInterval(ticker);

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const localRecord = buildLocalFallbackChoreo(params);
      saveCachedAiChoreo(localRecord);
      params.onProgress?.({
        pct: 100,
        label: `Pronto · ${localRecord.steps.length} passos locais`,
        mappedSteps: localRecord.steps.length,
        totalSteps: localRecord.steps.length,
        fromCache: false,
      });
      return { ok: true, record: localRecord, fromCache: false };
    }

    const data = (await res.json()) as {
      ok: boolean;
      message?: string;
      analysis?: {
        bpm: number;
        style: string;
        difficulty: Difficulty;
        coachSummary: string;
        signatureMoves?: string[];
        videoAnalyzed?: boolean;
        source?: 'youtube_video' | 'mp4_skeleton' | 'ai_text';
        steps: ChoreographyStep[];
      };
    };

    if (!res.ok || !data.ok || !data.analysis) {
      const localRecord = buildLocalFallbackChoreo(params);
      saveCachedAiChoreo(localRecord);
      params.onProgress?.({
        pct: 100,
        label: `Pronto · ${localRecord.steps.length} passos locais`,
        mappedSteps: localRecord.steps.length,
        totalSteps: localRecord.steps.length,
        fromCache: false,
      });
      return { ok: true, record: localRecord, fromCache: false };
    }

    const totalReal = Math.max(1, data.analysis.steps.length);
    params.onProgress?.({
      pct: 94,
      label: `Validando ${totalReal} passos mapeados...`,
      mappedSteps: totalReal,
      totalSteps: totalReal,
    });

    const record: AiChoreoRecord = {
      youtubeVideoId: params.videoId,
      youtubeTitle: params.title,
      youtubeAuthor: params.author,
      youtubeThumbnail: params.thumbnailUrl,
      durationSec:
        params.durationSec && Number.isFinite(params.durationSec) && params.durationSec >= 10
          ? Math.min(900, Math.round(params.durationSec))
          : undefined,
      videoAnalyzed: Boolean(data.analysis.videoAnalyzed),
      source: data.analysis.source ?? (data.analysis.videoAnalyzed ? 'youtube_video' : 'ai_text'),
      bpm: data.analysis.bpm,
      style: data.analysis.style,
      difficulty: data.analysis.difficulty,
      coachSummary: data.analysis.coachSummary,
      signatureMoves: Array.isArray(data.analysis.signatureMoves) ? data.analysis.signatureMoves : undefined,
      steps: data.analysis.steps,
      generatedAt: Date.now(),
    };

    saveCachedAiChoreo(record);
    params.onProgress?.({
      pct: 100,
      label: `Pronto · ${totalReal} passos salvos no cache`,
      mappedSteps: totalReal,
      totalSteps: totalReal,
      fromCache: false,
    });

    return { ok: true, record, fromCache: false };
  } catch {
    if (ticker !== null && typeof window !== 'undefined') window.clearInterval(ticker);
    const localRecord = buildLocalFallbackChoreo(params);
    saveCachedAiChoreo(localRecord);
    params.onProgress?.({
      pct: 100,
      label: `Pronto · ${localRecord.steps.length} passos locais`,
      mappedSteps: localRecord.steps.length,
      totalSteps: localRecord.steps.length,
      fromCache: false,
    });
    return { ok: true, record: localRecord, fromCache: false };
  }
}

export function getChoreoCycleDuration(steps: ChoreographyStep[]): number {
  if (!steps || steps.length === 0) return 90;
  const last = steps[steps.length - 1];
  const end = (last?.timeSec ?? 0) + (last?.durationSec ?? 4);
  return Math.max(20, end);
}

export function applyAiChoreoToSong(song: Song, ai: AiChoreoRecord): Song {
  const syncedDuration =
    ai.durationSec && Number.isFinite(ai.durationSec) && ai.durationSec >= 10
      ? Math.min(900, Math.round(ai.durationSec))
      : song.durationSec;
  return {
    ...song,
    bpm: ai.bpm,
    durationSec: syncedDuration,
    genre: ai.style || song.genre,
    difficulty: ai.difficulty || song.difficulty,
    description: ai.coachSummary || song.description,
    youtubeVideoId: ai.youtubeVideoId ?? song.youtubeVideoId,
    aiGenerated: true,
    steps: ai.steps.length > 0 ? ai.steps : song.steps,
  };
}

export function buildCustomSongFromYouTube(
  video: YouTubeVideoMeta,
  ai: AiChoreoRecord,
  videoDurationSec?: number
): Song {
  const safeId = `yt-${video.videoId.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const accents = ['#FF4D5A', '#3B82F6', '#10B981', '#F5B700'];
  const pick = video.videoId.charCodeAt(0) % accents.length;
  const candidate = videoDurationSec && Number.isFinite(videoDurationSec) && videoDurationSec >= 10
    ? videoDurationSec
    : ai.durationSec && Number.isFinite(ai.durationSec) && ai.durationSec >= 10
    ? ai.durationSec
    : Math.max(60, getChoreoCycleDuration(ai.steps));
  return {
    id: safeId,
    title: video.title.slice(0, 64),
    artist: video.author.slice(0, 42),
    genre: ai.style || 'YouTube IA',
    edition: 'YouTube + IA',
    editionGroup: 'Clássicos',
    bpm: ai.bpm,
    durationSec: Math.min(900, Math.max(20, Math.round(candidate))),
    difficulty: ai.difficulty,
    accentColor: accents[pick],
    secondaryColor: '#121620',
    coverImage: video.thumbnailUrl,
    svgTheme: 'neon',
    musicStyle: 'synth',
    description: ai.coachSummary,
    youtubeVideoId: video.videoId,
    aiGenerated: true,
    steps: ai.steps,
  };
}

export function buildQuickYouTubeSong(video: YouTubeVideoMeta): {
  song: Song;
  aiRecord: AiChoreoRecord;
} {
  const durationSec =
    video.durationSec && Number.isFinite(video.durationSec) && video.durationSec >= 15
      ? Math.min(600, Math.round(video.durationSec))
      : 180;
  const aiRecord = buildLocalFallbackChoreo({
    videoId: video.videoId,
    title: video.title,
    author: video.author,
    durationSec,
    thumbnailUrl: video.thumbnailUrl,
  });
  const song = buildCustomSongFromYouTube(video, aiRecord, durationSec);
  return { song, aiRecord };
}
