import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle as firebaseSignInWithGoogle,
  signOutUser as firebaseSignOutUser,
} from './firebase';
import {
  PlayerProfile,
  PublicRoomSummary,
  RoomPhase,
  RoomPlayer,
  RoomReaction,
  RoomState,
  Song,
} from '../types/game';

interface ScorePayload {
  score: number;
  combo: number;
  maxCombo: number;
  stars: number;
  perfects: number;
  supers: number;
  goods: number;
  oks: number;
  misses: number;
  lastJudgment?: string | null;
}

interface FirestoreRoomDoc {
  code: string;
  hostId: string;
  hostName: string;
  isPublic: boolean;
  selectedSongId: string;
  selectedSongTitle?: string | null;
  selectedSongArtist?: string | null;
  selectedSongYoutubeId?: string | null;
  phase: RoomPhase;
  countdownStartAt?: number | null;
  gameStartAt?: number | null;
  maxPlayers: number;
  playerCount: number;
}

const ROOM_CODE_REGEX = /^JD-[0-9]{4}$/;
const SCORE_THROTTLE_MS = 1100;

function clampInt(value: unknown, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : min;
  return Math.max(min, Math.min(max, n));
}

function cleanName(name: string): string {
  const trimmed = (name || '').trim().slice(0, 24);
  return trimmed.length > 0 ? trimmed : 'Dançarino';
}

function cleanColor(color: string): string {
  const trimmed = (color || '').trim().slice(0, 16);
  return trimmed.length >= 4 ? trimmed : '#FF4D5A';
}

function cleanAvatar(icon: string): string {
  const trimmed = (icon || '').trim().slice(0, 24);
  return trimmed.length > 0 ? trimmed : 'bolt';
}

function cleanSongId(songId: string): string {
  const trimmed = (songId || '').trim().slice(0, 128);
  return trimmed.length > 0 ? trimmed : 'song-1';
}

function normalizeRoomCode(raw: string): string | null {
  const upper = (raw || '').toUpperCase().trim();
  if (ROOM_CODE_REGEX.test(upper)) return upper;
  const digits = upper.replace(/\D/g, '');
  if (digits.length === 4) return `JD-${digits}`;
  return null;
}

function generateRoomCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `JD-${num}`;
}

function buildCustomSongFromRoomDoc(data: FirestoreRoomDoc): Song | null {
  if (!data.selectedSongId?.startsWith('yt-') || !data.selectedSongYoutubeId) {
    return null;
  }
  const ytId = data.selectedSongYoutubeId;
  return {
    id: data.selectedSongId,
    title: data.selectedSongTitle || 'Música do YouTube',
    artist: data.selectedSongArtist || 'YouTube',
    genre: 'YouTube',
    edition: 'YouTube',
    editionGroup: 'Clássicos',
    bpm: 118,
    durationSec: 180,
    difficulty: 'Médio',
    accentColor: '#FF4D5A',
    secondaryColor: '#F5B700',
    coverImage: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
    musicStyle: 'synth',
    description: 'Coreografia sincronizada diretamente pelo vídeo do YouTube.',
    youtubeVideoId: ytId,
    aiGenerated: true,
    steps: [],
  };
}

function isExpectedAuthOrRoomError(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg === 'ROOM_NOT_FOUND') {
    return 'Sala não encontrada. Confira o código e tente novamente.';
  }
  if (msg === 'ROOM_FULL') {
    return 'Esta sala já está cheia (máximo de 6 jogadores).';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Login cancelado. Clique em "Entrar com Google" quando quiser jogar em sala.';
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'O navegador bloqueou a janela de login. Permita pop-ups e tente novamente.';
  }
  if (msg.includes('auth/unauthorized-domain')) {
    return 'Este domínio ainda não foi autorizado no Firebase Console (Authentication → Authorized domains).';
  }
  return null;
}

