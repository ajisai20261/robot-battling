import { SoundEngine } from './audio';

interface Bubble {
  x: number;
  y: number;
  r: number;
  speed: number;
}

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

interface PrologueStep {
  scene: 'space' | 'corridor' | 'capsule';
  text: string;
  duration: number;
}

const STEPS: PrologueStep[] = [
  {
    scene: 'space',
    text: '100年戦争末期。\n味方であるメルキア軍の小惑星「インム」を襲えと言われた作戦の中で――',
    duration: 4.8,
  },
  {
    scene: 'corridor',
    text: '私は見た。',
    duration: 2.4,
  },
  {
    scene: 'capsule',
    text: '……培養カプセルの向こうから、\n「それ」は静かにこちらを見つめていた。',
    duration: 99,
  },
];

/**
 * 装甲騎兵ボトムズ第1話オマージュのプロローグ演出
 * public/sprites/prologue_capsule.png があればカプセル内に自動表示し、
 * 未配置時は80年代劇画調の培養カプセル演出をCanvasで描画する。
 */
export class ProloguePlayer {
  private readonly overlayEl: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly textEl: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly sound: SoundEngine;

  private active = false;
  private stepIndex = 0;
  private stepElapsed = 0;
  private shownChars = 0;
  private lastTickTime = 0;
  private rafId = 0;
  private onComplete: (() => void) | null = null;

  private customCapsuleImg: HTMLImageElement | null = null;
  private readonly bubbles: Bubble[] = [];
  private readonly stars: Star[] = [];

