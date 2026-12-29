/**
 * 本地存档：对局统计与每日挑战状态
 * 小游戏用 tt 同步存储；Node 校验环境没有 tt 时退化为进程内内存
 */

const KEY = 'wacai.save.v1';

const DEFAULT_SAVE = {
  version: 1,
  audio: { music: true, hit: true },
  stats: { plays: 0, wins: 0, bestCollected: 0 },
  daily: { date: '', won: false, collected: -1 }, // collected < 0 表示当天还没挑战
  sidebar: { date: '', claimed: false },         // 侧边栏复访奖励，每日一次
};

let cache = null;

function hasStorage() {
  return typeof tt !== 'undefined' && typeof tt.getStorageSync === 'function';
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function normalize(raw) {
  const save = clone(DEFAULT_SAVE);
  if (!raw || typeof raw !== 'object') return save;
  if (raw.audio && typeof raw.audio === 'object') {
    save.audio.music = raw.audio.music !== false;
    save.audio.hit = raw.audio.hit !== false;
  }

  if (raw.stats && typeof raw.stats === 'object') {
    save.stats.plays = Number(raw.stats.plays) || 0;
    save.stats.wins = Number(raw.stats.wins) || 0;
    save.stats.bestCollected = Number(raw.stats.bestCollected) || 0;
  }
  if (raw.daily && typeof raw.daily === 'object') {
    save.daily.date = typeof raw.daily.date === 'string' ? raw.daily.date : '';
    save.daily.won = raw.daily.won === true;
    save.daily.collected = Number.isFinite(raw.daily.collected) ? raw.daily.collected : -1;
  }
  if (raw.sidebar && typeof raw.sidebar === 'object') {
    save.sidebar.date = typeof raw.sidebar.date === 'string' ? raw.sidebar.date : '';
    save.sidebar.claimed = raw.sidebar.claimed === true;
  }
  return save;
}

/** 读存档（首次读盘后走内存缓存） */
function load() {
  if (cache) return cache;

  let raw = null;
  if (hasStorage()) {
    try {
      const stored = tt.getStorageSync(KEY);
      raw = typeof stored === 'string' && stored ? JSON.parse(stored) : stored;
    } catch (e) {
      console.warn('[storage] 读取存档失败', e);
    }
  }
  cache = normalize(raw);
  return cache;
}

function saveNow(save) {
  cache = save;
  if (!hasStorage()) return false;
  try {
    tt.setStorageSync(KEY, JSON.stringify(save));
    return true;
  } catch (e) {
    console.warn('[storage] 写入存档失败', e);
    return false;
  }
}

/** 记录一局结果（经典与每日都计入统计） */
function recordResult(save, result) {
  save.stats.plays += 1;
  if (result.won) save.stats.wins += 1;
  if (result.collected > save.stats.bestCollected) save.stats.bestCollected = result.collected;
  saveNow(save);
}

/** 当日挑战记录，未挑战返回 null */
function dailyFor(save, dateStr) {
  if (save.daily.date === dateStr && save.daily.collected >= 0) return save.daily;
  return null;
}

/** 写入当日挑战成绩（每天只记一次） */
function setDaily(save, dateStr, won, collected) {
  save.daily = { date: dateStr, won, collected };
  saveNow(save);
}

/** 当日侧边栏奖励状态，未领取返回 null */
function sidebarFor(save, dateStr) {
  if (save.sidebar.date === dateStr && save.sidebar.claimed) return save.sidebar;
  return null;
}

/** 标记当日侧边栏奖励已领取（每天只记一次） */
function setSidebarClaimed(save, dateStr) {
  save.sidebar = { date: dateStr, claimed: true };
  saveNow(save);
}

/** 仅用于测试：清掉内存缓存 */
function resetCache() {
  cache = null;
}

module.exports = { load, saveNow, recordResult, dailyFor, setDaily, sidebarFor, setSidebarClaimed, resetCache, KEY };
