import { Judgment, Song } from '../types/game';

const STYLE_PATTERNS: Record<
  Song['musicStyle'],
  { bass: number[]; melody: number[]; chord: number[]; kickPattern: number[]; snarePattern: number[] }
> = {
  tropical: {
    bass: [130.81, 0, 130.81, 164.81, 146.83, 0, 196.0, 0],
    melody: [523.25, 0, 659.25, 587.33, 523.25, 0, 783.99, 659.25],
    chord: [261.63, 329.63, 392.0],
    kickPattern: [1, 0, 0, 1, 1, 0, 1, 0],
    snarePattern: [0, 0, 1, 0, 0, 0, 1, 0],
  },
  funk: {
    bass: [98.0, 98.0, 0, 110.0, 82.41, 0, 98.0, 123.47],
    melody: [392.0, 0, 493.88, 0, 440.0, 392.0, 0, 587.33],
    chord: [196.0, 246.94, 293.66],
    kickPattern: [1, 0, 0, 1, 0, 1, 0, 0],
    snarePattern: [0, 0, 1, 0, 0, 0, 1, 1],
  },
  disco: {
    bass: [110.0, 220.0, 130.81, 261.63, 146.83, 293.66, 164.81, 196.0],
    melody: [440.0, 523.25, 659.25, 587.33, 523.25, 659.25, 783.99, 659.25],
    chord: [220.0, 261.63, 329.63],
    kickPattern: [1, 0, 1, 0, 1, 0, 1, 0],
    snarePattern: [0, 0, 1, 0, 0, 0, 1, 0],
  },
  hiphop: {
    bass: [73.42, 0, 0, 73.42, 87.31, 0, 98.0, 0],
    melody: [293.66, 0, 349.23, 0, 392.0, 349.23, 0, 261.63],
    chord: [146.83, 220.0, 261.63],
    kickPattern: [1, 0, 0, 0, 1, 0, 0, 1],
    snarePattern: [0, 0, 1, 0, 0, 0, 1, 0],
  },
  samba: {
    bass: [146.83, 0, 110.0, 146.83, 164.81, 0, 123.47, 164.81],
    melody: [587.33, 659.25, 587.33, 493.88, 523.25, 587.33, 659.25, 783.99],
    chord: [293.66, 369.99, 440.0],
    kickPattern: [1, 0, 1, 1, 1, 0, 1, 0],
    snarePattern: [0, 1, 0, 1, 0, 1, 1, 0],
  },
  synth: {
    bass: [110.0, 110.0, 130.81, 130.81, 146.83, 146.83, 98.0, 98.0],
    melody: [440.0, 659.25, 523.25, 783.99, 587.33, 880.0, 659.25, 523.25],
    chord: [220.0, 261.63, 329.63],
    kickPattern: [1, 0, 1, 0, 1, 0, 1, 0],
    snarePattern: [0, 0, 1, 0, 0, 0, 1, 0],
  },
};

export class DanceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timerId: number | null = null;
  private currentStep = 0;
  private isPlaying = false;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.45;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public startSong(song: Song): void {
    this.stop();
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    this.isPlaying = true;
    this.currentStep = 0;
    const pattern = STYLE_PATTERNS[song.musicStyle];
    const stepMs = (60 / song.bpm / 2) * 1000; // eighth-note pulse

    const tick = () => {
      if (!this.isPlaying || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const stepIdx = this.currentStep % 8;
      const bar = Math.floor(this.currentStep / 8);

      if (pattern.kickPattern[stepIdx]) {
        this.playKick(now);
      }
      if (pattern.snarePattern[stepIdx]) {
        this.playClap(now);
      }
      this.playHat(now, stepIdx % 2 === 1 ? 0.08 : 0.04);

      const bassFreq = pattern.bass[stepIdx];
      if (bassFreq > 0) {
        const transposition = bar % 4 === 2 ? 1.122 : bar % 4 === 3 ? 0.891 : 1;
        this.playBass(now, bassFreq * transposition, stepMs / 1000);
      }

      if (stepIdx === 0 && bar % 2 === 0) {
        const transposition = bar % 4 === 2 ? 1.122 : 1;
        pattern.chord.forEach((f) => this.playPad(now, f * transposition, (stepMs / 1000) * 6));
      }

      const melFreq = pattern.melody[stepIdx];
      if (melFreq > 0 && bar >= 1) {
        const transposition = bar % 4 === 2 ? 1.122 : bar % 4 === 3 ? 0.891 : 1;
        this.playSynthLead(now, melFreq * transposition, (stepMs / 1000) * 0.8);
      }

      this.currentStep++;
    };

    tick();
    this.timerId = window.setInterval(tick, stepMs);
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  public playCountdownBeep(isFinal = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isFinal ? 880 : 523.25, now);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isFinal ? 0.36 : 0.16));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isFinal ? 0.38 : 0.18));
  }

  public playJudgment(judgment: Judgment): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;

    if (judgment === 'PERFECT') {
      [587.33, 880, 1174.66].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.04);
        gain.gain.setValueAtTime(0.14, now + i * 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.25);
        osc.connect(gain);
        gain.connect(this.masterGain!);
        osc.start(now + i * 0.04);
        osc.stop(now + i * 0.04 + 0.28);
      });
    } else if (judgment === 'SUPER') {
      [523.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.035);
        gain.gain.setValueAtTime(0.12, now + i * 0.035);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.035 + 0.2);
        osc.connect(gain);
        gain.connect(this.masterGain!);
        osc.start(now + i * 0.035);
        osc.stop(now + i * 0.035 + 0.22);
      });
    } else if (judgment === 'GOOD') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.16);
    }
  }

  public playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.2, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.55);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.58);
    });
  }

  private playKick(time: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
    gain.gain.setValueAtTime(0.55, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.17);
  }

  private playClap(time: number): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 0.08;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(time);
  }

  private playHat(time: number, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 0.03;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.2));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.035);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(time);
  }

  private playBass(time: number, freq: number, dur: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);
    gain.gain.setValueAtTime(0.22, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur * 0.9);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + dur);
  }

  private playPad(time: number, freq: number, dur: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.045, time + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  }

  private playSynthLead(time: number, freq: number, dur: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, time);
    gain.gain.setValueAtTime(0.11, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
