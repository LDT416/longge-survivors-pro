// Pro 版暗黑哥特巴洛克芯片音乐 + 爽感音效合成器

class SurvivorAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmTimer = null;
    this.step = 0;
    this.gemStreak = 0;
    this.gemResetAt = 0;
    this.lastHitAt = 0;
    this.mode = "normal"; // normal | boss | endless
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.stopBgm();
    else this.startBgm(this.mode);
    return this.muted;
  }

  tone(freq, dur, type = "square", vol = 0.06, slideTo = null, delay = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  noise(dur, vol = 0.07, cutoff = 1800, delay = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime + delay;
    const n = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(cutoff, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playGem() {
    const now = performance.now();
    if (now > this.gemResetAt) this.gemStreak = 0;
    this.gemStreak = Math.min(18, this.gemStreak + 1);
    this.gemResetAt = now + 450;
    const pitch = 520 * Math.pow(1.055, this.gemStreak);
    this.tone(pitch, 0.06, "triangle", 0.052, pitch * 1.25);
  }

  playHit() {
    const now = performance.now();
    if (now - this.lastHitAt < 40) return;
    this.lastHitAt = now;
    this.noise(0.04, 0.05, 1900);
    this.tone(180 + Math.random() * 60, 0.04, "square", 0.036, 85);
  }

  playSlash() {
    this.noise(0.08, 0.055, 2800);
    this.tone(320, 0.085, "sawtooth", 0.038, 120);
  }

  playThunder() {
    this.noise(0.22, 0.11, 1200);
    this.tone(240, 0.2, "sawtooth", 0.075, 55);
  }

  playDash() {
    this.noise(0.11, 0.07, 2200);
    this.tone(280, 0.1, "triangle", 0.05, 520);
  }

  playBlock() {
    this.tone(420, 0.08, "square", 0.05, 220);
  }

  playBackstab() {
    this.tone(860, 0.07, "sawtooth", 0.05, 240);
  }

  playHurt() {
    this.noise(0.14, 0.12, 900);
    this.tone(180, 0.16, "sawtooth", 0.085, 68);
  }

  playLevelUp() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, 0.18, "square", 0.065, null, i * 0.06)
    );
  }

  playChestOpen(isEvolution = false) {
    const notes = isEvolution
      ? [392, 493.88, 587.33, 783.99, 987.77, 1174.66, 1567.98]
      : [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((f, i) => this.tone(f, 0.24, "triangle", 0.09, null, i * 0.07));
  }

  playBossWarn() {
    this.tone(146.8, 0.35, "sawtooth", 0.1, 110);
    this.tone(146.8, 0.35, "sawtooth", 0.1, 98, 0.4);
    this.noise(0.35, 0.09, 700, 0.05);
  }

  playSiren() {
    this.tone(680, 0.35, "sawtooth", 0.06, 980, 0);
    this.tone(980, 0.35, "sawtooth", 0.06, 680, 0.35);
    this.tone(680, 0.35, "sawtooth", 0.06, 980, 0.7);
  }

  playNpc() {
    [440, 554, 659].forEach((f, i) => this.tone(f, 0.12, "triangle", 0.06, null, i * 0.06));
  }

  playMagnet() {
    this.tone(420, 0.32, "sine", 0.08, 1260);
    this.tone(620, 0.28, "triangle", 0.07, 1580, 0.06);
  }

  playBomb() {
    this.noise(0.45, 0.17, 900);
    this.tone(150, 0.42, "sawtooth", 0.12, 38);
  }

  playDeath() {
    this.stopBgm();
    this.tone(130, 0.85, "sawtooth", 0.11, 55);
    this.tone(196, 0.8, "triangle", 0.08, 82, 0.18);
  }

  startBgm(mode = "normal") {
    this.mode = mode;
    this.stopBgm();
    if (this.muted) return;
    this.unlock();
    this.step = 0;

    const leadNormal = [330, 392, 494, 392, 349, 440, 523, 440, 330, 392, 494, 587, 523, 494, 440, 392];
    const leadBoss = [440, 523, 659, 523, 587, 659, 698, 659, 440, 523, 659, 784, 698, 659, 587, 523];
    const leadEndless = [494, 587, 740, 587, 659, 740, 784, 740, 587, 698, 880, 784, 740, 659, 587, 523];

    const lead = mode === "endless" ? leadEndless : mode === "boss" ? leadBoss : leadNormal;
    const bass = [110, 110, 165, 110, 116.5, 116.5, 174.6, 116.5, 98, 98, 146.8, 98, 82.4, 82.4, 123.5, 98];
    const intervalMs = mode === "endless" ? 105 : mode === "boss" ? 118 : 138;

    this.bgmTimer = setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const i = this.step % lead.length;
      this.tone(lead[i], 0.1, mode === "normal" ? "square" : "sawtooth", 0.023);
      this.tone(bass[i], 0.12, "triangle", 0.036);
      if (i % 4 === 0) this.noise(0.03, 0.026, 850);
      this.step++;
    }, intervalMs);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const sound = new SurvivorAudio();
