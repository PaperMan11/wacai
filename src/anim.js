/**
 * 补间动画与输入锁
 * 所有动画共用一条时间轴：每帧 update(dt) 推进；飞牌 / 消除进行中锁住输入，
 * 防止连点导致槽位超过 7 张
 */

const FLY_DURATION = 0.32; // 飞牌时长（秒）
const CLEAR_DURATION = 0.34; // 消除时长（秒）
const FLIP_DURATION = 0.2; // 翻面时长（秒）
const POP_DURATION = 0.18; // 收集格落位弹跳时长（秒）

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function createAnimator() {
  return {
    flights: [], // 飞行中的牌，复活退牌也是纯视觉飞行
    clears: [], // 待播放的消除组
    flips: {}, // 列下标 -> 已播放时长
    pops: [], // 收集格落位弹跳
    shifts: [], // 槽内卡牌平滑让位
    bursts: [], // 点击、收集和消除闪星
    busy: false, // 输入锁
  };
}

/**
 * 飞牌：from/to 为像素矩形
 * @param {{type:number, from:object, to:object, delay?:number, duration?:number, lock?:boolean, onDone?:Function}} opts
 */
function fly(anim, opts) {
  const lock = opts.lock !== false;
  // 立刻上锁：同一帧内的第二次派发不能再取牌
  if (lock) anim.busy = true;
  anim.flights.push({
    type: opts.type,
    trayAt: opts.trayAt,
    from: opts.from,
    to: opts.to,
    t: -(opts.delay || 0),
    duration: opts.duration || FLY_DURATION,
    lock,
    arc: opts.arc === undefined ? Math.min(110, Math.abs(opts.to.y - opts.from.y) * 0.3 + 24) : opts.arc,
    onDone: opts.onDone,
  });
}

/**
 * 消除：三张牌在各自原位缩放上浮淡出，播完再真正移除
 * @param {number[]} indices 槽位下标
 * @param {object[]} rects 对应槽位矩形
 */
function clear(anim, indices, rects, onDone) {
  anim.busy = true;
  anim.clears.push({ indices, rects, t: 0, duration: CLEAR_DURATION, onDone });
  rects.forEach((rect) => burst(anim, rect, 12));
}

function shift(anim, card, from, to) {
  anim.shifts = anim.shifts.filter((item) => item.card !== card);
  anim.shifts.push({ card, from, to, t: 0, duration: 0.16 });
  anim.busy = true;
}

function burst(anim, rect, count = 7) {
  anim.bursts.push({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2,
    size: Math.min(rect.w, rect.h), count, t: 0, duration: 0.38 });
}

/** 翻面：标记某列顶张播一次翻面，不锁输入 */
function flip(anim, col) {
  anim.flips[col] = 0;
}

/** 收集格落位弹跳 */
function pop(anim, index) {
  anim.pops.push({ index, t: 0, duration: POP_DURATION });
}

function update(anim, dt) {
  for (let i = anim.flights.length - 1; i >= 0; i--) {
    const f = anim.flights[i];
    f.t += dt;
    if (f.t < 0) continue;
    if (f.t >= f.duration) {
      anim.flights.splice(i, 1);
      if (f.onDone) f.onDone();
    }
  }

  for (let i = anim.clears.length - 1; i >= 0; i--) {
    const c = anim.clears[i];
    c.t += dt;
    if (c.t >= c.duration) {
      anim.clears.splice(i, 1);
      if (c.onDone) c.onDone();
    }
  }

  for (const col in anim.flips) {
    anim.flips[col] += dt;
    if (anim.flips[col] >= FLIP_DURATION) delete anim.flips[col];
  }

  for (let i = anim.pops.length - 1; i >= 0; i--) {
    anim.pops[i].t += dt;
    if (anim.pops[i].t >= anim.pops[i].duration) anim.pops.splice(i, 1);
  }

  for (const list of [anim.shifts, anim.bursts]) {
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].t += dt;
      if (list[i].t >= list[i].duration) list.splice(i, 1);
    }
  }
  anim.busy = anim.shifts.length > 0 || anim.clears.length > 0 || anim.flights.some((f) => f.lock);
}

module.exports = {
  createAnimator,
  shift,
  burst,
  fly,
  clear,
  flip,
  pop,
  update,
  easeOutCubic,
  FLY_DURATION,
  CLEAR_DURATION,
  FLIP_DURATION,
  POP_DURATION,
};
