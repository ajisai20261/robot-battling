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
