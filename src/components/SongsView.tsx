import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Flame,
  Heart,
  Loader2,
  Play,
  Search,
  Sparkles,
  Square,
  Star,
  Trash2,
  Upload,
  Users,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import { formatDuration, HERO_IMAGE, SONGS } from '../data/songs';
import { searchPresetYouTubeSongs } from '../data/youtubePresets';
import { exportChoreoJson, parseImportedChoreo } from '../lib/shareCard';
import { fetchTrackPreview } from '../lib/trackPreview';
import {
  buildQuickYouTubeSong,
  extractYouTubeIdClient,
  resolveYouTubeOEmbedClient,
  YouTubeArtistMeta,
  YouTubeSearchResponse,
  YouTubeVideoMeta,
} from '../lib/youtubeChoreo';
import { AiChoreoRecord, Difficulty, EditionGroup, Song, SongRecord } from '../types/game';
import { SongArt } from './SongArt';

interface SongsViewProps {
  records: Record<string, SongRecord>;
  aiChoreos: Record<string, AiChoreoRecord>;
  customSongs: Song[];
  favorites: string[];
  onPlaySong: (song: Song) => void;
  onStartPlaylist: (songs: Song[]) => void;
  onToggleFavorite: (songId: string) => void;
  onCreateRoomWithSong: (song: Song) => void;
  onDeleteCustomSong?: (songId: string) => void;
  onImportCustomSong?: (song: Song, aiRecord: AiChoreoRecord) => void;
}

const EDITION_TABS: Array<'Todas' | 'Favoritas' | 'YouTube + IA' | EditionGroup> = [
  'Todas',
  'JD Friends',
  'Favoritas',
  'YouTube + IA',
  'Clássicos',
  'JD 3–2016',
  'JD 2017–2022',
  'JD 2023–2025',
  'Brasil & Latino',
];

const DIFFICULTY_FILTERS: Array<'Todas' | Difficulty> = ['Todas', 'Fácil', 'Médio', 'Difícil'];
const PAGE_SIZE = 24;

