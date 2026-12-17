import * as THREE from 'three';
import { Arena } from './arena';
import { ATUnit } from './unit';
import { EnemyArchetype, EnemyProfile } from './types';

export interface EnemyAIOutput {
  desiredVel: THREE.Vector3;
  isDashing: boolean;
  isWalking: boolean;
  wantsFire: boolean;
  wantsArmPunch: boolean;
  wantsMissile: boolean;
  wantsTurnPickDir: THREE.Vector3 | null;
}

const PROFILES: Record<EnemyArchetype, EnemyProfile> = {
  standard: {
    archetype: 'standard',
    name: 'STANDARD AT',
    subtitle: '量産型・中近距離バランス機',
    hpBase: 90,
    speedMul: 0.94,
    fireInterval: 0.27,
    bulletDamage: 4.5,
    bulletSpeed: 29,
    spread: 0.12,
    spriteScale: 1.0,
  },
  sniper: {
    archetype: 'sniper',
    name: 'SNIPER AT',
    subtitle: '狙撃仕様・遠距離ライフル機',
    hpBase: 85,
    speedMul: 0.98,
    fireInterval: 1.15,
    bulletDamage: 13,
    bulletSpeed: 46,
    spread: 0.04,
    spriteScale: 1.02,
  },
  heavy: {
    archetype: 'heavy',
    name: 'HEAVY AT',
    subtitle: '砂漠重装型・肩ミサイル搭載',
    hpBase: 115,
    speedMul: 0.88,
    fireInterval: 0.26,
    bulletDamage: 5,
    bulletSpeed: 30,
    spread: 0.1,
    spriteScale: 1.06,
  },
  ace: {
    archetype: 'ace',
    name: 'RED SHOULDER ACE',
    subtitle: 'エースカスタム・突撃格闘＆ターンピック',
    hpBase: 125,
    speedMul: 1.12,
    fireInterval: 0.19,
    bulletDamage: 5,
    bulletSpeed: 33,
    spread: 0.095,
    spriteScale: 1.08,
  },
  boss: {
    archetype: 'boss',
    name: 'BOSS AT-810',
    subtitle: '重機関砲＆突撃格闘・決戦仕様ボス',
    hpBase: 165,
    speedMul: 1.1,
    fireInterval: 0.17,
    bulletDamage: 5.5,
    bulletSpeed: 34,
    spread: 0.095,
    spriteScale: 1.16,
  },
};

export function getEnemyProfile(round: number): EnemyProfile {
  const order: EnemyArchetype[] = ['standard', 'sniper', 'heavy', 'ace', 'boss'];
  const arch = order[(round - 1) % order.length];
  const base = PROFILES[arch];
  const loopTier = Math.floor((round - 1) / order.length);

  return {
    ...base,
    name: loopTier > 0 ? `${base.name} Mk.${loopTier + 1}` : base.name,
    hpBase: Math.round(base.hpBase + loopTier * 22),
    speedMul: Math.min(1.32, base.speedMul + loopTier * 0.05),
    fireInterval: Math.max(0.12, base.fireInterval - loopTier * 0.012),
    bulletDamage: base.bulletDamage + loopTier * 0.8,
  };
}

/**
 * 敵ATのAI（突撃ラッシュフェーズ＆格闘戦対応）
 */
export class EnemyAI {
  private strafeDir = 1;
  private strafeTimer = 1.8;
  private mode: 'flank' | 'cover' | 'engage' | 'rush' = 'flank';
  private modeTimer = 2.0;
  private coverTarget: THREE.Vector3 | null = null;
  private lastHp = 100;

  public reset(initialHp = 100): void {
    this.strafeDir = Math.random() > 0.5 ? 1 : -1;
    this.strafeTimer = 1.5 + Math.random() * 1.4;
    this.mode = 'flank';
    this.modeTimer = 2.0;
    this.coverTarget = null;
    this.lastHp = initialHp;
  }

