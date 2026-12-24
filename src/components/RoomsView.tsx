import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  LogOut,
  Play,
  RefreshCw,
  Search,
  Share2,
  Star,
  Trophy,
  Users,
} from 'lucide-react';
import { formatDuration, getSongById, QUICK_REACTIONS, SONGS } from '../data/songs';
import { PlayerProfile, PublicRoomSummary, RoomState, Song } from '../types/game';
import { AvatarBadge } from './AvatarBadge';
import { SongArt } from './SongArt';

interface RoomsViewProps {
  profile: PlayerProfile;
  connected: boolean;
  authReady?: boolean;
  signingIn?: boolean;
  needsSignIn?: boolean;
  userEmail?: string | null;
  room: RoomState | null;
  error: string | null;
  publicRooms: PublicRoomSummary[];
  loadingRooms: boolean;
  defaultSong: Song;
  customSongs?: Song[];
  onSignInGoogle?: () => void;
  onSignOut?: () => void;
  onClearError: () => void;
  onRefreshPublicRooms: () => void;
  onCreateRoom: (songId: string, isPublic: boolean, customSong?: Song | null) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onSelectSong: (songId: string, customSong?: Song | null) => void;
  onStartMatch: () => void;
  onBackToLobby: () => void;
  onSendReaction: (text: string) => void;
  onUpdateProfileName: (name: string) => void;
}

