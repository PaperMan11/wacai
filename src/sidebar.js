/**
 * 侧边栏复访能力（抖音小游戏「必接」）
 * 抖音、抖极速支持，其他宿主可暂缓；Node 端自动降级，不阻塞 sim / 语法检查
 *
 * 核心 API：
 *   tt.checkScene({ scene: 'sidebar' })              → { isExist: true/false } 宿主是否支持
 *   tt.navigateToScene({ scene: 'sidebar' })          → 自动跳转抖音首页侧边栏
 *   tt.onShow(op => { launch_from, location, scene }) → 监听启动来源
 *
 * 判断是否从侧边栏启动：
 *   op.launch_from === 'homepage' && op.location === 'sidebar_card'
 *   op.scene === '021036'（抖音侧边栏）或 '021012'（抖音生活动态玩游）或 '101036'（抖极速）
 */

const isNode = typeof tt === 'undefined';

/** 最新一次启动来源（game.js 最顶部调用 tt.onShow 持续更新） */
let lastOp = null;

/** 宿主是否支持侧边栏（checkScene 异步探测后写入） */
let supported = false;
let checked = false;

/** game.js 最顶部同步调用一次，启动监听 + 探测宿主支持。必须早于其他逻辑 */
function init() {
  if (isNode) {
    supported = false;
    checked = true;
    return;
  }

  // 1. 同步监听 tt.onShow（必须在 game.js 运行时机，否则收不到回调）
  try {
    tt.onShow && tt.onShow(function (op) {
      lastOp = op || null;
      if (op) console.log('[sidebar] onShow', JSON.stringify(op));
    });
  } catch (e) {
    console.warn('[sidebar] onShow 注册失败', e && e.errMsg);
  }

  // 2. 探测宿主支持（异步）
  try {
    if (tt.checkScene) {
      tt.checkScene({
        scene: 'sidebar',
        success: function (res) {
          supported = !!res && res.isExist === true;
          checked = true;
          console.log('[sidebar] checkScene success isExist=' + supported);
        },
        fail: function (err) {
          supported = false;
          checked = true;
          console.warn('[sidebar] checkScene fail', err && err.errMsg);
        },
      });
    } else {
      supported = false;
      checked = true;
    }
  } catch (e) {
    supported = false;
    checked = true;
    console.warn('[sidebar] checkScene 调用抛错', e && e.errMsg);
  }
}

/** 当前宿主是否支持侧边栏跳转（checkScene 成功返回 isExist=true 才为 true） */
function isSupported() { return supported; }

/** checkScene 是否已返回（异步探测还没回时为 false） */
function isChecked() { return checked; }

/** 最新一次 onShow 返回的启动来源（可能为 null） */
function getLastOp() { return lastOp; }

/**
 * 判断最新一次启动是否来自侧边栏
 *   op.launch_from === 'homepage' && op.location === 'sidebar_card'
 *   或 op.scene 在三个侧边栏场景值里
 */
function isFromSidebar(op) {
  const target = op || lastOp;
  if (!target) return false;
  if (target.launch_from === 'homepage' && target.location === 'sidebar_card') return true;
  const scene = String(target.scene || '');
  return scene === '021036' || scene === '021012' || scene === '101036';
}

/**
 * 自动跳转抖音首页侧边栏（平台强烈建议接入）
 * iOS 横屏游戏抖音 < 27.9.0 时无效，需保留按钮 + 文案引导用户主动操作
 * Node 端降级：直接 reject('stub')
 */
function navigate() {
  if (isNode) return Promise.reject('stub');
  if (!supported) return Promise.reject('unsupported');
  return new Promise(function (resolve, reject) {
    try {
      tt.navigateToScene({
        scene: 'sidebar',
        success: resolve,
        fail: function (err) { reject(err && err.errMsg); },
      });
    } catch (e) {
      reject(e && e.errMsg);
    }
  });
}

module.exports = {
  init,
  isSupported,
  isChecked,
  getLastOp,
  isFromSidebar,
  navigate,
};