  public update(
    dt: number,
    enemy: ATUnit,
    player: ATUnit,
    arena: Arena,
    profile: EnemyProfile
  ): EnemyAIOutput {
    const out: EnemyAIOutput = {
      desiredVel: new THREE.Vector3(),
      isDashing: false,
      isWalking: false,
      wantsFire: false,
      wantsArmPunch: false,
      wantsMissile: false,
      wantsTurnPickDir: null,
    };
    if (!enemy.alive || !player.alive) return out;

    const toPlayer = new THREE.Vector3().subVectors(player.pos, enemy.pos);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    const dirToPlayer = dist > 0.01 ? toPlayer.clone().divideScalar(dist) : new THREE.Vector3(0, 0, 1);

    const turnRate = Math.min(1, dt * (5.6 * profile.speedMul));
    enemy.facing.lerp(dirToPlayer, turnRate).normalize();

    const hasLOS = arena.hasLineOfSight(enemy.pos, player.pos);
    const tookDamage = enemy.hp < this.lastHp - 0.5;
    this.lastHp = enemy.hp;

    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = 1.4 + Math.random() * 1.4;
    }

    const side = new THREE.Vector3(-dirToPlayer.z * this.strafeDir, 0, dirToPlayer.x * this.strafeDir);

    // エース機（ace）＆ ボス（boss）は被弾時に時々ターンピック回避
    if (
      (profile.archetype === 'ace' || profile.archetype === 'boss') &&
      enemy.turnPickCooldown <= 0 &&
      tookDamage &&
      Math.random() < 0.45
    ) {
      this.strafeDir *= -1;
      out.wantsTurnPickDir = new THREE.Vector3(
        -dirToPlayer.z * this.strafeDir,
        0,
        dirToPlayer.x * this.strafeDir
      )
        .addScaledVector(dirToPlayer, 0.35)
        .normalize();
      return out;
    }

    const canRush =
      profile.archetype === 'standard' ||
      profile.archetype === 'ace' ||
      profile.archetype === 'boss';

    this.modeTimer -= dt;
    // 敵自身がリロード中は、一定確率で遮蔽物へ下がる（隙を作る）
    if (enemy.reloadTimer > 0 && this.mode !== 'cover' && this.mode !== 'rush') {
      if (canRush && dist < 8.5 && Math.random() < 0.45) {
        // 近いときはリロード中でも突撃パンチ狙い！
        this.mode = 'rush';
        this.modeTimer = 2.0;
      } else {
        this.mode = 'cover';
        this.modeTimer = 1.8;
        this.coverTarget = this.findCoverSpot(enemy.pos, player.pos, arena);
      }
    } else if (canRush && player.reloadTimer > 0.5 && this.mode !== 'rush' && dist < 14) {
      // プレイヤーがリロード中なら突撃（ラッシュ）を仕掛けてくる！
      this.mode = 'rush';
      this.modeTimer = 2.4;
    } else if (this.modeTimer <= 0) {
      if (canRush && Math.random() < (profile.archetype === 'standard' ? 0.38 : 0.52)) {
        this.mode = 'rush';
        this.modeTimer = 2.2 + Math.random() * 1.2;
      } else if (hasLOS && dist < 15 && Math.random() < 0.55) {
        this.mode = 'flank';
        this.modeTimer = 1.8 + Math.random() * 1.4;
      } else if (!hasLOS) {
        this.mode = 'engage';
        this.modeTimer = 2.0;
      } else {
        this.mode = Math.random() < 0.22 ? 'cover' : 'flank';
        this.modeTimer = 1.5 + Math.random() * 1.2;
        if (this.mode === 'cover') {
          this.coverTarget = this.findCoverSpot(enemy.pos, player.pos, arena);
        }
      }
    }

    const dashSpeed = 8.0 * profile.speedMul;
    const walkSpeed = 4.0 * profile.speedMul;
    const moveDir = new THREE.Vector3();

