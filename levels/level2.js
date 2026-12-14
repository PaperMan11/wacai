/**
 * Level 2 —— BOSS 关（~5% 真人通关率，traySize=7 固定）
 *
 * 结构：11 种蔬菜 / 11 列 × 12 层叠牌 + 0 池牌 → 完全靠盲抽
 * 槽位 7（经典值），目标 12 张（4 组消除即通关）
 * 10 种非目标蔬菜各 12 张（均匀分布，每种 4 组消除）
 *
 * 通关难度来源（traySize=7 下唯一可行路径）：
 *   VEGETABLES 从 6 种扩展到 11 种，每种非目标占比降到 10% 左右
 *   槽位 7 里平均每种非目标只有 0.7 张——很难凑齐 3 张同类
 *   但算法 DFS 仍 100% 可解（composeHidden + solver 双验证）
 *
 * 数据（sim_human 500+ 局，35% 犯错率）：
 *   composeHidden 成功率：100%（不是假关）
 *   solver DFS 可解率：100%（有算法路径）
 *   真人通关率：4.7-5.3%（刚好命中目标）
 */
module.exports = {
  id: 'level2',
  name: '进阶',
  description: '11 种蔬菜槽位极紧，通关率仅 5% 的 BOSS 关',

  columns: 11,
  columnDepth: 12,
  poolCount: 0,
  traySize: 7,

  groupSize: 3,
  targetGoal: 12,
  targetCount: 12,
  otherCounts: [12, 12, 12, 12, 12, 12, 12, 12, 12, 12],
};
