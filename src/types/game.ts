export type AppTab = 'songs' | 'dance' | 'youtube' | 'rooms' | 'profile';

export type Difficulty = 'Fácil' | 'Médio' | 'Difícil';

export type EditionGroup =
  | 'JD Friends'
  | 'Clássicos'
  | 'JD 3–2016'
  | 'JD 2017–2022'
  | 'JD 2023–2025'
  | 'Brasil & Latino';

export type MoveId =
  | 'nossa_hands'
  | 'assim_heart'
  | 'delicia_wave'
  | 'side_step_left'
  | 'side_step_right'
  | 'step_touch_clap'
  | 'hip_sway'
  | 'disco_point'
  | 'hands_up_jump'
  | 'clap_high'
  | 'cross_chest_drop'
  | 'crouch_bounce'
  | 'double_wave'
  | 'lasso_spin'
  | 'shoulder_shimmy'
  | 'gangnam_ride'
  | 'rasputin_kick'
  | 'ymca_y'
  | 'ymca_m'
  | 'ymca_c'
  | 'ymca_a'
  | 'macarena_pose'
  | 't_open_step'
  | 'star_jump'
  | 'moonwalk_slide'
  | 'robot_pop'
  | 'shuffle_feet'
  | 'heart_bloom'
  | 'samba_spin'
  | 'superman_fly'
  | 'wave_roll'
  | 'victory_v';

export type Judgment = 'PERFECT' | 'SUPER' | 'GOOD' | 'OK' | 'X';

export type TrackingMode = 'loading' | 'mediapipe' | 'motion' | 'tap';

export type CameraPipSize = 'mini' | 'medium' | 'full' | 'hidden';

export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'results';

export type AvatarIconId =
  | 'bolt'
  | 'star'
  | 'flame'
  | 'disc'
  | 'heart'
  | 'crown'
  | 'wave'
  | 'diamond';

export interface MoveDefinition {
  id: MoveId;
  label: string;
  shortLabel: string;
  tip: string;
  accent: string;
  arrowType: 'up' | 'down' | 'left' | 'right' | 'sides' | 'clap' | 'circle' | 'hip' | 'diagonal';
}

export interface CustomPoseFrame {
  lElbow: [number, number];
  rElbow: [number, number];
  lHand: [number, number];
  rHand: [number, number];
  lKnee: [number, number];
  rKnee: [number, number];
  lFoot: [number, number];
  rFoot: [number, number];
  hipShift: number;
  torsoLean: number;
}

export interface CustomStepPose {
  start: CustomPoseFrame;
  end: CustomPoseFrame;
}

export interface ChoreographyStep {
  index: number;
  beat: number;
  timeSec: number;
  durationSec: number;
  move: MoveId;
  label?: string;
  tip?: string;
  section?: string;
  lyricHint?: string;
  isGold?: boolean;
  isSignature?: boolean;
  customPose?: CustomStepPose;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  genre: string;
  edition: string;
  editionGroup: EditionGroup;
  bpm: number;
  durationSec: number;
  difficulty: Difficulty;
  accentColor: string;
  secondaryColor: string;
  coverImage?: string;
  svgTheme?: 'samba' | 'neon' | 'disco' | 'street' | 'pop' | 'latin' | 'retro';
  musicStyle: 'tropical' | 'funk' | 'disco' | 'hiphop' | 'samba' | 'synth';
  description: string;
  featured?: boolean;
  youtubeVideoId?: string;
  aiGenerated?: boolean;
  steps: ChoreographyStep[];
}

export interface AiChoreoRecord {
  youtubeVideoId?: string;
  youtubeTitle?: string;
  youtubeAuthor?: string;
  youtubeThumbnail?: string;
  durationSec?: number;
  videoAnalyzed?: boolean;
  source?: 'youtube_video' | 'mp4_skeleton' | 'ai_text';
  bpm: number;
  style: string;
  difficulty: Difficulty;
  coachSummary: string;
  signatureMoves?: string[];
  steps: ChoreographyStep[];
  generatedAt: number;
}

export type MatchMode = 'solo_corpo' | 'solo_bracos' | 'duo_p1' | 'duo_p2';

export interface MatchHistoryEntry {
  id: string;
  songId: string;
  title: string;
  artist: string;
  score: number;
  stars: number;
  calories: number;
  mode: MatchMode;
  durationSec: number;
  playedAt: number;
}

export interface SweatStats {
  totalCalories: number;
  dailyGoalKcal: number;
  streakDays: number;
  lastDanceDate: string | null;
  todayCalories: number;
  todayDate: string;
}

export interface PlayerProfile {
  id: string;
  name: string;
  color: string;
  avatarIcon: AvatarIconId;
}

export interface SongRecord {
  bestScore: number;
  bestStars: number;
  plays: number;
  bestCombo: number;
}

export interface StoredGameData {
  profile: PlayerProfile;
  records: Record<string, SongRecord>;
  totalPlays: number;
  aiChoreos: Record<string, AiChoreoRecord>;
  customSongs: Song[];
  favorites: string[];
  history: MatchHistoryEntry[];
  sweat: SweatStats;
}

export interface RoomPlayer {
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

export interface RoomReaction {
  id: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  text: string;
  timestamp: number;
}

export interface RoomState {
  code: string;
  hostId: string;
  isPublic: boolean;
  selectedSongId: string;
  customSongData?: Song | null;
  phase: RoomPhase;
  countdownStartAt: number | null;
  gameStartAt: number | null;
  maxPlayers: number;
  players: RoomPlayer[];
  reactions: RoomReaction[];
}

export interface PublicRoomSummary {
  code: string;
  hostName: string;
  selectedSongId: string;
  playerCount: number;
  maxPlayers: number;
}

export interface TimelineSegment {
  index: number;
  label: string;
  section?: string;
  timeSec: number;
  judgment: Judgment;
  pct: number;
}

export interface MatchResult {
  songId: string;
  score: number;
  stars: number;
  maxCombo: number;
  perfects: number;
  supers: number;
  goods: number;
  oks: number;
  misses: number;
  isNewRecord: boolean;
  calories?: number;
  mode?: MatchMode;
  durationSec?: number;
  timeline?: TimelineSegment[];
}
