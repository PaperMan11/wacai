/**
 * 命中测试
 * 绘制顺序决定层级，命中必须反向查找：先判压在最上层的顶张，再判池牌
 */

function pointInRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

/**
 * 命中牌：列内任意一张都可抽取，按绘制顺序反向查找
 * 索引 0 是压在最上层的顶张（整张可点），其余牌被下层压住，只有顶部露出的边带可点
 * @returns {{kind:'col', col:number, index:number}|{kind:'pool', index:number}|null}
 */
function hitBoard(layout, board, px, py) {
  const cfg = layout.config;
  for (let c = 0; c < cfg.columns; c++) {
    const column = board.columns[c];
    for (let i = 0; i < column.length; i++) {
      const rect = layout.yardCards[c * cfg.columnDepth + (cfg.columnDepth - 1 - i)];
      if (pointInRect(px, py, rect)) return { kind: 'col', col: c, index: i };
    }
  }
  for (let i = 0; i < layout.poolCards.length; i++) {
    if (board.pool[i] === null) continue;
    if (pointInRect(px, py, layout.poolCards[i])) return { kind: 'pool', index: i };
  }
  return null;
}

/** 每日挑战按钮命中 */
function hitDaily(layout, px, py) {
  return pointInRect(px, py, layout.hud.daily);
}

/** 侧边栏复访奖励按钮命中 */
function hitSidebar(layout, px, py) {
  return pointInRect(px, py, layout.hud.sidebar);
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

module.exports = { pointInRect, hitBoard, hitDaily, hitSidebar, hitModalButton };
