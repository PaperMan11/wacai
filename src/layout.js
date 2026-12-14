/**
 * 四区几何计算
 * 输入屏幕宽高与安全区，输出上半区、下半区、收集区、槽位区所有卡牌的像素矩形
 * 纯函数，不依赖 tt，可在 Node 环境直接跑校验
 */

const { CONFIG } = require('./constants');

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
const CAPSULE_W = 87; // 兜底胶囊宽度（标准机型 87pt）
const CAPSULE_RIGHT = 7; // 兜底胶囊右边距

/**
 * @param {number} W 屏幕逻辑宽
 * @param {number} H 屏幕逻辑高
 * @param {{top:number, bottom:number, left:number, right:number}} safeArea
 * @param {{left:number, top:number, width:number, height:number}} [capsule] 系统胶囊按钮矩形，
 *   用于把每日挑战按钮排进胶囊左侧，避免遮挡；缺省时按标准胶囊尺寸兜底
 */
function computeLayout(W, H, safeArea, capsule) {
  const safeTop = (safeArea && safeArea.top) || 0;
  const safeBottomEdge =
    safeArea && typeof safeArea.bottom === 'number' ? safeArea.bottom : H;
  const safeBottom = Math.max(0, H - safeBottomEdge);

  const poolRows = Math.ceil(CONFIG.POOL_COUNT / CONFIG.COLUMNS);

  // 卡宽先由宽度约束推导
  const gap = Math.min(MAX_GAP, Math.max(MIN_GAP, Math.round(W * 0.018)));
  let cardW = (W - 2 * MARGIN - (CONFIG.COLUMNS - 1) * gap) / CONFIG.COLUMNS;
  let cardH = cardW * CARD_RATIO;

  // 收集区高度随卡宽缩放，取整数避免亚像素
  const collectH = Math.round(Math.max(32, Math.min(48, cardW * 0.9)));

  // 高度约束：列高 + 池行 + 收集区 + 槽位，外加四段区域留白
  const top = safeTop + HUD_TOP_PAD + HUD_HEIGHT + SECTION_GAP_MIN;
  const bottomLimit = H - safeBottom - BOTTOM_PAD;
  const availableH = bottomLimit - top;
  const fixedVertical =
    (CONFIG.COLUMN_DEPTH - 1) * STACK_OFFSET + (poolRows - 1) * POOL_ROW_GAP;
  const maxCardH =
    (availableH - fixedVertical - collectH - SECTION_GAP_MIN * 4) / (2 + poolRows);

  // 宽度与高度两个约束取较小者，保证小屏不溢出、大屏不留白
  if (cardH > maxCardH) {
    cardH = maxCardH;
    cardW = cardH / CARD_RATIO;
  }

  const gridW = CONFIG.COLUMNS * cardW + (CONFIG.COLUMNS - 1) * gap;
  const startX = (W - gridW) / 2;

  const yardH = cardH + (CONFIG.COLUMN_DEPTH - 1) * STACK_OFFSET;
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

  // 进度条宽度按每日按钮的实际位置推导，右侧再留出收集数文字位
  const hudBarW = Math.min(200, dailyX - MARGIN - 50);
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

  for (let c = 0; c < CONFIG.COLUMNS; c++) {
    const x = startX + c * (cardW + gap);
    for (let d = 0; d < CONFIG.COLUMN_DEPTH; d++) {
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

  for (let i = 0; i < CONFIG.POOL_COUNT; i++) {
    const col = i % CONFIG.COLUMNS;
    const row = Math.floor(i / CONFIG.COLUMNS);
    poolCards.push({
      index: i,
      x: startX + col * (cardW + gap),
      y: poolY + row * (cardH + POOL_ROW_GAP),
      w: cardW,
      h: cardH,
    });
  }

  for (let i = 0; i < CONFIG.TRAY_SIZE; i++) {
    traySlots.push({
      index: i,
      x: startX + i * (cardW + gap),
      y: trayY,
      w: cardW,
      h: cardH,
    });
  }

  // 收集区：TARGET_GOAL 个格子等分面板宽度，收集满即通关
  const collectSlots = [];
  const collectCellW =
    (gridW - COLLECT_PAD * 2 - (CONFIG.TARGET_GOAL - 1) * COLLECT_CELL_GAP) / CONFIG.TARGET_GOAL;
  const collectCellH = collectH - COLLECT_PAD * 2;
  for (let i = 0; i < CONFIG.TARGET_GOAL; i++) {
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
    // 复活：取消 / 确认
    buttons: [
      { x: modalX + 24, y: modalBtnY, w: modalBtnW, h: modalBtnH },
      { x: modalX + 24 + modalBtnW + 12, y: modalBtnY, w: modalBtnW, h: modalBtnH },
    ],
    // 结算：单个整宽按钮
    primary: { x: modalX + 24, y: modalBtnY, w: modalW - 48, h: modalBtnH },
  };

  return {
    W, // 屏幕逻辑宽
    H, // 屏幕逻辑高
    safeTop, // 顶部安全区高度（状态栏等遮挡区域）
    safeBottom, // 底部安全区高度（Home 指示条区域）
    cardW, // 单张卡牌宽度（宽高约束取较小值后的最终结果）
    cardH, // 单张卡牌高度，恒为 cardW * CARD_RATIO
    gap, // 列间距，随屏宽在 MIN_GAP~MAX_GAP 间浮动
    startX, // 网格左边界，用于整组卡牌水平居中
    gridW, // 网格总宽（COLUMNS 列卡牌加列间距）
    poolRows, // 下半区卡池实际行数
    sectionGap, // 各区域之间的垂直留白
    // 顶部信息栏（收集目标、收集进度条、每日挑战入口）
    hud: {
      x: MARGIN,
      y: hudY,
      w: W - 2 * MARGIN,
      h: HUD_HEIGHT,
      bar: { x: MARGIN, y: hudY + 28, w: hudBarW, h: 6 },
      daily: { x: dailyX, y: dailyY, w: DAILY_W, h: 26 },
    },
    // 上半区牌堆区域外框
    yard: { x: startX, y: yardY, w: gridW, h: yardH },
    // 下半区卡池区域外框
    pool: { x: startX, y: poolY, w: gridW, h: poolH },
    // 收集区外框与格子矩形
    collect: { x: startX, y: collectY, w: gridW, h: collectH, slots: collectSlots },
    // 底部槽位区域外框
    tray: { x: startX, y: trayY, w: gridW, h: trayH },
    yardCards, // 上半区所有卡牌矩形（含列、层级、像素坐标）
    poolCards, // 下半区所有卡牌矩形（含序号、像素坐标）
    traySlots, // 底部槽位矩形列表
    modal, // 弹窗面板与按钮
  };
}

module.exports = { computeLayout };
