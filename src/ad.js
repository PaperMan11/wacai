/**
 * 激励视频广告封装（多场景）
 * 抖音小游戏 API：tt.createRewardedVideoAd({ adUnitId })
 *
 * 设计：不同功能点位（复活、每日双倍、解锁关卡、道具等）各自一个场景 key + 独立 adUnitId。
 *      每个场景一个独立实例、独立降级状态；全局互斥——同时只能有一个激励视频在播。
 *
 * 环境兼容：
 *   - 真 tt：用 createRewardedVideoAd 创建真实实例，自动 load() 预加载
 *   - Node（sim / 语法检查）：全部场景返回 stub，show() 直接 resolve，不阻塞
 *
 * 上层调用：
 *   const ad = require('./src/ad');
 *   ad.show('revive').then(() => {}).catch(reason => {});
 *   reason 枚举：
 *     'notReady'   广告尚未加载完成
 *     'closed'     用户中途关闭视频
 *     'errored'    广告加载 / 展示出错
 *     'unknown'    未注册的场景 key
 *     'busy'       已有其他场景的广告在播放（全局互斥）
 */

const isNode = typeof tt === 'undefined';

// ============================================================================
// 场景注册表：key = 功能点位（全小写 / 短横线命名），value = adUnitId 或占位符
// 开放平台拿到真实 adUnitId 后直接替换占位符即可，代码逻辑零改动
// ============================================================================
const SCENE_AD_IDS = {
  revive: 'REWARDED_AD_UNIT_ID_PLACEHOLDER',   // 复活看广告（当前唯一在用的场景）
  // 未来预留场景（adUnitId 占位，后续开放平台创建后替换）：
  // 'daily-double': 'REWARDED_AD_UNIT_ID_PLACEHOLDER',   // 每日挑战双倍奖励
  // 'unlock-level': 'REWARDED_AD_UNIT_ID_PLACEHOLDER',   // 解锁隐藏关卡
  // 'bonus-coins':  'REWARDED_AD_UNIT_ID_PLACEHOLDER',   // 领金币
  // 'skip-ad':      'REWARDED_AD_UNIT_ID_PLACEHOLDER',   // 跳过某个关卡惩罚
};

