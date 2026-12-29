/**
 * 分层绘制
 * 背景 → 牌堆（含翻面）→ 卡池 → 收集区（含落位弹跳）→ 槽位（含消除）→ 飞行中的牌 → HUD
 * 牌面按卡牌尺寸预渲染到离屏 canvas，主循环只做 drawImage
 */

const { VEGETABLES } = require('./constants');
const { FLIP_DURATION, easeOutCubic } = require('./anim');

const COLORS = {
  bgTop: '#203D9B', // 背景渐变顶部色
  bgBottom: '#A08BDD', // 背景渐变底部色
  cardFace: '#FFFDEB', // 卡牌正面底色
  cardFaceBorder: '#68518A', // 卡牌正面描边
  cardBack: '#FFFDEB', // 叠牌露出的奶油色牌背
  cardBackBorder: '#68518A', // 卡牌背面描边
  slotBorder: '#A99ACF', // 空位描边
  collectBg: '#49355F', // 收集区面板底色
  barTrack: 'rgba(255, 255, 255, 0.16)', // 进度条底槽
  barFill: '#FFD45D', // 进度条填充
  hudBtn: 'rgba(255, 255, 255, 0.10)', // HUD 小按钮底色
  hudBtnBorder: 'rgba(255, 255, 255, 0.24)', // HUD 小按钮描边
  text: '#FFFFFF', // 主文字色
  textMuted: 'rgba(255, 255, 255, 0.55)', // 次要文字色
  panel: '#FFF8E8', // 弹窗面板底色
  panelBorder: '#68518A', // 弹窗面板描边
  panelText: '#3B2F22', // 弹窗主文字
  panelMuted: 'rgba(59, 47, 34, 0.62)', // 弹窗次要文字
  overlay: 'rgba(12, 8, 4, 0.58)', // 弹窗遮罩
  btnPrimary: '#259EE7', // 主按钮底色
  btnPrimaryText: '#FFFFFF', // 主按钮文字
  btnGhost: 'rgba(60, 40, 20, 0.06)', // 次按钮底色
  btnGhostBorder: 'rgba(60, 40, 20, 0.22)', // 次按钮描边
  btnGhostText: '#5A4632', // 次按钮文字
};

let DPR = 1; // 离屏缓存按物理像素渲染，避免高分屏发虚
let faceCache = null; // { key, face: canvas[], back: canvas }

// Tight crops exclude transparent cell padding and generation edge artifacts.
// Bounds use cartoon-items-v2.png's 2172 x 724 coordinate space.
const TILE_ATLAS_WIDTH = 2172;
const TILE_ATLAS_HEIGHT = 724;
const TILE_BOUNDS = [
  [75, 30, 285, 310], [445, 30, 270, 315],
  [790, 30, 275, 315], [1125, 40, 285, 300],
  [1465, 60, 320, 265], [1850, 60, 285, 275],
  [30, 440, 330, 225], [420, 385, 300, 315],
  [800, 390, 210, 310], [1100, 390, 325, 310],
  [1465, 410, 325, 285],
];
let tileAtlas = null;
let tileAtlasReady = false;
const itemImages = Object.create(null);

function loadItemImages() {
  if (typeof tt === 'undefined' || typeof tt.createImage !== 'function') return;
  VEGETABLES.forEach((type) => {
    if (!type.image || itemImages[type.key]) return;
    const entry = { image: tt.createImage(), ready: false };
    itemImages[type.key] = entry;
    entry.image.onload = () => { entry.ready = true; faceCache = null; };
    entry.image.onerror = (error) => console.warn('[cards] Failed to load ' + type.image, error);
    entry.image.src = type.image;
  });
}

function loadTileAtlas() {
  if (tileAtlas || typeof tt === 'undefined' || typeof tt.createImage !== 'function') return;
  tileAtlas = tt.createImage();
  tileAtlas.onload = () => {
    tileAtlasReady = true;
    faceCache = null;
  };
  tileAtlas.onerror = () => {
    console.warn('[cards] Failed to load food tiles; using emoji fallback');
  };
  tileAtlas.src = 'assets/cards/cartoon-items-v2.png';
}

