/**
 * 命中测试
 * 绘制顺序决定层级，命中必须反向查找：先判压在最上层的顶张，再判池牌
 */

const { CONFIG } = require('./constants');

function pointInRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

/**
 * 命中牌：上半区只认顶张（渲染在 depth 最大处、压在最上层），下半区认未被取走的牌
 * @returns {{kind:'col', col:number}|{kind:'pool', index:number}|null}
 */
function hitBoard(layout, board, px, py) {
  for (let c = 0; c < CONFIG.COLUMNS; c++) {
    if (!board.columns[c].length) continue;
    const rect = layout.yardCards[c * CONFIG.COLUMN_DEPTH + (CONFIG.COLUMN_DEPTH - 1)];
    if (pointInRect(px, py, rect)) return { kind: 'col', col: c };
  }
  for (let i = 0; i < layout.poolCards.length; i++) {
    if (board.pool[i] === null) continue;
    if (pointInRect(px, py, layout.poolCards[i])) return { kind: 'pool', index: i };
  }
  return null;
}

/** @returns {number} 选菜按钮下标，未命中返回 -1 */
function hitPicker(layout, px, py) {
  for (let i = 0; i < layout.pickerButtons.length; i++) {
    if (pointInRect(px, py, layout.pickerButtons[i])) return layout.pickerButtons[i].index;
  }
  return -1;
}

/**
 * 弹窗按钮命中
 * @param {boolean} single true 查整宽主按钮，false 查左右双按钮
 * @returns {number} 按钮下标，未命中返回 -1
 */
function hitModalButton(layout, px, py, single) {
  if (single) return pointInRect(px, py, layout.modal.primary) ? 0 : -1;
  for (let i = 0; i < layout.modal.buttons.length; i++) {
    if (pointInRect(px, py, layout.modal.buttons[i])) return i;
  }
  return -1;
}

module.exports = { pointInRect, hitBoard, hitPicker, hitModalButton };
