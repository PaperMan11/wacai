/**
 * 挖菜菜 —— 抖音小游戏
 * M1：完整对局闭环（首点定目标 → 取牌 / 收集 → 三消 → 胜负 → 复活）
 * 文档：docs/开发文档.md
 */

const { CONFIG, VEGETABLES } = require('./src/constants');
const { computeLayout } = require('./src/layout');
const {
  createBoard,
  setTarget,
  takeColumn,
  takePool,
  placeCard,
  settle,
  reviveReturn,
} = require('./src/board');
const { hitBoard, hitModalButton } = require('./src/input');
const { drawBoard, drawModal } = require('./src/render');

const sys = tt.getSystemInfoSync();
const DPR = Math.min(sys.pixelRatio || 1, 2);
const W = sys.windowWidth;
const H = sys.windowHeight;

const canvas = tt.createCanvas();
const ctx = canvas.getContext('2d');
canvas.width = Math.round(W * DPR);
canvas.height = Math.round(H * DPR);
ctx.scale(DPR, DPR);

const layout = computeLayout(W, H, sys.safeArea);

// 进游戏直接铺牌，收集目标由首次点击的蔬菜决定
let board = createBoard();

// 对局中点击：命中牌 → 入账（收集 / 入槽）→ 判定胜负
function tapPlaying(px, py) {
  const hit = hitBoard(layout, board, px, py);
  if (!hit) return;

  // 首点：以该蔬菜为收集目标，并按可见牌重排背面牌
  if (board.targetType < 0) {
    const type = hit.kind === 'col' ? board.columns[hit.col][0] : board.pool[hit.index];
    setTarget(board, type, hit);
  }

  const card = hit.kind === 'col' ? takeColumn(board, hit.col) : takePool(board, hit.index);
  if (!card) return;
  placeCard(board, card);
  settle(board);
}

function handleTap(px, py) {
  if (board.status === 'playing') {
    tapPlaying(px, py);
    return;
  }

  if (board.status === 'reviving') {
    const index = hitModalButton(layout, px, py, false);
    if (index === 0) board.status = 'lose'; // 放弃本局
    else if (index === 1) reviveReturn(board); // 收回槽位卡牌继续
    return;
  }

  // win / lose 结算：点击主按钮开新局
  if (hitModalButton(layout, px, py, true) === 0) board = createBoard();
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

  drawBoard(ctx, layout, board);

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
  '[挖菜菜] M1 启动 cardW=' +
    layout.cardW.toFixed(1) +
    ' cardH=' +
    layout.cardH.toFixed(1) +
    ' 收集区高=' +
    layout.collect.h.toFixed(1),
);

requestAnimationFrame(loop);