  constructor(
    overlayEl: HTMLElement,
    canvas: HTMLCanvasElement,
    textEl: HTMLElement,
    promptEl: HTMLElement,
    sound: SoundEngine
  ) {
    this.overlayEl = overlayEl;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.textEl = textEl;
    this.promptEl = promptEl;
    this.sound = sound;

    for (let i = 0; i < 42; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        r: 0.6 + Math.random() * 1.5,
        alpha: 0.35 + Math.random() * 0.65,
      });
    }
    for (let i = 0; i < 28; i++) {
      this.bubbles.push({
        x: 0.3 + Math.random() * 0.4,
        y: Math.random(),
        r: 2 + Math.random() * 5,
        speed: 0.08 + Math.random() * 0.14,
      });
    }

    // 完成スチル画像があれば自動読み込み
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth > 0) this.customCapsuleImg = img;
    };
    img.src = './sprites/prologue_still.jpg';
  }

  public start(onComplete: () => void): void {
    this.onComplete = onComplete;
    this.active = true;
    this.stepIndex = 0;
    this.stepElapsed = 0;
    this.shownChars = 0;
    this.textEl.textContent = '';
    this.promptEl.textContent = 'TAP / CLICK TO NEXT';
    this.overlayEl.classList.remove('hidden');

    this.resizeCanvas();
    this.sound.unlock();
    this.sound.playPrologueDrone();

    this.lastTickTime = performance.now();
    this.loop(this.lastTickTime);
  }

  public advanceOrFinish(): void {
    if (!this.active) return;
    const step = STEPS[this.stepIndex];
    if (this.shownChars < step.text.length) {
      // タイプライター途中なら全文即表示
      this.shownChars = step.text.length;
      this.textEl.textContent = step.text;
      return;
    }
    if (this.stepIndex < STEPS.length - 1) {
      this.goToStep(this.stepIndex + 1);
    } else {
      this.finish();
    }
  }

  public skip(): void {
    if (!this.active) return;
    this.finish();
  }

  private goToStep(next: number): void {
    this.stepIndex = next;
    this.stepElapsed = 0;
    this.shownChars = 0;
    this.textEl.textContent = '';
    const step = STEPS[this.stepIndex];
    if (step.scene === 'capsule') {
      this.sound.playPrologueStinger();
      this.promptEl.textContent = 'TAP / CLICK TO START BATTLE';
    } else {
      this.promptEl.textContent = 'TAP / CLICK TO NEXT';
    }
  }

  private finish(): void {
    this.active = false;
    cancelAnimationFrame(this.rafId);
    this.overlayEl.classList.add('hidden');
    const cb = this.onComplete;
    this.onComplete = null;
    if (cb) cb();
  }

  private resizeCanvas(): void {
    const w = this.overlayEl.clientWidth || 360;
    const h = this.overlayEl.clientHeight || 640;
    this.canvas.width = w;
    this.canvas.height = h;
  }

  private loop = (now: number): void => {
    if (!this.active) return;
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.lastTickTime) / 1000);
    this.lastTickTime = now;
    this.stepElapsed += dt;

    const step = STEPS[this.stepIndex];
    // タイプライター進行（1秒あたり18文字）
    const targetChars = Math.min(step.text.length, Math.floor(this.stepElapsed * 18));
    if (targetChars > this.shownChars) {
      this.shownChars = targetChars;
      this.textEl.textContent = step.text.slice(0, this.shownChars);
      if (step.text[this.shownChars - 1] !== '\n') {
        this.sound.playTypeTick();
      }
    }

    // 自動進行（最後のカプセルカットはプレイヤーのタップ待ち）
    if (this.stepIndex < STEPS.length - 1 && this.stepElapsed >= step.duration) {
      this.goToStep(this.stepIndex + 1);
    }

    this.draw(dt);
  };

  private draw(dt: number): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const step = STEPS[this.stepIndex];

    ctx.fillStyle = '#060708';
    ctx.fillRect(0, 0, w, h);

    if (step.scene === 'space') {
      this.drawSpaceScene(ctx, w, h, this.stepElapsed);
    } else if (step.scene === 'corridor') {
      this.drawCorridorScene(ctx, w, h, this.stepElapsed);
    } else {
      this.drawCapsuleScene(ctx, w, h, this.stepElapsed, dt);
    }

    // 80年代アニメ風フィルムグレイン＆ビネット
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.18, w * 0.5, h * 0.5, h * 0.65);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  private drawSpaceScene(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void {
    // 星空
    for (const s of this.stars) {
      const twinkle = 0.7 + 0.3 * Math.sin(t * 2.5 + s.x * 20);
      ctx.fillStyle = `rgba(220, 232, 245, ${s.alpha * twinkle})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h * 0.78, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 小惑星「インム」の無骨な軍事要塞シルエット
    const cx = w * 0.52;
    const cy = h * 0.36;
    const scale = 1 + t * 0.025;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    ctx.fillStyle = '#242322';
    ctx.beginPath();
    ctx.moveTo(-78, -22);
    ctx.lineTo(-42, -62);
    ctx.lineTo(24, -56);
    ctx.lineTo(74, -18);
    ctx.lineTo(66, 38);
    ctx.lineTo(14, 58);
    ctx.lineTo(-54, 46);
    ctx.lineTo(-82, 12);
    ctx.closePath();
    ctx.fill();

    // 要塞のクレーター＆人工構造物の影
    ctx.fillStyle = '#151514';
    ctx.beginPath();
    ctx.arc(-22, -8, 22, 0, Math.PI * 2);
    ctx.arc(28, 14, 15, 0, Math.PI * 2);
    ctx.fill();

    // 基地の赤い閃光（砲撃・爆発の遠景）
    const flash = Math.max(0, Math.sin(t * 6.5));
    if (flash > 0.35) {
      ctx.fillStyle = `rgba(255, 110, 48, ${(flash - 0.35) * 1.1})`;
      ctx.beginPath();
      ctx.arc(16, -20, 8 + flash * 10, 0, Math.PI * 2);
      ctx.fill();
    }

    // 基地ラベル
    ctx.fillStyle = 'rgba(244, 185, 66, 0.75)';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('ASTEROID BASE: INMU', -60, 78);
    ctx.restore();
  }

  private drawCorridorScene(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void {
    // 暗室に点滅する赤い非常灯
    const pulse = 0.35 + 0.65 * Math.abs(Math.sin(t * 3.8));
    const redGlow = ctx.createRadialGradient(w * 0.5, h * 0.38, 10, w * 0.5, h * 0.38, w * 0.65);
    redGlow.addColorStop(0, `rgba(185, 28, 28, ${0.42 * pulse})`);
    redGlow.addColorStop(1, 'rgba(5, 6, 8, 0)');
    ctx.fillStyle = redGlow;
    ctx.fillRect(0, 0, w, h);

    // 奥にぼんやりと浮かぶ培養カプセルのシルエット
    const capW = w * 0.42;
    const capH = h * 0.44;
    const capX = (w - capW) * 0.5;
    const capY = h * 0.17;
    const reveal = Math.min(1, t / 1.8);

    ctx.fillStyle = `rgba(38, 130, 145, ${0.22 * reveal})`;
    ctx.fillRect(capX, capY, capW, capH);
    ctx.strokeStyle = `rgba(110, 210, 225, ${0.45 * reveal})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(capX, capY, capW, capH);
  }

  private drawCapsuleScene(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    dt: number
  ): void {
    if (this.customCapsuleImg) {
      this.drawStillCapsuleScene(ctx, w, h, t, this.customCapsuleImg);
      return;
    }

    // じわっと寄るカメラズーム演出
    const zoom = 1 + Math.min(0.14, t * 0.045);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.41);
    ctx.scale(zoom, zoom);
    ctx.translate(-w * 0.5, -h * 0.41);

    const capW = w * 0.62;
    const capH = h * 0.54;
    const capX = (w - capW) * 0.5;
    const capY = h * 0.13;

    // カプセルの青緑バックライト（ボトムズ素体カプセル風）
    const glow = ctx.createRadialGradient(w * 0.5, capY + capH * 0.48, 20, w * 0.5, capY + capH * 0.48, capW * 0.9);
    glow.addColorStop(0, 'rgba(92, 235, 220, 0.55)');
    glow.addColorStop(0.55, 'rgba(20, 108, 122, 0.42)');
    glow.addColorStop(1, 'rgba(6, 12, 16, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // カプセル内部クリップ
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(capX, capY, capW, capH, 16);
    ctx.clip();

    // 培養液グラデーション
    const liq = ctx.createLinearGradient(0, capY, 0, capY + capH);
    liq.addColorStop(0, '#0d3b46');
    liq.addColorStop(0.5, '#196472');
    liq.addColorStop(1, '#08252d');
    ctx.fillStyle = liq;
    ctx.fillRect(capX, capY, capW, capH);

    // ゆっくり浮かび上がるフェード
    const fadeIn = Math.min(1, t / 1.1);
    ctx.globalAlpha = fadeIn;
    // 80年代アニメ劇画調：カプセル内でこちらを見つめてくるシルエット＆鋭い視線（フォールバック）
    this.drawDramaticCapsuleFigure(ctx, w * 0.5, capY + capH * 0.54, capW, t);
    ctx.globalAlpha = 1;

    // 立ち昇る気泡
    for (const b of this.bubbles) {
      b.y -= b.speed * dt;
      if (b.y < 0) {
        b.y = 1;
        b.x = 0.25 + Math.random() * 0.5;
      }
      const bx = capX + b.x * capW;
      const by = capY + b.y * capH;
      ctx.strokeStyle = 'rgba(185, 250, 255, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(bx, by, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ガラス表面の斜め反射ハイライト
    ctx.fillStyle = 'rgba(220, 255, 255, 0.1)';
    ctx.fillRect(capX + 10, capY, 18, capH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(capX + capW - 22, capY, 8, capH);

    // 水平スキャンライン
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    for (let y = capY; y < capY + capH; y += 5) {
      ctx.fillRect(capX, y, capW, 1.5);
    }

    ctx.restore();

    // カプセル上下の無骨な金属キャップ＆パイプ
    ctx.fillStyle = '#24292c';
    ctx.strokeStyle = '#5a686e';
    ctx.lineWidth = 2;
    ctx.fillRect(capX - 10, capY - 22, capW + 20, 26);
    ctx.strokeRect(capX - 10, capY - 22, capW + 20, 26);
    ctx.fillRect(capX - 10, capY + capH - 4, capW + 20, 28);
    ctx.strokeRect(capX - 10, capY + capH - 4, capW + 20, 28);

    // 管理番号ステンシル
    ctx.fillStyle = '#f4b942';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SPECIMEN // PS-810', w * 0.5, capY - 5);
    ctx.textAlign = 'left';

    ctx.restore();
  }

  /**
   * 16:9完成スチルを9:16画面で映えさせるシネマティック演出
   * 全体構図をフェードイン表示したあと、ゆっくりカプセル内の顔へズーム＆パン
   */
  private drawStillCapsuleScene(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    img: HTMLImageElement
  ): void {
    const fadeIn = Math.min(1, t / 0.85);
    const imgAspect = img.naturalWidth / img.naturalHeight;

    // 1. 背面アンビエント（スチルを大きく暗く敷いて縦画面全体の世界観を統一）
    ctx.save();
    ctx.globalAlpha = 0.22 * fadeIn;
    const bgScale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.1;
    const bgW = img.naturalWidth * bgScale;
    const bgH = img.naturalHeight * bgScale;
    ctx.drawImage(img, (w - bgW) * 0.62, (h - bgH) * 0.4, bgW, bgH);
    ctx.restore();

    // 2. メインのシネスコープ・スチル枠（横幅いっぱい・上下に映画風の黒帯と金ライン）
    const frameW = w;
    const frameH = Math.round(frameW / imgAspect);
    const frameY = Math.round(h * 0.42 - frameH * 0.5);

    // 最初は全体表示(zoom=1.0) → 1.0秒後からゆっくりカプセルの顔(右寄り)へズーム(最大1.36倍)
    const zoomProgress = Math.max(0, Math.min(1, (t - 0.9) / 4.2));
    const eased = 1 - Math.pow(1 - zoomProgress, 2);
    const zoom = 1 + eased * 0.36;
    // 顔の位置（画像の右寄り x=0.68, y=0.38 付近）に向かってゆっくりパン
    const panX = -eased * frameW * 0.14;
    const panY = eased * frameH * 0.06;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, frameY, frameW, frameH);
    ctx.clip();

    ctx.globalAlpha = fadeIn;
    const drawW = frameW * zoom;
    const drawH = frameH * zoom;
    const drawX = (frameW - drawW) * 0.5 + panX;
    const drawY = frameY + (frameH - drawH) * 0.5 + panY;
    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    // わずかなフィルムスキャンライン
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    for (let y = frameY; y < frameY + frameH; y += 4) {
      ctx.fillRect(0, y, frameW, 1);
    }
    ctx.restore();

    // シネスコープ上下の細いメタリックライン
    ctx.strokeStyle = `rgba(244, 185, 66, ${0.45 * fadeIn})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, frameY);
    ctx.lineTo(w, frameY);
    ctx.moveTo(0, frameY + frameH);
    ctx.lineTo(w, frameY + frameH);
    ctx.stroke();

    // 上部の極小テロップ（雰囲気演出）
    ctx.fillStyle = `rgba(244, 185, 66, ${0.75 * fadeIn})`;
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MELKIA ASTEROID BASE "INMU" // CAPSULE BAY', w * 0.5, frameY - 12);
    ctx.textAlign = 'left';
  }

  /**
   * 80年代ロボットアニメ劇画調：カプセル内でじっとこちらを見つめる男
   */
  private drawDramaticCapsuleFigure(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    capW: number,
    t: number
  ): void {
    const floatY = Math.sin(t * 1.4) * 4;
    const headR = capW * 0.25;

    ctx.save();
    ctx.translate(cx, cy + floatY);

    // 肩・上半身（日焼け肌＋劇画調の濃い影）
    ctx.fillStyle = '#7c533c';
    ctx.beginPath();
    ctx.moveTo(-capW * 0.42, capW * 0.72);
    ctx.quadraticCurveTo(-capW * 0.36, capW * 0.22, -headR * 0.55, capW * 0.16);
    ctx.lineTo(headR * 0.55, capW * 0.16);
    ctx.quadraticCurveTo(capW * 0.36, capW * 0.22, capW * 0.42, capW * 0.72);
    ctx.closePath();
    ctx.fill();

    // 鎖骨・胸筋の劇画シャドウ
    ctx.fillStyle = '#4a2f21';
    ctx.beginPath();
    ctx.moveTo(-capW * 0.28, capW * 0.34);
    ctx.quadraticCurveTo(0, capW * 0.44, capW * 0.28, capW * 0.34);
    ctx.lineTo(capW * 0.32, capW * 0.72);
    ctx.lineTo(-capW * 0.32, capW * 0.72);
    ctx.closePath();
    ctx.fill();

    // 首
    ctx.fillStyle = '#6c4530';
    ctx.fillRect(-headR * 0.42, -headR * 0.05, headR * 0.84, headR * 0.65);

    // 頭部（濃い顔立ちの輪郭）
    ctx.fillStyle = '#996a4c';
    ctx.beginPath();
    ctx.ellipse(0, -headR * 0.55, headR * 0.86, headR * 1.02, 0, 0, Math.PI * 2);
    ctx.fill();

    // 劇画調の側面シャドウ（左半分を濃く落とす）
    ctx.fillStyle = 'rgba(30, 18, 12, 0.42)';
    ctx.beginPath();
    ctx.ellipse(-headR * 0.25, -headR * 0.55, headR * 0.62, headR * 0.98, 0, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fill();

    // 短髪（黒髪）
    ctx.fillStyle = '#141312';
    ctx.beginPath();
    ctx.arc(0, -headR * 0.82, headR * 0.9, Math.PI * 0.92, Math.PI * 2.08);
    ctx.lineTo(headR * 0.86, -headR * 0.55);
    ctx.quadraticCurveTo(0, -headR * 1.15, -headR * 0.86, -headR * 0.55);
    ctx.closePath();
    ctx.fill();

    // 太く濃い眉
    ctx.strokeStyle = '#120f0d';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-headR * 0.56, -headR * 0.76);
    ctx.lineTo(-headR * 0.14, -headR * 0.7);
    ctx.moveTo(headR * 0.56, -headR * 0.76);
    ctx.lineTo(headR * 0.14, -headR * 0.7);
    ctx.stroke();

    // こちらをジッと見つめる目（0.4秒後にゆっくり開眼！）
    const eyeOpen = Math.max(0.08, Math.min(1, (t - 0.35) * 1.6));
    const drawEye = (ex: number) => {
      ctx.fillStyle = '#e7f5f2';
      ctx.beginPath();
      ctx.ellipse(ex, -headR * 0.56, headR * 0.17, headR * 0.11 * eyeOpen, 0, 0, Math.PI * 2);
      ctx.fill();

      if (eyeOpen > 0.25) {
        // 真っ直ぐこちらを射抜く黒目
        ctx.fillStyle = '#0d0c0b';
        ctx.beginPath();
        ctx.arc(ex, -headR * 0.56, headR * 0.085, 0, Math.PI * 2);
        ctx.fill();
        // 鋭いキャッチライト
        ctx.fillStyle = '#b9fff8';
        ctx.beginPath();
        ctx.arc(ex + 2, -headR * 0.59, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drawEye(-headR * 0.34);
    drawEye(headR * 0.34);

    // 鼻筋＆濃いほうれい線の劇画タッチ
    ctx.strokeStyle = '#3b2418';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -headR * 0.58);
    ctx.lineTo(-3, -headR * 0.3);
    ctx.lineTo(5, -headR * 0.27);
    ctx.stroke();

    // 少しニヤリ／無表情な口元
    ctx.strokeStyle = '#2d1a11';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-headR * 0.28, -headR * 0.06);
    ctx.quadraticCurveTo(0, -headR * 0.01, headR * 0.28, -headR * 0.09);
    ctx.stroke();

    // 生命維持チューブ
    ctx.strokeStyle = 'rgba(130, 185, 195, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-capW * 0.35, -capW * 0.75);
    ctx.bezierCurveTo(-capW * 0.32, -capW * 0.1, -headR * 0.4, capW * 0.25, -headR * 0.18, capW * 0.32);
    ctx.moveTo(capW * 0.35, -capW * 0.75);
    ctx.bezierCurveTo(capW * 0.32, -capW * 0.1, headR * 0.4, capW * 0.25, headR * 0.18, capW * 0.32);
    ctx.stroke();

    ctx.restore();
  }
}
