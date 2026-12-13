/**
 * Node 端批量校验：模拟「预发牌 + 首点定目标补暗牌」，统计可解率、重排次数与耗时
 * 用法：node tools/sim.js [局数]
 */

const { CONFIG, VEGETABLES } = require('../src/constants');
const { dealPreview, composeHidden, countVisible } = require('../src/deck');

const total = Math.max(1, Number(process.argv[2]) || 100);

let attemptsSum = 0;
let attemptsMax = 1;
let retried = 0;
let solveFailed = 0;
let msSum = 0;
let msMax = 0;
const perAttempts = {};
const targetHits = new Array(VEGETABLES.length).fill(0);

/** 从预发牌里随机挑一张可见牌当作首点 */
function pickFirstMove(preview) {
  const topCols = [];
  for (let c = 0; c < preview.columns.length; c++) {
    if (preview.columns[c].length) topCols.push(c);
  }
  const poolFree = [];
  for (let i = 0; i < preview.pool.length; i++) {
    if (preview.pool[i] !== null) poolFree.push(i);
  }

  const pick = Math.floor(Math.random() * (topCols.length + poolFree.length));
  if (pick < topCols.length) {
    const col = topCols[pick];
    return { type: preview.columns[col][0], move: { kind: 'col', col, index: 0 } };
  }
  const index = poolFree[pick - topCols.length];
  return { type: preview.pool[index], move: { kind: 'pool', index } };
}

for (let i = 0; i < total; i++) {
  const preview = dealPreview();
  const visibleBefore = countVisible(preview.columns, preview.pool);
  const first = pickFirstMove(preview);
  targetHits[first.type]++;

  const started = Date.now();
  const composed = composeHidden(preview.columns, preview.pool, first.type, first.move);
  const cost = Date.now() - started;

  attemptsSum += composed.attempts;
  if (composed.attempts > attemptsMax) attemptsMax = composed.attempts;
  if (composed.attempts > 1) retried++;
  if (!composed.solved) solveFailed++;
  msSum += cost;
  if (cost > msMax) msMax = cost;
  perAttempts[composed.attempts] = (perAttempts[composed.attempts] || 0) + 1;

  // 校验：可见牌不变、目标蔬菜正好 15 张、每种蔬菜都是 3 的倍数
  const visibleAfter = countVisible(composed.columns, composed.pool);
  const counts = new Array(VEGETABLES.length).fill(0);
  composed.columns.forEach((column) => column.forEach((t) => counts[t]++));
  composed.pool.forEach((t) => {
    if (t !== null) counts[t]++;
  });

  if (visibleAfter.some((n, t) => n !== visibleBefore[t])) {
    console.error('[sim] 第 ' + i + ' 局可见牌被改动', visibleBefore, visibleAfter);
    process.exitCode = 1;
  }
  if (counts[first.type] !== CONFIG.TARGET_GOAL) {
    console.error('[sim] 第 ' + i + ' 局目标蔬菜张数异常', counts[first.type]);
    process.exitCode = 1;
  }
  const sum = counts.reduce((s, n) => s + n, 0);
  if (sum !== 63 || counts.some((n) => n % CONFIG.GROUP_SIZE !== 0)) {
    console.error('[sim] 第 ' + i + ' 局配平异常', counts);
    process.exitCode = 1;
  }
}

console.log('局数            ' + total);
console.log('需重排局数      ' + retried + '（' + ((retried / total) * 100).toFixed(1) + '%）');
console.log('可解失败局数    ' + solveFailed);
console.log('平均重排次数    ' + (attemptsSum / total).toFixed(2));
console.log('最大重排次数    ' + attemptsMax);
console.log('重排次数分布    ' + JSON.stringify(perAttempts));
console.log('平均耗时        ' + (msSum / total).toFixed(1) + 'ms');
console.log('单局最慢        ' + msMax + 'ms');
console.log('首点蔬菜分布    ' + JSON.stringify(targetHits));