// ============================================================================
// 单场景实例工厂：内部返回 wrapper，show() 返回 Promise，reason 枚举见上文
// ============================================================================
function _createSceneWrapper(scene, adUnitId) {
  if (isNode) {
    // Node 端 stub：不阻塞 sim / 语法检查
    const stub = {
      _stub: true,
      _scene: scene,
      _adUnitId: adUnitId,
      load: function () { return Promise.resolve(); },
      show: function () { return Promise.resolve(); },
      destroy: function () {},
      onError: function () {},
      onLoad: function () {},
      onClose: function () {},
    };
    return stub;
  }

  // 真 tt 环境：try/catch 兜底，SDK 未初始化时 createRewardedVideoAd 会抛
  let ad;
  try {
    ad = tt.createRewardedVideoAd({ adUnitId: adUnitId });
  } catch (err) {
    console.warn('[ad] [' + scene + '] createRewardedVideoAd 创建失败：', err && err.errMsg);
    const broken = {
      _broken: true,
      _scene: scene,
      _adUnitId: adUnitId,
      load: function () { return Promise.reject(new Error('create failed')); },
      show: function () { return Promise.reject('errored'); },
      destroy: function () {},
      onError: function () {},
      onLoad: function () {},
      onClose: function () {},
    };
    return broken;
  }

  let ready = false;
  let loading = false;
  let pendingClose = null;

  ad.onLoad && ad.onLoad(function () {
    ready = true;
    loading = false;
    console.log('[ad] [' + scene + '] 加载完成，已就绪');
  });

  ad.onError && ad.onError(function (err) {
    ready = false;
    loading = false;
    console.warn('[ad] [' + scene + '] 错误：', err && err.errMsg);
    if (pendingClose) {
      pendingClose.reject('errored');
      pendingClose = null;
    }
  });

  ad.onClose && ad.onClose(function (res) {
    console.log('[ad] [' + scene + '] onClose isEnded=' + (res && res.isEnded));
    if (pendingClose) {
      if (res && res.isEnded) {
        console.log('[ad] [' + scene + '] resolve（用户完整看完）');
        pendingClose.resolve();
      } else {
        console.log('[ad] [' + scene + '] reject("closed")（用户中途关闭）');
        pendingClose.reject('closed');
      }
      pendingClose = null;
    }
    // 自动预加载下一次
    ad.load && ad.load().catch(function () { /* 静默 */ });
  });

  // 首次预加载
  if (ad.load) {
    loading = true;
    ad.load().then(function () { ready = true; loading = false; }).catch(function () { loading = false; });
  }

  function _doShow(pr) {
    if (ready) {
      console.log('[ad] [' + scene + '] show() 调用，立即展示');
      pendingClose = pr;
      ad.show().then(function () { console.log('[ad] [' + scene + '] show() 成功拉起'); }).catch(function () {
        console.warn('[ad] [' + scene + '] show() 拉起失败');
        ready = false;
        pendingClose = null;
        pr.reject('errored');
      });
      return;
    }
    console.log('[ad] [' + scene + '] 未就绪，先 load 再 show');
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

  return {
    _scene: scene,
    _adUnitId: adUnitId,
    show: function () {
      return new Promise(function (resolve, reject) {
        const pr = { resolve: resolve, reject: reject };
        if (pendingClose) {
          reject('busy'); // 同场景内部互斥（全局互斥由 manager 外层保证）
          return;
        }
        _doShow(pr);
      });
    },
    preload: function () {
      if (!ready && !loading && ad.load) {
        loading = true;
        ad.load().then(function () { ready = true; loading = false; }).catch(function () { loading = false; });
      }
    },
    isReady: function () { return ready; },
    raw: ad,
  };
}

// ============================================================================
// 全局管理器：按场景 key 缓存实例 + 全局互斥锁（激励视频同一时间只允许一个实例）
// ============================================================================
const instances = {};
let busyScene = null; // 当前正在播的场景 key

function _ensureScene(scene) {
  if (!(scene in SCENE_AD_IDS)) return null;
  if (!instances[scene]) {
    instances[scene] = _createSceneWrapper(scene, SCENE_AD_IDS[scene]);
  }
  return instances[scene];
}

/** 展示指定场景的激励视频。全局互斥：广告播放期间其他场景的 show() 会 reject('busy') */
function show(scene) {
  const inst = _ensureScene(scene);
  if (!inst) return Promise.reject('unknown');

  if (busyScene) {
    // 已被其他场景占用，拒绝并发。stub 场景不参与互斥（Node 端无真实播放）
    if (!busyScene || instances[busyScene]._stub) busyScene = null;
    else return Promise.reject('busy');
  }

  busyScene = scene;
  return inst.show().then(
    function () { busyScene = null; },
    function (reason) { busyScene = null; throw reason; },
  );
}

/** 预加载指定场景（一般不需要，构造已自动调用；想提前预热时用） */
function preload(scene) {
  const inst = _ensureScene(scene);
  if (inst) inst.preload();
}

/** 预加载所有已注册场景 */
function preloadAll() {
  Object.keys(SCENE_AD_IDS).forEach(preload);
}

/** 查询某场景是否已注册 */
function has(scene) { return scene in SCENE_AD_IDS; }

/** 新增 / 覆盖场景 adUnitId（运行时也可调用，但建议统一在 SCENE_AD_IDS 里配） */
function register(scene, adUnitId) {
  SCENE_AD_IDS[scene] = adUnitId;
  delete instances[scene]; // 让下次 ensureScene 时按新 ID 重建
}

/** 获取场景实例（如需直接访问 raw 或判断 _broken/_stub） */
function get(scene) { return _ensureScene(scene); }

// 启动时预加载一次所有已注册场景（仅真 tt 环境生效）
if (!isNode) {
  // 延迟 500ms 让 tt SDK 完全就绪，再逐个 load，避免个别机型首次 load 报 SDK 未初始化
  setTimeout(preloadAll, 500);
}

module.exports = {
  show,
  preload,
  preloadAll,
  has,
  register,
  get,
  // 暴露常量方便外部核对
  SCENE_AD_IDS,
  // 顶层降级标记：只要有任何场景是 _broken（SDK 未初始化），顶层就标记 broken
  _getBrokenScenes: function () {
    return Object.keys(instances).filter(function (k) { return instances[k]._broken; });
  },
  _stub: isNode, // Node 端整包都是 stub
};
