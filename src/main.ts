import './style.css';
import { BattlingGame, HUDData } from './game';
import { ProloguePlayer } from './prologue';
import { EnemyProfile, GamePhase } from './types';

const container = document.getElementById('canvas-container')!;
const roundNumEl = document.getElementById('round-num')!;
const timerValEl = document.getElementById('timer-val')!;
const timerBoxEl = timerValEl.parentElement!;

const enemyNameEl = document.getElementById('enemy-name')!;
const enemyHpTextEl = document.getElementById('enemy-hp-text')!;
const enemyHpFillEl = document.getElementById('enemy-hp-fill')!;
const playerHpTextEl = document.getElementById('player-hp-text')!;
const playerHpFillEl = document.getElementById('player-hp-fill')!;

const ammoTextEl = document.getElementById('ammo-text')!;
const reloadFillEl = document.getElementById('reload-fill')!;
const tpStatusEl = document.getElementById('tp-status')!;
const tpFillEl = document.getElementById('tp-fill')!;
const mslStatusEl = document.getElementById('msl-status')!;
const mslFillEl = document.getElementById('msl-fill')!;
const contextPillEl = document.getElementById('context-pill')!;

const lockMarkerEl = document.getElementById('lock-marker')!;
const lockTagEl = document.getElementById('lock-tag')!;
const offscreenIndEl = document.getElementById('offscreen-indicator')!;
const offscreenArrowEl = document.getElementById('offscreen-arrow')!;
const offscreenDistEl = document.getElementById('offscreen-dist')!;
const popupLayerEl = document.getElementById('popup-layer')!;

const floatingStickEl = document.getElementById('floating-stick')!;
const stickOuterEl = document.getElementById('stick-outer')!;
const stickInnerEl = document.getElementById('stick-inner')!;
const stickKnobEl = document.getElementById('stick-knob')!;
const stickModeLabelEl = document.getElementById('stick-mode-label')!;

const overlayScreenEl = document.getElementById('overlay-screen')!;
const overlayKickerEl = document.getElementById('overlay-kicker')!;
const overlayTitleEl = document.getElementById('overlay-title')!;
const defeatedShowcaseEl = document.getElementById('defeated-showcase')!;
const showcaseNameEl = document.getElementById('showcase-name')!;
const showcaseSubEl = document.getElementById('showcase-sub')!;
const showcaseFrontEl = document.getElementById('showcase-front') as HTMLImageElement;
const showcaseBackEl = document.getElementById('showcase-back') as HTMLImageElement;
const overlayDescEl = document.getElementById('overlay-desc')!;
const titleControlsEl = document.getElementById('title-controls')!;
const playHintEl = document.getElementById('play-hint')!;
const btnPrimaryEl = document.getElementById('btn-primary') as HTMLButtonElement;
const btnPrologueEl = document.getElementById('btn-prologue') as HTMLButtonElement;

const prologueOverlayEl = document.getElementById('prologue-overlay')!;
const prologueCanvasEl = document.getElementById('prologue-canvas') as HTMLCanvasElement;
const prologueTextEl = document.getElementById('prologue-text')!;
const prologuePromptEl = document.getElementById('prologue-prompt')!;
const btnPrologueSkipEl = document.getElementById('btn-prologue-skip') as HTMLButtonElement;

const helpModalEl = document.getElementById('help-modal')!;
const btnMuteEl = document.getElementById('btn-mute') as HTMLButtonElement;
const btnHelpEl = document.getElementById('btn-help') as HTMLButtonElement;
const btnHelpCloseEl = document.getElementById('btn-help-close') as HTMLButtonElement;
const btnHelpOkEl = document.getElementById('btn-help-ok') as HTMLButtonElement;

let currentPhase: GamePhase = 'title';
let hintTimer: number | null = null;

const showBriefHint = () => {
  if (hintTimer !== null) {
    window.clearTimeout(hintTimer);
    hintTimer = null;
  }
  playHintEl.classList.remove('hidden', 'fade-out');
  hintTimer = window.setTimeout(() => {
    playHintEl.classList.add('fade-out');
    hintTimer = window.setTimeout(() => {
      playHintEl.classList.add('hidden');
    }, 650);
  }, 4500);
};

