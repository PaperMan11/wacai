/**
 * 挖菜菜 —— 抖音小游戏
 * M1：完整对局闭环（首点定目标 → 取牌 / 收集 → 三消 → 胜负 → 复活）
 * M2：飞牌 / 消除 / 翻面 / 收集弹跳动画 + 输入锁
 * M3：本地存档（统计 / 每日成绩）与按日期种子的每日挑战
 * M4：多关卡系统（关卡配置独立在 levels/ 目录）
 * 文档：docs/开发文档.md
 */

const { VEGETABLES } = require('./src/constants');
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
const { pointInRect, hitBoard, hitDaily, hitSidebar, hitModalButton } = require('./src/input');
const {
  createAnimator,
  fly,
  clear,
  flip,
  pop,
  shift,
  burst,
  update: updateAnim,
} = require('./src/anim');
const { initRender, drawBoard, drawModal, drawSettings } = require('./src/render');
const { createAudio } = require('./src/audio');
const storage = require('./src/storage');
const rng = require('./src/rng');
const levels = require('./levels');
const ad = require('./src/ad');
const sidebar = require('./src/sidebar');

// ============ 必接能力：侧边栏复访 ============
// 必须在 game.js 运行时机同步调 sidebar.init()，否则从侧边栏热启动时会收不到 onShow 回调
sidebar.init();

const sys = tt.getSystemInfoSync();
const DPR = Math.max(1, Number(sys.pixelRatio) || 1);
const W = sys.windowWidth;
const H = sys.windowHeight;

const canvas = tt.createCanvas();
const ctx = canvas.getContext('2d');
canvas.width = Math.round(W * DPR);
canvas.height = Math.round(H * DPR);
ctx.scale(DPR, DPR);
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = 'high';

initRender(DPR);

// 胶囊按钮矩形：每日挑战入口要排进它左侧，拿不到时 layout 内部按标准尺寸兜底
function getCapsuleRect() {
  try {
    if (typeof tt.getMenuButtonBoundingClientRect === 'function') {
      const rect = tt.getMenuButtonBoundingClientRect();
      if (rect && typeof rect.left === 'number') return rect;
    }
  } catch (e) {
    console.warn('[挖菜菜] 读取胶囊按钮失败，使用兜底布局', e);
  }
  return null;
}

// ============ 关卡管理 ============
let currentLevel = levels.LEVELS[0]; // 默认从 Level 1 开始

function buildLayout(levelConfig) {
  return computeLayout(W, H, sys.safeArea, getCapsuleRect(), levelConfig);
}

let layout = buildLayout(currentLevel);
const anim = createAnimator();
const save = storage.load();
const audio = createAudio(save.audio);
audio.resume();
let settingsOpen = false;

// 激励视频广告管理器：多场景实例，启动时自动预加载所有已注册场景
// 当前只用 revive 场景，后续扩展（daily-double / unlock-level 等）只需在 ad.js 的 SCENE_AD_IDS 加一行
const reviveAd = ad.get('revive');

// 进游戏直接铺当前关卡牌局，收集目标由首次点击的蔬菜决定
let board = createBoard(undefined, currentLevel);
let mode = 'classic'; // classic | daily
let dailyDate = '';
let dailyBaseSeed = 0;
let recorded = false; // 本局结果是否已写档
let notice = null; // 轻量提示弹窗 { title, lines }
let sidebarOpen = false; // 侧边栏复访弹窗是否打开
let sidebarFromSidebar = false; // 弹窗打开时缓存：是否已从侧边栏进来过（决定按钮文案）

function resetAnim() {
  anim.flights.length = 0;
  anim.clears.length = 0;
  anim.pops.length = 0;
  anim.shifts.length = 0;
  anim.bursts.length = 0;
  anim.flips = {};
  anim.busy = false;
}

/** 开新局：可选切关卡 */
function startBoard(rand, levelConfig) {
  if (levelConfig && levelConfig.id !== currentLevel.id) {
    currentLevel = levelConfig;
    layout = buildLayout(currentLevel);
  }
  board = createBoard(rand, currentLevel);
  recorded = false;
  resetAnim();
}

