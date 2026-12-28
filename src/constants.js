/**
 * 全局常量：蔬菜定义 + 跨关卡不变的规则
 * 关卡可变参数统一在 levels/*.js 中配置
 */

const VEGETABLES = [
  { key: 'egg', name: '鸡蛋', emoji: '🥚', sprite: 0 },
  { key: 'broccoli', name: '西兰花', emoji: '🥦', sprite: 1 },
  { key: 'tomato', name: '番茄', emoji: '🍅', sprite: 2 },
  { key: 'cheese', name: '奶酪', emoji: '🧀', sprite: 3 },
  { key: 'eggplant', name: '茄子', emoji: '🍆', sprite: 4 },
  { key: 'log', name: '木头', emoji: '🪵', sprite: 5 },
  { key: 'mushroom', name: '蘑菇', emoji: '🍄', sprite: 6 },
  { key: 'peas', name: '豌豆', emoji: '🫛', sprite: 7 },
  { key: 'watermelon', name: '西瓜', emoji: '🍉', sprite: 8 },
  { key: 'blueberry', name: '蓝莓', emoji: '🫐', sprite: 9 },
  { key: 'boot', name: '雨靴', emoji: '👢', sprite: 10 },
];

/** 三张同类消除，跨关卡保持一致 */
const GROUP_SIZE = 3;

module.exports = { VEGETABLES, GROUP_SIZE };
