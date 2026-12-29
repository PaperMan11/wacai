/**
 * Level 2 —— 进阶关（与第一关统一牌区布局）
 *
 * 结构：11 种素材 / 7 列 × 15 层叠牌 + 21 张明牌 = 126 张
 * 槽位 7（经典值），目标 12 张（4 组消除即通关）
 * 非目标素材：9 种各 12 张，1 种 6 张，均可三张消除。
 *
 * 保留更深牌堆与更多素材类型；布局变更后通关率需重新评估。
 */
module.exports = {
  id: 'level2',
  name: '进阶',
  description: '7 列叠牌与三排明牌，11 种素材的进阶挑战',

  columns: 7,
  columnDepth: 15,
  poolCount: 21,
  traySize: 7,

  groupSize: 3,
  targetGoal: 12,
  targetCount: 12,
  typeKeys: ['pepper', 'carrot', 'corn', 'garlic', 'log', 'mushroom', 'bread', 'honey', 'milk', 'umbrella', 'friedEgg'],
  otherCounts: [12, 12, 12, 12, 12, 12, 12, 12, 12, 6],
};
