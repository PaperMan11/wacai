/**
 * Node 端批量校验：跑 N 局发牌，统计可解率、重发次数与耗时
 * 用法：node tools/sim.js [局数]
 */

const { VEGETABLES } = require('../src/constants');
const { deal } = require('../src/deck');

const total = Math.max(1, Number(process.argv[2]) || 100);

let attemptsSum = 0;
let attemptsMax = 1;
let msSum = 0;
let msMax = 0;
let retried = 0;
const perAttempts = {};

for (let i = 0; i < total; i++) {
  const targetType = i % VEGETABLES.length;
  const started = Date.now();
  const dealt = deal(targetType);
  const cost = Date.now() - started;

  attemptsSum += dealt.attempts;
  if (dealt.attempts > attemptsMax) attemptsMax = dealt.attempts;
  if (dealt.attempts > 1) retried++;
  msSum += cost;
  if (cost > msMax) msMax = cost;
  perAttempts[dealt.attempts] = (perAttempts[dealt.attempts] || 0) + 1;

  // 配平自检：每种蔬菜张数必须是 3 的倍数，总数必须是 63
  const counts = new Array(VEGETABLES.length).fill(0);
  const all = [];
  dealt.columns.forEach((column) => column.forEach((t) => all.push(t)));
  dealt.pool.forEach((t) => all.push(t));
  all.forEach((t) => counts[t]++);
  if (all.length !== 63 || counts.some((n) => n % 3 !== 0)) {
    console.error('[sim] 第 ' + i + ' 局配平异常', counts);
    process.exitCode = 1;
  }
}

console.log('局数            ' + total);
console.log('需重发局数      ' + retried + '（' + ((retried / total) * 100).toFixed(1) + '%）');
console.log('平均重发次数    ' + (attemptsSum / total).toFixed(2));
console.log('最大重发次数    ' + attemptsMax);
console.log('重发次数分布    ' + JSON.stringify(perAttempts));
console.log('平均耗时        ' + (msSum / total).toFixed(1) + 'ms');
console.log('单局最慢        ' + msMax + 'ms');
