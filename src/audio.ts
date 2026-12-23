/**
 * Web Audio API によるプロシージャル効果音エンジン（外部音声ファイル不要）
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  // ローラーダッシュ継続音ノード
  private rollerGain: GainNode | null = null;
  private rollerFilter: BiquadFilterNode | null = null;
  private rollerOsc: OscillatorNode | null = null;
  private rollerOscGain: GainNode | null = null;
  private rollerStarted = false;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.rollerStarted && this.ctx && this.noiseBuffer) {
      this.initRollerLoop(this.ctx);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.updateRoller(0);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private initRollerLoop(ctx: AudioContext): void {
    if (!this.noiseBuffer) return;
    this.rollerStarted = true;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 320;
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    // ローラーモーターのうなり音
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 95;
    const oscFilter = ctx.createBiquadFilter();
    oscFilter.type = 'lowpass';
    oscFilter.frequency.value = 280;
    const oscGain = ctx.createGain();
    oscGain.gain.value = 0;

    osc.connect(oscFilter);
    oscFilter.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start();

    this.rollerFilter = filter;
    this.rollerGain = gain;
    this.rollerOsc = osc;
    this.rollerOscGain = oscGain;
  }

  /** ローラーダッシュ継続音（intensity: 0..1） */
  public updateRoller(intensity: number): void {
    if (!this.ctx || !this.rollerGain || !this.rollerFilter || !this.rollerOsc || !this.rollerOscGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const v = this.muted ? 0 : Math.max(0, Math.min(1, intensity));
    this.rollerGain.gain.setTargetAtTime(v * 0.14, now, 0.05);
    this.rollerFilter.frequency.setTargetAtTime(240 + v * 520, now, 0.06);
    this.rollerOsc.frequency.setTargetAtTime(75 + v * 95, now, 0.06);
    this.rollerOscGain.gain.setTargetAtTime(v * 0.045, now, 0.05);
  }

  /** ヘビィマシンガン発射音 */
  public playMachineGun(isPlayer: boolean): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = isPlayer ? 0.18 : 0.1;

    // 低音パンチ
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = (isPlayer ? 155 : 130) * (0.94 + Math.random() * 0.12);
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.065);
    oscGain.gain.setValueAtTime(vol, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);

    // 乾いた発砲ノイズ
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isPlayer ? 1350 : 980;
    filter.Q.value = 0.9;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.85, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now, Math.random() * 1.2, 0.06);
  }

  /** リロード完了音（ガチャッ） */
  public playReloadDone(): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const click = (offset: number, freq: number) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.5, now + offset + 0.045);
      g.gain.setValueAtTime(0.09, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.05);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.055);
    };
    click(0, 520);
    click(0.08, 760);
  }

  /** ターンピック回避音（金属のガキンッ＋スパーク） */
  public playTurnPick(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 金属打撃（ガキンッ）
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.14);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);

    // 高周波スパーク擦れ音
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2400;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.2, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now, Math.random(), 0.2);
  }

  /** アームパンチ音（重打撃＋排莢カランカラン） */
  public playArmPunch(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 重低音インパクト
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.22);
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);

    // 炸薬＋金属破裂音
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.value = 1800;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now, Math.random(), 0.2);

    // 排莢の金属音（カラン、カラン）
    const clink = (delay: number, freq: number) => {
      const cOsc = ctx.createOscillator();
      const cGain = ctx.createGain();
      cOsc.type = 'sine';
      cOsc.frequency.setValueAtTime(freq, now + delay);
      cOsc.frequency.exponentialRampToValueAtTime(freq * 1.15, now + delay + 0.06);
      cGain.gain.setValueAtTime(0.07, now + delay);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.08);
      cOsc.connect(cGain);
      cGain.connect(ctx.destination);
      cOsc.start(now + delay);
      cOsc.stop(now + delay + 0.09);
    };
    clink(0.18, 2850);
    clink(0.3, 3300);
  }

  /** 肩ミサイル発射音 */
  public playMissileLaunch(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(700, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.22);
    bp.frequency.exponentialRampToValueAtTime(500, now + 0.45);
    bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now, Math.random(), 0.48);
  }

  /** 着弾・クリティカルヒット音 */
  public playHit(critical: boolean): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = critical ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(critical ? 1120 : 480, now);
    osc.frequency.exponentialRampToValueAtTime(critical ? 640 : 180, now + (critical ? 0.11 : 0.06));
    g.gain.setValueAtTime(critical ? 0.16 : 0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (critical ? 0.12 : 0.07));
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (critical ? 0.13 : 0.08));
  }

  /** 壁への着弾跳弾音 */
  public playRicochet(): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const startF = 1400 + Math.random() * 600;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.45, now + 0.06);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /** 爆発音（大：撃破・ドラム缶 / 中：ミサイル） */
  public playExplosion(big = true): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = big ? 0.85 : 0.42;

    // 低音ノイズ
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(big ? 1100 : 1400, now);
    lp.frequency.exponentialRampToValueAtTime(90, now + dur);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(big ? 0.45 : 0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now, Math.random() * 0.5, dur + 0.05);

    // サブベース衝撃
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(big ? 95 : 120, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + dur * 0.7);
    sg.gain.setValueAtTime(big ? 0.42 : 0.24, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.75);
    sub.connect(sg);
    sg.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + dur * 0.8);
  }

  /** プロローグ：タイプライターの微細なクリック音 */
  public playTypeTick(): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(680 + Math.random() * 140, now);
    g.gain.setValueAtTime(0.025, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  /** プロローグ：不穏なSF低音ドローン（約3.5秒） */
  public playPrologueDrone(): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(55, now);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(55.6, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(190, now);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.8);
    g.gain.setValueAtTime(0.1, now + 2.6);
    g.gain.exponentialRampToValueAtTime(0.001, now + 3.8);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 3.9);
    osc2.stop(now + 3.9);
  }

  /** プロローグ：カプセル遭遇時の重低音「ドクン…！」 */
  public playPrologueStinger(): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const pulse = (offset: number, freq: number, gainPeak: number, dur: number) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(28, now + offset + dur);
      g.gain.setValueAtTime(gainPeak, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.05);
    };

    pulse(0, 92, 0.36, 0.45);
    pulse(0.28, 72, 0.28, 0.65);

    // 不穏な高音シンセの余韻
    const eerie = ctx.createOscillator();
    const eg = ctx.createGain();
    eerie.type = 'sine';
    eerie.frequency.setValueAtTime(466.16, now + 0.05);
    eerie.frequency.linearRampToValueAtTime(440, now + 1.8);
    eg.gain.setValueAtTime(0.001, now);
    eg.gain.linearRampToValueAtTime(0.055, now + 0.25);
    eg.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
    eerie.connect(eg);
    eg.connect(ctx.destination);
    eerie.start(now);
    eerie.stop(now + 2.1);
  }

  /** プロローグ：重厚な装甲扉が開く油圧＆蒸気音 */
  public playDoorOpen(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 蒸気リリース音（プシューッ）
    const steam = ctx.createBufferSource();
    steam.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1800, now);
    hp.frequency.exponentialRampToValueAtTime(750, now + 0.9);
    hp.Q.value = 1.2;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.16, now + 0.08);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    steam.connect(hp);
    hp.connect(sg);
    sg.connect(ctx.destination);
    steam.start(now, Math.random() * 0.5, 1.05);

    // 重い金属スライド音（ゴゴゴ…）
    const rumble = ctx.createOscillator();
    const rg = ctx.createGain();
    rumble.type = 'sawtooth';
    rumble.frequency.setValueAtTime(62, now + 0.12);
    rumble.frequency.linearRampToValueAtTime(44, now + 1.45);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 140;
    rg.gain.setValueAtTime(0.001, now + 0.12);
    rg.gain.linearRampToValueAtTime(0.14, now + 0.35);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    rumble.connect(lp);
    lp.connect(rg);
    rg.connect(ctx.destination);
    rumble.start(now + 0.12);
    rumble.stop(now + 1.55);
  }
}