export function SongsView({
  records,
  aiChoreos,
  customSongs,
  favorites,
  onPlaySong,
  onStartPlaylist,
  onToggleFavorite,
  onCreateRoomWithSong,
  onDeleteCustomSong,
  onImportCustomSong,
}: SongsViewProps) {
  const [search, setSearch] = useState('');
  const [editionFilter, setEditionFilter] = useState<'Todas' | 'Favoritas' | 'YouTube + IA' | EditionGroup>('Todas');
  const [diffFilter, setDiffFilter] = useState<'Todas' | Difficulty>('Todas');
  const [sortBy, setSortBy] = useState<'default' | 'title' | 'bpm' | 'record'>('default');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [heroError, setHeroError] = useState(false);
  const [previewSongId, setPreviewSongId] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [ytQuery, setYtQuery] = useState('');
  const [ytSearching, setYtSearching] = useState(false);
  const [ytLoadingMore, setYtLoadingMore] = useState(false);
  const [ytResults, setYtResults] = useState<YouTubeVideoMeta[]>([]);
  const [ytArtist, setYtArtist] = useState<YouTubeArtistMeta | null>(null);
  const [ytNextToken, setYtNextToken] = useState<string | null>(null);
  const [ytFilterMode, setYtFilterMode] = useState<'all' | 'dance'>('all');
  const [ytSearchNote, setYtSearchNote] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      previewAudioRef.current?.pause();
      previewAudioRef.current = null;
    };
  }, []);

  const handleTogglePreview = async (song: Song) => {
    if (previewSongId === song.id) {
      previewAudioRef.current?.pause();
      setPreviewSongId(null);
      return;
    }

    previewAudioRef.current?.pause();
    setPreviewSongId(null);
    setPreviewLoadingId(song.id);

    const data = await fetchTrackPreview(song.title, song.artist);
    setPreviewLoadingId(null);
    if (!data.ok || !data.previewUrl) {
      return;
    }

    const audio = new Audio(data.previewUrl);
    audio.volume = 0.75;
    audio.onended = () => setPreviewSongId(null);
    previewAudioRef.current = audio;
    setPreviewSongId(song.id);
    audio.play().catch(() => {
      setPreviewSongId(null);
    });
  };

  const featuredSong = SONGS.find((s) => s.title === 'Blinding Lights') ?? SONGS[0];

  const allSongs = useMemo(() => [...customSongs, ...SONGS], [customSongs]);

  const filteredSongs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allSongs.filter((song) => {
      if (editionFilter === 'Favoritas') {
        if (!favorites.includes(song.id)) return false;
      } else if (editionFilter === 'YouTube + IA') {
        if (!song.aiGenerated && !aiChoreos[song.id]) return false;
      } else if (editionFilter !== 'Todas' && song.editionGroup !== editionFilter) {
        return false;
      }
      if (diffFilter !== 'Todas' && song.difficulty !== diffFilter) return false;
      if (!q) return true;
      return (
        song.title.toLowerCase().includes(q) ||
        song.artist.toLowerCase().includes(q) ||
        song.edition.toLowerCase().includes(q) ||
        song.genre.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'title') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortBy === 'bpm') {
      return [...list].sort((a, b) => b.bpm - a.bpm);
    }
    if (sortBy === 'record') {
      return [...list].sort((a, b) => (records[b.id]?.bestScore ?? 0) - (records[a.id]?.bestScore ?? 0));
    }
    return list;
  }, [allSongs, aiChoreos, favorites, search, editionFilter, diffFilter, sortBy, records]);

  const curatedPlaylists = useMemo(() => {
    const favSongs = allSongs.filter((s) => favorites.includes(s.id));
    const warmup = SONGS.filter((s) => s.difficulty === 'Fácil').slice(0, 3);
    const latino = SONGS.filter((s) => s.editionGroup === 'Brasil & Latino').slice(0, 4);
    const cardio = [...SONGS].sort((a, b) => b.bpm - a.bpm).slice(0, 3);
    return [
      ...(favSongs.length > 0 ? [{ id: 'favs', label: 'Suas favoritas', detail: `${favSongs.length} músicas`, songs: favSongs }] : []),
      { id: 'warmup', label: 'Aquecimento 10 min', detail: '3 fáceis', songs: warmup },
      { id: 'latino', label: 'Cardio Latino', detail: '4 ritmos', songs: latino },
      { id: 'cardio', label: 'Alta Energia', detail: '3 rápidas', songs: cardio },
    ];
  }, [allSongs, favorites]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportCustomSong) return;
    try {
      const text = await file.text();
      const parsed = parseImportedChoreo(text);
      if (!parsed) {
        setImportNotice('Arquivo inválido. Use um .json exportado pelo PULSO.');
        window.setTimeout(() => setImportNotice(null), 3000);
        return;
      }
      onImportCustomSong(parsed.song, parsed.aiRecord);
      setEditionFilter('YouTube + IA');
      setImportNotice(`Coreografia "${parsed.song.title}" importada!`);
      window.setTimeout(() => setImportNotice(null), 3000);
    } catch {
      setImportNotice('Não foi possível ler o arquivo.');
      window.setTimeout(() => setImportNotice(null), 3000);
    }
  };

  const handleDanceYouTubeVideo = (video: YouTubeVideoMeta) => {
    const { song, aiRecord } = buildQuickYouTubeSong(video);
    onImportCustomSong?.(song, aiRecord);
    onPlaySong(song);
  };

  const runYouTubeSearch = async (rawInput: string, mode: 'all' | 'dance') => {
    const raw = rawInput.trim();
    if (!raw) return;
    setYtSearchNote(null);
    setYtSearching(true);
    setYtNextToken(null);
    setYtArtist(null);
    try {
      // Direct URL or 11-char YouTube ID → resolve and dance immediately
      if (extractYouTubeIdClient(raw)) {
        const video = await resolveYouTubeOEmbedClient(raw);
        if (video) {
          handleDanceYouTubeVideo(video);
          return;
        }
      }

      const effectiveQuery = mode === 'dance' ? `${raw} just dance choreography` : raw;
      const isGithub = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
      if (!isGithub) {
        try {
          const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(effectiveQuery)}`);
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('application/json')) {
            const data = (await res.json()) as YouTubeSearchResponse;
            if (data.ok && Array.isArray(data.results) && data.results.length > 0) {
              setYtResults(data.results);
              setYtArtist(data.artist ?? null);
              setYtNextToken(data.nextToken ?? null);
              return;
            }
          }
        } catch {
          // Fall back to verified presets
        }
      }

      const presetMatches = searchPresetYouTubeSongs(raw, 100).map((p) => ({
        videoId: p.videoId,
        title: p.title,
        author: p.artist,
        thumbnailUrl: p.thumbnailUrl,
        watchUrl: p.watchUrl,
      }));
      setYtResults(presetMatches);
      if (presetMatches.length === 0) {
        setYtSearchNote('Não achamos na lista pronta. Clique em "Abrir no YouTube", copie o link da dança e cole aqui!');
      } else if (isGithub) {
        setYtSearchNote(`Mostrando todos os ${presetMatches.length} vídeos verificados encontrados para "${raw}". Para outros vídeos, clique em "Abrir no YouTube" e cole o link aqui.`);
      }
    } finally {
      setYtSearching(false);
    }
  };

  const handleYouTubeSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runYouTubeSearch(ytQuery, ytFilterMode);
  };

  const handleYouTubeLoadMore = async () => {
    if (!ytNextToken || ytLoadingMore) return;
    setYtLoadingMore(true);
    try {
      const res = await fetch(`/api/youtube/search?token=${encodeURIComponent(ytNextToken)}`);
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        setYtNextToken(null);
        return;
      }
      const data = (await res.json()) as YouTubeSearchResponse;
      if (data.ok && Array.isArray(data.results) && data.results.length > 0) {
        setYtResults((prev) => {
          const seen = new Set(prev.map((v) => v.videoId));
          return [...prev, ...data.results!.filter((v) => !seen.has(v.videoId))];
        });
        setYtNextToken(data.nextToken ?? null);
      } else {
        setYtNextToken(null);
      }
    } catch {
      setYtNextToken(null);
    } finally {
      setYtLoadingMore(false);
    }
  };

  const visibleSongs = filteredSongs.slice(0, visibleCount);
  const hasMore = visibleCount < filteredSongs.length;

  const resetPagination = () => setVisibleCount(PAGE_SIZE);

  return (
    <div className="space-y-10 pb-24 md:pb-12">
      {/* Hero Showcase */}
      <section className="relative overflow-hidden rounded-2xl bg-[#121620] border border-white/10">
        <div className="grid lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 relative min-h-[240px] sm:min-h-[320px] lg:min-h-[370px] overflow-hidden">
            {!heroError ? (
              <img
                src={HERO_IMAGE}
                alt="Dançarina acompanhando coreografia no celular"
                referrerPolicy="no-referrer"
                onError={() => setHeroError(true)}
                className="h-full w-full object-cover object-center"
              />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-[#2A151B] via-[#171C28] to-[#0B0D12]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#121620] via-[#121620]/30 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-[#121620]/25 lg:to-[#121620]" />
          </div>

          <div className="lg:col-span-5 flex flex-col justify-center p-6 sm:p-8 lg:p-10 space-y-5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#94A3B8] tabular-nums">
              <span>{SONGS.length} músicas</span>
              <span aria-hidden="true">·</span>
              <span>Coreografia em tela cheia</span>
              <span aria-hidden="true">·</span>
              <span>Até 6 pessoas</span>
            </div>

            <div className="space-y-3">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F5F7FA] leading-[1.1]">
                Sua sala vira pista de dança
              </h1>
              <p className="text-sm sm:text-base text-[#CBD5E1] leading-relaxed max-w-md">
                Explore {SONGS.length} músicas clássicas e recentes do Just Dance. Ao começar, a coreografia ocupa a tela principal e sua câmera fica minimizada no canto lendo seus passos.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onPlaySong(featuredSong)}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF4D5A] px-5 py-2.5 text-sm font-semibold text-[#0B0D12] hover:bg-[#FF636E] active:scale-[0.98] transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play size={16} fill="currentColor" />
                Dançar agora
              </button>
              <button
                type="button"
                onClick={() => onCreateRoomWithSong(featuredSong)}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-white/8 border border-white/15 px-5 py-2.5 text-sm font-semibold text-[#F5F7FA] hover:bg-white/12 active:scale-[0.98] transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Users size={16} />
                Criar sala
              </button>
            </div>

            <div className="pt-2 border-t border-white/8 flex items-center gap-3 text-xs text-[#94A3B8] tabular-nums">
              <span className="truncate">Destaque: {featuredSong.title}</span>
              <span aria-hidden="true">·</span>
              <span>{featuredSong.artist}</span>
              <span aria-hidden="true">·</span>
              <span>{featuredSong.bpm} BPM</span>
            </div>
          </div>
        </div>
      </section>

      {/* YouTube Search to Dance */}
      <section className="rounded-2xl bg-[#121620] border border-white/10 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Youtube size={20} className="text-[#FF4D5A] shrink-0" />
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#F5F7FA]">
                Pesquisar música no YouTube para dançar
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Digite o nome da música ou cole qualquer link do YouTube para abrir direto no palco.
              </p>
            </div>
          </div>
          <a
            href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
              ytFilterMode === 'dance'
                ? `${ytQuery.trim() || 'just dance choreography'} just dance`
                : ytQuery.trim() || 'just dance'
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3 rounded-xl bg-white/6 border border-white/12 text-xs font-medium text-[#CBD5E1] hover:text-[#F5F7FA] hover:bg-white/12 inline-flex items-center gap-1.5 transition whitespace-nowrap self-start sm:self-center"
          >
            <ExternalLink size={13} />
            Abrir no YouTube
          </a>
        </div>

        <form onSubmit={handleYouTubeSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={ytQuery}
              onChange={(e) => setYtQuery(e.target.value)}
              placeholder="Ex.: Anitta, Michael Jackson, Blinding Lights, ou cole o link..."
              aria-label="Pesquisar cantor ou música no YouTube ou colar link"
              className="min-h-[46px] w-full rounded-xl bg-[#0B0D12] border border-white/15 pl-10 pr-9 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#FF4D5A]"
            />
            {ytQuery && (
              <button
                type="button"
                onClick={() => {
                  setYtQuery('');
                  setYtResults([]);
                  setYtArtist(null);
                  setYtNextToken(null);
                  setYtSearchNote(null);
                }}
                aria-label="Limpar busca do YouTube"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={ytSearching || !ytQuery.trim()}
            className="min-h-[46px] px-5 rounded-xl bg-[#FF4D5A] text-sm font-semibold text-[#0B0D12] hover:bg-[#FF636E] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            {ytSearching ? <Loader2 size={15} className="animate-spin" /> : <Play size={14} fill="currentColor" />}
            {extractYouTubeIdClient(ytQuery.trim()) ? 'Dançar link' : 'Buscar'}
          </button>
        </form>

        {/* Filter toggle: all videos for the singer/song vs Just Dance / choreography */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setYtFilterMode('all');
              if (ytQuery.trim() && !extractYouTubeIdClient(ytQuery.trim())) {
                void runYouTubeSearch(ytQuery, 'all');
              }
            }}
            className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
              ytFilterMode === 'all'
                ? 'bg-[#FF4D5A]/20 border border-[#FF4D5A]/55 text-[#FCA5A5]'
                : 'bg-[#0B0D12] border border-white/10 text-[#94A3B8] hover:text-[#F5F7FA]'
            }`}
          >
            Todos os vídeos
          </button>
          <button
            type="button"
            onClick={() => {
              setYtFilterMode('dance');
              if (ytQuery.trim() && !extractYouTubeIdClient(ytQuery.trim())) {
                void runYouTubeSearch(ytQuery, 'dance');
              }
            }}
            className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
              ytFilterMode === 'dance'
                ? 'bg-[#FF4D5A]/20 border border-[#FF4D5A]/55 text-[#FCA5A5]'
                : 'bg-[#0B0D12] border border-white/10 text-[#94A3B8] hover:text-[#F5F7FA]'
            }`}
          >
            Só Just Dance / Coreografia
          </button>
          {ytResults.length > 0 && (
            <span className="ml-auto text-xs text-[#94A3B8] tabular-nums">
              {ytResults.length} vídeos encontrados
            </span>
          )}
        </div>

        {ytSearchNote && (
          <p className="text-xs text-[#94A3B8]">{ytSearchNote}</p>
        )}

        {/* Artist / Singer cover header card when YouTube returns an official artist card */}
        {ytArtist && (
          <div className="relative overflow-hidden rounded-xl border border-white/12 bg-[#0B0D12]">
            {ytArtist.bannerUrl && (
              <img
                src={ytArtist.bannerUrl}
                alt=""
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="h-24 sm:h-28 w-full object-cover opacity-55"
              />
            )}
            <div
              className={`flex items-center gap-3.5 p-3.5 ${
                ytArtist.bannerUrl
                  ? 'bg-gradient-to-t from-[#0B0D12] via-[#0B0D12]/90 to-transparent -mt-10 relative'
                  : ''
              }`}
            >
              {ytArtist.avatarUrl ? (
                <img
                  src={ytArtist.avatarUrl}
                  alt={ytArtist.name}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="h-14 w-14 rounded-full object-cover border-2 border-[#FF4D5A]/70 bg-black shrink-0"
                />
              ) : (
                <div className="h-14 w-14 rounded-full bg-[#FF4D5A]/20 border border-[#FF4D5A]/45 flex items-center justify-center text-lg font-extrabold text-[#FCA5A5] shrink-0">
                  {ytArtist.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-base sm:text-lg font-bold text-[#F5F7FA] truncate">
                  {ytArtist.name}
                </div>
                <div className="text-xs text-[#94A3B8] truncate">
                  {[ytArtist.handle, ytArtist.metaText].filter(Boolean).join(' · ') || 'Canal no YouTube'}
                </div>
              </div>
            </div>
          </div>
        )}

        {ytResults.length > 0 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 pt-1">
              {ytResults.map((video) => (
                <button
                  key={video.videoId}
                  type="button"
                  onClick={() => handleDanceYouTubeVideo(video)}
                  className="group text-left rounded-xl overflow-hidden bg-[#0B0D12] border border-white/10 hover:border-[#FF4D5A] transition cursor-pointer flex flex-col"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-[#23192D] via-[#151A26] to-[#0B0D12]">
                    <img
                      src={video.thumbnailUrl || `/api/youtube/thumb/${video.videoId}`}
                      alt={video.title}
                      onError={(e) => {
                        const img = e.currentTarget;
                        const direct = `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`;
                        if (!img.dataset.triedDirect) {
                          img.dataset.triedDirect = '1';
                          img.src = direct;
                        } else {
                          img.style.display = 'none';
                        }
                      }}
                      className="h-full w-full object-cover group-hover:scale-[1.03] transition"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    {video.durationText && (
                      <span className="absolute bottom-2 left-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                        {video.durationText}
                      </span>
                    )}
                    <span className="absolute bottom-2 right-2 h-8 w-8 rounded-full bg-[#FF4D5A] text-[#0B0D12] flex items-center justify-center shadow-lg">
                      <Play size={13} fill="currentColor" />
                    </span>
                  </div>
                  <div className="p-2.5 space-y-1 flex-1 flex flex-col justify-between">
                    <div className="text-xs font-semibold text-[#F5F7FA] line-clamp-2 leading-snug">
                      {video.title}
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-[11px] font-medium text-[#CBD5E1] truncate">
                        {video.author}
                      </div>
                      {(video.viewsText || video.publishedText) && (
                        <div className="text-[10px] text-[#64748B] truncate">
                          {[video.viewsText, video.publishedText].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            {ytNextToken && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={handleYouTubeLoadMore}
                  disabled={ytLoadingMore}
                  className="min-h-[42px] px-5 rounded-xl bg-white/8 border border-white/15 text-xs sm:text-sm font-semibold text-[#F5F7FA] hover:bg-white/14 disabled:opacity-60 inline-flex items-center gap-2 transition cursor-pointer"
                >
                  {ytLoadingMore && <Loader2 size={15} className="animate-spin" />}
                  {ytLoadingMore ? 'Carregando mais vídeos...' : 'Carregar mais vídeos'}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Sweat Playlists & Import Row */}
      <section className="space-y-3">
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={handleImportFile}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#F5F7FA]">
            <Flame size={16} className="text-[#FB923C]" />
            Playlists Sweat
          </div>
          {onImportCustomSong && (
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="min-h-[38px] px-3 rounded-xl bg-[#121620] border border-white/12 text-xs font-medium text-[#CBD5E1] hover:text-white hover:border-white/25 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload size={13} />
              Importar coreografia (.json)
            </button>
          )}
        </div>
        {importNotice && (
          <div className="rounded-xl bg-[#10B981]/15 border border-[#10B981]/35 px-3.5 py-2 text-xs text-[#6EE7B7]">
            {importNotice}
          </div>
        )}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {curatedPlaylists.map((pl) => (
            <button
              key={pl.id}
              type="button"
              disabled={pl.songs.length === 0}
              onClick={() => onStartPlaylist(pl.songs)}
              className="text-left rounded-2xl bg-[#121620] border border-white/10 p-3.5 hover:border-[#FB923C]/60 transition flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-[#F5F7FA] truncate">{pl.label}</div>
                <div className="text-[11px] text-[#94A3B8]">{pl.detail}</div>
              </div>
              <Play size={15} className="text-[#FB923C] shrink-0" fill="currentColor" />
            </button>
          ))}
        </div>
      </section>

      {/* Catalog Search & Filter Bar */}
      <section className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold tracking-tight text-[#F5F7FA]">
              Catálogo completo ({filteredSongs.length})
            </h2>
            <p className="text-sm text-[#94A3B8]">
              Todos os {SONGS.filter((s) => s.editionGroup === 'JD Friends').length} vídeos de @justdancefriends7586 em destaque no topo, além do catálogo clássico de Just Dance e sucessos do Brasil.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  resetPagination();
                }}
                placeholder="Buscar música, artista ou edição..."
                aria-label="Buscar música"
                className="min-h-[44px] w-full rounded-xl bg-[#121620] border border-white/12 pl-10 pr-9 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#FF4D5A]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    resetPagination();
                  }}
                  aria-label="Limpar busca"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'default' | 'title' | 'bpm' | 'record')}
              aria-label="Ordenar músicas"
              className="min-h-[44px] rounded-xl bg-[#121620] border border-white/12 px-3 text-sm text-[#F5F7FA] focus:outline-none focus:border-[#FF4D5A]"
            >
              <option value="default">Ordenar: Edição</option>
              <option value="title">Ordenar: A–Z</option>
              <option value="bpm">Ordenar: Maior BPM</option>
              <option value="record">Ordenar: Seu recorde</option>
            </select>
          </div>
        </div>

        {/* Edition Tabs + Difficulty Filter */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
            role="tablist"
            aria-label="Filtrar por edição do Just Dance"
          >
            {EDITION_TABS.map((item) => {
              const active = editionFilter === item;
              return (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setEditionFilter(item);
                    resetPagination();
                  }}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 border ${
                    active
                      ? 'bg-[#F5F7FA] text-[#0B0D12] border-[#F5F7FA]'
                      : 'bg-[#121620] text-[#94A3B8] border-white/10 hover:text-[#F5F7FA]'
                  }`}
                >
                  {item === 'JD Friends'
                    ? `JD Friends (${SONGS.filter((s) => s.editionGroup === 'JD Friends').length})`
                    : item}
                </button>
              );
            })}
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#121620] border border-white/10 self-start md:self-auto"
            role="tablist"
            aria-label="Filtrar por dificuldade"
          >
            {DIFFICULTY_FILTERS.map((item) => {
              const active = diffFilter === item;
              return (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setDiffFilter(item);
                    resetPagination();
                  }}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                    active ? 'bg-[#FF4D5A] text-[#0B0D12]' : 'text-[#94A3B8] hover:text-[#F5F7FA]'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        {/* Song Cards Grid */}
        {visibleSongs.length === 0 ? (
          <div className="rounded-2xl bg-[#121620] border border-white/10 py-12 px-6 text-center space-y-2">
            <p className="text-base font-semibold text-[#F5F7FA]">
              Nenhuma música encontrada
            </p>
            <p className="text-sm text-[#94A3B8]">
              Tente outro termo de busca ou limpe os filtros de edição e dificuldade.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {visibleSongs.map((song) => {
              const record = records[song.id];
              const bestScore = record?.bestScore ?? 0;
              const bestStars = Math.min(5, record?.bestStars ?? 0);
              const aiData = aiChoreos[song.id];
              const isCustom = song.id.startsWith('yt-');

              return (
                <article
                  key={song.id}
                  className="group flex flex-col overflow-hidden rounded-2xl bg-[#121620] border border-white/10 transition hover:border-white/22"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden">
                    <SongArt song={song} className="h-full w-full" />
                    {(aiData || song.aiGenerated) && (
                      <div className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-lg bg-[#0B0D12]/80 border border-[#F5B700]/50 px-2 py-1 text-[10px] font-semibold text-[#FDE047] backdrop-blur-sm">
                        <Sparkles size={11} />
                        IA + YT
                      </div>
                    )}
                    <div className="absolute top-3 right-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(song.id)}
                        aria-label={favorites.includes(song.id) ? `Remover ${song.title} das favoritas` : `Favoritar ${song.title}`}
                        className={`min-h-[38px] min-w-[38px] rounded-xl backdrop-blur-md border flex items-center justify-center transition cursor-pointer ${
                          favorites.includes(song.id)
                            ? 'bg-[#FF4D5A]/90 border-[#FF4D5A] text-white'
                            : 'bg-[#0B0D12]/65 border-white/20 text-white hover:bg-[#0B0D12]/90'
                        }`}
                      >
                        <Heart size={14} className={favorites.includes(song.id) ? 'fill-white' : ''} />
                      </button>
                      {(song.aiGenerated || aiData) && (
                        <button
                          type="button"
                          onClick={() => exportChoreoJson(song, aiData)}
                          aria-label={`Exportar coreografia de ${song.title}`}
                          className="min-h-[38px] min-w-[38px] rounded-xl backdrop-blur-md border bg-[#0B0D12]/65 border-white/20 text-[#FDE047] hover:bg-[#0B0D12]/90 flex items-center justify-center transition cursor-pointer"
                        >
                          <Download size={14} />
                        </button>
                      )}
                      {isCustom && onDeleteCustomSong && (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomSong(song.id)}
                          aria-label={`Remover ${song.title}`}
                          className="min-h-[38px] min-w-[38px] rounded-xl backdrop-blur-md border bg-[#0B0D12]/65 border-white/20 text-[#FCA5A5] hover:bg-[#FF4D5A] hover:text-[#0B0D12] flex items-center justify-center transition cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleTogglePreview(song)}
                        aria-label={previewSongId === song.id ? `Parar prévia de ${song.title}` : `Ouvir prévia de ${song.title}`}
                        className={`min-h-[38px] min-w-[38px] rounded-xl backdrop-blur-md border flex items-center justify-center transition cursor-pointer ${
                          previewSongId === song.id
                            ? 'bg-[#FF4D5A] border-[#FF4D5A] text-[#0B0D12]'
                            : 'bg-[#0B0D12]/65 border-white/20 text-white hover:bg-[#0B0D12]/90'
                        }`}
                      >
                        {previewLoadingId === song.id ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : previewSongId === song.id ? (
                          <Square size={13} fill="currentColor" />
                        ) : (
                          <Volume2 size={16} />
                        )}
                      </button>
                    </div>
                    <div className="absolute bottom-2.5 left-3.5 right-3.5 flex items-end justify-between gap-2">
                      <span className="text-[11px] font-medium text-white/90 truncate">
                        {song.edition}
                      </span>
                      <span className="text-[11px] font-medium text-white/90 tabular-nums shrink-0">
                        {aiData ? aiData.bpm : song.bpm} BPM
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col p-4 space-y-3">
                    <div className="space-y-0.5">
                      <h3 className="text-base font-bold text-[#F5F7FA] truncate">
                        {song.title}
                      </h3>
                      <p className="text-xs text-[#94A3B8] truncate">
                        {song.artist}
                      </p>
                      <p className="text-[11px] text-[#64748B] tabular-nums pt-0.5">
                        {song.genre} · {song.difficulty} · {formatDuration(song.durationSec)}
                      </p>
                    </div>

                    <div className="mt-auto pt-2.5 border-t border-white/8 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] text-[#94A3B8] tabular-nums">
                        <span>
                          {bestScore > 0 ? `${bestScore.toLocaleString('pt-BR')} pts` : 'Sem recorde'}
                        </span>
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              size={12}
                              className={n <= bestStars ? 'text-[#F5B700] fill-[#F5B700]' : 'text-white/15'}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => onPlaySong(song)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF4D5A] px-2.5 py-2 text-xs font-semibold text-[#0B0D12] hover:bg-[#FF636E] active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
                        >
                          <Play size={13} fill="currentColor" />
                          Dançar
                        </button>
                        <button
                          type="button"
                          onClick={() => onCreateRoomWithSong(song)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/8 border border-white/12 px-2.5 py-2 text-xs font-semibold text-[#F5F7FA] hover:bg-white/12 active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
                        >
                          <Users size={13} />
                          Sala
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Load more pagination */}
        {hasMore && (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4">
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="min-h-[46px] px-6 rounded-xl bg-[#121620] border border-white/15 text-sm font-semibold text-[#F5F7FA] hover:bg-white/10 transition cursor-pointer"
            >
              Mostrar mais ({filteredSongs.length - visibleCount} restantes)
            </button>
            <button
              type="button"
              onClick={() => setVisibleCount(filteredSongs.length)}
              className="min-h-[46px] px-5 rounded-xl text-xs font-medium text-[#94A3B8] hover:text-[#F5F7FA] underline cursor-pointer"
            >
              Mostrar todas ({filteredSongs.length})
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
