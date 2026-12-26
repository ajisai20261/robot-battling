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
    duration: 2.8,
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

  private spaceStillImg: HTMLImageElement | null = null;
  private doorStillImg: HTMLImageElement | null = null;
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

    // プロローグ用3枚の16:9完成スチルを自動読み込み
    const loadImg = (src: string, onLoad: (img: HTMLImageElement) => void) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (img.naturalWidth > 0) onLoad(img);
      };
      img.src = src;
    };
    loadImg('./sprites/prologue_space.jpg', (img) => {
      this.spaceStillImg = img;
    });
    loadImg('./sprites/prologue_door.jpg', (img) => {
      this.doorStillImg = img;
    });
    loadImg('./sprites/prologue_still.jpg', (img) => {
      this.customCapsuleImg = img;
    });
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
    if (step.scene === 'corridor') {
      this.sound.playDoorOpen();
      this.promptEl.textContent = 'TAP / CLICK TO NEXT';
    } else if (step.scene === 'capsule') {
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
    if (this.spaceStillImg) {
      const zoomProg = Math.min(1, t / 4.8);
      const zoom = 1.0 + zoomProg * 0.16;
      const panX = zoomProg * w * 0.04;
      const panY = -zoomProg * w * 0.015;
      this.drawCinematicStillFrame(
        ctx,
        w,
        h,
        t,
        this.spaceStillImg,
        zoom,
        panX,
        panY,
        'SECTOR: MELKIA // ASTEROID BASE "INMU"'
      );
      return;
    }

    // 深い宇宙空間＋かすかな星雲グラデーション
    const bg = ctx.createLinearGradient(0, 0, w, h * 0.85);
    bg.addColorStop(0, '#04060b');
    bg.addColorStop(0.5, '#0b101b');
    bg.addColorStop(1, '#150d0c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const nebula = ctx.createRadialGradient(w * 0.25, h * 0.22, 10, w * 0.35, h * 0.32, w * 0.85);
    nebula.addColorStop(0, 'rgba(65, 92, 130, 0.22)');
    nebula.addColorStop(0.55, 'rgba(120, 52, 34, 0.12)');
    nebula.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, w, h);

    // 星空
    for (const s of this.stars) {
      const twinkle = 0.65 + 0.35 * Math.sin(t * 2.8 + s.x * 24);
      ctx.fillStyle = `rgba(225, 236, 255, ${s.alpha * twinkle})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h * 0.8, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 遠景の襲撃艦隊シルエット（左奥）
    ctx.save();
    ctx.fillStyle = '#1b222b';
    const ships: Array<[number, number, number]> = [
      [w * 0.16, h * 0.22, 1.0],
      [w * 0.24, h * 0.17, 0.7],
      [w * 0.11, h * 0.28, 0.65],
    ];
    for (const [sx, sy, sc] of ships) {
      ctx.save();
      ctx.translate(sx + t * 4 * sc, sy + t * 1.5 * sc);
      ctx.scale(sc, sc);
      ctx.beginPath();
      ctx.moveTo(-18, -3);
      ctx.lineTo(14, -5);
      ctx.lineTo(22, 0);
      ctx.lineTo(14, 5);
      ctx.lineTo(-18, 4);
      ctx.closePath();
      ctx.fill();
      // エンジン光
      ctx.fillStyle = '#6ecbff';
      ctx.fillRect(-20, -2, 3, 4);
      ctx.fillStyle = '#1b222b';
      ctx.restore();
    }
    ctx.restore();

    // 小惑星軍事要塞「インム」（立体陰影＋装甲ドーム＋アンテナ塔＋誘導灯）
    const cx = w * 0.56;
    const cy = h * 0.4;
    const scale = 1 + t * 0.035;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // 岩体のベースパス
    const rockPath = () => {
      ctx.beginPath();
      ctx.moveTo(-98, -16);
      ctx.lineTo(-76, -56);
      ctx.lineTo(-32, -74);
      ctx.lineTo(26, -68);
      ctx.lineTo(74, -40);
      ctx.lineTo(96, 4);
      ctx.lineTo(82, 46);
      ctx.lineTo(36, 70);
      ctx.lineTo(-24, 72);
      ctx.lineTo(-74, 50);
      ctx.lineTo(-102, 18);
      ctx.closePath();
    };

    // 岩肌の立体グラデーション（左上から光、右下へ深い影）
    rockPath();
    const rockGrad = ctx.createLinearGradient(-95, -75, 85, 70);
    rockGrad.addColorStop(0, '#5a534c');
    rockGrad.addColorStop(0.42, '#35312d');
    rockGrad.addColorStop(1, '#141312');
    ctx.fillStyle = rockGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 165, 145, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // クレーター＆岩の亀裂ディテール
    ctx.save();
    rockPath();
    ctx.clip();
    const craters: Array<[number, number, number]> = [
      [-46, -24, 22],
      [-18, 32, 26],
      [42, 24, 18],
      [-64, 18, 13],
      [18, -36, 15],
    ];
    for (const [rx, ry, rr] of craters) {
      ctx.fillStyle = 'rgba(12, 11, 10, 0.55)';
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(145, 132, 118, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(rx - 2, ry - 2, rr * 0.92, Math.PI * 0.85, Math.PI * 1.65);
      ctx.stroke();
    }

    // 岩盤に埋め込まれた鋼鉄の軍事要塞ブロック＆ハッチ
    ctx.fillStyle = '#2d3338';
    ctx.fillRect(-26, -34, 62, 34);
    ctx.strokeStyle = '#5f6b73';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-26, -34, 62, 34);

    // 要塞の装甲ドーム
    ctx.fillStyle = '#3b434a';
    ctx.beginPath();
    ctx.arc(6, -34, 22, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 発進ドックの暗い開口部＆誘導灯
    ctx.fillStyle = '#090b0d';
    ctx.fillRect(-16, -22, 34, 14);
    const beacon = 0.4 + 0.6 * Math.abs(Math.sin(t * 5));
    ctx.fillStyle = `rgba(255, 196, 61, ${beacon})`;
    ctx.fillRect(-14, -10, 4, 2);
    ctx.fillRect(-4, -10, 4, 2);
    ctx.fillRect(6, -10, 4, 2);
    ctx.fillRect(14, -10, 4, 2);
    ctx.restore();

    // 通信アンテナ塔群
    ctx.strokeStyle = '#7b8790';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4, -56);
    ctx.lineTo(-8, -86);
    ctx.moveTo(14, -54);
    ctx.lineTo(18, -78);
    ctx.stroke();
    ctx.fillStyle = `rgba(255, 58, 58, ${beacon})`;
    ctx.beginPath();
    ctx.arc(-8, -86, 2.5, 0, Math.PI * 2);
    ctx.arc(18, -78, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // 襲撃戦の曳光弾＆爆発閃光
    const tracers: Array<[number, number, number, number, number]> = [
      [-120, -68, -24, -22, 0.0],
      [-115, -36, 12, -8, 0.35],
      [-105, -82, 26, -32, 0.7],
      [62, -26, -82, -54, 0.5],
    ];
    for (const [x0, y0, x1, y1, ph] of tracers) {
      const p = (t * 1.35 + ph) % 1;
      const lx = x0 + (x1 - x0) * p;
      const ly = y0 + (y1 - y0) * p;
      const tx = x0 + (x1 - x0) * Math.max(0, p - 0.18);
      const ty = y0 + (y1 - y0) * Math.max(0, p - 0.18);
      ctx.strokeStyle = ph === 0.5 ? '#ff595e' : '#ffe066';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(lx, ly);
      ctx.stroke();
    }

    // 地表での爆発フラッシュ（2箇所が交互に閃く）
    const blast1 = Math.max(0, Math.sin(t * 5.2));
    if (blast1 > 0.45) {
      const r = 6 + (blast1 - 0.45) * 28;
      const g = ctx.createRadialGradient(-22, -20, 1, -22, -20, r);
      g.addColorStop(0, '#fff7cc');
      g.addColorStop(0.4, 'rgba(255, 130, 38, 0.85)');
      g.addColorStop(1, 'rgba(255, 60, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(-22, -20, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const blast2 = Math.max(0, Math.sin(t * 4.1 + 2.1));
    if (blast2 > 0.5) {
      const r = 5 + (blast2 - 0.5) * 24;
      const g = ctx.createRadialGradient(28, -28, 1, 28, -28, r);
      g.addColorStop(0, '#fff3b0');
      g.addColorStop(0.45, 'rgba(255, 100, 30, 0.8)');
      g.addColorStop(1, 'rgba(255, 40, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(28, -28, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // 軍事HUD風テロップ
    ctx.fillStyle = 'rgba(244, 185, 66, 0.78)';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SECTOR: MELKIA // ASTEROID BASE "INMU"', w * 0.5, h * 0.12);
    ctx.textAlign = 'left';
  }

  private drawCorridorScene(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void {
    if (this.doorStillImg) {
      const zoomProg = Math.min(1, t / 2.8);
      const eased = zoomProg * zoomProg * (3 - 2 * zoomProg);
      const zoom = 1.0 + eased * 0.24;
      this.drawCinematicStillFrame(
        ctx,
        w,
        h,
        t,
        this.doorStillImg,
        zoom,
        0,
        0,
        'RESTRICTED // ISOLATION BAY'
      );
      // 左上の非常灯パルスをうっすら重ねて臨場感を強調
      const pulse = 0.25 + 0.75 * Math.abs(Math.sin(t * 5.2));
      const redGlow = ctx.createRadialGradient(w * 0.2, h * 0.31, 4, w * 0.2, h * 0.31, w * 0.42);
      redGlow.addColorStop(0, `rgba(255, 50, 40, ${0.28 * pulse})`);
      redGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = redGlow;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    // 1. 暗い鋼鉄通路の遠近フレーム
    ctx.fillStyle = '#090b0d';
    ctx.fillRect(0, 0, w, h);

    const doorW = w * 0.74;
    const doorH = h * 0.56;
    const doorX = (w - doorW) * 0.5;
    const doorY = h * 0.14;

    // 通路の斜め遠近壁（左右・天井・床）
    ctx.fillStyle = '#181a1c';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(doorX, doorY);
    ctx.lineTo(doorX, doorY + doorH);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w, 0);
    ctx.lineTo(doorX + doorW, doorY);
    ctx.lineTo(doorX + doorW, doorY + doorH);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // 天井と床の暗いグラデーション
    const floorGrad = ctx.createLinearGradient(0, doorY + doorH, 0, h);
    floorGrad.addColorStop(0, '#14171a');
    floorGrad.addColorStop(1, '#08090a');
    ctx.fillStyle = floorGrad;
    ctx.beginPath();
    ctx.moveTo(doorX, doorY + doorH);
    ctx.lineTo(doorX + doorW, doorY + doorH);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // 壁の無骨なリブ線
    ctx.strokeStyle = 'rgba(95, 105, 112, 0.25)';
    ctx.lineWidth = 2;
    for (let i = 1; i <= 3; i++) {
      const f = i / 4;
      const lx = doorX * f;
      const rx = w - doorX * f;
      ctx.beginPath();
      ctx.moveTo(lx, doorY * f);
      ctx.lineTo(lx, h - (h - (doorY + doorH)) * f);
      ctx.moveTo(rx, doorY * f);
      ctx.lineTo(rx, h - (h - (doorY + doorH)) * f);
      ctx.stroke();
    }

    // 2. 扉の奥：0.35秒後からゆっくり開く二重装甲扉＆溢れ出す青白い光！
    const openProg = Math.max(0, Math.min(1, (t - 0.35) / 1.75));
    const easedOpen = openProg * openProg * (3 - 2 * openProg);
    const slideOffset = easedOpen * (doorW * 0.44);

    ctx.save();
    ctx.beginPath();
    ctx.rect(doorX, doorY, doorW, doorH);
    ctx.clip();

    // 扉の奥の培養室（強烈な青白い光）
    const roomGlow = ctx.createRadialGradient(
      w * 0.5,
      doorY + doorH * 0.48,
      8,
      w * 0.5,
      doorY + doorH * 0.5,
      doorW * 0.65
    );
    roomGlow.addColorStop(0, '#c8fff8');
    roomGlow.addColorStop(0.38, '#2898a8');
    roomGlow.addColorStop(1, '#071b22');
    ctx.fillStyle = roomGlow;
    ctx.fillRect(doorX, doorY, doorW, doorH);

    // 奥にぼんやりと浮かぶカプセルのシルエット
    ctx.fillStyle = 'rgba(7, 25, 32, 0.52)';
    ctx.fillRect(w * 0.5 - 32, doorY + doorH * 0.22, 64, doorH * 0.58);

    // 左右の重厚な装甲扉パネル
    const halfW = doorW * 0.5;
    const drawDoorLeaf = (x: number, isLeft: boolean) => {
      const grad = ctx.createLinearGradient(x, doorY, x + halfW, doorY + doorH);
      grad.addColorStop(0, '#3a4044');
      grad.addColorStop(0.5, '#2a2f33');
      grad.addColorStop(1, '#1b1f22');
      ctx.fillStyle = grad;
      ctx.fillRect(x, doorY, halfW, doorH);

      // 装甲パネルの段差枠
      ctx.strokeStyle = '#121517';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 8, doorY + 12, halfW - 16, doorH * 0.42);
      ctx.strokeRect(x + 8, doorY + doorH * 0.58, halfW - 16, doorH * 0.36);

      // 中央合わせ目の黄黒警戒ストライプ
      const stripeX = isLeft ? x + halfW - 14 : x;
      ctx.fillStyle = '#d4a02c';
      ctx.fillRect(stripeX, doorY, 14, doorH);
      ctx.fillStyle = '#1b1b18';
      for (let sy = doorY - 14; sy < doorY + doorH + 14; sy += 22) {
        ctx.beginPath();
        ctx.moveTo(stripeX, sy);
        ctx.lineTo(stripeX + 14, sy + 10);
        ctx.lineTo(stripeX + 14, sy + 20);
        ctx.lineTo(stripeX, sy + 10);
        ctx.closePath();
        ctx.fill();
      }

      // ステンシル文字
      ctx.fillStyle = 'rgba(220, 215, 195, 0.55)';
      ctx.font = 'bold 9px monospace';
      if (isLeft) {
        ctx.fillText('RESTRICTED', x + 14, doorY + doorH * 0.52);
      } else {
        ctx.fillText('BAY PS-810', x + 22, doorY + doorH * 0.52);
      }
    };

    drawDoorLeaf(doorX - slideOffset, true);
    drawDoorLeaf(doorX + halfW + slideOffset, false);
    ctx.restore();

    // 3. 扉の隙間から手前の通路へ溢れる青白い光＆白い蒸気
    if (easedOpen > 0.04) {
      const beam = ctx.createRadialGradient(
        w * 0.5,
        doorY + doorH * 0.5,
        6,
        w * 0.5,
        doorY + doorH * 0.55,
        w * 0.72
      );
      beam.addColorStop(0, `rgba(175, 255, 248, ${0.42 * easedOpen})`);
      beam.addColorStop(0.55, `rgba(45, 175, 190, ${0.22 * easedOpen})`);
      beam.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = beam;
      ctx.fillRect(0, 0, w, h);

      // 蒸気（スチーム）
      for (let i = 0; i < 6; i++) {
        const sx = w * 0.5 + (i - 2.5) * 26 * easedOpen;
        const sy = doorY + doorH - 18 - ((t * 36 + i * 28) % 90);
        const sr = 18 + ((t * 18 + i * 11) % 28);
        ctx.fillStyle = `rgba(210, 245, 250, ${0.14 * easedOpen})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. 扉の外枠（重厚な鋼鉄ゲートフレーム）
    ctx.strokeStyle = '#4e565c';
    ctx.lineWidth = 6;
    ctx.strokeRect(doorX - 3, doorY - 3, doorW + 6, doorH + 6);

    // 5. 扉上部の回転する赤い非常灯
    const pulse = 0.35 + 0.65 * Math.abs(Math.sin(t * 5.2));
    const lampY = doorY - 18;
    const redGlow = ctx.createRadialGradient(w * 0.5, lampY, 2, w * 0.5, lampY, w * 0.45);
    redGlow.addColorStop(0, `rgba(255, 55, 45, ${0.85 * pulse})`);
    redGlow.addColorStop(0.35, `rgba(195, 25, 25, ${0.32 * pulse})`);
    redGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = redGlow;
    ctx.fillRect(0, 0, w, h * 0.55);

    ctx.fillStyle = '#ff443a';
    ctx.beginPath();
    ctx.arc(w * 0.5, lampY, 6, 0, Math.PI * 2);
    ctx.fill();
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
   * 16:9完成スチルを9:16画面で映えさせるシネマティック共通フレーム
   */
  private drawCinematicStillFrame(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    img: HTMLImageElement,
    zoom: number,
    panX: number,
    panY: number,
    headerLabel: string
  ): void {
    const fadeIn = Math.min(1, t / 0.65);
    const imgAspect = img.naturalWidth / img.naturalHeight;

    // 1. 背面アンビエント
    ctx.save();
    ctx.globalAlpha = 0.22 * fadeIn;
    const bgScale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.1;
    const bgW = img.naturalWidth * bgScale;
    const bgH = img.naturalHeight * bgScale;
    ctx.drawImage(img, (w - bgW) * 0.5, (h - bgH) * 0.42, bgW, bgH);
    ctx.restore();

    // 2. シネスコープ・メイン枠
    const frameW = w;
    const frameH = Math.round(frameW / imgAspect);
    const frameY = Math.round(h * 0.42 - frameH * 0.5);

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

    // 上下の細いメタリックライン
    ctx.strokeStyle = `rgba(244, 185, 66, ${0.45 * fadeIn})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, frameY);
    ctx.lineTo(w, frameY);
    ctx.moveTo(0, frameY + frameH);
    ctx.lineTo(w, frameY + frameH);
    ctx.stroke();

    // 上部の極小テロップ
    ctx.fillStyle = `rgba(244, 185, 66, ${0.78 * fadeIn})`;
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(headerLabel, w * 0.5, frameY - 12);
    ctx.textAlign = 'left';
  }

  /**
   * 16:9完成スチルを9:16画面で映えさせるシネマティック演出（カット3：カプセル）
   */
  private drawStillCapsuleScene(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    img: HTMLImageElement
  ): void {
    const imgAspect = img.naturalWidth / img.naturalHeight;
    const frameW = w;
    const frameH = Math.round(frameW / imgAspect);
    const zoomProgress = Math.max(0, Math.min(1, (t - 0.9) / 4.2));
    const eased = 1 - Math.pow(1 - zoomProgress, 2);
    const zoom = 1 + eased * 0.36;
    const panX = -eased * frameW * 0.14;
    const panY = eased * frameH * 0.06;

    this.drawCinematicStillFrame(
      ctx,
      w,
      h,
      t,
      img,
      zoom,
      panX,
      panY,
      'MELKIA ASTEROID BASE "INMU" // CAPSULE BAY'
    );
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