/** 切到下一关（循环） */
function goNextLevel() {
  const next = levels.nextLevel(currentLevel.id);
  startBoard(undefined, next);
  mode = 'classic';
}

/** 每日挑战：按钮文案随当日状态变化 */
function dailyLabel() {
  const today = rng.dateKey();
  if (mode === 'daily') return '今日挑战中';
  const entry = storage.dailyFor(save, today);
  if (!entry) return '每日挑战';
  return entry.won ? '今日通关' : '今日 ' + entry.collected + '/' + currentLevel.targetGoal;
}

/**
 * 侧边栏复访：按钮文案
 *   未探测 / 不支持 → 返回空字符串（render 不画按钮）
 *   支持 + 今日未领取 → 「入口有奖」
 *   支持 + 今日已领取 → 「今日已领」
 */
function sidebarLabel() {
  if (!sidebar.isSupported()) return '';
  const today = rng.dateKey();
  const entry = storage.sidebarFor(save, today);
  return entry ? '今日已领' : '入口有奖';
}

/** 开始今日挑战；当天已挑战过则弹提示 */
function startDaily() {
  const today = rng.dateKey();
  const entry = storage.dailyFor(save, today);
  if (entry) {
    notice = {
      title: entry.won ? '今日已通关' : '今日挑战完成',
      lines: ['收集 ' + entry.collected + ' / ' + currentLevel.targetGoal, '明天再来挑战新牌局'],
    };
    return;
  }
  mode = 'daily';
  dailyDate = today;
  dailyBaseSeed = rng.seedFromDate(today);
  startBoard(rng.createRng(dailyBaseSeed));
}

/** 每日挑战的背面牌种子：同一日期 + 同一次首点必定得到同一副牌 */
function dailyComposeRand(hit) {
  if (mode !== 'daily') return undefined;
  const pickKey =
    hit.kind === 'col'
      ? hit.col * currentLevel.columnDepth + (hit.index || 0)
      : 100 + hit.index;
  return rng.createRng((dailyBaseSeed + (pickKey + 1) * 7919) >>> 0);
}

/** 结算写档：每局只写一次，每日局额外记录当日成绩 */
function recordIfNeeded() {
  if (recorded) return;
  if (board.status !== 'win' && board.status !== 'lose') return;
  recorded = true;

  const won = board.status === 'win';
  storage.recordResult(save, { won, collected: board.collected });
  if (mode === 'daily') storage.setDaily(save, dailyDate, won, board.collected);
}

