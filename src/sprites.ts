import * as THREE from 'three';
import { EnemyArchetype } from './types';

export interface SpritePair {
  front: THREE.Texture;
  back: THREE.Texture;
  frontPreviewUrl: string;
  backPreviewUrl: string;
}

export interface LoadedSpriteBank {
  player: SpritePair;
  enemies: Record<EnemyArchetype, SpritePair>;
}

interface Palette {
  armorMain: string;
  armorDark: string;
  armorLight: string;
  joint: string;
  visor: string;
  visorGlow: string;
  shoulderAccent: string;
  gun: string;
}

const PLAYER_PALETTE: Palette = {
  armorMain: '#4f6d43',
  armorDark: '#31462a',
  armorLight: '#709060',
  joint: '#2b2e30',
  visor: '#e52521',
  visorGlow: '#ff6b57',
  shoulderAccent: '#5d7c4f',
  gun: '#262b2e',
};

const ENEMY_PALETTE: Palette = {
  armorMain: '#47576e',
  armorDark: '#2a3545',
  armorLight: '#687b94',
  joint: '#232629',
  visor: '#ff9900',
  visorGlow: '#ffd059',
  shoulderAccent: '#8c2d2d',
  gun: '#24272b',
};

/**
 * ボトムズ風の無骨なAT（右下向き / 右上向き）仮スプライトをCanvasで生成
 */
