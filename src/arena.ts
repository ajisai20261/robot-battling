import * as THREE from 'three';
import { ExplosiveBarrel, ObstacleBox } from './types';

export const ARENA_HALF_W = 14;
export const ARENA_HALF_D = 24;

function createDesertArenaTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // 砂漠の工場跡地風ベース
  ctx.fillStyle = '#a48a66';
  ctx.fillRect(0, 0, 512, 512);

  // 砂粒・汚れノイズ
  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = Math.random() > 0.5 ? 'rgba(210,185,140,0.22)' : 'rgba(85,68,48,0.22)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }

  // コンクリート舗装の継ぎ目グリッド
  ctx.strokeStyle = 'rgba(65, 55, 42, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // タイヤ・ローラーの擦れ跡
  ctx.strokeStyle = 'rgba(55, 46, 36, 0.16)';
  ctx.lineWidth = 6;
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(Math.random() * 512, Math.random() * 512);
    ctx.quadraticCurveTo(
      Math.random() * 512,
      Math.random() * 512,
      Math.random() * 512,
      Math.random() * 512
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContainerTexture(baseColor: string, stripeColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 128);

  // 波板リブ
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(x, 8, 5, 112);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 6, 8, 3, 112);
  }

  // 上下フレーム
  ctx.fillStyle = 'rgba(20,20,20,0.35)';
  ctx.fillRect(0, 0, 256, 10);
  ctx.fillRect(0, 118, 256, 10);

  // 警戒ライン・ステンシル
  ctx.fillStyle = stripeColor;
  ctx.fillRect(16, 52, 72, 12);

  // サビ汚れ
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = 'rgba(92, 48, 24, 0.25)';
    ctx.fillRect(Math.random() * 256, Math.random() * 128, 6, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createConcreteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8b877d';
  ctx.fillRect(0, 0, 256, 128);

  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(30,30,28,0.12)';
    ctx.fillRect(Math.random() * 256, Math.random() * 128, 4, 4);
  }

  // 下部に黄黒の警告ストライプ
  ctx.fillStyle = '#c89e2e';
  ctx.fillRect(0, 108, 256, 20);
  ctx.fillStyle = '#252320';
  for (let x = -20; x < 280; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 128);
    ctx.lineTo(x + 12, 128);
    ctx.lineTo(x + 22, 108);
    ctx.lineTo(x + 10, 108);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Arena {
  public readonly group = new THREE.Group();
  public readonly obstacles: ObstacleBox[] = [];
  public readonly barrels: ExplosiveBarrel[] = [];

  constructor() {
    this.buildGround();
    this.buildPerimeterWalls();
    this.buildCoverObstacles();
    this.buildBarrels();
  }

  private buildBarrels(): void {
    const bodyGeo = new THREE.CylinderGeometry(0.46, 0.46, 1.35, 14);
    const bandGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.24, 14);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xc92a2a,
      roughness: 0.55,
      metalness: 0.35,
    });
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xf4b942,
      roughness: 0.6,
      metalness: 0.2,
    });

    const positions: Array<[number, number]> = [
      [-2.3, 0.0],
      [2.3, 0.0],
      [-3.5, 8.2],
      [3.5, -8.2],
      [9.4, 3.8],
      [-9.4, -3.8],
    ];

    positions.forEach(([x, z], idx) => {
      const holder = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 0.68;
      body.castShadow = true;
      body.receiveShadow = true;
      holder.add(body);

      const band = new THREE.Mesh(bandGeo, bandMat);
      band.position.y = 0.72;
      holder.add(band);

      holder.position.set(x, 0, z);
      this.group.add(holder);

      this.barrels.push({
        id: `barrel_${idx}`,
        pos: new THREE.Vector3(x, 0, z),
        radius: 0.52,
        hp: 15,
        maxHp: 15,
        alive: true,
        mesh: holder,
      });
    });
  }

  public resetBarrels(): void {
    for (const b of this.barrels) {
      b.hp = b.maxHp;
      b.alive = true;
      b.mesh.visible = true;
    }
  }

  private buildGround(): void {
    const groundGeo = new THREE.PlaneGeometry(ARENA_HALF_W * 2 + 12, ARENA_HALF_D * 2 + 12);
    const groundMat = new THREE.MeshStandardMaterial({
      map: createDesertArenaTexture(),
      roughness: 0.95,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // アリーナ境界ライン（黄色のペイント）
    const borderMat = new THREE.MeshBasicMaterial({ color: 0xd9a438 });
    const lineThickness = 0.25;
    const lines: Array<[number, number, number, number]> = [
      [0, -ARENA_HALF_D + 0.3, ARENA_HALF_W * 2 - 0.6, lineThickness],
      [0, ARENA_HALF_D - 0.3, ARENA_HALF_W * 2 - 0.6, lineThickness],
      [-ARENA_HALF_W + 0.3, 0, lineThickness, ARENA_HALF_D * 2 - 0.6],
      [ARENA_HALF_W - 0.3, 0, lineThickness, ARENA_HALF_D * 2 - 0.6],
    ];
    for (const [x, z, w, d] of lines) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), borderMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.01, z);
      this.group.add(m);
    }

    // 中央のバトリングサークルライン
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 4.45, 48),
      new THREE.MeshBasicMaterial({ color: 0xc2933a, transparent: true, opacity: 0.55 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    this.group.add(ring);
  }

  private buildPerimeterWalls(): void {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x57524a,
      roughness: 0.9,
      metalness: 0.15,
    });
    const wallH = 2.6;
    const thickness = 1.2;

    const specs: Array<[number, number, number, number]> = [
      [0, -ARENA_HALF_D - thickness / 2, ARENA_HALF_W * 2 + thickness * 2, thickness],
      [0, ARENA_HALF_D + thickness / 2, ARENA_HALF_W * 2 + thickness * 2, thickness],
      [-ARENA_HALF_W - thickness / 2, 0, thickness, ARENA_HALF_D * 2],
      [ARENA_HALF_W + thickness / 2, 0, thickness, ARENA_HALF_D * 2],
    ];

    for (const [x, z, w, d] of specs) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
      mesh.position.set(x, wallH / 2, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildCoverObstacles(): void {
    const containerRed = new THREE.MeshStandardMaterial({
      map: createContainerTexture('#8b3a2e', '#d6b24c'),
      roughness: 0.78,
      metalness: 0.28,
    });
    const containerOlive = new THREE.MeshStandardMaterial({
      map: createContainerTexture('#4b5d44', '#c5c7b8'),
      roughness: 0.8,
      metalness: 0.25,
    });
    const containerBlue = new THREE.MeshStandardMaterial({
      map: createContainerTexture('#385266', '#d9a438'),
      roughness: 0.78,
      metalness: 0.3,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      map: createConcreteTexture(),
      roughness: 0.92,
      metalness: 0.05,
    });

    interface CoverSpec {
      id: string;
      x: number;
      z: number;
      w: number;
      h: number;
      d: number;
      kind: 'container' | 'wall' | 'pillar';
      mat: THREE.Material;
    }

    // 縦長アリーナに対称性と駆け引きのある遮蔽物レイアウト
    const covers: CoverSpec[] = [
      // 中央エリアのコンクリート遮蔽壁（回り込みの駆け引き）
      { id: 'c_mid_l', x: -5.2, z: 0.0, w: 4.2, h: 2.3, d: 1.4, kind: 'wall', mat: concreteMat },
      { id: 'c_mid_r', x: 5.2, z: 0.0, w: 4.2, h: 2.3, d: 1.4, kind: 'wall', mat: concreteMat },

      // 手前側（プレイヤー寄り）コンテナ
      { id: 'c_s_l', x: -6.8, z: 10.5, w: 2.6, h: 2.6, d: 6.0, kind: 'container', mat: containerOlive },
      { id: 'c_s_r', x: 6.5, z: 9.2, w: 5.2, h: 2.5, d: 2.4, kind: 'container', mat: containerRed },
      { id: 'c_s_c', x: 0.2, z: 15.2, w: 4.6, h: 1.9, d: 1.3, kind: 'wall', mat: concreteMat },

      // 奥側（敵寄り）コンテナ
      { id: 'c_n_r', x: 6.8, z: -10.5, w: 2.6, h: 2.6, d: 6.0, kind: 'container', mat: containerBlue },
      { id: 'c_n_l', x: -6.5, z: -9.2, w: 5.2, h: 2.5, d: 2.4, kind: 'container', mat: containerRed },
      { id: 'c_n_c', x: -0.2, z: -15.2, w: 4.6, h: 1.9, d: 1.3, kind: 'wall', mat: concreteMat },

      // 中央の低い鉄骨ピラー
      { id: 'c_p_1', x: 0.0, z: -4.8, w: 2.0, h: 2.8, d: 2.0, kind: 'pillar', mat: concreteMat },
      { id: 'c_p_2', x: 0.0, z: 4.8, w: 2.0, h: 2.8, d: 2.0, kind: 'pillar', mat: concreteMat },
    ];

    for (const c of covers) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), c.mat);
      mesh.position.set(c.x, c.h / 2, c.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);

      this.obstacles.push({
        id: c.id,
        minX: c.x - c.w / 2,
        maxX: c.x + c.w / 2,
        minZ: c.z - c.d / 2,
        maxZ: c.z + c.d / 2,
        height: c.h,
        kind: c.kind,
        mesh,
      });
    }
  }

  /**
   * 円 vs AABB の押し出し＆壁沿いスライド解決
   */
  public resolveCircleCollision(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    radius: number
  ): boolean {
    let collided = false;

    // 外周クランプ
    const maxW = ARENA_HALF_W - radius;
    const maxD = ARENA_HALF_D - radius;
    if (pos.x < -maxW) {
      pos.x = -maxW;
      if (vel.x < 0) vel.x = 0;
      collided = true;
    } else if (pos.x > maxW) {
      pos.x = maxW;
      if (vel.x > 0) vel.x = 0;
      collided = true;
    }
    if (pos.z < -maxD) {
      pos.z = -maxD;
      if (vel.z < 0) vel.z = 0;
      collided = true;
    } else if (pos.z > maxD) {
      pos.z = maxD;
      if (vel.z > 0) vel.z = 0;
      collided = true;
    }

    // 各遮蔽物との押し出し（2回反復して角での引っかかりを防止）
    for (let iter = 0; iter < 2; iter++) {
      for (const box of this.obstacles) {
        const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
        const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          collided = true;
          let nx = 0;
          let nz = 0;
          let penetration = 0;

          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            nx = dx / dist;
            nz = dz / dist;
            penetration = radius - dist;
          } else {
            // 円の中心がボックス内部に入り込んだ場合のフォールバック
            const leftPen = pos.x - box.minX;
            const rightPen = box.maxX - pos.x;
            const topPen = pos.z - box.minZ;
            const botPen = box.maxZ - pos.z;
            const minPen = Math.min(leftPen, rightPen, topPen, botPen);
            if (minPen === leftPen) {
              nx = -1;
              penetration = leftPen + radius;
            } else if (minPen === rightPen) {
              nx = 1;
              penetration = rightPen + radius;
            } else if (minPen === topPen) {
              nz = -1;
              penetration = topPen + radius;
            } else {
              nz = 1;
              penetration = botPen + radius;
            }
          }

          // 位置を法線方向に押し出す
          pos.x += nx * penetration;
          pos.z += nz * penetration;

          // 壁に向かう速度成分だけを打ち消す（接線方向は残るため壁沿いに滑らかにスライド）
          const vn = vel.x * nx + vel.z * nz;
          if (vn < 0) {
            vel.x -= vn * nx;
            vel.z -= vn * nz;
          }
        }
      }
    }

    // 生存中の爆発ドラム缶との押し出し
    for (const b of this.barrels) {
      if (!b.alive) continue;
      const dx = pos.x - b.pos.x;
      const dz = pos.z - b.pos.z;
      const minD = radius + b.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minD * minD && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        pos.x += nx * (minD - dist);
        pos.z += nz * (minD - dist);
        const vn = vel.x * nx + vel.z * nz;
        if (vn < 0) {
          vel.x -= vn * nx;
          vel.z -= vn * nz;
        }
        collided = true;
      }
    }

    return collided;
  }

  /**
   * 2点間のXZ線分が遮蔽物に遮られるか（射線チェック用）
   */
  public hasLineOfSight(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const hit = this.raycastObstacles(from.x, from.z, to.x, to.z);
    return hit === null;
  }

  /**
   * 線分 (x0,z0)->(x1,z1) と遮蔽物群の交差判定。ヒットしたら交差点と法線を返す。
   */
  public raycastObstacles(
    x0: number,
    z0: number,
    x1: number,
    z1: number
  ): { x: number; z: number; t: number; nx: number; nz: number } | null {
    const dx = x1 - x0;
    const dz = z1 - z0;
    let bestT = 1.0001;
    let bestNx = 0;
    let bestNz = 0;

    for (const b of this.obstacles) {
      let tmin = 0;
      let tmax = 1;
      let hitNx = 0;
      let hitNz = 0;

      // X slab
      if (Math.abs(dx) < 1e-8) {
        if (x0 < b.minX || x0 > b.maxX) continue;
      } else {
        const invD = 1 / dx;
        let t1 = (b.minX - x0) * invD;
        let t2 = (b.maxX - x0) * invD;
        let nx = -1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          nx = 1;
        }
        if (t1 > tmin) {
          tmin = t1;
          hitNx = nx;
          hitNz = 0;
        }
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      // Z slab
      if (Math.abs(dz) < 1e-8) {
        if (z0 < b.minZ || z0 > b.maxZ) continue;
      } else {
        const invD = 1 / dz;
        let t1 = (b.minZ - z0) * invD;
        let t2 = (b.maxZ - z0) * invD;
        let nz = -1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          nz = 1;
        }
        if (t1 > tmin) {
          tmin = t1;
          hitNx = 0;
          hitNz = nz;
        }
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (tmin >= 0 && tmin < bestT) {
        bestT = tmin;
        bestNx = hitNx;
        bestNz = hitNz;
      }
    }

    if (bestT <= 1.0) {
      return {
        x: x0 + dx * bestT,
        z: z0 + dz * bestT,
        t: bestT,
        nx: bestNx,
        nz: bestNz,
      };
    }
    return null;
  }

  public isPointInsideObstacle(x: number, z: number, margin = 0): boolean {
    if (
      x < -ARENA_HALF_W + margin ||
      x > ARENA_HALF_W - margin ||
      z < -ARENA_HALF_D + margin ||
      z > ARENA_HALF_D - margin
    ) {
      return true;
    }
    for (const b of this.obstacles) {
      if (
        x >= b.minX - margin &&
        x <= b.maxX + margin &&
        z >= b.minZ - margin &&
        z <= b.maxZ + margin
      ) {
        return true;
      }
    }
    return false;
  }
}
