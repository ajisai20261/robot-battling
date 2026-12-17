import { InputState } from './types';

export interface InputCallbacks {
  onFlick: (screenDirX: number, screenDirY: number) => void;
  onTap: () => void;
}

/**
 * 縦持ち・片手フローティング操作（スマホタッチ & PCマウス両対応）
 * - 浅いドラッグ: 通常歩行
 * - 深いドラッグ: ローラーダッシュ
 * - 素早いフリック: ターンピック回避
 * - シングルタップ: コンテキスト攻撃（アームパンチ / 肩ミサイル）
 */
export class OneHandInput {
  public readonly state: InputState = {
    active: false,
    mode: 'idle',
    screenDirX: 0,
    screenDirY: 0,
    magnitude: 0,
    originX: 0,
    originY: 0,
    currentX: 0,
    currentY: 0,
  };

  private pointerId: number | null = null;
  private downTime = 0;
  private maxDist = 0;
  private readonly callbacks: InputCallbacks;
  private readonly el: HTMLElement;

  // 操作チューニング定数（px）
  public readonly walkThreshold = 10;
  public readonly dashThreshold = 44;
  public readonly maxRadius = 76;
  private readonly tapMaxDist = 16;
  private readonly tapMaxMs = 230;
  private readonly flickMinDist = 36;
  private readonly flickMaxMs = 230;

  constructor(el: HTMLElement, callbacks: InputCallbacks) {
    this.el = el;
    this.callbacks = callbacks;
    this.bindEvents();
  }

  private getLocalPos(e: PointerEvent): { x: number; y: number } {
    const rect = this.el.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private bindEvents(): void {
    this.el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  public reset(): void {
    this.pointerId = null;
    this.state.active = false;
    this.state.mode = 'idle';
    this.state.screenDirX = 0;
    this.state.screenDirY = 0;
    this.state.magnitude = 0;
  }

  private onPointerDown = (e: PointerEvent): void => {
    // UIボタン上のクリックは無視
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, .modal-card, .result-card')) {
      return;
    }

    // マウス右クリックで即ターンピック回避
    if (e.pointerType === 'mouse' && e.button === 2) {
      e.preventDefault();
      if (this.state.active && (this.state.screenDirX !== 0 || this.state.screenDirY !== 0)) {
        // 移動ドラッグ中なら現在の進行方向へ回避
        this.callbacks.onFlick(this.state.screenDirX, this.state.screenDirY);
      } else {
        // 停止中なら画面中心（自機付近）からクリック位置の方向へ回避
        const pos = this.getLocalPos(e);
        const cx = this.el.clientWidth * 0.5;
        const cy = this.el.clientHeight * 0.62;
        const dx = pos.x - cx;
        const dy = pos.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > 4) {
          this.callbacks.onFlick(dx / dist, dy / dist);
        } else {
          this.callbacks.onFlick(1, 0);
        }
      }
      return;
    }

    if (this.pointerId !== null) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const pos = this.getLocalPos(e);
    this.pointerId = e.pointerId;
    this.downTime = performance.now();
    this.maxDist = 0;

    this.state.active = true;
    this.state.mode = 'idle';
    this.state.originX = pos.x;
    this.state.originY = pos.y;
    this.state.currentX = pos.x;
    this.state.currentY = pos.y;
    this.state.screenDirX = 0;
    this.state.screenDirY = 0;
    this.state.magnitude = 0;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.pointerId !== e.pointerId) return;

    const pos = this.getLocalPos(e);
    const dx = pos.x - this.state.originX;
    const dy = pos.y - this.state.originY;
    const dist = Math.hypot(dx, dy);
    if (dist > this.maxDist) this.maxDist = dist;

    // 見た目のノブ位置は最大半径内にクランプ
    const clampedDist = Math.min(dist, this.maxRadius);
    const nx = dist > 1e-4 ? dx / dist : 0;
    const ny = dist > 1e-4 ? dy / dist : 0;

    this.state.currentX = this.state.originX + nx * clampedDist;
    this.state.currentY = this.state.originY + ny * clampedDist;

    if (dist < this.walkThreshold) {
      this.state.mode = 'idle';
      this.state.screenDirX = 0;
      this.state.screenDirY = 0;
      this.state.magnitude = 0;
    } else if (dist < this.dashThreshold) {
      this.state.mode = 'walk';
      this.state.screenDirX = nx;
      this.state.screenDirY = ny;
      this.state.magnitude = (dist - this.walkThreshold) / (this.dashThreshold - this.walkThreshold);
    } else {
      this.state.mode = 'dash';
      this.state.screenDirX = nx;
      this.state.screenDirY = ny;
      this.state.magnitude = 1;
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.pointerId !== e.pointerId) return;

    const pos = this.getLocalPos(e);
    const elapsed = performance.now() - this.downTime;
    const dx = pos.x - this.state.originX;
    const dy = pos.y - this.state.originY;
    const dist = Math.hypot(dx, dy);

    this.reset();

    if (elapsed <= this.tapMaxMs && this.maxDist < this.tapMaxDist) {
      // シングルタップ（コンテキスト攻撃）
      this.callbacks.onTap();
    } else if (elapsed <= this.flickMaxMs && dist >= this.flickMinDist) {
      // 素早いフリック（ターンピック回避）
      this.callbacks.onFlick(dx / dist, dy / dist);
    }
  };
}
