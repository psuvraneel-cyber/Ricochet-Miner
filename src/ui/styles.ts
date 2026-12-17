import lilitaOneUrl from '../assets/fonts/lilita-one.woff2';
import fredokaBoldUrl from '../assets/fonts/fredoka-bold.woff2';
import { UI_MODAL_FRAME_URL } from './uiAssets';

export function injectGameStyles(): void {
  if (typeof document === 'undefined' || document.getElementById('rm-styles')) return;
  const style = document.createElement('style');
  style.id = 'rm-styles';
  style.textContent = `
    @font-face {
      font-family: 'Lilita One';
      src: url("${lilitaOneUrl}") format('woff2');
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Fredoka';
      src: url("${fredokaBoldUrl}") format('woff2');
      font-weight: 700;
      font-style: normal;
      font-display: swap;
    }
    html, body, #app, #ui-root {
      scrollbar-width: none;
      -ms-overflow-style: none;
      font-family: 'Fredoka', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    }
    html::-webkit-scrollbar,
    body::-webkit-scrollbar,
    .rm-modal::-webkit-scrollbar,
    .arcade-modal-shell::-webkit-scrollbar,
    .rm-scroll-area::-webkit-scrollbar {
      display: none;
      width: 0;
      height: 0;
    }
    .rm-ico {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .rm-hud-stack {
      position: absolute;
      top: max(8px, env(safe-area-inset-top));
      left: max(8px, env(safe-area-inset-left));
      right: max(8px, env(safe-area-inset-right));
      display: flex;
      flex-direction: column;
      gap: 6px;
      pointer-events: none;
      z-index: 10;
    }
    .rm-hud-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      pointer-events: none;
    }
    .rm-pill-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      min-width: 0;
    }
    .rm-pill-row-nowrap {
      flex-wrap: nowrap;
      flex-shrink: 0;
    }
    .rm-pill {
      background: linear-gradient(180deg, #4f3a2a 0%, #2d1e15 100%);
      border: 2.5px solid #1a1310;
      box-shadow: inset 0 2px 0 rgba(255, 240, 200, 0.25), 0 4px 0 #1a1310;
      border-radius: 12px;
      padding: 5px 10px;
      font-size: clamp(11px, 2.8vw, 14px);
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      color: #fffbeb;
      text-shadow: 0 2px 0 #1a1310;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      max-width: 42vw;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .rm-btn {
      position: relative;
      min-width: 42px;
      min-height: 42px;
      border-radius: 12px;
      border: 2.5px solid #1a1310;
      background: linear-gradient(180deg, #624836 0%, #3b291d 100%);
      box-shadow: inset 0 2px 0 rgba(255, 245, 220, 0.28), 0 4px 0 #1a1310;
      color: #fffbeb;
      text-shadow: 0 2px 0 #1a1310;
      font-family: 'Lilita One', 'Fredoka', system-ui, sans-serif;
      font-size: clamp(12px, 2.7vw, 14px);
      font-weight: 700;
      letter-spacing: 0.3px;
      padding: 7px 11px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      overflow: visible;
      white-space: nowrap;
      transition: filter 0.1s ease, box-shadow 0.06s ease;
    }
    .rm-btn svg, .rm-btn img {
      pointer-events: none;
    }
    .rm-btn:hover:not(:disabled) {
      filter: brightness(1.07);
    }
    .rm-btn:focus-visible,
    .rm-perk-card:focus-visible,
    select:focus-visible {
      outline: 2.5px solid #fde047;
      outline-offset: 2px;
    }
    .rm-btn:active:not(:disabled) {
      transform: translateY(3px);
      box-shadow: inset 0 2px 0 rgba(255, 245, 220, 0.15), 0 1px 0 #1a1310;
    }
    .rm-setting-row {
      position: relative;
      min-height: 44px;
      border-radius: 12px;
      border: 2.5px solid #1a1310;
      background: linear-gradient(180deg, #4b3526 0%, #2e2017 100%);
      box-shadow: inset 0 2px 0 rgba(255, 245, 220, 0.18), 0 4px 0 #1a1310;
      color: #fffbeb;
      padding: 6px 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
      font-weight: 800;
    }
    .rm-wallet-bar {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .rm-wallet-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: rgba(15, 11, 9, 0.85);
      border: 2px solid #8c5a2b;
      border-radius: 999px;
      padding: 3px 9px;
      font-size: 12px;
      font-weight: 900;
      color: #fbbf24;
      font-variant-numeric: tabular-nums;
    }
    .rm-wallet-chip.shards {
      border-color: #c084fc;
      color: #e9d5ff;
    }
    .rm-build-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      justify-content: center;
      background: rgba(15, 11, 9, 0.55);
      border: 1.5px solid #4a3728;
      border-radius: 10px;
      padding: 5px 7px;
      flex-shrink: 0;
    }
    .rm-stat-chip {
      font-size: 10.5px;
      font-weight: 900;
      color: #e2e8f0;
      background: #1a1310;
      border: 1px solid #5c3d28;
      border-radius: 7px;
      padding: 2px 6px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .rm-stat-chip b {
      color: #fde047;
    }
    .rm-btn-primary {
      background: linear-gradient(180deg, #38bdf8 0%, #0284c7 100%);
      box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.45), 0 4px 0 #0c4a6e, 0 6px 0 #1a1310;
    }
    .rm-btn-gold {
      background: linear-gradient(180deg, #fbbf24 0%, #d97706 100%);
      box-shadow: inset 0 2px 0 rgba(255, 255, 220, 0.55), 0 4px 0 #92400e, 0 6px 0 #1a1310;
      color: #fffbeb;
    }
    .rm-btn-green {
      background: linear-gradient(180deg, #4ade80 0%, #16a34a 100%);
      box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.5), 0 4px 0 #14532d, 0 6px 0 #1a1310;
    }
    .rm-btn-crimson {
      background: linear-gradient(180deg, #b91c1c 0%, #7f1d1d 100%);
      box-shadow: inset 0 2px 0 rgba(255, 220, 220, 0.3), 0 4px 0 #450a0a, 0 6px 0 #1a1310;
    }
    .rm-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .rm-quick-bar {
      display: flex;
      gap: 6px;
      justify-content: center;
      pointer-events: auto;
    }
    .rm-quick-row {
      flex-wrap: nowrap;
      width: 100%;
    }
    .rm-quick-column {
      flex-direction: column;
      align-items: stretch;
    }
    .rm-quick-chip {
      flex: 1 1 0;
      min-width: 0;
      min-height: 48px;
      padding: 5px 7px;
      gap: 5px;
      justify-content: flex-start;
      overflow: hidden;
    }
    .rm-quick-chip.unaffordable {
      filter: grayscale(0.35) brightness(0.85);
      cursor: default;
    }
    /* First-summary guide: the one upgrade we want a brand-new player to buy */
    .rm-quick-chip.rm-quick-guide {
      position: relative;
      z-index: 1;
      animation: rmGuidePulse 1.1s ease-in-out infinite;
    }
    .rm-quick-hint {
      text-align: center;
      font-weight: 900;
      font-size: 15px;
      color: #fde047;
      text-shadow: 0 2px 0 rgba(0, 0, 0, 0.6);
      margin: 2px 0 6px;
      animation: rmGuideBob 0.9s ease-in-out infinite;
    }
    @keyframes rmGuidePulse {
      0%, 100% { box-shadow: 0 0 0 0 rgba(253, 224, 71, 0.9); transform: scale(1); }
      50% { box-shadow: 0 0 0 6px rgba(253, 224, 71, 0); transform: scale(1.06); }
    }
    @keyframes rmGuideBob {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(3px); }
    }
    /* First-runs focus mode (HUDController.setNewPlayerFocus) */
    .rm-newbie [data-hud="achievements"],
    .rm-newbie [data-hud="quests"],
    .rm-newbie [data-hud="login"],
    .rm-newbie [data-hud="leaderboard"],
    .rm-newbie [data-hud="elevator"],
    .rm-newbie [data-hud="goldrush"],
    .rm-newbie [data-hud="aim-mode"],
    .rm-newbie [data-hud="user-pill"],
    .rm-newbie [data-hud="overclock"],
    .rm-newbie .rm-fullshaft-pill {
      display: none !important;
    }
    .rm-quick-chip.rm-quick-spike {
      border-color: #fde047;
    }
    .rm-quick-icon {
      width: 26px;
      height: 26px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .rm-quick-col {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      min-width: 0;
      line-height: 1.1;
    }
    .rm-quick-delta {
      font-size: 12px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    .rm-quick-tag {
      font-size: 9px;
      font-weight: 900;
      letter-spacing: 0.4px;
      color: #bae6fd;
      text-transform: uppercase;
      opacity: 0.92;
    }
    .rm-quick-cost {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 12px;
      color: #fde68a;
    }
    .rm-quick-coin {
      width: 13px;
      height: 13px;
      object-fit: contain;
    }
    .rm-quick-progress {
      position: absolute;
      left: 0;
      bottom: 0;
      height: 4px;
      background: #fbbf24;
      border-radius: 0 2px 0 10px;
      pointer-events: none;
    }
    .rm-quick-key {
      position: absolute;
      top: 3px;
      right: 5px;
      font-size: 10px;
      opacity: 0.75;
      color: #fde68a;
    }
    .rm-quick-bar.rm-quick-dock {
      position: absolute;
      left: 8px;
      right: 8px;
      z-index: 12;
      width: auto;
    }
    .rm-quick-bar.rm-quick-dock.rm-quick-dock-desktop {
      right: auto;
      left: 12px;
      bottom: 16px;
      flex-direction: column;
      align-items: stretch;
      width: clamp(156px, calc(var(--rm-shaft-x, 220px) - 24px), 206px);
    }
    .rm-quick-dock-desktop .rm-quick-chip {
      flex: 0 0 auto;
      min-height: 40px;
      padding-right: 18px;
    }
    .rm-goal-bar {
      position: relative;
      width: 100%;
      border: 2.5px solid #1a1310;
      border-radius: 12px;
      background: #1e1612;
      overflow: hidden;
      min-height: 30px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .rm-goal-fill {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      background: linear-gradient(90deg, #d97706 0%, #fbbf24 100%);
      opacity: 0.55;
    }
    .rm-goal-bar.rm-goal-boss .rm-goal-fill {
      background: linear-gradient(90deg, #b91c1c 0%, #f97316 100%);
    }
    .rm-goal-text {
      position: relative;
      font-family: 'Lilita One', 'Fredoka', system-ui, sans-serif;
      font-size: 13px;
      color: #fffbeb;
      text-shadow: 0 2px 0 #1a1310;
      padding: 4px 10px;
      text-align: center;
    }
    /* Boss gate reveal: big title card that slams in, holds, and fades */
    .rm-boss-card {
      position: absolute;
      left: calc(var(--rm-shaft-x, 0px) + var(--rm-shaft-w, 400px) / 2);
      top: calc(var(--rm-top-offset, 0px) + 170px);
      transform: translateX(-50%);
      z-index: 40;
      pointer-events: none;
      text-align: center;
      white-space: nowrap;
    }
    .rm-boss-card-title {
      font-family: 'Lilita One', 'Fredoka', system-ui, sans-serif;
      font-size: 44px;
      color: #fecaca;
      letter-spacing: 2px;
      text-shadow: 0 4px 0 #450a0a, 0 0 18px rgba(239, 68, 68, 0.8);
    }
    .rm-boss-card-sub {
      margin-top: 2px;
      font-family: 'Lilita One', 'Fredoka', system-ui, sans-serif;
      font-size: 17px;
      color: #fef3c7;
      text-shadow: 0 2px 0 #1a1310;
    }
    .rm-boss-card-anim {
      animation: rmBossCard 2.2s ease-out forwards;
    }
    @keyframes rmBossCard {
      0% { opacity: 0; transform: translateX(-50%) scale(2.2); }
      12% { opacity: 1; transform: translateX(-50%) scale(0.94); }
      20% { transform: translateX(-50%) scale(1); }
      80% { opacity: 1; transform: translateX(-50%) scale(1); }
      100% { opacity: 0; transform: translateX(-50%) scale(1.04); }
    }
    /* Frenzy: just the pill (the flickering screen-edge glow was removed) */
    .rm-frenzy {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 11;
    }
    .rm-frenzy-pill {
      position: absolute;
      left: calc(var(--rm-shaft-x, 0px) + var(--rm-shaft-w, 400px) / 2);
      top: calc(var(--rm-top-offset, 0px) + 150px);
      transform: translateX(-50%);
      border-color: #f97316;
      color: #fed7aa;
      font-weight: 900;
      white-space: nowrap;
    }
    .rm-retention-strip {
      display: flex;
      flex-direction: column;
      gap: 4px;
      width: 100%;
    }
    .rm-retention-line {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      font-family: 'Lilita One', 'Fredoka', system-ui, sans-serif;
      font-size: 12px;
      color: #fde68a;
      text-shadow: 0 2px 0 #1a1310;
      text-align: center;
    }
    .rm-retention-line img {
      width: 18px;
      height: 18px;
      object-fit: contain;
    }
    .rm-retention-line .rm-btn {
      min-height: 30px;
      padding: 3px 10px;
      font-size: 12px;
    }
    .rm-unlock-progress {
      position: relative;
      width: 100%;
      height: 14px;
      border-radius: 7px;
      border: 2px solid #1a1310;
      background: #1e1612;
      overflow: hidden;
      margin-top: 3px;
    }
    .rm-unlock-progress > span:first-child {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      background: linear-gradient(90deg, #d97706, #fbbf24);
    }
    .rm-unlock-progress > span:last-child {
      position: relative;
      display: block;
      font-size: 9px;
      line-height: 10px;
      text-align: center;
      color: #fffbeb;
      text-shadow: 0 1px 0 #1a1310;
    }
    .rm-modal-note {
      text-align: center;
      font-size: 11px;
      color: #cbd5e1;
      font-weight: 800;
    }
    .rm-chain {
      position: absolute;
      top: calc(var(--rm-top-offset, 0px) + 102px);
      left: calc(var(--rm-shaft-x, 0px) + var(--rm-shaft-w, 400px) / 2);
      transform-origin: 50% 50%;
      pointer-events: none;
      z-index: 13;
      font-family: 'Lilita One', 'Fredoka', system-ui, sans-serif;
      font-weight: 900;
      white-space: nowrap;
      text-shadow: 0 3px 0 #1a1310, 0 0 14px rgba(0, 0, 0, 0.75);
      letter-spacing: 0.5px;
    }
    @media (max-width: 899px) {
      .rm-chain {
        top: max(calc(var(--rm-top-offset, 0px) + 76px), calc(var(--rm-stack-bottom, 92px) + 8px));
        font-size: clamp(14px, 3.8vw, 19px);
      }
      .rm-frenzy-pill {
        top: max(calc(var(--rm-top-offset, 0px) + 148px), calc(var(--rm-stack-bottom, 92px) + 42px));
      }
    }
    .rm-coin-bump {
      animation: rmCoinBump 0.22s ease-out;
    }
    @keyframes rmCoinBump {
      0% { transform: scale(1); }
      45% { transform: scale(1.13); border-color: #fde047; }
      100% { transform: scale(1); }
    }
    .rm-anomaly-pill {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(20, 14, 11, 0.92);
      border: 2px solid #fb923c;
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 11px;
      font-weight: 900;
      color: #fffbeb;
      text-shadow: 0 1px 0 #120c08;
      box-shadow: 0 3px 0 #1a1310;
      pointer-events: none;
      max-width: calc(100vw - 24px);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rm-frenzy-meter {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(20, 14, 11, 0.9);
      border: 2px solid #4a3728;
      border-radius: 999px;
      padding: 3px 9px;
      font-size: 10px;
      font-weight: 900;
      color: #fde68a;
      pointer-events: none;
    }
    .rm-frenzy-meter.hot {
      border-color: #f97316;
      color: #fed7aa;
      box-shadow: 0 0 12px rgba(249, 115, 22, 0.55);
    }
    .rm-frenzy-meter-track {
      width: 66px;
      height: 7px;
      background: #1a1310;
      border-radius: 999px;
      overflow: hidden;
    }
    .rm-frenzy-meter-fill {
      display: block;
      height: 100%;
      background: linear-gradient(90deg, #f59e0b 0%, #ef4444 100%);
      transition: width 0.09s linear;
    }
    .rm-run-highlights {
      display: flex;
      justify-content: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .rm-highlight-pill {
      background: rgba(15, 11, 9, 0.72);
      border: 1.5px solid #6b4c30;
      border-radius: 999px;
      padding: 3px 9px;
      font-size: 11px;
      color: #cbd5e1;
      font-weight: 700;
    }
    .rm-highlight-pill b {
      color: #fde047;
    }
    .rm-quick-pop {
      animation: rmQuickPop 0.28s ease-out;
    }
    @keyframes rmQuickPop {
      0% { transform: scale(1); }
      40% { transform: scale(1.1); filter: brightness(1.35); }
      100% { transform: scale(1); }
    }
    .rm-badge-count {
      position: absolute;
      top: -7px;
      right: -7px;
      min-width: 20px;
      height: 20px;
      border-radius: 999px;
      background: #ef4444;
      border: 2px solid #1a1310;
      color: #ffffff;
      font-size: 11px;
      font-weight: 900;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0 4px;
    }
    .rm-dot {
      position: absolute;
      top: 5px;
      right: 5px;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #ef4444;
      border: 2px solid #1a1310;
    }
    .rm-arcade-console {
      position: absolute;
      bottom: max(10px, env(safe-area-inset-bottom));
      left: 50%;
      transform: translateX(-50%);
      background: linear-gradient(180deg, #332720 0%, #1e1612 100%);
      border: 3px solid #1a1310;
      box-shadow: inset 0 2px 0 rgba(255, 235, 200, 0.16), 0 6px 18px rgba(0,0,0,0.65);
      border-radius: 16px;
      padding: 7px;
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      justify-content: center;
      width: max-content;
      max-width: calc(100vw - 16px);
      z-index: 12;
      pointer-events: auto;
    }
    @media (min-width: 900px) and (min-aspect-ratio: 11/10) {
      .rm-hud-top > .rm-pill-row:first-child {
        max-width: max(180px, calc(var(--rm-shaft-x, 220px) - 16px));
      }
      .rm-boss-row,
      .rm-perk-strip,
      .rm-anomaly-pill,
      .rm-frenzy-meter {
        max-width: max(180px, calc(var(--rm-shaft-x, 220px) - 16px));
      }
      .rm-boss-bar {
        max-width: 100%;
        flex-wrap: wrap;
      }
      .rm-arcade-console {
        left: auto;
        right: 12px;
        bottom: 16px;
        transform: none;
        flex-direction: column;
        align-items: stretch;
        width: clamp(156px, calc(var(--rm-shaft-x, 220px) - 24px), 206px);
        padding: 9px;
        gap: 7px;
      }
      .rm-gate-hp-bar {
        align-self: flex-start;
        width: max(180px, calc(var(--rm-shaft-x, 220px) - 16px));
      }
      .rm-toast {
        top: 14px;
      }
    }
    @media (max-height: 500px) and (min-aspect-ratio: 11/10) {
      .rm-arcade-console {
        bottom: 6px;
        padding: 5px;
        gap: 4px;
      }
      .rm-arcade-console .rm-btn {
        min-height: 36px;
        padding: 4px 8px;
        font-size: 11px;
      }
      .arcade-modal-shell {
        max-height: 94dvh;
        gap: 5px;
      }
    }
    .rm-bottom-bar {
      position: absolute;
      bottom: max(12px, env(safe-area-inset-bottom));
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      gap: 8px;
      justify-content: center;
      z-index: 12;
    }
    .rm-modal-backdrop {
      position: absolute;
      inset: 0;
      background: rgba(10, 8, 7, 0.78);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: clamp(8px, 2.5vw, 16px);
      pointer-events: auto;
      z-index: 50;
    }
    .rm-modal,
    .arcade-modal-shell {
      position: relative;
      width: min(490px, 100%);
      max-height: 88dvh;
      overflow: hidden;
      background: #231b16;
      border-style: solid;
      border-width: clamp(14px, 3.2vw, 22px);
      border-image-source: url("${UI_MODAL_FRAME_URL}");
      border-image-slice: 74;
      border-image-repeat: stretch;
      box-shadow: inset 0 0 26px rgba(0, 0, 0, 0.75), 0 24px 55px rgba(0, 0, 0, 0.85);
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      color: #fffbeb;
      scrollbar-width: none;
      -ms-overflow-style: none;
      animation: rmModalIn 0.22s cubic-bezier(0.22, 1.25, 0.36, 1);
    }
    @keyframes rmModalIn {
      from { opacity: 0; transform: scale(0.93) translateY(10px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    .rm-scroll-area {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: none;
      -ms-overflow-style: none;
      padding-right: 1px;
    }
    .rm-modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .rm-header-plaque {
      background: linear-gradient(180deg, #4b3526 0%, #312117 100%);
      border: 2.5px solid #120c08;
      box-shadow: inset 0 2px 0 rgba(255, 225, 165, 0.25), 0 3px 0 #120c08;
      border-radius: 10px;
      padding: 6px 12px;
      color: #fbbf24;
      font-weight: 900;
      font-size: clamp(14px, 3.5vw, 18px);
      text-shadow: 0 2px 0 #120c08;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      letter-spacing: 0.4px;
      white-space: nowrap;
    }
    .rm-close-btn {
      min-width: 44px;
      min-height: 44px;
      padding: 6px;
      border-radius: 10px;
      background: linear-gradient(180deg, #7f1d1d 0%, #450a0a 100%);
      border: 2.5px solid #120c08;
      box-shadow: inset 0 2px 0 rgba(255, 200, 200, 0.25), 0 3px 0 #120c08;
      flex-shrink: 0;
    }
    .rm-crown-icon {
      width: 52px;
      height: 52px;
      object-fit: contain;
      display: block;
      margin: -2px auto 0 auto;
      flex-shrink: 0;
      filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.75));
    }
    .rm-new-best {
      align-self: center;
      background: linear-gradient(180deg, #fde047 0%, #d97706 100%);
      border: 2px solid #120c08;
      color: #120c08;
      font-size: 11px;
      font-weight: 900;
      padding: 2px 10px;
      border-radius: 999px;
      letter-spacing: 0.8px;
      box-shadow: 0 2px 0 #120c08;
    }
    .rm-stat-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .rm-stat-plaque {
      background: linear-gradient(180deg, #271d17 0%, #17110d 100%);
      border: 2.5px solid #6b4c30;
      box-shadow: inset 0 2px 0 rgba(255, 225, 170, 0.14), inset 0 -4px 10px rgba(0, 0, 0, 0.55), 0 3px 0 #120c08;
      border-radius: 12px;
      padding: 10px 8px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    }
    .rm-stat-coin-svg svg {
      width: 34px;
      height: 34px;
      display: block;
    }
    .rm-upgrade-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .rm-upgrade-plaque {
      background: linear-gradient(180deg, #3c2e24 0%, #271d16 100%);
      border: 2.5px solid #120c08;
      box-shadow: inset 0 2px 0 rgba(255, 235, 195, 0.16), 0 3px 0 #120c08;
      border-radius: 12px;
      padding: 7px 8px;
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .rm-icon-socket {
      width: 46px;
      height: 46px;
      border-radius: 10px;
      background: #181210;
      border: 2px solid #4a3728;
      box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.75);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      padding: 3px;
    }
    .rm-icon-socket img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .rm-lv-pill {
      display: inline-block;
      background: #181210;
      border: 1.5px solid #8c5a2b;
      color: #fbbf24;
      font-size: 10px;
      font-weight: 900;
      padding: 1px 6px;
      border-radius: 6px;
      letter-spacing: 0.4px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .rm-buy-btn {
      min-width: 78px;
      min-height: 40px;
      padding: 6px 9px;
      font-size: 12px;
      flex-shrink: 0;
    }
    .rm-buy-btn.unaffordable {
      opacity: 0.72;
      background: linear-gradient(180deg, #3b3531 0%, #24201d 100%);
      box-shadow: 0 3px 0 #120c08;
    }
    .rm-upgrade-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .rm-skin-card {
      background: linear-gradient(180deg, #3c2e24 0%, #241b16 100%);
      border: 2.5px solid #120c08;
      box-shadow: inset 0 2px 0 rgba(255, 235, 195, 0.16), 0 3px 0 #120c08;
      border-radius: 12px;
      padding: 8px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      text-align: center;
      min-width: 0;
    }
    .rm-skin-name {
      font-weight: 900;
      font-size: 12px;
      text-shadow: 0 2px 0 #120c08;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .rm-skin-showcase {
      width: 62px;
      height: 62px;
      border-radius: 14px;
      background: #181210;
      border: 2.5px solid #8c5a2b;
      box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.8);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 5px;
    }
    .rm-skin-showcase img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .rm-toast {
      position: absolute;
      top: max(calc(var(--rm-top-offset, 72px) + 6px), calc(var(--rm-stack-bottom, 86px) + 6px));
      left: 50%;
      transform: translateX(-50%);
      background: #1a1310;
      border: 2px solid #fbbf24;
      color: #fde047;
      padding: 7px 14px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 900;
      z-index: 60;
      pointer-events: none;
      white-space: nowrap;
      max-width: 90vw;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rm-aim-stats-pill {
      position: fixed;
      bottom: max(12px, env(safe-area-inset-bottom));
      left: 50%;
      transform: translateX(-50%);
      background: rgba(20, 14, 11, 0.88);
      border: 1.8px solid #fbbf24;
      border-radius: 999px;
      padding: 4px 12px;
      font-size: 11px;
      font-weight: 900;
      color: #fde68a;
      pointer-events: none;
      z-index: 9;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.65);
    }
    @media (max-width: 899px) {
      .rm-aim-stats-pill {
        bottom: var(--rm-aim-stats-bottom, max(72px, calc(env(safe-area-inset-bottom) + 66px)));
      }
    }
    @media (max-height: 480px) {
      .rm-aim-stats-pill {
        left: 12px;
        transform: none;
        bottom: 10px;
      }
    }
    .rm-banner-slot {
      width: 100%;
      min-width: 320px;
      max-width: 728px;
      height: 50px;
      margin: 12px auto 0 auto;
      background: transparent;
      border: none;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      color: #cbd5e1;
      flex-shrink: 0;
      overflow: hidden;
    }
    .rm-banner-slot.suppressed {
      min-width: 0;
      height: 0 !important;
      visibility: hidden;
      pointer-events: none;
      margin: 0;
      padding: 0;
    }
    .rm-ftue {
      position: absolute;
      top: calc(var(--rm-top-offset, 0px) + 150px);
      left: 50%;
      transform: translateX(-50%);
      text-align: center;
      pointer-events: none;
      z-index: 15;
    }
    .rm-ftue-marker {
      position: absolute;
      width: 0;
      height: 0;
      pointer-events: none;
      z-index: 15;
    }
    .rm-ftue-ring {
      position: absolute;
      left: -34px;
      top: -34px;
      width: 68px;
      height: 68px;
      border-radius: 50%;
      border: 3px solid #fde047;
      box-shadow: 0 0 18px rgba(253, 224, 71, 0.75), inset 0 0 12px rgba(253, 224, 71, 0.45);
      animation: rmFtueRing 1.1s ease-out infinite;
    }
    .rm-ftue-glyph {
      position: absolute;
      left: -20px;
      top: 4px;
      filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.8));
    }
    .rm-ftue-glyph-tap {
      animation: rmFtueTap 1.1s ease-in-out infinite;
    }
    .rm-ftue-glyph-click {
      left: -17px;
      top: -17px;
      animation: rmReticleBob 1.5s ease-in-out infinite;
    }
    .rm-ftue-glyph-pull {
      left: -19px;
      top: 26px;
      animation: rmPullUp 1.3s ease-in-out infinite;
    }
    .rm-slam-prompt {
      position: absolute;
      width: 0;
      height: 0;
      pointer-events: none;
      z-index: 16;
    }
    .rm-slam-ring {
      position: absolute;
      left: -40px;
      top: -40px;
      width: 80px;
      height: 80px;
      border-radius: 50%;
      border: 3px solid #22d3ee;
      box-shadow: 0 0 20px rgba(34, 211, 238, 0.8);
      animation: rmFtueRing 0.8s ease-out infinite;
    }
    .rm-slam-text {
      position: absolute;
      left: 0;
      top: 44px;
      transform: translateX(-50%);
      white-space: nowrap;
      border-color: #22d3ee;
      color: #a5f3fc;
      font-weight: 900;
      animation: rmSlamBob 0.8s ease-in-out infinite;
    }
    @keyframes rmSlamBob {
      0%, 100% { transform: translateX(-50%) scale(1); }
      50% { transform: translateX(-50%) scale(1.08); }
    }
    @keyframes rmFtueRing {
      0% { transform: scale(0.7); opacity: 1; }
      100% { transform: scale(1.35); opacity: 0; }
    }
    @keyframes rmFtueTap {
      0%, 100% { transform: translateY(10px); }
      45% { transform: translateY(0px) scale(0.92); }
    }
    @keyframes rmReticleBob {
      0%, 100% { transform: translateY(0px); opacity: 0.95; }
      50% { transform: translateY(6px); opacity: 0.72; }
    }
    .rm-floating-brand {
      position: absolute;
      bottom: max(112px, 14vh);
      left: 50%;
      transform: translateX(-50%);
      z-index: 14;
      pointer-events: none;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: opacity 0.24s ease;
    }
    .rm-floating-brand img {
      width: min(210px, 46vw);
      max-height: 78px;
      object-fit: contain;
      filter: drop-shadow(0 8px 16px rgba(0, 0, 0, 0.82));
    }
    .rm-floating-brand.fading {
      opacity: 0;
    }
    @keyframes rmPullUp {
      0%, 100% { transform: translateY(0px); opacity: 0.95; }
      50% { transform: translateY(-28px); opacity: 0.65; }
    }
    .rm-title-overlay {
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 50% 45%, #1d140f 0%, #0a0706 78%);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 25;
      pointer-events: auto;
      transition: opacity 0.22s ease, transform 0.22s ease;
    }
    .rm-title-overlay.hiding {
      opacity: 0;
      transform: scale(1.03);
      pointer-events: none;
    }
    .rm-home-stage {
      position: relative;
      width: min(560px, 100vw);
      height: 100%;
      background-color: #120c08;
      background-size: cover;
      background-position: center center;
      background-repeat: no-repeat;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
      box-sizing: border-box;
      box-shadow: 0 0 70px rgba(0, 0, 0, 0.95);
      overflow: hidden;
    }
    .rm-home-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-shrink: 0;
      z-index: 2;
    }
    .rm-home-wallet {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .rm-home-utils {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .rm-home-util-btn {
      min-width: 44px;
      min-height: 44px;
      padding: 6px;
      border-radius: 12px;
      border-color: #8c5a2b;
      background: linear-gradient(180deg, #5e412b 0%, #2f1f14 100%);
      box-shadow: inset 0 2px 0 rgba(255, 225, 165, 0.3), 0 4px 0 #120c08;
    }
    .rm-home-hero {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      margin-top: 2px;
      flex-shrink: 0;
      z-index: 2;
    }
    .rm-logo-img {
      width: min(330px, 78vw);
      max-height: 20vh;
      object-fit: contain;
      filter: drop-shadow(0 10px 20px rgba(0, 0, 0, 0.9));
      animation: rmLogoFloat 3.2s ease-in-out infinite;
      pointer-events: none;
    }
    .rm-home-best-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(18, 12, 8, 0.9);
      border: 2px solid #c98a36;
      border-radius: 999px;
      padding: 4px 14px;
      font-size: 12px;
      font-weight: 900;
      color: #fde68a;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.75);
      white-space: nowrap;
    }
    .rm-home-spacer {
      flex: 1 1 auto;
      min-height: 120px;
      pointer-events: none;
    }
    .rm-home-bottom {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      width: 100%;
      flex-shrink: 0;
      z-index: 2;
    }
    .rm-home-play-wrap {
      padding: 4px;
      border-radius: 20px;
      background: linear-gradient(180deg, #fbbf24 0%, #925216 52%, #5c320d 100%);
      border: 2.5px solid #120c08;
      box-shadow: 0 6px 0 #120c08, 0 10px 24px rgba(0, 0, 0, 0.78);
    }
    .rm-home-play-btn {
      min-width: min(250px, 68vw);
      min-height: 56px;
      font-family: 'Lilita One', 'Fredoka', system-ui, sans-serif;
      font-size: 26px;
      letter-spacing: 1.5px;
      border-radius: 15px;
      border: 2.5px solid #14532d;
      background: linear-gradient(180deg, #4ade80 0%, #16a34a 58%, #15803d 100%);
      box-shadow: inset 0 3px 0 rgba(255, 255, 255, 0.52);
      color: #ffffff;
      text-shadow: 0 3px 0 #14532d;
    }
    .rm-home-dock {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 7px;
      width: 100%;
      max-width: 420px;
    }
    .rm-home-dock-btn {
      position: relative;
      flex-direction: column;
      gap: 3px;
      min-height: 58px;
      padding: 6px 4px;
      font-size: 11px;
      font-weight: 900;
      border-radius: 13px;
      border-color: #8c5a2b;
      background: linear-gradient(180deg, #493221 0%, #251911 100%);
      box-shadow: inset 0 2px 0 rgba(255, 225, 165, 0.2), 0 4px 0 #120c08;
    }
    .rm-home-dock-btn.rm-btn-primary {
      border-color: #fbbf24;
      background: linear-gradient(180deg, #38bdf8 0%, #0284c7 100%);
      box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.48), 0 4px 0 #0c4a6e, 0 5px 0 #120c08;
    }
    .rm-home-dock-btn img {
      width: 24px;
      height: 24px;
      object-fit: contain;
    }
    .rm-home-dock-lbl {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      line-height: 1.1;
    }
    .rm-settings-shell {
      position: relative;
      width: min(440px, 94vw, calc(90dvh * 534 / 874));
      aspect-ratio: 534 / 874;
      background-size: 100% 100%;
      background-repeat: no-repeat;
      border-radius: 22px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.92);
      animation: rmModalIn 0.22s cubic-bezier(0.22, 1.25, 0.36, 1);
      overflow: hidden;
    }
    .rm-settings-title {
      position: absolute;
      top: 6.4%;
      left: 19%;
      right: 19%;
      height: 9.8%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: 'Lilita One', 'Fredoka', system-ui, sans-serif;
      font-size: clamp(19px, 4.8vw, 26px);
      letter-spacing: 1.2px;
      text-transform: uppercase;
      color: #fde047;
      text-shadow: 0 3px 0 #1a1310, 0 0 12px rgba(251, 191, 36, 0.35);
      pointer-events: none;
    }
    .rm-settings-close-hit {
      position: absolute;
      top: 8.8%;
      right: 2.2%;
      width: 13.6%;
      height: 8.2%;
      background: transparent;
      border: none;
      border-radius: 12px;
      cursor: pointer;
      padding: 0;
    }
    .rm-settings-close-hit:hover {
      background: rgba(255, 255, 255, 0.08);
    }
    .rm-settings-close-hit:active {
      background: rgba(0, 0, 0, 0.18);
    }
    .rm-settings-body {
      position: absolute;
      top: 19.2%;
      bottom: 6.8%;
      left: 7.4%;
      right: 7.4%;
      display: flex;
      flex-direction: column;
      gap: 6px;
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: none;
      -ms-overflow-style: none;
      padding: 2px 3px 4px 3px;
    }
    .rm-settings-body::-webkit-scrollbar {
      display: none;
      width: 0;
      height: 0;
    }
    .rm-set-card {
      min-height: 39px;
      border-radius: 10px;
      border: 1.5px solid #5c3d24;
      background: linear-gradient(180deg, #3c291c 0%, #261810 100%);
      box-shadow: inset 0 1.5px 0 rgba(255, 225, 175, 0.14), 0 2.5px 0 #120c08;
      color: #fffbeb;
      padding: 5px 9px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12.5px;
      font-weight: 800;
      cursor: pointer;
      flex-shrink: 0;
    }
    .rm-set-card:hover {
      filter: brightness(1.06);
    }
    .rm-set-lbl {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }
    .rm-set-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 54px;
      min-height: 28px;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 900;
      border: 1.5px solid #120c08;
      box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, 0.28), 0 2px 0 #120c08;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .rm-set-pill.on {
      background: linear-gradient(180deg, #4ade80 0%, #16a34a 100%);
      color: #ffffff;
      text-shadow: 0 1.5px 0 #14532d;
    }
    .rm-set-pill.off {
      background: linear-gradient(180deg, #574942 0%, #3b302b 100%);
      color: #e2e8f0;
    }
    .rm-set-pill.gold {
      background: linear-gradient(180deg, #fbbf24 0%, #d97706 100%);
      color: #1a1310;
    }
    .rm-set-pill.blue {
      background: linear-gradient(180deg, #38bdf8 0%, #0284c7 100%);
      color: #ffffff;
    }
    .rm-set-seg {
      display: inline-flex;
      background: #17100c;
      border: 1.5px solid #4a3322;
      border-radius: 999px;
      padding: 2px;
      gap: 2px;
      flex-shrink: 0;
    }
    .rm-set-seg-btn {
      border: none;
      background: transparent;
      color: #cbd5e1;
      font-size: 10.5px;
      font-weight: 900;
      padding: 4px 8px;
      border-radius: 999px;
      cursor: pointer;
    }
    .rm-set-seg-btn.active-off {
      background: #b91c1c;
      color: #fff;
    }
    .rm-set-seg-btn.active-low {
      background: #d97706;
      color: #fff;
    }
    .rm-set-seg-btn.active-high {
      background: #16a34a;
      color: #fff;
    }
    .rm-set-legal-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
      flex-shrink: 0;
    }
    .rm-set-legal-btn {
      min-height: 34px;
      border-radius: 9px;
      border: 1.5px solid #5c3d24;
      background: linear-gradient(180deg, #352418 0%, #21160f 100%);
      color: #fde68a;
      font-size: 10.5px;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 4px 5px;
      text-decoration: none;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rm-boss-bar {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(26, 19, 16, 0.9);
      border: 2px solid #1a1310;
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 900;
      color: #fde68a;
      pointer-events: none;
      box-shadow: 0 3px 0 #1a1310;
      max-width: calc(100vw - 24px);
    }
    .rm-boss-track {
      width: 78px;
      height: 8px;
      background: #2e2017;
      border: 1.5px solid #1a1310;
      border-radius: 999px;
      overflow: hidden;
      flex-shrink: 0;
    }
    .rm-boss-fill {
      height: 100%;
      background: linear-gradient(90deg, #f59e0b, #ef4444);
      transition: width 0.15s ease;
    }
    .rm-boss-pulse {
      animation: rmBossPulse 0.9s ease-in-out infinite;
    }
    .rm-gate-hp-bar {
      align-self: center;
      width: min(360px, calc(100vw - 24px));
      background: linear-gradient(180deg, #3b1318 0%, #220b0e 100%);
      border: 2.5px solid #1a1310;
      border-radius: 12px;
      padding: 5px 10px;
      box-shadow: inset 0 2px 0 rgba(255, 180, 180, 0.2), 0 4px 0 #1a1310;
      display: none;
      flex-direction: column;
      gap: 4px;
      pointer-events: none;
    }
    .rm-gate-hp-bar.critical {
      border-color: #fbbf24;
      animation: rmGateCritical 0.75s ease-in-out infinite;
    }
    @keyframes rmGateCritical {
      0%, 100% { box-shadow: 0 0 8px rgba(251, 191, 36, 0.45), 0 4px 0 #1a1310; }
      50% { box-shadow: 0 0 18px rgba(239, 68, 68, 0.85), 0 4px 0 #1a1310; }
    }
    .rm-gate-hp-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      font-weight: 900;
      color: #fecaca;
      text-shadow: 0 1px 0 #120c08;
    }
    .rm-gate-hp-track {
      width: 100%;
      height: 10px;
      background: #18090b;
      border: 1.5px solid #120c08;
      border-radius: 999px;
      overflow: hidden;
    }
    .rm-gate-hp-fill {
      height: 100%;
      background: linear-gradient(90deg, #ef4444 0%, #f97316 55%, #fde047 100%);
      transition: width 0.08s linear;
    }
    .rm-boss-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      pointer-events: none;
    }
    .rm-fullshaft-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: linear-gradient(180deg, #4b3519 0%, #2d1d0b 100%);
      border: 2px solid #fbbf24;
      box-shadow: 0 3px 0 #1a1310, 0 0 10px rgba(251, 191, 36, 0.35);
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 900;
      color: #fde047;
      text-shadow: 0 1px 0 #120c08;
      white-space: nowrap;
    }
    .rm-ascension-crest-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: linear-gradient(180deg, #6b4c14 0%, #3d2807 100%);
      border: 2px solid #fde047;
      box-shadow: inset 0 1px 0 rgba(255, 250, 210, 0.4), 0 3px 0 #1a1310;
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 900;
      color: #fffbeb;
      text-shadow: 0 1px 0 #120c08;
      white-space: nowrap;
    }
    .rm-victory-shell {
      overflow: visible;
      padding-top: 38px;
    }
    .rm-sunburst {
      position: absolute;
      top: -90px;
      left: 50%;
      width: 260px;
      height: 260px;
      margin-left: -130px;
      background: conic-gradient(
        from 0deg,
        rgba(253, 224, 71, 0.28) 0deg 15deg,
        transparent 15deg 30deg,
        rgba(251, 191, 36, 0.26) 30deg 45deg,
        transparent 45deg 60deg,
        rgba(253, 224, 71, 0.28) 60deg 75deg,
        transparent 75deg 90deg,
        rgba(251, 191, 36, 0.26) 90deg 105deg,
        transparent 105deg 120deg,
        rgba(253, 224, 71, 0.28) 120deg 135deg,
        transparent 135deg 150deg,
        rgba(251, 191, 36, 0.26) 150deg 165deg,
        transparent 165deg 180deg,
        rgba(253, 224, 71, 0.28) 180deg 195deg,
        transparent 195deg 210deg,
        rgba(251, 191, 36, 0.26) 210deg 225deg,
        transparent 225deg 240deg,
        rgba(253, 224, 71, 0.28) 240deg 255deg,
        transparent 255deg 270deg,
        rgba(251, 191, 36, 0.26) 270deg 285deg,
        transparent 285deg 300deg,
        rgba(253, 224, 71, 0.28) 300deg 315deg,
        transparent 315deg 330deg,
        rgba(251, 191, 36, 0.26) 330deg 345deg,
        transparent 345deg 360deg
      );
      border-radius: 50%;
      mask-image: radial-gradient(circle, #000 18%, transparent 72%);
      -webkit-mask-image: radial-gradient(circle, #000 18%, transparent 72%);
      animation: rmSunburstSpin 18s linear infinite;
      pointer-events: none;
      z-index: 1;
    }
    @keyframes rmSunburstSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    .rm-victory-crest-wrap {
      position: absolute;
      top: -54px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      z-index: 3;
      pointer-events: none;
    }
    .rm-victory-crest {
      width: 86px;
      height: 86px;
      object-fit: contain;
      filter: drop-shadow(0 6px 12px rgba(0, 0, 0, 0.85));
    }
    .rm-victory-stars {
      display: inline-flex;
      gap: 2px;
      filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.85));
    }
    .rm-victory-ribbon {
      align-self: center;
      position: relative;
      z-index: 2;
      background: linear-gradient(180deg, #4b3526 0%, #2b1c12 100%);
      border: 2.5px solid #fbbf24;
      box-shadow: inset 0 2px 0 rgba(255, 240, 200, 0.3), 0 4px 0 #120c08;
      border-radius: 10px;
      padding: 4px 16px;
      color: #fde68a;
      font-weight: 900;
      font-size: 13px;
      letter-spacing: 0.8px;
      text-shadow: 0 2px 0 #120c08;
    }
    .rm-victory-title {
      font-size: clamp(18px, 4.4vw, 22px);
      font-weight: 900;
      color: #fde047;
      text-shadow: 0 3px 0 #120c08;
      letter-spacing: 0.6px;
      margin-top: 2px;
    }
    .rm-victory-quote {
      font-size: 12px;
      font-style: italic;
      color: #fef3c7;
      line-height: 1.35;
      margin-top: 4px;
      text-shadow: 0 1px 0 #120c08;
    }
    .rm-btn-ascend {
      background: linear-gradient(180deg, #dc2626 0%, #b45309 100%);
      border-color: #fde047;
      box-shadow: inset 0 2px 0 rgba(255, 235, 190, 0.5), 0 4px 0 #7f1d1d, 0 6px 0 #1a1310;
      color: #fffbeb;
    }
    .rm-teaser-banner {
      background: linear-gradient(180deg, #4a3118 0%, #2a1b0d 100%);
      border: 2.5px solid #fbbf24;
      border-radius: 12px;
      padding: 8px 10px;
      display: flex;
      align-items: center;
      gap: 8px;
      box-shadow: inset 0 2px 0 rgba(255, 235, 195, 0.2), 0 3px 0 #120c08;
    }
    .rm-achievement-card {
      background: linear-gradient(180deg, #3c2e24 0%, #271d16 100%);
      border: 2.5px solid #120c08;
      box-shadow: inset 0 2px 0 rgba(255, 235, 195, 0.16), 0 3px 0 #120c08;
      border-radius: 12px;
      padding: 7px 9px;
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
    }
    .rm-achievement-card.unlocked {
      border-color: #fbbf24;
    }
    .rm-achievement-card.locked {
      opacity: 0.78;
    }
    @keyframes rmBossPulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.24); }
    }
    .rm-skin-thumb {
      width: 40px;
      height: 40px;
      object-fit: contain;
      flex-shrink: 0;
      filter: drop-shadow(0 2px 2px rgba(0,0,0,0.6));
    }
    @keyframes rmLogoFloat {
      0%, 100% { transform: translateY(-4px); }
      50% { transform: translateY(4px); }
    }
    .rm-play-btn {
      min-width: 210px;
      min-height: 58px;
      font-size: 22px;
      letter-spacing: 1px;
      border-radius: 16px;
      box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.5), 0 5px 0 #14532d, 0 8px 18px rgba(34, 197, 94, 0.35);
    }
    .rm-running-skills {
      flex-wrap: wrap;
      justify-content: center;
      max-width: calc(100vw - 12px);
      gap: 6px;
    }
    .rm-running-skills .rm-btn {
      padding: 5px 9px;
      min-height: 40px;
      font-size: 12px;
    }
    .rm-skill-btn {
      position: relative;
      overflow: hidden;
      padding: 4px 9px;
      min-height: 40px;
      gap: 6px;
      background: linear-gradient(180deg, #1e3a5f 0%, #0f172a 100%);
      border-color: #38bdf8;
    }
    .rm-skill-btn.ready {
      box-shadow: 0 0 14px rgba(34, 211, 238, 0.55), 0 4px 0 #120c08;
    }
    .rm-skill-btn.active,
    .rm-skill-btn.active:disabled {
      opacity: 1;
      background: linear-gradient(180deg, #ea580c 0%, #9a3412 100%);
      border-color: #fde047;
      box-shadow: 0 0 16px rgba(251, 191, 36, 0.65), 0 4px 0 #120c08;
    }
    .rm-skill-btn:disabled:not(.active) {
      opacity: 0.78;
    }
    .rm-skill-sweep {
      position: absolute;
      inset: 0;
      pointer-events: none;
      opacity: 0;
    }
    .rm-skill-ico {
      width: 26px;
      height: 26px;
      object-fit: contain;
      position: relative;
      z-index: 1;
    }
    .rm-skill-col {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      line-height: 1.1;
      position: relative;
      z-index: 1;
      min-width: 0;
    }
    .rm-skill-sub {
      font-size: 9px;
      color: #bae6fd;
      letter-spacing: 0.4px;
    }
    @media (max-width: 899px) {
      .rm-running-skills {
        flex-wrap: nowrap;
        width: calc(100vw - 12px);
        max-width: calc(100vw - 12px);
        gap: 4px;
        padding: 0 2px;
      }
      .rm-running-skills .rm-btn {
        flex: 0.9 1 0;
        min-width: 0;
        min-height: 48px;
        padding: 4px 5px;
        font-size: clamp(9.5px, 2.6vw, 11px);
        gap: 3px;
      }
      .rm-running-skills .rm-skill-btn {
        flex: 1.12 1 0;
        padding: 4px 5px;
      }
      .rm-running-skills .rm-skill-ico {
        width: 20px;
        height: 20px;
        flex-shrink: 0;
      }
      .rm-running-skills .rm-skill-sub {
        font-size: 8.5px;
      }
    }
    .rm-perk-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      justify-content: flex-start;
      pointer-events: none;
      max-width: calc(100vw - 24px);
    }
    .rm-perk-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: rgba(20, 14, 11, 0.88);
      border: 1.5px solid #fbbf24;
      border-radius: 999px;
      padding: 2px 7px;
      font-size: 10px;
      font-weight: 800;
      color: #fffbeb;
    }
    .rm-perk-modal-shell {
      width: min(560px, 95vw);
    }
    .rm-title-ribbon-wrap {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
    }
    .rm-title-ribbon-bg {
      position: absolute;
      inset: -4px auto;
      width: min(320px, 78vw);
      height: 50px;
      object-fit: fill;
      pointer-events: none;
      opacity: 0.94;
    }
    .rm-title-ribbon-txt {
      position: relative;
      z-index: 1;
      font-weight: 900;
      font-size: 15px;
      color: #fffbeb;
      letter-spacing: 0.8px;
      text-shadow: 0 2px 0 #120c08;
    }
    .rm-perk-sub {
      text-align: center;
      font-size: 12px;
      color: #fde68a;
      font-weight: 800;
    }
    .rm-perk-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    .rm-perk-card {
      background: linear-gradient(180deg, #3c2e24 0%, #201712 100%);
      border: 2.5px solid #fbbf24;
      border-radius: 14px;
      padding: 10px 8px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 5px;
      text-align: center;
      cursor: pointer;
      color: #fffbeb;
      box-shadow: inset 0 2px 0 rgba(255, 235, 195, 0.2), 0 4px 0 #120c08;
      transition: transform 0.12s ease, box-shadow 0.12s ease;
      animation: rmModalIn 0.24s cubic-bezier(0.22, 1.25, 0.36, 1) backwards;
    }
    .rm-perk-card:nth-child(1) { animation-delay: 0.03s; }
    .rm-perk-card:nth-child(2) { animation-delay: 0.09s; }
    .rm-perk-card:nth-child(3) { animation-delay: 0.15s; }
    .rm-perk-card.is-synergy {
      box-shadow: 0 0 14px rgba(250, 204, 21, 0.4), inset 0 2px 0 rgba(255, 255, 220, 0.3), 0 4px 0 #120c08;
    }
    .rm-synergy-tag {
      font-size: 9px;
      font-weight: 900;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.85);
      border: 1px solid #38bdf8;
      color: #7dd3fc;
      letter-spacing: 0.4px;
    }
    .rm-synergy-tag.match {
      background: rgba(250, 204, 21, 0.2);
      border-color: #fde047;
      color: #fde047;
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
      }
    }
    .rm-reduced-motion *, .rm-reduced-motion *::before, .rm-reduced-motion *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
    .rm-perk-card:hover {
      transform: translateY(-3px);
      box-shadow: 0 0 18px rgba(251, 191, 36, 0.45), 0 6px 0 #120c08;
    }
    .rm-perk-badge {
      font-size: 9px;
      font-weight: 900;
      color: #120c08;
      padding: 2px 7px;
      border-radius: 999px;
      letter-spacing: 0.5px;
    }
    .rm-perk-icon-wrap {
      position: relative;
      width: 54px;
      height: 54px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .rm-perk-card-bg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
      opacity: 0.42;
    }
    .rm-perk-ico {
      position: relative;
      z-index: 1;
      transform: scale(1.4);
    }
    .rm-perk-title {
      font-weight: 900;
      font-size: 12px;
      color: #fef08a;
      text-shadow: 0 2px 0 #120c08;
    }
    .rm-perk-desc {
      font-size: 10px;
      color: #e2e8f0;
      line-height: 1.3;
    }
    .rm-skin-passive {
      width: 100%;
      background: rgba(15, 23, 42, 0.72);
      border: 1.5px solid #475569;
      border-radius: 8px;
      padding: 4px 6px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .rm-skin-passive-title {
      font-size: 10px;
      font-weight: 900;
      color: #38bdf8;
    }
    .rm-skin-passive-desc {
      font-size: 9.5px;
      color: #cbd5e1;
      line-height: 1.25;
    }
    .rm-user-pill {
      color: #bae6fd;
      border-color: #38bdf8;
    }
    @media (max-width: 520px) {
      .rm-perk-grid {
        grid-template-columns: 1fr;
      }
      .rm-skill-btn {
        min-height: 48px;
        padding: 4px 5px;
        font-size: 11px;
      }
    }
    @media (max-width: 430px) {
      .rm-pill {
        padding: 4px 8px;
        font-size: 11px;
        max-width: 48vw;
      }
      .rm-skill-ico {
        width: 20px;
        height: 20px;
      }
      .rm-arcade-console .rm-btn {
        min-height: 38px;
        padding: 6px 8px;
        font-size: 11px;
      }
      .rm-icon-socket {
        width: 40px;
        height: 40px;
      }
      .rm-buy-btn {
        min-width: 68px;
        min-height: 38px;
        padding: 5px 7px;
        font-size: 11px;
      }
      .rm-boss-track {
        width: 62px;
      }
    }
  `;
  document.head.appendChild(style);
}