function drawTypeIcon(ctx, rect, typeIndex, fontSize) {
  const type = VEGETABLES[typeIndex];
  const item = itemImages[type.key];
  const standalone = item && item.ready;
  if (standalone || (tileAtlasReady && type.sprite !== undefined)) {
    const source = standalone ? item.image : tileAtlas;
    const bounds = standalone ? type.bounds : TILE_BOUNDS[type.sprite];
    const referenceW = standalone ? (type.imageSize || [1254, 1254])[0] : TILE_ATLAS_WIDTH;
    const referenceH = standalone ? (type.imageSize || [1254, 1254])[1] : TILE_ATLAS_HEIGHT;
    const sourceW = bounds[2] * source.width / referenceW;
    const sourceH = bounds[3] * source.height / referenceH;
    const crop = [bounds[0] * source.width / referenceW,
      bounds[1] * source.height / referenceH];
    // Tall, narrow silhouettes need more height to read as large as round icons.
    const narrow = sourceW / sourceH < 0.9;
    const widthFill = narrow ? 0.88 : 0.84;
    const heightFill = narrow ? 0.90 : 0.84;
    const scale = Math.min(rect.w * widthFill / sourceW, rect.h * heightFill / sourceH);
    const w = sourceW * scale;
    const h = sourceH * scale;
    ctx.save();
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, rect.w * 0.18);
    ctx.clip();
    ctx.drawImage(source, crop[0], crop[1], sourceW, sourceH,
      rect.x + (rect.w - w) / 2, rect.y + (rect.h - h) / 2, w, h);
    ctx.restore();
    return;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = Math.round(fontSize) + 'px sans-serif';
  ctx.fillText(type.emoji, rect.x + rect.w / 2, rect.y + rect.h / 2);
}

// 背景渐变对象缓存，避免每帧重复创建（创建渐变开销较大）
let bgGradient = null;

function initRender(dpr) {
  DPR = dpr || 1;
  faceCache = null;
  bgGradient = null;
  loadTileAtlas();
  loadItemImages();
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
  const radius = rect.w * 0.1;
  const edge = Math.max(2, rect.h * 0.085);
  const inset = 0.6;
  ctx.fillStyle = '#7150AF';
  roundRect(ctx, rect.x + inset, rect.y + inset, rect.w - inset * 2, rect.h - inset * 2, radius);
  ctx.fill();
  ctx.fillStyle = '#BA9AEC';
  roundRect(ctx, rect.x + inset, rect.y + inset, rect.w - inset * 2, rect.h - edge * 0.5 - inset, radius);
  ctx.fill();
  const face = { x: rect.x + inset, y: rect.y + inset, w: rect.w - inset * 2, h: rect.h - edge - inset };
  ctx.fillStyle = typeIndex >= 0 ? COLORS.cardFace : COLORS.cardBack;
  roundRect(ctx, face.x, face.y, face.w, face.h, radius);
  ctx.fill();
  ctx.strokeStyle = COLORS.cardFaceBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  if (typeIndex >= 0) drawTypeIcon(ctx, face, typeIndex, Math.min(face.w * 0.88, face.h * 0.8));
}

// Panel borders surround the existing card areas without changing hit rectangles.
function drawPurplePanel(ctx, area, padding = 7) {
  if (area.w <= 0 || area.h <= 0) return;
  const x = area.x - padding;
  const y = area.y - padding;
  const w = area.w + padding * 2;
  const h = area.h + padding * 2;
  const layers = [
    [0, 3, w, h, '#49335F'],
    [0, 0, w, h - 2, '#9C7ACB'],
    [1.5, 1.5, w - 3, h - 7, '#F5DEFF'],
    [5, 5, w - 10, h - 14, '#49355F'],
  ];
  for (const layer of layers) {
    ctx.fillStyle = layer[4];
    roundRect(ctx, x + layer[0], y + layer[1], layer[2], layer[3], 12);
    ctx.fill();
  }
}

function renderCardCanvas(w, h, typeIndex) {
  const canvas = tt.createCanvas();
  canvas.width = Math.max(1, Math.round(w * DPR));
  canvas.height = Math.max(1, Math.round(h * DPR));
  const g = canvas.getContext('2d');
  // Match the rounded backing dimensions exactly to avoid another resampling step.
  g.scale(canvas.width / w, canvas.height / h);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  paintCard(g, { x: 0, y: 0, w, h }, typeIndex);
  return canvas;
}

