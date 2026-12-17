import * as THREE from 'three';

export interface ObstacleBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind: 'container' | 'wall' | 'pillar';
  mesh: THREE.Mesh;
}

export interface ExplosiveBarrel {
  id: string;
  pos: THREE.Vector3;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  mesh: THREE.Group;
}

export type EnemyArchetype = 'standard' | 'sniper' | 'heavy' | 'ace' | 'boss';

export interface EnemyProfile {
  archetype: EnemyArchetype;
  name: string;
  subtitle: string;
  hpBase: number;
  speedMul: number;
  fireInterval: number;
  bulletDamage: number;
  bulletSpeed: number;
  spread: number;
  spriteScale: number;
}

export type GamePhase = 'title' | 'playing' | 'victory' | 'defeat';

export type MoveMode = 'idle' | 'walk' | 'dash';

export interface InputState {
  active: boolean;
  mode: MoveMode;
  /** 画面基準の正規化方向ベクトル（x: 右+, y: 下+）大きさ 0..1 */
  screenDirX: number;
  screenDirY: number;
  /** スティック強度 0..1 */
  magnitude: number;
  /** フローティングスティック表示用（コンテナ内ピクセル） */
  originX: number;
  originY: number;
  currentX: number;
  currentY: number;
}

export interface DamagePopup {
  text: string;
  worldPos: THREE.Vector3;
  critical: boolean;
  color: string;
  life: number;
  maxLife: number;
}