export function RoomsView({
  profile,
  connected,
  authReady = true,
  signingIn = false,
  needsSignIn = false,
  userEmail = null,
  room,
  error,
  publicRooms,
  loadingRooms,
  defaultSong,
  customSongs = [],
  onSignInGoogle,
  onSignOut,
  onClearError,
  onRefreshPublicRooms,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onSelectSong,
  onStartMatch,
  onBackToLobby,
  onSendReaction,
  onUpdateProfileName,
}: RoomsViewProps) {
  const [joinCode, setJoinCode] = useState('');
  const [createSongId, setCreateSongId] = useState(defaultSong.id);
  const [songSearch, setSongSearch] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [copiedMode, setCopiedMode] = useState<'code' | 'link' | null>(null);
  const [quickName, setQuickName] = useState(profile.name);

  const allAvailableSongs = useMemo(() => [...customSongs, ...SONGS], [customSongs]);

  const filteredSongChoices = useMemo(() => {
    const q = songSearch.trim().toLowerCase();
    const list = q
      ? allAvailableSongs.filter(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            s.artist.toLowerCase().includes(q) ||
            s.edition.toLowerCase().includes(q)
        )
      : allAvailableSongs;
    return list.slice(0, 24);
  }, [allAvailableSongs, songSearch]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim();
    if (!cleaned) return;
    onJoinRoom(cleaned);
  };

  const handleCopy = async (mode: 'code' | 'link') => {
    if (!room) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?sala=${encodeURIComponent(room.code)}`;
    const text = mode === 'code' ? room.code : shareUrl;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 1800);
    } catch {
      setCopiedMode(null);
    }
  };

  const handleNativeShare = async () => {
    if (!room) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?sala=${encodeURIComponent(room.code)}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Sala ${room.code} no PULSO`,
          text: `Vem dançar comigo na sala ${room.code} (até 6 pessoas)!`,
          url: shareUrl,
        });
      } catch {
        // User cancelled share
      }
    } else {
      handleCopy('link');
    }
  };

  // Active Room View
  if (room) {
    const me = room.players.find((p) => p.id === profile.id);
    const isHost = room.hostId === profile.id;
    const selectedSong =
      (room.customSongData && room.customSongData.id === room.selectedSongId
        ? room.customSongData
        : customSongs.find((s) => s.id === room.selectedSongId)) ?? getSongById(room.selectedSongId);
    const connectedCount = room.players.filter((p) => p.connected).length;
    const emptySlots = Math.max(0, room.maxPlayers - room.players.length);
    const podiumOrder = [...room.players].sort((a, b) => b.score - a.score);

    return (
      <div className="space-y-6 pb-24 md:pb-12">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#121620] border border-white/10 p-5 sm:p-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
              <span>Sala {room.isPublic ? 'pública' : 'privada'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{connectedCount}/{room.maxPlayers} jogadores</span>
              {room.phase === 'results' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#F5B700]">Pódio final</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-mono text-3xl sm:text-4xl font-bold tracking-wider text-[#F5F7FA] tabular-nums">
                {room.code}
              </h1>
              <button
                type="button"
                onClick={() => handleCopy('code')}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white/8 border border-white/12 px-3 py-2 text-xs font-medium text-[#F5F7FA] hover:bg-white/12 transition cursor-pointer whitespace-nowrap"
              >
                {copiedMode === 'code' ? <Check size={14} className="text-[#10B981]" /> : <Copy size={14} />}
                {copiedMode === 'code' ? 'Copiado' : 'Copiar código'}
              </button>
              <button
                type="button"
                onClick={handleNativeShare}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white/8 border border-white/12 px-3 py-2 text-xs font-medium text-[#F5F7FA] hover:bg-white/12 transition cursor-pointer whitespace-nowrap"
              >
                <Share2 size={14} />
                {copiedMode === 'link' ? 'Link copiado' : 'Convidar'}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onLeaveRoom}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-[#CBD5E1] hover:text-[#F5F7FA] hover:bg-white/8 transition cursor-pointer whitespace-nowrap self-start sm:self-center"
          >
            <LogOut size={15} />
            Sair da sala
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-[#FF4D5A]/15 border border-[#FF4D5A]/30 px-4 py-3 text-sm text-[#FFB3B9] flex items-center justify-between gap-4">
            <span>{error}</span>
            <button type="button" onClick={onClearError} className="text-xs underline cursor-pointer shrink-0">
              Fechar
            </button>
          </div>
        )}

        {room.reactions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {room.reactions.slice(-5).map((r) => (
              <div
                key={r.id}
                className="animate-reaction inline-flex items-center gap-2 rounded-xl bg-[#171C28] border border-white/10 px-3 py-1.5 text-xs text-[#F5F7FA]"
              >
                <span className="font-semibold" style={{ color: r.playerColor }}>
                  {r.playerName}:
                </span>
                <span>{r.text}</span>
              </div>
            ))}
          </div>
        )}

        {room.phase === 'results' && (
          <section className="rounded-2xl bg-[#121620] border border-[#F5B700]/30 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trophy size={22} className="text-[#F5B700]" />
                <h2 className="text-xl font-bold text-[#F5F7FA]">
                  Ranking final · {selectedSong.title}
                </h2>
              </div>
              {isHost ? (
                <button
                  type="button"
                  onClick={onBackToLobby}
                  className="min-h-[44px] px-4 rounded-xl bg-[#F5F7FA] text-[#0B0D12] text-xs font-semibold hover:bg-white transition cursor-pointer whitespace-nowrap"
                >
                  Voltar para escolher música
                </button>
              ) : (
                <span className="text-xs text-[#94A3B8]">Aguardando o anfitrião escolher a próxima música</span>
              )}
            </div>
            <div className="divide-y divide-white/8">
              {podiumOrder.map((p, idx) => (
                <div key={p.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`font-mono text-base font-bold w-6 tabular-nums ${idx === 0 ? 'text-[#F5B700]' : 'text-[#94A3B8]'}`}>
                      {idx + 1}º
                    </span>
                    <AvatarBadge color={p.color} icon={p.avatarIcon} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#F5F7FA] truncate">
                        {p.name} {p.id === profile.id ? '(você)' : ''}
                      </div>
                      <div className="text-xs text-[#94A3B8] tabular-nums">
                        {p.perfects} perfect · combo máx {p.maxCombo}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="hidden sm:flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          size={13}
                          className={n <= Math.min(5, p.stars) ? 'text-[#F5B700] fill-[#F5B700]' : 'text-white/15'}
                        />
                      ))}
                    </div>
                    <span className="font-mono text-base font-bold text-[#F5F7FA] tabular-nums">
                      {p.score.toLocaleString('pt-BR')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* 6 Player Slots */}
          <section className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#F5F7FA]">
                Jogadores na sala ({room.players.length}/6)
              </h2>
              {me && !isHost && (
                <button
                  type="button"
                  onClick={() => onToggleReady(!me.ready)}
                  className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    me.ready
                      ? 'bg-[#10B981]/20 border border-[#10B981]/40 text-[#6EE7B7]'
                      : 'bg-white/8 border border-white/15 text-[#F5F7FA]'
                  }`}
                >
                  {me.ready ? 'Pronto para dançar' : 'Marcar como pronto'}
                </button>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5">
              {room.players.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center gap-3.5 rounded-2xl border p-4 transition ${
                    p.id === profile.id
                      ? 'bg-[#171C28] border-white/25'
                      : 'bg-[#121620] border-white/10'
                  }`}
                >
                  <AvatarBadge color={p.color} icon={p.avatarIcon} size="md" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-[#F5F7FA] truncate">
                        {p.name}
                      </span>
                      {p.isHost && (
                        <Crown size={14} className="text-[#F5B700] shrink-0" aria-label="Anfitrião" />
                      )}
                    </div>
                    <div className="text-xs text-[#94A3B8]">
                      {p.id === profile.id ? 'Você · ' : ''}
                      {!p.connected
                        ? 'Reconectando...'
                        : p.isHost
                        ? 'Anfitrião'
                        : p.ready
                        ? 'Pronto'
                        : 'Aguardando'}
                    </div>
                  </div>
                </div>
              ))}

              {Array.from({ length: emptySlots }).map((_, idx) => (
                <div
                  key={`empty-${idx}`}
                  className="flex items-center gap-3.5 rounded-2xl border border-dashed border-white/12 bg-[#0E121B] p-4"
                >
                  <div className="h-11 w-11 rounded-xl bg-white/5 flex items-center justify-center text-[#64748B] shrink-0">
                    <Users size={18} />
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-sm font-medium text-[#64748B]">Vaga aberta</div>
                    <div className="text-xs text-[#475569]">Compartilhe {room.code}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 space-y-2">
              <span className="block text-xs text-[#94A3B8]">Reação rápida na sala</span>
              <div className="flex flex-wrap gap-2">
                {QUICK_REACTIONS.map((text) => (
                  <button
                    key={text}
                    type="button"
                    onClick={() => onSendReaction(text)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#121620] border border-white/10 text-xs font-medium text-[#CBD5E1] hover:text-[#F5F7FA] hover:border-white/25 transition cursor-pointer whitespace-nowrap"
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Song Selector with instant search & Launch Panel */}
          <section className="lg:col-span-5 rounded-2xl bg-[#121620] border border-white/10 overflow-hidden">
            <div className="relative aspect-[16/9] w-full">
              <SongArt song={selectedSong} className="h-full w-full" />
              <div className="absolute bottom-3 left-4 right-4 space-y-0.5">
                <div className="text-xs text-white/85">
                  {selectedSong.edition} · {selectedSong.bpm} BPM · {formatDuration(selectedSong.durationSec)}
                </div>
                <div className="text-xl font-bold text-white truncate">
                  {selectedSong.title}
                </div>
                <div className="text-xs text-white/80 truncate">
                  {selectedSong.artist}
                </div>
              </div>
            </div>

            <div className="p-5 space-y-4">
              {isHost ? (
                <div className="space-y-2.5">
                  <label htmlFor="host-song-search" className="block text-xs font-medium text-[#CBD5E1]">
                    Trocar música ({allAvailableSongs.length} disponíveis{customSongs.length > 0 ? ` · ${customSongs.length} YouTube/MP4` : ''})
                  </label>
                  <div className="relative">
                    <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                    <input
                      id="host-song-search"
                      type="search"
                      value={songSearch}
                      onChange={(e) => setSongSearch(e.target.value)}
                      placeholder="Buscar música, artista ou YouTube/MP4..."
                      className="min-h-[42px] w-full rounded-xl bg-[#0B0D12] border border-white/15 pl-9 pr-3 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#FF4D5A]"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-white/6 rounded-xl bg-[#0B0D12] border border-white/10">
                    {filteredSongChoices.map((s) => {
                      const active = s.id === room.selectedSongId;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onSelectSong(s.id, s.aiGenerated ? s : null)}
                          className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                            active ? 'bg-[#FF4D5A]/20 text-[#F5F7FA]' : 'text-[#CBD5E1] hover:bg-white/6'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{s.title}</div>
                            <div className="text-[11px] text-[#94A3B8] truncate">
                              {s.artist} · {s.aiGenerated ? 'YouTube/MP4' : s.edition}
                            </div>
                          </div>
                          <span className="font-mono text-[10px] text-[#94A3B8] tabular-nums shrink-0">
                            {s.bpm}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-[#94A3B8]">
                  Aguardando o anfitrião iniciar a música. Ao começar, a coreografia aparece em tela cheia e sua câmera fica minimizada no canto.
                </p>
              )}

              {isHost ? (
                <button
                  type="button"
                  onClick={onStartMatch}
                  className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF4D5A] px-5 py-3 text-sm font-semibold text-[#0B0D12] hover:bg-[#FF636E] active:scale-[0.99] transition cursor-pointer"
                >
                  <Play size={16} fill="currentColor" />
                  Iniciar partida para todos
                </button>
              ) : (
                <div className="min-h-[48px] rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-xs font-medium text-[#CBD5E1] px-4 text-center">
                  Quando o anfitrião iniciar, o palco abre automaticamente
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // Not in a room yet
  return (
    <div className="space-y-8 pb-24 md:pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F5F7FA]">
            Salas para até 6 pessoas
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Crie uma sala com código ou entre em uma sala existente para disputar o ranking ao vivo.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                connected ? 'bg-[#10B981]' : authReady ? 'bg-[#F5B700]' : 'bg-[#64748B]'
              }`}
              aria-hidden="true"
            />
            <span>
              {connected
                ? userEmail
                  ? `Conectado (${userEmail})`
                  : 'Salas online ativas'
                : authReady
                ? 'Login necessário'
                : 'Conectando...'}
            </span>
          </div>
          {connected && onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[34px] px-3 rounded-lg bg-white/6 border border-white/10 text-[11px] font-medium text-[#CBD5E1] hover:text-[#F5F7FA] hover:bg-white/12 transition cursor-pointer whitespace-nowrap"
            >
              Sair
            </button>
          )}
        </div>
      </div>

      {needsSignIn && (
        <div className="rounded-2xl bg-[#121620] border border-[#FF4D5A]/30 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#F5F7FA]">
              Entre com sua conta Google para usar as salas
            </h2>
            <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
              As salas multiplayer agora usam Firebase Firestore em tempo real — funcionam no GitHub Pages e sincronizam até 6 jogadores. O modo solo continua livre sem login.
            </p>
          </div>
          {onSignInGoogle && (
            <button
              type="button"
              disabled={signingIn}
              onClick={onSignInGoogle}
              className="min-h-[46px] px-5 rounded-xl bg-[#F5F7FA] text-[#0B0D12] text-sm font-semibold hover:bg-white disabled:opacity-60 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              {signingIn ? 'Entrando...' : 'Entrar com Google'}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#FF4D5A]/15 border border-[#FF4D5A]/30 px-4 py-3 text-sm text-[#FFB3B9] flex items-center justify-between gap-4">
          <span>{error}</span>
          <button type="button" onClick={onClearError} className="text-xs underline cursor-pointer shrink-0">
            Fechar
          </button>
        </div>
      )}

      {/* Quick identity strip */}
      <div className="rounded-2xl bg-[#121620] border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex items-center gap-3.5 shrink-0">
          <AvatarBadge color={profile.color} icon={profile.avatarIcon} size="md" />
          <div className="sm:hidden">
            <div className="text-sm font-semibold text-[#F5F7FA]">{profile.name}</div>
            <div className="text-xs text-[#94A3B8]">Seu apelido na sala</div>
          </div>
        </div>
        <div className="flex-1 flex gap-2">
          <input
            type="text"
            maxLength={18}
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            onBlur={() => quickName.trim() && onUpdateProfileName(quickName.trim())}
            placeholder="Seu apelido"
            aria-label="Seu apelido nas salas"
            className="min-h-[44px] flex-1 rounded-xl bg-[#0B0D12] border border-white/12 px-3.5 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#FF4D5A]"
          />
          <button
            type="button"
            onClick={() => quickName.trim() && onUpdateProfileName(quickName.trim())}
            className="min-h-[44px] px-4 rounded-xl bg-white/8 border border-white/12 text-xs font-semibold text-[#F5F7FA] hover:bg-white/12 transition cursor-pointer whitespace-nowrap"
          >
            Atualizar
          </button>
        </div>
      </div>

      {/* Create & Join */}
      <div className="grid md:grid-cols-2 gap-6 items-stretch">
        <section className="flex flex-col rounded-2xl bg-[#121620] border border-white/10 p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-[#F5F7FA]">Criar nova sala</h2>
            <p className="text-sm text-[#94A3B8]">
              Escolha a primeira música entre as {SONGS.length} opções e gere o código.
            </p>
          </div>

          <div className="space-y-2">
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={songSearch}
                onChange={(e) => setSongSearch(e.target.value)}
                placeholder="Buscar música inicial..."
                className="min-h-[42px] w-full rounded-xl bg-[#0B0D12] border border-white/15 pl-9 pr-3 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#FF4D5A]"
              />
            </div>
            <div className="max-h-36 overflow-y-auto divide-y divide-white/6 rounded-xl bg-[#0B0D12] border border-white/10">
              {filteredSongChoices.map((s) => {
                const active = s.id === createSongId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setCreateSongId(s.id)}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer ${
                      active ? 'bg-[#FF4D5A]/20 text-[#F5F7FA]' : 'text-[#CBD5E1] hover:bg-white/6'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{s.title}</div>
                      <div className="text-[11px] text-[#94A3B8] truncate">{s.artist} · {s.edition}</div>
                    </div>
                    <span className="font-mono text-[10px] text-[#94A3B8] tabular-nums shrink-0">{s.bpm}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 p-1 rounded-xl bg-[#0B0D12] border border-white/10">
            <button
              type="button"
              onClick={() => setIsPublic(true)}
              className={`flex-1 min-h-[38px] rounded-lg text-xs font-medium transition cursor-pointer ${
                isPublic ? 'bg-[#171C28] text-[#F5F7FA]' : 'text-[#94A3B8]'
              }`}
            >
              Aberta na lista
            </button>
            <button
              type="button"
              onClick={() => setIsPublic(false)}
              className={`flex-1 min-h-[38px] rounded-lg text-xs font-medium transition cursor-pointer ${
                !isPublic ? 'bg-[#171C28] text-[#F5F7FA]' : 'text-[#94A3B8]'
              }`}
            >
              Só com código
            </button>
          </div>

          <button
            type="button"
            disabled={!connected}
            onClick={() => {
              const found = customSongs.find((s) => s.id === createSongId) ?? null;
              onCreateRoom(createSongId, isPublic, found);
            }}
            className="mt-auto min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF4D5A] px-5 py-3 text-sm font-semibold text-[#0B0D12] hover:bg-[#FF636E] disabled:opacity-50 transition cursor-pointer"
          >
            <Users size={16} />
            Criar sala agora
          </button>
        </section>

        <section className="flex flex-col rounded-2xl bg-[#121620] border border-white/10 p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-[#F5F7FA]">Entrar com código</h2>
            <p className="text-sm text-[#94A3B8]">
              Digite os 4 números ou o código completo enviado pelo anfitrião.
            </p>
          </div>

          <form onSubmit={handleJoinSubmit} className="flex flex-1 flex-col gap-4">
            <div className="space-y-2">
              <label htmlFor="join-code-input" className="block text-xs font-medium text-[#CBD5E1]">
                Código da sala
              </label>
              <input
                id="join-code-input"
                type="text"
                maxLength={8}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Ex: JD-4821"
                className="min-h-[52px] w-full rounded-xl bg-[#0B0D12] border border-white/15 px-4 font-mono text-xl font-bold tracking-widest text-[#F5F7FA] placeholder:text-[#475569] uppercase focus:outline-none focus:border-[#FF4D5A]"
              />
            </div>

            <button
              type="submit"
              disabled={!connected || !joinCode.trim()}
              className="mt-auto min-h-[48px] w-full rounded-xl bg-[#F5F7FA] px-5 py-3 text-sm font-semibold text-[#0B0D12] hover:bg-white disabled:opacity-45 transition cursor-pointer"
            >
              Entrar na sala
            </button>
          </form>
        </section>
      </div>

      {/* Public Rooms */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold text-[#F5F7FA]">Salas abertas agora</h2>
          <button
            type="button"
            onClick={onRefreshPublicRooms}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-white/6 border border-white/10 px-3 text-xs font-medium text-[#CBD5E1] hover:text-[#F5F7FA] transition cursor-pointer"
          >
            <RefreshCw size={13} className={loadingRooms ? 'animate-spin' : ''} />
            Atualizar
          </button>
        </div>

        {publicRooms.length === 0 ? (
          <div className="rounded-2xl bg-[#121620] border border-white/10 px-6 py-8 text-center space-y-1">
            <p className="text-sm font-medium text-[#CBD5E1]">Nenhuma sala aberta no momento</p>
            <p className="text-xs text-[#94A3B8]">
              Crie uma sala acima e compartilhe o código para jogar com até 6 amigos em celulares diferentes.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {publicRooms.map((r) => {
              const song = getSongById(r.selectedSongId);
              return (
                <div
                  key={r.code}
                  className="rounded-2xl bg-[#121620] border border-white/10 p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-mono text-base font-bold text-[#F5F7FA] tabular-nums">{r.code}</div>
                    <div className="text-xs text-[#94A3B8] truncate">{r.hostName} · {song.title}</div>
                    <div className="text-xs text-[#10B981] tabular-nums">{r.playerCount}/{r.maxPlayers} vagas ocupadas</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJoinRoom(r.code)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white/10 text-xs font-semibold text-[#F5F7FA] hover:bg-[#FF4D5A] hover:text-[#0B0D12] transition cursor-pointer shrink-0"
                  >
                    Entrar
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
