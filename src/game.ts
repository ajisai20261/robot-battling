import * as THREE from 'three';
import { Arena } from './arena';
import { EffectsManager } from './effects';
import { ATUnit } from './unit';
import { LoadedSpriteBank, loadATSprites } from './sprites';
import { OneHandInput } from './input';
import { EnemyAI, getEnemyProfile } from './ai';
import { SoundEngine } from './audio';
import { DamagePopup, EnemyProfile, ExplosiveBarrel, GamePhase } from './types';

export interface HUDCallbacks {
  onStateChange: (phase: GamePhase, round: number, profile: EnemyProfile, reason?: string) => void;
  onHUDUpdate: (data: HUDData) => void;
}

export interface HUDData {
  round: number;
  enemyName: string;
  timeLeft: number;
  playerHp: number;
  playerMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
  ammo: number;
  maxAmmo: number;
  reloadRatio: number;
  turnPickRatio: number;
  missileRatio: number;
  armPunchReady: boolean;
  hasLOS: boolean;
  lockScreenPos: { x: number; y: number; visible: boolean; inRangePunch: boolean; enemyReloading: boolean };
  offscreenIndicator: {
    visible: boolean;
    x: number;
    y: number;
    angleDeg: number;
    distanceMeters: number;
  };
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
  private readonly sound = new SoundEngine();
  private readonly input: OneHandInput;
  private readonly hudCallbacks: HUDCallbacks;

  private spriteBank!: LoadedSpriteBank;
  private player!: ATUnit;
  private enemy!: ATUnit;
  private currentProfile: EnemyProfile = getEnemyProfile(1);

  private phase: GamePhase = 'title';
  private paused = false;
  private round = 1;
  private timeLeft = 60;
  private endDelayTimer = 0;
  private pendingPhase: GamePhase | null = null;
  private pendingReason = '';
  private slowMoTimer = 0;

  // カメラ制御（クォータービュー）
  private readonly frustumSize = 24;
  private readonly camOffset = new THREE.Vector3(11, 22, 18);
  private readonly camLookAhead = new THREE.Vector3(0, 0, -4.4);
  private readonly camTarget = new THREE.Vector3();
  private readonly camRightXZ = new THREE.Vector3();
  private readonly camForwardXZ = new THREE.Vector3();
  private readonly camToCameraXZ = new THREE.Vector3();
  private shakeTime = 0;
  private shakeIntensity = 0;

  // コンバット定数
  private readonly armPunchRange = 5.6;
  private readonly popups: DamagePopup[] = [];

