import { useState } from 'react';
import { Song } from '../types/game';

interface SongArtProps {
  song: Song;
  className?: string;
  compact?: boolean;
}

export function SongArt({ song, className = '', compact = false }: SongArtProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [triedDirect, setTriedDirect] = useState(false);

  const isStaticHost =
    typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
  const shouldProxyYt =
    !isStaticHost &&
    Boolean(song.youtubeVideoId) &&
    Boolean(song.coverImage && song.coverImage.includes('ytimg.com'));
  const resolvedSrc =
    shouldProxyYt && !triedDirect
      ? `/api/youtube/thumb/${song.youtubeVideoId}`
      : song.coverImage;

  if (resolvedSrc && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-[#171C28] ${className}`}>
        <img
          src={resolvedSrc}
          alt={`Capa da música ${song.title}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => {
            if (shouldProxyYt && !triedDirect && song.coverImage) {
              setTriedDirect(true);
            } else {
              setImgFailed(true);
            }
          }}
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D12]/80 via-[#0B0D12]/15 to-transparent" />
      </div>
    );
  }

  const gradId = `g-${song.id}`;
  const accent = song.accentColor;
  const bg = song.secondaryColor || '#171C28';

  const initials = song.title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <div className={`relative overflow-hidden ${className}`} style={{ backgroundColor: bg }}>
      <svg
        viewBox="0 0 400 300"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.48" />
            <stop offset="55%" stopColor={bg} stopOpacity="0.96" />
            <stop offset="100%" stopColor="#0B0D12" />
          </linearGradient>
        </defs>
        <rect width="400" height="300" fill={`url(#${gradId})`} />

        {song.svgTheme === 'disco' && (
          <>
            <circle cx="290" cy="95" r="95" fill="none" stroke={accent} strokeOpacity="0.32" strokeWidth="2" />
            <circle cx="290" cy="95" r="62" fill="none" stroke="#F5F7FA" strokeOpacity="0.22" strokeWidth="1.5" />
            <circle cx="290" cy="95" r="30" fill={accent} fillOpacity="0.28" />
          </>
        )}

        {song.svgTheme === 'samba' && (
          <>
            <circle cx="300" cy="76" r="66" fill="#F5B700" fillOpacity="0.58" />
            <path d="M-20 225 Q100 155 215 210 T420 185 L420 320 L-20 320 Z" fill="#0B0D12" fillOpacity="0.45" />
            <path d="M-20 258 Q115 198 235 245 T420 228 L420 320 L-20 320 Z" fill={accent} fillOpacity="0.28" />
          </>
        )}

        {song.svgTheme === 'neon' && (
          <>
            <ellipse cx="220" cy="145" rx="145" ry="44" transform="rotate(-14 220 145)" fill="none" stroke="#F5F7FA" strokeOpacity="0.24" strokeWidth="2" />
            <ellipse cx="220" cy="145" rx="108" ry="32" transform="rotate(18 220 145)" fill="none" stroke={accent} strokeOpacity="0.65" strokeWidth="2.5" />
          </>
        )}

        {song.svgTheme === 'street' && (
          <>
            <polygon points="240,0 400,0 400,300 150,300" fill={accent} fillOpacity="0.16" />
            <line x1="210" y1="0" x2="120" y2="300" stroke="#F5F7FA" strokeOpacity="0.2" strokeWidth="2" />
            <line x1="255" y1="0" x2="165" y2="300" stroke={accent} strokeOpacity="0.4" strokeWidth="2.5" />
          </>
        )}

        {(song.svgTheme === 'pop' || song.svgTheme === 'latin' || song.svgTheme === 'retro' || !song.svgTheme) && (
          <>
            <circle cx="310" cy="110" r="88" fill={accent} fillOpacity="0.2" />
            <rect x="34" y="34" width="120" height="120" rx="28" transform="rotate(18 94 94)" fill="none" stroke="#F5F7FA" strokeOpacity="0.14" strokeWidth="2" />
          </>
        )}
      </svg>

      {!compact && (
        <div className="pointer-events-none absolute top-3.5 left-4 font-display text-3xl font-extrabold tracking-tight text-white/25 select-none">
          {initials}
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D12]/80 via-[#0B0D12]/10 to-transparent" />
    </div>
  );
}
