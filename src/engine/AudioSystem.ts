/**
 * SOLARIS BAY — Procedural Web Audio Synthesizer & Live 4-Station Radio Engine
 * Zero external audio assets required; generates responsive engine pitch, tire screech,
 * police sirens, combat SFX, footsteps, ocean surf, UI feedback, and 3 original music stations!
 */

const RADIO_STATIONS = [
  'SOLARIS FM • Synthwave',
  'COSTA LOUNGE • Bossa Lo-Fi',
  'TURBO PULSE • Drift Electro',
  'RADIO OFF',
];

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain!: GainNode;
  private sfxGain!: GainNode;
  private radioGain!: GainNode;

  // Continuous vehicle engine nodes
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Police siren nodes
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  // Screech noise buffer
  private noiseBuffer: AudioBuffer | null = null;

  // Radio sequencer state
  public stationIndex = 0;
  private radioStep = 0;
  private radioTimer = 0;
  private inVehicle = false;

  public masterVolume = 0.7;
  public sfxVolume = 0.8;
  public radioVolume = 0.55;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.masterVolume;
    this.masterGain.connect(this.ctx.destination);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume;
    this.sfxGain.connect(this.masterGain);

    this.radioGain = this.ctx.createGain();
    this.radioGain.gain.value = this.radioVolume;
    this.radioGain.connect(this.masterGain);

    // Pre-generate 2s white noise buffer for crashes, gunshots, tire screech, rain
    const sr = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Continuous Vehicle Engine synth (muted until driving)
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 60;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 120;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);
    this.engineOsc1.start();
    this.engineOsc2.start();

    // Police Siren oscillator
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenOsc.frequency.value = 640;
    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(this.sirenGain);
    this.sirenGain.connect(this.sfxGain);
    this.sirenOsc.start();
  }

  public setVolumes(master: number, sfx: number, radio: number): void {
    this.masterVolume = master;
    this.sfxVolume = sfx;
    this.radioVolume = radio;
    if (this.masterGain) this.masterGain.gain.value = master;
    if (this.sfxGain) this.sfxGain.gain.value = sfx;
    if (this.radioGain) this.radioGain.gain.value = radio;
  }

  public cycleRadio(): string {
    this.stationIndex = (this.stationIndex + 1) % RADIO_STATIONS.length;
    this.playUIClick();
    return this.getRadioStationName();
  }

  public getRadioStationName(): string {
    return RADIO_STATIONS[this.stationIndex];
  }

  public updateContinuous(
    dt: number,
    elapsed: number,
    inVehicle: boolean,
    speedRatio: number,
    basePitch: number,
    throttle: boolean,
    nitrous: boolean,
    nearestPoliceDist: number,
    wantedStars: number
  ): void {
    this.inVehicle = inVehicle;
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) return;

    const now = this.ctx.currentTime;
    if (inVehicle) {
      const targetFreq = basePitch * (0.85 + speedRatio * 2.15 + (nitrous ? 0.55 : 0));
      const targetVol = 0.08 + speedRatio * 0.09 + (throttle ? 0.04 : 0) + (nitrous ? 0.04 : 0);
      this.engineOsc1.frequency.setTargetAtTime(targetFreq, now, 0.06);
      this.engineOsc2.frequency.setTargetAtTime(targetFreq * 1.99, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(220 + speedRatio * 980 + (nitrous ? 800 : 0), now, 0.07);
      this.engineGain.gain.setTargetAtTime(targetVol, now, 0.08);
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.12);
    }

    // Police Siren Wail (distance-attenuated)
    if (this.sirenGain && this.sirenOsc) {
      if (wantedStars > 0 && nearestPoliceDist < 110) {
        const proximity = Math.max(0, 1 - nearestPoliceDist / 110);
        const wail = 610 + Math.sin(elapsed * 5.2) * 230;
        this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.04);
        this.sirenGain.gain.setTargetAtTime(proximity * 0.085, now, 0.08);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.12);
      }
    }

    // Live Procedural Car Radio Step Sequencer!
    if (inVehicle && this.stationIndex < 3) {
      const stepDur = this.stationIndex === 0 ? 0.165 : this.stationIndex === 1 ? 0.24 : 0.135;
      this.radioTimer += dt;
      if (this.radioTimer >= stepDur) {
        this.radioTimer -= stepDur;
        this.triggerRadioStep(this.stationIndex, this.radioStep++);
      }
    }
  }

  private triggerRadioStep(station: number, step: number): void {
    if (!this.ctx || !this.radioGain) return;
    const now = this.ctx.currentTime;
    const s = step % 16;

    if (station === 0) {
      // SOLARIS FM — Warm Sunset Synthwave (A minor / F / C / G progression)
      const bassRoots = [55, 55, 55, 55, 43.65, 43.65, 43.65, 43.65, 65.41, 65.41, 65.41, 65.41, 49, 49, 49, 49];
      const bar = Math.floor(step / 16) % 4;
      const root = bassRoots[bar * 4];
      this.playTone(root, 'sawtooth', 0.14, 0.11, 340, this.radioGain);
      const arpNotes = [root * 4, root * 5, root * 6, root * 8];
      if (s % 2 === 0) {
        this.playTone(arpNotes[(s / 2) % 4], 'triangle', 0.13, 0.06, 1800, this.radioGain);
      }
      if (s % 4 === 0) this.playKick(0.14, this.radioGain);
      if (s === 4 || s === 12) this.playSnare(0.08, this.radioGain);
    } else if (station === 1) {
      // COSTA LOUNGE — Bossa-Nova / Coastal Rhodes
      const chords = [
        [220, 261.6, 329.6, 392],
        [174.6, 220, 261.6, 329.6],
        [196, 246.9, 293.7, 349.2],
        [261.6, 329.6, 392, 493.9],
      ];
      const bar = Math.floor(step / 8) % 4;
      if (s === 0 || s === 3 || s === 6 || s === 10 || s === 13) {
        for (const f of chords[bar]) {
          this.playTone(f, 'sine', 0.32, 0.032, 1200, this.radioGain);
        }
      }
      if (s % 4 === 0 || s === 14) this.playKick(0.09, this.radioGain);
    } else if (station === 2) {
      // TURBO PULSE — Drift Electro
      const bassSeq = [55, 0, 55, 65.4, 55, 0, 82.4, 73.4];
      const note = bassSeq[s % 8];
      if (note > 0) this.playTone(note, 'sawtooth', 0.11, 0.12, 650, this.radioGain);
      if (s % 4 === 0) this.playKick(0.16, this.radioGain);
      if (s % 4 === 2) this.playSnare(0.07, this.radioGain);
    }
    void now;
  }

  private playTone(
    freq: number,
    type: OscillatorType,
    dur: number,
    vol: number,
    cutoff: number,
    dest: AudioNode
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(cutoff, now);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(filt);
    filt.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private playKick(vol: number, dest: AudioNode): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.11);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private playSnare(vol: number, dest: AudioNode): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.value = 1400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(filt);
    filt.connect(g);
    g.connect(dest);
    src.start(now);
    src.stop(now + 0.1);
  }

  public playCollision(intensity: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const clamped = Math.min(1, Math.max(0.15, intensity));
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 420 + clamped * 600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(clamped * 0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.27);
  }

  public playTireScreech(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1850;
    filt.Q.value = 7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.15);
  }

  public playGunshot(heavy = false): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = heavy ? 850 : 1250;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.28 : 0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.16 : 0.11));
    src.connect(filt);
    filt.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.18);
    this.playKick(heavy ? 0.22 : 0.14, this.sfxGain);
  }

  public playPunch(): void {
    if (!this.ctx) return;
    this.playTone(170, 'triangle', 0.09, 0.18, 400, this.sfxGain);
  }

  public playFootstep(): void {
    if (!this.ctx) return;
    this.playTone(95 + Math.random() * 25, 'sine', 0.05, 0.055, 220, this.sfxGain);
  }

  public playDoor(): void {
    if (!this.ctx) return;
    this.playTone(130, 'triangle', 0.12, 0.16, 480, this.sfxGain);
  }

  public playHorn(): void {
    if (!this.ctx) return;
    this.playTone(392, 'sawtooth', 0.26, 0.09, 1100, this.sfxGain);
    this.playTone(494, 'sawtooth', 0.26, 0.09, 1100, this.sfxGain);
  }

  public playExplosion(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(600, now);
    filt.frequency.exponentialRampToValueAtTime(80, now + 0.85);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.95);
  }

  public playCashChime(): void {
    if (!this.ctx) return;
    this.playTone(880, 'sine', 0.14, 0.14, 3000, this.sfxGain);
    setTimeout(() => this.playTone(1318.5, 'sine', 0.22, 0.14, 3000, this.sfxGain), 85);
  }

  public playMissionFanfare(): void {
    if (!this.ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, 'triangle', 0.28, 0.15, 2600, this.sfxGain), i * 110);
    });
  }

  public playWantedAlert(): void {
    if (!this.ctx) return;
    this.playTone(720, 'square', 0.12, 0.08, 1800, this.sfxGain);
    setTimeout(() => this.playTone(960, 'square', 0.16, 0.08, 1800, this.sfxGain), 120);
  }

  public playUIClick(): void {
    if (!this.ctx) return;
    this.playTone(620, 'sine', 0.05, 0.09, 2000, this.sfxGain);
  }
}
