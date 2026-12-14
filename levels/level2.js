/**
 * Level 2 —— BOSS 关（5% 真人通关率）
 * 所有 level 2+ 统一此配置，通关后所有后续关卡难度相同
 *
 * 结构：7 列 × 9 层叠牌 + 0 池牌 → 完全靠盲抽，池牌量 0
 * 槽位 4（经典是 7）→ 容错极低，凑消节奏被压缩到极限
 * 目标 21 / 63 张，其余 5 种各 [15,12,9,3,3]
 *
 * 算法可解率：100%（sim.js 500 局 0 重排 0 失败）——不是假关
 * 真人通关率：4-5.5%（sim_human 500 局 × 多犯错率，稳定落在这个区间）
 * 分水岭：槽位 4 是临界值，槽 5 时真人通关率跳到 40%+
 *
 * 后续关卡（level3+）保持相同难度，但可以换 otherCounts 变体让玩家有新鲜感：
 *   变体 A：otherCounts=[15,12,9,3,3] → 目标外种类相对均衡
 *   变体 B：otherCounts=[15,9,6,6,3] → 更不对称
 *   变体 C：otherCounts=[15,12,6,3,3] → 稀有牌更少（3 张）
 * 当前 level2 用变体 A
 */
module.exports = {
  id: 'level2',
  name: '进阶',
  description: '槽位极紧、完全盲抽，通关率仅 5% 的 BOSS 关',

  columns: 7,
  columnDepth: 9,
  poolCount: 0,
  traySize: 4,

  groupSize: 3,
  targetGoal: 21,
  targetCount: 21,
  otherCounts: [15, 12, 9, 3, 3],
};
