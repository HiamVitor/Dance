// Verified embeddable Just Dance YouTube video IDs so popular songs
// open straight into the real YouTube video even on static hosts (GitHub Pages).
import { JUST_DANCE_FRIENDS_VIDEOS } from './justDanceFriendsVideos';

function normalize(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const PRESET_BY_TITLE_ARTIST: Record<string, string> = {
  'dare|gorillaz': 'EVI39nWPgSM',
  'girls just want to have fun|cyndi lauper': 'Iw-V5_C4EpY',
  'acceptable in the 80s|calvin harris': 'LSEHUA-WRv8',
  'can t get you out of my head|kylie minogue': 'ZwHbaTKEuUw',
  'cotton eye joe|rednex': 'ie-3L9NOiQs',
  'groove is in the heart|deee lite': 'xVanWSA6mXo',
  'heart of glass|blondie': 'sC_NfwuCvZk',
  'hot n cold|katy perry': 'UUeiSHQ8dSM',
  'i like to move it|reel 2 real': 'k3BkPE5w-kc',
  'kids in america|kim wilde': 'CkVoxfqxVmM',
  'le freak|chic': 'fs82b91Oj-4',
  'mashed potato time|dee dee sharp': 'aWqkRltIyXA',
  'ring my bell|anita ward': '7UfXJFpmW-g',
  'u can t touch this|mc hammer': 't29UjRbBasg',
  'who let the dogs out|baha men': 'GVh-lNPd2eI',
  'womanizer|britney spears': 'L91pBkd-1Ic',
  'tik tok|kesha': '7tyGB3iQO1Q',
  'rasputin|boney m': 'fCv5q2yoqAY',
  'toxic|britney spears': 'aSfDT7IFWzQ',
  'crazy in love|beyonce': '7wa_GR9uP9k',
  's o s|rihanna': 'CaCsgErZNWQ',
  'hey ya|outkast': 'CXM37ljOb_w',
  'i got you i feel good|james brown': 'h12HnfCoPMA',
  'it s raining men|the weather girls': 'dKyTqUWQiSQ',
  'blinding lights|the weeknd': 'hnVwwzCVoqg',
  'party rock anthem|lmfao': 'YKlJnhHEh2Q',
  'gangnam style|psy': 'kI6YEL_tEco',
  'y m c a|village people': 'KG9HF7NpgYw',
  'happy|pharrell williams': 'no2bb4V3Z2A',
  'uptown funk|mark ronson ft bruno mars': '9QAdPjMqHKE',
  'shape of you|ed sheeran': 'M9TWXiUH6n0',
  'havana|camila cabello': 'FKUJ3SIovBM',
  'bad guy|billie eilish': 'cp6em-W5abs',
  'levitating|dua lipa': 'ZUL5-mYg_us',
  'dynamite|bts': 'CM7ZSzCkx0Y',
  'flowers|miley cyrus': 'NSn0Lvusw0A',
  'espresso|sabrina carpenter': '9R-5pv-97ZY',
  'ai se eu te pego|michel telo': 'kXcp-WRP22A',
  'despacito|luis fonsi daddy yankee': 'SkkMNQcevk0',
  'waka waka|shakira': 'OobR681KUTo',
  'macarena|los del rio': 'D3Zw2-J8jBk',
  'danza kuduro|don omar ft lucenzo': 'rGsDh7pblHI',
  'dancando|ivete sangalo': '91kSXCBlkr8',
  'balada|gusttavo lima': 'x50h5VCqJSQ',
  'sua cara|major lazer ft anitta pabllo': 'KJpRSECmj94',
};

export interface PresetYouTubeSong {
  videoId: string;
  title: string;
  artist: string;
  thumbnailUrl: string;
  watchUrl: string;
}

function toTitleCase(input: string): string {
  return input
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

const seenPresetIds = new Set<string>();
const CORE_PRESETS: PresetYouTubeSong[] = Object.entries(PRESET_BY_TITLE_ARTIST).map(
  ([key, videoId]) => {
    seenPresetIds.add(videoId);
    const [rawTitle, rawArtist] = key.split('|');
    return {
      videoId,
      title: toTitleCase(rawTitle || videoId),
      artist: toTitleCase(rawArtist || 'Just Dance'),
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }
);

const JDF_PRESETS: PresetYouTubeSong[] = JUST_DANCE_FRIENDS_VIDEOS.filter(([videoId]) => {
  if (seenPresetIds.has(videoId)) return false;
  seenPresetIds.add(videoId);
  return true;
}).map(([videoId, title, artist]) => ({
  videoId,
  title,
  artist,
  thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
}));

export const PRESET_SONGS_LIST: PresetYouTubeSong[] = [...CORE_PRESETS, ...JDF_PRESETS];

export function searchPresetYouTubeSongs(query: string, maxResults = 60): PresetYouTubeSong[] {
  const q = normalize(query);
  if (!q) return PRESET_SONGS_LIST.slice(0, maxResults);
  const terms = q.split(' ').filter(Boolean);
  return PRESET_SONGS_LIST.filter((song) => {
    const haystack = normalize(`${song.title} ${song.artist}`);
    return terms.every((t) => haystack.includes(t));
  }).slice(0, maxResults);
}

export function getPresetYouTubeId(title: string, artist: string): string | undefined {
  const key = `${normalize(title)}|${normalize(artist)}`;
  return PRESET_BY_TITLE_ARTIST[key];
}