const game = new BattlingGame(container, {
  onStateChange: (phase, round, profile: EnemyProfile, reason) => {
    currentPhase = phase;
    enemyNameEl.textContent = profile.name;

    if (phase === 'playing') {
      overlayScreenEl.classList.add('hidden');
      if (round === 1) {
        showBriefHint();
      } else {
        playHintEl.classList.add('hidden');
      }
      return;
    }

    playHintEl.classList.add('hidden');
    overlayScreenEl.classList.remove('hidden');
    overlayTitleEl.classList.remove('victory', 'defeat');
    titleControlsEl.classList.toggle('hidden', phase !== 'title');
    btnPrologueEl.classList.toggle('hidden', phase !== 'title');
    defeatedShowcaseEl.classList.toggle('hidden', phase !== 'victory');

    if (phase === 'title') {
      overlayKickerEl.textContent = '2.5D ONE-HAND ACTION';
      overlayTitleEl.textContent = 'AT BATTLING';
      overlayDescEl.innerHTML =
        `全5ラウンド制 // 側面・背面ヒットで <strong>CRITICAL (1.5x)</strong>！<br/>赤いドラム缶は撃つと誘爆！`;
      btnPrimaryEl.textContent = 'START BATTLE';
    } else if (phase === 'victory') {
      overlayKickerEl.textContent = `ROUND ${String(round).padStart(2, '0')} CLEAR // ${reason ?? ''}`;
      overlayTitleEl.textContent = 'VICTORY';
      overlayTitleEl.classList.add('victory');
      showcaseNameEl.textContent = profile.name;
      showcaseSubEl.textContent = profile.subtitle;
      const urls = game.getEnemyPreviewUrls(profile.archetype);
      showcaseFrontEl.src = urls.front;
      showcaseBackEl.src = urls.back;
      overlayDescEl.innerHTML = '次のバトリングへ出撃せよ！';
      btnPrimaryEl.textContent = 'NEXT BATTLE';
    } else if (phase === 'defeat') {
      overlayKickerEl.textContent = `ROUND ${String(round).padStart(2, '0')} // ${reason ?? ''}`;
      overlayTitleEl.textContent = 'DEFEAT';
      overlayTitleEl.classList.add('defeat');
      overlayDescEl.innerHTML = `${profile.name} に敗北…<br/>遮蔽物・ドラム缶・ターンピックを駆使して再挑戦せよ！`;
      btnPrimaryEl.textContent = 'RETRY';
    }
  },

  onHUDUpdate: (hud: HUDData) => {
    roundNumEl.textContent = String(hud.round).padStart(2, '0');
    enemyNameEl.textContent = hud.enemyName;
    timerValEl.textContent = hud.timeLeft.toFixed(1);
    timerBoxEl.classList.toggle('urgent', hud.timeLeft <= 10);

    const enemyPct = Math.max(0, (hud.enemyHp / hud.enemyMaxHp) * 100);
    enemyHpFillEl.style.width = `${enemyPct}%`;
    enemyHpTextEl.textContent = `${hud.enemyHp} / ${hud.enemyMaxHp}`;

    const playerPct = Math.max(0, (hud.playerHp / hud.playerMaxHp) * 100);
    playerHpFillEl.style.width = `${playerPct}%`;
    playerHpFillEl.classList.toggle('low', playerPct <= 35);
    playerHpTextEl.textContent = `${hud.playerHp}`;

    if (hud.reloadRatio > 0) {
      ammoTextEl.textContent = 'RELOADING...';
      ammoTextEl.classList.add('reloading');
      reloadFillEl.classList.add('reloading');
      reloadFillEl.style.width = `${hud.reloadRatio * 100}%`;
    } else {
      ammoTextEl.textContent = `${hud.ammo} / ${hud.maxAmmo}`;
      ammoTextEl.classList.remove('reloading');
      reloadFillEl.classList.remove('reloading');
      reloadFillEl.style.width = `${(hud.ammo / hud.maxAmmo) * 100}%`;
    }

    const tpPct = Math.max(0, Math.min(100, hud.turnPickRatio * 100));
    tpFillEl.style.width = `${tpPct}%`;
    const tpReady = hud.turnPickRatio >= 0.999;
    tpStatusEl.textContent = tpReady ? 'READY' : 'CHARGE';
    tpStatusEl.classList.toggle('ready', tpReady);

    const mslPct = Math.max(0, Math.min(100, hud.missileRatio * 100));
    mslFillEl.style.width = `${mslPct}%`;
    const mslReady = hud.missileRatio >= 0.999;
    mslStatusEl.textContent = mslReady ? 'READY' : 'CHARGE';
    mslStatusEl.classList.toggle('ready', mslReady);

    contextPillEl.classList.remove('punch', 'missile');
    if (hud.armPunchReady) {
      contextPillEl.textContent = 'TAP: ARM PUNCH!';
      contextPillEl.classList.add('punch');
    } else if (mslReady) {
      contextPillEl.textContent = 'TAP: SHOULDER MISSILE';
      contextPillEl.classList.add('missile');
    } else {
      contextPillEl.textContent = hud.hasLOS ? 'AUTO-FIRE ENGAGED' : 'NO LINE OF SIGHT';
    }

    // ロックオンマーカー
    if (hud.lockScreenPos.visible) {
      lockMarkerEl.classList.remove('hidden');
      lockMarkerEl.style.left = `${hud.lockScreenPos.x}px`;
      lockMarkerEl.style.top = `${hud.lockScreenPos.y}px`;
      lockMarkerEl.classList.toggle(
        'punch-range',
        hud.lockScreenPos.inRangePunch || hud.lockScreenPos.enemyReloading
      );
      lockTagEl.textContent = hud.lockScreenPos.inRangePunch
        ? 'PUNCH RANGE!'
        : hud.lockScreenPos.enemyReloading
          ? 'ENEMY RELOAD!'
          : hud.hasLOS
            ? 'LOCK ON'
            : 'COVERED';
    } else {
      lockMarkerEl.classList.add('hidden');
    }

    // 画面外の敵方向マーカー
    if (hud.offscreenIndicator.visible) {
      offscreenIndEl.classList.remove('hidden');
      offscreenIndEl.style.left = `${hud.offscreenIndicator.x}px`;
      offscreenIndEl.style.top = `${hud.offscreenIndicator.y}px`;
      offscreenArrowEl.style.transform = `rotate(${hud.offscreenIndicator.angleDeg}deg)`;
      offscreenDistEl.textContent = `${hud.offscreenIndicator.distanceMeters}m`;
    } else {
      offscreenIndEl.classList.add('hidden');
    }

    // フローティングスティック表示
    if (hud.stick.active && currentPhase === 'playing') {
      floatingStickEl.classList.remove('hidden');
      floatingStickEl.classList.toggle('mode-dash', hud.stick.mode === 'dash');
      stickOuterEl.style.left = `${hud.stick.originX}px`;
      stickOuterEl.style.top = `${hud.stick.originY}px`;
      stickInnerEl.style.left = `${hud.stick.originX}px`;
      stickInnerEl.style.top = `${hud.stick.originY}px`;
      stickKnobEl.style.left = `${hud.stick.currentX}px`;
      stickKnobEl.style.top = `${hud.stick.currentY}px`;
      stickModeLabelEl.style.left = `${hud.stick.originX}px`;
      stickModeLabelEl.style.top = `${hud.stick.originY - 88}px`;
      stickModeLabelEl.textContent =
        hud.stick.mode === 'dash' ? 'ROLLER DASH' : hud.stick.mode === 'walk' ? 'WALK' : '';
    } else {
      floatingStickEl.classList.add('hidden');
    }

    popupLayerEl.innerHTML = '';
    for (const p of hud.popups) {
      const div = document.createElement('div');
      div.className = p.critical ? 'damage-popup critical' : 'damage-popup';
      div.textContent = p.text;
      div.style.left = `${p.x}px`;
      div.style.top = `${p.y}px`;
      div.style.color = p.color;
      div.style.opacity = `${p.opacity}`;
      popupLayerEl.appendChild(div);
    }
  },
});

