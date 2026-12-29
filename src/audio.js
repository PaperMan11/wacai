// Play only the supplied local recordings. Settings are owned by the save file.
function createAudio(settings) {
  let music = null;
  let hit = null;
  let hidden = false;
  let musicPlaying = false;

  function create(src, loop, volume) {
    if (typeof tt === 'undefined' || typeof tt.createInnerAudioContext !== 'function') return null;
    try {
      const sound = tt.createInnerAudioContext();
      sound.loop = loop;
      sound.volume = volume;
      // Track native playback, not merely a call to play(). On a device the
      // decoder or audio session can still be waiting after that call returns.
      if (loop) {
        if (typeof sound.onPlay === 'function') sound.onPlay(() => {
          musicPlaying = true;
          if (hidden || !settings.music) { sound.pause(); musicPlaying = false; }
        });
        for (const event of ['onPause', 'onStop', 'onEnded']) {
          if (typeof sound[event] === 'function') sound[event](() => { musicPlaying = false; });
        }
        if (typeof sound.onCanplay === 'function') sound.onCanplay(() => resume());
      }
      if (typeof sound.onError === 'function') sound.onError((error) => {
        if (loop) musicPlaying = false;
        console.warn('[audio] 播放失败: ' + src, error);
      });
      sound.src = src;
      return sound;
    } catch (error) {
      console.warn('[audio] 初始化失败', error);
      return null;
    }
  }

  function resume() {
    if (hidden || !settings.music || musicPlaying) return;
    if (!music) music = create('assets/audio/bgm.wav', true, 0.4);
    if (music) {
      try { music.play(); } catch (error) {
        musicPlaying = false;
        console.warn('[audio] 背景音乐播放失败', error);
      }
    }
  }

  function pause() {
    if (music) music.pause();
    if (hit) hit.stop();
    musicPlaying = false;
  }

  function playHit() {
    if (hidden || !settings.hit) return;
    if (!hit) hit = create('assets/audio/hit.wav', false, 1);
    if (hit) {
      try {
        // Avoid racing asynchronous stop() against play() on native players.
        hit.pause();
        hit.seek(0);
        hit.play();
      } catch (error) {
        console.warn('[audio] 命中音效播放失败', error);
      }
    }
  }

  function changed() {
    if (!settings.music && music) { music.pause(); musicPlaying = false; }
    if (!settings.hit && hit) hit.stop();
    resume();
  }

  // Decode the short effect before the first collection/clear animation ends.
  hit = create('assets/audio/hit.wav', false, 1);

  return {
    resume, playHit, changed,
    hide() { hidden = true; pause(); },
    show() { hidden = false; resume(); },
  };
}

module.exports = { createAudio };
