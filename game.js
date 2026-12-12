/**
 * 挖菜菜 —— 抖音小游戏
 * M1：完整对局闭环（选菜 → 取牌 → 三消 → 胜负 → 复活）
 * 文档：docs/开发文档.md
 */

const { CONFIG, VEGETABLES } = require('./src/constants');
const { computeLayout } = require('./src/layout');
const {
  createBoard,
  takeColumn,
  takePool,
  insertTray,
  settle,
  reviveReturn,
} = require('./src/board');
const { hitBoard, hitPicker, hitModalButton } = require('./src/input');
const { drawSelect, drawBoard, drawModal } = require('./src/render');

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

// null 表示停留在选菜界面，开局后持有牌局状态
let board = null;

function startGame(targetType) {
  board = createBoard(targetType);
}

// 对局中点击：命中牌 → 取牌 → 入槽 → 判定胜负
function tapPlaying(px, py) {
  const hit = hitBoard(layout, board, px, py);
  if (!hit) return;
  const card = hit.kind === 'col' ? takeColumn(board, hit.col) : takePool(board, hit.index);
  if (!card) return;
  insertTray(board, card);
  settle(board);
}

function handleTap(px, py) {
  if (!board) {
    const index = hitPicker(layout, px, py);
    if (index >= 0 && index < VEGETABLES.length) startGame(index);
    return;
  }

  if (board.status === 'playing') {
    tapPlaying(px, py);
    return;
  }

  if (board.status === 'reviving') {
    const index = hitModalButton(layout, px, py, false);
    if (index === 0) board.status = 'lose'; // 放弃本局
    else if (index === 1) reviveReturn(board); // 收回卡牌继续
    return;
  }

  // win / lose 结算：点击主按钮回到选菜界面
  if (hitModalButton(layout, px, py, true) === 0) board = null;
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

  if (!board) {
    drawSelect(ctx, layout);
  } else {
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
        lines: ['目标 ' + VEGETABLES[board.targetType].emoji + ' 已集齐 ' + CONFIG.TARGET_GOAL + ' 棵'],
        primary: '再来一局',
      });
    } else if (board.status === 'lose') {
      drawModal(ctx, layout, {
        title: '本局失败',
        lines: ['进度 ' + board.progress + ' / ' + CONFIG.TARGET_GOAL, '换一种目标蔬菜再试试'],
        primary: '再来一局',
      });
    }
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
    ' 列高=' +
    layout.yard.h.toFixed(1),
);

requestAnimationFrame(loop);
