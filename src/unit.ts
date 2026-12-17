import * as THREE from 'three';
import { SpritePair } from './sprites';

export class ATUnit {
  public readonly isPlayer: boolean;
  public readonly group = new THREE.Group();
  public readonly spriteMesh: THREE.Mesh;
  public readonly shadowMesh: THREE.Mesh;
  private readonly spriteMat: THREE.MeshBasicMaterial;
  private sprites: SpritePair;
  private lockRing: THREE.Mesh | null = null;

  public pos = new THREE.Vector3();
  public vel = new THREE.Vector3();
  /** XZ平面の機体正面方向（正規化） */
  public facing = new THREE.Vector3(0, 0, -1);

  public readonly radius = 0.85;
  public hp: number;
  public maxHp: number;
  public alive = true;

  // 武装状態
  public ammo = 20;
  public readonly maxAmmo = 20;
  public reloadTimer = 0;
  public readonly reloadDuration: number;
  public fireCooldown = 0;

  // スキル・状態タイマー
  public turnPickCooldown = 0;
  public readonly turnPickMaxCooldown = 2.5;
  public turnPickBurstTimer = 0;

  public missileCooldown = 0;
  public readonly missileMaxCooldown = 8.0;

  public armPunchCooldown = 0;
  public armPunchLungeTimer = 0;

  // アニメーション用
  private bobPhase = 0;
  private tiltAngle = 0;
  private hitFlashTimer = 0;
  private dustTimer = 0;

  private readonly baseColor: THREE.Color;
  private readonly spriteHeight = 2.45;
  private readonly spriteWidth = 2.45;
  private visualScale = 1.0;