    if (this.mode === 'cover' && this.coverTarget) {
      const toCover = new THREE.Vector3().subVectors(this.coverTarget, enemy.pos);
      toCover.y = 0;
      if (toCover.length() > 1.0) {
        moveDir.copy(toCover.normalize());
        out.isDashing = true;
      } else {
        out.isWalking = true;
      }
    } else if (this.mode === 'rush') {
      // 突撃フェーズ：ローラーダッシュで一気に懐へ詰め寄る！
      moveDir.addScaledVector(dirToPlayer, dist > 2.6 ? 1.0 : 0.2);
      moveDir.addScaledVector(side, 0.38);
      out.isDashing = true;
    } else if (profile.archetype === 'sniper') {
      // スナイパー：遠距離を維持（後退距離を控えめにして追い詰めやすく）
      if (!hasLOS) {
        moveDir.addScaledVector(side, 0.9);
        moveDir.addScaledVector(dirToPlayer, 0.35);
        out.isDashing = true;
      } else if (dist < 10.5) {
        moveDir.addScaledVector(dirToPlayer, -0.78);
        moveDir.addScaledVector(side, 0.7);
        out.isDashing = true;
      } else {
        moveDir.addScaledVector(side, 0.7);
        out.isWalking = true;
      }
    } else if (profile.archetype === 'heavy') {
      // 重装砲撃型：中距離を維持
      if (!hasLOS) {
        moveDir.addScaledVector(dirToPlayer, 0.65);
        moveDir.addScaledVector(side, 0.85);
        out.isDashing = true;
      } else if (dist < 7.8) {
        moveDir.addScaledVector(dirToPlayer, -0.6);
        moveDir.addScaledVector(side, 0.85);
        out.isDashing = true;
      } else {
        moveDir.addScaledVector(side, 0.85);
        out.isWalking = true;
      }
    } else {
      // standard / ace / boss：近づいても逃げにくく（後退閾値3.0）、積極的に詰める
      if (!hasLOS) {
        moveDir.addScaledVector(dirToPlayer, 0.82);
        moveDir.addScaledVector(side, 0.75);
        out.isDashing = true;
      } else if (dist > 10.5) {
        moveDir.addScaledVector(dirToPlayer, 0.88);
        moveDir.addScaledVector(side, 0.55);
        out.isDashing = true;
      } else if (dist < 3.0) {
        moveDir.addScaledVector(dirToPlayer, -0.5);
        moveDir.addScaledVector(side, 0.95);
        out.isDashing = true;
      } else {
        moveDir.addScaledVector(side, 0.95);
        moveDir.addScaledVector(dirToPlayer, 0.35);
        out.isDashing = this.mode === 'flank' || profile.archetype !== 'standard';
        out.isWalking = !out.isDashing;
      }
    }

    // 進行方向の遮蔽物回避
    if (moveDir.lengthSq() > 0.01) {
      moveDir.normalize();
      const probeX = enemy.pos.x + moveDir.x * 2.1;
      const probeZ = enemy.pos.z + moveDir.z * 2.1;
      if (arena.isPointInsideObstacle(probeX, probeZ, enemy.radius + 0.25)) {
        const perp = new THREE.Vector3(-moveDir.z * this.strafeDir, 0, moveDir.x * this.strafeDir);
        moveDir.lerp(perp, 0.85).normalize();
      }
    }

    const targetSpd = out.isDashing ? dashSpeed : out.isWalking ? walkSpeed : 0;
    out.desiredVel.copy(moveDir).multiplyScalar(targetSpd);

    const maxRange = profile.archetype === 'sniper' ? 26 : 21;
    if (hasLOS && dist < maxRange && enemy.reloadTimer <= 0) {
      out.wantsFire = true;
    }

    // standard / ace / boss は至近距離でアームパンチを仕掛ける！
    if (canRush && dist <= 4.5 && enemy.armPunchCooldown <= 0) {
      out.wantsArmPunch = true;
    }

    // 重装型・エース・ボスは肩ミサイル
    if (
      (profile.archetype === 'heavy' ||
        profile.archetype === 'ace' ||
        profile.archetype === 'boss') &&
      dist >= 8.0 &&
      dist <= 22 &&
      enemy.missileCooldown <= 0
    ) {
      out.wantsMissile = true;
    }

    return out;
  }

  private findCoverSpot(
    enemyPos: THREE.Vector3,
    playerPos: THREE.Vector3,
    arena: Arena
  ): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null;
    let bestScore = Infinity;

    for (const obs of arena.obstacles) {
      const cx = (obs.minX + obs.maxX) * 0.5;
      const cz = (obs.minZ + obs.maxZ) * 0.5;
      const awayX = cx - playerPos.x;
      const awayZ = cz - playerPos.z;
      const len = Math.hypot(awayX, awayZ) || 1;
      const halfSpan = Math.max(obs.maxX - obs.minX, obs.maxZ - obs.minZ) * 0.5 + 1.5;
      const cand = new THREE.Vector3(cx + (awayX / len) * halfSpan, 0, cz + (awayZ / len) * halfSpan);

      if (arena.isPointInsideObstacle(cand.x, cand.z, 1.0)) continue;
      if (arena.hasLineOfSight(cand, playerPos)) continue;

      const d = cand.distanceTo(enemyPos);
      if (d < bestScore) {
        bestScore = d;
        best = cand;
      }
    }

    return best;
  }
}