/** 命中结果对应的卡牌矩形（列内按被点中的那一张算） */
function hitRect(hit) {
  if (hit.kind === 'col') {
    const depth = currentLevel.columnDepth - 1 - (hit.index || 0);
    return layout.yardCards[hit.col * currentLevel.columnDepth + depth];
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
    audio.playHit();
    pop(anim, placed.index);
    burst(anim, layout.collect.slots[placed.index]);
    settle(board);
    return;
  }

  if (placed.clearIndices.length) {
    audio.playHit();
    const rects = placed.clearIndices.map((i) => layout.traySlots[i]);
    clear(anim, placed.clearIndices, rects, () => {
      const previous = board.tray.slice();
      clearTray(board, placed.clearIndices);
      board.tray.forEach((item, i) => {
        const old = previous.indexOf(item);
        if (old !== i) shift(anim, item, layout.traySlots[old], layout.traySlots[i]);
      });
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
    setTarget(board, type, hit, dailyComposeRand(hit));
  }

  const card =
    hit.kind === 'col'
      ? takeColumn(board, hit.col, hit.index)
      : takePool(board, hit.index);
  if (!card) return;

  const from = hitRect(hit);
  const slot = previewSlot(board, card);
  const to = slotRect(slot);
  burst(anim, from, 5);
  if (slot.zone === 'tray') {
    board.tray.forEach((item, i) => {
      if (i >= slot.index) shift(anim, item, layout.traySlots[i], layout.traySlots[i + 1]);
    });
  }

  // 只有取走顶张才会露出下一张，其余牌被取走后无需翻面
  if (hit.kind === 'col' && card.index === 0 && board.columns[hit.col].length) {
    flip(anim, hit.col);
  }

  fly(anim, {
    type: card.type,
    duration: slot.zone === 'collect' ? 0.42 : 0.3,
    trayAt: slot.zone === 'tray' ? slot.index : undefined,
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
      to = layout.yardCards[item.card.col * currentLevel.columnDepth + (currentLevel.columnDepth - 1 - at)];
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
  audio.resume();
  if (settingsOpen) {
    for (const key of ['music', 'hit']) {
      if (pointInRect(px, py, layout.settings[key])) {
        save.audio[key] = !save.audio[key];
        storage.saveNow(save);
        audio.changed();
        return;
      }
    }
    if (hitModalButton(layout, px, py, true) === 0) settingsOpen = false;
    return;
  }
  if (!sidebarOpen && !notice && pointInRect(px, py, layout.hud.settings)) {
    settingsOpen = true;
    return;
  }
  // 侧边栏复访弹窗优先（独立于 notice 的另一个弹窗层）
  if (sidebarOpen) {
    if (anim.busy) return;
    const idx = hitModalButton(layout, px, py, false);
    if (idx === 0) {
      sidebarOpen = false; // 关闭
    } else if (idx === 1) {
      if (sidebarFromSidebar) {
        // 从侧边栏进来过 → 立即领奖
        const today = rng.dateKey();
        storage.setSidebarClaimed(save, today);
        notice = { title: '领取成功', lines: ['入口有奖已发放', '明天再来领新奖励'] };
      } else {
        // 还没从侧边栏进来过 → 自动跳转抖音首页侧边栏
        sidebar.navigate().catch(function (reason) {
          // 跳转失败（不支持 / iOS 横屏旧版），保留弹窗让用户手动引导
          notice = {
            title: '跳转失败',
            lines: [
              reason === 'unsupported' ? '当前宿主暂不支持侧边栏跳转'
                : (reason === 'stub' ? 'Node 开发环境，自动跳转已跳过'
                  : '请手动打开抖音首页侧边栏，找到「挖菜菜」进入游戏后领奖'),
            ],
          };
        });
        // 不管成功失败都关弹窗（用户会被跳走；失败了弹 notice 引导）
        sidebarOpen = false;
      }
    }
    return;
  }

  // 提示弹窗优先，点主按钮关闭
  if (notice) {
    if (hitModalButton(layout, px, py, true) === 0) notice = null;
    return;
  }

  if (board.status === 'playing') {
    if (anim.busy) return;
    // 经典模式下可随时切到每日挑战（会放弃当前局，不计入统计）
    if (mode === 'classic' && hitDaily(layout, px, py)) {
      startDaily();
      return;
    }
    // 侧边栏复访入口（仅 sidebar.isSupported() 时按钮才画，才会命中）
    if (mode === 'classic' && sidebar.isSupported() && hitSidebar(layout, px, py)) {
      const today = rng.dateKey();
      if (storage.sidebarFor(save, today)) {
        notice = { title: '今日已领取', lines: ['每天零点刷新奖励', '明天再来领入口有奖'] };
      } else {
        sidebarFromSidebar = sidebar.isFromSidebar();
        sidebarOpen = true;
      }
      return;
    }
    tapPlaying(px, py);
    return;
  }

  if (board.status === 'reviving') {
    if (anim.busy) return;
    const index = hitModalButton(layout, px, py, false);
    if (index === 0) {
      board.status = 'lose'; // 放弃本局
    } else if (index === 1) {
      // 看广告 → 退回槽位卡牌继续；ad.show() reject 时不做任何状态变更
      const cards = board.tray.map((card, slot) => ({ card, slot }));
      if (reviveAd && reviveAd._broken) {
        // 广告位未配置 / SDK 未初始化：兜底直接退回，让玩家先能玩
        playReviveReturn(cards);
      } else {
        ad.show('revive').then(
          function () { playReviveReturn(cards); },
          function (reason) {
            // reason: 'closed' | 'notReady' | 'errored' | 'busy' | 'unknown'
            const isStub = reviveAd && reviveAd._stub;
            notice = {
              title: reason === 'closed' ? '广告未看完' : '广告暂不可用',
              lines: [
                reason === 'closed'
                  ? '完整看完视频才能继续本局'
                  : (isStub ? '广告位 ID 待接入，先手动收回卡牌' : '请稍后再试'),
                isStub ? '（当前为 Node / 占位状态）' : '',
              ].filter(Boolean),
            };
            // stub 状态让玩家手动退回也能继续，避免卡死
            if (isStub) playReviveReturn(cards);
          },
        );
      }
    }
    return;
  }

  // win / lose 结算
  if (board.status === 'win') {
    // 胜利弹窗是双按钮：再来一局 / 下一关
    const idx = hitModalButton(layout, px, py, false);
    if (idx === 0) {
      mode = 'classic';
      startBoard();
    } else if (idx === 1) {
      goNextLevel();
    }
    return;
  }
  if (board.status === 'lose') {
    // 失败弹窗是单按钮
    if (hitModalButton(layout, px, py, true) === 0) {
      mode = 'classic';
      startBoard();
    }
    return;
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

  if (!settingsOpen) updateAnim(anim, dt);
  recordIfNeeded();
  drawBoard(ctx, layout, board, anim, dailyLabel(), sidebarLabel());

  if (settingsOpen) {
    drawSettings(ctx, layout, save.audio);
  } else if (sidebarOpen) {
    drawModal(ctx, layout, {
      title: '抖音首页侧边栏入口奖励',
      lines: sidebarFromSidebar
        ? ['欢迎回来！', '点击「立即领奖」领取今天的入口有奖']
        : [
            '去抖音首页侧边栏',
            '找到「挖菜菜」图标，点它',
            '回来就能领入口有奖',
          ],
      buttons: ['关闭', sidebarFromSidebar ? '立即领奖' : '去首页侧边栏'],
    });
  } else if (notice) {
    drawModal(ctx, layout, { title: notice.title, lines: notice.lines, primary: '知道了' });
  } else if (board.status === 'reviving') {
    drawModal(ctx, layout, {
      title: '槽位已满',
      lines: reviveAd && reviveAd._stub
        ? ['当前为开发调试状态', '广告位 ID 待接入，点"看广告继续"会直接退回']
        : ['看一段视频，可继续本局', '完整看完视频即自动退回槽位卡牌'],
      buttons: ['放弃本局', '看广告继续'],
    });
  } else if (board.status === 'win') {
    drawModal(ctx, layout, {
      title: '通关！',
      lines: [
        currentLevel.name + ' 已通关',
        '目标 ' + VEGETABLES[board.targetType].emoji + ' 收集 ' + board.collected + ' / ' + currentLevel.targetGoal,
        mode === 'daily' ? '今日挑战完成' : '最佳收集 ' + save.stats.bestCollected + ' / ' + currentLevel.targetGoal,
      ],
      buttons: ['再来一局', '下一关'],
    });
  } else if (board.status === 'lose') {
    drawModal(ctx, layout, {
      title: '本局失败',
      lines: [
        currentLevel.name + ' 已收集 ' + board.collected + ' / ' + currentLevel.targetGoal,
        mode === 'daily' ? '今日挑战已用完，明天再来' : '换一种目标蔬菜再试试',
      ],
      primary: mode === 'daily' ? '返回经典' : '再来一局',
    });
  }

  requestAnimationFrame(loop);
}

tt.onHide(() => {
  audio.hide();
  last = 0;
});
tt.onShow(() => {
  audio.show();
  last = 0;
});

console.log(
  '[挖菜菜] M4 启动 level=' +
    currentLevel.id +
    ' cardW=' +
    layout.cardW.toFixed(1) +
    ' daily=' +
    rng.dateKey() +
    ' plays=' +
    save.stats.plays +
    ' wins=' +
    save.stats.wins,
);

requestAnimationFrame(loop);