/** 按卡牌尺寸缓存全部正面和牌背，尺寸变化时重建 */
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
  ctx.fillStyle = '#3F315C';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
  ctx.fill();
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
      const base = layout.yardCards[c * cfg.columnDepth + depth];
      const offset = cfg.columnDepth > 1
        ? layout.yardCards[c * cfg.columnDepth + 1].y - layout.yardCards[c * cfg.columnDepth].y : 0;
      const rect = flipT !== undefined
        ? { ...base, y: base.y - offset * (1 - easeOutCubic(Math.min(1, flipT / FLIP_DURATION))) } : base;

      // Fine backing edges give the tall columns a tightly packed silhouette.
      // These are decorative; the real cards retain their existing hit areas.
      if (i > 0) {
        const next = layout.yardCards[c * cfg.columnDepth + depth + 1];
        const steps = Math.max(1, Math.ceil((next.y - rect.y) / Math.max(4, rect.w * 0.18)));
        for (let step = 0; step < steps; step++) {
          drawCard(ctx, { ...rect, y: rect.y + (next.y - rect.y) * step / steps }, -1);
        }
        continue;
      }

      drawCard(ctx, rect, i === 0 ? column[i] : -1);
    }
  }
}

// 绘制下半区卡池：已取走的位置留虚线空位
function drawPool(ctx, layout, board) {
  for (let i = 0; i < layout.poolCards.length; i++) {
    const rect = layout.poolCards[i];
    if (board.pool[i] === null) {
      // 抽走后保留空白，与参考中的明牌区一致。
    } else {
      drawCard(ctx, rect, board.pool[i]);
    }
  }
}

