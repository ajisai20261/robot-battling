import * as THREE from 'three';
import { Arena } from './arena';
import { EffectsManager } from './effects';
import { ATUnit } from './unit';
import { loadATSprites } from './sprites';
import { OneHandInput } from './input';
import { EnemyAI } from './ai';
import { DamagePopup, GamePhase } from './types';

export interface HUDCallbacks {
  onStateChange: (phase: GamePhase, round: number, reason?: string) => void;
  onHUDUpdate: (data: HUDData) => void;
}

export interface HUDData {
  round: number;
  timeLeft: number;
  playerHp: number;
  playerMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
  ammo: number;
  maxAmmo: number;
  reloadRatio: number; // 0 = not reloading, 0..1 = reloading progress
  turnPickRatio: number; // 1 = ready
  missileRatio: number; // 1 = ready
  armPunchReady: boolean;
  hasLOS: boolean;
  lockScreenPos: { x: number; y: number; visible: boolean; inRangePunch: boolean };
  stick: {
    active: boolean;
    mode: 'idle' | 'walk' | 'dash';
    originX: number;
    originY: number;
    currentX: number;
    currentY: number;
  };
  popups: Array<{ x: number; y: number; text: string; critical: boolean; color: string; opacity: number }>;
}

export class BattlingGame {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly arena = new Arena();
  private readonly effects = new EffectsManager();
  private readonly enemyAI = new EnemyAI();
  private readonly input: OneHandInput;
  private readonly hudCallbacks: HUDCallbacks;

  private player!: ATUnit;
  private enemy!: ATUnit;

  private phase: GamePhase = 'title';
  private paused = false;
  private round = 1;
  private timeLeft = 60;
  private endDelayTimer = 0;
  private pendingPhase: GamePhase | null = null;
  private pendingReason = '';

  // カメラ制御（クォータービュー）
  private readonly frustumSize = 24;
  private readonly camOffset = new THREE.Vector3(11, 22, 18);
  private readonly camLookAhead = new THREE.Vector3(0, 0, -4.4);
  private readonly camTarget = new THREE.Vector3();
  private readonly camRightXZ = new THREE.Vector3();
  private readonly camForwardXZ = new THREE.Vector3(); // 画面上（奥）方向
  private readonly camToCameraXZ = new THREE.Vector3(); // 画面下（手前）方向
  private shakeTime = 0;
  private shakeIntensity = 0;

  // コンバット定数
  private readonly armPunchRange = 4.6;
  private readonly popups: DamagePopup[] = [];

  private lastTime = 0;
  private rafId = 0;

  constructor(container: HTMLElement, hudCallbacks: HUDCallbacks) {
    this.container = container;
    this.hudCallbacks = hudCallbacks;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    // 正投影クォータービューカメラ
    const aspect = 9 / 16;
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      0.1,
      120
    );

    this.scene.background = new THREE.Color(0x28231d);
    this.scene.fog = new THREE.Fog(0x3a3025, 38, 72);

    this.setupLights();
    this.scene.add(this.arena.group);
    this.scene.add(this.effects.group);

