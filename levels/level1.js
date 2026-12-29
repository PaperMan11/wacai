/**
 * Level 1 —— 经典
 * 7 列 × 6 层 + 21 池 = 63 张，槽位 7，目标 15
 * 新素材预览：蓝莓、西红柿、红菜头、胡萝卜、玉米。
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
  typeKeys: ['blueberries', 'beetroot', 'tomato', 'carrot', 'corn'],
  previewKeys: ['blueberries', 'tomato', 'beetroot'],
  otherCounts: [12, 12, 12, 12],
};
