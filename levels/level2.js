/**
 * Level 2 —— 进阶
 * 7 列 × 7 层 + 14 池 = 63 张，覆盖更深盲抽更难
 * 槽位 6（凑 3 消的余地更紧），目标 18
 * 其余蔬菜含一种仅 3 张，增加稀有牌凑消难度
 */
module.exports = {
  id: 'level2',
  name: '进阶',
  description: '覆盖更深、槽位更紧，考验凑消节奏',

  // 牌桌结构
  columns: 7,
  columnDepth: 7,
  poolCount: 14,
  traySize: 6,

  // 玩法参数
  groupSize: 3,
  targetGoal: 18,
  targetCount: 18,
  otherCounts: [15, 12, 9, 6, 3],
};
