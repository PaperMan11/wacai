/**
 * 分层绘制
 * 背景 → 牌堆（含翻面）→ 卡池 → 收集区（含落位弹跳）→ 槽位（含消除）→ 飞行中的牌 → HUD
 * 牌面按卡牌尺寸预渲染到离屏 canvas，主循环只做 drawImage
 */

const { VEGETABLES } = require('./constants');
const { FLIP_DURATION, easeOutCubic } = require('./anim');

const COLORS = {
  bgTop: '#241C14', // 背景渐变顶部色
  bgBottom: '#3B2F22', // 背景渐变底部色
  cardFace: '#FFF8E8', // 卡牌正面底色
  cardFaceBorder: 'rgba(60, 40, 20, 0.16)', // 卡牌正面描边
  cardBack: '#31483A', // 卡牌背面底色
  cardBackBorder: 'rgba(255, 255, 255, 0.10)', // 卡牌背面描边
  slotBorder: 'rgba(255, 255, 255, 0.22)', // 空位虚线描边
  collectBg: 'rgba(255, 255, 255, 0.07)', // 收集区面板底色
  barTrack: 'rgba(255, 255, 255, 0.16)', // 进度条底槽
  barFill: '#2F6B45', // 进度条填充
  hudBtn: 'rgba(255, 255, 255, 0.10)', // HUD 小按钮底色
  hudBtnBorder: 'rgba(255, 255, 255, 0.24)', // HUD 小按钮描边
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

let DPR = 1; // 离屏缓存按物理像素渲染，避免高分屏发虚
let faceCache = null; // { key, face: canvas[], back: canvas }

// 背景渐变对象缓存，避免每帧重复创建（创建渐变开销较大）
let bgGradient = null;

function initRender(dpr) {
  DPR = dpr || 1;
}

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

/** 在给定上下文上画一张牌，typeIndex = -1 表示牌背 */
function paintCard(ctx, rect, typeIndex) {
  // 圆角随卡宽等比缩放，保证不同屏幕下形状一致
  const radius = rect.w * 0.18;

  if (typeIndex >= 0) {
    ctx.fillStyle = COLORS.cardFace;
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    ctx.fill();
    ctx.strokeStyle = COLORS.cardFaceBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = Math.round(rect.h * 0.5) + 'px sans-serif';
    ctx.fillText(VEGETABLES[typeIndex].emoji, rect.x + rect.w / 2, rect.y + rect.h / 2);
  } else {
    ctx.fillStyle = COLORS.cardBack;
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    ctx.fill();
    ctx.strokeStyle = COLORS.cardBackBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function renderCardCanvas(w, h, typeIndex) {
  const canvas = tt.createCanvas();
  canvas.width = Math.max(1, Math.round(w * DPR));
  canvas.height = Math.max(1, Math.round(h * DPR));
  const g = canvas.getContext('2d');
  g.scale(DPR, DPR);
  paintCard(g, { x: 0, y: 0, w, h }, typeIndex);
  return canvas;
}

/** 按卡牌尺寸缓存 6 种蔬菜正面 + 1 张牌背，尺寸变化时重建 */
function ensureFaceCache(w, h) {
  const key = Math.round(w * 10) / 10 + 'x' + Math.round(h * 10) / 10 + '@' + DPR;
  if (faceCache && faceCache.key === key) return faceCache;
  // 没有离屏 canvas 能力时退化为直绘
  if (typeof tt === 'undefined' || typeof tt.createCanvas !== 'function') {
    faceCache = null;
    return null;
  }
  faceCache = {
    key,
    face: VEGETABLES.map((veg, index) => renderCardCanvas(w, h, index)),
    back: renderCardCanvas(w, h, -1),
  };
  return faceCache;
}

/**
 * 绘制单张卡牌
 * @param {number} typeIndex 蔬菜索引，-1 表示牌背
 * @param {{alpha?:number, scale?:number, scaleY?:number, dy?:number, noCache?:boolean}} [opts]
 *   alpha 透明度、scale 等比缩放、scaleY 纵向缩放（翻面）、dy 纵向平移（消除上浮）
 */
function drawCard(ctx, rect, typeIndex, opts) {
  const o = opts || {};
  const cache = o.noCache ? null : ensureFaceCache(rect.w, rect.h);

  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  if (o.scale !== undefined || o.scaleY !== undefined || o.dy !== undefined) {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    if (o.dy) ctx.translate(0, o.dy);
    ctx.translate(cx, cy);
    ctx.scale(
      o.scale !== undefined ? Math.max(0.02, o.scale) : 1,
      o.scaleY !== undefined ? Math.max(0.02, o.scaleY) : 1,
    );
    ctx.translate(-cx, -cy);
  }

  if (cache) {
    ctx.drawImage(
      typeIndex >= 0 ? cache.face[typeIndex] : cache.back,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
    );
  } else {
    paintCard(ctx, rect, typeIndex);
  }
  ctx.restore();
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
function drawYard(ctx, layout, board, anim) {
  const cfg = layout.config;
  for (let c = 0; c < cfg.columns; c++) {
    const column = board.columns[c];
    const flipT = anim ? anim.flips[c] : undefined;

    // 从最浅一层画到顶张：顶张最后画，完整压在最上层
    for (let i = column.length - 1; i >= 0; i--) {
      const depth = cfg.columnDepth - 1 - i;
      const rect = layout.yardCards[c * cfg.columnDepth + depth];

      if (i === 0 && flipT !== undefined) {
        // 翻面：前半段牌背压扁，后半段正面展开
        const p = Math.min(1, flipT / FLIP_DURATION);
        drawCard(ctx, rect, p < 0.5 ? -1 : column[0], {
          scaleY: Math.abs(1 - 2 * p),
          noCache: true,
        });
      } else {
        drawCard(ctx, rect, i === 0 ? column[i] : -1);
      }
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
      drawCard(ctx, rect, board.pool[i]);
    }
  }
}

// 收集区：15 个格子展示已收集的目标蔬菜，未收集为虚线空位
function drawCollect(ctx, layout, board, anim) {
  const area = layout.collect;
  const hasTarget = board.targetType >= 0;

  ctx.fillStyle = COLORS.collectBg;
  roundRect(ctx, area.x, area.y, area.w, area.h, 10);
  ctx.fill();

  for (let i = 0; i < area.slots.length; i++) {
    const rect = area.slots[i];
    const radius = rect.w * 0.24;

    if (hasTarget && i < board.collected) {
      // 新落位的那一格弹一下
      let popScale = 1;
      if (anim) {
        for (let k = 0; k < anim.pops.length; k++) {
          const p = anim.pops[k];
          if (p.index === i) popScale = 1 + 0.35 * Math.sin(Math.PI * Math.min(1, p.t / p.duration));
        }
      }

      ctx.save();
      if (popScale !== 1) {
        const cx = rect.x + rect.w / 2;
        const cy = rect.y + rect.h / 2;
        ctx.translate(cx, cy);
        ctx.scale(popScale, popScale);
        ctx.translate(-cx, -cy);
      }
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
      ctx.restore();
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

// 绘制槽位：有牌画正面，空位画虚线框；正在消除的三张缩放上浮淡出
function drawTray(ctx, layout, board, anim) {
  const clearing = anim && anim.clears.length ? anim.clears[0] : null;

  for (let i = 0; i < layout.traySlots.length; i++) {
    const rect = layout.traySlots[i];
    const card = board.tray[i];
    if (!card) {
      drawSlotBox(ctx, rect);
      continue;
    }

    if (clearing && clearing.indices.indexOf(i) >= 0) {
      const p = Math.min(1, clearing.t / clearing.duration);
      drawCard(ctx, rect, card.type, {
        alpha: 1 - p,
        scale: 1 - p,
        dy: -8 * p,
        noCache: true,
      });
    } else {
      drawCard(ctx, rect, card.type);
    }
  }
}

// 飞行中的牌：按 easeOutCubic 从起点矩形插值到终点矩形
function drawFlights(ctx, anim) {
  if (!anim) return;
  for (let i = 0; i < anim.flights.length; i++) {
    const f = anim.flights[i];
    if (f.t < 0) continue;
    const p = easeOutCubic(Math.min(1, f.t / f.duration));
    const rect = {
      x: f.from.x + (f.to.x - f.from.x) * p,
      y: f.from.y + (f.to.y - f.from.y) * p,
      w: f.from.w + (f.to.w - f.from.w) * p,
      h: f.from.h + (f.to.h - f.from.h) * p,
    };
    drawCard(ctx, rect, f.type, { noCache: true });
  }
}

// 绘制顶部信息栏：标题、收集目标、进度条、侧边栏奖励与每日挑战入口
function drawHud(ctx, layout, board, dailyLabel, sidebarLabel) {
  const { hud } = layout;

  // 右上角固定留给系统胶囊按钮，HUD 内容一律左对齐
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = COLORS.text;
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('挖菜菜', hud.x, hud.y + 12);

  if (dailyLabel) {
    const btn = hud.daily;
    ctx.fillStyle = COLORS.hudBtn;
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, btn.h / 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.hudBtnBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = COLORS.text;
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(dailyLabel, btn.x + btn.w / 2, btn.y + btn.h / 2);
    ctx.textAlign = 'left';
  }

  if (sidebarLabel && hud.sidebar) {
    const btn = hud.sidebar;
    ctx.fillStyle = COLORS.hudBtn;
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, btn.h / 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.hudBtnBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = COLORS.text;
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(sidebarLabel, btn.x + btn.w / 2, btn.y + btn.h / 2);
    ctx.textAlign = 'left';
  }

  if (board.targetType < 0) {
    ctx.fillStyle = COLORS.textMuted;
    ctx.font = '12px sans-serif';
    ctx.fillText('点击蔬菜作为收集目标', hud.x, hud.y + 32);
    return;
  }

  ctx.font = '20px sans-serif';
  ctx.fillText(VEGETABLES[board.targetType].emoji, hud.x + 74, hud.y + 12);

  // 收集进度条
  const bar = hud.bar;
  const goal = layout.config.targetGoal;
  const ratio = Math.min(1, board.collected / goal);
  ctx.fillStyle = COLORS.barTrack;
  roundRect(ctx, bar.x, bar.y, bar.w, bar.h, bar.h / 2);
  ctx.fill();

  if (ratio > 0) {
    ctx.fillStyle = COLORS.barFill;
    roundRect(ctx, bar.x, bar.y, Math.max(bar.h, bar.w * ratio), bar.h, bar.h / 2);
    ctx.fill();
  }

  ctx.fillStyle = COLORS.textMuted;
  ctx.font = '11px sans-serif';
  ctx.fillText(board.collected + ' / ' + goal, bar.x + bar.w + 8, bar.y + bar.h / 2);
}

// 对局绘制：背景 + 四区 + 飞牌 + HUD
function drawBoard(ctx, layout, board, anim, dailyLabel, sidebarLabel) {
  drawBackground(ctx, layout);
  drawYard(ctx, layout, board, anim);
  drawPool(ctx, layout, board);
  drawCollect(ctx, layout, board, anim);
  drawTray(ctx, layout, board, anim);
  drawFlights(ctx, anim);
  drawHud(ctx, layout, board, dailyLabel, sidebarLabel);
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

module.exports = { initRender, drawBoard, drawModal };
