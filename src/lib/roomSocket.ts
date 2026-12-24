import { useCallback, useEffect, useRef, useState } from 'react';
import { PlayerProfile, PublicRoomSummary, RoomState, Song } from '../types/game';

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

export function useRoomSocket(profile: PlayerProfile) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pendingRoomCodeRef = useRef<string | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const staticModeRef = useRef(
    typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')
  );

  const fetchPublicRooms = useCallback(async () => {
    if (staticModeRef.current) return;
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms');
      if (!res.ok) {
        if (res.status === 404 || res.status === 405) staticModeRef.current = true;
        return;
      }
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        staticModeRef.current = true;
        return;
      }
      const data = await res.json();
      if (Array.isArray(data.rooms)) {
        setPublicRooms(data.rooms);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (staticModeRef.current) {
      setConnected(false);
      return;
    }
    let active = true;
    let attempt = 0;

    const connect = () => {
      if (!active || staticModeRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        staticModeRef.current = true;
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        attempt = 0;
        setConnected(true);
        setError(null);
        if (pendingRoomCodeRef.current) {
          const p = profileRef.current;
          ws.send(
            JSON.stringify({
              type: 'room:join',
              code: pendingRoomCodeRef.current,
              playerId: p.id,
              name: p.name,
              color: p.color,
              avatarIcon: p.avatarIcon,
            })
          );
        }
      };

      ws.onmessage = (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'room:joined' || msg.type === 'room:state') {
            if (msg.room) {
              setRoom(msg.room as RoomState);
              pendingRoomCodeRef.current = msg.room.code;
              setError(null);
            }
          } else if (msg.type === 'room:left') {
            setRoom(null);
            pendingRoomCodeRef.current = null;
          } else if (msg.type === 'error' && typeof msg.message === 'string') {
            setError(msg.message);
          }
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setConnected(false);
        attempt++;
        if (attempt >= 4) {
          staticModeRef.current = true;
          return;
        }
        const delay = Math.min(8000, 800 * Math.pow(1.5, attempt));
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();
    fetchPublicRooms();

    return () => {
      active = false;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [fetchPublicRooms]);

  // Sync profile edits live to active room
  useEffect(() => {
    if (room && connected) {
      send({
        type: 'player:profile',
        name: profile.name,
        color: profile.color,
        avatarIcon: profile.avatarIcon,
      });
    }
  }, [profile.name, profile.color, profile.avatarIcon, room?.code, connected, send]);

  const createRoom = useCallback(
    (songId: string, isPublic = true, customSong?: Song | null) => {
      setError(null);
      const ok = send({
        type: 'room:create',
        playerId: profileRef.current.id,
        name: profileRef.current.name,
        color: profileRef.current.color,
        avatarIcon: profileRef.current.avatarIcon,
        songId,
        isPublic,
        ...(customSong?.aiGenerated ? { customSong } : {}),
      });
      if (!ok) {
        setError('Conectando ao servidor de salas. Tente novamente em um instante.');
      }
    },
    [send]
  );

  const joinRoom = useCallback(
    (code: string) => {
      setError(null);
      pendingRoomCodeRef.current = code;
      const ok = send({
        type: 'room:join',
        code,
        playerId: profileRef.current.id,
        name: profileRef.current.name,
        color: profileRef.current.color,
        avatarIcon: profileRef.current.avatarIcon,
      });
      if (!ok) {
        setError('Conectando ao servidor de salas. Aguarde um segundo...');
      }
    },
    [send]
  );

  const leaveRoom = useCallback(() => {
    pendingRoomCodeRef.current = null;
    send({ type: 'room:leave' });
    setRoom(null);
    setError(null);
  }, [send]);

  const toggleReady = useCallback(
    (ready: boolean) => {
      send({ type: 'player:ready', ready });
    },
    [send]
  );

  const selectSong = useCallback(
    (songId: string, customSong?: Song | null) => {
      send({
        type: 'room:selectSong',
        songId,
        ...(customSong?.aiGenerated ? { customSong } : {}),
      });
    },
    [send]
  );

  const startRoomMatch = useCallback(() => {
    send({ type: 'room:start' });
  }, [send]);

  const reportScore = useCallback(
    (payload: ScorePayload) => {
      send({ type: 'player:score', ...payload });
    },
    [send]
  );

  const reportFinish = useCallback(
    (payload: ScorePayload) => {
      send({ type: 'player:finish', ...payload });
    },
    [send]
  );

  const backToLobby = useCallback(() => {
    send({ type: 'room:backToLobby' });
  }, [send]);

  const sendReaction = useCallback(
    (text: string) => {
      send({ type: 'room:reaction', text });
    },
    [send]
  );

  return {
    connected,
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
