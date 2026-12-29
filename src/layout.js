/**
 * 四区几何计算
 * 输入屏幕宽高、安全区与关卡配置，输出上半区、下半区、收集区、槽位区所有卡牌的像素矩形
 * 纯函数，不依赖 tt，可在 Node 环境直接跑校验
 */

const MARGIN = 18;
const CARD_RATIO = 1.25;
const COLLECT_PAD = 6;
const COLLECT_CELL_GAP = 2;

/**
 * @param {number} W 屏幕逻辑宽
 * @param {number} H 屏幕逻辑高
 * @param {{top:number, bottom:number, left:number, right:number}} safeArea
 * @param {{left:number, top:number, width:number, height:number}} [capsule] 系统胶囊按钮矩形
 * @param {object} cfg 关卡配置（columns/columnDepth/poolCount/traySize/targetGoal）
 */
function computeLayout(W, H, safeArea, capsule, cfg) {
  const config = cfg || require('../levels').LEVELS[0];
  const safeTop = (safeArea && safeArea.top) || 0;
  const safeBottomEdge =
    safeArea && typeof safeArea.bottom === 'number' ? safeArea.bottom : H;
  const safeBottom = Math.max(0, H - safeBottomEdge);

  const poolRows = Math.ceil(config.poolCount / config.columns);
  const gap = Math.max(2, Math.min(4, W * 0.007));
  const rowGap = 3;
  const sectionGap = Math.max(16, Math.min(22, H * 0.023));
  const hudY = safeTop + 8;
  const capsuleBottom = capsule && typeof capsule.top === 'number'
    ? capsule.top + (capsule.height || 32) : hudY + 28;
  const titleY = Math.max(hudY + 36, capsuleBottom + 8);
  const yardY = titleY + 80;
  const bottomLimit = H - safeBottom - 22;
  const availableH = bottomLimit - yardY;
  const collectH = Math.max(30, Math.min(42, W * 0.1));
  let cardW = (W - 2 * MARGIN - (config.columns - 1) * gap) / config.columns;
  let cardH = cardW * CARD_RATIO;
  // Reserve enough space for the dense stack, pool, collection and tray.
  const regionCount = poolRows > 0 ? 4 : 3;
  const maxCardH = (availableH - collectH - sectionGap * (regionCount - 1)
    - Math.max(0, poolRows - 1) * rowGap - (config.columnDepth - 1) * 5) / (poolRows + 2);
  cardH = Math.min(cardH, Math.max(10, maxCardH));
  cardW = cardH / CARD_RATIO;
  const gridW = config.columns * cardW + (config.columns - 1) * gap;
  const startX = (W - gridW) / 2;
  const poolH = poolRows ? poolRows * cardH + (poolRows - 1) * rowGap : 0;
  const trayH = cardH;
  const trayY = bottomLimit - trayH;
  const collectY = trayY - sectionGap - collectH;
  const poolY = poolRows ? collectY - sectionGap - poolH : collectY;
  const yardH = (poolRows ? poolY : collectY) - sectionGap - yardY;
  const stackOffset = config.columnDepth > 1
    ? Math.min(Math.max(4, cardH * 0.16), Math.max(0, (yardH - cardH) / (config.columnDepth - 1))) : 0;
  const toolbarW = 68;
  const toolbarGap = 8;
  const toolbarY = hudY;
  const titleW = Math.min(128, W - 2 * (MARGIN + 60));
  const trayGridW = config.traySize * cardW + (config.traySize - 1) * gap;
  const trayX = (W - trayGridW) / 2;

  const yardCards = [];
  const poolCards = [];
  const traySlots = [];

  for (let c = 0; c < config.columns; c++) {
    const x = startX + c * (cardW + gap);
    for (let d = 0; d < config.columnDepth; d++) {
      yardCards.push({
        col: c,
        depth: d,
        x,
        y: yardY + yardH - cardH - (config.columnDepth - 1 - d) * stackOffset,
        w: cardW,
        h: cardH,
      });
    }
  }

  for (let i = 0; i < config.poolCount; i++) {
    const col = i % config.columns;
    const row = Math.floor(i / config.columns);
    poolCards.push({
      index: i,
      x: startX + col * (cardW + gap),
      y: poolY + row * (cardH + rowGap),
      w: cardW,
      h: cardH,
    });
  }

  for (let i = 0; i < config.traySize; i++) {
    traySlots.push({
      index: i,
      x: trayX + i * (cardW + gap),
      y: trayY,
      w: cardW,
      h: cardH,
    });
  }

  // 收集区：targetGoal 个格子等分面板宽度，收集满即通关
  const collectSlots = [];
  const collectCellW =
    (gridW - COLLECT_PAD * 2 - (config.targetGoal - 1) * COLLECT_CELL_GAP) / config.targetGoal;
  const collectCellH = collectH - COLLECT_PAD * 2;
  for (let i = 0; i < config.targetGoal; i++) {
    collectSlots.push({
      index: i,
      x: startX + COLLECT_PAD + i * (collectCellW + COLLECT_CELL_GAP),
      y: collectY + COLLECT_PAD,
      w: collectCellW,
      h: collectCellH,
    });
  }

  // 弹窗：复活用左右双按钮，结算用整宽主按钮
  const modalW = Math.min(W - 4 * MARGIN, 340);
  const modalH = 200;
  const modalX = (W - modalW) / 2;
  const modalY = (H - modalH) / 2;
  const modalBtnH = 44;
  const modalBtnY = modalY + modalH - 16 - modalBtnH;
  const modalBtnW = (modalW - 2 * 24 - 12) / 2;
  const modal = {
    x: modalX,
    y: modalY,
    w: modalW,
    h: modalH,
    buttons: [
      { x: modalX + 24, y: modalBtnY, w: modalBtnW, h: modalBtnH },
      { x: modalX + 24 + modalBtnW + 12, y: modalBtnY, w: modalBtnW, h: modalBtnH },
    ],
    primary: { x: modalX + 24, y: modalBtnY, w: modalW - 48, h: modalBtnH },
  };

  return {
    // 关卡配置挂到 layout，后续 input/render 直接读
    config,

    W,
    H,
    safeTop,
    safeBottom,
    cardW,
    cardH,
    gap,
    startX,
    gridW,
    poolRows,
    sectionGap,
    hud: {
      x: MARGIN, y: hudY, w: W - 2 * MARGIN, h: yardY - hudY - 12,
      title: { x: (W - titleW) / 2, y: titleY, w: titleW, h: 32 },
      objective: { x: MARGIN, y: titleY + 43, w: W - MARGIN * 2, h: 24 },
      bar: { x: W / 2 - 70, y: titleY + 70, w: 112, h: 5 },
      sidebar: { x: MARGIN, y: toolbarY, w: toolbarW, h: 28 },
      daily: { x: MARGIN + toolbarW + toolbarGap, y: toolbarY, w: toolbarW, h: 28 },
      settings: { x: W - MARGIN - 52, y: titleY + 2, w: 52, h: 28 },
    },
    yard: { x: startX, y: yardY, w: gridW, h: yardH },
    pool: { x: startX, y: poolY, w: gridW, h: poolH },
    collect: { x: startX, y: collectY, w: gridW, h: collectH, slots: collectSlots },
    tray: { x: trayX, y: trayY, w: trayGridW, h: trayH },
    yardCards,
    poolCards,
    traySlots,
    modal,
    settings: {
      music: { x: modalX + 20, y: modalY + 55, w: modalW - 40, h: 38 },
      hit: { x: modalX + 20, y: modalY + 99, w: modalW - 40, h: 38 },
    },
  };
}

module.exports = { computeLayout };
