import { ChoreographyStep, Difficulty, MoveId, Song } from '../types/game';
import {
  ACCENT_PALETTE,
  RAW_JUST_DANCE_SONGS,
  RawSongEntry,
  SECONDARY_PALETTE,
  SVG_THEMES,
} from './justDanceCatalog';
import heroDanceStageImg from '../assets/images/hero_dance_stage_1797809899631.jpg';
import songFogoImg from '../assets/images/song_fogo_1797809900020.jpg';
import songMeianoiteImg from '../assets/images/song_meianoite_1797809899991.jpg';
import songUrbanoImg from '../assets/images/song_urbano_1797809902865.jpg';
import songVeraoImg from '../assets/images/song_verao_1797809900487.jpg';
import { getPresetYouTubeId } from './youtubePresets';
import { JUST_DANCE_FRIENDS_VIDEOS } from './justDanceFriendsVideos';
export { MOVE_DEFINITIONS } from './moves';

export const AVATAR_COLORS = [
  '#FF4D5A',
  '#F5B700',
  '#10B981',
  '#3B82F6',
  '#F97316',
  '#E11D48',
];

export const AVATAR_ICONS = [
  { id: 'bolt', label: 'Raio' },
  { id: 'star', label: 'Estrela' },
  { id: 'flame', label: 'Fogo' },
  { id: 'disc', label: 'Vinil' },
  { id: 'heart', label: 'Pulso' },
  { id: 'crown', label: 'Coroa' },
  { id: 'wave', label: 'Onda' },
  { id: 'diamond', label: 'Gema' },
] as const;

export const QUICK_REACTIONS = ['Mandou bem!', 'Bora!', 'Uau!', 'Fogo!'] as const;

const COVER_BY_STYLE: Record<RawSongEntry[8], string | undefined> = {
  tropical: songVeraoImg,
  funk: songMeianoiteImg,
  disco: songFogoImg,
  hiphop: songUrbanoImg,
  samba: undefined,
  synth: undefined,
};

interface SectionBlock {
  section: string;
  moves: Array<{ move: MoveId; lyricHint?: string; isGold?: boolean }>;
}

