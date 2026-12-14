/**
 * 可解性求解器（收集玩法）
 * 目标蔬菜点击后直接进入收集区，不占槽位；其余蔬菜进槽位，三张同类消除
 * 状态结构与 src/board.js 内部一致：columns 为 columns 列，索引 0 为顶张；pool 取走后置 null
 * 纯逻辑、不依赖 tt，首点补暗牌校验与 Node 批量校验共用同一份实现
 */

const { GROUP_SIZE } = require('../src/constants');

const MAX_STEPS = 120; // 单局最多取牌步数（留足余量，关卡越深越宽松）
const MAX_NODES = 50000; // 搜索节点上限

/** 复制一份可安全推演的牌局状态 */
function createState(columns, pool, targetType) {
  return {
    columns: columns.map((column) => column.slice()),
    pool: pool.slice(),
    tray: [],
    collected: 0,
    targetType,
  };
}

function cloneState(state) {
  return {
    columns: state.columns.map((column) => column.slice()),
    pool: state.pool.slice(),
    tray: state.tray.slice(),
    collected: state.collected,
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

/** 场上（列 + 池）剩余目标牌，槽位里永远没有目标牌，用于提前剪枝 */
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
  return n;
}

/**
 * 可行动作 = 列内任意一张（含被覆盖的牌，求解器按已知牌面推演）+ 池中剩余牌
 * 这样校验更宽松：真人对暗牌是盲抽，求解器已知内容，可解性判定偏乐观
 */
function candidateMoves(state) {
  const moves = [];
  for (let c = 0; c < state.columns.length; c++) {
    const column = state.columns[c];
    for (let d = 0; d < column.length; d++) {
      moves.push({ kind: 'col', col: c, index: d, type: column[d] });
    }
  }
  for (let i = 0; i < state.pool.length; i++) {
    if (state.pool[i] !== null) {
      moves.push({ kind: 'pool', index: i, type: state.pool[i] });
    }
  }
  return moves;
}

/** 打分：目标牌不占槽位永远优先，其次能立刻三消的，再次凑到 2 张的，兜底选可见数量最多的类型 */
function scoreMove(state, move) {
  if (move.type === state.targetType) return 2000;
  const n = trayCount(state, move.type);
  if (n === 2) return 1000;
  if (n === 1) return 500 + visibleCount(state, move.type) * 2;
  return visibleCount(state, move.type) * 2;
}

/**
 * 执行一步「取牌 + 收集 / 入槽 + 三消」
 * @returns {number} 本次消除张数，0 表示未消除（目标牌收集不算消除）
 */
function applyMove(state, move, cfg) {
  const gSize = (cfg && cfg.groupSize) || GROUP_SIZE;
  let type;
  if (move.kind === 'col') {
    type = state.columns[move.col].splice(move.index || 0, 1)[0];
  } else {
    type = state.pool[move.index];
    state.pool[move.index] = null;
  }

  // 目标蔬菜直接进收集区，不占槽位
  if (type === state.targetType) {
    state.collected += 1;
    return 0;
  }

  // 同类型聚拢：插到最后一张同类型牌之后
  let at = state.tray.length;
  for (let i = 0; i < state.tray.length; i++) {
    if (state.tray[i] === type) at = i + 1;
  }
  state.tray.splice(at, 0, type);

  if (trayCount(state, type) >= gSize) {
    let removed = 0;
    for (let i = state.tray.length - 1; i >= 0 && removed < gSize; i--) {
      if (state.tray[i] === type) {
        state.tray.splice(i, 1);
        removed++;
      }
    }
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
  key += '|' + state.collected;
  return key;
}

function search(state, depth, memo, cfg) {
  if (state.collected >= cfg.targetGoal) return true;
  if (depth >= MAX_STEPS) return false;
  if (memo.nodes > MAX_NODES) return false;
  memo.nodes++;

  // 剩余目标牌不够凑满收集目标，这条路径不可能通关
  if (state.collected + remainingTarget(state) < cfg.targetGoal) return false;

  const key = stateKey(state);
  if (memo.seen.has(key)) return false;
  memo.seen.add(key);

  const moves = candidateMoves(state);
  moves.sort((a, b) => scoreMove(state, b) - scoreMove(state, a));

  for (let i = 0; i < moves.length; i++) {
    const next = cloneState(state);
    applyMove(next, moves[i], cfg);
    // 槽位满 traySize 且没有消除 —— 该路径已死
    if (next.tray.length >= cfg.traySize) continue;
    if (search(next, depth + 1, memo, cfg)) return true;
  }
  return false;
}

/**
 * @param {number[][]} columns columns 列，索引 0 为顶张
 * @param {(number|null)[]} pool poolCount 张公开牌
 * @param {number} targetType 目标蔬菜索引
 * @param {{kind:'col', col:number, index?:number}|{kind:'pool', index:number}} [firstMove] 首点取牌，作为强制首步参与校验
 * @param {object} cfg 关卡配置
 * @returns {{solved:boolean, nodes:number}}
 */
function canSolve(columns, pool, targetType, firstMove, cfg) {
  const config = cfg || require('../levels').LEVELS[0];
  const memo = { nodes: 0, seen: new Set() };
  const state = createState(columns, pool, targetType);
  let depth = 0;

  if (firstMove) {
    applyMove(state, firstMove, config);
    depth = 1;
    // 首点就把槽位填满且没有消除，直接判不可解
    if (state.tray.length >= config.traySize) return { solved: false, nodes: 0 };
  }

  const solved = search(state, depth, memo, config);
  return { solved, nodes: memo.nodes };
}

module.exports = { canSolve, createState, cloneState, applyMove, candidateMoves, trayCount };