    this.input = new OneHandInput(container, {
      onFlick: (sx, sy) => this.handleFlick(sx, sy),
      onTap: () => this.handleTap(),
    });

    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xfbe8c6, 0x4d4335, 0.85);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xfff1d6, 1.55);
    dirLight.position.set(16, 30, 14);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 75;
    dirLight.shadow.camera.left = -26;
    dirLight.shadow.camera.right = 26;
    dirLight.shadow.camera.top = 32;
    dirLight.shadow.camera.bottom = -32;
    dirLight.shadow.bias = -0.0008;
    this.scene.add(dirLight);
  }

  public async init(): Promise<void> {
    const sprites = await loadATSprites();
    this.player = new ATUnit(true, sprites.player, 100);
    this.enemy = new ATUnit(false, sprites.enemy, 100);
    this.scene.add(this.player.group);
    this.scene.add(this.enemy.group);

    this.setupRound(1);
    this.phase = 'title';
    this.hudCallbacks.onStateChange(this.phase, this.round);

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public handleResize(): void {
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 640;
    const aspect = w / h;

    this.camera.left = (-this.frustumSize * aspect) / 2;
    this.camera.right = (this.frustumSize * aspect) / 2;
    this.camera.top = this.frustumSize / 2;
    this.camera.bottom = -this.frustumSize / 2;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(w, h, false);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.input.reset();
    }
  }

  public startNewGame(): void {
    this.round = 1;
    this.setupRound(this.round);
    this.phase = 'playing';
    this.paused = false;
    this.hudCallbacks.onStateChange(this.phase, this.round);
  }

  public nextBattle(): void {
    this.round += 1;
    this.setupRound(this.round);
    this.phase = 'playing';
    this.paused = false;
    this.hudCallbacks.onStateChange(this.phase, this.round);
  }

  public retryBattle(): void {
    this.setupRound(this.round);
    this.phase = 'playing';
    this.paused = false;
    this.hudCallbacks.onStateChange(this.phase, this.round);
  }

  private setupRound(round: number): void {
    this.effects.clear();
    this.popups.length = 0;
    this.input.reset();
    this.enemyAI.reset();

    const enemyHp = 100 + (round - 1) * 18;
    this.player.reset(0, 18.5, -1, 100);
    this.enemy.reset(0, -18.5, 1, enemyHp);

    this.timeLeft = 60;
    this.endDelayTimer = 0;
    this.pendingPhase = null;
    this.pendingReason = '';

    // カメラ位置を即座に合わせる
    this.camTarget.copy(this.player.pos).add(this.camLookAhead);
    this.updateCamera(1);
  }

  /**
   * 画面入力（x: 右+, y: 下+）をXZワールド方向へ変換
   */
  private screenDirToWorldXZ(sx: number, sy: number): THREE.Vector3 {
    const v = new THREE.Vector3();
    v.addScaledVector(this.camRightXZ, sx);
    // 画面下(sy > 0)は camToCameraXZ（手前）、画面上(sy < 0)は camForwardXZ（奥）
    v.addScaledVector(this.camForwardXZ, -sy);
    if (v.lengthSq() > 1e-6) v.normalize();
    return v;
  }

  /** 【素早いフリック】ターンピック回避 */
  private handleFlick(sx: number, sy: number): void {
    if (this.phase !== 'playing' || this.paused || !this.player.alive) return;
    if (this.player.turnPickCooldown > 0) return;

    const worldDir = this.screenDirToWorldXZ(sx, sy);
    if (worldDir.lengthSq() < 1e-4) return;

    // 現在の慣性を完全に殺し、フリック方向へ瞬間的に急旋回＋小ダッシュ
    this.player.vel.copy(worldDir).multiplyScalar(22.5);
    this.player.facing.copy(worldDir);
    this.player.turnPickCooldown = this.player.turnPickMaxCooldown;
    this.player.turnPickBurstTimer = 0.22;

    this.effects.spawnTurnPickSparks(this.player.pos, worldDir);
    this.triggerShake(0.12, 0.22);
    this.spawnPopup('TURN PICK!', this.player.pos, false, '#ffd166');
  }

  /** 【シングルタップ】コンテキスト攻撃（至近距離＝アームパンチ / 遠距離＝肩ミサイル） */
  private handleTap(): void {
    if (this.phase !== 'playing' || this.paused || !this.player.alive || !this.enemy.alive) return;

    const toEnemy = new THREE.Vector3().subVectors(this.enemy.pos, this.player.pos);
    toEnemy.y = 0;
    const dist = toEnemy.length();
    const dirToEnemy = dist > 0.01 ? toEnemy.clone().divideScalar(dist) : this.player.facing.clone();

    if (dist <= this.armPunchRange) {
      // 至近距離：アームパンチ
      if (this.player.armPunchCooldown > 0) return;
      this.player.armPunchCooldown = 0.9;
      this.player.armPunchLungeTimer = 0.14;
      this.player.facing.copy(dirToEnemy);

      // 敵に向かって少し踏み込む
      this.player.vel.copy(dirToEnemy).multiplyScalar(15);
      this.effects.spawnArmPunchEffect(this.player.pos, dirToEnemy);
      this.triggerShake(0.18, 0.42);

      // ダメージ＋ノックバック（側面・背面ならCRITICAL 1.5倍）
      const isCrit = this.isFlankOrBackHit(this.enemy, this.player.pos);
      const dmg = Math.round(34 * (isCrit ? 1.5 : 1));
      this.applyDamage(this.enemy, dmg, isCrit, 'ARM PUNCH!');

      // 敵をノックバック
      this.enemy.vel.addScaledVector(dirToEnemy, 16);
    } else if (this.player.missileCooldown <= 0) {
      // 敵が離れていてサブゲージ満タン：肩ミサイル
      this.player.missileCooldown = this.player.missileMaxCooldown;
      this.player.facing.copy(dirToEnemy);
      const origin = new THREE.Vector3(this.player.pos.x, 1.85, this.player.pos.z);
      this.effects.spawnMissile('player', origin, dirToEnemy, 32, 16.5);
      this.effects.spawnMuzzleFlash(origin);
      this.triggerShake(0.1, 0.18);
      this.spawnPopup('MISSILE!', this.player.pos, false, '#7bdff2');
    }
  }

  /**
   * 敵の側面・背面からの攻撃かを判定（正面 ±60° 以外なら CRITICAL）
   */
  private isFlankOrBackHit(target: ATUnit, attackerPos: THREE.Vector3): boolean {
    const toAttacker = new THREE.Vector3().subVectors(attackerPos, target.pos);
    toAttacker.y = 0;
    if (toAttacker.lengthSq() < 1e-5) return false;
    toAttacker.normalize();
    const dot = target.facing.x * toAttacker.x + target.facing.z * toAttacker.z;
    // cos(60°) = 0.5 未満なら側面・背面
    return dot < 0.5;
  }

  private applyDamage(target: ATUnit, amount: number, critical: boolean, customLabel?: string): void {
    if (!target.alive) return;
    target.takeDamage(amount);

    if (customLabel) {
      this.spawnPopup(
        critical ? `${customLabel} CRITICAL ${amount}` : `${customLabel} ${amount}`,
        target.pos,
        critical,
        critical ? '#ffbe0b' : '#ff6b35'
      );
    } else if (critical) {
      this.spawnPopup(`CRITICAL ${amount}`, target.pos, true, '#ffbe0b');
    } else {
      this.spawnPopup(`${amount}`, target.pos, false, target.isPlayer ? '#ff595e' : '#ffffff');
    }

    if (!target.alive) {
      // 撃破時の大爆散
      this.effects.spawnExplosion(target.pos, true);
      this.triggerShake(0.45, 0.85);
      this.pendingPhase = target.isPlayer ? 'defeat' : 'victory';
      this.pendingReason = target.isPlayer ? 'AT DESTROYED' : 'TARGET DESTROYED';
      this.endDelayTimer = 1.35;
    }
  }

  private spawnPopup(text: string, worldPos: THREE.Vector3, critical: boolean, color: string): void {
    this.popups.push({
      text,
      worldPos: new THREE.Vector3(
        worldPos.x + (Math.random() - 0.5) * 0.8,
        2.3 + Math.random() * 0.4,
        worldPos.z
      ),
      critical,
      color,
      life: critical ? 0.95 : 0.72,
      maxLife: critical ? 0.95 : 0.72,
    });
  }

  private triggerShake(duration: number, intensity: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (!this.paused) {
      this.update(dt);
    }
    this.render();
    this.emitHUD();
  };

  private update(dt: number): void {
    // 爆散後のリザルト遷移ディレイ
    if (this.pendingPhase) {
      this.endDelayTimer -= dt;
      this.effects.updateParticles(dt);
      this.updatePopups(dt);
      this.updateCamera(dt);
      if (this.endDelayTimer <= 0) {
        this.phase = this.pendingPhase;
        this.pendingPhase = null;
        this.hudCallbacks.onStateChange(this.phase, this.round, this.pendingReason);
      }
      return;
    }

    if (this.phase !== 'playing') {
      // タイトル・リザルト時も軽くカメラとスプライト同期
      this.updateCamera(dt);
      this.effects.updateParticles(dt);
      this.player.updateVisuals(dt, this.camera, this.camRightXZ, this.camToCameraXZ, false, false, false);
      this.enemy.updateVisuals(dt, this.camera, this.camRightXZ, this.camToCameraXZ, false, false, false);
      return;
    }

    // 制限時間
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      if (this.player.hp > this.enemy.hp) {
        this.phase = 'victory';
        this.hudCallbacks.onStateChange(this.phase, this.round, 'TIME UP - DECISION WIN');
      } else {
        this.phase = 'defeat';
        this.hudCallbacks.onStateChange(this.phase, this.round, 'TIME UP');
      }
      return;
    }

    // クールダウン更新
    this.tickUnitTimers(this.player, dt);
    this.tickUnitTimers(this.enemy, dt);

    // プレイヤー移動
    const pMove = this.updatePlayerMovement(dt);

    // 敵AI移動＆射撃意志
    const aiOut = this.enemyAI.update(dt, this.enemy, this.player, this.arena, this.round);
    this.updateEnemyMovement(dt, aiOut);

    // 機体同士の押し出し
    this.resolveUnitSeparation();

    // 自動ロックオン＆自動射撃（プレイヤー）
    const playerHasLOS = this.player.alive && this.enemy.alive && this.arena.hasLineOfSight(this.player.pos, this.enemy.pos);
    if (playerHasLOS) {
      this.tryFireMachineGun(this.player, this.enemy, 7.5, 0.145, 0.035);
    }

    // 敵マシンガン射撃
    if (aiOut.wantsFire && this.enemy.alive && this.player.alive) {
      const fireInterval = Math.max(0.14, 0.23 - (this.round - 1) * 0.014);
      const spread = Math.max(0.04, 0.1 - (this.round - 1) * 0.01);
      const dmg = 6 + Math.min(3, Math.floor((this.round - 1) * 0.7));
      this.tryFireMachineGun(this.enemy, this.player, dmg, fireInterval, spread);
    }

    // 弾・ミサイル更新
    this.updateProjectiles(dt);

    // エフェクト・ポップアップ更新
    this.effects.updateParticles(dt);
    this.updatePopups(dt);

    // カメラ追従
    this.updateCamera(dt);

    // 機体ビジュアル同期
    this.player.updateVisuals(
      dt,
      this.camera,
      this.camRightXZ,
      this.camToCameraXZ,
      pMove.isWalking,
      pMove.isDashing,
      false
    );
    this.enemy.updateVisuals(
      dt,
      this.camera,
      this.camRightXZ,
      this.camToCameraXZ,
      aiOut.isWalking,
      aiOut.isDashing,
      true
    );
  }

  private tickUnitTimers(u: ATUnit, dt: number): void {
    if (u.fireCooldown > 0) u.fireCooldown = Math.max(0, u.fireCooldown - dt);
    if (u.turnPickCooldown > 0) u.turnPickCooldown = Math.max(0, u.turnPickCooldown - dt);
    if (u.turnPickBurstTimer > 0) u.turnPickBurstTimer = Math.max(0, u.turnPickBurstTimer - dt);
    if (u.missileCooldown > 0) u.missileCooldown = Math.max(0, u.missileCooldown - dt);
    if (u.armPunchCooldown > 0) u.armPunchCooldown = Math.max(0, u.armPunchCooldown - dt);
    if (u.armPunchLungeTimer > 0) u.armPunchLungeTimer = Math.max(0, u.armPunchLungeTimer - dt);

    if (u.reloadTimer > 0) {
      u.reloadTimer -= dt;
      if (u.reloadTimer <= 0) {
        u.reloadTimer = 0;
        u.ammo = u.maxAmmo;
      }
    }
  }

  private updatePlayerMovement(dt: number): { isWalking: boolean; isDashing: boolean } {
    const p = this.player;
    if (!p.alive) return { isWalking: false, isDashing: false };

    let isWalking = false;
    let isDashing = false;

    if (p.turnPickBurstTimer > 0) {
      // ターンピック瞬間小ダッシュ中は減衰を抑えてキレを出す
      p.vel.multiplyScalar(Math.pow(0.25, dt));
      isDashing = true;
    } else if (p.armPunchLungeTimer > 0) {
      p.vel.multiplyScalar(Math.pow(0.15, dt));
    } else if (this.input.state.active && this.input.state.mode !== 'idle') {
      const worldDir = this.screenDirToWorldXZ(this.input.state.screenDirX, this.input.state.screenDirY);

      if (this.input.state.mode === 'walk') {
        // 【浅いドラッグ】通常歩行：遅め、素直なレスポンス
        isWalking = true;
        const walkSpeed = 4.4 * (0.55 + 0.45 * this.input.state.magnitude);
        const targetVel = worldDir.clone().multiplyScalar(walkSpeed);
        p.vel.lerp(targetVel, Math.min(1, dt * 14));
      } else {
        // 【深いドラッグ】ローラーダッシュ：高速＋慣性ドリフト
        isDashing = true;
        const dashSpeed = 11.4;
        const targetVel = worldDir.clone().multiplyScalar(dashSpeed);
        // 慣性ドリフト（応答をやや低めにしてドリフト感を出す）
        p.vel.lerp(targetVel, Math.min(1, dt * 4.2));
      }

      // 移動中に敵への射線が切れていれば進行方向を向き、射線が通っていれば敵を向く
      if (this.enemy.alive && this.arena.hasLineOfSight(p.pos, this.enemy.pos)) {
        const toEnemy = new THREE.Vector3().subVectors(this.enemy.pos, p.pos).setY(0).normalize();
        p.facing.lerp(toEnemy, Math.min(1, dt * 12)).normalize();
      } else {
        p.facing.lerp(worldDir, Math.min(1, dt * 10)).normalize();
      }
    } else {
      // 指（マウス）を離した瞬間は強めのブレーキをかけてピタッと止まりやすくする
      const brakeFactor = Math.exp(-13.5 * dt);
      p.vel.multiplyScalar(brakeFactor);
      if (p.vel.lengthSq() < 0.04) p.vel.set(0, 0, 0);

      if (this.enemy.alive) {
        const toEnemy = new THREE.Vector3().subVectors(this.enemy.pos, p.pos).setY(0).normalize();
        p.facing.lerp(toEnemy, Math.min(1, dt * 10)).normalize();
      }
    }

    p.pos.addScaledVector(p.vel, dt);
    this.arena.resolveCircleCollision(p.pos, p.vel, p.radius);

    // ローラーダッシュ時の3D土煙パーティクル
    if (p.shouldSpawnDust(dt, isDashing)) {
      const moveDir = p.vel.clone().normalize();
      this.effects.spawnDust(p.pos, moveDir);
    }

    return { isWalking, isDashing };
  }

  private updateEnemyMovement(dt: number, aiOut: { desiredVel: THREE.Vector3; isDashing: boolean }): void {
    const e = this.enemy;
    if (!e.alive) return;

    const lerpRate = aiOut.isDashing ? 4.4 : 10.0;
    e.vel.lerp(aiOut.desiredVel, Math.min(1, dt * lerpRate));
    e.pos.addScaledVector(e.vel, dt);
    this.arena.resolveCircleCollision(e.pos, e.vel, e.radius);

    if (e.shouldSpawnDust(dt, aiOut.isDashing)) {
      this.effects.spawnDust(e.pos, e.vel.clone().normalize());
    }
  }

  private resolveUnitSeparation(): void {
    if (!this.player.alive || !this.enemy.alive) return;
    const dx = this.player.pos.x - this.enemy.pos.x;
    const dz = this.player.pos.z - this.enemy.pos.z;
    const dist = Math.hypot(dx, dz);
    const minDist = this.player.radius + this.enemy.radius;
    if (dist > 1e-4 && dist < minDist) {
      const overlap = (minDist - dist) * 0.5;
      const nx = dx / dist;
      const nz = dz / dist;
      this.player.pos.x += nx * overlap;
      this.player.pos.z += nz * overlap;
      this.enemy.pos.x -= nx * overlap;
      this.enemy.pos.z -= nz * overlap;
    }
  }

  private tryFireMachineGun(
    shooter: ATUnit,
    target: ATUnit,
    damage: number,
    interval: number,
    spread: number
  ): void {
    if (shooter.reloadTimer > 0 || shooter.fireCooldown > 0) return;

    const toTarget = new THREE.Vector3().subVectors(target.pos, shooter.pos);
    toTarget.y = 0;
    if (toTarget.lengthSq() < 1e-4) return;
    toTarget.normalize();

    // 射撃時は敵方向へ向きを補正
    shooter.facing.copy(toTarget);

    // わずかな集弾バラつき
    const angle = (Math.random() - 0.5) * 2 * spread;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const shotDir = new THREE.Vector3(
      toTarget.x * cos - toTarget.z * sin,
      0,
      toTarget.x * sin + toTarget.z * cos
    ).normalize();

    this.effects.spawnBullet(
      shooter.isPlayer ? 'player' : 'enemy',
      shooter.getMuzzlePosition(),
      shotDir,
      damage,
      shooter.isPlayer ? 40 : 32
    );

    shooter.fireCooldown = interval;
    shooter.ammo -= 1;
    if (shooter.ammo <= 0) {
      shooter.reloadTimer = shooter.reloadDuration;
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.effects.projectiles.length - 1; i >= 0; i--) {
      const pr = this.effects.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        this.effects.removeProjectileAt(i);
        continue;
      }

      pr.prevPos.copy(pr.pos);

      const target = pr.owner === 'player' ? this.enemy : this.player;

      // 肩ミサイルの緩やかな追尾
      if (pr.kind === 'missile' && target.alive) {
        const desired = new THREE.Vector3(
          target.pos.x - pr.pos.x,
          1.15 - pr.pos.y,
          target.pos.z - pr.pos.z
        ).normalize();
        const currentDir = pr.vel.clone().normalize();
        currentDir.lerp(desired, Math.min(1, dt * 3.1)).normalize();
        pr.vel.copy(currentDir).multiplyScalar(pr.speed);

        pr.smokeTimer -= dt;
        if (pr.smokeTimer <= 0) {
          pr.smokeTimer = 0.035;
          this.effects.spawnDust(pr.pos, currentDir);
        }
      }

      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.position.copy(pr.pos);
      pr.mesh.lookAt(pr.pos.clone().add(pr.vel));

      // 1. 遮蔽物との衝突判定
      const wallHit = this.arena.raycastObstacles(pr.prevPos.x, pr.prevPos.z, pr.pos.x, pr.pos.z);
      if (wallHit) {
        const hitPos = new THREE.Vector3(wallHit.x, pr.pos.y, wallHit.z);
        const normal = new THREE.Vector3(wallHit.nx, 0.2, wallHit.nz).normalize();
        if (pr.kind === 'missile') {
          this.effects.spawnExplosion(hitPos, false);
          this.triggerShake(0.14, 0.28);
        } else {
          this.effects.spawnImpactSparks(hitPos, normal, 7, 0.85);
        }
        this.effects.removeProjectileAt(i);
        continue;
      }

      // 2. 機体との命中判定
      if (target.alive) {
        const hitRadius = target.radius + (pr.kind === 'missile' ? 0.55 : 0.25);
        const dx = pr.pos.x - target.pos.x;
        const dz = pr.pos.z - target.pos.z;
        if (dx * dx + dz * dz <= hitRadius * hitRadius) {
          // 側面・背面ヒット判定（弾が飛んできた元の方向を基準）
          const hitOrigin = pr.pos.clone().sub(pr.vel);
          const isCrit = !target.isPlayer && this.isFlankOrBackHit(target, hitOrigin);
          const finalDmg = Math.round(pr.damage * (isCrit ? 1.5 : 1));

          if (pr.kind === 'missile') {
            this.effects.spawnExplosion(pr.pos, false);
            this.triggerShake(0.2, 0.4);
          } else {
            this.effects.spawnImpactSparks(pr.pos, pr.vel.clone().negate().normalize(), isCrit ? 12 : 6, isCrit ? 1.2 : 0.9);
          }

          this.applyDamage(target, finalDmg, isCrit);
          this.effects.removeProjectileAt(i);
          continue;
        }
      }
    }
  }

  private updatePopups(dt: number): void {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= dt;
      p.worldPos.y += dt * 1.3;
      if (p.life <= 0) {
        this.popups.splice(i, 1);
      }
    }
  }

  private updateCamera(dt: number): void {
    // 自機を画面のやや下寄りに配置するため、注視点を前方（-Z）へオフセット
    const desiredTarget = new THREE.Vector3(
      this.player.pos.x * 0.65,
      0,
      this.player.pos.z + this.camLookAhead.z
    );
    this.camTarget.lerp(desiredTarget, Math.min(1, dt * 6.5));

    const shakeOffset = new THREE.Vector3();
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      shakeOffset.set(
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity * 0.6,
        (Math.random() - 0.5) * this.shakeIntensity
      );
    }

    this.camera.position.copy(this.camTarget).add(this.camOffset).add(shakeOffset);
    this.camera.lookAt(this.camTarget);
    this.camera.updateMatrixWorld();

    // カメラ基準のXZ基底ベクトルを更新
    this.camToCameraXZ.set(this.camOffset.x, 0, this.camOffset.z).normalize();
    this.camForwardXZ.copy(this.camToCameraXZ).negate();
    this.camRightXZ.crossVectors(this.camForwardXZ, new THREE.Vector3(0, 1, 0)).normalize();
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number } {
    const v = worldPos.clone().project(this.camera);
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 640;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
    };
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private emitHUD(): void {
    const dist = this.player.pos.distanceTo(this.enemy.pos);
    const hasLOS =
      this.player.alive &&
      this.enemy.alive &&
      this.arena.hasLineOfSight(this.player.pos, this.enemy.pos);

    const enemyScreen = this.projectToScreen(
      new THREE.Vector3(this.enemy.pos.x, 1.3, this.enemy.pos.z)
    );

    const projectedPopups = this.popups.map((p) => {
      const s = this.projectToScreen(p.worldPos);
      return {
        x: s.x,
        y: s.y,
        text: p.text,
        critical: p.critical,
        color: p.color,
        opacity: Math.max(0, Math.min(1, p.life / (p.maxLife * 0.45))),
      };
    });

    this.hudCallbacks.onHUDUpdate({
      round: this.round,
      timeLeft: this.timeLeft,
      playerHp: Math.ceil(this.player.hp),
      playerMaxHp: this.player.maxHp,
      enemyHp: Math.ceil(this.enemy.hp),
      enemyMaxHp: this.enemy.maxHp,
      ammo: this.player.ammo,
      maxAmmo: this.player.maxAmmo,
      reloadRatio:
        this.player.reloadTimer > 0
          ? 1 - this.player.reloadTimer / this.player.reloadDuration
          : 0,
      turnPickRatio:
        1 - this.player.turnPickCooldown / this.player.turnPickMaxCooldown,
      missileRatio:
        1 - this.player.missileCooldown / this.player.missileMaxCooldown,
      armPunchReady: dist <= this.armPunchRange && this.player.armPunchCooldown <= 0,
      hasLOS,
      lockScreenPos: {
        x: enemyScreen.x,
        y: enemyScreen.y,
        visible: this.phase === 'playing' && this.enemy.alive,
        inRangePunch: dist <= this.armPunchRange,
      },
      stick: {
        active: this.input.state.active,
        mode: this.input.state.mode,
        originX: this.input.state.originX,
        originY: this.input.state.originY,
        currentX: this.input.state.currentX,
        currentY: this.input.state.currentY,
      },
      popups: projectedPopups,
    });
  }
}
