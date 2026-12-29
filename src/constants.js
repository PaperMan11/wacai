/**
 * 全局常量：蔬菜定义 + 跨关卡不变的规则
 * 关卡可变参数统一在 levels/*.js 中配置
 */

const VEGETABLES = [
  { key: 'pepper', name: '青椒', emoji: '🫑', sprite: 0 },
  { key: 'carrot', name: '胡萝卜', emoji: '🥕', sprite: 1 },
  { key: 'corn', name: '玉米', emoji: '🌽', sprite: 2 },
  { key: 'garlic', name: '大蒜', emoji: '🧄', sprite: 3 },
  { key: 'log', name: '木头', emoji: '🪵', sprite: 4 },
  { key: 'mushroom', name: '蘑菇', emoji: '🍄', sprite: 5 },
  { key: 'bread', name: '面包', emoji: '🍞', sprite: 6 },
  { key: 'honey', name: '蜂蜜', emoji: '🍯', sprite: 7 },
  { key: 'milk', name: '牛奶', emoji: '🥛', sprite: 8 },
  { key: 'umbrella', name: '雨伞', emoji: '☂️', sprite: 9 },
  { key: 'friedEgg', name: '煎蛋', emoji: '🍳', sprite: 10 },
  { key: 'blueberries', name: '蓝莓', emoji: '🫐', image: 'assets/cards/item-icons.png', imageSize: [1536, 1024], bounds: [450, 740, 252, 240] },
  { key: 'beetroot', name: '红菜头', emoji: '🫜', image: 'assets/cards/generated/beetroot.png', bounds: [174, 32, 899, 1189] },
  { key: 'tomato', name: '西红柿', emoji: '🍅', image: 'assets/cards/item-icons.png', imageSize: [1536, 1024], bounds: [830, 74, 252, 248] },
];

/** 三张同类消除，跨关卡保持一致 */
const GROUP_SIZE = 3;

module.exports = { VEGETABLES, GROUP_SIZE };
