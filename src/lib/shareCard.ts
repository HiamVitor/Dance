import { AiChoreoRecord, MatchMode, MatchResult, Song } from '../types/game';

export const MATCH_MODE_LABEL: Record<MatchMode, string> = {
  solo_corpo: 'Solo · Corpo',
  solo_bracos: 'Solo · Braços',
  duo_p1: 'Duo · P1',
  duo_p2: 'Duo · P2',
};

export interface ChoreoExportBundle {
  format: 'pulso-choreo-v1';
  exportedAt: string;
  song: Song;
  aiRecord: AiChoreoRecord;
}

export function exportChoreoJson(song: Song, aiRecord?: AiChoreoRecord): void {
  const safeRecord: AiChoreoRecord = aiRecord ?? {
    youtubeVideoId: song.youtubeVideoId,
    youtubeTitle: song.title,
    youtubeAuthor: song.artist,
    durationSec: song.durationSec,
    videoAnalyzed: Boolean(song.steps.some((s) => s.customPose)),
    source: song.youtubeVideoId ? 'youtube_video' : 'mp4_skeleton',
    bpm: song.bpm,
    style: song.genre,
    difficulty: song.difficulty,
    coachSummary: song.description,
    steps: song.steps,
    generatedAt: Date.now(),
  };

  const bundle: ChoreoExportBundle = {
    format: 'pulso-choreo-v1',
    exportedAt: new Date().toISOString(),
    song,
    aiRecord: safeRecord,
  };

  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = song.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'coreografia';
  a.href = url;
  a.download = `pulso-${slug}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseImportedChoreo(rawText: string): { song: Song; aiRecord: AiChoreoRecord } | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<ChoreoExportBundle>;
    if (!parsed || parsed.format !== 'pulso-choreo-v1' || !parsed.song || !parsed.aiRecord) {
      return null;
    }
    const { song, aiRecord } = parsed;
    if (
      typeof song.title !== 'string' ||
      !song.title.trim() ||
      !Array.isArray(song.steps) ||
      song.steps.length < 2
    ) {
      return null;
    }
    const safeId =
      typeof song.id === 'string' && /^[a-z0-9-]{2,64}$/.test(song.id)
        ? song.id
        : `imp-${Date.now().toString(36).slice(-6)}`;
    const safeSong: Song = {
      ...song,
      id: safeId,
      title: song.title.trim().slice(0, 80),
      artist: (typeof song.artist === 'string' && song.artist.trim() ? song.artist.trim() : 'Importado').slice(0, 60),
      aiGenerated: true,
      steps: song.steps.slice(0, 125),
    };
    const safeRecord: AiChoreoRecord = {
      ...aiRecord,
      steps: Array.isArray(aiRecord.steps) && aiRecord.steps.length >= 2
        ? aiRecord.steps.slice(0, 125)
        : safeSong.steps,
      generatedAt: Date.now(),
    };
    return { song: safeSong, aiRecord: safeRecord };
  } catch {
    return null;
  }
}

export async function shareOrDownloadResultCard(
  song: Song,
  result: MatchResult,
  playerName: string
): Promise<'shared' | 'downloaded' | 'error'> {
  try {
    const canvas = document.createElement('canvas');
    const size = 1080;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'error';

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, '#0B0D12');
    bg.addColorStop(0.55, '#121828');
    bg.addColorStop(1, '#1E1122');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Accent radial glow
    const glow = ctx.createRadialGradient(size * 0.5, size * 0.36, 40, size * 0.5, size * 0.36, 460);
    glow.addColorStop(0, `${song.accentColor || '#FF4D5A'}40`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);

    // Border frame
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 4;
    ctx.strokeRect(48, 48, size - 96, size - 96);

    // Brand header
    ctx.fillStyle = '#F5F7FA';
    ctx.font = '800 54px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('PULSO', 96, 136);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 28px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(new Date().toLocaleDateString('pt-BR'), size - 96, 130);

    // Song title & artist
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F5B700';
    ctx.font = '700 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(playerName.toUpperCase(), size / 2, 236);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 58px system-ui, -apple-system, sans-serif';
    const title = song.title.length > 26 ? `${song.title.slice(0, 25)}…` : song.title;
    ctx.fillText(title, size / 2, 316);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 32px system-ui, -apple-system, sans-serif';
    ctx.fillText(song.artist, size / 2, 368);

    // Score
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 132px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(result.score.toLocaleString('pt-BR'), size / 2, 540);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 30px system-ui, -apple-system, sans-serif';
    ctx.fillText('PONTOS', size / 2, 588);

    // Stars
    const filledStars = Math.min(5, Math.max(0, result.stars));
    const starY = 668;
    const starSpacing = 74;
    for (let i = 0; i < 5; i++) {
      const cx = size / 2 + (i - 2) * starSpacing;
      ctx.font = '700 64px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = i < filledStars ? '#F5B700' : 'rgba(255,255,255,0.16)';
      ctx.fillText('★', cx, starY);
    }

    // Stat row (Mode, Combo, Kcal)
    const boxY = 748;
    const boxW = 266;
    const boxH = 112;
    const gap = 24;
    const startX = (size - (boxW * 3 + gap * 2)) / 2;
    const stats = [
      { label: 'MODO', value: MATCH_MODE_LABEL[result.mode ?? 'solo_corpo'] },
      { label: 'COMBO MÁX.', value: `${result.maxCombo}x` },
      { label: 'ENERGIA', value: `${Math.round(result.calories ?? 0)} kcal` },
    ];
    stats.forEach((st, idx) => {
      const x = startX + idx * (boxW + gap);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x, boxY, boxW, boxH);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(st.label, x + boxW / 2, boxY + 42);
      ctx.fillStyle = '#F5F7FA';
      ctx.font = '800 32px system-ui, -apple-system, sans-serif';
      ctx.fillText(st.value, x + boxW / 2, boxY + 86);
    });

    // Judgments strip
    const jY = 934;
    ctx.font = '700 26px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#F5B700';
    ctx.fillText(`PERFECT ${result.perfects}`, size * 0.2, jY);
    ctx.fillStyle = '#10B981';
    ctx.fillText(`SUPER ${result.supers}`, size * 0.4, jY);
    ctx.fillStyle = '#3B82F6';
    ctx.fillText(`GOOD ${result.goods}`, size * 0.6, jY);
    ctx.fillStyle = '#FF4D5A';
    ctx.fillText(`X ${result.misses}`, size * 0.8, jY);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return 'error';

    const file = new File([blob], `pulso-resultado-${song.id}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      try {
        await navigator.share({
          title: `Meu resultado no PULSO: ${song.title}`,
          text: `Fiz ${result.score.toLocaleString('pt-BR')} pts em ${song.title}!`,
          files: [file],
        });
        return 'shared';
      } catch {
        // User dismissed share sheet; fall through to download
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulso-resultado-${song.id}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'downloaded';
  } catch {
    return 'error';
  }
}
