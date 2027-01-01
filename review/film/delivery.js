/* ============================================================
   BITE! 咬合力 — content delivery + full preload
   - Every media file (images, clips, soundtrack) is fetched through the
     gh-proxy mirrors in front of raw.githubusercontent.com, with the
     same-origin copy as the final fallback (local previews use only the
     same-origin copy).
   - Nothing plays until every asset has been downloaded and decoded: the
     files land in Blobs and are handed to the DOM as object URLs, so
     playback never touches the network again.
   - Exposes window.NCMPreload:
       state    { phase, ready, error, percent, done, count, failed, source }
       start()  -> Promise<boolean>  (idempotent, also used as retry)
       retry()  -> Promise<boolean>
       onUpdate(fn) -> unsubscribe
   ============================================================ */
(function (w, d) {
  'use strict';

  /* Mirrors keep the same order as the main site (js/data.js) */
  var PROXIES = [
    'https://gh-proxy.com/',
    'https://ghproxy.net/',
    'https://gh-proxy.org/',
    'https://ghfast.top/'
  ];
  var RAW_ROOT = 'https://raw.githubusercontent.com/Nanbin-Studio/nanbin-studio.github.io/main/review/film/';
  var CONCURRENCY = 4;
  var PROBE_PATH = 'assets/images/shot_01_entrance.webp'; // smallest asset, used to rank mirrors
  var FONT_FAMILY = 'NCM Source Han Serif CDN';
  var FONT_STACK = '"NCM Source Han Serif CDN","Source Han Serif SC","思源宋体",serif';
  var FONT_WEIGHTS = ['400', '600', '700'];
  var PROBE_TIMEOUT = 3500;
  var TTFB_TIMEOUT = 25000;   // max wait for the first byte (mirror may be cold)
  var STALL_TIMEOUT = 15000;  // abort an attempt when no bytes arrive for this long
  var ATTEMPT_CAP = 60000;    // hard cap for one attempt

  var MIME = {
    mp4: 'video/mp4',
    m4a: 'audio/mp4',
    webp: 'image/webp',
    woff2: 'font/woff2',
    png: 'image/png',
    jpg: 'image/jpeg',
    css: 'text/css',
    js: 'text/javascript'
  };

  function mimeFor(path) {
    var m = /\.([a-z0-9]+)(?:\?|$)/i.exec(path);
    return (m && MIME[m[1].toLowerCase()]) || 'application/octet-stream';
  }

  function isLocalHost() {
    var h = location.hostname;
    return location.protocol === 'file:' || location.protocol === 'about:' ||
      h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' ||
      h === '::1' || h === '[::1]' || /\.local$/i.test(h);
  }

  var useProxies = !isLocalHost();
  // Until the serif face has been delivered, keep lyrics on the system serif
  // fallback so the browser does not fetch the CSS-declared face from the origin.
  if (d.fonts) d.documentElement.style.setProperty('--f-lyric', '"Source Han Serif SC","思源宋体",serif');
  var badMirror = {};
  var mirrorHits = {};        // mirrors that already served at least one asset
  var mirrorPromise = null;   // Promise<string[]> mirror bases ordered by probe latency

  var state = {
    phase: 'idle',      // idle | loading | ready | error
    ready: false,
    error: false,
    percent: 0,
    done: 0,
    count: 0,
    loadedBytes: 0,
    totalBytes: 0,
    failed: [],
    source: 'local'     // host of the proxy that served the last asset
  };
  var listeners = [];
  var items = [];
  var runId = 0;
  var activePromise = null;

  function emit() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](state); } catch (e) {}
    }
  }

  /* ---- Mirror ranking: probe every mirror once, fastest responder first ---- */
  function probeMirror(base) {
    return new Promise(function (resolve) {
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var t0 = Date.now();
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        if (ctrl) ctrl.abort();
        resolve(null);
      }, PROBE_TIMEOUT);
      fetch(base + RAW_ROOT + PROBE_PATH, { mode: 'cors', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined })
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.arrayBuffer();
        })
        .then(function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve({ base: base, ms: Date.now() - t0 });
        })
        .catch(function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(null);
        });
    });
  }

  function resolveMirrors() {
    if (!useProxies) return Promise.resolve([]);
    if (!mirrorPromise) {
      mirrorPromise = Promise.all(PROXIES.map(probeMirror)).then(function (results) {
        return results.filter(Boolean).sort(function (a, b) { return a.ms - b.ms; }).map(function (r) { return r.base; });
      });
    }
    return mirrorPromise;
  }

  /* ---- Candidate chain for a relative film path ---- */
  function candidates(path, mirrors) {
    var list = [];
    for (var i = 0; i < mirrors.length; i++) {
      if (!badMirror[mirrors[i]]) list.push({ url: mirrors[i] + RAW_ROOT + path, proxy: mirrors[i] });
    }
    list.push({ url: path, proxy: '' }); // same-origin copy is always the last resort
    return list;
  }

  /* ---- Manifest from the DOM: every element that carries data-src ---- */
  function collect() {
    var map = {};
    function slot(path) {
      if (!map[path]) {
        map[path] = {
          path: path, images: [], videos: [], audios: [], font: null,
          loaded: 0, total: 0, done: false, failed: false, blobUrl: '',
          fontPromise: null, fontReady: false
        };
      }
      return map[path];
    }
    Array.prototype.forEach.call(d.querySelectorAll('img[data-src]'), function (el) {
      slot(el.getAttribute('data-src')).images.push(el);
    });
    Array.prototype.forEach.call(d.querySelectorAll('video[data-src]'), function (el) {
      slot(el.getAttribute('data-src')).videos.push(el);
    });
    Array.prototype.forEach.call(d.querySelectorAll('source[data-src]'), function (el) {
      slot(el.getAttribute('data-src')).audios.push({ el: el, audio: el.parentElement });
    });
    // Lyric face: fetched like any other asset and registered through the
    // FontFace API, so it can travel through the mirrors too.
    FONT_WEIGHTS.forEach(function (w) {
      slot('assets/fonts/source-han-serif-' + w + '.woff2').font = { weight: w };
    });
    return Object.keys(map).sort().map(function (k) { return map[k]; });
  }

  /* ---- Progress: bytes when content-length is known, monotonic while loading ---- */
  function recomputeProgress() {
    var loaded = 0, total = 0, unknown = 0, knownCount = 0;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      loaded += it.loaded;
      if (it.total > 0) { total += it.total; knownCount++; } else { unknown++; }
    }
    if (unknown > 0) {
      var avg = knownCount ? total / knownCount : 0;
      total += avg * unknown;
    }
    state.loadedBytes = loaded;
    state.totalBytes = total;
    var pct;
    if (state.phase === 'ready') pct = 100;
    else if (total > 0) pct = Math.min(99, Math.floor((loaded / total) * 100));
    else pct = 0;
    if (state.phase !== 'ready' && pct < state.percent) pct = state.percent;
    state.percent = pct;
    emit();
  }

  function cancelError() {
    var e = new Error('cancelled');
    e.cancelled = true;
    return e;
  }

  /* ---- One asset: stream through the mirror chain until one succeeds ---- */
  function fetchItem(item, run, mirrors) {
    return new Promise(function (resolve, reject) {
      var list = candidates(item.path, mirrors);
      var idx = 0;

      function tryNext() {
        if (run !== runId) return reject(cancelError());
        if (idx >= list.length) return reject(new Error('all sources failed: ' + item.path));
        var cand = list[idx++];
        var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var stallTimer = null;
        var capTimer = null;
        function armStall(ms) {
          clearTimeout(stallTimer);
          stallTimer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || STALL_TIMEOUT);
        }
        function clearTimers() { clearTimeout(stallTimer); clearTimeout(capTimer); }
        armStall(TTFB_TIMEOUT); // a mirror may take a while to pull the file from GitHub first
        capTimer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ATTEMPT_CAP);
        var got = 0;

        fetch(cand.url, { mode: 'cors', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined })
          .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            armStall(STALL_TIMEOUT);
            var ct = res.headers.get('content-type') || '';
            if (/text\/html/i.test(ct)) throw new Error('unexpected HTML response');
            var len = parseInt(res.headers.get('content-length') || '0', 10) || 0;
            item.total = len;
            var type = mimeFor(item.path);
            if (!res.body || !res.body.getReader) {
              return res.blob().then(function (b) { return new Blob([b], { type: type }); });
            }
            var reader = res.body.getReader();
            var chunks = [];
            return (function pump() {
              return reader.read().then(function (r) {
                if (r.done) return new Blob(chunks, { type: type });
                chunks.push(r.value);
                got += r.value.length;
                item.loaded = got;
                armStall();
                recomputeProgress();
                return pump();
              });
            })();
          })
          .then(function (blob) {
            clearTimers();
            if (run !== runId) return reject(cancelError());
            if (cand.proxy) {
              mirrorHits[cand.proxy] = (mirrorHits[cand.proxy] || 0) + 1;
              try { state.source = new URL(cand.proxy).host; } catch (e) {}
            }
            resolve({ blob: blob, proxy: cand.proxy });
          })
          .catch(function () {
            clearTimers();
            if (run !== runId) return reject(cancelError());
            item.loaded = 0;
            item.total = 0;
            // A mirror that has never delivered anything is dropped for the rest
            // of the run; a proven one just yields this item to the next source.
            if (cand.proxy && !mirrorHits[cand.proxy]) badMirror[cand.proxy] = true;
            recomputeProgress();
            tryNext();
          });
      }

      tryNext();
    });
  }

  /* ---- Hand a downloaded asset to the DOM as an object URL ---- */
  function assign(item, res) {
    var url = URL.createObjectURL(res.blob);
    item.blobUrl = url;
    item.loaded = item.total = res.blob.size;
    item.done = true;
    item.failed = false;
    item.images.forEach(function (img) { img.src = url; });
    item.videos.forEach(function (v) { v.src = url; try { v.load(); } catch (e) {} });
    if (item.audios.length) {
      item.audios.forEach(function (a) { a.el.src = url; });
      var audio = item.audios[0].audio;
      if (audio) { try { audio.load(); } catch (e) {} }
    }
    if (item.font) {
      try {
        var face = new FontFace(FONT_FAMILY, 'url(' + url + ')', { weight: item.font.weight, style: 'normal', display: 'swap' });
        item.fontPromise = face.load().then(function (loaded) {
          d.fonts.add(loaded);
          item.fontReady = true;
        }).catch(function () {});
      } catch (e) {
        item.fontPromise = Promise.resolve();
      }
    }
    state.done++;
    recomputeProgress();
  }

  function runPool(run, mirrors) {
    var cursor = 0;
    function next() {
      if (run !== runId) return Promise.resolve();
      while (cursor < items.length && items[cursor].done) cursor++;
      if (cursor >= items.length) return Promise.resolve();
      var item = items[cursor++];
      return fetchItem(item, run, mirrors).then(function (res) {
        if (run !== runId) return;
        assign(item, res);
        return next();
      }, function (err) {
        if (run !== runId || (err && err.cancelled)) return;
        item.failed = true;
        state.failed.push(item.path);
        recomputeProgress();
        return next();
      });
    }
    var jobs = [];
    for (var k = 0; k < Math.min(CONCURRENCY, items.length); k++) jobs.push(next());
    return Promise.all(jobs);
  }

  /* ---- After the bytes are in: wait for decode / metadata / fonts ---- */
  function waitMedia(el, okEvent, ms) {
    return new Promise(function (resolve) {
      if (!el || el.readyState >= 2) return resolve(true);
      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        el.removeEventListener(okEvent, onOk);
        el.removeEventListener('error', onErr);
        resolve(ok);
      }
      function onOk() { finish(true); }
      function onErr() { finish(false); }
      el.addEventListener(okEvent, onOk);
      el.addEventListener('error', onErr);
      setTimeout(function () { finish(el.readyState >= 2); }, ms);
    });
  }

  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise(function (r) { setTimeout(r, ms); })]);
  }

  function settleMedia(run) {
    var jobs = [];
    var audioEls = [];
    items.forEach(function (item) {
      item.images.forEach(function (img) {
        if (img.decode) jobs.push(img.decode().catch(function () {}));
      });
      item.videos.forEach(function (v) { jobs.push(waitMedia(v, 'loadeddata', 8000)); });
      item.audios.forEach(function (a) {
        if (a.audio && audioEls.indexOf(a.audio) < 0) audioEls.push(a.audio);
      });
    });
    audioEls.forEach(function (a) { jobs.push(waitMedia(a, 'canplay', 8000)); });

    // Lyric face: switch --f-lyric to the FontFace instances we just fetched.
    // If any face failed to register, keep the CSS faces from fonts.css instead.
    var fontJobs = [];
    var fontsOk = true;
    items.forEach(function (item) {
      if (!item.font) return;
      if (item.fontPromise) fontJobs.push(item.fontPromise);
      if (!item.fontReady) fontsOk = false;
    });
    var fontJob = Promise.all(fontJobs).then(function () {
      if (run !== runId) return;
      fontsOk = fontsOk && items.every(function (it) { return !it.font || it.fontReady; });
      if (fontsOk) {
        d.documentElement.style.setProperty('--f-lyric', FONT_STACK);
        return d.fonts.ready;
      }
      d.documentElement.style.removeProperty('--f-lyric');
      if (d.fonts && d.fonts.load) {
        return Promise.all([
          d.fonts.load('400 54px "NCM Source Han Serif"'),
          d.fonts.load('600 54px "NCM Source Han Serif"'),
          d.fonts.load('700 54px "NCM Source Han Serif"')
        ]).then(function () { return d.fonts.ready; });
      }
    }).catch(function () {});
    jobs.push(withTimeout(fontJob, 6000));
    return Promise.all(jobs).then(function () { return run === runId; });
  }

  /* ---- Public API ---- */
  function start() {
    if (state.ready) return Promise.resolve(true);
    if (activePromise) return activePromise;

    runId++;
    var run = runId;
    if (!items.length) items = collect();
    state.count = items.length;
    state.phase = 'loading';
    state.error = false;
    state.percent = 0;
    state.loadedBytes = 0;
    state.totalBytes = 0;
    items.forEach(function (it) { if (!it.done) { it.loaded = 0; it.total = 0; } });
    recomputeProgress();

    activePromise = resolveMirrors().then(function (mirrors) {
      if (run !== runId) return false;
      return runPool(run, mirrors);
    }).then(function (pooled) {
      if (pooled === false || run !== runId) return false;
      if (state.failed.length) {
        state.phase = 'error';
        state.error = true;
        activePromise = null;
        emit();
        return false;
      }
      return settleMedia(run).then(function (alive) {
        if (!alive || run !== runId) return false;
        state.phase = 'ready';
        state.ready = true;
        state.error = false;
        state.percent = 100;
        state.loadedBytes = state.totalBytes;
        activePromise = null;
        emit();
        return true;
      });
    });
    return activePromise;
  }

  function retry() {
    if (state.phase === 'loading' && activePromise) return activePromise;
    badMirror = {};
    mirrorHits = {};
    mirrorPromise = null; // re-rank mirrors (network may have recovered or changed)
    state.failed = [];
    state.ready = false;
    state.error = false;
    items.forEach(function (it) { if (!it.done) { it.failed = false; it.loaded = 0; it.total = 0; } });
    activePromise = null;
    state.percent = 0;
    return start();
  }

  w.NCMPreload = {
    state: state,
    start: start,
    retry: retry,
    onUpdate: function (cb) {
      listeners.push(cb);
      try { cb(state); } catch (e) {}
      return function () {
        var i = listeners.indexOf(cb);
        if (i >= 0) listeners.splice(i, 1);
      };
    }
  };
})(window, document);
