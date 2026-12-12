/**
 * 发牌：按 4.2 的配平数量表生成 63 张，洗牌后填入 7 列 × 6 张 + 21 张池
 * 每种蔬菜张数都是 3 的倍数，配平不会产生残牌；再用求解器做可解性校验，跑不通就重发
 */

const { CONFIG, VEGETABLES } = require('./constants');
const solver = require('../tools/solver');

const MAX_DEAL_ATTEMPTS = 200; // 单局最多重发次数

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

/** 按数量表生成 63 个蔬菜索引（目标蔬菜 15 张，其余按 OTHER_COUNTS 依次分配） */
function buildTypePool(targetType) {
  const types = [];
  let other = 0;
  for (let t = 0; t < VEGETABLES.length; t++) {
    const count = t === targetType ? CONFIG.TARGET_COUNT : CONFIG.OTHER_COUNTS[other++];
    for (let i = 0; i < count; i++) types.push(t);
  }
  return types;
}

/** 洗好的类型序列切成「7 列 × 6 张」+「21 张池」 */
function splitCards(types) {
  const columns = [];
  let k = 0;
  for (let c = 0; c < CONFIG.COLUMNS; c++) {
    const column = [];
    for (let d = 0; d < CONFIG.COLUMN_DEPTH; d++) column.push(types[k++]);
    columns.push(column);
  }
  const pool = [];
  for (let i = 0; i < CONFIG.POOL_COUNT; i++) pool.push(types[k++]);
  return { columns, pool };
}

/**
 * 发一副可解的牌
 * @param {number} targetType 目标蔬菜索引
 * @param {() => number} [rand] 随机源，便于单测固定种子
 * @returns {{columns:number[][], pool:number[], attempts:number}}
 */
function deal(targetType, rand) {
  const random = rand || Math.random;
  let last = null;

  for (let attempt = 1; attempt <= MAX_DEAL_ATTEMPTS; attempt++) {
    const laid = splitCards(shuffle(buildTypePool(targetType), random));
    last = laid;
    if (solver.canSolve(laid.columns, laid.pool, targetType).solved) {
      laid.attempts = attempt;
      return laid;
    }
  }

  // 极低概率走到这里：重发上限内没凑出可解局，返回最后一份并由上层兜底
  console.warn('[deck] ' + MAX_DEAL_ATTEMPTS + ' 次重发仍未得到可解局，使用最后一副');
  last.attempts = MAX_DEAL_ATTEMPTS;
  return last;
}

module.exports = { deal, buildTypePool, splitCards, shuffle };
