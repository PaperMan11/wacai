/**
 * 真人决策模拟器 v2 —— 估算普通玩家通关率
 * 核心假设：只能看顶张+池牌 / 会犯错 / 槽位满就失败 / 不回溯
 * 用法：node tools/sim_human.js [局数] [关卡id] [复活次数] [犯错率]
 */
const { VEGETABLES, GROUP_SIZE } = require('../src/constants');
const { dealPreview, composeHidden } = require('../src/deck');
const { applyMove, trayCount } = require('./solver');

const total = Math.max(1, Number(process.argv[2]) || 500);
const levelId = process.argv[3] || 'level1';
const reviveLimit = Number(process.argv[4]) || 0;
const mistakeRate = Number(process.argv[5]) || 0.35;

let wins = 0, stepSum = 0, reviveUsedSum = 0, trayFails = 0;

function humanMoves(state) {
  const moves = [];
  for (let c = 0; c < state.columns.length; c++) {
    if (state.columns[c].length) moves.push({ kind: 'col', col: c, index: 0, type: state.columns[c][0] });
  }
  for (let i = 0; i < state.pool.length; i++) {
    if (state.pool[i] !== null) moves.push({ kind: 'pool', index: i, type: state.pool[i] });
  }
  return moves;
}

function humanScore(state, move, distracted) {
  const n = trayCount(state, move.type);
  let visibleSame = 0;
  for (let c = 0; c < state.columns.length; c++) {
    if (state.columns[c].length && state.columns[c][0] === move.type) visibleSame++;
  }
  for (let i = 0; i < state.pool.length; i++) {
    if (state.pool[i] === move.type) visibleSame++;
  }
  let base;
  if (move.type === state.targetType) base = distracted ? 200 : 2000;
  else if (n >= 2) base = 1000 + visibleSame * 10;
  else if (n === 1) base = 400 + visibleSame * 15;
  else base = visibleSame * 8;
  return base;
}

function humanPick(state, moves, cfg, rand) {
  const distracted = rand() < 0.15;
  for (const m of moves) m._s = humanScore(state, m, distracted);
  moves.sort((a, b) => b._s - a._s);
  const fullness = state.tray.length / cfg.traySize;
  const rate = fullness >= 0.7 ? mistakeRate * 0.4 : mistakeRate;
  if (rand() < rate && moves.length > 2) {
    return moves[Math.floor(rand() * Math.min(2, moves.length))];
  }
  return moves[0];
}

function backfill(state, type) {
  let t = 0, mL = state.columns[0].length;
  for (let c = 1; c < state.columns.length; c++) {
    if (state.columns[c].length < mL) { mL = state.columns[c].length; t = c; }
  }
  state.columns[t].unshift(type);
}

function playOne(cfg, seed) {
  let s = seed >>> 0;
  const rand = function () {
    s = (s + 0x9e3779b9) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 16), 0x85ebca6b);
    t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
    return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
  };

  const preview = dealPreview(rand, cfg);
  const visible = [];
  for (let c = 0; c < preview.columns.length; c++) {
    if (preview.columns[c].length) visible.push({ kind: 'col', col: c, index: 0, type: preview.columns[c][0] });
  }
  for (let i = 0; i < preview.pool.length; i++) {
    if (preview.pool[i] !== null) visible.push({ kind: 'pool', index: i, type: preview.pool[i] });
  }
  const firstMove = visible[Math.floor(rand() * visible.length)];
  const firstType = firstMove.type;

  const composed = composeHidden(preview.columns, preview.pool, firstType, firstMove, rand, cfg);
  if (!composed.solved) return { win: false, steps: 0, reviveUsed: 0 };

  const state = {
    columns: composed.columns.map((c) => c.slice()),
    pool: composed.pool.slice(),
    tray: [],
    collected: 0,
    targetType: firstType,
  };
  applyMove(state, firstMove, cfg);
  if (state.tray.length >= cfg.traySize) state.tray.length = 0;

  const gSize = cfg.groupSize || GROUP_SIZE;
  let steps = 1, reviveUsed = 0;
  const MAX_STEPS = 250;

  while (state.collected < cfg.targetGoal && steps < MAX_STEPS) {
    const moves = humanMoves(state);
    if (!moves.length) break;
    const pick = humanPick(state, moves, cfg, rand);
    applyMove(state, pick, cfg);
    steps++;

    if (state.tray.length >= cfg.traySize) {
      let canClear = false;
      for (let t = 0; t < VEGETABLES.length; t++) {
        if (trayCount(state, t) >= gSize) { canClear = true; break; }
      }
      if (canClear) continue;
      if (reviveUsed < reviveLimit) {
        reviveUsed++;
        while (state.tray.length) backfill(state, state.tray.pop());
      } else {
        trayFails++;
        return { win: false, steps, reviveUsed };
      }
    }
  }
  return { win: state.collected >= cfg.targetGoal, steps, reviveUsed };
}

const { getLevel } = require('../levels');
const cfg = getLevel(levelId);
for (let i = 0; i < total; i++) {
  const r = playOne(cfg, (Date.now() + i * 7919) >>> 0);
  if (r.win) wins++;
  stepSum += r.steps;
  reviveUsedSum += r.reviveUsed;
}

console.log('关卡            ' + cfg.id + '（' + cfg.name + '）');
console.log('结构            ' + cfg.columns + '列×' + cfg.columnDepth + '层+' + cfg.poolCount + '池 / 槽' + cfg.traySize + ' / 目' + cfg.targetCount);
console.log('复活' + reviveLimit + '次 犯错率' + (mistakeRate*100).toFixed(0) + '% 局数' + total);
console.log('通关数 ' + wins + '  真人通关率  ' + ((wins/total)*100).toFixed(1) + '%  槽位爆 ' + trayFails);
