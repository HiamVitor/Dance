import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Disc3, User, Users, Youtube } from 'lucide-react';
import { getSongById, SONGS } from './data/songs';
import { useRoomSocket } from './lib/roomSocket';
import {
  loadStoredData,
  recordMatchScore,
  removeCustomSong,
  saveAiChoreo,
  saveCustomSong,
  toggleFavoriteSong,
  updateDailyGoal,
  updateProfile,
} from './lib/storage';
import { AiChoreoRecord, AppTab, MatchResult, PlayerProfile, Song } from './types/game';
import { DanceStage } from './components/DanceStage';
import { ProfileView } from './components/ProfileView';
import { RoomsView } from './components/RoomsView';
import { SongsView } from './components/SongsView';
import { YouTubeCompareView } from './components/YouTubeCompareView';

export default function App() {
  const [stored, setStored] = useState(() => loadStoredData());
  const [tab, setTab] = useState<AppTab>('songs');
  const [activeSong, setActiveSong] = useState<Song>(SONGS[0]);
  const [roomAutoStartSignal, setRoomAutoStartSignal] = useState<number | null>(null);
  const [playlistQueue, setPlaylistQueue] = useState<Song[]>([]);
  const [playlistIndex, setPlaylistIndex] = useState(0);

  const roomSocket = useRoomSocket(stored.profile);
  const { room } = roomSocket;
  const pendingInviteCodeRef = useRef<string | null>(null);

  const effectiveProfile = useMemo(
    () =>
      roomSocket.user
        ? { ...stored.profile, id: roomSocket.user.uid }
        : stored.profile,
    [stored.profile, roomSocket.user]
  );

  const resolveSongById = useCallback(
    (songId: string, roomCustom?: Song | null): Song => {
      if (roomCustom && roomCustom.id === songId) return roomCustom;
      return stored.customSongs.find((s) => s.id === songId) ?? getSongById(songId);
    },
    [stored.customSongs]
  );

  // Auto-join room from shareable URL (?sala=JD-4821)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('sala');
    if (code) {
      pendingInviteCodeRef.current = code;
      setTab('rooms');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  useEffect(() => {
    const code = pendingInviteCodeRef.current;
    if (code && roomSocket.connected && !room) {
      pendingInviteCodeRef.current = null;
      roomSocket.joinRoom(code);
    }
  }, [roomSocket.connected, room, roomSocket.joinRoom]);

  // Auto-open DanceStage when room enters countdown
  useEffect(() => {
    if (!room) return;
    if (room.phase === 'countdown') {
      const song = resolveSongById(room.selectedSongId, room.customSongData);
      setPlaylistQueue([]);
      setActiveSong(song);
      setRoomAutoStartSignal(room.countdownStartAt ?? Date.now());
      setTab('dance');
    }
  }, [room?.phase, room?.selectedSongId, room?.customSongData, room?.countdownStartAt, resolveSongById]);

  const handleUpdateProfile = useCallback((patch: Partial<PlayerProfile>) => {
    setStored((prev) => updateProfile(prev, patch));
  }, []);

  const handlePlaySong = useCallback((song: Song) => {
    setPlaylistQueue([]);
    setPlaylistIndex(0);
    setActiveSong(song);
    setRoomAutoStartSignal(null);
    setTab('dance');
  }, []);

  const handleStartPlaylist = useCallback((songs: Song[]) => {
    if (songs.length === 0) return;
    setPlaylistQueue(songs);
    setPlaylistIndex(0);
    setActiveSong(songs[0]);
    setRoomAutoStartSignal(null);
    setTab('dance');
  }, []);

  const handleNextInPlaylist = useCallback(() => {
    setPlaylistIndex((prevIdx) => {
      const nextIdx = prevIdx + 1;
      if (nextIdx < playlistQueue.length) {
        setActiveSong(playlistQueue[nextIdx]);
        return nextIdx;
      }
      return prevIdx;
    });
  }, [playlistQueue]);

  const handleToggleFavorite = useCallback((songId: string) => {
    setStored((prev) => toggleFavoriteSong(prev, songId));
  }, []);

  const handleUpdateDailyGoal = useCallback((goalKcal: number) => {
    setStored((prev) => updateDailyGoal(prev, goalKcal));
  }, []);

  const handleCreateRoomWithSong = useCallback(
    (song: Song) => {
      setActiveSong(song);
      if (roomSocket.connected) {
        roomSocket.createRoom(song.id, true, song.aiGenerated ? song : null);
      }
      setTab('rooms');
    },
    [roomSocket.createRoom, roomSocket.connected]
  );

  const handleFinishMatch = useCallback(
    (result: MatchResult) => {
      const songMeta = resolveSongById(result.songId, room?.customSongData);
      setStored((prev) =>
        recordMatchScore(prev, result.songId, result.score, result.stars, result.maxCombo, {
          title: songMeta.title,
          artist: songMeta.artist,
          calories: result.calories,
          mode: result.mode,
          durationSec: result.durationSec,
        }).next
      );
    },
    [resolveSongById, room?.customSongData]
  );

  const handleSaveAiChoreo = useCallback((songId: string, record: AiChoreoRecord) => {
    setStored((prev) => saveAiChoreo(prev, songId, record));
  }, []);

  const handleSaveCustomSong = useCallback((song: Song, aiRecord: AiChoreoRecord) => {
    setStored((prev) => saveCustomSong(prev, song, aiRecord));
  }, []);

  const handleDeleteCustomSong = useCallback((songId: string) => {
    setStored((prev) => removeCustomSong(prev, songId));
  }, []);

  const navItems: Array<{ id: AppTab; label: string; icon: typeof Disc3 }> = [
    { id: 'songs', label: 'Músicas', icon: Disc3 },
    { id: 'dance', label: 'Dançar', icon: Camera },
    { id: 'youtube', label: 'YouTube', icon: Youtube },
    { id: 'rooms', label: room ? `Sala (${room.players.length}/6)` : 'Salas', icon: Users },
    { id: 'profile', label: 'Perfil', icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F5F7FA] flex flex-col">
      {/* Top Bar — strict 3-zone contract on desktop, compact 52px header on mobile */}
      <header className="sticky top-0 z-30 bg-[#0B0D12]/90 backdrop-blur-md border-b border-white/8 pt-safe">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setTab('songs')}
            className="font-display text-xl font-extrabold tracking-tight text-[#F5F7FA] whitespace-nowrap shrink-0 cursor-pointer"
          >
            PULSO
          </button>

          <nav className="hidden md:flex items-center gap-7" aria-label="Navegação principal">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`py-1 text-sm font-medium transition whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-[#F5F7FA] border-[#FF4D5A]'
                      : 'text-[#94A3B8] border-transparent hover:text-[#F5F7FA]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!room && roomSocket.connected) {
                  roomSocket.createRoom(activeSong.id, true, activeSong.aiGenerated ? activeSong : null);
                }
                setTab('rooms');
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FF4D5A] text-xs font-semibold text-[#0B0D12] hover:bg-[#FF636E] active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              {room ? `Sala ${room.code}` : 'Criar sala'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {tab === 'songs' && (
          <SongsView
            records={stored.records}
            aiChoreos={stored.aiChoreos}
            customSongs={stored.customSongs}
            favorites={stored.favorites}
            onPlaySong={handlePlaySong}
            onStartPlaylist={handleStartPlaylist}
            onToggleFavorite={handleToggleFavorite}
            onCreateRoomWithSong={handleCreateRoomWithSong}
            onDeleteCustomSong={handleDeleteCustomSong}
            onImportCustomSong={handleSaveCustomSong}
          />
        )}

        {tab === 'dance' && (
          <DanceStage
            key={activeSong.id}
            song={activeSong}
            profile={effectiveProfile}
            room={room}
            autoStartSignal={roomAutoStartSignal}
            savedAiChoreo={stored.aiChoreos[activeSong.id]}
            onSaveAiChoreo={handleSaveAiChoreo}
            onExit={() => {
              setRoomAutoStartSignal(null);
              setPlaylistQueue([]);
              setTab(room ? 'rooms' : 'songs');
            }}
            onFinishMatch={handleFinishMatch}
            onReportRoomScore={roomSocket.reportScore}
            onReportRoomFinish={roomSocket.reportFinish}
            onSendReaction={roomSocket.sendReaction}
            onGoToRoom={() => setTab('rooms')}
            playlistQueue={playlistQueue.length > 0 ? playlistQueue : undefined}
            playlistIndex={playlistIndex}
            onNextInPlaylist={handleNextInPlaylist}
          />
        )}

        {tab === 'youtube' && <YouTubeCompareView onSaveCustomSong={handleSaveCustomSong} />}

        {tab === 'rooms' && (
          <RoomsView
            profile={effectiveProfile}
            connected={roomSocket.connected}
            authReady={roomSocket.authReady}
            signingIn={roomSocket.signingIn}
            needsSignIn={roomSocket.needsSignIn}
            userEmail={roomSocket.user?.email ?? null}
            room={room}
            error={roomSocket.error}
            publicRooms={roomSocket.publicRooms}
            loadingRooms={roomSocket.loadingRooms}
            defaultSong={activeSong}
            customSongs={stored.customSongs}
            onSignInGoogle={roomSocket.signInWithGoogle}
            onSignOut={roomSocket.signOutUser}
            onClearError={roomSocket.clearError}
            onRefreshPublicRooms={roomSocket.fetchPublicRooms}
            onCreateRoom={roomSocket.createRoom}
            onJoinRoom={roomSocket.joinRoom}
            onLeaveRoom={roomSocket.leaveRoom}
            onToggleReady={roomSocket.toggleReady}
            onSelectSong={roomSocket.selectSong}
            onStartMatch={roomSocket.startRoomMatch}
            onBackToLobby={roomSocket.backToLobby}
            onSendReaction={roomSocket.sendReaction}
            onUpdateProfileName={(name) => handleUpdateProfile({ name })}
          />
        )}

        {tab === 'profile' && (
          <ProfileView
            profile={stored.profile}
            records={stored.records}
            totalPlays={stored.totalPlays}
            customSongs={stored.customSongs}
            history={stored.history}
            sweat={stored.sweat}
            onUpdateProfile={handleUpdateProfile}
            onUpdateDailyGoal={handleUpdateDailyGoal}
          />
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation (compact 58px height to respect 15% cap) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0B0D12]/92 backdrop-blur-md border-t border-white/10 pb-safe"
        aria-label="Navegação inferior"
      >
        <div className="grid grid-cols-5 h-[58px] items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition cursor-pointer ${
                  active ? 'text-[#FF4D5A]' : 'text-[#94A3B8]'
                }`}
              >
                <Icon size={20} strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[10px] font-medium tracking-tight truncate max-w-full px-1">
                  {item.id === 'rooms' && room ? `Sala ${room.players.length}/6` : item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