const prologue = new ProloguePlayer(
  prologueOverlayEl,
  prologueCanvasEl,
  prologueTextEl,
  prologuePromptEl,
  game.getSoundEngine()
);

let prologueSeen = false;

btnPrimaryEl.addEventListener('click', () => {
  if (currentPhase === 'title') {
    if (!prologueSeen) {
      prologueSeen = true;
      overlayScreenEl.classList.add('hidden');
      prologue.start(() => {
        game.startNewGame();
      });
    } else {
      game.startNewGame();
    }
  } else if (currentPhase === 'victory') {
    game.nextBattle();
  } else if (currentPhase === 'defeat') {
    game.retryBattle();
  }
});

btnPrologueEl.addEventListener('click', () => {
  prologueSeen = true;
  overlayScreenEl.classList.add('hidden');
  prologue.start(() => {
    overlayScreenEl.classList.remove('hidden');
  });
});

prologueOverlayEl.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('#btn-prologue-skip')) return;
  prologue.advanceOrFinish();
});

btnPrologueSkipEl.addEventListener('click', (e) => {
  e.stopPropagation();
  prologue.skip();
});

btnMuteEl.addEventListener('click', () => {
  const muted = game.toggleMute();
  btnMuteEl.textContent = muted ? '🔇' : '🔊';
});

const toggleHelp = (show: boolean) => {
  helpModalEl.classList.toggle('hidden', !show);
  game.setPaused(show);
};

btnHelpEl.addEventListener('click', () => {
  const isHidden = helpModalEl.classList.contains('hidden');
  toggleHelp(isHidden);
});
btnHelpCloseEl.addEventListener('click', () => toggleHelp(false));
btnHelpOkEl.addEventListener('click', () => toggleHelp(false));

game.init();
