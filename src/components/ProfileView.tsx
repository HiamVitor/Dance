import { useState } from 'react';
import { Check, Flame, History, Smartphone, Star, Trophy } from 'lucide-react';
import { AVATAR_COLORS, AVATAR_ICONS, SONGS } from '../data/songs';
import { MATCH_MODE_LABEL } from '../lib/shareCard';
import { AvatarIconId, MatchHistoryEntry, PlayerProfile, Song, SongRecord, SweatStats } from '../types/game';
import { AvatarBadge } from './AvatarBadge';

interface ProfileViewProps {
  profile: PlayerProfile;
  records: Record<string, SongRecord>;
  totalPlays: number;
  customSongs?: Song[];
  history?: MatchHistoryEntry[];
  sweat: SweatStats;
  onUpdateProfile: (patch: Partial<PlayerProfile>) => void;
  onUpdateDailyGoal: (goalKcal: number) => void;
}

export function ProfileView({
  profile,
  records,
  totalPlays,
  customSongs = [],
  history = [],
  sweat,
  onUpdateProfile,
  onUpdateDailyGoal,
}: ProfileViewProps) {
  const [nameInput, setNameInput] = useState(profile.name);
  const [savedToast, setSavedToast] = useState(false);

  const allSongs = [...customSongs, ...SONGS];
  const totalStars = Object.values(records).reduce((sum, r) => sum + Math.min(5, r.bestStars), 0);
  const maxPossibleStars = allSongs.length * 5;
  const bestOverall = Object.values(records).reduce((max, r) => Math.max(max, r.bestScore), 0);
  const goalPct = Math.min(100, Math.round((sweat.todayCalories / Math.max(1, sweat.dailyGoalKcal)) * 100));

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    onUpdateProfile({ name: trimmed });
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1800);
  };

  return (
    <div className="space-y-8 pb-24 md:pb-12">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F5F7FA]">
          Seu perfil
        </h1>
        <p className="text-sm text-[#94A3B8]">
          Personalize como você aparece nas salas e acompanhe seus recordes.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Identity Editor */}
        <section className="lg:col-span-5 rounded-2xl bg-[#121620] border border-white/10 p-6 space-y-6">
          <div className="flex items-center gap-4">
            <AvatarBadge color={profile.color} icon={profile.avatarIcon} size="lg" />
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-[#F5F7FA] truncate">
                {profile.name}
              </h2>
              <p className="text-xs text-[#94A3B8] tabular-nums">
                {totalPlays} {totalPlays === 1 ? 'partida' : 'partidas'} · {totalStars}/{maxPossibleStars} estrelas
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveName} className="space-y-3">
            <label htmlFor="profile-name" className="block text-xs font-medium text-[#CBD5E1]">
              Apelido nas salas
            </label>
            <div className="flex gap-2">
              <input
                id="profile-name"
                type="text"
                maxLength={18}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Ex: Bia, Lucas, Dani"
                className="min-h-[44px] flex-1 rounded-xl bg-[#0B0D12] border border-white/12 px-3.5 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#FF4D5A]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#FF4D5A] text-xs font-semibold text-[#0B0D12] hover:bg-[#FF636E] transition cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                {savedToast ? (
                  <>
                    <Check size={15} />
                    Salvo
                  </>
                ) : (
                  'Salvar'
                )}
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-[#CBD5E1]">Cor do avatar</span>
            <div className="flex flex-wrap gap-2.5">
              {AVATAR_COLORS.map((color) => {
                const selected = profile.color === color;
                return (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Escolher cor ${color}`}
                    onClick={() => onUpdateProfile({ color })}
                    className={`h-10 w-10 rounded-xl transition cursor-pointer ${
                      selected ? 'ring-2 ring-white ring-offset-2 ring-offset-[#121620] scale-105' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-[#CBD5E1]">Símbolo</span>
            <div className="grid grid-cols-4 gap-2">
              {AVATAR_ICONS.map((item) => {
                const selected = profile.avatarIcon === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onUpdateProfile({ avatarIcon: item.id as AvatarIconId })}
                    className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl border p-2 text-[11px] font-medium transition cursor-pointer ${
                      selected
                        ? 'bg-white/10 border-white/30 text-[#F5F7FA]'
                        : 'bg-[#0B0D12] border-white/8 text-[#94A3B8] hover:text-[#F5F7FA]'
                    }`}
                  >
                    <AvatarBadge color={selected ? profile.color : '#334155'} icon={item.id} size="sm" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Stats & Records */}
        <section className="lg:col-span-7 space-y-6">
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-[#121620] border border-white/10 p-5 space-y-1">
              <div className="text-xs text-[#94A3B8] flex items-center gap-1.5">
                <Trophy size={14} className="text-[#F5B700]" />
                Melhor pontuação
              </div>
              <div className="text-2xl font-bold font-mono text-[#F5F7FA] tabular-nums">
                {bestOverall.toLocaleString('pt-BR')}
              </div>
            </div>
            <div className="rounded-2xl bg-[#121620] border border-white/10 p-5 space-y-1">
              <div className="text-xs text-[#94A3B8] flex items-center gap-1.5">
                <Star size={14} className="text-[#F5B700]" />
                Estrelas totais
              </div>
              <div className="text-2xl font-bold font-mono text-[#F5F7FA] tabular-nums">
                {totalStars}/{maxPossibleStars}
              </div>
            </div>
            <div className="rounded-2xl bg-[#121620] border border-white/10 p-5 space-y-1">
              <div className="text-xs text-[#94A3B8]">Partidas dançadas</div>
              <div className="text-2xl font-bold font-mono text-[#F5F7FA] tabular-nums">
                {totalPlays}
              </div>
            </div>
          </div>

          {/* Sweat Daily Goal & Streak */}
          <div className="rounded-2xl bg-[#121620] border border-[#FB923C]/25 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F7FA]">
                <Flame size={16} className="text-[#FB923C]" />
                Modo Sweat · Meta diária
              </div>
              <div className="flex items-center gap-2 text-xs text-[#CBD5E1] tabular-nums">
                <span>Sequência: <strong className="text-[#FDE047]">{sweat.streakDays} {sweat.streakDays === 1 ? 'dia' : 'dias'}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Total: <strong>{sweat.totalCalories} kcal</strong></span>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-[#CBD5E1]">
                  Hoje: <strong className="text-[#FB923C]">{sweat.todayCalories} kcal</strong> / {sweat.dailyGoalKcal} kcal
                </span>
                <span className="font-mono font-semibold text-[#F5F7FA]">{goalPct}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#FB923C] transition-[width] duration-300"
                  style={{ width: `${goalPct}%` }}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {[100, 150, 250, 400].map((goal) => (
                <button
                  key={goal}
                  type="button"
                  onClick={() => onUpdateDailyGoal(goal)}
                  className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold tabular-nums cursor-pointer transition ${
                    sweat.dailyGoalKcal === goal
                      ? 'bg-[#FB923C]/20 border-[#FB923C]/60 text-[#FDBA74]'
                      : 'bg-[#0B0D12] border-white/10 text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {goal} kcal
                </button>
              ))}
            </div>
          </div>

          {/* Recent Match History */}
          {history.length > 0 && (
            <div className="rounded-2xl bg-[#121620] border border-white/10 overflow-hidden">
              <div className="px-5 py-4 border-b border-white/8 flex items-center gap-2">
                <History size={16} className="text-[#94A3B8]" />
                <h3 className="text-base font-semibold text-[#F5F7FA]">
                  Histórico recente
                </h3>
              </div>
              <div className="divide-y divide-white/8">
                {history.slice(0, 10).map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#F5F7FA] truncate">{entry.title}</div>
                      <div className="text-[11px] text-[#94A3B8] truncate tabular-nums">
                        {MATCH_MODE_LABEL[entry.mode]} · {entry.calories} kcal ·{' '}
                        {new Date(entry.playedAt).toLocaleDateString('pt-BR')}
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="font-mono text-sm font-semibold text-[#F5F7FA]">
                        {entry.score.toLocaleString('pt-BR')}
                      </div>
                      <div className="text-[10px] text-[#F5B700]">
                        {'★'.repeat(Math.min(5, entry.stars))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-[#121620] border border-white/10 overflow-hidden">
            <div className="px-5 py-4 border-b border-white/8">
              <h3 className="text-base font-semibold text-[#F5F7FA]">
                Recordes por música
              </h3>
            </div>
            <div className="divide-y divide-white/8">
              {(() => {
                const played = allSongs.filter((s) => (records[s.id]?.plays ?? 0) > 0)
                  .sort((a, b) => (records[b.id]?.bestScore ?? 0) - (records[a.id]?.bestScore ?? 0))
                  .slice(0, 20);
                if (played.length === 0) {
                  return (
                    <div className="px-5 py-8 text-center text-sm text-[#94A3B8]">
                      Seus recordes aparecerão aqui assim que você concluir sua primeira música.
                    </div>
                  );
                }
                return played.map((song) => {
                  const rec = records[song.id];
                  const stars = Math.min(5, rec?.bestStars ?? 0);
                  return (
                    <div key={song.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#F5F7FA] truncate">
                          {song.title}
                        </div>
                        <div className="text-xs text-[#94A3B8] truncate">
                          {song.artist} · {song.difficulty} · {song.bpm} BPM
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <div className="hidden sm:flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              size={13}
                              className={n <= stars ? 'text-[#F5B700] fill-[#F5B700]' : 'text-white/15'}
                            />
                          ))}
                        </div>
                        <span className="font-mono text-sm font-semibold text-[#F5F7FA] tabular-nums w-16 text-right">
                          {(rec?.bestScore ?? 0).toLocaleString('pt-BR')}
                        </span>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          <div className="rounded-2xl bg-[#121620] border border-white/10 p-5 flex items-start gap-3.5">
            <Smartphone size={20} className="text-[#FF4D5A] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#F5F7FA]">
                Dicas para melhor leitura da câmera
              </h3>
              <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
                Deixe o ambiente bem iluminado na sua frente (evite ficar contra a janela), apoie o celular na vertical e dê 2 passos para trás para mostrar tronco, braços e pernas.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
