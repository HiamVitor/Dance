import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const VALID_MOVE_IDS = new Set([
  'nossa_hands',
  'assim_heart',
  'delicia_wave',
  'side_step_left',
  'side_step_right',
  'step_touch_clap',
  'hip_sway',
  'disco_point',
  'hands_up_jump',
  'clap_high',
  'cross_chest_drop',
  'crouch_bounce',
  'double_wave',
  'lasso_spin',
  'shoulder_shimmy',
  'gangnam_ride',
  'rasputin_kick',
  'ymca_y',
  'ymca_m',
  'ymca_c',
  'ymca_a',
  'macarena_pose',
  't_open_step',
  'star_jump',
  'moonwalk_slide',
  'robot_pop',
  'shuffle_feet',
  'heart_bloom',
  'samba_spin',
  'superman_fly',
  'wave_roll',
  'victory_v',
]);

function extractYouTubeId(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProto);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch {
    const fallback = trimmed.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([a-zA-Z0-9_-]{11})/);
    if (fallback) return fallback[1];
  }
  return null;
}

interface YouTubeVideoMeta {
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

interface YouTubeArtistMeta {
  name: string;
  avatarUrl?: string;
  bannerUrl?: string;
  handle?: string;
  metaText?: string;
}

const youtubeOembedCache = new Map<string, { expiresAt: number; data: YouTubeVideoMeta | null }>();

async function fetchYouTubeOembed(videoId: string): Promise<YouTubeVideoMeta | null> {
  const cached = youtubeOembedCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);

    if (!res.ok) {
      youtubeOembedCache.set(videoId, { expiresAt: Date.now() + 5 * 60 * 1000, data: null });
      return null;
    }

    const json = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    const meta: YouTubeVideoMeta = {
      videoId,
      title: typeof json.title === 'string' && json.title.trim() ? json.title.trim() : 'Vídeo do YouTube',
      author: typeof json.author_name === 'string' && json.author_name.trim() ? json.author_name.trim() : 'YouTube',
      thumbnailUrl: `/api/youtube/thumb/${videoId}`,
      watchUrl,
    };

    if (youtubeOembedCache.size > 300) {
      const firstKey = youtubeOembedCache.keys().next().value;
      if (firstKey) youtubeOembedCache.delete(firstKey);
    }
    youtubeOembedCache.set(videoId, { expiresAt: Date.now() + 10 * 60 * 1000, data: meta });
    return meta;
  } catch {
    return null;
  }
}

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS_PER_ROOM = 6;
function isValidSongId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-z0-9-]{2,64}$/.test(raw);
}
const DEFAULT_SONG_ID = 'rasputin-boney-m';
const VALID_REACTIONS = new Set(['Mandou bem!', 'Bora!', 'Uau!', 'Fogo!', 'Boa!', 'Insano!']);

type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'results';

interface PlayerState {
  id: string;
  name: string;
  color: string;
  avatarIcon: string;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
  score: number;
  combo: number;
  maxCombo: number;
  stars: number;
  perfects: number;
  supers: number;
  goods: number;
  oks: number;
  misses: number;
  lastJudgment: string | null;
  finished: boolean;
  lastUpdated: number;
}

interface RoomReaction {
  id: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  text: string;
  timestamp: number;
}

interface RoomState {
  code: string;
  hostId: string;
  isPublic: boolean;
  selectedSongId: string;
  customSongData: Record<string, unknown> | null;
  phase: RoomPhase;
  countdownStartAt: number | null;
  gameStartAt: number | null;
  players: Map<string, PlayerState>;
  reactions: RoomReaction[];
  createdAt: number;
  updatedAt: number;
}

interface SerializedRoom {
  code: string;
  hostId: string;
  isPublic: boolean;
  selectedSongId: string;
  customSongData: Record<string, unknown> | null;
  phase: RoomPhase;
  countdownStartAt: number | null;
  gameStartAt: number | null;
  maxPlayers: number;
  players: PlayerState[];
  reactions: RoomReaction[];
}

interface ClientSession {
  ws: WebSocket;
  playerId: string;
  roomCode: string | null;
  alive: boolean;
}

const rooms = new Map<string, RoomState>();
const sessionsByWs = new Map<WebSocket, ClientSession>();
const socketsByRoom = new Map<string, Set<ClientSession>>();

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Dançarino';
  const cleaned = raw.trim().replace(/[^\p{L}\p{N}\s._-]/gu, '').slice(0, 18);
  return cleaned || 'Dançarino';
}

function sanitizeColor(raw: unknown): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw)) {
    return raw;
  }
  return '#FF4D5A';
}

function sanitizeAvatarIcon(raw: unknown): string {
  const allowed = new Set(['bolt', 'star', 'flame', 'disc', 'heart', 'crown', 'wave', 'diamond']);
  if (typeof raw === 'string' && allowed.has(raw)) {
    return raw;
  }
  return 'star';
}

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').trim();
  if (/^\d{4}$/.test(cleaned)) {
    return `JD-${cleaned}`;
  }
  if (/^JD\d{4}$/.test(cleaned)) {
    return `JD-${cleaned.slice(2)}`;
  }
  return cleaned.slice(0, 10);
}

function generateRoomCode(): string {
  for (let i = 0; i < 100; i++) {
    const num = Math.floor(1000 + Math.random() * 9000);
    const code = `JD-${num}`;
    if (!rooms.has(code)) return code;
  }
  return `JD-${crypto.randomInt(1000, 9999)}`;
}