function createProceduralATTexture(facing: 'front' | 'back', palette: Palette): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const drawRect = (x: number, y: number, w: number, h: number, fill: string, stroke = '#151916') => {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
  };

  // 足・ローラーダッシュユニット
  if (facing === 'front') {
    // 奥脚（右脚）
    drawRect(136, 152, 34, 62, palette.armorDark);
    drawRect(132, 206, 46, 26, palette.joint);
    // ローラー
    drawRect(166, 214, 16, 16, '#484d52');

    // 手前脚（左脚）
    drawRect(86, 156, 36, 64, palette.armorMain);
    drawRect(82, 210, 48, 28, palette.armorDark);
    drawRect(118, 218, 16, 16, '#596066');
    // ターンピック（足首のスパイク）
    ctx.fillStyle = '#aeb6bd';
    ctx.beginPath();
    ctx.moveTo(78, 224);
    ctx.lineTo(66, 232);
    ctx.lineTo(82, 234);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#151916';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 腰アーマー
    drawRect(86, 134, 84, 28, palette.armorDark);
    drawRect(102, 138, 48, 22, palette.armorMain);

    // 胴体（無骨なボックス型）
    drawRect(78, 72, 98, 68, palette.armorMain);
    // コックピットハッチの斜めハイライト
    ctx.fillStyle = palette.armorLight;
    ctx.fillRect(88, 78, 64, 16);
    // 胸部スリット＆リベット
    drawRect(98, 102, 54, 12, palette.armorDark);
    ctx.fillStyle = '#1d241b';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(84 + i * 26, 126, 5, 5);
    }

    // 奥腕（右腕）＋ヘビィマシンガン
    drawRect(160, 82, 30, 52, palette.armorDark);
    // ヘビィマシンガン（右下へ構える）
    ctx.save();
    ctx.translate(162, 126);
    ctx.rotate(0.22);
    drawRect(-12, -10, 78, 20, palette.gun);
    drawRect(44, -6, 34, 10, '#1a1d20'); // 銃身
    drawRect(16, 10, 14, 24, '#3a4045'); // マガジン
    ctx.restore();

    // 肩アーマー（球形＋無骨なエッジ）
    ctx.fillStyle = palette.shoulderAccent;
    ctx.beginPath();
    ctx.arc(172, 84, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#151916';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 手前腕（左腕・アームパンチ機構）
    drawRect(58, 86, 30, 58, palette.armorMain);
    drawRect(56, 136, 34, 22, palette.joint);
    // 左肩アーマー
    ctx.fillStyle = palette.armorLight;
    ctx.beginPath();
    ctx.arc(74, 86, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 頭部（ドーム型）
    ctx.fillStyle = palette.armorMain;
    ctx.beginPath();
    ctx.arc(128, 56, 26, Math.PI, 0);
    ctx.lineTo(154, 72);
    ctx.lineTo(102, 72);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#151916';
    ctx.lineWidth = 3;
    ctx.stroke();

    // バイザーレール（黒い帯）
    drawRect(108, 48, 46, 14, '#141718');

    // 赤いターレットレンズ（3連カメラアイ）
    ctx.fillStyle = palette.visor;
    ctx.beginPath();
    ctx.arc(138, 55, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.stroke();
    // レンズハイライト
    ctx.fillStyle = palette.visorGlow;
    ctx.beginPath();
    ctx.arc(140, 53, 3, 0, Math.PI * 2);
    ctx.fill();

    // サブレンズ
    ctx.fillStyle = '#33b56c';
    ctx.beginPath();
    ctx.arc(122, 55, 4, 0, Math.PI * 2);
    ctx.fill();

    // アンテナ
    ctx.strokeStyle = '#1b1f1c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(114, 34);
    ctx.lineTo(104, 12);
    ctx.stroke();

    // 肩ミサイルポッド（左肩後ろに小さく）
    drawRect(64, 48, 26, 24, palette.armorDark);
    ctx.fillStyle = '#c83e32';
    ctx.beginPath();
    ctx.arc(72, 56, 4, 0, Math.PI * 2);
    ctx.arc(82, 56, 4, 0, Math.PI * 2);
    ctx.arc(72, 65, 4, 0, Math.PI * 2);
    ctx.arc(82, 65, 4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // BACK（右上向き）
    // 奥脚（右脚）
    drawRect(136, 150, 34, 60, palette.armorDark);
    drawRect(134, 204, 44, 24, palette.joint);

    // 手前脚（左脚）
    drawRect(86, 154, 36, 66, palette.armorMain);
    drawRect(82, 210, 48, 28, palette.armorDark);
    drawRect(80, 218, 16, 16, '#596066'); // ローラー

    // 腰リアアーマー
    drawRect(84, 134, 86, 28, palette.armorDark);

    // 胴体背面
    drawRect(78, 72, 98, 68, palette.armorDark);
    // バックパック（ミッションパック）
    drawRect(84, 78, 66, 56, palette.armorMain);
    drawRect(92, 86, 50, 18, palette.armorLight);
    // バーニア／排気スリット
    drawRect(94, 112, 18, 16, '#1f2326');
    drawRect(122, 112, 18, 16, '#1f2326');

    // 右腕＋マシンガン（右上方向へ突き出す）
    ctx.save();
    ctx.translate(166, 108);
    ctx.rotate(-0.35);
    drawRect(-6, -10, 74, 18, palette.gun);
    drawRect(44, -6, 30, 10, '#1a1d20');
    ctx.restore();
    drawRect(158, 82, 28, 48, palette.armorDark);

    // 右肩アーマー
    ctx.fillStyle = palette.shoulderAccent;
    ctx.beginPath();
    ctx.arc(170, 84, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#151916';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 左腕
    drawRect(58, 88, 30, 56, palette.armorMain);
    drawRect(56, 136, 32, 20, palette.joint);
    ctx.fillStyle = palette.armorLight;
    ctx.beginPath();
    ctx.arc(74, 86, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // ミサイルポッド背面
    drawRect(64, 48, 28, 24, palette.armorDark);

    // 頭部背面（ドーム型）
    ctx.fillStyle = palette.armorMain;
    ctx.beginPath();
    ctx.arc(128, 56, 26, Math.PI, 0);
    ctx.lineTo(154, 72);
    ctx.lineTo(102, 72);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#151916';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 後頭部ハッチライン
    drawRect(112, 48, 26, 16, palette.armorDark);
    // アンテナ
    ctx.strokeStyle = '#1b1f1c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(116, 34);
    ctx.lineTo(106, 12);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function tryLoadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function imageToTexture(img: HTMLImageElement): THREE.Texture {
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 敵アーキタイプ別に、読み込んだATイラストの緑装甲部分を色調変換
 */
function imageToEnemyTexture(img: HTMLImageElement, archetype: EnemyArchetype): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;

  // アーキタイプごとのRGB乗数（フォールバック色調変換用）
  const mulMap: Record<EnemyArchetype, [number, number, number]> = {
    standard: [0.76, 0.88, 1.16],
    sniper: [0.68, 0.74, 0.68],
    heavy: [1.18, 0.96, 0.68],
    ace: [1.22, 0.54, 0.52],
    boss: [1.12, 0.72, 0.52],
  };
  const [mr, mg, mb] = mulMap[archetype];

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 10) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    // 赤いカメラアイ（Rが突出）はそのまま維持
    if (r > g + 35 && r > b + 35) continue;
    // 緑系装甲（GがBより高め）をシフト
    if (g > b + 8) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      d[i] = Math.min(255, Math.round(lum * mr));
      d[i + 1] = Math.min(255, Math.round(lum * mg));
      d[i + 2] = Math.min(255, Math.round(lum * mb));
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * public/sprites/ 以下の自機・敵機スプライトを読み込み、
 * 存在しない場合はCanvas仮スプライトまたは色調変換で補完する。
 */
export async function loadATSprites(): Promise<LoadedSpriteBank> {
  const [
    frontImg,
    backImg,
    sniperFrontImg,
    sniperBackImg,
    heavyFrontImg,
    heavyBackImg,
    aceFrontImg,
    aceBackImg,
    bossFrontImg,
    bossBackImg,
  ] = await Promise.all([
    tryLoadImage('./sprites/at_front.png'),
    tryLoadImage('./sprites/at_back.png'),
    tryLoadImage('./sprites/enemy_sniper_front.png'),
    tryLoadImage('./sprites/enemy_sniper_back.png'),
    tryLoadImage('./sprites/enemy_heavy_front.png'),
    tryLoadImage('./sprites/enemy_heavy_back.png'),
    tryLoadImage('./sprites/enemy_ace_front.png'),
    tryLoadImage('./sprites/enemy_ace_back.png'),
    tryLoadImage('./sprites/enemy_boss_front.png'),
    tryLoadImage('./sprites/enemy_boss_back.png'),
  ]);

  const playerFront = frontImg
    ? imageToTexture(frontImg)
    : createProceduralATTexture('front', PLAYER_PALETTE);
  const playerBack = backImg
    ? imageToTexture(backImg)
    : createProceduralATTexture('back', PLAYER_PALETTE);

  const textureToPreviewUrl = (tex: THREE.Texture): string => {
    const img = tex.image as HTMLCanvasElement | HTMLImageElement | undefined;
    if (img && 'toDataURL' in img && typeof img.toDataURL === 'function') {
      return img.toDataURL('image/png');
    }
    if (img && 'src' in img && typeof img.src === 'string') {
      return img.src;
    }
    return '';
  };

  const makeEnemyPair = (
    arch: EnemyArchetype,
    customF: HTMLImageElement | null,
    customB: HTMLImageElement | null
  ): SpritePair => {
    const front = customF
      ? imageToTexture(customF)
      : frontImg
        ? imageToEnemyTexture(frontImg, arch)
        : createProceduralATTexture('front', ENEMY_PALETTE);
    const back = customB
      ? imageToTexture(customB)
      : backImg
        ? imageToEnemyTexture(backImg, arch)
        : createProceduralATTexture('back', ENEMY_PALETTE);
    return {
      front,
      back,
      frontPreviewUrl: textureToPreviewUrl(front),
      backPreviewUrl: textureToPreviewUrl(back),
    };
  };

  const enemies: Record<EnemyArchetype, SpritePair> = {
    standard: makeEnemyPair('standard', null, null),
    sniper: makeEnemyPair('sniper', sniperFrontImg, sniperBackImg),
    heavy: makeEnemyPair('heavy', heavyFrontImg, heavyBackImg),
    ace: makeEnemyPair('ace', aceFrontImg, aceBackImg),
    boss: makeEnemyPair('boss', bossFrontImg, bossBackImg),
  };

  return {
    player: {
      front: playerFront,
      back: playerBack,
      frontPreviewUrl: textureToPreviewUrl(playerFront),
      backPreviewUrl: textureToPreviewUrl(playerBack),
    },
    enemies,
  };
}