// Hand-crafted signature routines matching the REAL iconic dance steps!
const SIGNATURE_CHOREO: Record<string, SectionBlock[]> = {
  'Ai Se Eu Te Pego': [
    {
      section: 'Intro',
      moves: [
        { move: 'step_touch_clap', lyricHint: 'Prepara no ritmo!' },
        { move: 'hip_sway', lyricHint: 'Solta o quadril' },
        { move: 'side_step_left' },
        { move: 'side_step_right' },
      ],
    },
    {
      section: 'Refrão',
      moves: [
        { move: 'nossa_hands', lyricHint: 'Nossa, nossa!', isGold: true },
        { move: 'assim_heart', lyricHint: 'Assim você me mata' },
        { move: 'delicia_wave', lyricHint: 'Ai se eu te pego!' },
        { move: 'nossa_hands', lyricHint: 'Delícia, delícia!', isGold: true },
        { move: 'assim_heart', lyricHint: 'Assim você me mata' },
        { move: 'step_touch_clap', lyricHint: 'Ai, ai se eu te pego' },
      ],
    },
    {
      section: 'Verso',
      moves: [
        { move: 'side_step_left', lyricHint: 'Sábado na balada' },
        { move: 'side_step_right', lyricHint: 'A galera começou a dançar' },
        { move: 'hip_sway' },
        { move: 'shoulder_shimmy' },
      ],
    },
    {
      section: 'Final',
      moves: [
        { move: 'nossa_hands', lyricHint: 'Nossa, nossa!', isGold: true },
        { move: 'assim_heart', lyricHint: 'Assim você me mata' },
        { move: 'delicia_wave', lyricHint: 'Ai se eu te pego!' },
        { move: 'hands_up_jump', lyricHint: 'Mãos pro alto!' },
        { move: 'star_jump', lyricHint: 'Pose final!', isGold: true },
      ],
    },
  ],
  'Y.M.C.A.': [
    {
      section: 'Verso',
      moves: [
        { move: 'side_step_left' },
        { move: 'side_step_right' },
        { move: 'step_touch_clap' },
        { move: 'disco_point' },
      ],
    },
    {
      section: 'Refrão',
      moves: [
        { move: 'ymca_y', lyricHint: 'Y!', isGold: true },
        { move: 'ymca_m', lyricHint: 'M!' },
        { move: 'ymca_c', lyricHint: 'C!' },
        { move: 'ymca_a', lyricHint: 'A!' },
        { move: 'ymca_y', lyricHint: 'Y!', isGold: true },
        { move: 'ymca_m', lyricHint: 'M!' },
        { move: 'ymca_c', lyricHint: 'C!' },
        { move: 'ymca_a', lyricHint: 'A!' },
      ],
    },
    {
      section: 'Final',
      moves: [
        { move: 'clap_high' },
        { move: 'double_wave' },
        { move: 'star_jump', isGold: true },
      ],
    },
  ],
  'Gangnam Style': [
    {
      section: 'Intro',
      moves: [
        { move: 'crouch_bounce' },
        { move: 'side_step_left' },
        { move: 'side_step_right' },
        { move: 'cross_chest_drop' },
      ],
    },
    {
      section: 'Refrão',
      moves: [
        { move: 'gangnam_ride', lyricHint: 'Oppa Gangnam Style!', isGold: true },
        { move: 'gangnam_ride', lyricHint: 'Passo do cavalo!' },
        { move: 'lasso_spin', lyricHint: 'Gira o laço!', isGold: true },
        { move: 'lasso_spin' },
        { move: 'gangnam_ride' },
        { move: 'star_jump', lyricHint: 'Ei, sexy lady!' },
      ],
    },
  ],
  'Rasputin': [
    {
      section: 'Intro',
      moves: [
        { move: 't_open_step' },
        { move: 'side_step_left' },
        { move: 'side_step_right' },
        { move: 'clap_high' },
      ],
    },
    {
      section: 'Refrão',
      moves: [
        { move: 'rasputin_kick', lyricHint: 'Ra-ra-Rasputin!', isGold: true },
        { move: 'rasputin_kick', lyricHint: 'Chute alternado!' },
        { move: 'cross_chest_drop' },
        { move: 'hands_up_jump', lyricHint: 'Clap your hands!' },
        { move: 'rasputin_kick', isGold: true },
        { move: 'disco_point' },
      ],
    },
  ],
  'Macarena': [
    {
      section: 'Refrão',
      moves: [
        { move: 'macarena_pose', lyricHint: 'Braços, ombros, cabeça, quadril!', isGold: true },
        { move: 'macarena_pose' },
        { move: 'hip_sway', lyricHint: 'Eeeh Macarena!' },
        { move: 'clap_high', lyricHint: 'Aiii!' },
      ],
    },
  ],
  'Blinding Lights': [
    {
      section: 'Intro',
      moves: [
        { move: 'side_step_left' },
        { move: 'side_step_right' },
        { move: 'shoulder_shimmy' },
        { move: 'disco_point' },
      ],
    },
    {
      section: 'Refrão',
      moves: [
        { move: 'hands_up_jump', lyricHint: 'I said ooh!', isGold: true },
        { move: 'double_wave' },
        { move: 'side_step_right' },
        { move: 'side_step_left' },
        { move: 'disco_point', isGold: true },
        { move: 'cross_chest_drop' },
      ],
    },
  ],
  'Uptown Funk': [
    {
      section: 'Verso',
      moves: [
        { move: 'shoulder_shimmy' },
        { move: 'hip_sway' },
        { move: 'side_step_right' },
        { move: 'step_touch_clap' },
      ],
    },
    {
      section: 'Refrão',
      moves: [
        { move: 'disco_point', lyricHint: 'Uptown Funk you up!', isGold: true },
        { move: 'cross_chest_drop' },
        { move: 'lasso_spin' },
        { move: 'hands_up_jump' },
        { move: 'star_jump', isGold: true },
      ],
    },
  ],
  'Despacito': [
    {
      section: 'Verso',
      moves: [
        { move: 'hip_sway', lyricHint: 'Sente o balanço' },
        { move: 'delicia_wave' },
        { move: 'side_step_left' },
        { move: 'side_step_right' },
      ],
    },
    {
      section: 'Refrão',
      moves: [
        { move: 'delicia_wave', lyricHint: 'Des-pa-cito!', isGold: true },
        { move: 'hip_sway' },
        { move: 'double_wave' },
        { move: 'step_touch_clap' },
      ],
    },
  ],
};