  constructor(isPlayer: boolean, sprites: SpritePair, maxHp = 100) {
    this.isPlayer = isPlayer;
    this.sprites = sprites;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.reloadDuration = isPlayer ? 2.8 : 3.2;
    this.baseColor = new THREE.Color(isPlayer ? 0xffffff : 0xf4e4dc);

    // 2Dスプライト（PlaneGeometry + ビルボード同期）
    const geo = new THREE.PlaneGeometry(this.spriteWidth, this.spriteHeight);
    this.spriteMat = new THREE.MeshBasicMaterial({
      map: sprites.front,
      transparent: true,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      color: this.baseColor.clone(),
    });
    this.spriteMesh = new THREE.Mesh(geo, this.spriteMat);
    this.spriteMesh.position.y = this.spriteHeight * 0.5;
    this.group.add(this.spriteMesh);

    // 足元の丸影（y = 0.02）
    const shadowGeo = new THREE.CircleGeometry(0.95, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = 0.02;
    this.group.add(this.shadowMesh);

    // 敵機にはロックオンマーカー用の赤いリングを用意
    if (!isPlayer) {
      const ringGeo = new THREE.RingGeometry(1.12, 1.32, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff2a2a,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.lockRing = new THREE.Mesh(ringGeo, ringMat);
      this.lockRing.rotation.x = -Math.PI / 2;
      this.lockRing.position.y = 0.05;
      this.group.add(this.lockRing);
    }
  }

  public setVisualScale(scale: number): void {
    this.visualScale = scale;
    this.spriteMesh.scale.y = scale;
    this.shadowMesh.scale.setScalar(scale);
  }

  public setSprites(sprites: SpritePair): void {
    this.sprites = sprites;
    this.spriteMat.map = sprites.front;
    this.spriteMat.needsUpdate = true;
  }

  public reset(x: number, z: number, facingZ: number, maxHp: number): void {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    this.facing.set(0, 0, facingZ).normalize();
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.alive = true;
    this.ammo = this.maxAmmo;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.turnPickCooldown = 0;
    this.turnPickBurstTimer = 0;
    this.missileCooldown = 0;
    this.armPunchCooldown = 0;
    this.armPunchLungeTimer = 0;
    this.bobPhase = 0;
    this.tiltAngle = 0;
    this.hitFlashTimer = 0;
    this.dustTimer = 0;
    this.group.visible = true;
    this.group.position.copy(this.pos);
    this.spriteMat.color.copy(this.baseColor);
  }

  public takeDamage(amount: number): void {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashTimer = 0.1;
    if (this.hp <= 0) {
      this.alive = false;
      this.group.visible = false;
    }
  }

  /**
   * 銃口（射撃開始点）のワールド座標
   */
  public getMuzzlePosition(): THREE.Vector3 {
    return new THREE.Vector3(
      this.pos.x + this.facing.x * 0.9,
      1.2,
      this.pos.z + this.facing.z * 0.9
    );
  }

  /**
   * ダスト生成タイミング判定
   */
  public shouldSpawnDust(dt: number, isDashing: boolean): boolean {
    if (!isDashing || this.vel.lengthSq() < 12) {
      this.dustTimer = 0;
      return false;
    }
    this.dustTimer -= dt;
    if (this.dustTimer <= 0) {
      this.dustTimer = 0.055;
      return true;
    }
    return false;
  }

  /**
   * 毎フレームの見た目更新（カメラ同期、向きによるテクスチャ切替・左右反転、ボビング、ダッシュ傾き）
   */
  public updateVisuals(
    dt: number,
    camera: THREE.Camera,
    camRightXZ: THREE.Vector3,
    camToCameraXZ: THREE.Vector3,
    isWalking: boolean,
    isDashing: boolean,
    lockedOn = false
  ): void {
    this.group.position.set(this.pos.x, 0, this.pos.z);

    // 1. カメラの向きと同期（ビルボード）
    this.spriteMesh.quaternion.copy(camera.quaternion);

    // 2. 向き（手前/奥、右/左）に応じてテクスチャ切替と左右反転
    const frontDot = this.facing.x * camToCameraXZ.x + this.facing.z * camToCameraXZ.z;
    const rightDot = this.facing.x * camRightXZ.x + this.facing.z * camRightXZ.z;

    const targetTex = frontDot >= 0 ? this.sprites.front : this.sprites.back;
    if (this.spriteMat.map !== targetTex) {
      this.spriteMat.map = targetTex;
      this.spriteMat.needsUpdate = true;
    }

    const flipX = rightDot >= 0 ? 1 : -1;
    this.spriteMesh.scale.x = flipX * this.visualScale;
    this.spriteMesh.scale.y = this.visualScale;

    // 3. 歩行ボビング（浅いドラッグ時）
    let bobY = 0;
    if (isWalking && this.vel.lengthSq() > 0.2) {
      this.bobPhase += dt * 13;
      bobY = Math.abs(Math.sin(this.bobPhase)) * 0.14;
    } else {
      this.bobPhase = 0;
    }
    this.spriteMesh.position.y = this.spriteHeight * this.visualScale * 0.5 + bobY;

    // 4. ローラーダッシュ時の進行方向への傾き
    let targetTilt = 0;
    if (isDashing || this.turnPickBurstTimer > 0) {
      const velRight = this.vel.x * camRightXZ.x + this.vel.z * camRightXZ.z;
      const clamped = Math.max(-1, Math.min(1, velRight / 11));
      // 画面右へ進むなら時計回り（負のZ回転）に少し傾ける
      targetTilt = -clamped * 0.16;
    }
    this.tiltAngle += (targetTilt - this.tiltAngle) * Math.min(1, dt * 12);
    this.spriteMesh.rotateZ(this.tiltAngle);

    // 5. 被弾フラッシュ
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this.spriteMat.color.setHex(0xff5555);
    } else {
      this.spriteMat.color.copy(this.baseColor);
    }

    // 6. ロックオンリングのアニメーション
    if (this.lockRing) {
      this.lockRing.visible = this.alive && lockedOn;
      if (this.lockRing.visible) {
        const pulse = 1 + Math.sin(performance.now() * 0.012) * 0.07;
        this.lockRing.scale.setScalar(pulse);
      }
    }
  }
}
