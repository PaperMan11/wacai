/**
 * 四区几何计算
 * 输入屏幕宽高、安全区与关卡配置，输出上半区、下半区、收集区、槽位区所有卡牌的像素矩形
 * 纯函数，不依赖 tt，可在 Node 环境直接跑校验
 */

const MARGIN = 16; // 左右安全边距
const MIN_GAP = 6; // 列间距下限
const MAX_GAP = 12; // 列间距上限
const STACK_OFFSET = 8; // 叠牌每深一层的横向可视偏移
const POOL_ROW_GAP = 8; // 下半区行间距
const HUD_HEIGHT = 44;
const HUD_TOP_PAD = 8;
const SECTION_GAP_MIN = 12; // 区域间最小留白
const SECTION_GAP_MAX = 90; // 区域间最大留白（超出部分均分到顶部/底部）
const BOTTOM_PAD = 16;
const CARD_RATIO = 1.25; // 卡高 / 卡宽
const COLLECT_PAD = 6; // 收集区面板内边距
const COLLECT_CELL_GAP = 2; // 收集格间距
const DAILY_W = 76; // HUD 每日挑战按钮宽度
const SIDEBAR_W = 76; // HUD 侧边栏复访奖励按钮宽度
const HUD_BTN_GAP = 8; // HUD 按钮之间的间距
const CAPSULE_W = 87; // 兜底胶囊宽度（标准机型 87pt）
const CAPSULE_RIGHT = 7; // 兜底胶囊右边距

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

  // 卡宽先由宽度约束推导
  const gap = Math.min(MAX_GAP, Math.max(MIN_GAP, Math.round(W * 0.018)));
  let cardW = (W - 2 * MARGIN - (config.columns - 1) * gap) / config.columns;
  let cardH = cardW * CARD_RATIO;

  // 收集区高度随卡宽缩放，取整数避免亚像素
  const collectH = Math.round(Math.max(32, Math.min(48, cardW * 0.9)));

  // 高度约束：列高 + 池行 + 收集区 + 槽位，外加四段区域留白
  const top = safeTop + HUD_TOP_PAD + HUD_HEIGHT + SECTION_GAP_MIN;
  const bottomLimit = H - safeBottom - BOTTOM_PAD;
  const availableH = bottomLimit - top;
  const fixedVertical =
    (config.columnDepth - 1) * STACK_OFFSET + (poolRows - 1) * POOL_ROW_GAP;
  const maxCardH =
    (availableH - fixedVertical - collectH - SECTION_GAP_MIN * 4) / (2 + poolRows);

  // 宽度与高度两个约束取较小者，保证小屏不溢出、大屏不留白
  if (cardH > maxCardH) {
    cardH = maxCardH;
    cardW = cardH / CARD_RATIO;
  }

  const gridW = config.columns * cardW + (config.columns - 1) * gap;
  const startX = (W - gridW) / 2;

  const yardH = cardH + (config.columnDepth - 1) * STACK_OFFSET;
  const poolH = poolRows * cardH + (poolRows - 1) * POOL_ROW_GAP;
  const trayH = cardH;
  const usedH = yardH + poolH + collectH + trayH;

  const sectionGap = Math.min(
    SECTION_GAP_MAX,
    Math.max(SECTION_GAP_MIN, (availableH - usedH) / 4),
  );

  const hudY = safeTop + HUD_TOP_PAD;

  // 每日挑战按钮排在胶囊左侧同一行；拿不到胶囊矩形时按标准尺寸兜底
  let dailyX;
  let dailyY;
  if (capsule && typeof capsule.left === 'number' && typeof capsule.top === 'number') {
    dailyX = capsule.left - 12 - DAILY_W;
    dailyY = capsule.top + ((capsule.height || 32) - 26) / 2;
  } else {
    dailyX = W - CAPSULE_RIGHT - CAPSULE_W - 12 - DAILY_W;
    dailyY = hudY + 6;
  }
  dailyX = Math.max(MARGIN, dailyX);
  dailyY = Math.max(safeTop, dailyY);

  // 侧边栏奖励按钮排在每日挑战按钮左侧
  const sidebarX = Math.max(MARGIN, dailyX - HUD_BTN_GAP - SIDEBAR_W);
  const sidebarY = dailyY;

  // 进度条宽度按侧边栏按钮的实际位置推导，右侧再留出收集数文字位
  const hudBarW = Math.min(200, sidebarX - MARGIN - 50);
  let yardY = top;
  let poolY = yardY + yardH + sectionGap;
  let collectY = poolY + poolH + sectionGap;
  let trayY = collectY + collectH + sectionGap;

  // 留白触及上限后仍有富余，整体垂直居中
  const leftover = bottomLimit - (trayY + trayH);
  if (leftover > 0) {
    yardY += leftover / 2;
    poolY += leftover / 2;
    collectY += leftover / 2;
    trayY += leftover / 2;
  }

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
        y: yardY + d * STACK_OFFSET,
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
      y: poolY + row * (cardH + POOL_ROW_GAP),
      w: cardW,
      h: cardH,
    });
  }

  for (let i = 0; i < config.traySize; i++) {
    traySlots.push({
      index: i,
      x: startX + i * (cardW + gap),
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
      x: MARGIN,
      y: hudY,
      w: W - 2 * MARGIN,
      h: HUD_HEIGHT,
      bar: { x: MARGIN, y: hudY + 28, w: hudBarW, h: 6 },
      sidebar: { x: sidebarX, y: sidebarY, w: SIDEBAR_W, h: 26 },
      daily: { x: dailyX, y: dailyY, w: DAILY_W, h: 26 },
    },
    yard: { x: startX, y: yardY, w: gridW, h: yardH },
    pool: { x: startX, y: poolY, w: gridW, h: poolH },
    collect: { x: startX, y: collectY, w: gridW, h: collectH, slots: collectSlots },
    tray: { x: startX, y: trayY, w: gridW, h: trayH },
    yardCards,
    poolCards,
    traySlots,
    modal,
  };
}

module.exports = { computeLayout };
