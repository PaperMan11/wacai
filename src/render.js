/**
 * 分层绘制
 * M1 不含动画，按 board 状态整帧重绘：对局 → 弹窗
 */

const { CONFIG, VEGETABLES } = require('./constants');

const COLORS = {
  bgTop: '#241C14', // 背景渐变顶部色
  bgBottom: '#3B2F22', // 背景渐变底部色
  cardFace: '#FFF8E8', // 卡牌正面底色
  cardFaceBorder: 'rgba(60, 40, 20, 0.16)', // 卡牌正面描边
  cardBack: '#31483A', // 卡牌背面底色
  cardBackBorder: 'rgba(255, 255, 255, 0.10)', // 卡牌背面描边
  slotBorder: 'rgba(255, 255, 255, 0.22)', // 空位虚线描边
  collectBg: 'rgba(255, 255, 255, 0.07)', // 收集区面板底色
  text: '#FFFFFF', // 主文字色
  textMuted: 'rgba(255, 255, 255, 0.55)', // 次要文字色
  panel: '#FFF8E8', // 弹窗面板底色
  panelBorder: 'rgba(60, 40, 20, 0.16)', // 弹窗面板描边
  panelText: '#3B2F22', // 弹窗主文字
  panelMuted: 'rgba(59, 47, 34, 0.62)', // 弹窗次要文字
  overlay: 'rgba(12, 8, 4, 0.58)', // 弹窗遮罩
  btnPrimary: '#2F6B45', // 主按钮底色
  btnPrimaryText: '#FFFFFF', // 主按钮文字
  btnGhost: 'rgba(60, 40, 20, 0.06)', // 次按钮底色
  btnGhostBorder: 'rgba(60, 40, 20, 0.22)', // 次按钮描边
  btnGhostText: '#5A4632', // 次按钮文字
};

// 背景渐变对象缓存，避免每帧重复创建（创建渐变开销较大）
let bgGradient = null;

// 仅构建圆角矩形路径，不填充不描边，由调用方自行 fill / stroke
function roundRect(ctx, x, y, w, h, r) {
  // 半径不得超过宽高的一半，否则 arcTo 会画出畸形图形
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

// 绘制全屏垂直渐变背景，首次调用时创建并缓存渐变对象
function drawBackground(ctx, layout) {
  if (!bgGradient) {
    bgGradient = ctx.createLinearGradient(0, 0, 0, layout.H);
    bgGradient.addColorStop(0, COLORS.bgTop);
    bgGradient.addColorStop(1, COLORS.bgBottom);
  }
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, layout.W, layout.H);
}

/**
 * 绘制单张卡牌
 * @param {object} rect 像素矩形 { x, y, w, h }
 * @param {object} veg 蔬菜数据，正面时取其 emoji 绘制
 * @param {boolean} faceUp 是否正面朝上，false 时只画牌背
 */