// Structured musical phrases per genre so even non-signature tracks have real dance phrasing!
const GENRE_STRUCTURES: Record<RawSongEntry[8], SectionBlock[]> = {
  samba: [
    { section: 'Intro', moves: [{ move: 'step_touch_clap' }, { move: 'hip_sway' }, { move: 'side_step_left' }, { move: 'side_step_right' }] },
    { section: 'Refrão', moves: [{ move: 'delicia_wave', isGold: true }, { move: 'double_wave' }, { move: 'nossa_hands' }, { move: 'step_touch_clap' }, { move: 'hip_sway' }, { move: 'clap_high', isGold: true }] },
    { section: 'Verso', moves: [{ move: 'side_step_left' }, { move: 'shoulder_shimmy' }, { move: 'side_step_right' }, { move: 'assim_heart' }] },
    { section: 'Final', moves: [{ move: 'hands_up_jump' }, { move: 'double_wave' }, { move: 'star_jump', isGold: true }] },
  ],
  disco: [
    { section: 'Intro', moves: [{ move: 'side_step_right' }, { move: 'side_step_left' }, { move: 'step_touch_clap' }, { move: 't_open_step' }] },
    { section: 'Refrão', moves: [{ move: 'disco_point', isGold: true }, { move: 'disco_point' }, { move: 'clap_high' }, { move: 'double_wave' }, { move: 'hands_up_jump', isGold: true }, { move: 'hip_sway' }] },
    { section: 'Verso', moves: [{ move: 'shoulder_shimmy' }, { move: 't_open_step' }, { move: 'step_touch_clap' }, { move: 'side_step_right' }] },
    { section: 'Final', moves: [{ move: 'disco_point', isGold: true }, { move: 'lasso_spin' }, { move: 'star_jump', isGold: true }] },
  ],
  funk: [
    { section: 'Intro', moves: [{ move: 'crouch_bounce' }, { move: 'hip_sway' }, { move: 'shoulder_shimmy' }, { move: 'step_touch_clap' }] },
    { section: 'Refrão', moves: [{ move: 'cross_chest_drop', isGold: true }, { move: 'hip_sway' }, { move: 'crouch_bounce' }, { move: 'lasso_spin', isGold: true }, { move: 'side_step_left' }, { move: 'side_step_right' }] },
    { section: 'Verso', moves: [{ move: 'shoulder_shimmy' }, { move: 'delicia_wave' }, { move: 'step_touch_clap' }, { move: 'assim_heart' }] },
    { section: 'Final', moves: [{ move: 'crouch_bounce' }, { move: 'hands_up_jump' }, { move: 'star_jump', isGold: true }] },
  ],
  hiphop: [
    { section: 'Intro', moves: [{ move: 'cross_chest_drop' }, { move: 'crouch_bounce' }, { move: 'side_step_left' }, { move: 'side_step_right' }] },
    { section: 'Refrão', moves: [{ move: 'cross_chest_drop', isGold: true }, { move: 'side_step_right' }, { move: 'side_step_left' }, { move: 'crouch_bounce' }, { move: 'hands_up_jump', isGold: true }, { move: 'step_touch_clap' }] },
    { section: 'Verso', moves: [{ move: 'shoulder_shimmy' }, { move: 'crouch_bounce' }, { move: 't_open_step' }, { move: 'cross_chest_drop' }] },
    { section: 'Final', moves: [{ move: 'gangnam_ride' }, { move: 'clap_high' }, { move: 'star_jump', isGold: true }] },
  ],
  tropical: [
    { section: 'Intro', moves: [{ move: 'step_touch_clap' }, { move: 'double_wave' }, { move: 'side_step_left' }, { move: 'side_step_right' }] },
    { section: 'Refrão', moves: [{ move: 'hands_up_jump', isGold: true }, { move: 'double_wave' }, { move: 'hip_sway' }, { move: 'assim_heart' }, { move: 'clap_high', isGold: true }, { move: 'delicia_wave' }] },
    { section: 'Verso', moves: [{ move: 'side_step_right' }, { move: 'side_step_left' }, { move: 'shoulder_shimmy' }, { move: 'step_touch_clap' }] },
    { section: 'Final', moves: [{ move: 'lasso_spin' }, { move: 'hands_up_jump' }, { move: 'star_jump', isGold: true }] },
  ],
  synth: [
    { section: 'Intro', moves: [{ move: 't_open_step' }, { move: 'side_step_left' }, { move: 'side_step_right' }, { move: 'disco_point' }] },
    { section: 'Refrão', moves: [{ move: 'hands_up_jump', isGold: true }, { move: 'disco_point' }, { move: 'double_wave' }, { move: 'cross_chest_drop' }, { move: 'clap_high', isGold: true }, { move: 't_open_step' }] },
    { section: 'Verso', moves: [{ move: 'shoulder_shimmy' }, { move: 'side_step_left' }, { move: 'side_step_right' }, { move: 'crouch_bounce' }] },
    { section: 'Final', moves: [{ move: 'hands_up_jump' }, { move: 'star_jump', isGold: true }] },
  ],
};

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function buildStructuredSteps(
  title: string,
  bpm: number,
  durationSec: number,
  musicStyle: RawSongEntry[8],
  difficulty: Difficulty
): ChoreographyStep[] {
  const secPerBeat = 60 / bpm;
  const beatsPerMove = difficulty === 'Difícil' ? 3 : 4;
  const stepSec = secPerBeat * beatsPerMove;
  const blocks = SIGNATURE_CHOREO[title] ?? GENRE_STRUCTURES[musicStyle];

  // Flatten blocks into a full repeating structured song arc
  const flat: Array<{ section: string; move: MoveId; lyricHint?: string; isGold?: boolean }> = [];
  for (const block of blocks) {
    for (const m of block.moves) {
      flat.push({ section: block.section, move: m.move, lyricHint: m.lyricHint, isGold: m.isGold });
    }
  }

  const steps: ChoreographyStep[] = [];
  let beat = 4; // 4-beat intro count-in
  let idx = 0;

  while (beat * secPerBeat < durationSec - 2) {
    const item = flat[idx % flat.length];
    steps.push({
      index: idx,
      beat,
      timeSec: Number((beat * secPerBeat).toFixed(2)),
      durationSec: Number(stepSec.toFixed(2)),
      move: item.move,
      section: item.section,
      lyricHint: item.lyricHint,
      isGold: item.isGold || item.move === 'star_jump',
    });
    beat += beatsPerMove;
    idx++;
  }

  return steps;
}

