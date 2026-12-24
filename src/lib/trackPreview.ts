import { useEffect, useState } from 'react';
import { Song } from '../types/game';

export interface TrackPreviewData {
  ok: boolean;
  title?: string;
  artist?: string;
  previewUrl?: string;
  coverUrl?: string;
  durationSec?: number;
  externalUrl?: string;
}

const clientCache = new Map<string, { expiresAt: number; data: TrackPreviewData }>();

export async function fetchTrackPreview(title: string, artist: string): Promise<TrackPreviewData> {
  const key = `${title.toLowerCase()}|${artist.toLowerCase()}`;
  const cached = clientCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')) {
    return { ok: false };
  }

  try {
    const params = new URLSearchParams({ title, artist });
    const res = await fetch(`/api/track-preview?${params.toString()}`);
    if (!res.ok) return { ok: false };
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return { ok: false };
    const data = (await res.json()) as TrackPreviewData;
    clientCache.set(key, {
      expiresAt: Date.now() + 8 * 60 * 1000,
      data,
    });
    return data;
  } catch {
    return { ok: false };
  }
}

export function useTrackPreview(song: Song) {
  const [data, setData] = useState<TrackPreviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setData(null);

    fetchTrackPreview(song.title, song.artist).then((result) => {
      if (!active) return;
      setData(result);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [song.id, song.title, song.artist]);

  return { preview: data, loading };
}