function serializeRoom(room: RoomState): SerializedRoom {
  const players = Array.from(room.players.values()).sort((a, b) => {
    if (room.phase === 'playing' || room.phase === 'results') {
      if (b.score !== a.score) return b.score - a.score;
    }
    if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const cutoff = Date.now() - 8000;
  room.reactions = room.reactions.filter((r) => r.timestamp >= cutoff).slice(-12);

  return {
    code: room.code,
    hostId: room.hostId,
    isPublic: room.isPublic,
    selectedSongId: room.selectedSongId,
    customSongData: room.customSongData,
    phase: room.phase,
    countdownStartAt: room.countdownStartAt,
    gameStartAt: room.gameStartAt,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
    players,
    reactions: room.reactions,
  };
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(roomCode: string, payload?: Record<string, unknown>): void {
  const room = rooms.get(roomCode);
  const clients = socketsByRoom.get(roomCode);
  if (!room || !clients) return;
  const message = payload ?? { type: 'room:state', room: serializeRoom(room) };
  const serialized = JSON.stringify(message);
  for (const session of clients) {
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(serialized);
    }
  }
}

function detachFromRoom(session: ClientSession): void {
  const { roomCode, playerId } = session;
  if (!roomCode) return;

  const roomClients = socketsByRoom.get(roomCode);
  if (roomClients) {
    roomClients.delete(session);
    if (roomClients.size === 0) {
      socketsByRoom.delete(roomCode);
    }
  }

  const room = rooms.get(roomCode);
  if (room) {
    const player = room.players.get(playerId);
    if (player) {
      if (room.phase === 'lobby' || room.phase === 'results') {
        room.players.delete(playerId);
      } else {
        player.connected = false;
        player.lastUpdated = Date.now();
      }
    }

    const activePlayers = Array.from(room.players.values()).filter((p) => p.connected);
    if (activePlayers.length === 0) {
      rooms.delete(roomCode);
      socketsByRoom.delete(roomCode);
    } else {
      if (room.hostId === playerId || !room.players.get(room.hostId)?.connected) {
        const nextHost = activePlayers[0];
        room.hostId = nextHost.id;
        for (const p of room.players.values()) {
          p.isHost = p.id === nextHost.id;
        }
      }
      room.updatedAt = Date.now();
      broadcastRoom(roomCode);
    }
  }

  session.roomCode = null;
}

function joinSocketToRoom(session: ClientSession, roomCode: string): void {
  session.roomCode = roomCode;
  let clients = socketsByRoom.get(roomCode);
  if (!clients) {
    clients = new Set();
    socketsByRoom.set(roomCode, clients);
  }
  clients.add(session);
}

function resetPlayersForMatch(room: RoomState): void {
  for (const p of room.players.values()) {
    p.score = 0;
    p.combo = 0;
    p.maxCombo = 0;
    p.stars = 0;
    p.perfects = 0;
    p.supers = 0;
    p.goods = 0;
    p.oks = 0;
    p.misses = 0;
    p.lastJudgment = null;
    p.finished = false;
    p.lastUpdated = Date.now();
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const wasmDir = path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm');
  if (fs.existsSync(wasmDir)) {
    app.use(
      '/mediapipe-wasm',
      express.static(wasmDir, {
        maxAge: '7d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          }
        },
      })
    );
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const publicRooms = Array.from(rooms.values())
      .filter((r) => r.isPublic && r.phase === 'lobby')
      .map((r) => {
        const connectedPlayers = Array.from(r.players.values()).filter((p) => p.connected);
        const host = r.players.get(r.hostId);
        return {
          code: r.code,
          hostName: host?.name ?? 'Anfitrião',
          selectedSongId: r.selectedSongId,
          playerCount: connectedPlayers.length,
          maxPlayers: MAX_PLAYERS_PER_ROOM,
        };
      })
      .filter((r) => r.playerCount > 0 && r.playerCount < MAX_PLAYERS_PER_ROOM)
      .slice(0, 12);

    res.json({ rooms: publicRooms });
  });

  // Real music preview lookup via Deezer public API (10-min cache keeps signed URLs fresh)
  interface CachedPreview {
    expiresAt: number;
    payload: {
      ok: boolean;
      title?: string;
      artist?: string;
      previewUrl?: string;
      coverUrl?: string;
      durationSec?: number;
      externalUrl?: string;
    };
  }
  const previewCache = new Map<string, CachedPreview>();

  app.get('/api/track-preview', async (req, res) => {
    const rawTitle = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 80) : '';
    const rawArtist = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 80) : '';
    if (!rawTitle) {
      res.status(400).json({ ok: false, message: 'Título da música é obrigatório.' });
      return;
    }

    const cleanTitle = rawTitle.replace(/\(.*?\)/g, '').trim() || rawTitle;
    const cleanArtist = rawArtist.split(/\s+(?:ft\.?|feat\.?|&|,)\s+/i)[0]?.trim() || rawArtist;
    const cacheKey = `${cleanTitle.toLowerCase()}|${cleanArtist.toLowerCase()}`;

    const cached = previewCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const query = encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim());
      const apiRes = await fetch(`https://api.deezer.com/search?q=${query}&limit=3`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!apiRes.ok) {
        res.json({ ok: false });
        return;
      }

      const data = (await apiRes.json()) as {
        data?: Array<{
          title?: string;
          duration?: number;
          link?: string;
          preview?: string;
          artist?: { name?: string };
          album?: { cover_medium?: string; cover_big?: string };
        }>;
      };

      const match = data.data?.find((item) => typeof item.preview === 'string' && item.preview.startsWith('https://'));
      const payload = match
        ? {
            ok: true,
            title: match.title ?? rawTitle,
            artist: match.artist?.name ?? rawArtist,
            previewUrl: match.preview,
            coverUrl: match.album?.cover_big ?? match.album?.cover_medium ?? undefined,
            durationSec: typeof match.duration === 'number' ? match.duration : 30,
            externalUrl: match.link,
          }
        : { ok: false };

      if (previewCache.size > 400) {
        const firstKey = previewCache.keys().next().value;
        if (firstKey) previewCache.delete(firstKey);
      }
      previewCache.set(cacheKey, {
        expiresAt: Date.now() + 10 * 60 * 1000,
        payload,
      });

      res.json(payload);
    } catch {
      res.json({ ok: false });
    }
  });

  // Resolve real YouTube metadata & verify embeddability via oEmbed
  app.get('/api/youtube/oembed', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim().slice(0, 300) : '';
    const videoId = extractYouTubeId(rawUrl);
    if (!videoId) {
      res.status(400).json({ ok: false, message: 'Cole um link válido do YouTube (watch, shorts ou youtu.be).' });
      return;
    }
    const meta = await fetchYouTubeOembed(videoId);
    if (!meta) {
      res.status(404).json({ ok: false, message: 'Vídeo não encontrado ou incorporação bloqueada pelo canal.' });
      return;
    }
    res.json({ ok: true, video: meta });
  });

  // Full real YouTube search returning covers, durations, views, artist card, and pagination (10-min cache)
  interface CachedYtSearchPage {
    expiresAt: number;
    results: YouTubeVideoMeta[];
    artist: YouTubeArtistMeta | null;
    nextToken: string | null;
  }
  interface YtContinuationSession {
    expiresAt: number;
    apiKey: string;
    clientVersion: string;
    continuation: string;
    seenIds: Set<string>;
  }
  const ytSearchCache = new Map<string, CachedYtSearchPage>();
  const ytContinuations = new Map<string, YtContinuationSession>();

  const parseDurationText = (raw?: string): number | undefined => {
    if (!raw) return undefined;
    const parts = raw
      .trim()
      .split(':')
      .map((n) => Number(n));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return undefined;
  };

  const getRunsText = (node: unknown): string => {
    if (!node || typeof node !== 'object') return '';
    const obj = node as { simpleText?: unknown; runs?: Array<{ text?: unknown }> };
    if (typeof obj.simpleText === 'string') return obj.simpleText.trim();
    if (Array.isArray(obj.runs)) {
      return obj.runs
        .map((r) => (typeof r?.text === 'string' ? r.text : ''))
        .join('')
        .trim();
    }
    return '';
  };

  // Same-origin YouTube thumbnail proxy so covers always load regardless of CDN/referrer/CSP blocks
  const ytThumbCache = new Map<string, { expiresAt: number; contentType: string; data: Buffer }>();

  app.get('/api/youtube/thumb/:videoId', async (req, res) => {
    const videoId = typeof req.params.videoId === 'string' ? req.params.videoId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.status(400).end();
      return;
    }

    const now = Date.now();
    const cached = ytThumbCache.get(videoId);
    if (cached && cached.expiresAt > now) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached.data);
      return;
    }

    const candidates = [
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
    ];

    for (const url of candidates) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const imgRes = await fetch(url, { signal: controller.signal });
        clearTimeout(timeout);
        if (!imgRes.ok) continue;
        const ct = imgRes.headers.get('content-type') || 'image/jpeg';
        if (!ct.startsWith('image/')) continue;
        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (buf.length < 500) continue;
        if (ytThumbCache.size > 250) {
          const oldestKey = ytThumbCache.keys().next().value;
          if (oldestKey) ytThumbCache.delete(oldestKey);
        }
        ytThumbCache.set(videoId, { expiresAt: now + 60 * 60 * 1000, contentType: ct, data: buf });
        res.setHeader('Content-Type', ct);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(buf);
        return;
      } catch {
        // Try next candidate
      }
    }
    res.status(404).end();
  });

  // Strict allowlisted proxy for YouTube artist avatars & banners
  const ALLOWED_YT_IMG_HOSTS = new Set([
    'yt3.ggpht.com',
    'yt3.googleusercontent.com',
    'i.ytimg.com',
    'img.youtube.com',
  ]);
  const ytAvatarCache = new Map<string, { expiresAt: number; contentType: string; data: Buffer }>();

  app.get('/api/youtube/avatar', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).end();
      return;
    }
    if (parsed.protocol !== 'https:' || !ALLOWED_YT_IMG_HOSTS.has(parsed.hostname)) {
      res.status(403).end();
      return;
    }

    const now = Date.now();
    const cached = ytAvatarCache.get(parsed.href);
    if (cached && cached.expiresAt > now) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached.data);
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const imgRes = await fetch(parsed.href, { signal: controller.signal });
      clearTimeout(timeout);
      if (!imgRes.ok) {
        res.status(404).end();
        return;
      }
      const ct = imgRes.headers.get('content-type') || 'image/jpeg';
      if (!ct.startsWith('image/')) {
        res.status(403).end();
        return;
      }
      const buf = Buffer.from(await imgRes.arrayBuffer());
      if (buf.length > 2 * 1024 * 1024) {
        res.status(413).end();
        return;
      }
      if (ytAvatarCache.size > 120) {
        const oldestKey = ytAvatarCache.keys().next().value;
        if (oldestKey) ytAvatarCache.delete(oldestKey);
      }
      ytAvatarCache.set(parsed.href, { expiresAt: now + 60 * 60 * 1000, contentType: ct, data: buf });
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).end();
    }
  });

  const pickBestThumbnail = (videoId: string): string => {
    return `/api/youtube/thumb/${videoId}`;
  };

  const proxyArtistImg = (url?: string): string | undefined => {
    if (!url || !url.startsWith('https://')) return undefined;
    try {
      const parsed = new URL(url);
      if (!ALLOWED_YT_IMG_HOSTS.has(parsed.hostname)) return undefined;
      return `/api/youtube/avatar?url=${encodeURIComponent(parsed.href)}`;
    } catch {
      return undefined;
    }
  };

  const extractVideosFromTree = (root: unknown, seenIds: Set<string>): YouTubeVideoMeta[] => {
    const out: YouTubeVideoMeta[] = [];
    const stack: unknown[] = [root];
    while (stack.length > 0 && out.length < 48) {
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object') continue;
      if (Array.isArray(cur)) {
        for (let i = cur.length - 1; i >= 0; i--) stack.push(cur[i]);
        continue;
      }
      const obj = cur as Record<string, unknown>;
      if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
        const vr = obj.videoRenderer as {
          videoId?: string;
          title?: unknown;
          ownerText?: unknown;
          longBylineText?: unknown;
          shortBylineText?: unknown;
          lengthText?: unknown;
          shortViewCountText?: unknown;
          viewCountText?: unknown;
          publishedTimeText?: unknown;
          thumbnail?: { thumbnails?: Array<{ url?: string; width?: number }> };
        };
        const vid = typeof vr.videoId === 'string' ? vr.videoId : '';
        if (vid && /^[a-zA-Z0-9_-]{11}$/.test(vid) && !seenIds.has(vid)) {
          seenIds.add(vid);
          const durationText = getRunsText(vr.lengthText) || undefined;
          const title = getRunsText(vr.title) || 'Vídeo do YouTube';
          const author =
            getRunsText(vr.ownerText) ||
            getRunsText(vr.longBylineText) ||
            getRunsText(vr.shortBylineText) ||
            'YouTube';
          const viewsText = getRunsText(vr.shortViewCountText) || getRunsText(vr.viewCountText) || undefined;
          const publishedText = getRunsText(vr.publishedTimeText) || undefined;
          out.push({
            videoId: vid,
            title,
            author,
            thumbnailUrl: pickBestThumbnail(vid),
            watchUrl: `https://www.youtube.com/watch?v=${vid}`,
            durationSec: parseDurationText(durationText),
            durationText,
            viewsText,
            publishedText,
          });
        }
        continue;
      }
      const values = Object.values(obj);
      for (let i = values.length - 1; i >= 0; i--) {
        if (values[i] && typeof values[i] === 'object') stack.push(values[i]);
      }
    }
    return out;
  };

  const extractContinuationToken = (root: unknown): string | null => {
    const stack: unknown[] = [root];
    while (stack.length > 0) {
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object') continue;
      if (Array.isArray(cur)) {
        for (let i = cur.length - 1; i >= 0; i--) stack.push(cur[i]);
        continue;
      }
      const obj = cur as Record<string, unknown>;
      const cir = obj.continuationItemRenderer as
        | { continuationEndpoint?: { continuationCommand?: { token?: string } } }
        | undefined;
      const tok = cir?.continuationEndpoint?.continuationCommand?.token;
      if (typeof tok === 'string' && tok.length > 10) return tok;
      const values = Object.values(obj);
      for (let i = values.length - 1; i >= 0; i--) {
        if (values[i] && typeof values[i] === 'object') stack.push(values[i]);
      }
    }
    return null;
  };

  const extractArtistMeta = (root: unknown): YouTubeArtistMeta | null => {
    const stack: unknown[] = [root];
    while (stack.length > 0) {
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object') continue;
      if (Array.isArray(cur)) {
        for (let i = cur.length - 1; i >= 0; i--) stack.push(cur[i]);
        continue;
      }
      const obj = cur as Record<string, unknown>;
      if (obj.officialCardViewModel && typeof obj.officialCardViewModel === 'object') {
        const card = obj.officialCardViewModel as {
          header?: {
            pageHeaderViewModel?: {
              title?: { dynamicTextViewModel?: { text?: { content?: string } } };
              metadata?: {
                contentMetadataViewModel?: {
                  metadataRows?: Array<{ metadataParts?: Array<{ text?: { content?: string } }> }>;
                };
              };
            };
          };
        };
        const hdr = card.header?.pageHeaderViewModel;
        const name = hdr?.title?.dynamicTextViewModel?.text?.content?.trim();
        if (name) {
          const rows = hdr?.metadata?.contentMetadataViewModel?.metadataRows ?? [];
          const parts = rows
            .flatMap((r) => (r.metadataParts ?? []).map((p) => p.text?.content?.trim() ?? ''))
            .filter(Boolean);
          const handle = parts.find((p) => p.startsWith('@'));
          const metaParts = parts.filter((p) => p !== handle);
          const serialized = JSON.stringify(card);
          const avatarMatch = serialized.match(/https:\/\/yt3\.ggpht\.com\/[^"]+/);
          const bannerMatch = serialized.match(/https:\/\/yt3\.googleusercontent\.com\/[^"]+/);
          return {
            name,
            handle,
            metaText: metaParts.length > 0 ? metaParts.join(' · ') : undefined,
            avatarUrl: proxyArtistImg(avatarMatch?.[0]),
            bannerUrl: proxyArtistImg(bannerMatch?.[0]),
          };
        }
      }
      if (obj.channelRenderer && typeof obj.channelRenderer === 'object') {
        const cr = obj.channelRenderer as {
          title?: unknown;
          subscriberCountText?: unknown;
          videoCountText?: unknown;
          thumbnail?: { thumbnails?: Array<{ url?: string; width?: number }> };
        };
        const name = getRunsText(cr.title);
        if (name) {
          const rawUrl = cr.thumbnail?.thumbnails?.slice(-1)[0]?.url;
          const avatarUrl = rawUrl
            ? rawUrl.startsWith('//')
              ? `https:${rawUrl}`
              : rawUrl
            : undefined;
          const subs = getRunsText(cr.subscriberCountText);
          const vids = getRunsText(cr.videoCountText);
          return {
            name,
            avatarUrl: proxyArtistImg(avatarUrl),
            metaText: [subs, vids].filter(Boolean).join(' · ') || undefined,
          };
        }
      }
      const values = Object.values(obj);
      for (let i = values.length - 1; i >= 0; i--) {
        if (values[i] && typeof values[i] === 'object') stack.push(values[i]);
      }
    }
    return null;
  };

  const storeContinuation = (session: Omit<YtContinuationSession, 'expiresAt'>): string => {
    const now = Date.now();
    if (ytContinuations.size > 150) {
      for (const [k, v] of ytContinuations) {
        if (v.expiresAt < now || ytContinuations.size > 120) ytContinuations.delete(k);
      }
    }
    const token = crypto.randomBytes(12).toString('hex');
    ytContinuations.set(token, { ...session, expiresAt: now + 15 * 60 * 1000 });
    return token;
  };

  app.get('/api/youtube/search', async (req, res) => {
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (rawToken) {
      const session = ytContinuations.get(rawToken);
      if (!session || session.expiresAt < Date.now()) {
        ytContinuations.delete(rawToken);
        res.status(410).json({ ok: false, message: 'Sessão de busca expirada. Pesquise novamente.' });
        return;
      }
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        const contRes = await fetch(`https://www.youtube.com/youtubei/v1/search?key=${encodeURIComponent(session.apiKey)}`, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
          },
          body: JSON.stringify({
            context: {
              client: { clientName: 'WEB', clientVersion: session.clientVersion, hl: 'pt-BR', gl: 'BR' },
            },
            continuation: session.continuation,
          }),
        });
        clearTimeout(timeout);
        if (!contRes.ok) {
          res.status(502).json({ ok: false, message: 'Não foi possível carregar mais vídeos agora.' });
          return;
        }
        const json = await contRes.json();
        const results = extractVideosFromTree(json, session.seenIds);
        const nextCont = extractContinuationToken(json);
        let nextToken: string | null = null;
        if (nextCont && results.length > 0) {
          session.continuation = nextCont;
          session.expiresAt = Date.now() + 15 * 60 * 1000;
          nextToken = rawToken;
        } else {
          ytContinuations.delete(rawToken);
        }
        res.json({ ok: true, results, nextToken });
        return;
      } catch (err) {
        console.error('YouTube search continuation error:', err);
        res.status(502).json({ ok: false, message: 'Erro ao carregar mais vídeos.' });
        return;
      }
    }

    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    if (!rawQ) {
      res.status(400).json({ ok: false, message: 'Digite o nome da música ou do cantor.' });
      return;
    }

    const cacheKey = rawQ.toLowerCase();
    const cached = ytSearchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({
        ok: true,
        results: cached.results,
        artist: cached.artist,
        nextToken: cached.nextToken,
      });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7500);
      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(rawQ)}`;
      const htmlRes = await fetch(searchUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
          'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
        },
      });
      clearTimeout(timeout);

      if (!htmlRes.ok) {
        res.status(502).json({
          ok: false,
          message: 'Não foi possível buscar vídeos agora. Tente colar o link do YouTube diretamente.',
        });
        return;
      }

      const html = await htmlRes.text();
      const seenIds = new Set<string>();
      let results: YouTubeVideoMeta[] = [];
      let artist: YouTubeArtistMeta | null = null;
      let nextToken: string | null = null;

      const dataMatch = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
      if (dataMatch) {
        try {
          const parsed = JSON.parse(dataMatch[1]);
          artist = extractArtistMeta(parsed);
          results = extractVideosFromTree(parsed, seenIds);
          const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
          const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || '2.20261222.00.00';
          const cont = extractContinuationToken(parsed);
          if (apiKey && cont && results.length > 0) {
            nextToken = storeContinuation({ apiKey, clientVersion, continuation: cont, seenIds });
          }
        } catch {
          // Fallback to regex below
        }
      }

      // Fallback safety if ytInitialData structure changes
      if (results.length === 0) {
        const regex = /"videoId":"([a-zA-Z0-9_-]{11})"/g;
        let match: RegExpExecArray | null;
        while ((match = regex.exec(html)) !== null && seenIds.size < 20) {
          seenIds.add(match[1]);
        }
        const ids = Array.from(seenIds);
        results = (await Promise.all(ids.map((id) => fetchYouTubeOembed(id)))).filter(
          (v): v is YouTubeVideoMeta => v !== null
        );
      }

      if (ytSearchCache.size > 150) {
        const firstKey = ytSearchCache.keys().next().value;
        if (firstKey) ytSearchCache.delete(firstKey);
      }
      ytSearchCache.set(cacheKey, {
        expiresAt: Date.now() + 10 * 60 * 1000,
        results,
        artist,
        nextToken,
      });

      res.json({ ok: true, results, artist, nextToken });
    } catch (err) {
      console.error('YouTube search error:', err);
      res.status(502).json({
        ok: false,
        message: 'Não foi possível buscar vídeos agora. Tente colar o link do YouTube diretamente.',
      });
    }
  });

  // Helper to safely clamp AI-extracted normalized joint coordinates
  const clampPair = (raw: unknown, fallback: [number, number]): [number, number] => {
    if (!Array.isArray(raw) || raw.length < 2) return fallback;
    const x = Number(raw[0]);
    const y = Number(raw[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return fallback;
    return [
      Number(Math.max(0.06, Math.min(0.94, x)).toFixed(2)),
      Number(Math.max(0.04, Math.min(0.92, y)).toFixed(2)),
    ];
  };

  const sanitizePoseFrame = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const hipShift = Number(obj.hipShift);
    const torsoLean = Number(obj.torsoLean);
    return {
      lElbow: clampPair(obj.lElbow, [0.3, 0.39]),
      rElbow: clampPair(obj.rElbow, [0.7, 0.39]),
      lHand: clampPair(obj.lHand, [0.22, 0.48]),
      rHand: clampPair(obj.rHand, [0.78, 0.48]),
      lKnee: clampPair(obj.lKnee, [0.39, 0.69]),
      rKnee: clampPair(obj.rKnee, [0.61, 0.69]),
      lFoot: clampPair(obj.lFoot, [0.36, 0.85]),
      rFoot: clampPair(obj.rFoot, [0.64, 0.85]),
      hipShift: Number.isFinite(hipShift) ? Number(Math.max(-0.14, Math.min(0.14, hipShift)).toFixed(2)) : 0,
      torsoLean: Number.isFinite(torsoLean) ? Number(Math.max(-0.22, Math.min(0.22, torsoLean)).toFixed(2)) : 0,
    };
  };

  // Gemini AI watches a YouTube dance video & builds a synced choreography sequence with real joint poses
  const choreoCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

  app.post('/api/ai/analyze-choreo', async (req, res) => {
    const rawVideoId = typeof req.body?.videoId === 'string' ? req.body.videoId : '';
    const videoId = extractYouTubeId(rawVideoId);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    const author = typeof req.body?.author === 'string' ? req.body.author.trim().slice(0, 80) : '';
    const rawDur = Number(req.body?.durationSec);
    const durationSec = Number.isFinite(rawDur) && rawDur >= 20 ? Math.min(420, Math.round(rawDur)) : 180;

    if (!title) {
      res.status(400).json({ ok: false, message: 'Título do vídeo é obrigatório.' });
      return;
    }

    const cacheKey = `v3|${videoId ?? title.toLowerCase()}|${Math.round(durationSec / 20)}`;
    const cached = choreoCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        message: 'Chave da IA não configurada no servidor.',
      });
      return;
    }

    const allowedMovesList = Array.from(VALID_MOVE_IDS).join(', ');
    const targetStepCount = Math.max(12, Math.min(28, Math.round(durationSec / 8)));
    const prompt = `Você é um coreógrafo especialista em Just Dance.
${videoId ? 'ASSISTA AO VÍDEO DO YOUTUBE ANEXADO com atenção do início ao fim.' : 'Analise a música abaixo.'}
Título: "${title}"
Canal/Artista: "${author || 'Desconhecido'}"
Duração real: ${durationSec} segundos.

OBJETIVO PRINCIPAL: Faça o boneco dançar IGUAL ao dançarino do vídeo focando nos **PASSOS PRINCIPAIS (assinatura)**!
Em vez de inventar micro-variações aleatórias a cada segundo:
1. Primeiro identifique de 4 a 6 **passos principais** marcantes do vídeo (especialmente os do refrão e das partes repetidas) e liste-os em "signatureMoves".
2. Construa ${targetStepCount} blocos claros cobrindo de 0 até ${Math.max(20, durationSec - 4)} segundos SEM lacunas, **reutilizando e repetindo exatamente o mesmo nome e pose-chave** toda vez que o mesmo passo principal voltar no vídeo (ex.: toda vez que repetir o refrão).
3. Marque "isSignature": true nos passos principais mais icônicos da dança.

REGRAS OBRIGATÓRIAS DE FIDELIDADE AO VÍDEO:
1. ${videoId ? 'COPIE OS MOVIMENTOS PRINCIPAIS REAIS QUE O(S) DANÇARINO(S) FAZEM NO VÍDEO (e observe os pictogramas no canto inferior direito se for gameplay de Just Dance).' : 'Use apenas passos principais autênticos e reconhecíveis dessa música.'}
2. NUNCA coloque passos sem relação com o vídeo/música.
3. Para cada passo, preencha:
   - move: ID mais parecido desta lista: ${allowedMovesList}
   - label: nome curto (até 4 palavras, em pt-BR) do passo PRINCIPAL real
   - tip: instrução clara e curta (até 14 palavras, em pt-BR) descrevendo braços, quadril e pernas
   - section: "Intro", "Verso", "Pré-refrão", "Refrão", "Ponte" ou "Final"
   - lyricHint: trecho curto opcional cantado nesse momento
   - isSignature: true se for um dos passos principais/marcantes
   - customPose: objeto com "start" e "end" (duas poses-chave amplas, limpas e bem diferentes para o boneco reproduzir o passo principal com clareza!).
     Sistema de coordenadas normalizado [x, y] (de 0.0 a 1.0):
     - Cabeça fixa perto de [0.5, 0.16], ombros perto de y=0.28, quadril perto de y=0.54, pés perto de y=0.85
     - l = lado esquerdo da tela (x menor que 0.5), r = lado direito da tela (x maior que 0.5)
     - Mão pra cima: y entre 0.05 e 0.22; mão no peito/cintura: y entre 0.36 e 0.52; mão aberta pro lado: x entre 0.08 e 0.22 (esq) ou 0.78 e 0.92 (dir)
     - hipShift entre -0.10 (quadril esq) e +0.10 (quadril dir); torsoLean entre -0.14 e +0.14
     - Faça poses AMPLAS e fáceis de imitar, exatamente no padrão do vídeo!
4. Responda somente em português do Brasil.`;

    const poseFrameSchema = {
      type: 'object',
      properties: {
        lElbow: { type: 'array', items: { type: 'number' } },
        rElbow: { type: 'array', items: { type: 'number' } },
        lHand: { type: 'array', items: { type: 'number' } },
        rHand: { type: 'array', items: { type: 'number' } },
        lKnee: { type: 'array', items: { type: 'number' } },
        rKnee: { type: 'array', items: { type: 'number' } },
        lFoot: { type: 'array', items: { type: 'number' } },
        rFoot: { type: 'array', items: { type: 'number' } },
        hipShift: { type: 'number' },
        torsoLean: { type: 'number' },
      },
      required: ['lElbow', 'rElbow', 'lHand', 'rHand', 'lKnee', 'rKnee', 'lFoot', 'rFoot', 'hipShift', 'torsoLean'],
    };

    const responseFormat = {
      type: 'text' as const,
      mime_type: 'application/json' as const,
      schema: {
        type: 'object',
        properties: {
          bpm: { type: 'integer', description: 'BPM estimado entre 65 e 175' },
          style: { type: 'string', description: 'Estilo musical curto em português' },
          difficulty: { type: 'string', description: 'Fácil, Médio ou Difícil' },
          coachSummary: { type: 'string', description: 'Resumo curto da coreografia em 1 frase' },
          signatureMoves: {
            type: 'array',
            items: { type: 'string' },
            description: 'Lista de 4 a 6 nomes curtos dos passos principais da música',
          },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                timeSec: { type: 'number' },
                durationSec: { type: 'number' },
                move: { type: 'string' },
                label: { type: 'string' },
                tip: { type: 'string' },
                section: { type: 'string' },
                lyricHint: { type: 'string' },
                isSignature: { type: 'boolean' },
                customPose: {
                  type: 'object',
                  properties: {
                    start: poseFrameSchema,
                    end: poseFrameSchema,
                  },
                  required: ['start', 'end'],
                },
              },
              required: ['timeSec', 'durationSec', 'move', 'label', 'tip', 'section', 'customPose'],
            },
          },
        },
        required: ['bpm', 'style', 'difficulty', 'coachSummary', 'signatureMoves', 'steps'],
      },
    };

    try {
      let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;
      let videoAnalyzed = false;

      if (videoId) {
        const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
        try {
          interaction = await ai.interactions.create({
            model: 'gemini-helium',
            input: [
              {
                type: 'video',
                uri: watchUrl,
                mime_type: 'video/mp4',
              },
              {
                type: 'text',
                text: prompt,
              },
            ],
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: responseFormat,
          });
          videoAnalyzed = true;
        } catch (videoErr) {
          console.warn('Direct YouTube video URI analysis unavailable, falling back to full-duration prompt:', videoErr instanceof Error ? videoErr.message : videoErr);
        }
      }

      if (!interaction) {
        interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: prompt.replace('ASSISTA AO VÍDEO DO YOUTUBE ANEXADO com atenção do início ao fim.', 'Analise fielmente os passos principais da coreografia oficial conhecida desta música/vídeo.'),
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: responseFormat,
        });
      }

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ ok: false, message: 'A IA não retornou uma análise válida. Tente novamente.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        bpm?: number;
        style?: string;
        difficulty?: string;
        coachSummary?: string;
        signatureMoves?: unknown[];
        steps?: Array<{
          timeSec?: number;
          durationSec?: number;
          move?: string;
          label?: string;
          tip?: string;
          section?: string;
          lyricHint?: string;
          isSignature?: boolean;
          customPose?: { start?: unknown; end?: unknown };
        }>;
      };

      const bpm = Math.max(65, Math.min(175, Math.round(Number(parsed.bpm) || 112)));
      const difficulty =
        parsed.difficulty === 'Fácil' || parsed.difficulty === 'Difícil' ? parsed.difficulty : 'Médio';
      const rawSteps = Array.isArray(parsed.steps) ? parsed.steps : [];
      const signatureMoves = Array.isArray(parsed.signatureMoves)
        ? parsed.signatureMoves
            .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
            .map((m) => m.trim().slice(0, 32))
            .slice(0, 6)
        : [];

      const safeSteps = rawSteps
        .map((s, idx) => {
          const move = typeof s.move === 'string' && VALID_MOVE_IDS.has(s.move) ? s.move : 'hip_sway';
          const dur = Math.max(2, Math.min(18, Number(s.durationSec) || 7));
          const t = Math.max(0, Number(s.timeSec) || idx * dur);
          const startFrame = sanitizePoseFrame(s.customPose?.start);
          const endFrame = sanitizePoseFrame(s.customPose?.end);
          return {
            index: idx,
            beat: Math.round((t * bpm) / 60),
            timeSec: Number(t.toFixed(1)),
            durationSec: Number(dur.toFixed(1)),
            move,
            label: typeof s.label === 'string' && s.label.trim() ? s.label.trim().slice(0, 34) : undefined,
            tip: typeof s.tip === 'string' && s.tip.trim() ? s.tip.trim().slice(0, 120) : undefined,
            section: typeof s.section === 'string' ? s.section.slice(0, 20) : 'Dança',
            lyricHint: typeof s.lyricHint === 'string' ? s.lyricHint.slice(0, 42) : undefined,
            isGold: idx > 0 && idx % 6 === 0,
            isSignature: Boolean(s.isSignature),
            ...(startFrame && endFrame ? { customPose: { start: startFrame, end: endFrame } } : {}),
          };
        })
        .sort((a, b) => a.timeSec - b.timeSec)
        .map((s, idx) => ({ ...s, index: idx }));

      if (safeSteps.length < 4) {
        res.status(502).json({ ok: false, message: 'Não foi possível mapear passos suficientes para este vídeo.' });
        return;
      }

      const payload = {
        ok: true,
        analysis: {
          bpm,
          style: typeof parsed.style === 'string' ? parsed.style.slice(0, 32) : 'Pop Dance',
          difficulty,
          videoAnalyzed,
          source: videoAnalyzed ? 'youtube_video' : 'ai_text',
          coachSummary:
            typeof parsed.coachSummary === 'string'
              ? parsed.coachSummary.slice(0, 180)
              : 'Siga os passos principais e espelhe os braços com energia!',
          signatureMoves,
          steps: safeSteps,
        },
      };

      if (choreoCache.size > 150) {
        const firstKey = choreoCache.keys().next().value;
        if (firstKey) choreoCache.delete(firstKey);
      }
      choreoCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, payload });
      res.json(payload);
    } catch (err) {
      console.error('AI analyze-choreo error:', err);
      res.status(502).json({
        ok: false,
        message: 'Falha ao analisar coreografia com a IA. Verifique a conexão e tente novamente.',
      });
    }
  });

  // Gemini AI personalized coaching feedback based on real measured camera match stats
  app.post('/api/ai/dance-feedback', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ ok: false, message: 'Serviço de IA indisponível no momento.' });
      return;
    }

    const body = req.body ?? {};
    const clampPct = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Math.round(Number(v)))) : 0);
    const clampInt = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(999, Math.round(Number(v)))) : 0);

    const videoTitle = typeof body.videoTitle === 'string' ? body.videoTitle.trim().slice(0, 120) : 'Coreografia';
    const modeLabel = body.mode === 'direct' ? 'Comparação direta esqueleto-a-esqueleto (MP4)' : 'Vídeo do YouTube + IA';
    const avgMatchPct = clampPct(body.avgMatchPct);
    const bestMatchPct = clampPct(body.bestMatchPct);
    const armsPct = clampPct(body.armsPct);
    const legsPct = clampPct(body.legsPct);
    const symmetryPct = clampPct(body.symmetryPct);
    const perfectCount = clampInt(body.perfectCount);
    const superCount = clampInt(body.superCount);
    const goodCount = clampInt(body.goodCount);
    const missCount = clampInt(body.missCount);
    const worstMoves = Array.isArray(body.worstMoves)
      ? body.worstMoves.filter((m: unknown) => typeof m === 'string').slice(0, 4).join(', ')
      : '';

    const prompt = `Você é um professor animado e objetivo de dança. Avalie os resultados reais capturados pela câmera do aluno:
Vídeo: ${videoTitle}
Modo: ${modeLabel}
Precisão média: ${avgMatchPct}% (pico: ${bestMatchPct}%)
Braços: ${armsPct}% | Pernas: ${legsPct}% | Simetria: ${symmetryPct}%
Avaliações: ${perfectCount} PERFECT, ${superCount} SUPER, ${goodCount} GOOD, ${missCount} X
Passos que precisaram de mais atenção: ${worstMoves || 'nenhum específico'}

Dê feedback prático, motivador e direto em português do Brasil (sem emojis excessivos).`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              headline: { type: 'string', description: 'Título curto do desempenho (até 8 palavras)' },
              strength: { type: 'string', description: 'Principal ponto forte observado (1 frase)' },
              tips: {
                type: 'array',
                items: { type: 'string' },
                description: '2 dicas práticas e específicas para melhorar na próxima rodada',
              },
            },
            required: ['headline', 'strength', 'tips'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ ok: false, message: 'A IA não retornou o feedback.' });
        return;
      }

      const parsed = JSON.parse(rawText) as { headline?: string; strength?: string; tips?: string[] };
      res.json({
        ok: true,
        feedback: {
          headline: typeof parsed.headline === 'string' ? parsed.headline.slice(0, 80) : 'Ótima energia na pista!',
          strength:
            typeof parsed.strength === 'string'
              ? parsed.strength.slice(0, 200)
              : `Você manteve média de ${avgMatchPct}% acompanhando a música.`,
          tips: Array.isArray(parsed.tips)
            ? parsed.tips.filter((t) => typeof t === 'string').slice(0, 3).map((t) => t.slice(0, 160))
            : ['Afaste um pouco o celular para enquadrar melhor o corpo inteiro.'],
        },
      });
    } catch (err) {
      console.error('AI dance-feedback error:', err);
      res.status(502).json({ ok: false, message: 'Não foi possível gerar o feedback da IA agora.' });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    const session: ClientSession = {
      ws,
      playerId: crypto.randomUUID(),
      roomCode: null,
      alive: true,
    };
    sessionsByWs.set(ws, session);

    ws.on('pong', () => {
      session.alive = true;
    });

    sendJson(ws, { type: 'session:init', playerId: session.playerId });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        sendJson(ws, { type: 'error', message: 'Mensagem inválida recebida pelo servidor.' });
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'room:create') {
        detachFromRoom(session);
        const requestedPlayerId = typeof msg.playerId === 'string' && msg.playerId.length <= 64
          ? msg.playerId
          : session.playerId;
        session.playerId = requestedPlayerId;

        const code = generateRoomCode();
        const songId = isValidSongId(msg.songId) ? msg.songId : DEFAULT_SONG_ID;
        const rawCustom = msg.customSong && typeof msg.customSong === 'object' ? (msg.customSong as Record<string, unknown>) : null;
        const safeCustom =
          rawCustom &&
          isValidSongId(rawCustom.id) &&
          rawCustom.id === songId &&
          typeof rawCustom.title === 'string' &&
          Array.isArray(rawCustom.steps) &&
          rawCustom.steps.length <= 125
            ? rawCustom
            : null;
        const isPublic = msg.isPublic !== false;

        const player: PlayerState = {
          id: session.playerId,
          name: sanitizeName(msg.name),
          color: sanitizeColor(msg.color),
          avatarIcon: sanitizeAvatarIcon(msg.avatarIcon),
          isHost: true,
          ready: true,
          connected: true,
          score: 0,
          combo: 0,
          maxCombo: 0,
          stars: 0,
          perfects: 0,
          supers: 0,
          goods: 0,
          oks: 0,
          misses: 0,
          lastJudgment: null,
          finished: false,
          lastUpdated: Date.now(),
        };

        const room: RoomState = {
          code,
          hostId: session.playerId,
          isPublic,
          selectedSongId: songId,
          customSongData: safeCustom,
          phase: 'lobby',
          countdownStartAt: null,
          gameStartAt: null,
          players: new Map([[session.playerId, player]]),
          reactions: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };

        rooms.set(code, room);
        joinSocketToRoom(session, code);
        sendJson(ws, { type: 'room:joined', playerId: session.playerId, room: serializeRoom(room) });
        return;
      }

      if (type === 'room:join') {
        const code = normalizeRoomCode(msg.code);
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'error', message: `Sala ${code || ''} não encontrada. Confira o código e tente novamente.` });
          return;
        }

        const requestedPlayerId = typeof msg.playerId === 'string' && msg.playerId.length <= 64
          ? msg.playerId
          : session.playerId;

        const existingPlayer = room.players.get(requestedPlayerId);
        const connectedCount = Array.from(room.players.values()).filter((p) => p.connected && p.id !== requestedPlayerId).length;
        if (!existingPlayer && connectedCount >= MAX_PLAYERS_PER_ROOM) {
          sendJson(ws, { type: 'error', message: `A sala ${code} já está cheia (máximo de 6 jogadores).` });
          return;
        }

        if (session.roomCode && session.roomCode !== code) {
          detachFromRoom(session);
        }

        session.playerId = requestedPlayerId;

        if (existingPlayer) {
          existingPlayer.name = sanitizeName(msg.name);
          existingPlayer.color = sanitizeColor(msg.color);
          existingPlayer.avatarIcon = sanitizeAvatarIcon(msg.avatarIcon);
          existingPlayer.connected = true;
          existingPlayer.lastUpdated = Date.now();
        } else {
          room.players.set(session.playerId, {
            id: session.playerId,
            name: sanitizeName(msg.name),
            color: sanitizeColor(msg.color),
            avatarIcon: sanitizeAvatarIcon(msg.avatarIcon),
            isHost: false,
            ready: true,
            connected: true,
            score: 0,
            combo: 0,
            maxCombo: 0,
            stars: 0,
            perfects: 0,
            supers: 0,
            goods: 0,
            oks: 0,
            misses: 0,
            lastJudgment: null,
            finished: false,
            lastUpdated: Date.now(),
          });
        }

        room.updatedAt = Date.now();
        joinSocketToRoom(session, code);
        sendJson(ws, { type: 'room:joined', playerId: session.playerId, room: serializeRoom(room) });
        broadcastRoom(code);
        return;
      }

      if (type === 'room:leave') {
        detachFromRoom(session);
        sendJson(ws, { type: 'room:left' });
        return;
      }

      const room = session.roomCode ? rooms.get(session.roomCode) : undefined;
      if (!room) {
        sendJson(ws, { type: 'error', message: 'Você não está em uma sala ativa.' });
        return;
      }

      const player = room.players.get(session.playerId);
      if (!player) return;

      if (type === 'player:profile') {
        player.name = sanitizeName(msg.name);
        player.color = sanitizeColor(msg.color);
        player.avatarIcon = sanitizeAvatarIcon(msg.avatarIcon);
        player.lastUpdated = Date.now();
        room.updatedAt = Date.now();
        broadcastRoom(room.code);
        return;
      }

      if (type === 'player:ready') {
        player.ready = Boolean(msg.ready);
        player.lastUpdated = Date.now();
        room.updatedAt = Date.now();
        broadcastRoom(room.code);
        return;
      }

      if (type === 'room:selectSong') {
        if (room.hostId !== session.playerId) return;
        const songId = isValidSongId(msg.songId) ? msg.songId : null;
        if (!songId) return;
        const rawCustom = msg.customSong && typeof msg.customSong === 'object' ? (msg.customSong as Record<string, unknown>) : null;
        room.selectedSongId = songId;
        room.customSongData =
          rawCustom &&
          isValidSongId(rawCustom.id) &&
          rawCustom.id === songId &&
          typeof rawCustom.title === 'string' &&
          Array.isArray(rawCustom.steps) &&
          rawCustom.steps.length <= 125
            ? rawCustom
            : null;
        room.updatedAt = Date.now();
        broadcastRoom(room.code);
        return;
      }

      if (type === 'room:start') {
        if (room.hostId !== session.playerId) return;
        if (room.phase === 'countdown' || room.phase === 'playing') return;

        resetPlayersForMatch(room);
        const now = Date.now();
        room.phase = 'countdown';
        room.countdownStartAt = now;
        room.gameStartAt = now + 3500;
        room.updatedAt = now;
        broadcastRoom(room.code);

        const targetCode = room.code;
        const expectedStart = room.gameStartAt;
        setTimeout(() => {
          const current = rooms.get(targetCode);
          if (!current || current.phase !== 'countdown' || current.gameStartAt !== expectedStart) return;
          current.phase = 'playing';
          current.updatedAt = Date.now();
          broadcastRoom(targetCode);
        }, 3500);
        return;
      }

      if (type === 'player:score') {
        if (room.phase !== 'playing' && room.phase !== 'countdown') return;
        const clampInt = (val: unknown, max: number) =>
          typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(max, Math.floor(val))) : 0;

        player.score = clampInt(msg.score, 25000);
        player.combo = clampInt(msg.combo, 500);
        player.maxCombo = Math.max(player.maxCombo, clampInt(msg.maxCombo, 500));
        player.stars = clampInt(msg.stars, 6);
        player.perfects = clampInt(msg.perfects, 500);
        player.supers = clampInt(msg.supers, 500);
        player.goods = clampInt(msg.goods, 500);
        player.oks = clampInt(msg.oks, 500);
        player.misses = clampInt(msg.misses, 500);
        player.lastJudgment = typeof msg.lastJudgment === 'string' ? msg.lastJudgment.slice(0, 12) : null;
        player.lastUpdated = Date.now();
        room.updatedAt = Date.now();
        broadcastRoom(room.code);
        return;
      }

      if (type === 'player:finish') {
        const clampInt = (val: unknown, max: number) =>
          typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(max, Math.floor(val))) : 0;

        player.score = clampInt(msg.score, 25000);
        player.combo = clampInt(msg.combo, 500);
        player.maxCombo = Math.max(player.maxCombo, clampInt(msg.maxCombo, 500));
        player.stars = clampInt(msg.stars, 6);
        player.perfects = clampInt(msg.perfects, 500);
        player.supers = clampInt(msg.supers, 500);
        player.goods = clampInt(msg.goods, 500);
        player.oks = clampInt(msg.oks, 500);
        player.misses = clampInt(msg.misses, 500);
        player.finished = true;
        player.lastUpdated = Date.now();

        const connectedPlayers = Array.from(room.players.values()).filter((p) => p.connected);
        if (connectedPlayers.length > 0 && connectedPlayers.every((p) => p.finished)) {
          room.phase = 'results';
        }
        room.updatedAt = Date.now();
        broadcastRoom(room.code);
        return;
      }

      if (type === 'room:backToLobby') {
        if (room.hostId !== session.playerId && room.phase !== 'results') return;
        room.phase = 'lobby';
        room.countdownStartAt = null;
        room.gameStartAt = null;
        for (const p of room.players.values()) {
          if (!p.connected) {
            room.players.delete(p.id);
          } else {
            p.finished = false;
            p.ready = true;
          }
        }
        room.updatedAt = Date.now();
        broadcastRoom(room.code);
        return;
      }

      if (type === 'room:reaction') {
        const text = typeof msg.text === 'string' && VALID_REACTIONS.has(msg.text) ? msg.text : null;
        if (!text) return;
        room.reactions.push({
          id: crypto.randomUUID(),
          playerId: player.id,
          playerName: player.name,
          playerColor: player.color,
          text,
          timestamp: Date.now(),
        });
        room.reactions = room.reactions.slice(-12);
        room.updatedAt = Date.now();
        broadcastRoom(room.code);
        return;
      }
    });

    ws.on('close', () => {
      detachFromRoom(session);
      sessionsByWs.delete(ws);
    });

    ws.on('error', () => {
      detachFromRoom(session);
      sessionsByWs.delete(ws);
    });
  });

  // Periodic WebSocket heartbeat & stale room cleanup
  const heartbeat = setInterval(() => {
    for (const [ws, session] of sessionsByWs.entries()) {
      if (!session.alive) {
        detachFromRoom(session);
        sessionsByWs.delete(ws);
        ws.terminate();
        continue;
      }
      session.alive = false;
      ws.ping();
    }

    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
      if (!anyConnected && now - room.updatedAt > 60_000) {
        rooms.delete(code);
        socketsByRoom.delete(code);
      }
    }
  }, 25_000);

  wss.on('close', () => clearInterval(heartbeat));

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PULSO server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
