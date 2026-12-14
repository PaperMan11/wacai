/**
 * 激励视频广告封装
 * 抖音小游戏 API：tt.createRewardedVideoAd({ adUnitId })
 * 环境兼容：
 *   - 真 tt：返回 tt 原生对象，带 load()/show()/onError/onLoad/onClose
 *   - Node（sim.js / 语法检查）：返回 stub，show() 直接 resolve，避免 require 报错
 * 上层统一调用 show().then(() => 看完).catch(reason)，reason 枚举：
 *   'notReady'   广告尚未加载完成
 *   'closed'     用户中途关闭视频
 *   'errored'    广告加载 / 展示出错
 */

// TODO 接入开放平台后替换真实广告位 ID（流量主 → 激励视频 → 复制 adUnitId）
const AD_UNIT_ID = 'REWARDED_AD_UNIT_ID_PLACEHOLDER';

const isNode = typeof tt === 'undefined';

function createRewardedAd() {
  if (isNode) {
    // Node 端 stub：不阻塞 sim / 语法检查
    const stub = {
      load: function () { return Promise.resolve(); },
      show: function () { return Promise.resolve(); },
      destroy: function () {},
      onError: function () {},
      onLoad: function () {},
      onClose: function () {},
    };
    stub._stub = true;
    return stub;
  }

  // 真 tt 环境：try/catch 兜底，createRewardedVideoAd 在 SDK 未初始化时会抛
  let ad;
  try {
    ad = tt.createRewardedVideoAd({ adUnitId: AD_UNIT_ID });
  } catch (err) {
    console.warn('[ad] createRewardedVideoAd 创建失败：', err && err.errMsg);
    // 返回与 stub 同接口的降级对象，show 永远 reject 'errored'
    const broken = {
      load: function () { return Promise.reject(new Error('create failed')); },
      show: function () { return Promise.reject('errored'); },
      destroy: function () {},
      onError: function () {},
      onLoad: function () {},
      onClose: function () {},
      _broken: true,
    };
    return broken;
  }

  // 内部状态
  let ready = false;
  let loading = false;
  let pendingClose = null; // show() 返回的 Promise 外部 resolve/reject
  const queue = []; // 并发调用 show() 时排队，激励视频同一时间只允许一个实例

  ad.onLoad && ad.onLoad(function () {
    ready = true;
    loading = false;
  });

  ad.onError && ad.onError(function (err) {
    ready = false;
    loading = false;
    console.warn('[ad] 激励视频错误：', err && err.errMsg);
    // 还有未完成的 show Promise → reject
    if (pendingClose) {
      pendingClose.reject('errored');
      pendingClose = null;
    }
    // 清空队列
    while (queue.length) {
      const p = queue.shift();
      p.reject('errored');
    }
  });

  ad.onClose && ad.onClose(function (res) {
    // res.isEnded === true 表示用户完整看完，false 表示中途关闭
    if (pendingClose) {
      if (res && res.isEnded) pendingClose.resolve();
      else pendingClose.reject('closed');
      pendingClose = null;
    }
    // 预加载下一次，避免用户刚看完下一个 show() 就 notReady
    ad.load && ad.load().catch(function () { /* 静默 */ });
    // 队列中下一个 show
    if (queue.length) {
      const next = queue.shift();
      _doShow(next);
    }
  });

  // 首次预加载
  if (ad.load) {
    loading = true;
    ad.load().then(function () { ready = true; loading = false; }).catch(function () { loading = false; });
  }

  function _doShow(pr) {
    if (ready) {
      pendingClose = pr;
      ad.show().catch(function () {
        // tt.show 也可能 reject（极少数情况）
        ready = false;
        pendingClose = null;
        pr.reject('errored');
      });
      return;
    }
    // 还没 ready，先 load 一下再 show（load 已在内部处理 loading 状态）
    if (!loading && ad.load) {
      loading = true;
      ad.load().then(function () {
        ready = true;
        loading = false;
        if (pendingClose === pr) _doShow(pr);
      }).catch(function () {
        loading = false;
        pr.reject('notReady');
      });
    } else {
      pr.reject('notReady');
    }
  }

  const wrapper = {
    /** 立即尝试展示。返回 Promise：resolve 表示看完了；reject 表示没看完 / 未加载 / 出错 */
    show: function () {
      return new Promise(function (resolve, reject) {
        const pr = { resolve: resolve, reject: reject };
        if (pendingClose || queue.length) {
          // 已经有人在看了，拒绝并发
          reject('notReady');
          return;
        }
        _doShow(pr);
      });
    },
    /** 手动预加载（一般不需要，构造函数已自动调用一次） */
    preload: function () {
      if (!ready && !loading && ad.load) {
        loading = true;
        ad.load().then(function () { ready = true; loading = false; }).catch(function () { loading = false; });
      }
    },
    /** 当前是否已就绪（调试用） */
    isReady: function () { return ready; },
    /** 底层对象（如需额外事件监听，外部可直接调 ad.on*） */
    raw: ad,
  };

  return wrapper;
}

module.exports = { createRewardedAd, AD_UNIT_ID };
