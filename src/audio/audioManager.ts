import type { AudioSettings } from '../types/game';
import { DEFAULT_AUDIO_SETTINGS } from '../persistence/saveManager';

/**
 * Procedural Web Audio synthesizer for MICROVERSE: Living Worlds.
 * 100% zero external asset dependencies (zero 404 risk, instant offline mobile playback).
 * Structured with channel buses ready for future Wildling vocalizations and Homie settlement ambience.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceNodes: AudioNode[] = [];
  private ambienceRunning = false;
  private settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public applySettings(next: AudioSettings): void {
    this.settings = {
      muted: Boolean(next.muted),
      masterVolume: Math.min(1, Math.max(0, next.masterVolume)),
      ambienceVolume: Math.min(1, Math.max(0, next.ambienceVolume)),
      sfxVolume: Math.min(1, Math.max(0, next.sfxVolume)),
    };
    this.syncGains();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.ambienceGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.ambienceGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.syncGains();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Autoplay policies unlock on next user gesture
      });
    }

    return this.ctx;
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.ambienceGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const master = this.settings.muted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);
    this.ambienceGain.gain.setTargetAtTime(this.settings.ambienceVolume * 0.22, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume * 0.45, now, 0.04);
  }

  /**
   * Starts a gentle, warm planetary orbital harmonic drone using filtered sine/triangle partials.
   */
  public startOrbitalAmbience(): void {
    if (this.ambienceRunning) {
      this.ensureContext();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.ambienceGain) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.8;
    filter.connect(this.ambienceGain);

    // Warm D-major 9th suspended orbital chord (D2, A2, E3, F#3)
    const freqs = [73.42, 110.0, 164.81, 185.0];
    const nodes: AudioNode[] = [filter];

    freqs.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx < 2 ? 'sine' : 'triangle';
      osc.frequency.value = hz;
      gain.gain.value = idx === 0 ? 0.34 : idx === 1 ? 0.24 : 0.12;

      // Subtle slow breathing LFO on partial amplitude
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.06 + idx * 0.023;
      lfoGain.gain.value = gain.gain.value * 0.25;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);

      osc.connect(gain);
      gain.connect(filter);
      osc.start();
      lfo.start();
      nodes.push(osc, gain, lfo, lfoGain);
    });

    this.ambienceNodes = nodes;
    this.ambienceRunning = true;
  }

  public stopOrbitalAmbience(): void {
    for (const node of this.ambienceNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.ambienceNodes = [];
    this.ambienceRunning = false;
  }

  public playUiTap(pitchMultiplier = 1.0): void {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520 * pitchMultiplier, now);
    osc.frequency.exponentialRampToValueAtTime(380 * pitchMultiplier, now + 0.065);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playRegionSelect(): void {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const notes = [440, 659.25];
    notes.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  public playScanPulse(): void {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(740, now + 0.42);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600, now);
    filter.Q.value = 3.0;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.54);
  }

  public playDiscoveryChime(): void {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Radiant rising major-add9 arpeggio
    const notes = [392.0, 493.88, 587.33, 739.99, 880.0];
    notes.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + idx * 0.075;
      osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(hz, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22 - idx * 0.02, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);

      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  public dispose(): void {
    this.stopOrbitalAmbience();
    if (this.ctx) {
      void this.ctx.close().catch(() => {
        // Ignore close errors
      });
      this.ctx = null;
      this.masterGain = null;
      this.ambienceGain = null;
      this.sfxGain = null;
    }
  }
}

export const audioManager = new AudioManager();
