/**
 * 关卡注册表
 * 每关一个配置对象，业务层从这里取关卡参数，避免在 src/ 下散落硬编码
 */

const VEGETABLES = require('../src/constants').VEGETABLES;

const LEVELS = [
  require('./level1'),
  require('./level2'),
];

/** 关卡配置配平自检：张数配平 + 每种蔬菜数量是 groupSize 倍数 */
(function validate() {
  for (let i = 0; i < LEVELS.length; i++) {
    const lv = LEVELS[i];
    const counts = [lv.targetCount].concat(lv.otherCounts);
    const total = counts.reduce((s, n) => s + n, 0);
    const slots = lv.columns * lv.columnDepth + lv.poolCount;
    if (total !== slots) {
      console.error('[levels] ' + lv.id + ' 张数不配平：合计 ' + total + '，牌位 ' + slots);
    }
    if (counts.length !== VEGETABLES.length) {
      console.error('[levels] ' + lv.id + ' 蔬菜种类数与数量表不一致');
    }
    for (let j = 0; j < counts.length; j++) {
      if (counts[j] % lv.groupSize !== 0) {
        console.error(
          '[levels] ' + lv.id + ' 蔬菜数量必须是 ' + lv.groupSize + ' 的倍数，第 ' + j + ' 种当前 ' + counts[j],
        );
      }
    }
  }
})();

function getLevel(id) {
  for (let i = 0; i < LEVELS.length; i++) {
    if (LEVELS[i].id === id) return LEVELS[i];
  }
  return LEVELS[0];
}

function findIndex(id) {
  for (let i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === id) return i;
  return 0;
}

function nextLevel(id) {
  const i = findIndex(id);
  return LEVELS[(i + 1) % LEVELS.length];
}

module.exports = { LEVELS, getLevel, findIndex, nextLevel };