function makeInitialPlayer(
  uid: string,
  profile: PlayerProfile,
  isHost: boolean
): RoomPlayer {
  return {
    id: uid,
    name: cleanName(profile.name),
    color: cleanColor(profile.color),
    avatarIcon: cleanAvatar(profile.avatarIcon),
    isHost,
    ready: isHost,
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
}

function makeResetScoreFields() {
  return {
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
}

export function useRoomSocket(profile: PlayerProfile) {
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [roomMeta, setRoomMeta] = useState<FirestoreRoomDoc | null>(null);
  const [roomPlayers, setRoomPlayers] = useState<RoomPlayer[]>([]);
  const [roomReactions, setRoomReactions] = useState<RoomReaction[]>([]);
  const [room, setRoom] = useState<RoomState | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const lastScoreSentAtRef = useRef(0);
  const lastProfileSyncedRef = useRef<string>('');
  const lastResetCountdownRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const roomMetaRef = useRef<FirestoreRoomDoc | null>(null);
  roomMetaRef.current = roomMeta;
  const roomPlayersRef = useRef<RoomPlayer[]>([]);
  roomPlayersRef.current = roomPlayers;

  const connected = authReady && Boolean(user);
  const needsSignIn = authReady && !user;

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setActiveRoomCode(null);
        setRoomMeta(null);
        setRoomPlayers([]);
        setRoomReactions([]);
        setRoom(null);
        setPublicRooms([]);
      }
    });
    return () => unsub();
  }, []);

  // Compose RoomState whenever roomMeta / players / reactions change
  useEffect(() => {
    if (!roomMeta) {
      setRoom(null);
      return;
    }
    const sortedPlayers = [...roomPlayers].sort((a, b) => {
      if (a.isHost && !b.isHost) return -1;
      if (!a.isHost && b.isHost) return 1;
      return b.score - a.score || a.name.localeCompare(b.name);
    });
    setRoom({
      code: roomMeta.code,
      hostId: roomMeta.hostId,
      isPublic: roomMeta.isPublic,
      selectedSongId: roomMeta.selectedSongId,
      customSongData: buildCustomSongFromRoomDoc(roomMeta),
      phase: roomMeta.phase,
      countdownStartAt: roomMeta.countdownStartAt ?? null,
      gameStartAt: roomMeta.gameStartAt ?? null,
      maxPlayers: roomMeta.maxPlayers,
      players: sortedPlayers,
      reactions: roomReactions,
    });
  }, [roomMeta, roomPlayers, roomReactions]);

  // Attach real-time Firestore listeners for the active room
  useEffect(() => {
    if (!activeRoomCode || !user) return;

    const roomPath = `rooms/${activeRoomCode}`;
    const roomRef = doc(db, 'rooms', activeRoomCode);

    const unsubRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          setActiveRoomCode(null);
          setRoomMeta(null);
          setRoomPlayers([]);
          setRoomReactions([]);
          setRoom(null);
          setError('A sala foi encerrada pelo anfitrião.');
          return;
        }
        setRoomMeta(snap.data() as FirestoreRoomDoc);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, roomPath);
        } catch {
          setError('Não foi possível sincronizar a sala em tempo real.');
        }
      }
    );

    const playersQuery = query(collection(db, 'rooms', activeRoomCode, 'players'), limit(6));
    const unsubPlayers = onSnapshot(
      playersQuery,
      (snap) => {
        const list: RoomPlayer[] = [];
        snap.forEach((docSnap) => {
          list.push(docSnap.data() as RoomPlayer);
        });
        setRoomPlayers(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `${roomPath}/players`);
        } catch {
          setError('Erro ao carregar os jogadores da sala.');
        }
      }
    );

    const reactionsQuery = query(
      collection(db, 'rooms', activeRoomCode, 'reactions'),
      orderBy('createdAt', 'desc'),
      limit(12)
    );
    const unsubReactions = onSnapshot(
      reactionsQuery,
      (snap) => {
        const list: RoomReaction[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: String(d.id ?? docSnap.id),
            playerId: String(d.playerId ?? ''),
            playerName: String(d.playerName ?? ''),
            playerColor: String(d.playerColor ?? '#FF4D5A'),
            text: String(d.text ?? ''),
            timestamp: typeof d.timestamp === 'number' ? d.timestamp : Date.now(),
          });
        });
        setRoomReactions(list.reverse());
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `${roomPath}/reactions`);
        } catch {
          // Non-fatal for reactions
        }
      }
    );

    return () => {
      unsubRoom();
      unsubPlayers();
      unsubReactions();
    };
  }, [activeRoomCode, user]);

  // Reset own player score doc when a new countdown starts (outside onSnapshot)
  useEffect(() => {
    if (!activeRoomCode || !user || !roomMeta) return;
    if (roomMeta.phase === 'countdown' && roomMeta.countdownStartAt) {
      if (lastResetCountdownRef.current !== roomMeta.countdownStartAt) {
        lastResetCountdownRef.current = roomMeta.countdownStartAt;
        const playerPath = `rooms/${activeRoomCode}/players/${user.uid}`;
        updateDoc(doc(db, 'rooms', activeRoomCode, 'players', user.uid), makeResetScoreFields()).catch(
          (err) => {
            try {
              handleFirestoreError(err, OperationType.UPDATE, playerPath);
            } catch {
              // Ignore transient score reset error
            }
          }
        );
      }
    }
  }, [activeRoomCode, user, roomMeta?.phase, roomMeta?.countdownStartAt]);

  // Host transitions countdown -> playing after 3.2s
  useEffect(() => {
    if (countdownTimerRef.current !== null) {
      window.clearTimeout(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (!activeRoomCode || !user || !roomMeta) return;
    if (roomMeta.phase === 'countdown' && roomMeta.hostId === user.uid) {
      countdownTimerRef.current = window.setTimeout(() => {
        const roomPath = `rooms/${activeRoomCode}`;
        updateDoc(doc(db, 'rooms', activeRoomCode), {
          phase: 'playing',
          gameStartAt: Date.now(),
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          try {
            handleFirestoreError(err, OperationType.UPDATE, roomPath);
          } catch {
            // Non-fatal
          }
        });
      }, 3200);
    }
    return () => {
      if (countdownTimerRef.current !== null) {
        window.clearTimeout(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, [activeRoomCode, user, roomMeta?.phase, roomMeta?.hostId, roomMeta?.countdownStartAt]);

  // Sync profile edits live to active room
  useEffect(() => {
    if (!activeRoomCode || !user) return;
    const signature = `${activeRoomCode}|${profile.name}|${profile.color}|${profile.avatarIcon}`;
    if (lastProfileSyncedRef.current === signature) return;
    lastProfileSyncedRef.current = signature;
    const playerPath = `rooms/${activeRoomCode}/players/${user.uid}`;
    updateDoc(doc(db, 'rooms', activeRoomCode, 'players', user.uid), {
      name: cleanName(profile.name),
      color: cleanColor(profile.color),
      avatarIcon: cleanAvatar(profile.avatarIcon),
      lastUpdated: Date.now(),
    }).catch((err) => {
      try {
        handleFirestoreError(err, OperationType.UPDATE, playerPath);
      } catch {
        // Non-fatal
      }
    });
  }, [activeRoomCode, user, profile.name, profile.color, profile.avatarIcon]);

  const fetchPublicRooms = useCallback(async () => {
    if (!auth.currentUser) {
      setPublicRooms([]);
      return;
    }
    setLoadingRooms(true);
    try {
      const q = query(collection(db, 'rooms'), where('isPublic', '==', true), limit(12));
      const snap = await getDocs(q);
      const list: PublicRoomSummary[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as FirestoreRoomDoc;
        if (d.playerCount > 0 && d.playerCount <= d.maxPlayers) {
          list.push({
            code: d.code,
            hostName: d.hostName,
            selectedSongId: d.selectedSongId,
            playerCount: d.playerCount,
            maxPlayers: d.maxPlayers,
          });
        }
      });
      setPublicRooms(list);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, 'rooms');
      } catch {
        // Avoid noisy toast during background refresh
      }
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  // Load public rooms automatically when signed in
  useEffect(() => {
    if (connected) {
      fetchPublicRooms();
    }
  }, [connected, fetchPublicRooms]);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    setSigningIn(true);
    try {
      await firebaseSignInWithGoogle();
    } catch (err) {
      const friendly = isExpectedAuthOrRoomError(err);
      setError(friendly || 'Não foi possível entrar com o Google. Tente novamente.');
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setError(null);
    try {
      if (activeRoomCode && user) {
        const meta = roomMetaRef.current;
        if (meta?.hostId === user.uid) {
          await deleteDoc(doc(db, 'rooms', activeRoomCode)).catch(() => {});
        } else {
          const batch = writeBatch(db);
          batch.delete(doc(db, 'rooms', activeRoomCode, 'players', user.uid));
          if (meta) {
            batch.update(doc(db, 'rooms', activeRoomCode), {
              playerCount: Math.max(0, meta.playerCount - 1),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit().catch(() => {});
        }
      }
      setActiveRoomCode(null);
      setRoomMeta(null);
      setRoomPlayers([]);
      setRoomReactions([]);
      setRoom(null);
      await firebaseSignOutUser();
    } catch {
      setError('Erro ao sair da conta.');
    }
  }, [activeRoomCode, user]);

  const createRoom = useCallback(
    async (songId: string, isPublic = true, customSong?: Song | null) => {
      setError(null);
      const currentUser = auth.currentUser;
      if (!currentUser) {
        setError('Entre com sua conta Google para criar uma sala online.');
        return;
      }

      try {
        let code = generateRoomCode();
        for (let attempt = 0; attempt < 3; attempt++) {
          const existing = await getDoc(doc(db, 'rooms', code));
          if (!existing.exists()) break;
          code = generateRoomCode();
        }

        const p = profileRef.current;
        const roomRef = doc(db, 'rooms', code);
        const playerRef = doc(db, 'rooms', code, 'players', currentUser.uid);

        const roomData: Record<string, unknown> = {
          code,
          hostId: currentUser.uid,
          hostName: cleanName(p.name),
          isPublic: Boolean(isPublic),
          selectedSongId: cleanSongId(songId),
          phase: 'lobby',
          countdownStartAt: null,
          gameStartAt: null,
          maxPlayers: 6,
          playerCount: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        if (customSong) {
          roomData.selectedSongTitle = (customSong.title || '').slice(0, 120);
          roomData.selectedSongArtist = (customSong.artist || '').slice(0, 120);
          if (customSong.youtubeVideoId) {
            roomData.selectedSongYoutubeId = customSong.youtubeVideoId.slice(0, 20);
          }
        }

        const batch = writeBatch(db);
        batch.set(roomRef, roomData);
        batch.set(playerRef, makeInitialPlayer(currentUser.uid, p, true));
        await batch.commit();

        lastProfileSyncedRef.current = `${code}|${p.name}|${p.color}|${p.avatarIcon}`;
        setActiveRoomCode(code);
        fetchPublicRooms();
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, 'rooms');
        } catch {
          setError('Não foi possível criar a sala agora. Verifique sua conexão e tente novamente.');
        }
      }
    },
    [fetchPublicRooms]
  );

  const joinRoom = useCallback(async (rawCode: string) => {
    setError(null);
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setError('Entre com sua conta Google para entrar em uma sala.');
      return;
    }

    const code = normalizeRoomCode(rawCode);
    if (!code) {
      setError('Código inválido. Use o formato JD-4821 ou os 4 números da sala.');
      return;
    }

    const roomPath = `rooms/${code}`;
    try {
      const p = profileRef.current;
      await runTransaction(db, async (tx) => {
        const roomRef = doc(db, 'rooms', code);
        const playerRef = doc(db, 'rooms', code, 'players', currentUser.uid);
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists()) {
          throw new Error('ROOM_NOT_FOUND');
        }
        const meta = roomSnap.data() as FirestoreRoomDoc;
        const playerSnap = await tx.get(playerRef);
        if (!playerSnap.exists()) {
          if (meta.playerCount >= meta.maxPlayers) {
            throw new Error('ROOM_FULL');
          }
          tx.update(roomRef, {
            playerCount: meta.playerCount + 1,
            updatedAt: serverTimestamp(),
          });
          tx.set(playerRef, makeInitialPlayer(currentUser.uid, p, meta.hostId === currentUser.uid));
        } else {
          tx.update(playerRef, {
            connected: true,
            name: cleanName(p.name),
            color: cleanColor(p.color),
            avatarIcon: cleanAvatar(p.avatarIcon),
            lastUpdated: Date.now(),
          });
        }
      });

      lastProfileSyncedRef.current = `${code}|${p.name}|${p.color}|${p.avatarIcon}`;
      setActiveRoomCode(code);
    } catch (err) {
      const friendly = isExpectedAuthOrRoomError(err);
      if (friendly) {
        setError(friendly);
        return;
      }
      try {
        handleFirestoreError(err, OperationType.WRITE, roomPath);
      } catch {
        setError('Não foi possível entrar na sala. Tente novamente.');
      }
    }
  }, []);

  const leaveRoom = useCallback(async () => {
    const code = activeRoomCode;
    const currentUser = auth.currentUser;
    const meta = roomMetaRef.current;

    setActiveRoomCode(null);
    setRoomMeta(null);
    setRoomPlayers([]);
    setRoomReactions([]);
    setRoom(null);
    setError(null);

    if (!code || !currentUser) return;

    try {
      if (meta?.hostId === currentUser.uid) {
        await deleteDoc(doc(db, 'rooms', code, 'players', currentUser.uid)).catch(() => {});
        await deleteDoc(doc(db, 'rooms', code));
      } else {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'rooms', code, 'players', currentUser.uid));
        if (meta && meta.playerCount > 0) {
          batch.update(doc(db, 'rooms', code), {
            playerCount: Math.max(0, meta.playerCount - 1),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      fetchPublicRooms();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `rooms/${code}`);
      } catch {
        // Already exited UI cleanly
      }
    }
  }, [activeRoomCode, fetchPublicRooms]);

  const toggleReady = useCallback(
    async (ready: boolean) => {
      const currentUser = auth.currentUser;
      if (!activeRoomCode || !currentUser) return;
      const path = `rooms/${activeRoomCode}/players/${currentUser.uid}`;
      try {
        await updateDoc(doc(db, 'rooms', activeRoomCode, 'players', currentUser.uid), {
          ready: Boolean(ready),
          lastUpdated: Date.now(),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch {
          setError('Não foi possível atualizar seu status.');
        }
      }
    },
    [activeRoomCode]
  );

  const selectSong = useCallback(
    async (songId: string, customSong?: Song | null) => {
      const currentUser = auth.currentUser;
      const meta = roomMetaRef.current;
      if (!activeRoomCode || !currentUser || meta?.hostId !== currentUser.uid) return;
      const path = `rooms/${activeRoomCode}`;
      try {
        const patch: Record<string, unknown> = {
          selectedSongId: cleanSongId(songId),
          selectedSongTitle: customSong ? (customSong.title || '').slice(0, 120) : null,
          selectedSongArtist: customSong ? (customSong.artist || '').slice(0, 120) : null,
          selectedSongYoutubeId: customSong?.youtubeVideoId
            ? customSong.youtubeVideoId.slice(0, 20)
            : null,
          updatedAt: serverTimestamp(),
        };
        await updateDoc(doc(db, 'rooms', activeRoomCode), patch);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch {
          setError('Não foi possível trocar a música da sala.');
        }
      }
    },
    [activeRoomCode]
  );

  const startRoomMatch = useCallback(async () => {
    const currentUser = auth.currentUser;
    const meta = roomMetaRef.current;
    if (!activeRoomCode || !currentUser || meta?.hostId !== currentUser.uid) return;
    const path = `rooms/${activeRoomCode}`;
    try {
      const now = Date.now();
      const batch = writeBatch(db);
      batch.update(doc(db, 'rooms', activeRoomCode), {
        phase: 'countdown',
        countdownStartAt: now,
        gameStartAt: null,
        updatedAt: serverTimestamp(),
      });
      batch.update(
        doc(db, 'rooms', activeRoomCode, 'players', currentUser.uid),
        makeResetScoreFields()
      );
      await batch.commit();
      lastResetCountdownRef.current = now;
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch {
        setError('Não foi possível iniciar a partida.');
      }
    }
  }, [activeRoomCode]);

  const writePlayerScore = useCallback(
    async (payload: ScorePayload, finished: boolean) => {
      const currentUser = auth.currentUser;
      if (!activeRoomCode || !currentUser) return;
      const path = `rooms/${activeRoomCode}/players/${currentUser.uid}`;
      const patch = {
        score: clampInt(payload.score, 0, 250000),
        combo: clampInt(payload.combo, 0, 2000),
        maxCombo: clampInt(payload.maxCombo, 0, 2000),
        stars: clampInt(payload.stars, 0, 7),
        perfects: clampInt(payload.perfects, 0, 2000),
        supers: clampInt(payload.supers, 0, 2000),
        goods: clampInt(payload.goods, 0, 2000),
        oks: clampInt(payload.oks, 0, 2000),
        misses: clampInt(payload.misses, 0, 2000),
        lastJudgment: payload.lastJudgment ? String(payload.lastJudgment).slice(0, 20) : null,
        finished,
        lastUpdated: Date.now(),
      };
      try {
        await updateDoc(doc(db, 'rooms', activeRoomCode, 'players', currentUser.uid), patch);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch {
          // Avoid disrupting dance gameplay on transient network errors
        }
      }
    },
    [activeRoomCode]
  );

  const reportScore = useCallback(
    (payload: ScorePayload) => {
      const now = Date.now();
      if (now - lastScoreSentAtRef.current < SCORE_THROTTLE_MS) return;
      lastScoreSentAtRef.current = now;
      void writePlayerScore(payload, false);
    },
    [writePlayerScore]
  );

  const reportFinish = useCallback(
    async (payload: ScorePayload) => {
      const currentUser = auth.currentUser;
      const meta = roomMetaRef.current;
      await writePlayerScore(payload, true);
      if (activeRoomCode && currentUser && meta?.hostId === currentUser.uid) {
        const path = `rooms/${activeRoomCode}`;
        updateDoc(doc(db, 'rooms', activeRoomCode), {
          phase: 'results',
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          try {
            handleFirestoreError(err, OperationType.UPDATE, path);
          } catch {
            // Non-fatal
          }
        });
      }
    },
    [activeRoomCode, writePlayerScore]
  );

  const backToLobby = useCallback(async () => {
    const currentUser = auth.currentUser;
    const meta = roomMetaRef.current;
    if (!activeRoomCode || !currentUser || meta?.hostId !== currentUser.uid) return;
    const path = `rooms/${activeRoomCode}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'rooms', activeRoomCode), {
        phase: 'lobby',
        countdownStartAt: null,
        gameStartAt: null,
        updatedAt: serverTimestamp(),
      });
      batch.update(
        doc(db, 'rooms', activeRoomCode, 'players', currentUser.uid),
        makeResetScoreFields()
      );
      await batch.commit();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch {
        setError('Não foi possível voltar ao lobby.');
      }
    }
  }, [activeRoomCode]);

  const sendReaction = useCallback(
    async (text: string) => {
      const currentUser = auth.currentUser;
      if (!activeRoomCode || !currentUser) return;
      const cleanedText = (text || '').trim().slice(0, 60);
      if (!cleanedText) return;
      const reactionId = `r_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const path = `rooms/${activeRoomCode}/reactions/${reactionId}`;
      const p = profileRef.current;
      try {
        await setDoc(doc(db, 'rooms', activeRoomCode, 'reactions', reactionId), {
          id: reactionId,
          playerId: currentUser.uid,
          playerName: cleanName(p.name),
          playerColor: cleanColor(p.color),
          text: cleanedText,
          timestamp: Date.now(),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch {
          setError('Não foi possível enviar a reação.');
        }
      }
    },
    [activeRoomCode]
  );

  return {
    user,
    authReady,
    signingIn,
    needsSignIn,
    signInWithGoogle,
    signOutUser,
    connected,
    staticMode: false,
    room,
    error,
    clearError: () => setError(null),
    publicRooms,
    loadingRooms,
    fetchPublicRooms,
    createRoom,
    joinRoom,
    leaveRoom,
    toggleReady,
    selectSong,
    startRoomMatch,
    reportScore,
    reportFinish,
    backToLobby,
    sendReaction,
  };
}
