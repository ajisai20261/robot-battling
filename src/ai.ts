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
    subtitle: '量産型・中距離バトリング機',
    hpBase: 100,
    speedMul: 1.0,
    fireInterval: 0.22,
    bulletDamage: 6,
  },
  striker: {
    archetype: 'striker',
    name: 'STRIKER AT',
    subtitle: '近接格闘型・高速アームパンチ仕様',
    hpBase: 112,
    speedMul: 1.2,
    fireInterval: 0.24,
    bulletDamage: 6,
  },
  heavy: {
    archetype: 'heavy',
    name: 'HEAVY AT',
    subtitle: '重装砲撃型・肩ミサイル搭載機',
    hpBase: 135,
    speedMul: 0.92,
    fireInterval: 0.18,
    bulletDamage: 7,
  },
  ace: {
    archetype: 'ace',
    name: 'RED SHOULDER ACE',
    subtitle: 'エースカスタム・ターンピック回避＆全武装搭載',
    hpBase: 145,
    speedMul: 1.24,
    fireInterval: 0.17,
    bulletDamage: 7.5,
  },
};

export function getEnemyProfile(round: number): EnemyProfile {
  const order: EnemyArchetype[] = ['standard', 'striker', 'heavy', 'ace'];
  const arch = order[(round - 1) % order.length];
  const base = PROFILES[arch];
  const loopTier = Math.floor((round - 1) / order.length);

  return {
    ...base,
    name: loopTier > 0 ? `${base.name} Mk.${loopTier + 1}` : base.name,
    hpBase: Math.round(base.hpBase + loopTier * 25),
    speedMul: Math.min(1.42, base.speedMul + loopTier * 0.06),
    fireInterval: Math.max(0.13, base.fireInterval - loopTier * 0.015),
    bulletDamage: base.bulletDamage + loopTier * 1,
  };
}

/**
 * 敵ATのAI（アーキタイプ別に戦術変化）
 */
export class EnemyAI {
  private strafeDir = 1;
  private strafeTimer = 1.8;
  private mode: 'flank' | 'cover' | 'engage' = 'flank';
  private modeTimer = 2.0;
  private coverTarget: THREE.Vector3 | null = null;
  private lastHp = 100;

  public reset(initialHp = 100): void {
    this.strafeDir = Math.random() > 0.5 ? 1 : -1;
    this.strafeTimer = 1.4 + Math.random() * 1.4;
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

    const turnRate = Math.min(1, dt * (6.0 * profile.speedMul));
    enemy.facing.lerp(dirToPlayer, turnRate).normalize();

    const hasLOS = arena.hasLineOfSight(enemy.pos, player.pos);
    const tookDamage = enemy.hp < this.lastHp - 0.5;
    this.lastHp = enemy.hp;

    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = 1.3 + Math.random() * 1.4;
    }

    const side = new THREE.Vector3(-dirToPlayer.z * this.strafeDir, 0, dirToPlayer.x * this.strafeDir);

    // エース機（ace）は被弾時や至近距離でターンピック回避を行う
    if (
      profile.archetype === 'ace' &&
      enemy.turnPickCooldown <= 0 &&
      (tookDamage || dist < 5.5)
    ) {
      this.strafeDir *= -1;
      out.wantsTurnPickDir = new THREE.Vector3(
        -dirToPlayer.z * this.strafeDir,
        0,
        dirToPlayer.x * this.strafeDir
      )
        .addScaledVector(dirToPlayer, dist < 5.5 ? -0.45 : 0.25)
        .normalize();
      return out;
    }

    this.modeTimer -= dt;
    if (enemy.reloadTimer > 0 && this.mode !== 'cover' && profile.archetype !== 'striker') {
      this.mode = 'cover';
      this.modeTimer = 1.35;
      this.coverTarget = this.findCoverSpot(enemy.pos, player.pos, arena);
    } else if (this.modeTimer <= 0) {
      if (profile.archetype === 'striker') {
        this.mode = 'engage';
        this.modeTimer = 1.8;
      } else if (hasLOS && dist < 15 && Math.random() < 0.6) {
        this.mode = 'flank';
        this.modeTimer = 1.8 + Math.random() * 1.4;
      } else if (!hasLOS) {
        this.mode = 'engage';
        this.modeTimer = 2.0;
      } else {
        this.mode = Math.random() < 0.28 ? 'cover' : 'flank';
        this.modeTimer = 1.5 + Math.random() * 1.2;
        if (this.mode === 'cover') {
          this.coverTarget = this.findCoverSpot(enemy.pos, player.pos, arena);
        }
      }
    }

    const dashSpeed = 8.4 * profile.speedMul;
    const walkSpeed = 4.2 * profile.speedMul;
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
    } else if (profile.archetype === 'striker') {
      // 近接格闘型：高速ローラーダッシュで斜めから詰め寄る
      moveDir.addScaledVector(dirToPlayer, dist > 3.2 ? 0.95 : 0.2);
      moveDir.addScaledVector(side, 0.55);
      out.isDashing = true;
    } else if (profile.archetype === 'heavy') {
      // 重装砲撃型：中〜遠距離を保ちつつ制圧射撃
      if (!hasLOS) {
        moveDir.addScaledVector(dirToPlayer, 0.65);
        moveDir.addScaledVector(side, 0.85);
        out.isDashing = true;
      } else if (dist < 10.5) {
        moveDir.addScaledVector(dirToPlayer, -0.7);
        moveDir.addScaledVector(side, 0.8);
        out.isDashing = true;
      } else {
        moveDir.addScaledVector(side, 0.9);
        out.isWalking = true;
      }
    } else {
      // standard / ace：理想距離を保ちつつ側面へ回り込む
      if (!hasLOS) {
        moveDir.addScaledVector(dirToPlayer, 0.72);
        moveDir.addScaledVector(side, 0.85);
        out.isDashing = true;
      } else if (dist > 13.5) {
        moveDir.addScaledVector(dirToPlayer, 0.8);
        moveDir.addScaledVector(side, 0.6);
        out.isDashing = true;
      } else if (dist < 6.2) {
        moveDir.addScaledVector(dirToPlayer, -0.75);
        moveDir.addScaledVector(side, 0.85);
        out.isDashing = true;
      } else {
        moveDir.addScaledVector(side, 1.0);
        moveDir.addScaledVector(dirToPlayer, dist > 10 ? 0.2 : -0.2);
        out.isDashing = this.mode === 'flank' || profile.archetype === 'ace';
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

    // 射撃判定
    if (hasLOS && dist < 21.5 && enemy.reloadTimer <= 0) {
      out.wantsFire = true;
    }

    // 近接格闘型 & エース機は至近距離でアームパンチ！
    if (
      (profile.archetype === 'striker' || profile.archetype === 'ace') &&
      dist <= 4.1 &&
      enemy.armPunchCooldown <= 0
    ) {
      out.wantsArmPunch = true;
    }

    // 重装型 & エース機は中距離以上で肩ミサイル！
    if (
      (profile.archetype === 'heavy' || profile.archetype === 'ace') &&
      dist >= 7.5 &&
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
