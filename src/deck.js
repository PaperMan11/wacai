/**
 * 发牌
 * 1. 预发牌：按目标数量 + 其余蔬菜张数随机配给，洗牌后铺满 columns × columnDepth 层 + poolCount 池
 * 2. 首点补牌：首点确定收集目标后，保持可见牌不变、只重排背面牌，
 *    保证目标蔬菜恰好 targetCount 张、其余蔬菜张数均为 groupSize 的倍数，并用求解器校验可解
 */

const { VEGETABLES, GROUP_SIZE } = require('./constants');
const solver = require('../tools/solver');

const MAX_COMPOSE_ATTEMPTS = 100; // 首点补暗牌最多重排次数

function levelTypes(cfg) {
  const keys = cfg.typeKeys || VEGETABLES.slice(0, cfg.otherCounts.length + 1).map((type) => type.key);
  return keys.map((key) => {
    const index = VEGETABLES.findIndex((type) => type.key === key);
    if (index < 0) throw new Error('[deck] Unknown card type: ' + key);
    return index;
  });
}

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

/** 洗好的类型序列切成「columns × columnDepth 层」+「poolCount 池」 */
function splitCards(types, cfg) {
  const columns = [];
  let k = 0;
  for (let c = 0; c < cfg.columns; c++) {
    const column = [];
    for (let d = 0; d < cfg.columnDepth; d++) column.push(types[k++]);
    columns.push(column);
  }
  const pool = [];
  for (let i = 0; i < cfg.poolCount; i++) pool.push(types[k++]);
  return { columns, pool };
}

/**
 * 预发牌：首点前展示的牌面
 * 此时还不知道收集目标，按数量表随机配给后直接铺开，不做可解校验
 * @param {() => number} [rand] 随机源，便于单测固定种子
 * @param {object} cfg 关卡配置
 */
function dealPreview(rand, cfg) {
  const config = cfg || require('../levels').LEVELS[0];
  const random = rand || Math.random;
  const quotas = shuffle([config.targetCount].concat(config.otherCounts), random);
  const types = [];
  const activeTypes = levelTypes(config);
  for (let t = 0; t < activeTypes.length; t++) {
    for (let i = 0; i < quotas[t]; i++) types.push(activeTypes[t]);
  }
  shuffle(types, random);
  // Reserve visible pool positions for requested preview assets, preserving counts.
  (config.previewKeys || []).forEach((key, index) => {
    const type = VEGETABLES.findIndex((item) => item.key === key);
    const destination = config.columns * config.columnDepth + index;
    const source = types.indexOf(type);
    if (source < 0 || index >= config.poolCount) return;
    [types[source], types[destination]] = [types[destination], types[source]];
  });
  return splitCards(types, config);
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
 * 目标蔬菜固定 targetCount 张；其余每种不少于已可见张数且必须是 groupSize 的倍数，余量按可见张数从多到少摊分
 * @returns {number[]} 每种蔬菜的总张数，合计恒为 columns*columnDepth+poolCount
 */
function allocateQuotas(visible, targetType, cfg) {
  const gSize = cfg.groupSize || GROUP_SIZE;
  const quotas = new Array(VEGETABLES.length).fill(0);
  quotas[targetType] = cfg.targetCount;

  const others = [];
  let used = cfg.targetCount;
  for (const t of levelTypes(cfg)) {
    if (t === targetType) continue;
    others.push(t);
    quotas[t] = Math.max(gSize, Math.ceil(visible[t] / gSize) * gSize);
    used += quotas[t];
  }

  const slots = cfg.columns * cfg.columnDepth + cfg.poolCount;
  let leftover = slots - used;
  if (leftover < 0) {
    console.warn('[deck] 可见牌过多，无法凑出合法配额');
    return quotas;
  }

  const order = others.slice().sort((a, b) => visible[b] - visible[a]);
  let i = 0;
  while (leftover >= gSize) {
    quotas[order[i % order.length]] += gSize;
    leftover -= gSize;
    i++;
  }
  return quotas;
}

/**
 * 首点补牌：可见牌原样保留，只把背面牌按配额重排
 * 锚点 = 每列顶张 + 池牌 + 首点那张牌（若是覆盖牌）
 * @param {number[][]} columns 当前 columns 列，索引 0 为顶张（可见）
 * @param {(number|null)[]} pool 当前 poolCount 张池牌（全部可见）
 * @param {number} targetType 首点确定的收集目标
 * @param {{kind:'col', col:number, index?:number}|{kind:'pool', index:number}} firstMove 首点取牌，参与可解校验
 * @param {() => number} [rand] 随机源
 * @param {object} cfg 关卡配置
 * @returns {{columns:number[][], pool:number[], quotas:number[], attempts:number, solved:boolean}}
 */
function composeHidden(columns, pool, targetType, firstMove, rand, cfg) {
  const config = cfg || require('../levels').LEVELS[0];
  const random = rand || Math.random;
  const visible = countVisible(columns, pool);
  const quotas = allocateQuotas(visible, targetType, config);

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
  if (firstMove && firstMove.kind === 'col') {
    const col = firstMove.col;
    const index = firstMove.index || 0;
    if (columns[col] && index > 0 && index < columns[col].length) {
      firstMoveIsAnchor = true;
      anchorTypes[columns[col][index]]++;
    }
  }

  // 暗牌池 = 配额 - 锚点已占
  const hidden = [];
  for (let t = 0; t < VEGETABLES.length; t++) {
    const need = quotas[t] - anchorTypes[t];
    for (let i = 0; i < Math.max(0, need); i++) hidden.push(t);
  }

  // 真正需要填暗牌的位置数 = columnDepth-1 的层 * 有顶张的列 + (firstMove 占一位)
  const hiddenSlots = (config.columnDepth - 1) * config.columns - (firstMoveIsAnchor ? 1 : 0);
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
      for (let d = 1; d < config.columnDepth; d++) {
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

    const solved = solver.canSolve(next, pool, targetType, firstMove, config).solved;
    last = { columns: next, pool, quotas, attempts: attempt, solved };
    if (solved) return last;
  }

  console.warn('[deck] ' + MAX_COMPOSE_ATTEMPTS + ' 次重排仍未得到可解局，使用最后一份');
  return last;
}

module.exports = { dealPreview, composeHidden, splitCards, shuffle, countVisible, allocateQuotas };
