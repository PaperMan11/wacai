/**
 * 可解性求解器
 * 状态结构与 src/board.js 内部一致：columns 为 7 列，索引 0 为顶张；pool 取走后置 null
 * 纯逻辑、不依赖 tt，Node 校验与线上发牌校验共用同一份实现
 */

const { CONFIG } = require('../src/constants');

const MAX_STEPS = 80; // 单局最多取牌步数，63 张牌留出余量
const MAX_NODES = 20000; // 搜索节点上限，超出后保守判为不可解并重发

/** 复制一份可安全推演的牌局状态 */
function createState(columns, pool, targetType) {
  return {
    columns: columns.map((column) => column.slice()),
    pool: pool.slice(),
    tray: [],
    progress: 0,
    targetType,
  };
}

function cloneState(state) {
  return {
    columns: state.columns.map((column) => column.slice()),
    pool: state.pool.slice(),
    tray: state.tray.slice(),
    progress: state.progress,
    targetType: state.targetType,
  };
}

function trayCount(state, type) {
  let n = 0;
  for (let i = 0; i < state.tray.length; i++) {
    if (state.tray[i] === type) n++;
  }
  return n;
}

/** 可见牌（列顶张 + 池）中该类型的数量，用于兜底打分 */
function visibleCount(state, type) {
  let n = 0;
  for (let c = 0; c < state.columns.length; c++) {
    const column = state.columns[c];
    if (column.length && column[0] === type) n++;
  }
  for (let i = 0; i < state.pool.length; i++) {
    if (state.pool[i] === type) n++;
  }
  return n;
}

/** 场上（列 + 池 + 槽位）剩余目标牌，用于提前剪枝 */
function remainingTarget(state) {
  let n = 0;
  for (let c = 0; c < state.columns.length; c++) {
    const column = state.columns[c];
    for (let d = 0; d < column.length; d++) {
      if (column[d] === state.targetType) n++;
    }
  }
  for (let i = 0; i < state.pool.length; i++) {
    if (state.pool[i] === state.targetType) n++;
  }
  for (let i = 0; i < state.tray.length; i++) {
    if (state.tray[i] === state.targetType) n++;
  }
  return n;
}

function candidateMoves(state) {
  const moves = [];
  for (let c = 0; c < state.columns.length; c++) {
    if (state.columns[c].length) {
      moves.push({ kind: 'col', col: c, type: state.columns[c][0] });
    }
  }
  for (let i = 0; i < state.pool.length; i++) {
    if (state.pool[i] !== null) {
      moves.push({ kind: 'pool', index: i, type: state.pool[i] });
    }
  }
  return moves;
}

/** 打分：能立刻三消的最高，其次是凑到 2 张的，兜底选可见数量最多的类型 */
function scoreMove(state, move) {
  const n = trayCount(state, move.type);
  if (n === 2) return 1000;
  if (n === 1) return 500 + visibleCount(state, move.type) * 2;
  return visibleCount(state, move.type) * 2;
}

/**
 * 执行一步「取牌 + 入槽 + 三消」
 * @returns {number} 本次消除张数，0 表示未消除
 */
function applyMove(state, move) {
  let type;
  if (move.kind === 'col') {
    type = state.columns[move.col].shift();
  } else {
    type = state.pool[move.index];
    state.pool[move.index] = null;
  }

  // 同类型聚拢：插到最后一张同类型牌之后
  let at = state.tray.length;
  for (let i = 0; i < state.tray.length; i++) {
    if (state.tray[i] === type) at = i + 1;
  }
  state.tray.splice(at, 0, type);

  if (trayCount(state, type) >= CONFIG.GROUP_SIZE) {
    let removed = 0;
    for (let i = state.tray.length - 1; i >= 0 && removed < CONFIG.GROUP_SIZE; i--) {
      if (state.tray[i] === type) {
        state.tray.splice(i, 1);
        removed++;
      }
    }
    if (type === state.targetType) state.progress += CONFIG.GROUP_SIZE;
    return removed;
  }
  return 0;
}

/** 状态指纹：列内容全量参与，槽位只影响后续消除，记计数即可 */
function stateKey(state) {
  let key = '';
  for (let c = 0; c < state.columns.length; c++) {
    key += state.columns[c].join('') + ',';
  }
  key += '|';
  for (let i = 0; i < state.pool.length; i++) {
    key += (state.pool[i] === null ? 'x' : state.pool[i]) + ',';
  }
  key += '|';
  for (let t = 0; t < 8; t++) key += trayCount(state, t);
  key += '|' + state.progress;
  return key;
}

function search(state, depth, memo) {
  if (state.progress >= CONFIG.TARGET_GOAL) return true;
  if (depth >= MAX_STEPS) return false;
  if (memo.nodes > MAX_NODES) return false;
  memo.nodes++;

  // 剩余目标牌凑不出够用的三消组，这条路径不可能通关
  const groups = Math.floor(remainingTarget(state) / CONFIG.GROUP_SIZE);
  if (state.progress + groups * CONFIG.GROUP_SIZE < CONFIG.TARGET_GOAL) return false;

  const key = stateKey(state);
  if (memo.seen.has(key)) return false;
  memo.seen.add(key);

  const moves = candidateMoves(state);
  moves.sort((a, b) => scoreMove(state, b) - scoreMove(state, a));

  for (let i = 0; i < moves.length; i++) {
    const next = cloneState(state);
    const cleared = applyMove(next, moves[i]);
    // 槽位满 7 且没有消除 —— 该路径已死
    if (next.tray.length >= CONFIG.TRAY_SIZE && cleared === 0) continue;
    if (search(next, depth + 1, memo)) return true;
  }
  return false;
}

/**
 * @param {number[][]} columns 7 列，索引 0 为顶张
 * @param {(number|null)[]} pool 21 张公开牌
 * @param {number} targetType 目标蔬菜索引
 * @returns {{solved:boolean, nodes:number}}
 */
function canSolve(columns, pool, targetType) {
  const memo = { nodes: 0, seen: new Set() };
  const solved = search(createState(columns, pool, targetType), 0, memo);
  return { solved, nodes: memo.nodes };
}

module.exports = { canSolve, createState, cloneState, applyMove, candidateMoves, trayCount };
