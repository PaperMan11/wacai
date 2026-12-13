/**
 * 挖菜菜 —— 抖音小游戏
 * M1：完整对局闭环（首点定目标 → 取牌 / 收集 → 三消 → 胜负 → 复活）
 * M2：飞牌 / 消除 / 翻面 / 收集弹跳动画 + 输入锁
 * 文档：docs/开发文档.md
 */

const { CONFIG, VEGETABLES } = require('./src/constants');
const { computeLayout } = require('./src/layout');
const {
  createBoard,
  setTarget,
  takeColumn,
  takePool,
  previewSlot,
  placeCard,
  clearTray,
  settle,
  reviveReturn,
} = require('./src/board');
const { hitBoard, hitModalButton } = require('./src/input');
const {
  createAnimator,
  fly,
  clear,
  flip,
  pop,
  update: updateAnim,
} = require('./src/anim');
const { initRender, drawBoard, drawModal } = require('./src/render');

const sys = tt.getSystemInfoSync();
const DPR = Math.min(sys.pixelRatio || 1, 2);
const W = sys.windowWidth;
const H = sys.windowHeight;

const canvas = tt.createCanvas();
const ctx = canvas.getContext('2d');
canvas.width = Math.round(W * DPR);
canvas.height = Math.round(H * DPR);
ctx.scale(DPR, DPR);

initRender(DPR);

const layout = computeLayout(W, H, sys.safeArea);
const anim = createAnimator();

// 进游戏直接铺牌，收集目标由首次点击的蔬菜决定
let board = createBoard();

/** 命中结果对应的卡牌矩形（列内按被点中的那一张算） */
function hitRect(hit) {
  if (hit.kind === 'col') {
    const depth = CONFIG.COLUMN_DEPTH - 1 - (hit.index || 0);
    return layout.yardCards[hit.col * CONFIG.COLUMN_DEPTH + depth];
  }
  return layout.poolCards[hit.index];
}

/** 落点矩形：收集区格子或槽位 */
function slotRect(slot) {
  if (slot.zone === 'collect') return layout.collect.slots[slot.index];
  return layout.traySlots[slot.index];
}

// 飞牌落位后的入账：收集计数或进槽位，凑满三张再播消除
function applyCard(card) {
  const placed = placeCard(board, card);

  if (placed.zone === 'collect') {
    pop(anim, placed.index);
    settle(board);
    return;
  }

  if (placed.clearIndices.length) {
    const rects = placed.clearIndices.map((i) => layout.traySlots[i]);
    clear(anim, placed.clearIndices, rects, () => {
      clearTray(board, placed.clearIndices);
      settle(board);
    });
  } else {
    settle(board);
  }
}

// 对局中点击：命中 → 飞牌 → 落位 / 收集 → 判定胜负
function tapPlaying(px, py) {
  if (anim.busy) return; // 输入锁：动画期间忽略所有点击

  const hit = hitBoard(layout, board, px, py);
  if (!hit) return;

  // 首点：以该蔬菜为收集目标，并按可见牌重排背面牌
  if (board.targetType < 0) {
    const type =
      hit.kind === 'col'
        ? board.columns[hit.col][hit.index || 0]
        : board.pool[hit.index];
    setTarget(board, type, hit);
  }

  const card =
    hit.kind === 'col'
      ? takeColumn(board, hit.col, hit.index)
      : takePool(board, hit.index);
  if (!card) return;

  const from = hitRect(hit);
  const to = slotRect(previewSlot(board, card));

  // 只有取走顶张才会露出下一张，其余牌被取走后无需翻面
  if (hit.kind === 'col' && card.index === 0 && board.columns[hit.col].length) {
    flip(anim, hit.col);
  }

  fly(anim, {
    type: card.type,
    from: { x: from.x, y: from.y, w: from.w, h: from.h },
    to: { x: to.x, y: to.y, w: to.w, h: to.h },
    onDone: () => applyCard(card),
  });
}

/** 复活：逻辑立即退回，同时逐张错开 40ms 播放回飞（纯视觉，不锁输入） */
function playReviveReturn(cards) {
  reviveReturn(board);
  for (let i = 0; i < cards.length; i++) {
    const item = cards[i];
    let to;
    if (item.card.zone === 0) {
      const column = board.columns[item.card.col];
      const at = Math.min(item.card.index || 0, column.length - 1);
      to = layout.yardCards[item.card.col * CONFIG.COLUMN_DEPTH + (CONFIG.COLUMN_DEPTH - 1 - at)];
    } else {
      to = layout.poolCards[item.card.poolIndex];
    }
    fly(anim, {
      type: item.card.type,
      from: layout.traySlots[item.slot],
      to: { x: to.x, y: to.y, w: to.w, h: to.h },
      delay: i * 0.04,
      lock: false,
    });
  }
}

function handleTap(px, py) {
  if (board.status === 'playing') {
    tapPlaying(px, py);
    return;
  }

  if (board.status === 'reviving') {
    if (anim.busy) return;
    const index = hitModalButton(layout, px, py, false);
    if (index === 0) {
      board.status = 'lose'; // 放弃本局
    } else if (index === 1) {
      // 收回槽位卡牌继续：先记录来源，再退回
      const cards = board.tray.map((card, slot) => ({ card, slot }));
      playReviveReturn(cards);
    }
    return;
  }

  // win / lose 结算：点击主按钮开新局
  if (hitModalButton(layout, px, py, true) === 0) {
    board = createBoard();
    anim.flights.length = 0;
    anim.clears.length = 0;
    anim.pops.length = 0;
    anim.flips = {};
  }
}

tt.onTouchStart((e) => {
  const touch = e.touches && e.touches[0];
  if (!touch) return;
  handleTap(touch.clientX, touch.clientY);
});

let last = 0;

function loop(now) {
  if (!last) last = now;
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05;

  updateAnim(anim, dt);
  drawBoard(ctx, layout, board, anim);

  if (board.status === 'reviving') {
    drawModal(ctx, layout, {
      title: '槽位已满',
      lines: ['收回槽位卡牌可继续本局', 'M1 以普通弹窗占位，M4 接入激励视频'],
      buttons: ['放弃本局', '收回卡牌'],
    });
  } else if (board.status === 'win') {
    drawModal(ctx, layout, {
      title: '通关！',
      lines: ['目标 ' + VEGETABLES[board.targetType].emoji + ' 已收集 ' + CONFIG.TARGET_GOAL + ' 棵'],
      primary: '再来一局',
    });
  } else if (board.status === 'lose') {
    drawModal(ctx, layout, {
      title: '本局失败',
      lines: ['已收集 ' + board.collected + ' / ' + CONFIG.TARGET_GOAL, '换一种目标蔬菜再试试'],
      primary: '再来一局',
    });
  }

  requestAnimationFrame(loop);
}

tt.onHide(() => {
  last = 0;
});
tt.onShow(() => {
  last = 0;
});

console.log(
  '[挖菜菜] M2 启动 cardW=' +
    layout.cardW.toFixed(1) +
    ' cardH=' +
    layout.cardH.toFixed(1) +
    ' 收集区高=' +
    layout.collect.h.toFixed(1),
);

requestAnimationFrame(loop);
