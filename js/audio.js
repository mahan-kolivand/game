const MUTE_STORAGE_KEY = 'pepsi_runner_ps1_muted';

/**
 * Procedural Web Audio API sound effects and upbeat retro synth soundtrack.
 */
export class SoundManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.noiseBuffer = null;

    this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
    this.musicPlaying = false;
    this.musicTimer = null;
    this.nextNoteTime = 0;
    this.stepIndex = 0;

    // 146 BPM 16th-note arcade funk/rock loop (32 steps = 2 bars)
    this.tempo = 146;
    this.bassPattern = [
      45, 0, 45, 48, 0, 45, 50, 0, 52, 0, 50, 48, 45, 0, 43, 0,
      45, 0, 45, 48, 0, 52, 55, 0, 57, 0, 55, 52, 50, 0, 48, 43
    ];
    this.leadPattern = [
      69, 0, 72, 0, 74, 76, 0, 72, 69, 0, 0, 67, 69, 0, 72, 0,
      76, 0, 79, 0, 76, 74, 72, 0, 74, 0, 72, 69, 67, 0, 64, 0
    ];
  }

  /**
   * Lazily initializes or resumes the AudioContext on user gesture.
   */
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();

      this.sfxGain.gain.value = 0.72;
      this.musicGain.gain.value = 0.24;

      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.masterGain.gain.value = this.muted ? 0 : 0.85;
      this.noiseBuffer = this._createNoiseBuffer();
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _createNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.0;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    localStorage.setItem(MUTE_STORAGE_KEY, String(this.muted));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : 0.85,
        this.ctx.currentTime,
        0.02
      );
    }
    return this.muted;
  }

  toggleMute() {
    this.unlock();
    return this.setMuted(!this.muted);
  }

  isMuted() {
    return this.muted;
  }

  _midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  playFootstep(pitchOffset = 0) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520 + pitchOffset * 80, now);
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    src.start(now);
    src.stop(now + 0.06);
  }

  playLaneSwitch() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.065);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playJump() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Rising synth sweep
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.16);

    oscGain.gain.setValueAtTime(0.16, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.19);

    // Airy whoosh
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(700, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + 0.15);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.14, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.18);
  }

  playSlide() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.24);
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.27);
  }

  playCanCollect(combo = 1) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const pitchBoost = Math.min(combo - 1, 10) * 45;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';

    osc1.frequency.setValueAtTime(780 + pitchBoost, now);
    osc1.frequency.setValueAtTime(1040 + pitchBoost, now + 0.055);

    osc2.frequency.setValueAtTime(1560 + pitchBoost * 1.5, now);
    osc2.frequency.setValueAtTime(2080 + pitchBoost * 1.5, now + 0.055);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.sfxGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.2);
    osc2.stop(now + 0.2);
  }

  playSpeedUp() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  playCrash() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Low thump
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.42);

    oscGain.gain.setValueAtTime(0.45, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.46);

    // Metallic crunch burst
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.36);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.42, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.4);
  }

  startMusic() {
    this.unlock();
    if (!this.ctx || this.musicPlaying) return;

    this.musicPlaying = true;
    this.stepIndex = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.musicTimer = window.setInterval(() => this._scheduleMusic(), 30);
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  _scheduleMusic() {
    if (!this.musicPlaying || !this.ctx) return;

    const secondsPer16th = 60 / this.tempo / 4;
    const lookahead = 0.12;

    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      this._triggerMusicStep(this.stepIndex, this.nextNoteTime, secondsPer16th);
      this.nextNoteTime += secondsPer16th;
      this.stepIndex = (this.stepIndex + 1) % 32;
    }
  }

  _triggerMusicStep(step, time, dur) {
    if (this.muted) return;

    // Kick on 0, 4, 8, 12, ... (four-on-the-floor arcade drive)
    if (step % 4 === 0) {
      const kick = this.ctx.createOscillator();
      const kGain = this.ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(145, time);
      kick.frequency.exponentialRampToValueAtTime(42, time + 0.09);
      kGain.gain.setValueAtTime(0.45, time);
      kGain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
      kick.connect(kGain);
      kGain.connect(this.musicGain);
      kick.start(time);
      kick.stop(time + 0.12);
    }

    // Snare on backbeats 4, 12, 20, 28
    if (step % 8 === 4) {
      const snare = this.ctx.createBufferSource();
      snare.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(950, time);
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.22, time);
      sGain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
      snare.connect(filter);
      filter.connect(sGain);
      sGain.connect(this.musicGain);
      snare.start(time);
      snare.stop(time + 0.11);
    }

    // Off-beat crisp hi-hat
    if (step % 2 === 1) {
      const hat = this.ctx.createBufferSource();
      hat.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(5500, time);
      const hGain = this.ctx.createGain();
      hGain.gain.setValueAtTime(0.08, time);
      hGain.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
      hat.connect(filter);
      filter.connect(hGain);
      hGain.connect(this.musicGain);
      hat.start(time);
      hat.stop(time + 0.04);
    }

    // Slap bass synth
    const bassMidi = this.bassPattern[step];
    if (bassMidi > 0) {
      const bass = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const bGain = this.ctx.createGain();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(this._midiToFreq(bassMidi), time);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(920, time);
      filter.frequency.exponentialRampToValueAtTime(280, time + dur * 1.4);
      bGain.gain.setValueAtTime(0.28, time);
      bGain.gain.exponentialRampToValueAtTime(0.001, time + dur * 1.5);
      bass.connect(filter);
      filter.connect(bGain);
      bGain.connect(this.musicGain);
      bass.start(time);
      bass.stop(time + dur * 1.6);
    }

    // Upbeat brassy synth lead
    const leadMidi = this.leadPattern[step];
    if (leadMidi > 0) {
      const lead = this.ctx.createOscillator();
      const lGain = this.ctx.createGain();
      lead.type = 'square';
      lead.frequency.setValueAtTime(this._midiToFreq(leadMidi), time);
      lGain.gain.setValueAtTime(0.11, time);
      lGain.gain.exponentialRampToValueAtTime(0.001, time + dur * 1.7);
      lead.connect(lGain);
      lGain.connect(this.musicGain);
      lead.start(time);
      lead.stop(time + dur * 1.8);
    }
  }
}
