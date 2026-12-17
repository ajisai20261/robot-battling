import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  scaleStart: number;
  scaleEnd: number;
  fade: boolean;
  bounceY?: number;
}

export interface Projectile {
  id: number;
  owner: 'player' | 'enemy';
  kind: 'bullet' | 'missile';
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  speed: number;
  damage: number;
  life: number;
  smokeTimer: number;
}

export class EffectsManager {
  public readonly group = new THREE.Group();
  private particles: Particle[] = [];
  public projectiles: Projectile[] = [];
  private nextProjId = 1;

  private readonly dustGeo = new THREE.DodecahedronGeometry(0.28, 0);
  private readonly sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.34);
  private readonly debrisGeo = new THREE.BoxGeometry(0.26, 0.16, 0.24);
  private readonly shellGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.22, 6);
  private readonly flashGeo = new THREE.SphereGeometry(0.25, 8, 8);
  private readonly ringGeo = new THREE.RingGeometry(0.35, 0.58, 24);
  private readonly tracerGeo = new THREE.BoxGeometry(0.09, 0.09, 0.95);
  private readonly missileBodyGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.65, 8);

  private readonly dustColor = 0xc5a77c;
  private readonly sparkColors = [0xffe066, 0xff9f1c, 0xff5400];
  private readonly shellMat = new THREE.MeshStandardMaterial({
    color: 0xd9b24c,
    metalness: 0.75,
    roughness: 0.25,
  });

  public clear(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];

    for (const pr of this.projectiles) {
      this.group.remove(pr.mesh);
    }
    this.projectiles = [];
  }

  /** ローラーダッシュの土煙 */
  public spawnDust(pos: THREE.Vector3, moveDir?: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: this.dustColor,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.dustGeo, mat);
    mesh.position.set(
      pos.x + (Math.random() - 0.5) * 0.7,
      0.18 + Math.random() * 0.15,
      pos.z + (Math.random() - 0.5) * 0.7
    );
    const backX = moveDir ? -moveDir.x * 1.4 : 0;
    const backZ = moveDir ? -moveDir.z * 1.4 : 0;
    this.group.add(mesh);

    this.particles.push({
      mesh,
      vel: new THREE.Vector3(
        backX + (Math.random() - 0.5) * 1.4,
        0.9 + Math.random() * 0.8,
        backZ + (Math.random() - 0.5) * 1.4
      ),
      rotVel: new THREE.Vector3(Math.random() * 3, Math.random() * 3, Math.random() * 3),
      life: 0.48 + Math.random() * 0.22,
      maxLife: 0.7,
      gravity: -0.4,
      scaleStart: 0.55,
      scaleEnd: 2.1,
      fade: true,
    });
  }

  /** 遮蔽物・装甲への着弾火花 */
  public spawnImpactSparks(
    pos: THREE.Vector3,
    normal?: THREE.Vector3,
    count = 9,
    intensity = 1
  ): void {
    for (let i = 0; i < count; i++) {
      const color = this.sparkColors[i % this.sparkColors.length];
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);

      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        0.4 + Math.random() * 1.2,
        (Math.random() - 0.5) * 2
      );
      if (normal) {
        dir.addScaledVector(normal, 1.3);
      }
      dir.normalize().multiplyScalar((5 + Math.random() * 7) * intensity);

      mesh.lookAt(pos.clone().add(dir));
      this.group.add(mesh);

      this.particles.push({
        mesh,
        vel: dir,
        rotVel: new THREE.Vector3(0, 0, 0),
        life: 0.18 + Math.random() * 0.16,
        maxLife: 0.34,
        gravity: 16,
        scaleStart: 0.9 * intensity,
        scaleEnd: 0.15,
        fade: true,
      });
    }
  }

  /** ターンピックの火花（足元から扇状に鋭い火花＋地面リング） */
  public spawnTurnPickSparks(pos: THREE.Vector3, dashDir: THREE.Vector3): void {
    // 足元火花
    for (let i = 0; i < 18; i++) {
      const color = i % 3 === 0 ? 0xffffff : i % 2 === 0 ? 0xffd166 : 0xff7b00;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(pos.x, 0.18, pos.z);

      const angle = Math.atan2(-dashDir.z, -dashDir.x) + (Math.random() - 0.5) * 1.8;
      const spd = 6 + Math.random() * 9;
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        1.2 + Math.random() * 3.4,
        Math.sin(angle) * spd
      );
      mesh.lookAt(mesh.position.clone().add(vel));
      this.group.add(mesh);

      this.particles.push({
        mesh,
        vel,
        rotVel: new THREE.Vector3(0, 0, 0),
        life: 0.24 + Math.random() * 0.18,
        maxLife: 0.42,
        gravity: 15,
        scaleStart: 1.2,
        scaleEnd: 0.1,
        fade: true,
      });
    }

    // 足元衝撃リング
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffc857,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.06, pos.z);
    this.group.add(ring);

    this.particles.push({
      mesh: ring,
      vel: new THREE.Vector3(0, 0, 0),
      rotVel: new THREE.Vector3(0, 0, 0),
      life: 0.26,
      maxLife: 0.26,
      gravity: 0,
      scaleStart: 0.8,
      scaleEnd: 3.1,
      fade: true,
    });
  }

  /** アームパンチ排莢＆衝撃波エフェクト */
  public spawnArmPunchEffect(pos: THREE.Vector3, dir: THREE.Vector3): void {
    // 衝撃波フラッシュ
    const flashPos = pos.clone().addScaledVector(dir, 1.3);
    flashPos.y = 1.2;
    this.spawnImpactSparks(flashPos, dir, 14, 1.35);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff9f1c,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.copy(flashPos);
    ring.lookAt(flashPos.clone().add(dir));
    this.group.add(ring);
    this.particles.push({
      mesh: ring,
      vel: dir.clone().multiplyScalar(2.5),
      rotVel: new THREE.Vector3(0, 0, 0),
      life: 0.22,
      maxLife: 0.22,
      gravity: 0,
      scaleStart: 0.7,
      scaleEnd: 3.4,
      fade: true,
    });

    // 真鍮薬莢（排莢）
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    for (let i = 0; i < 2; i++) {
      const shell = new THREE.Mesh(this.shellGeo, this.shellMat.clone());
      shell.position.set(pos.x, 1.25, pos.z);
      this.group.add(shell);

      const vel = side
        .clone()
        .multiplyScalar(3.5 + Math.random() * 2.5)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 4.2 + Math.random() * 1.5, (Math.random() - 0.5) * 1.5));

      this.particles.push({
        mesh: shell,
        vel,
        rotVel: new THREE.Vector3(14, 10, 18),
        life: 0.85,
        maxLife: 0.85,
        gravity: 16,
        scaleStart: 1.0,
        scaleEnd: 1.0,
        fade: true,
        bounceY: 0.08,
      });
    }
  }

  /** マズルフラッシュ */
  public spawnMuzzleFlash(pos: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfff0a0,
      transparent: true,
      opacity: 0.95,
    });
    const mesh = new THREE.Mesh(this.flashGeo, mat);
    mesh.position.copy(pos);
    this.group.add(mesh);

    this.particles.push({
      mesh,
      vel: new THREE.Vector3(0, 0.2, 0),
      rotVel: new THREE.Vector3(0, 0, 0),
      life: 0.06,
      maxLife: 0.06,
      gravity: 0,
      scaleStart: 1.2,
      scaleEnd: 0.2,
      fade: true,
    });
  }

  /** 撃破時の大爆散 / ミサイル爆発 */
  public spawnExplosion(pos: THREE.Vector3, big = true): void {
    const fireCount = big ? 22 : 10;
    const debrisCount = big ? 18 : 6;
    const scaleMul = big ? 1.45 : 0.85;

    // 閃光コア
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 1,
    });
    const core = new THREE.Mesh(this.flashGeo, coreMat);
    core.position.set(pos.x, 1.1, pos.z);
    this.group.add(core);
    this.particles.push({
      mesh: core,
      vel: new THREE.Vector3(0, 0.5, 0),
      rotVel: new THREE.Vector3(0, 0, 0),
      life: 0.24,
      maxLife: 0.24,
      gravity: 0,
      scaleStart: 2.2 * scaleMul,
      scaleEnd: 6.5 * scaleMul,
      fade: true,
    });

    // 炎・黒煙球
    for (let i = 0; i < fireCount; i++) {
      const isSmoke = i > fireCount * 0.55;
      const color = isSmoke ? 0x2c2a28 : i % 2 === 0 ? 0xff6d00 : 0xffb703;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: isSmoke ? 0.78 : 0.95,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 1.1,
        0.7 + Math.random() * 1.1,
        pos.z + (Math.random() - 0.5) * 1.1
      );
      this.group.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = (1.5 + Math.random() * 5.2) * scaleMul;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 2.2 + Math.random() * 4.5, Math.sin(angle) * spd),
        rotVel: new THREE.Vector3(Math.random() * 4, Math.random() * 4, Math.random() * 4),
        life: (isSmoke ? 0.95 : 0.45) + Math.random() * 0.35,
        maxLife: isSmoke ? 1.3 : 0.8,
        gravity: isSmoke ? -1.2 : 1.5,
        scaleStart: 0.9 * scaleMul,
        scaleEnd: (isSmoke ? 3.8 : 2.6) * scaleMul,
        fade: true,
      });
    }

    // 飛び散る装甲破片
    for (let i = 0; i < debrisCount; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0x3b4936 : 0x26292c,
        roughness: 0.8,
        metalness: 0.35,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.debrisGeo, mat);
      mesh.position.set(pos.x, 1.0 + Math.random() * 0.6, pos.z);
      this.group.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = (4 + Math.random() * 8) * scaleMul;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 4.5 + Math.random() * 6, Math.sin(angle) * spd),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 18
        ),
        life: 0.9 + Math.random() * 0.5,
        maxLife: 1.4,
        gravity: 16,
        scaleStart: 1.0,
        scaleEnd: 0.85,
        fade: true,
        bounceY: 0.12,
      });
    }

    this.spawnImpactSparks(new THREE.Vector3(pos.x, 1.0, pos.z), undefined, big ? 20 : 10, scaleMul);
  }

  /** 曳光弾（ヘビィマシンガン）生成 */
  public spawnBullet(
    owner: 'player' | 'enemy',
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    damage: number,
    speed = 38
  ): void {
    const color = owner === 'player' ? 0xffe45e : 0xff5a36;
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(dir));
    this.group.add(mesh);

    this.spawnMuzzleFlash(origin);

    this.projectiles.push({
      id: this.nextProjId++,
      owner,
      kind: 'bullet',
      mesh,
      pos: origin.clone(),
      prevPos: origin.clone(),
      vel: dir.clone().normalize().multiplyScalar(speed),
      speed,
      damage,
      life: 1.6,
      smokeTimer: 0,
    });
  }

  /** 肩ミサイル生成 */
  public spawnMissile(
    owner: 'player' | 'enemy',
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    damage: number,
    speed = 16.5
  ): void {
    const holder = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xd9dde0,
      roughness: 0.4,
      metalness: 0.4,
    });
    const body = new THREE.Mesh(this.missileBodyGeo, bodyMat);
    body.rotation.x = Math.PI / 2;
    holder.add(body);

    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.25, 8),
      new THREE.MeshBasicMaterial({ color: 0xe63946 })
    );
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.42;
    holder.add(tip);

    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffaa00 })
    );
    glow.position.z = -0.38;
    holder.add(glow);

    holder.position.copy(origin);
    holder.lookAt(origin.clone().add(dir));
    this.group.add(holder);

    this.projectiles.push({
      id: this.nextProjId++,
      owner,
      kind: 'missile',
      mesh: holder,
      pos: origin.clone(),
      prevPos: origin.clone(),
      vel: dir.clone().normalize().multiplyScalar(speed),
      speed,
      damage,
      life: 3.5,
      smokeTimer: 0,
    });
  }

  public removeProjectileAt(index: number): void {
    const pr = this.projectiles[index];
    this.group.remove(pr.mesh);
    this.projectiles.splice(index, 1);
  }

  public updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }

      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);

      if (p.bounceY !== undefined && p.mesh.position.y < p.bounceY) {
        p.mesh.position.y = p.bounceY;
        p.vel.y = Math.abs(p.vel.y) * 0.42;
        p.vel.x *= 0.72;
        p.vel.z *= 0.72;
      }

      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;

      const progress = 1 - p.life / p.maxLife;
      const s = p.scaleStart + (p.scaleEnd - p.scaleStart) * progress;
      p.mesh.scale.setScalar(Math.max(0.01, s));

      if (p.fade) {
        const mat = p.mesh.material as THREE.Material & { opacity?: number };
        if (mat.opacity !== undefined) {
          mat.opacity = Math.max(0, 1 - progress);
        }
      }
    }
  }
}