const usedIds = new Set<string>();

function makeUniqueId(title: string, artist: string): string {
  const base = slugify(`${title}-${artist}`).slice(0, 48) || 'musica';
  if (!usedIds.has(base)) {
    usedIds.add(base);
    return base;
  }
  let n = 2;
  while (usedIds.has(`${base}-${n}`)) n++;
  const next = `${base}-${n}`;
  usedIds.add(next);
  return next;
}

const FEATURED_TITLES = new Set([
  'Rasputin',
  'Uptown Funk',
  'Blinding Lights',
  'Hips Don\'t Lie',
  'Ai Se Eu Te Pego',
  'Despacito',
  'Gangnam Style',
  'Levitating',
]);

const BASE_SONGS: Song[] = RAW_JUST_DANCE_SONGS.map((entry, idx) => {
  const [title, artist, genre, edition, editionGroup, bpm, difficulty, durationSec, musicStyle] = entry;
  const id = makeUniqueId(title, artist);
  const accentColor = ACCENT_PALETTE[idx % ACCENT_PALETTE.length];
  const secondaryColor = SECONDARY_PALETTE[idx % SECONDARY_PALETTE.length];
  const usePhoto =
    idx < 4 ||
    (FEATURED_TITLES.has(title) && Boolean(COVER_BY_STYLE[musicStyle]));

  const coverImage = usePhoto ? COVER_BY_STYLE[musicStyle] : undefined;
  const svgTheme =
    musicStyle === 'samba'
      ? 'samba'
      : musicStyle === 'synth'
      ? 'neon'
      : musicStyle === 'disco'
      ? 'disco'
      : musicStyle === 'hiphop'
      ? 'street'
      : SVG_THEMES[idx % SVG_THEMES.length];

  return {
    id,
    title,
    artist,
    genre,
    edition,
    editionGroup,
    bpm,
    durationSec,
    difficulty,
    accentColor,
    secondaryColor,
    coverImage,
    svgTheme,
    musicStyle,
    featured: title === 'Rasputin' || title === 'Blinding Lights',
    youtubeVideoId: getPresetYouTubeId(title, artist),
    description: `Coreografia inspirada em ${edition} · ${genre} em ${bpm} BPM com passos guiados no ritmo.`,
    steps: buildStructuredSteps(title, bpm, durationSec, musicStyle, difficulty),
  };
});

