/**
 * Level 1 —— 经典
 * 7 列 × 6 层 + 21 池 = 63 张，槽位 7，目标 15
 * 与 M0-M3 原版参数一致，可解率约 100%
 */
module.exports = {
  id: 'level1',
  name: '经典',
  description: '挖菜菜经典关卡',

  // 牌桌结构
  columns: 7,
  columnDepth: 6,
  poolCount: 21,
  traySize: 7,

  // 玩法参数
  groupSize: 3,
  targetGoal: 15,
  targetCount: 15,
  otherCounts: [12, 12, 9, 9, 6],
};
