/**
 * 补间动画与输入锁
 * 所有动画共用一条时间轴：每帧 update(dt) 推进；飞牌 / 消除进行中锁住输入，
 * 防止连点导致槽位超过 7 张
 */

const FLY_DURATION = 0.18; // 飞牌时长（秒）
const CLEAR_DURATION = 0.25; // 消除时长（秒）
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
    from: opts.from,
    to: opts.to,
    t: -(opts.delay || 0),
    duration: opts.duration || FLY_DURATION,
    lock,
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

  // 只有飞牌（锁输入的）与消除会挡住点击
  anim.busy = anim.clears.length > 0 || anim.flights.some((f) => f.lock);
}

module.exports = {
  createAnimator,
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
