/**
 * 数值配置表
 * 调整难度只改这里，业务逻辑里不写死数字
 */

// 蔬菜定义：emoji 为 M1 占位美术，M2 替换为图片资源
const VEGETABLES = [
  { key: 'carrot', name: '胡萝卜', emoji: '🥕' },
  { key: 'cabbage', name: '白菜', emoji: '🥬' },
  { key: 'tomato', name: '番茄', emoji: '🍅' },
  { key: 'corn', name: '玉米', emoji: '🌽' },
  { key: 'eggplant', name: '茄子', emoji: '🍆' },
  { key: 'pumpkin', name: '南瓜', emoji: '🎃' },
];

const CONFIG = {
  // 牌桌结构
  COLUMNS: 7, // 上半区列数
  COLUMN_DEPTH: 6, // 每列叠放张数
  POOL_COUNT: 21, // 下半区公开牌数
  TRAY_SIZE: 7, // 槽位上限

  // 玩法参数
  GROUP_SIZE: 3, // 三张同类消除
  TARGET_GOAL: 15, // 通关所需目标蔬菜数量
  TARGET_COUNT: 15, // 目标蔬菜在牌池中的总张数
  OTHER_COUNTS: [12, 12, 9, 9, 6], // 其余 5 种蔬菜张数
};

// 配平自检：张数必须刚好铺满牌位，且每种蔬菜数量必须是 3 的倍数，否则必然出现无法消除的残牌
(function validateConfig() {
  const counts = [CONFIG.TARGET_COUNT].concat(CONFIG.OTHER_COUNTS);
  const total = counts.reduce((sum, n) => sum + n, 0);
  const slots = CONFIG.COLUMNS * CONFIG.COLUMN_DEPTH + CONFIG.POOL_COUNT;
  if (total !== slots) {
    console.error('[constants] 张数不配平：蔬菜合计 ' + total + '，牌位 ' + slots);
  }
  if (counts.length !== VEGETABLES.length) {
    console.error('[constants] 蔬菜种类数与数量表长度不一致');
  }
  counts.forEach((n) => {
    if (n % CONFIG.GROUP_SIZE !== 0) {
      console.error('[constants] 蔬菜数量必须是 ' + CONFIG.GROUP_SIZE + ' 的倍数，当前 ' + n);
    }
  });
})();

module.exports = { VEGETABLES, CONFIG };