  private lastTime = 0;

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
      onFlick: (sx, sy) => {
        this.sound.unlock();
        this.handleFlick(sx, sy);
      },
      onTap: () => {
        this.sound.unlock();
        this.handleTap();
      },
    });

    container.addEventListener('pointerdown', () => this.sound.unlock(), { passive: true });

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
    this.spriteBank = await loadATSprites();
    this.player = new ATUnit(true, this.spriteBank.player, 100);
    this.enemy = new ATUnit(false, this.spriteBank.enemies.standard, 100);
    this.scene.add(this.player.group);
    this.scene.add(this.enemy.group);

    this.setupRound(1);
    this.phase = 'title';
    this.hudCallbacks.onStateChange(this.phase, this.round, this.currentProfile);

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public getSoundEngine(): SoundEngine {
    return this.sound;
  }

  public getEnemyPreviewUrls(archetype: EnemyProfile['archetype']): { front: string; back: string } {
    const pair = this.spriteBank?.enemies[archetype];
    return {
      front: pair?.frontPreviewUrl ?? '',
      back: pair?.backPreviewUrl ?? '',
    };
  }

  public toggleMute(): boolean {
    this.sound.unlock();
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    return next;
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
      this.sound.updateRoller(0);
    }
  }

  public startNewGame(): void {
    this.sound.unlock();
    this.round = 1;
    this.setupRound(this.round);
    this.phase = 'playing';
    this.paused = false;
    this.hudCallbacks.onStateChange(this.phase, this.round, this.currentProfile);
  }

  public nextBattle(): void {
    this.sound.unlock();
    this.round += 1;
    this.setupRound(this.round);
    this.phase = 'playing';
    this.paused = false;
    this.hudCallbacks.onStateChange(this.phase, this.round, this.currentProfile);
  }

  public retryBattle(): void {
    this.sound.unlock();
    this.setupRound(this.round);
    this.phase = 'playing';
    this.paused = false;
    this.hudCallbacks.onStateChange(this.phase, this.round, this.currentProfile);
  }

  private setupRound(round: number): void {
    this.effects.clear();
    this.arena.resetBarrels();
    this.popups.length = 0;
    this.input.reset();

    this.currentProfile = getEnemyProfile(round);
    this.enemy.setSprites(this.spriteBank.enemies[this.currentProfile.archetype]);
    this.enemy.setVisualScale(this.currentProfile.spriteScale);
    this.enemyAI.reset(this.currentProfile.hpBase);

    this.player.reset(0, 18.5, -1, 125);
    this.enemy.reset(0, -18.5, 1, this.currentProfile.hpBase);
    // 敵ミサイルは開幕4.5秒後に初回発射可能に
    this.enemy.missileCooldown = 4.5;

    this.timeLeft = 60;
    this.endDelayTimer = 0;
    this.slowMoTimer = 0;
    this.pendingPhase = null;
    this.pendingReason = '';
    this.sound.updateRoller(0);

    this.camTarget.copy(this.player.pos).add(this.camLookAhead);
    this.updateCamera(1);
  }

  private screenDirToWorldXZ(sx: number, sy: number): THREE.Vector3 {
    const v = new THREE.Vector3();
    v.addScaledVector(this.camRightXZ, sx);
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

    this.executeTurnPick(this.player, worldDir);
  }

  private executeTurnPick(unit: ATUnit, worldDir: THREE.Vector3): void {
    unit.vel.copy(worldDir).multiplyScalar(22.5);
    unit.facing.copy(worldDir);
    unit.turnPickCooldown = unit.turnPickMaxCooldown;
    unit.turnPickBurstTimer = 0.22;

    this.effects.spawnTurnPickSparks(unit.pos, worldDir);
    this.sound.playTurnPick();
    if (unit.isPlayer) {
      this.triggerShake(0.12, 0.22);
      this.spawnPopup('TURN PICK!', unit.pos, false, '#ffd166');
    } else {
      this.spawnPopup('EVADE!', unit.pos, false, '#ff8fa3');
    }
  }

  /** 【シングルタップ】コンテキスト攻撃（至近距離＝アームパンチ / 遠距離＝肩ミサイル） */
  private handleTap(): void {
    if (this.phase !== 'playing' || this.paused || !this.player.alive || !this.enemy.alive) return;

    const toEnemy = new THREE.Vector3().subVectors(this.enemy.pos, this.player.pos);
    toEnemy.y = 0;
    const dist = toEnemy.length();
    const dirToEnemy = dist > 0.01 ? toEnemy.clone().divideScalar(dist) : this.player.facing.clone();

    if (dist <= this.armPunchRange) {
      this.executeArmPunch(this.player, this.enemy, dirToEnemy, 42);
    } else if (this.player.missileCooldown <= 0) {
      this.executeMissile(this.player, dirToEnemy, 34);
    }
  }

  private executeArmPunch(attacker: ATUnit, target: ATUnit, dir: THREE.Vector3, baseDmg: number): void {
    if (attacker.armPunchCooldown > 0) return;
    attacker.armPunchCooldown = attacker.isPlayer ? 0.9 : 2.1;
    attacker.armPunchLungeTimer = 0.16;
    attacker.facing.copy(dir);
    attacker.vel.copy(dir).multiplyScalar(attacker.isPlayer ? 18.5 : 14);

    this.effects.spawnArmPunchEffect(attacker.pos, dir);
    this.sound.playArmPunch();
    this.triggerShake(0.18, 0.42);

    const isCrit = !target.isPlayer && this.isFlankOrBackHit(target, attacker.pos);
    const dmg = Math.round(baseDmg * (isCrit ? 1.5 : 1));
    this.applyDamage(target, dmg, isCrit, 'ARM PUNCH!');
    target.vel.addScaledVector(dir, 17);

    // プレイヤーのアームパンチ命中時ボーナス：マシンガン即座にフルリロード！
    if (attacker.isPlayer && (attacker.ammo < attacker.maxAmmo || attacker.reloadTimer > 0)) {
      attacker.ammo = attacker.maxAmmo;
      attacker.reloadTimer = 0;
      this.sound.playReloadDone();
      this.spawnPopup('INSTANT RELOAD!', attacker.pos, false, '#90e084');
    }

    // 近くにあるドラム缶も吹き飛ばして誘爆させる
    const punchPoint = attacker.pos.clone().addScaledVector(dir, 1.8);
    for (const b of this.arena.barrels) {
      if (b.alive && b.pos.distanceTo(punchPoint) <= 2.2) {
        this.damageBarrel(b, 20);
      }
    }
  }

  private executeMissile(attacker: ATUnit, dir: THREE.Vector3, damage: number): void {
    attacker.missileCooldown = attacker.isPlayer ? attacker.missileMaxCooldown : 8.5;
    attacker.facing.copy(dir);
    const origin = new THREE.Vector3(attacker.pos.x, 1.85, attacker.pos.z);
    this.effects.spawnMissile(attacker.isPlayer ? 'player' : 'enemy', origin, dir, damage, attacker.isPlayer ? 17.0 : 12.2);
    this.effects.spawnMuzzleFlash(origin);
    this.sound.playMissileLaunch();
    if (attacker.isPlayer) {
      this.triggerShake(0.1, 0.18);
      this.spawnPopup('MISSILE!', attacker.pos, false, '#7bdff2');
    } else {
      this.spawnPopup('ENEMY MISSILE!', attacker.pos, false, '#ff758f');
    }
  }

  /** 爆発ドラム缶のダメージ＆連鎖誘爆 */
  private damageBarrel(barrel: ExplosiveBarrel, dmg: number): void {
    if (!barrel.alive) return;
    barrel.hp -= dmg;
    if (barrel.hp > 0) {
      this.effects.spawnImpactSparks(new THREE.Vector3(barrel.pos.x, 0.8, barrel.pos.z), undefined, 6, 0.9);
      this.sound.playRicochet();
      return;
    }

    // 誘爆！
    barrel.alive = false;
    barrel.mesh.visible = false;
    const blastPos = barrel.pos.clone();
    this.effects.spawnExplosion(blastPos, true);
    this.sound.playExplosion(true);
    this.triggerShake(0.32, 0.65);
    this.spawnPopup('BARREL BLAST!', blastPos, true, '#ff9f1c');

    const blastRadius = 4.9;
    const units = [this.player, this.enemy];
    for (const u of units) {
      if (!u.alive) continue;
      const d = u.pos.distanceTo(blastPos);
      if (d <= blastRadius) {
        const falloff = 1 - (d / blastRadius) * 0.4;
        const blastDmg = Math.round(38 * falloff);
        const pushDir = new THREE.Vector3().subVectors(u.pos, blastPos).setY(0);
        if (pushDir.lengthSq() > 1e-4) {
          pushDir.normalize();
          u.vel.addScaledVector(pushDir, 14 * falloff);
        }
        this.applyDamage(u, blastDmg, false, 'BLAST');
      }
    }

    // 他のドラム缶への連鎖誘爆
    for (const other of this.arena.barrels) {
      if (other.alive && other.pos.distanceTo(blastPos) <= blastRadius) {
        this.damageBarrel(other, 99);
      }
    }
  }

  private isFlankOrBackHit(target: ATUnit, attackerPos: THREE.Vector3): boolean {
    const toAttacker = new THREE.Vector3().subVectors(attackerPos, target.pos);
    toAttacker.y = 0;
    if (toAttacker.lengthSq() < 1e-5) return false;
    toAttacker.normalize();
    const dot = target.facing.x * toAttacker.x + target.facing.z * toAttacker.z;
    return dot < 0.5;
  }

  private applyDamage(target: ATUnit, amount: number, critical: boolean, customLabel?: string): void {
    if (!target.alive) return;
    target.takeDamage(amount);
    this.sound.playHit(critical);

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
      this.effects.spawnExplosion(target.pos, true);
      this.sound.playExplosion(true);
      this.sound.updateRoller(0);
      this.triggerShake(0.45, 0.85);
      this.slowMoTimer = 0.55;
      this.pendingPhase = target.isPlayer ? 'defeat' : 'victory';
      this.pendingReason = target.isPlayer ? 'AT DESTROYED' : 'TARGET DESTROYED';
      this.endDelayTimer = 1.4;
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
    requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (!this.paused) {
      let dt = rawDt;
      if (this.slowMoTimer > 0) {
        this.slowMoTimer -= rawDt;
        dt = rawDt * 0.35;
      }
      this.update(dt, rawDt);
    }
    this.render();
    this.emitHUD();
  };

  private update(dt: number, rawDt: number): void {
    if (this.pendingPhase) {
      this.endDelayTimer -= rawDt;
      this.effects.updateParticles(dt);
      this.updatePopups(dt);
      this.updateCamera(dt);
      if (this.endDelayTimer <= 0) {
        this.phase = this.pendingPhase;
        this.pendingPhase = null;
        this.hudCallbacks.onStateChange(this.phase, this.round, this.currentProfile, this.pendingReason);
      }
      return;
    }

    if (this.phase !== 'playing') {
      this.sound.updateRoller(0);
      this.updateCamera(dt);
      this.effects.updateParticles(dt);
      this.player.updateVisuals(dt, this.camera, this.camRightXZ, this.camToCameraXZ, false, false, false);
      this.enemy.updateVisuals(dt, this.camera, this.camRightXZ, this.camToCameraXZ, false, false, false);
      return;
    }

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.sound.updateRoller(0);
      if (this.player.hp > this.enemy.hp) {
        this.phase = 'victory';
        this.hudCallbacks.onStateChange(this.phase, this.round, this.currentProfile, 'TIME UP - DECISION WIN');
      } else {
        this.phase = 'defeat';
        this.hudCallbacks.onStateChange(this.phase, this.round, this.currentProfile, 'TIME UP');
      }
      return;
    }

    this.tickUnitTimers(this.player, dt);
    this.tickUnitTimers(this.enemy, dt);

    const pMove = this.updatePlayerMovement(dt);

    // ローラーダッシュ走行音
    const dashIntensity = pMove.isDashing ? Math.min(1, this.player.vel.length() / 11) : 0;
    this.sound.updateRoller(dashIntensity);

    const aiOut = this.enemyAI.update(dt, this.enemy, this.player, this.arena, this.currentProfile);
    if (aiOut.wantsTurnPickDir) {
      this.executeTurnPick(this.enemy, aiOut.wantsTurnPickDir);
    }
    this.updateEnemyMovement(dt, aiOut);

    // 敵の特殊攻撃（アームパンチ / 肩ミサイル）
    if (this.enemy.alive && this.player.alive) {
      const toP = new THREE.Vector3().subVectors(this.player.pos, this.enemy.pos).setY(0);
      const dirToP = toP.lengthSq() > 1e-4 ? toP.normalize() : this.enemy.facing.clone();
      if (aiOut.wantsArmPunch) {
        this.executeArmPunch(this.enemy, this.player, dirToP, 16);
      } else if (aiOut.wantsMissile) {
        this.executeMissile(this.enemy, dirToP, 16);
      }
    }

    this.resolveUnitSeparation();

    // 自動ロックオン＆自動射撃（プレイヤー）
    const playerHasLOS =
      this.player.alive && this.enemy.alive && this.arena.hasLineOfSight(this.player.pos, this.enemy.pos);
    if (playerHasLOS) {
      this.tryFireMachineGun(this.player, this.enemy, 7.5, 0.145, 0.035, 40);
    }

    // 敵射撃（アーキタイプ別の弾速・精度・連射間隔を適用）
    if (aiOut.wantsFire && this.enemy.alive && this.player.alive) {
      this.tryFireMachineGun(
        this.enemy,
        this.player,
        this.currentProfile.bulletDamage,
        this.currentProfile.fireInterval,
        this.currentProfile.spread,
        this.currentProfile.bulletSpeed
      );
    }

    this.updateProjectiles(dt);
    this.effects.updateParticles(dt);
    this.updatePopups(dt);
    this.updateCamera(dt);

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
        if (u.isPlayer) {
          this.sound.playReloadDone();
        }
      }
    }
  }

  private updatePlayerMovement(dt: number): { isWalking: boolean; isDashing: boolean } {
    const p = this.player;
    if (!p.alive) return { isWalking: false, isDashing: false };

    let isWalking = false;
    let isDashing = false;

    if (p.turnPickBurstTimer > 0) {
      p.vel.multiplyScalar(Math.pow(0.25, dt));
      isDashing = true;
    } else if (p.armPunchLungeTimer > 0) {
      p.vel.multiplyScalar(Math.pow(0.15, dt));
    } else if (this.input.state.active && this.input.state.mode !== 'idle') {
      const worldDir = this.screenDirToWorldXZ(this.input.state.screenDirX, this.input.state.screenDirY);

      if (this.input.state.mode === 'walk') {
        isWalking = true;
        const walkSpeed = 4.4 * (0.55 + 0.45 * this.input.state.magnitude);
        const targetVel = worldDir.clone().multiplyScalar(walkSpeed);
        p.vel.lerp(targetVel, Math.min(1, dt * 14));
      } else {
        isDashing = true;
        const dashSpeed = 11.4;
        const targetVel = worldDir.clone().multiplyScalar(dashSpeed);
        p.vel.lerp(targetVel, Math.min(1, dt * 4.2));
      }

      if (this.enemy.alive && this.arena.hasLineOfSight(p.pos, this.enemy.pos)) {
        const toEnemy = new THREE.Vector3().subVectors(this.enemy.pos, p.pos).setY(0).normalize();
        p.facing.lerp(toEnemy, Math.min(1, dt * 12)).normalize();
      } else {
        p.facing.lerp(worldDir, Math.min(1, dt * 10)).normalize();
      }
    } else {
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

    if (p.shouldSpawnDust(dt, isDashing)) {
      this.effects.spawnDust(p.pos, p.vel.clone().normalize());
    }

    return { isWalking, isDashing };
  }

  private updateEnemyMovement(dt: number, aiOut: { desiredVel: THREE.Vector3; isDashing: boolean }): void {
    const e = this.enemy;
    if (!e.alive) return;

    if (e.turnPickBurstTimer > 0) {
      e.vel.multiplyScalar(Math.pow(0.25, dt));
    } else if (e.armPunchLungeTimer > 0) {
      e.vel.multiplyScalar(Math.pow(0.15, dt));
    } else {
      const lerpRate = aiOut.isDashing ? 4.4 : 10.0;
      e.vel.lerp(aiOut.desiredVel, Math.min(1, dt * lerpRate));
    }

    e.pos.addScaledVector(e.vel, dt);
    this.arena.resolveCircleCollision(e.pos, e.vel, e.radius);

    if (e.shouldSpawnDust(dt, aiOut.isDashing || e.turnPickBurstTimer > 0)) {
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
    spread: number,
    bulletSpeed: number
  ): void {
    if (shooter.reloadTimer > 0 || shooter.fireCooldown > 0) return;

    const toTarget = new THREE.Vector3().subVectors(target.pos, shooter.pos);
    toTarget.y = 0;
    if (toTarget.lengthSq() < 1e-4) return;
    toTarget.normalize();

    shooter.facing.copy(toTarget);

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
      bulletSpeed
    );
    this.sound.playMachineGun(shooter.isPlayer);

    shooter.fireCooldown = interval;
    shooter.ammo -= 1;
    if (shooter.ammo <= 0) {
      shooter.reloadTimer = shooter.reloadDuration;
      if (!shooter.isPlayer) {
        this.spawnPopup('RELOAD!', shooter.pos, false, '#ffd166');
      }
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

      if (pr.kind === 'missile' && target.alive) {
        const desired = new THREE.Vector3(
          target.pos.x - pr.pos.x,
          1.15 - pr.pos.y,
          target.pos.z - pr.pos.z
        ).normalize();
        const currentDir = pr.vel.clone().normalize();
        currentDir.lerp(desired, Math.min(1, dt * (pr.owner === 'player' ? 3.1 : 2.1))).normalize();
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
          this.sound.playExplosion(false);
          this.triggerShake(0.14, 0.28);
        } else {
          this.effects.spawnImpactSparks(hitPos, normal, 7, 0.85);
          this.sound.playRicochet();
        }
        this.effects.removeProjectileAt(i);
        continue;
      }

      // 2. 爆発ドラム缶との衝突判定
      let hitBarrel = false;
      for (const b of this.arena.barrels) {
        if (!b.alive) continue;
        const hitR = b.radius + (pr.kind === 'missile' ? 0.5 : 0.22);
        const dx = pr.pos.x - b.pos.x;
        const dz = pr.pos.z - b.pos.z;
        if (dx * dx + dz * dz <= hitR * hitR) {
          this.damageBarrel(b, pr.kind === 'missile' ? 99 : pr.damage);
          this.effects.removeProjectileAt(i);
          hitBarrel = true;
          break;
        }
      }
      if (hitBarrel) continue;

      // 3. 機体との命中判定
      if (target.alive) {
        const hitRadius = target.radius + (pr.kind === 'missile' ? 0.55 : 0.25);
        const dx = pr.pos.x - target.pos.x;
        const dz = pr.pos.z - target.pos.z;
        if (dx * dx + dz * dz <= hitRadius * hitRadius) {
          const hitOrigin = pr.pos.clone().sub(pr.vel);
          const isCrit = !target.isPlayer && this.isFlankOrBackHit(target, hitOrigin);
          const finalDmg = Math.round(pr.damage * (isCrit ? 1.5 : 1));

          if (pr.kind === 'missile') {
            this.effects.spawnExplosion(pr.pos, false);
            this.sound.playExplosion(false);
            this.triggerShake(0.2, 0.4);
          } else {
            this.effects.spawnImpactSparks(
              pr.pos,
              pr.vel.clone().negate().normalize(),
              isCrit ? 12 : 6,
              isCrit ? 1.2 : 0.9
            );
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
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 640;
    const dist = this.player.pos.distanceTo(this.enemy.pos);
    const hasLOS =
      this.player.alive &&
      this.enemy.alive &&
      this.arena.hasLineOfSight(this.player.pos, this.enemy.pos);

    const enemyScreen = this.projectToScreen(
      new THREE.Vector3(this.enemy.pos.x, 1.3, this.enemy.pos.z)
    );

    // 敵が画面外かどうかを判定して、画面端の方向マーカーを計算
    const padX = 28;
    const padTop = 94;
    const padBottom = 132;
    const isOffscreen =
      this.phase === 'playing' &&
      this.enemy.alive &&
      (enemyScreen.x < 16 ||
        enemyScreen.x > w - 16 ||
        enemyScreen.y < 64 ||
        enemyScreen.y > h - 105);

    let indX = w * 0.5;
    let indY = h * 0.5;
    let angleDeg = 0;

    if (isOffscreen) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const dx = enemyScreen.x - cx;
      const dy = enemyScreen.y - cy;
      angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

      const halfW = w * 0.5 - padX;
      const topLim = -(cy - padTop);
      const botLim = h - padBottom - cy;

      let scale = Infinity;
      if (dx > 1e-4) scale = Math.min(scale, halfW / dx);
      else if (dx < -1e-4) scale = Math.min(scale, -halfW / dx);
      if (dy > 1e-4) scale = Math.min(scale, botLim / dy);
      else if (dy < -1e-4) scale = Math.min(scale, topLim / dy);

      if (!Number.isFinite(scale)) scale = 0;
      indX = cx + dx * scale;
      indY = cy + dy * scale;
    }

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
      enemyName: this.currentProfile.name,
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
        visible: this.phase === 'playing' && this.enemy.alive && !isOffscreen,
        inRangePunch: dist <= this.armPunchRange,
        enemyReloading: this.enemy.reloadTimer > 0,
      },
      offscreenIndicator: {
        visible: isOffscreen,
        x: indX,
        y: indY,
        angleDeg,
        distanceMeters: Math.round(dist * 1.5),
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