const JD_FRIENDS_SONGS: Song[] = JUST_DANCE_FRIENDS_VIDEOS.map(([videoId, title, artist, durationSec], idx) => {
  const safeId = `jdf-${videoId.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const isExtreme = /extreme|hard|fast/i.test(title);
  const difficulty: Difficulty = isExtreme ? 'Difícil' : idx % 3 === 0 ? 'Fácil' : 'Médio';
  const bpm = isExtreme ? 128 : 112 + (idx % 18);
  const accentColor = ACCENT_PALETTE[idx % ACCENT_PALETTE.length];
  const secondaryColor = SECONDARY_PALETTE[idx % SECONDARY_PALETTE.length];
  return {
    id: safeId,
    title,
    artist,
    genre: 'Just Dance',
    edition: 'JD Friends',
    editionGroup: 'JD Friends',
    bpm,
    durationSec,
    difficulty,
    accentColor,
    secondaryColor,
    coverImage: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    svgTheme: SVG_THEMES[idx % SVG_THEMES.length],
    musicStyle: 'synth',
    youtubeVideoId: videoId,
    description: `Vídeo do canal @justdancefriends7586 · ${title} (${artist}).`,
    steps: buildStructuredSteps(title, bpm, durationSec, 'synth', difficulty),
  };
});

export const SONGS: Song[] = [
  ...BASE_SONGS,
  ...JD_FRIENDS_SONGS,
];

export const HERO_IMAGE = heroDanceStageImg;

export function getSongById(id: string): Song {
  return SONGS.find((s) => s.id === id) ?? SONGS[0];
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function calculateStars(score: number): number {
  if (score >= 12000) return 7; // Megastar
  if (score >= 11000) return 6; // Superstar
  if (score >= 10000) return 5;
  if (score >= 7600) return 4;
  if (score >= 5200) return 3;
  if (score >= 2800) return 2;
  if (score >= 800) return 1;
  return 0;
}
