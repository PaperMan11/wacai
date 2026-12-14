/**
 * 发牌
 * 1. 预发牌：按 15/12/12/9/9/6 随机配给 6 种蔬菜，洗牌后铺满 7 列 × 6 张 + 21 张池
 * 2. 首点补牌：首点确定收集目标后，保持可见牌不变、只重排 35 张背面牌，
 *    保证目标蔬菜恰好 15 张、其余蔬菜张数均为 3 的倍数，并用求解器校验可解
 */

const { CONFIG, VEGETABLES } = require('./constants');
const solver = require('../tools/solver');

const MAX_COMPOSE_ATTEMPTS = 100; // 首点补暗牌最多重排次数
const TOTAL_SLOTS = CONFIG.COLUMNS * CONFIG.COLUMN_DEPTH + CONFIG.POOL_COUNT; // 63 个牌位

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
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
 * 预发牌：首点前展示的牌面
 * 此时还不知道收集目标，按数量表随机配给后直接铺开，不做可解校验
 * @param {() => number} [rand] 随机源，便于单测固定种子
 */
function dealPreview(rand) {
  const random = rand || Math.random;
  const quotas = shuffle([CONFIG.TARGET_COUNT].concat(CONFIG.OTHER_COUNTS), random);
  const types = [];
  for (let t = 0; t < VEGETABLES.length; t++) {
    for (let i = 0; i < quotas[t]; i++) types.push(t);
  }
  shuffle(types, random);
  return splitCards(types);
}

/** 可见牌统计：每列只有顶张（索引 0）可见，池中非空位全部可见 */
function countVisible(columns, pool) {
  const counts = new Array(VEGETABLES.length).fill(0);
  for (let c = 0; c < columns.length; c++) {
    if (columns[c].length) counts[columns[c][0]]++;
  }
  for (let i = 0; i < pool.length; i++) {
    if (pool[i] !== null && pool[i] !== undefined) counts[pool[i]]++;
  }
  return counts;
}

/**
 * 按可见张数分配每种蔬菜的总张数
 * 目标蔬菜固定 15 张；其余每种不少于已可见张数且必须是 3 的倍数，余量按可见张数从多到少摊分
 * @returns {number[]} 每种蔬菜的总张数，合计恒为 63
 */
function allocateQuotas(visible, targetType) {
  const quotas = new Array(VEGETABLES.length).fill(0);
  quotas[targetType] = CONFIG.TARGET_COUNT;

  const others = [];
  let used = CONFIG.TARGET_COUNT;
  for (let t = 0; t < VEGETABLES.length; t++) {
    if (t === targetType) continue;
    others.push(t);
    quotas[t] = Math.max(CONFIG.GROUP_SIZE, Math.ceil(visible[t] / CONFIG.GROUP_SIZE) * CONFIG.GROUP_SIZE);
    used += quotas[t];
  }

  let leftover = TOTAL_SLOTS - used;
  if (leftover < 0) {
    console.warn('[deck] 可见牌过多，无法凑出合法配额');
    return quotas;
  }

  const order = others.slice().sort((a, b) => visible[b] - visible[a]);
  let i = 0;
  while (leftover >= CONFIG.GROUP_SIZE) {
    quotas[order[i % order.length]] += CONFIG.GROUP_SIZE;
    leftover -= CONFIG.GROUP_SIZE;
    i++;
  }
  return quotas;
}

/**
 * 首点补牌：可见牌原样保留，只把背面牌按配额重排
 * 锚点 = 每列顶张 + 池牌 + 首点那张牌（若是覆盖牌）
 * @param {number[][]} columns 当前 7 列，索引 0 为顶张（可见）
 * @param {(number|null)[]} pool 当前 21 张池牌（全部可见）
 * @param {number} targetType 首点确定的收集目标
 * @param {{kind:'col', col:number, index?:number}|{kind:'pool', index:number}} firstMove 首点取牌，参与可解校验
 * @param {() => number} [rand] 随机源
 * @returns {{columns:number[][], pool:number[], quotas:number[], attempts:number, solved:boolean}}
 */
function composeHidden(columns, pool, targetType, firstMove, rand) {
  const random = rand || Math.random;
  const visible = countVisible(columns, pool);
  const quotas = allocateQuotas(visible, targetType);

  // 锚点类型计数：顶张 + 池牌 + 首点那张覆盖牌
  // 锚点 = 不参与重排、类型必须保持不变的牌
  const anchorTypes = new Array(VEGETABLES.length).fill(0);
  for (let c = 0; c < columns.length; c++) {
    if (columns[c].length) anchorTypes[columns[c][0]]++;
  }
  for (let i = 0; i < pool.length; i++) {
    if (pool[i] !== null) anchorTypes[pool[i]]++;
  }
  // 首点若是覆盖牌（index > 0），也要保持原位不参与重排
  let firstMoveIsAnchor = false;
  let firstMoveAnchorType = -1;
  if (firstMove && firstMove.kind === 'col') {
    const col = firstMove.col;
    const index = firstMove.index || 0;
    if (columns[col] && index > 0 && index < columns[col].length) {
      firstMoveIsAnchor = true;
      firstMoveAnchorType = columns[col][index];
      anchorTypes[firstMoveAnchorType]++;
    }
  }

  // 暗牌池 = 配额 - 锚点已占
  const hidden = [];
  for (let t = 0; t < VEGETABLES.length; t++) {
    const need = quotas[t] - anchorTypes[t];
    for (let i = 0; i < Math.max(0, need); i++) hidden.push(t);
  }

  // 真正需要填暗牌的位置数 = 35 个暗牌位 - 首点锚点占用位
  const hiddenSlots = TOTAL_SLOTS - CONFIG.COLUMNS - CONFIG.POOL_COUNT - (firstMoveIsAnchor ? 1 : 0);
  if (hidden.length !== hiddenSlots) {
    console.warn(
      '[deck] 暗牌 ' + hidden.length + ' 张与空位 ' + hiddenSlots + ' 个不一致（anchorIsCover=' +
        firstMoveIsAnchor +
        '）',
    );
  }

  let last = null;
  for (let attempt = 1; attempt <= MAX_COMPOSE_ATTEMPTS; attempt++) {
    shuffle(hidden, random);
    let k = 0;
    const next = columns.map((column, c) => {
      if (!column.length) return [];
      const filled = [column[0]]; // 顶张锚点保持
      for (let d = 1; d < CONFIG.COLUMN_DEPTH; d++) {
        const isFirstMoveSpot =
          firstMoveIsAnchor && firstMove.col === c && d === (firstMove.index || 0);
        if (isFirstMoveSpot) {
          filled.push(column[d]); // 首点那张牌原位保持
        } else {
          filled.push(hidden[k++]);
        }
      }
      return filled;
    });

    const solved = solver.canSolve(next, pool, targetType, firstMove).solved;
    last = { columns: next, pool, quotas, attempts: attempt, solved };
    if (solved) return last;
  }

  console.warn('[deck] ' + MAX_COMPOSE_ATTEMPTS + ' 次重排仍未得到可解局，使用最后一份');
  return last;
}

module.exports = { dealPreview, composeHidden, splitCards, shuffle, countVisible, allocateQuotas };
