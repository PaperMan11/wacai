/**
 * 牌局状态与规则（纯逻辑，不依赖 tt）
 * columns 存蔬菜索引数组，索引 0 为顶张；pool 取走后置 null 占位
 * 目标蔬菜由首次点击决定，点击后直接进入收集区、不占槽位；其余蔬菜进槽位，三张同类消除
 */

const { CONFIG } = require('./constants');
const { dealPreview, composeHidden } = require('./deck');

/**
 * 开一局：先发一副看不到目标的牌，收集目标等首点确定
 * @param {() => number} [rand] 随机源
 */
function createBoard(rand) {
  const dealt = dealPreview(rand);
  return {
    targetType: -1, // -1 表示尚未确定收集目标
    columns: dealt.columns,
    pool: dealt.pool,
    tray: [],
    collected: 0,
    revived: false,
    status: 'playing', // playing | reviving | win | lose
  };
}

/**
 * 首点确定收集目标：按可见牌重排背面牌，保证目标蔬菜 15 张且整局可解
 * @param {number} type 首点蔬菜索引
 * @param {{kind:'col', col:number}|{kind:'pool', index:number}} firstMove 首点取牌
 */
function setTarget(board, type, firstMove) {
  if (board.targetType >= 0) return board.targetType;
  const composed = composeHidden(board.columns, board.pool, type, firstMove);
  board.columns = composed.columns;
  board.pool = composed.pool;
  board.targetType = type;
  return type;
}

function hasCardsLeft(board) {
  for (let c = 0; c < board.columns.length; c++) {
    if (board.columns[c].length) return true;
  }
  for (let i = 0; i < board.pool.length; i++) {
    if (board.pool[i] !== null) return true;
  }
  return false;
}

/** 当前是否允许再取牌：仅对局中且槽位未满 */
function canTake(board) {
  return board.status === 'playing' && board.tray.length < CONFIG.TRAY_SIZE;
}

/** 取某列顶张，返回来源信息；无牌可取时返回 null */
function takeColumn(board, col) {
  if (!canTake(board)) return null;
  const column = board.columns[col];
  if (!column || !column.length) return null;
  return { type: column.shift(), zone: 0, col, poolIndex: -1 };
}

/** 取池中某张，原位留 null 占位；已被取走时返回 null */
function takePool(board, index) {
  if (!canTake(board)) return null;
  if (board.pool[index] === null || board.pool[index] === undefined) return null;
  const type = board.pool[index];
  board.pool[index] = null;
  return { type, zone: 1, col: -1, poolIndex: index };
}

/**
 * 放入槽位：同类型聚拢
 * 凑满 3 张时先不移除，返回待消除的槽位下标，由动画播完再调用 clearTray
 * @returns {{at:number, clearIndices:number[]}} at 为插入位置（槽位下标）
 */
function insertTray(board, card) {
  let at = board.tray.length;
  for (let i = 0; i < board.tray.length; i++) {
    if (board.tray[i].type === card.type) at = i + 1;
  }
  board.tray.splice(at, 0, card);

  const clearIndices = [];
  for (let i = board.tray.length - 1; i >= 0 && clearIndices.length < CONFIG.GROUP_SIZE; i--) {
    if (board.tray[i].type === card.type) clearIndices.unshift(i);
  }
  return {
    at,
    clearIndices: clearIndices.length === CONFIG.GROUP_SIZE ? clearIndices : [],
  };
}

/** 移除已凑成三张的槽位牌，倒序删避免下标错位 */
function clearTray(board, indices) {
  const sorted = indices.slice().sort((a, b) => b - a);
  for (let i = 0; i < sorted.length; i++) board.tray.splice(sorted[i], 1);
}

/** 预览落点：目标蔬菜落收集区，其余按同类型聚拢规则算槽位下标 */
function previewSlot(board, card) {
  if (card.type === board.targetType) return { zone: 'collect', index: board.collected };
  let at = board.tray.length;
  for (let i = 0; i < board.tray.length; i++) {
    if (board.tray[i].type === card.type) at = i + 1;
  }
  return { zone: 'tray', index: at };
}

/**
 * 取到的牌入账：目标蔬菜直接进收集区，其余进槽位
 * @returns {{zone:'collect'|'tray', index:number, clearIndices?:number[]}}
 */
function placeCard(board, card) {
  if (card.type === board.targetType) {
    board.collected += 1;
    return { zone: 'collect', index: board.collected - 1 };
  }
  const inserted = insertTray(board, card);
  return { zone: 'tray', index: inserted.at, clearIndices: inserted.clearIndices };
}

/** 每次取牌后重算胜负：收集满 → 满槽复活/失败 → 无牌可取失败 */
function settle(board) {
  if (board.status === 'win' || board.status === 'lose') return board.status;
  if (board.collected >= CONFIG.TARGET_GOAL) {
    board.status = 'win';
  } else if (board.tray.length >= CONFIG.TRAY_SIZE) {
    board.status = board.revived ? 'lose' : 'reviving';
  } else if (!hasCardsLeft(board)) {
    board.status = 'lose';
  } else {
    board.status = 'playing';
  }
  return board.status;
}

/**
 * 复活：槽位中的牌按原路退回，而不是清空
 * 逆序退回可恢复列内原有顺序，且不破坏场上的张数配平；已收集的目标牌不退
 */
function reviveReturn(board) {
  if (board.status !== 'reviving') return false;
  while (board.tray.length) {
    const card = board.tray.pop();
    if (card.zone === 0) {
      board.columns[card.col].unshift(card.type);
    } else {
      board.pool[card.poolIndex] = card.type;
    }
  }
  board.revived = true;
  board.status = 'playing';
  return true;
}

module.exports = {
  createBoard,
  setTarget,
  canTake,
  takeColumn,
  takePool,
  insertTray,
  clearTray,
  previewSlot,
  placeCard,
  settle,
  reviveReturn,
  hasCardsLeft,
};
