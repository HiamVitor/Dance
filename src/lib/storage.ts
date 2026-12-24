import { AVATAR_COLORS } from '../data/songs';
import {
  AiChoreoRecord,
  AvatarIconId,
  MatchHistoryEntry,
  MatchMode,
  PlayerProfile,
  Song,
  SongRecord,
  StoredGameData,
  SweatStats,
} from '../types/game';

const STORAGE_KEY = 'pulso_dance_data_v1';

function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayKey(): string {
  const prev = new Date(Date.now() - 86400000);
  const y = prev.getFullYear();
  const m = String(prev.getMonth() + 1).padStart(2, '0');
  const d = String(prev.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const DEFAULT_SWEAT = (): SweatStats => ({
  totalCalories: 0,
  dailyGoalKcal: 150,
  streakDays: 0,
  lastDanceDate: null,
  todayCalories: 0,
  todayDate: getTodayKey(),
});

const DEFAULT_DATA = (): StoredGameData => ({
  profile: {
    id: generateLocalId(),
    name: 'Dançarino',
    color: AVATAR_COLORS[0],
    avatarIcon: 'star',
  },
  records: {},
  totalPlays: 0,
  aiChoreos: {},
  customSongs: [],
  favorites: [],
  history: [],
  sweat: DEFAULT_SWEAT(),
});

export function loadStoredData(): StoredGameData {
  if (typeof window === 'undefined') return DEFAULT_DATA();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DATA();
    const parsed = JSON.parse(raw) as Partial<StoredGameData>;
    const today = getTodayKey();
    const rawSweat = parsed.sweat;
    const sweat: SweatStats = {
      totalCalories: typeof rawSweat?.totalCalories === 'number' ? rawSweat.totalCalories : 0,
      dailyGoalKcal:
        typeof rawSweat?.dailyGoalKcal === 'number' && rawSweat.dailyGoalKcal >= 30
          ? Math.min(2000, Math.round(rawSweat.dailyGoalKcal))
          : 150,
      streakDays: typeof rawSweat?.streakDays === 'number' ? rawSweat.streakDays : 0,
      lastDanceDate: typeof rawSweat?.lastDanceDate === 'string' ? rawSweat.lastDanceDate : null,
      todayCalories:
        rawSweat?.todayDate === today && typeof rawSweat?.todayCalories === 'number'
          ? rawSweat.todayCalories
          : 0,
      todayDate: today,
    };

    return {
      profile: {
        id: typeof parsed.profile?.id === 'string' && parsed.profile.id ? parsed.profile.id : generateLocalId(),
        name:
          typeof parsed.profile?.name === 'string' && parsed.profile.name.trim()
            ? parsed.profile.name.trim().slice(0, 18)
            : 'Dançarino',
        color: typeof parsed.profile?.color === 'string' ? parsed.profile.color : AVATAR_COLORS[0],
        avatarIcon: (parsed.profile?.avatarIcon as AvatarIconId) || 'star',
      },
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
      totalPlays: typeof parsed.totalPlays === 'number' ? parsed.totalPlays : 0,
      aiChoreos: parsed.aiChoreos && typeof parsed.aiChoreos === 'object' ? parsed.aiChoreos : {},
      customSongs: Array.isArray(parsed.customSongs) ? parsed.customSongs.slice(0, 40) : [],
      favorites: Array.isArray(parsed.favorites)
        ? parsed.favorites.filter((id): id is string => typeof id === 'string').slice(0, 200)
        : [],
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 40) : [],
      sweat,
    };
  } catch {
    return DEFAULT_DATA();
  }
}

