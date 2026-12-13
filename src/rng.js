/**
 * 可复现随机数：每日挑战按日期派生种子
 * 同一日期 + 同一次首点 = 同一副牌，便于复现与后续服务端校验
 */

/** FNV-1a 32 位字符串哈希，把日期转成种子 */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32：返回 [0,1) 的确定性随机序列 */
function createRng(seed) {
  let s = seed >>> 0;
  return function rand() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 本地日期字符串 YYYY-MM-DD */
function dateKey(date) {
  const d = date || new Date();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  return d.getFullYear() + '-' + (month < 10 ? '0' + month : month) + '-' + (day < 10 ? '0' + day : day);
}

/** 日期种子：同一天恒定 */
function seedFromDate(dateStr) {
  return hashString('wacai:' + dateStr);
}

module.exports = { createRng, hashString, dateKey, seedFromDate };
