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
    bulletSpeed: 32,
    spread: 0.09,
    spriteScale: 1.0,
  },
  sniper: {
    archetype: 'sniper',
    name: 'SNIPER AT',
    subtitle: '狙撃仕様・遠距離高威力ライフル',
    hpBase: 95,
    speedMul: 1.06,
    fireInterval: 0.88,
    bulletDamage: 18,
    bulletSpeed: 54,
    spread: 0.015,
    spriteScale: 1.02,
  },
  heavy: {
    archetype: 'heavy',
    name: 'HEAVY AT',
    subtitle: '砂漠重装型・肩ミサイル＆重火力',
    hpBase: 135,
    speedMul: 0.94,
    fireInterval: 0.2,
    bulletDamage: 7.5,
    bulletSpeed: 33,
    spread: 0.07,
    spriteScale: 1.06,
  },
  ace: {
    archetype: 'ace',
    name: 'RED SHOULDER ACE',
    subtitle: 'エースカスタム・ガトリング＆ターンピック回避',
    hpBase: 145,
    speedMul: 1.24,
    fireInterval: 0.14,
    bulletDamage: 6.5,
    bulletSpeed: 36,
    spread: 0.065,
    spriteScale: 1.08,
  },
  boss: {
    archetype: 'boss',
    name: 'BOSS AT-810',
    subtitle: '重機関砲＆全武装搭載・決戦仕様ボス',
    hpBase: 195,
    speedMul: 1.18,
    fireInterval: 0.125,
    bulletDamage: 7,
    bulletSpeed: 37,
    spread: 0.07,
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
    hpBase: Math.round(base.hpBase + loopTier * 30),
    speedMul: Math.min(1.42, base.speedMul + loopTier * 0.06),
    fireInterval: Math.max(0.1, base.fireInterval - loopTier * 0.012),
    bulletDamage: base.bulletDamage + loopTier * 1,
  };
}

/**
 * 敵ATのAI（5種のアーキタイプ別に戦術変化）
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

    const turnRate = Math.min(1, dt * (6.2 * profile.speedMul));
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

    // エース機（ace）＆ ボス（boss）は被弾時や至近距離でターンピック回避！
    if (
      (profile.archetype === 'ace' || profile.archetype === 'boss') &&
      enemy.turnPickCooldown <= 0 &&
      (tookDamage || dist < 5.2)
    ) {
      this.strafeDir *= -1;
      out.wantsTurnPickDir = new THREE.Vector3(
        -dirToPlayer.z * this.strafeDir,
        0,
        dirToPlayer.x * this.strafeDir
      )
        .addScaledVector(dirToPlayer, dist < 5.2 ? -0.45 : 0.25)
        .normalize();
      return out;
    }

    this.modeTimer -= dt;
    if (enemy.reloadTimer > 0 && this.mode !== 'cover') {
      this.mode = 'cover';
      this.modeTimer = 1.35;
      this.coverTarget = this.findCoverSpot(enemy.pos, player.pos, arena);
    } else if (this.modeTimer <= 0) {
      if (hasLOS && dist < 16 && Math.random() < 0.6) {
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
    } else if (profile.archetype === 'sniper') {
      // スナイパー：遠距離を維持して狙撃。近づかれたら後退ダッシュ
      if (!hasLOS) {
        moveDir.addScaledVector(side, 0.9);
        moveDir.addScaledVector(dirToPlayer, 0.35);
        out.isDashing = true;
      } else if (dist < 13.0) {
        moveDir.addScaledVector(dirToPlayer, -0.88);
        moveDir.addScaledVector(side, 0.65);
        out.isDashing = true;
      } else {
        moveDir.addScaledVector(side, 0.75);
        out.isWalking = true;
      }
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
      // standard / ace / boss：高速ローラーで側面へ回り込みつつ制圧
      if (!hasLOS) {
        moveDir.addScaledVector(dirToPlayer, 0.75);
        moveDir.addScaledVector(side, 0.85);
        out.isDashing = true;
      } else if (dist > 13.5) {
        moveDir.addScaledVector(dirToPlayer, 0.82);
        moveDir.addScaledVector(side, 0.6);
        out.isDashing = true;
      } else if (dist < 6.0 && profile.archetype !== 'boss') {
        moveDir.addScaledVector(dirToPlayer, -0.75);
        moveDir.addScaledVector(side, 0.85);
        out.isDashing = true;
      } else {
        moveDir.addScaledVector(side, 1.0);
        moveDir.addScaledVector(dirToPlayer, dist > 9.5 ? 0.28 : -0.15);
        out.isDashing =
          this.mode === 'flank' ||
          profile.archetype === 'ace' ||
          profile.archetype === 'boss';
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

    // 射撃判定（スナイパーは長射程28）
    const maxRange = profile.archetype === 'sniper' ? 28 : 22;
    if (hasLOS && dist < maxRange && enemy.reloadTimer <= 0) {
      out.wantsFire = true;
    }

    // エース＆ボスは至近距離でアームパンチ！
    if (
      (profile.archetype === 'ace' || profile.archetype === 'boss') &&
      dist <= 4.3 &&
      enemy.armPunchCooldown <= 0
    ) {
      out.wantsArmPunch = true;
    }

    // 重装型・エース・ボスは肩ミサイル！
    if (
      (profile.archetype === 'heavy' ||
        profile.archetype === 'ace' ||
        profile.archetype === 'boss') &&
      dist >= 7.5 &&
      dist <= 23 &&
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