// 收集区：15 个格子展示已收集的目标蔬菜，未收集为虚线空位
function drawCollect(ctx, layout, board, anim) {
  const area = layout.collect;
  const hasTarget = board.targetType >= 0;

  drawPurplePanel(ctx, area, 3);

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
      paintCard(ctx, rect, board.targetType);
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
  const pending = anim && anim.flights.find((f) => f.trayAt !== undefined);
  layout.traySlots.forEach((rect) => drawSlotBox(ctx, rect));

  for (let i = 0; i < layout.traySlots.length; i++) {
    let rect = layout.traySlots[i];
    const card = board.tray[i];
    if (!card) {
      continue;
    }

    if (pending && i >= pending.trayAt) rect = layout.traySlots[i + 1];
    const moving = anim && anim.shifts.find((item) => item.card === card);
    if (moving) {
      const t = easeOutCubic(Math.min(1, moving.t / moving.duration));
      rect = { ...rect, x: moving.from.x + (moving.to.x - moving.from.x) * t,
        y: moving.from.y + (moving.to.y - moving.from.y) * t };
    }

    if (clearing && clearing.indices.indexOf(i) >= 0) {
      const p = Math.min(1, clearing.t / clearing.duration);
      drawCard(ctx, rect, card.type, {
        alpha: 1 - Math.max(0, (p - 0.2) / 0.8),
        scale: p < 0.2 ? 1 + p * 0.5 : 1.1 * (1 - (p - 0.2) / 0.8),
        dy: -12 * p,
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
    const lift = Math.sin(Math.PI * p);
    const rect = {
      x: f.from.x + (f.to.x - f.from.x) * p,
      y: f.from.y + (f.to.y - f.from.y) * p - f.arc * lift,
      w: f.from.w + (f.to.w - f.from.w) * p,
      h: f.from.h + (f.to.h - f.from.h) * p,
    };
    ctx.save();
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    ctx.translate(cx, cy);
    ctx.rotate(-0.12 * lift);
    ctx.translate(-cx, -cy);
    ctx.shadowColor = 'rgba(25, 12, 55, 0.3)';
    ctx.shadowBlur = 9 * lift;
    ctx.shadowOffsetY = 5 * lift;
    drawCard(ctx, rect, f.type, { noCache: true, scale: 1 + 0.1 * lift });
    ctx.restore();
  }
}

function drawBursts(ctx, anim) {
  if (!anim) return;
  for (const burst of anim.bursts) {
    const p = Math.min(1, burst.t / burst.duration);
    ctx.save();
    ctx.globalAlpha = Math.sin(Math.PI * Math.sqrt(p));
    for (let i = 0; i < burst.count; i++) {
      const angle = i * Math.PI * 2 / burst.count + 0.3;
      const distance = burst.size * (0.15 + p * 0.85);
      const x = burst.x + Math.cos(angle) * distance;
      const y = burst.y + Math.sin(angle) * distance - p * 10;
      const radius = burst.size * (i % 2 ? 0.12 : 0.2) * (1 - p * 0.65);
      ctx.fillStyle = i % 3 ? '#FFD85B' : '#FFF9C4';
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 + p * 0.6;
        const r = k % 2 ? radius * 0.28 : radius;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

// 绘制顶部信息栏：标题、收集目标、进度条、侧边栏奖励与每日挑战入口
function drawHud(ctx, layout, board, dailyLabel, sidebarLabel) {
  const { hud } = layout;
  ctx.textBaseline = 'middle';
  for (const [btn, label] of [[hud.sidebar, sidebarLabel], [hud.daily, dailyLabel], [hud.settings, '设置']]) {
    if (!label) continue;
    ctx.fillStyle = '#3B85D4';
    roundRect(ctx, btn.x, btn.y + 3, btn.w, btn.h, 8);
    ctx.fill();
    ctx.fillStyle = '#299FE5';
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h - 2, 8);
    ctx.fill();
    ctx.strokeStyle = '#DDD8FF';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, btn.x + btn.w / 2, btn.y + btn.h / 2);
  }
  const title = hud.title;
  ctx.fillStyle = '#17142D';
  roundRect(ctx, title.x, title.y, title.w, title.h, 7);
  ctx.fill();
  ctx.strokeStyle = '#FFFDEB';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 21px sans-serif';
  const levelNumber = String(layout.config.id).replace(/[^0-9]/g, '');
  ctx.fillText(levelNumber ? '第 ' + levelNumber + ' 关' : layout.config.name,
    title.x + title.w / 2, title.y + title.h / 2);
  const goal = layout.config.targetGoal;
  const objective = hud.objective;
  ctx.font = 'bold 15px sans-serif';
  if (board.targetType < 0) {
    ctx.fillText('选择一种物品，收集 ' + goal + ' 张', layout.W / 2, objective.y + 10);
    return;
  }
  ctx.fillText('收集 ' + goal + ' 张', layout.W / 2 - 16, objective.y + 10);
  drawTypeIcon(ctx, { x: layout.W / 2 + 39, y: objective.y - 4, w: 28, h: 28 }, board.targetType, 22);
  const bar = hud.bar;
  ctx.fillStyle = COLORS.barTrack;
  roundRect(ctx, bar.x, bar.y, bar.w, bar.h, bar.h / 2);
  ctx.fill();
  const ratio = Math.min(1, board.collected / goal);
  if (ratio > 0) {
    ctx.fillStyle = COLORS.barFill;
    roundRect(ctx, bar.x, bar.y, Math.max(bar.h, bar.w * ratio), bar.h, bar.h / 2);
    ctx.fill();
  }
  ctx.fillStyle = '#FFFDEB';
  ctx.textAlign = 'left';
  ctx.font = '10px sans-serif';
  ctx.fillText(board.collected + '/' + goal, bar.x + bar.w + 7, bar.y + bar.h / 2);
}

function drawChooseTarget(ctx, layout, board) {
  if (board.targetType >= 0) return;
  const area = layout.yard;
  const w = Math.min(area.w - 28, 310);
  const h = Math.min(area.h - layout.cardH - 28, 150);
  if (h < 64) return;
  const rect = { x: area.x + (area.w - w) / 2, y: area.y + 12, w, h };
  drawPurplePanel(ctx, rect, 3);
  ctx.fillStyle = '#FFFDEB';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h - 5, 10);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#238EDC';
  ctx.font = 'bold ' + Math.min(24, Math.round(w * 0.078)) + 'px sans-serif';
  ctx.fillText('点击一种你想', layout.W / 2, rect.y + h * 0.38);
  ctx.fillStyle = '#654794';
  ctx.fillText('收集的物品', layout.W / 2, rect.y + h * 0.68);
}

function drawBoard(ctx, layout, board, anim, dailyLabel, sidebarLabel) {
  drawBackground(ctx, layout);
  drawPurplePanel(ctx, layout.yard);
  if (layout.poolCards.length) drawPurplePanel(ctx, layout.pool);
  drawPurplePanel(ctx, layout.tray);
  drawYard(ctx, layout, board, anim);
  drawChooseTarget(ctx, layout, board);
  drawPool(ctx, layout, board);
  drawCollect(ctx, layout, board, anim);
  drawTray(ctx, layout, board, anim);
  drawFlights(ctx, anim);
  drawBursts(ctx, anim);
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
  drawPurplePanel(ctx, m, 5);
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

function drawSettings(ctx, layout, settings) {
  drawModal(ctx, layout, { title: '声音设置', lines: [], primary: '返回游戏' });
  for (const [rect, label, enabled] of [
    [layout.settings.music, '背景音乐', settings.music],
    [layout.settings.hit, '命中音效', settings.hit],
  ]) {
    ctx.fillStyle = COLORS.panelText;
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rect.x + 8, rect.y + rect.h / 2);
    const toggle = { x: rect.x + rect.w - 76, y: rect.y + 3, w: 72, h: rect.h - 6 };
    drawButton(ctx, toggle, enabled ? '已开启' : '已关闭', enabled);
  }
}

module.exports = { initRender, drawBoard, drawModal, drawSettings };