function drawCard(ctx, rect, veg, faceUp) {
  // 圆角随卡宽等比缩放，保证不同屏幕下形状一致
  const radius = rect.w * 0.18;

  if (faceUp) {
    ctx.fillStyle = COLORS.cardFace;
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    ctx.fill();
    ctx.strokeStyle = COLORS.cardFaceBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = Math.round(rect.h * 0.5) + 'px sans-serif';
    ctx.fillText(veg.emoji, rect.x + rect.w / 2, rect.y + rect.h / 2);
  } else {
    ctx.fillStyle = COLORS.cardBack;
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    ctx.fill();
    ctx.strokeStyle = COLORS.cardBackBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

// 空位：虚线圆角框，用于槽位空档与池中已取走的位置
function drawSlotBox(ctx, rect) {
  const radius = rect.w * 0.18;
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = COLORS.slotBorder;
  ctx.lineWidth = 1.5;
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
  ctx.stroke();
  ctx.setLineDash([]);
}

// 绘制上半区牌堆：索引 0 为顶张，渲染在最底层位置并完整压在最上层，其余露出牌背边带
function drawYard(ctx, layout, board) {
  for (let c = 0; c < CONFIG.COLUMNS; c++) {
    const column = board.columns[c];
    // 从最浅一层画到顶张：顶张最后画，完整压在最上层
    for (let i = column.length - 1; i >= 0; i--) {
      const depth = CONFIG.COLUMN_DEPTH - 1 - i;
      const rect = layout.yardCards[c * CONFIG.COLUMN_DEPTH + depth];
      drawCard(ctx, rect, VEGETABLES[column[i]], i === 0);
    }
  }
}

// 绘制下半区卡池：已取走的位置留虚线空位
function drawPool(ctx, layout, board) {
  for (let i = 0; i < layout.poolCards.length; i++) {
    const rect = layout.poolCards[i];
    if (board.pool[i] === null) {
      drawSlotBox(ctx, rect);
    } else {
      drawCard(ctx, rect, VEGETABLES[board.pool[i]], true);
    }
  }
}

// 绘制槽位：有牌画正面，空位画虚线框
function drawTray(ctx, layout, board) {
  for (let i = 0; i < layout.traySlots.length; i++) {
    const rect = layout.traySlots[i];
    const card = board.tray[i];
    if (card) {
      drawCard(ctx, rect, VEGETABLES[card.type], true);
    } else {
      drawSlotBox(ctx, rect);
    }
  }
}

// 绘制顶部信息栏：标题、收集目标与收集进度
function drawHud(ctx, layout, board) {
  const { hud } = layout;

  // 右上角固定留给系统胶囊按钮，HUD 内容一律左对齐
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = COLORS.text;
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('挖菜菜', hud.x, hud.y + 12);

  ctx.fillStyle = COLORS.textMuted;
  ctx.font = '12px sans-serif';

  if (board.targetType < 0) {
    ctx.fillText('点击任意蔬菜作为收集目标', hud.x, hud.y + 32);
    return;
  }

  ctx.font = '20px sans-serif';
  ctx.fillText(VEGETABLES[board.targetType].emoji, hud.x + 74, hud.y + 12);

  ctx.font = '12px sans-serif';
  ctx.fillText('收集 ' + board.collected + ' / ' + CONFIG.TARGET_GOAL, hud.x, hud.y + 32);
}

// 收集区：15 个格子展示已收集的目标蔬菜，未收集为虚线空位
function drawCollect(ctx, layout, board) {
  const area = layout.collect;
  const hasTarget = board.targetType >= 0;

  ctx.fillStyle = COLORS.collectBg;
  roundRect(ctx, area.x, area.y, area.w, area.h, 10);
  ctx.fill();

  for (let i = 0; i < area.slots.length; i++) {
    const rect = area.slots[i];
    const radius = rect.w * 0.24;

    if (hasTarget && i < board.collected) {
      ctx.fillStyle = COLORS.cardFace;
      roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = Math.round(Math.min(rect.w, rect.h) * 0.78) + 'px sans-serif';
      ctx.fillText(
        VEGETABLES[board.targetType].emoji,
        rect.x + rect.w / 2,
        rect.y + rect.h / 2,
      );
    } else {
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = COLORS.slotBorder;
      ctx.lineWidth = 1;
      roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}

// 对局绘制：背景 + 四区 + HUD
function drawBoard(ctx, layout, board) {
  drawBackground(ctx, layout);
  drawYard(ctx, layout, board);
  drawPool(ctx, layout, board);
  drawCollect(ctx, layout, board);
  drawTray(ctx, layout, board);
  drawHud(ctx, layout, board);
}

function drawButton(ctx, rect, label, primary) {
  ctx.fillStyle = primary ? COLORS.btnPrimary : COLORS.btnGhost;
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fill();
  if (!primary) {
    ctx.strokeStyle = COLORS.btnGhostBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.fillStyle = primary ? COLORS.btnPrimaryText : COLORS.btnGhostText;
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2);
}

/**
 * 弹窗：复活与结算共用
 * @param {object} opts { title, lines: string[], buttons?: string[], primary?: string }
 * 传入 buttons 走左右双按钮（复活），传入 primary 走单个整宽按钮（结算）
 */
function drawModal(ctx, layout, opts) {
  ctx.fillStyle = COLORS.overlay;
  ctx.fillRect(0, 0, layout.W, layout.H);

  const m = layout.modal;
  ctx.fillStyle = COLORS.panel;
  roundRect(ctx, m.x, m.y, m.w, m.h, 14);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = COLORS.panelText;
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(opts.title, m.x + m.w / 2, m.y + 52);

  ctx.fillStyle = COLORS.panelMuted;
  ctx.font = '13px sans-serif';
  for (let i = 0; i < opts.lines.length; i++) {
    ctx.fillText(opts.lines[i], m.x + m.w / 2, m.y + 88 + i * 22);
  }

  if (opts.primary) {
    drawButton(ctx, m.primary, opts.primary, true);
  } else {
    for (let i = 0; i < opts.buttons.length; i++) {
      drawButton(ctx, m.buttons[i], opts.buttons[i], i === 1);
    }
  }
}

module.exports = { drawBoard, drawModal };
