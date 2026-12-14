/**
 * 全局常量：蔬菜定义 + 跨关卡不变的规则
 * 关卡可变参数统一在 levels/*.js 中配置
 */

const VEGETABLES = [
  { key: 'carrot', name: '胡萝卜', emoji: '🥕' },
  { key: 'cabbage', name: '白菜', emoji: '🥬' },
  { key: 'tomato', name: '番茄', emoji: '🍅' },
  { key: 'corn', name: '玉米', emoji: '🌽' },
  { key: 'eggplant', name: '茄子', emoji: '🍆' },
  { key: 'pumpkin', name: '南瓜', emoji: '🎃' },
  { key: 'mushroom', name: '蘑菇', emoji: '🍄' },
  { key: 'pepper', name: '辣椒', emoji: '🌶️' },
  { key: 'garlic', name: '大蒜', emoji: '🧄' },
  { key: 'potato', name: '土豆', emoji: '🥔' },
  { key: 'cucumber', name: '黄瓜', emoji: '🥒' },
];

/** 三张同类消除，跨关卡保持一致 */
const GROUP_SIZE = 3;

module.exports = { VEGETABLES, GROUP_SIZE };
