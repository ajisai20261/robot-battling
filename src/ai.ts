import * as THREE from 'three';
import { Arena } from './arena';
import { ATUnit } from './unit';

export interface EnemyAIOutput {
  desiredVel: THREE.Vector3;
  isDashing: boolean;
  isWalking: boolean;
  wantsFire: boolean;
}

/**
 * 敵ATのAI：
 * 遮蔽物を利用しつつ距離を取り、ローラーダッシュで側面へ回り込みながらマシンガンを撃つ。
 */
export class EnemyAI {
  private strafeDir = 1;
  private strafeTimer = 1.8;
  private mode: 'flank' | 'cover' | 'engage' = 'flank';
  private modeTimer = 2.0;
  private coverTarget: THREE.Vector3 | null = null;

  public reset(): void {
    this.strafeDir = Math.random() > 0.5 ? 1 : -1;
    this.strafeTimer = 1.4 + Math.random() * 1.4;
    this.mode = 'flank';
    this.modeTimer = 2.0;
    this.coverTarget = null;
  }

  public update(
    dt: number,
    enemy: ATUnit,
    player: ATUnit,
    arena: Arena,
    round: number
  ): EnemyAIOutput {
    const out: EnemyAIOutput = {
      desiredVel: new THREE.Vector3(),
      isDashing: false,
      isWalking: false,
      wantsFire: false,
    };
    if (!enemy.alive || !player.alive) return out;

    const toPlayer = new THREE.Vector3().subVectors(player.pos, enemy.pos);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    const dirToPlayer = dist > 0.01 ? toPlayer.clone().divideScalar(dist) : new THREE.Vector3(0, 0, 1);

    // 敵の向きはプレイヤーへ滑らかに向ける
    const turnRate = Math.min(1, dt * (5.5 + round * 0.4));
    enemy.facing.lerp(dirToPlayer, turnRate).normalize();

    const hasLOS = arena.hasLineOfSight(enemy.pos, player.pos);

    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = 1.5 + Math.random() * 1.6;
    }

    this.modeTimer -= dt;
    // リロード中は遮蔽物の陰に退避しやすい
    if (enemy.reloadTimer > 0 && this.mode !== 'cover') {
      this.mode = 'cover';
      this.modeTimer = 1.4;
      this.coverTarget = this.findCoverSpot(enemy.pos, player.pos, arena);
    } else if (this.modeTimer <= 0) {
      if (hasLOS && dist < 15 && Math.random() < 0.55) {
        this.mode = 'flank';
        this.modeTimer = 2.0 + Math.random() * 1.5;
      } else if (!hasLOS) {
        this.mode = 'engage';
        this.modeTimer = 2.2;
      } else {
        this.mode = Math.random() < 0.3 ? 'cover' : 'flank';
        this.modeTimer = 1.6 + Math.random() * 1.2;
        if (this.mode === 'cover') {
          this.coverTarget = this.findCoverSpot(enemy.pos, player.pos, arena);
        }
      }
    }

    // ラウンドごとに少し速く・アグレッシブに
    const speedScale = 1 + Math.min(0.45, (round - 1) * 0.08);
    const dashSpeed = 8.4 * speedScale;
    const walkSpeed = 4.2 * speedScale;

    const moveDir = new THREE.Vector3();

    if (this.mode === 'cover' && this.coverTarget) {
      const toCover = new THREE.Vector3().subVectors(this.coverTarget, enemy.pos);
      toCover.y = 0;
      if (toCover.length() > 1.0) {
        moveDir.copy(toCover.normalize());
        out.isDashing = true;
      } else {
        // 遮蔽物裏で待機（歩行微調整）
        out.isWalking = true;
      }
    } else {
      // 理想距離：8.5〜13.5 付近を保ちつつ側面へ回り込む
      const side = new THREE.Vector3(-dirToPlayer.z * this.strafeDir, 0, dirToPlayer.x * this.strafeDir);

      if (!hasLOS) {
        // 射線が切れている場合は回り込んで射線を通す
        moveDir.addScaledVector(dirToPlayer, 0.72);
        moveDir.addScaledVector(side, 0.85);
        out.isDashing = true;
      } else if (dist > 13.5) {
        moveDir.addScaledVector(dirToPlayer, 0.8);
        moveDir.addScaledVector(side, 0.6);
        out.isDashing = true;
      } else if (dist < 6.2) {
        // 近すぎるので距離を取りつつ横へ逃げる
        moveDir.addScaledVector(dirToPlayer, -0.75);
        moveDir.addScaledVector(side, 0.85);
        out.isDashing = true;
      } else {
        // 適正距離でローラーダッシュ回り込み
        moveDir.addScaledVector(side, 1.0);
        moveDir.addScaledVector(dirToPlayer, dist > 10 ? 0.2 : -0.2);
        out.isDashing = this.mode === 'flank';
        out.isWalking = !out.isDashing;
      }
    }

    // 進行方向のすぐ先に遮蔽物がある場合は左右に避ける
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

    // 射線が通っていて射程内なら射撃
    if (hasLOS && dist < 21 && enemy.reloadTimer <= 0) {
      out.wantsFire = true;
    }

    return out;
  }

  /**
   * プレイヤーから射線が切れる最寄りの遮蔽物裏を探す
   */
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
