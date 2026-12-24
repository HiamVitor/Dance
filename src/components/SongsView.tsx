import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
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
} from 'lucide-react';
import { formatDuration, HERO_IMAGE, SONGS } from '../data/songs';
import { exportChoreoJson, parseImportedChoreo } from '../lib/shareCard';
import { fetchTrackPreview } from '../lib/trackPreview';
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
              Músicas de Just Dance 1 até 2025 e sucessos do Brasil. Favorite faixas ou importe coreografias JSON compartilhadas.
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
                  {item}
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
