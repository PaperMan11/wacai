/**
 * 牌局状态与规则（纯逻辑，不依赖 tt）
 * columns 存蔬菜索引数组，索引 0 为顶张；pool 取走后置 null 占位；tray 存来源信息以便复活退回
 */

const { CONFIG } = require('./constants');
const { deal } = require('./deck');

/**
 * 开一局：发牌并初始化状态
 * @param {number} targetType 目标蔬菜索引
 */
function createBoard(targetType) {
  const dealt = deal(targetType);
  return {
    targetType,
    columns: dealt.columns,
    pool: dealt.pool,
    tray: [],
    progress: 0,
    revived: false,
    status: 'playing', // playing | reviving | win | lose
  };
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
 * 放入槽位：同类型聚拢，凑满 3 张立即消除
 * @returns {boolean} 是否发生消除
 */
function insertTray(board, card) {
  let at = board.tray.length;
  for (let i = 0; i < board.tray.length; i++) {
    if (board.tray[i].type === card.type) at = i + 1;
  }
  board.tray.splice(at, 0, card);

  let same = 0;
  for (let i = 0; i < board.tray.length; i++) {
    if (board.tray[i].type === card.type) same++;
  }
  if (same < CONFIG.GROUP_SIZE) return false;

  let removed = 0;
  for (let i = board.tray.length - 1; i >= 0 && removed < CONFIG.GROUP_SIZE; i--) {
    if (board.tray[i].type === card.type) {
      board.tray.splice(i, 1);
      removed++;
    }
  }
  // 只有消除目标蔬菜才累加进度，其余类型只腾槽位
  if (card.type === board.targetType) {
    board.progress = Math.min(CONFIG.TARGET_GOAL, board.progress + CONFIG.GROUP_SIZE);
  }
  return true;
}

/** 每次取牌后重算胜负：通关 → 满槽复活/失败 → 无牌可取失败 */
function settle(board) {
  if (board.status === 'win' || board.status === 'lose') return board.status;
  if (board.progress >= CONFIG.TARGET_GOAL) {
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
 * 逆序退回可恢复列内原有顺序，且不破坏场上的张数配平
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
  canTake,
  takeColumn,
  takePool,
  insertTray,
  settle,
  reviveReturn,
  hasCardsLeft,
};