export function saveStoredData(data: StoredGameData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function updateProfile(current: StoredGameData, patch: Partial<PlayerProfile>): StoredGameData {
  const next: StoredGameData = {
    ...current,
    profile: {
      ...current.profile,
      ...patch,
      name: (patch.name ?? current.profile.name).trim().slice(0, 18) || 'Dançarino',
    },
  };
  saveStoredData(next);
  return next;
}

export function toggleFavoriteSong(current: StoredGameData, songId: string): StoredGameData {
  const exists = current.favorites.includes(songId);
  const favorites = exists
    ? current.favorites.filter((id) => id !== songId)
    : [songId, ...current.favorites].slice(0, 200);
  const next: StoredGameData = { ...current, favorites };
  saveStoredData(next);
  return next;
}

export function updateDailyGoal(current: StoredGameData, goalKcal: number): StoredGameData {
  const safeGoal = Math.max(30, Math.min(2000, Math.round(goalKcal)));
  const next: StoredGameData = {
    ...current,
    sweat: {
      ...current.sweat,
      dailyGoalKcal: safeGoal,
    },
  };
  saveStoredData(next);
  return next;
}

export function recordMatchScore(
  current: StoredGameData,
  songId: string,
  score: number,
  stars: number,
  maxCombo: number,
  meta?: {
    title: string;
    artist: string;
    calories?: number;
    mode?: MatchMode;
    durationSec?: number;
  }
): { next: StoredGameData; isNewRecord: boolean } {
  const prev: SongRecord = current.records[songId] ?? {
    bestScore: 0,
    bestStars: 0,
    plays: 0,
    bestCombo: 0,
  };
  const isNewRecord = score > prev.bestScore;
  const today = getTodayKey();
  const yesterday = getYesterdayKey();
  const kcal = Math.max(0, Math.round(meta?.calories ?? 0));

  let streakDays = current.sweat.streakDays;
  if (current.sweat.lastDanceDate !== today) {
    streakDays = current.sweat.lastDanceDate === yesterday ? streakDays + 1 : 1;
  }
  const todayCalories =
    current.sweat.todayDate === today ? current.sweat.todayCalories + kcal : kcal;

  const entry: MatchHistoryEntry | null = meta
    ? {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        songId,
        title: meta.title,
        artist: meta.artist,
        score,
        stars,
        calories: kcal,
        mode: meta.mode ?? 'solo_corpo',
        durationSec: Math.round(meta.durationSec ?? 0),
        playedAt: Date.now(),
      }
    : null;

  const next: StoredGameData = {
    ...current,
    totalPlays: current.totalPlays + 1,
    records: {
      ...current.records,
      [songId]: {
        bestScore: Math.max(prev.bestScore, score),
        bestStars: Math.max(prev.bestStars, stars),
        plays: prev.plays + 1,
        bestCombo: Math.max(prev.bestCombo, maxCombo),
      },
    },
    history: entry ? [entry, ...current.history].slice(0, 40) : current.history,
    sweat: {
      ...current.sweat,
      totalCalories: current.sweat.totalCalories + kcal,
      todayCalories,
      todayDate: today,
      streakDays,
      lastDanceDate: today,
    },
  };
  saveStoredData(next);
  return { next, isNewRecord };
}

export function saveAiChoreo(
  current: StoredGameData,
  songId: string,
  record: AiChoreoRecord
): StoredGameData {
  const next: StoredGameData = {
    ...current,
    aiChoreos: {
      ...current.aiChoreos,
      [songId]: record,
    },
  };
  saveStoredData(next);
  return next;
}

export function saveCustomSong(
  current: StoredGameData,
  song: Song,
  aiRecord: AiChoreoRecord
): StoredGameData {
  const filtered = current.customSongs.filter((s) => s.id !== song.id);
  const next: StoredGameData = {
    ...current,
    customSongs: [song, ...filtered].slice(0, 40),
    aiChoreos: {
      ...current.aiChoreos,
      [song.id]: aiRecord,
    },
  };
  saveStoredData(next);
  return next;
}

export function removeCustomSong(current: StoredGameData, songId: string): StoredGameData {
  const nextAi = { ...current.aiChoreos };
  delete nextAi[songId];
  const next: StoredGameData = {
    ...current,
    customSongs: current.customSongs.filter((s) => s.id !== songId),
    favorites: current.favorites.filter((id) => id !== songId),
    aiChoreos: nextAi,
  };
  saveStoredData(next);
  return next;
}
