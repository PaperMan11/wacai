/**
 * Node 端批量校验：模拟「预发牌 + 首点定目标补暗牌」，统计可解率、重排次数与耗时
 * 用法：node tools/sim.js [局数] [关卡id]
 */

const { VEGETABLES, GROUP_SIZE } = require('../src/constants');
const { dealPreview, composeHidden, countVisible } = require('../src/deck');
const { getLevel } = require('../levels');

const total = Math.max(1, Number(process.argv[2]) || 100);
const levelId = process.argv[3] || 'level1';
const cfg = getLevel(levelId);

let attemptsSum = 0;
let attemptsMax = 1;
let retried = 0;
let solveFailed = 0;
let msSum = 0;
let msMax = 0;
const perAttempts = {};
const targetHits = new Array(VEGETABLES.length).fill(0);
let fatal = false;

/** 从预发牌里随机挑一张可见牌当作首点（含覆盖牌） */
function pickFirstMove(preview) {
  const allMoves = [];
  for (let c = 0; c < preview.columns.length; c++) {
    if (preview.columns[c].length) {
      const depth = Math.floor(Math.random() * preview.columns[c].length);
      allMoves.push({
        type: preview.columns[c][depth],
        move: { kind: 'col', col: c, index: depth },
      });
    }
  }
  for (let i = 0; i < preview.pool.length; i++) {
    if (preview.pool[i] !== null) {
      allMoves.push({
        type: preview.pool[i],
        move: { kind: 'pool', index: i },
      });
    }
  }
  return allMoves[Math.floor(Math.random() * allMoves.length)];
}

for (let i = 0; i < total; i++) {
  const preview = dealPreview(undefined, cfg);
  const visibleBefore = countVisible(preview.columns, preview.pool);
  const first = pickFirstMove(preview);
  targetHits[first.type]++;

  const started = Date.now();
  const composed = composeHidden(preview.columns, preview.pool, first.type, first.move, undefined, cfg);
  const cost = Date.now() - started;

  attemptsSum += composed.attempts;
  if (composed.attempts > attemptsMax) attemptsMax = composed.attempts;
  if (composed.attempts > 1) retried++;
  if (!composed.solved) solveFailed++;
  msSum += cost;
  if (cost > msMax) msMax = cost;
  perAttempts[composed.attempts] = (perAttempts[composed.attempts] || 0) + 1;

  // 校验：可见牌不变、目标蔬菜正好 targetCount 张、每种蔬菜都是 groupSize 的倍数
  const visibleAfter = countVisible(composed.columns, composed.pool);
  const counts = new Array(VEGETABLES.length).fill(0);
  composed.columns.forEach((column) => column.forEach((t) => counts[t]++));
  composed.pool.forEach((t) => {
    if (t !== null) counts[t]++;
  });

  if (visibleAfter.some((n, t) => n !== visibleBefore[t])) {
    console.error('[sim] 第 ' + i + ' 局可见牌被改动');
    fatal = true;
  }
  if (counts[first.type] !== cfg.targetCount) {
    console.error('[sim] 第 ' + i + ' 局目标蔬菜张数异常 expected=' + cfg.targetCount + ' got=' + counts[first.type]);
    fatal = true;
  }
  const sum = counts.reduce((s, n) => s + n, 0);
  const slots = cfg.columns * cfg.columnDepth + cfg.poolCount;
  if (sum !== slots || counts.some((n) => n % (cfg.groupSize || GROUP_SIZE) !== 0)) {
    console.error('[sim] 第 ' + i + ' 局配平异常 sum=' + sum + ' slots=' + slots + ' counts=' + JSON.stringify(counts));
    fatal = true;
  }
}

if (fatal) process.exitCode = 1;

console.log('关卡            ' + cfg.id + '（' + cfg.name + '）');
console.log('牌桌结构        ' + cfg.columns + '列×' + cfg.columnDepth + '层 + ' + cfg.poolCount + '池');
console.log('槽位上限        ' + cfg.traySize + '   目标收集      ' + cfg.targetGoal + ' / ' + cfg.targetCount);
console.log('局数            ' + total);
console.log('需重排局数      ' + retried + '（' + ((retried / total) * 100).toFixed(1) + '%）');
console.log('可解失败局数    ' + solveFailed);
console.log('平均重排次数    ' + (attemptsSum / total).toFixed(2));
console.log('最大重排次数    ' + attemptsMax);
console.log('重排次数分布    ' + JSON.stringify(perAttempts));
console.log('平均耗时        ' + (msSum / total).toFixed(1) + 'ms');
console.log('单局最慢        ' + msMax + 'ms');
console.log('首点蔬菜分布    ' + JSON.stringify(targetHits));
