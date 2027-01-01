/* BITE! 咬合力 — NCM 2026 Annual Rail Report
   Deterministic, time-driven HTML film. No runtime CSS animations.
   Interactive playback + frame-accurate capture API for the 1080p60 render. */
(() => {
  'use strict';

  const DATA = window.NCM;
  const DUR = DATA.duration;
  const AUDIO_DUR = DATA.fileDuration;
  const D = DUR;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const seg = (x, a, b) => clamp((x - a) / (b - a));
  const ease = {
    linear: p => p,
    inCubic: p => p * p * p,
    outCubic: p => 1 - Math.pow(1 - p, 3),
    outQuint: p => 1 - Math.pow(1 - p, 5),
    inOutCubic: p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
    inOut: p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  };
  const pad2 = n => String(n).padStart(2, '0');
  const fmt = (x, cs = true) => {
    x = Math.max(0, x);
    const m = Math.floor(x / 60), s = Math.floor(x % 60), c = Math.floor((x % 1) * 100);
    return `${pad2(m)}:${pad2(s)}${cs ? '.' + pad2(Math.min(99, c)) : ''}`;
  };
  const fmtInt = n => Math.round(n).toLocaleString('en-US');
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  /* ------------------------------------------------------------------ */
  /* timeline                                                           */
  /* ------------------------------------------------------------------ */
  const SCENES = [
    { id: 's0', start: 0, end: 17.49, station: 0, label: '00 / 序章' },
    { id: 's1', start: 17.49, end: 32.80, station: 1, label: '01 / 晨间线' },
    { id: 's2', start: 32.80, end: 43.67, station: 2, label: '02 / 少年线' },
    { id: 's3', start: 43.67, end: 59.00, station: 3, label: '03 / 周际线' },
    { id: 's4', start: 59.00, end: 77.86, station: 4, label: '04 / 咬合线' },
    { id: 's5', start: 77.86, end: 92.52, station: 5, label: '05 / 风景线' },
    { id: 's6', start: 92.52, end: 109.43, station: 6, label: '06 / 深潜线' },
    { id: 's6b', start: 109.43, end: 119.02, station: 6, label: '06 / 深潜线' },
    { id: 's7', start: 119.02, end: 147.00, station: 7, label: '07 / 终章' },
    { id: 's8', start: 147.00, end: DUR, station: 8, label: 'END / 下一站' },
  ];
  SCENES.forEach((s, i) => { s.el = document.getElementById(s.id); s.el.style.zIndex = String(i + 1); });

  const CUTS = [
    { t: 17.49, type: 'whip', d: 0.62 },
    { t: 32.80, type: 'tiles', d: 0.72 },
    { t: 43.67, type: 'blind', d: 0.60 },
    { t: 59.00, type: 'zoom', d: 0.72 },
    { t: 77.86, type: 'sweep', d: 0.62 },
    { t: 92.52, type: 'zoom', d: 0.86 },
    { t: 109.43, type: 'tiles', d: 0.70 },
    { t: 119.02, type: 'whip', d: 0.56 },
    { t: 147.00, type: 'cut', d: 0 },
  ];
  const FLASHES = [
    { t: 59.0, a: 0.10, d: 0.12 },
    { t: 92.52, a: 0.12, d: 0.14 },
    { t: 119.02, a: 0.22, d: 0.16 },
    { t: 123.84, a: 0.16, d: 0.12 },
    { t: 130.04, a: 0.16, d: 0.12 },
    { t: 136.60, a: 0.16, d: 0.12 },
    { t: 143.44, a: 0.18, d: 0.13 },
    { t: 147.0, a: 0.26, d: 0.20 },
  ];
  const ROUTE_TIMES = [0, 17.49, 32.80, 43.67, 59.00, 77.86, 92.52, 119.02, 147.00];
  const ROUTE_LABELS = ['00 序章', '01 晨间', '02 少年', '03 周际', '04 咬合', '05 风景', '06 深潜', '07 终章', 'END'];
  const SHOTS = [
    { key: 'a', start: 119.02, end: 123.84, render: renderShotA },
    { key: 'b', start: 123.84, end: 130.04, render: renderShotB },
    { key: 'c', start: 130.04, end: 136.60, render: renderShotC },
    { key: 'd', start: 136.60, end: 143.44, render: renderShotD },
    { key: 'e', start: 143.44, end: 147.00, render: renderShotE },
  ];

  /* ------------------------------------------------------------------ */
  /* live state                                                         */
  /* ------------------------------------------------------------------ */
  const stage = $('#stage');
  const viewport = $('#viewport');
  const gate = $('#gate');
  const audio = $('#bgm');
  const btnPlay = $('#btnPlay');
  const btnMute = $('#btnMute');
  const btnFull = $('#btnFull');
  const scrub = $('#scrub');
  const eqBars = [];
  const routeMarks = [];
  const tunnelFrames = [];
  const typedItems = [];
  const videoItems = [];
  const state = {
    t: 0, playing: false, started: false, capture: false, audioFailed: false, audioReady: false,
    dragging: false, anchorT: 0, anchorPerf: 0, muted: false, lastModule: '', visibleIds: new Set(),
    activeShot: '', currentLyricIdx: -2, lyricMode: 'rise', words: [], chars: [], inner: null, caret: null,
    lyricBuiltFor: -2, baseIdx: 0, lastSceneId: '', lastClock: '', lastTimeText: '', lastStamp: '',
  };

  /* ------------------------------------------------------------------ */
  /* build dynamic DOM                                                  */
  /* ------------------------------------------------------------------ */
  ROUTE_TIMES.forEach((time, i) => {
    const m = document.createElement('div');
    m.className = 'mark' + (i === 0 ? ' first' : i === ROUTE_TIMES.length - 1 ? ' last' : '');
    m.style.left = (time / DUR * 100) + '%';
    m.innerHTML = `<i></i><span>${ROUTE_LABELS[i]}</span>`;
    $('#routeMarks').appendChild(m);
    routeMarks.push(m);

    const tick = document.createElement('span');
    tick.className = 'scrub-tick';
    tick.style.left = (time / DUR * 100) + '%';
    $('#scrubTicks').appendChild(tick);
  });
  for (let i = 0; i < 16; i++) {
    const b = document.createElement('i');
    $('#meter').appendChild(b);
    eqBars.push(b);
  }
  for (let i = 0; i < 12; i++) {
    const f = document.createElement('div');
    f.className = 's6-frame';
    $('#s6Tunnel').appendChild(f);
    tunnelFrames.push(f);
  }
  $$('.typed').forEach(el => {
    const full = el.dataset.text || el.textContent;
    el.dataset.text = full;
    el.innerHTML = '<span class="txt"></span><span class="caret"></span>';
    typedItems.push({
      el, txt: el.querySelector('.txt'), caret: el.querySelector('.caret'),
      start: parseFloat(el.dataset.start), dur: parseFloat(el.dataset.dur), text: full,
    });
  });
  [
    { id: 'vid-s1', scene: 's1', voffset: 0, fallback: 14.976 },
    { id: 'vid-s2', scene: 's2', voffset: 0.8, fallback: 16.448 },
    { id: 'vid-s5', scene: 's5', voffset: 0, fallback: 6.784 },
  ].forEach(v => {
    const el = document.getElementById(v.id);
    if (el) videoItems.push({ ...v, el });
  });

  /* ------------------------------------------------------------------ */
  /* helpers                                                            */
  /* ------------------------------------------------------------------ */
  const E = (time) => {
    const e = DATA.energy;
    const i = clamp(Math.floor(time * e.fps), 0, e.frames - 1);
    return { energy: e.energy[i], low: e.low[i], mid: e.mid[i], high: e.high[i] };
  };

  function block(el, local, a, b, opt = {}) {
    if (!el) return;
    const inDur = opt.inDur ?? 0.42;
    const outDur = opt.outDur ?? 0.2;
    const active = local >= a - 0.001 && local <= b + outDur;
    el.style.visibility = active ? 'visible' : 'hidden';
    if (!active) { el.style.opacity = '0'; return; }
    el.style.opacity = '1';
    const pi = clamp((local - a) / inDur);
    const po = clamp((local - b) / outDur);
    const piE = ease.outCubic(pi);
    const poE = ease.inCubic(po);
    const h = el.querySelector('h2');
    if (h) {
      h.style.opacity = String(1 - poE * 0.94);
      h.style.clipPath = `inset(0 0 ${(1 - piE) * 100}% 0)`;
      h.style.transform = `translateY(${(1 - piE) * 20 - poE * 10}px)`;
    }
    const p = el.querySelector('p');
    if (p) {
      const pp = ease.outCubic(clamp((local - (a + inDur * 0.5)) / (inDur * 0.95)));
      p.style.opacity = String(pp * (1 - poE));
      p.style.transform = `translateY(${(1 - pp) * 10 - poE * 7}px)`;
    }
    const extras = el.querySelectorAll('.subfade, .s0-run, .s6-prompt');
    extras.forEach((c, i) => {
      const pp = ease.outCubic(clamp((local - (a + inDur * 0.35 + i * 0.08)) / (inDur * 0.8)));
      c.style.opacity = String(pp * (1 - poE));
      c.style.transform = `translateY(${(1 - pp) * 10 - poE * 6}px)`;
    });
  }

  function showTyped(time) {
    for (const q of typedItems) {
      const p = clamp((time - q.start) / q.dur);
      const keepCaret = !!q.el.closest('.win-bar');
      q.txt.textContent = q.text.slice(0, Math.floor(p * q.text.length + 1e-6));
      const started = time >= q.start - 0.001;
      q.caret.style.display = (started && (p < 1 || keepCaret)) ? 'inline-block' : 'none';
      if (started) {
        if (p < 1) q.caret.style.opacity = '1';
        else if (keepCaret) q.caret.style.opacity = (Math.floor(time * 2.4) % 2 === 0) ? '1' : '0';
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* lyrics                                                             */
  /* ------------------------------------------------------------------ */
  const EMPH = {
    1: ['jaws'], 2: ['bite'], 14: ['scissors'], 20: ['jaws'], 21: ['bite'], 24: ['all'],
    25: ['bite'], 29: ['bite'], 33: ['jaws'], 34: ['bite'],
  };

  function buildLyric(idx) {
    const textEl = $('#lyricText');
    textEl.innerHTML = '';
    textEl.style.clipPath = 'none';
    textEl.style.letterSpacing = '';
    textEl.style.transform = '';
    textEl.style.opacity = '1';
    textEl.style.fontSize = '54px';
    const inner = document.createElement('span');
    inner.className = 'lyric-inner';
    textEl.appendChild(inner);
    const words = DATA.lyrics[idx].text.split(' ');
    const emSet = EMPH[idx] || [];
    const wordNodes = [];
    const charNodes = [];
    words.forEach((w, wi) => {
      const word = document.createElement('span');
      word.className = 'word';
      const clean = w.toLowerCase().replace(/[^a-z']/g, '');
      if (emSet.some(k => clean.includes(k))) word.classList.add('em');
      for (const ch of w) {
        const c = document.createElement('span');
        c.className = 'ch';
        c.textContent = ch;
        word.appendChild(c);
        charNodes.push({ node: c, wi });
      }
      inner.appendChild(word);
      wordNodes.push({ node: word, wi, chars: Array.from(word.children) });
      if (wi < words.length - 1) inner.appendChild(document.createTextNode(' '));
    });
    const caret = document.createElement('span');
    caret.className = 'caret';
    caret.style.display = 'none';
    inner.appendChild(caret);
    state.inner = inner;
    state.words = wordNodes;
    state.chars = charNodes;
    state.caret = caret;
    state.lyricMode = ['rise', 'type', 'tracking', 'mask'][idx % 4];
    fitLyric(textEl, inner);
    // reset every child so a reused DOM doesn't leak a previous style
    wordNodes.forEach(w => { w.node.style.opacity = '1'; w.node.style.transform = 'none'; w.node.style.clipPath = 'none'; });
    charNodes.forEach(c => { c.node.style.opacity = '1'; c.node.style.transform = 'none'; });
    textEl.style.letterSpacing = '';
    inner.style.letterSpacing = '';
    inner.style.clipPath = 'none';
    inner.style.transform = 'none';
    inner.style.opacity = '1';
    textEl.style.clipPath = 'none';
  }

  function fitLyric(textEl, inner) {
    let fs = 54;
    textEl.style.fontSize = fs + 'px';
    while (inner.getBoundingClientRect().width > 1376 && fs > 34) {
      fs -= 2;
      textEl.style.fontSize = fs + 'px';
    }
  }

  function renderLyricAnimation(time, idx) {
    const l = DATA.lyrics[idx];
    const age = Math.max(0, time - l.t);
    const textEl = $('#lyricText');
    const inner = state.inner;
    const words = state.words;
    const chars = state.chars;
    const caret = state.caret;
    if (!inner) return;
    caret.style.display = 'none';
    // reset common properties
    inner.style.opacity = '1';
    inner.style.transform = 'none';
    inner.style.clipPath = 'none';
    inner.style.letterSpacing = '';
    textEl.style.clipPath = 'none';
    textEl.style.opacity = '1';
    words.forEach(w => { w.node.style.opacity = '1'; w.node.style.transform = 'none'; });
    chars.forEach(c => { c.node.style.opacity = '1'; c.node.style.transform = 'none'; c.node.style.color = ''; c.node.style.background = ''; });

    if (state.lyricMode === 'rise') {
      words.forEach((w, i) => {
        const p = ease.outCubic(clamp((age - i * 0.055) / 0.34));
        w.node.style.opacity = String(p);
        w.node.style.transform = `translateY(${(1 - p) * 18}px)`;
      });
    } else if (state.lyricMode === 'type') {
      const charDelay = 0.026;
      // Keep the full line centered by preserving glyph widths. The next
      // untyped glyph slot itself becomes the red block cursor.
      const cursor = Math.floor(age / charDelay);
      chars.forEach((c, i) => {
        if (i < cursor) {
          c.node.style.opacity = '1';
          c.node.style.color = '';
          c.node.style.background = '';
        } else if (i === cursor) {
          c.node.style.opacity = '1';
          c.node.style.color = 'transparent';
          c.node.style.background = 'var(--red)';
        } else {
          c.node.style.opacity = '0';
          c.node.style.color = '';
          c.node.style.background = '';
        }
      });
      caret.style.display = 'none';
    } else if (state.lyricMode === 'tracking') {
      const p = ease.outCubic(clamp(age / 0.55));
      inner.style.opacity = String(p);
      inner.style.letterSpacing = `${lerp(l.text.length > 34 ? 0.055 : 0.12, 0.012, p)}em`;
      inner.style.transform = `translateY(${(1 - p) * 6}px)`;
    } else { // mask
      const p = ease.outCubic(clamp(age / 0.5));
      inner.style.clipPath = `inset(0 0 ${(1 - p) * 100}% 0)`;
      inner.style.transform = `translateY(${(1 - p) * 14}px)`;
    }
  }

  function renderLyrics(time, sceneId) {
    let idx = -1;
    for (let i = 0; i < DATA.lyrics.length; i++) {
      if (DATA.lyrics[i].t <= time + 1e-6) idx = i; else break;
    }
    let show = false;
    let interlude = '— INSTRUMENTAL —';
    let stamp = '— — —';
    if (idx >= 0) {
      const l = DATA.lyrics[idx];
      const nextT = idx + 1 < DATA.lyrics.length ? DATA.lyrics[idx + 1].t : DATA.musicEnd;
      const gap = Math.max(0.4, nextT - l.t);
      const showFor = gap > 6 ? 4.25 : gap;
      const age = time - l.t;
      if (time >= DATA.musicEnd - 0.001) {
        interlude = '— END OF LINE —';
      } else if (age < showFor) {
        show = true;
      } else if (sceneId === 's6' || sceneId === 's6b') {
        interlude = '— INSTRUMENTAL / DATA —';
      } else if (sceneId === 's8') {
        interlude = '— END OF LINE —';
      }
      stamp = show ? fmt(l.t) : '— — —';
    }
    const wrap = $('#lyricWrap');
    wrap.classList.toggle('interlude', !show);
    const stampEl = $('#lyricStamp');
    if (state.lastStamp !== stamp) { stampEl.textContent = stamp; state.lastStamp = stamp; }
    if (show) {
      if (state.lyricBuiltFor !== idx) {
        buildLyric(idx);
        state.lyricBuiltFor = idx;
      }
      renderLyricAnimation(time, idx);
    } else {
      $('#lyricInterlude').textContent = interlude;
      // If the built line is a different one, leave it; when the same line
      // becomes visible again it will be rebuilt/reset by renderLyricAnimation.
    }
  }

  /* ------------------------------------------------------------------ */
  /* scene renderers                                                    */
  /* ------------------------------------------------------------------ */
  function renderS0(local, time) {
    local = clamp(local, 0, 17.49);
    const en = E(time);
    $('#cam0').style.transform = `translate3d(0,0,0) scale(${lerp(1.03, 1, ease.outCubic(seg(local, 0, 3))) + 0.014 * ease.inOut(seg(local, 13.2, 17.49))})`;

    const p0 = ease.outCubic(seg(local, 0.05, 0.78));
    const bite = $('#s0Bite');
    bite.style.opacity = String(clamp(0.12 + p0 * 0.88, 0, 1));
    bite.style.clipPath = `inset(0 0 ${(1 - p0) * 100}% 0)`;
    bite.style.transform = `translateY(${(1 - p0) * 22}px) scale(${lerp(1.035, 1, p0) * (1 + en.low * 0.007)})`;

    const pcn = ease.outCubic(seg(local, 0.55, 1.12));
    $('#s0Cn').style.opacity = String(pcn);
    $('#s0Cn').style.transform = `translateX(${(1 - pcn) * -46}px)`;
    const prep = ease.outCubic(seg(local, 0.88, 1.36));
    $('#s0Report').style.opacity = String(prep);
    $('#s0Report').style.transform = `translateY(${(1 - prep) * 10}px)`;

    block($('#s0A'), local, 3.0, 7.32, { inDur: 0.44, outDur: 0.2 });
    block($('#s0B'), local, 7.62, 13.62, { inDur: 0.44, outDur: 0.2 });
    block($('#s0C'), local, 13.92, 17.49, { inDur: 0.42, outDur: 0.1 });

    const pw = ease.outCubic(seg(local, 0.35, 1.05));
    const win = $('#s0Win');
    win.style.opacity = String(pw);
    const tilt = ease.outCubic(seg(local, 0.35, 3.2));
    const wry = lerp(17, -8, tilt) + Math.sin(local * 0.5) * 0.6;
    const wrx = lerp(6, 2, tilt);
    win.style.transform = `perspective(1500px) translate3d(${(1 - pw) * 70}px, ${(1 - pw) * 24 + Math.sin(local * 0.55) * 4}px, 0) rotateY(${wry}deg) rotateX(${wrx}deg) rotateZ(${lerp(1.3, 0, pw)}deg) scale(${lerp(0.96, 1, pw)})`;

    const p1 = ease.outCubic(seg(local, 7.32, 8.15));
    const p2 = ease.outCubic(seg(local, 8.02, 8.85));
    const ph1 = $('#s0Photo1'), ph2 = $('#s0Photo2');
    ph1.style.opacity = String(p1);
    ph1.style.transform = `perspective(1600px) translate3d(${(1 - p1) * 120}px, ${(1 - p1) * 34 + Math.sin(local * 0.55) * 4}px, 0) rotateY(${lerp(-28, -11, ease.outCubic(seg(local, 7.32, 9.0)))}deg) rotateX(${lerp(4, 1.2, p1)}deg)`;
    ph2.style.opacity = String(p2);
    ph2.style.transform = `perspective(1600px) translate3d(${(1 - p2) * 150}px, ${(1 - p2) * 20 + Math.sin(local * 0.5 + 1) * 3}px, 0) rotateY(${lerp(-24, -6, ease.outCubic(seg(local, 8.02, 9.6)))}deg) rotateX(${lerp(3, 1, p2)}deg)`;
  }

  function renderS1(local, time) {
    local = clamp(local, 0, 15.31);
    $('#cam1').style.transform = `translate3d(0,0,0) scale(${lerp(1.018, 1, ease.outCubic(seg(local, 0, 2.6)))})`;
    block($('#s1B1'), local, 0, 5.14, { inDur: 0.42, outDur: 0.2 });
    block($('#s1B2'), local, 5.38, 9.80, { inDur: 0.4, outDur: 0.18 });
    block($('#s1B3'), local, 10.02, 15.31, { inDur: 0.44, outDur: 0.1 });

    const p = ease.outCubic(seg(local, 0.05, 0.9));
    const media = $('#s1Media');
    media.style.opacity = String(p);
    const t1 = ease.outCubic(seg(local, 0, 5.8));
    const ry = lerp(-16, -5.5, t1) + Math.sin(local * 0.42) * 0.8;
    const rx = lerp(3.4, 1.3, t1) + Math.sin(local * 0.36) * 0.35;
    media.style.transform = `perspective(1650px) translate3d(${(1 - p) * 80}px, ${(1 - p) * 24 + Math.sin(local * 0.5) * 4}px, 0) rotateY(${ry}deg) rotateX(${rx}deg)`;

    const sign = $('.s1-sign');
    const ps = ease.outCubic(seg(local, 0.3, 1.05));
    sign.style.opacity = String(ps);
    sign.style.transform = `translate3d(${Math.sin(local * 0.6) * 3}px, ${(1 - ps) * 18 + Math.sin(local * 0.45) * 2}px, 88px) rotateZ(${lerp(-7, -3, ps) + Math.sin(local * 0.55) * 0.6}deg)`;
  }

  function renderS2(local, time) {
    local = clamp(local, 0, 10.87);
    $('#cam2').style.transform = `translate3d(0,0,0) scale(${lerp(1.018, 1, ease.outCubic(seg(local, 0, 2.6)))})`;
    block($('#s2B1'), local, 0, 3.10, { inDur: 0.42, outDur: 0.18 });
    block($('#s2B2'), local, 3.32, 6.84, { inDur: 0.42, outDur: 0.18 });
    block($('#s2B3'), local, 7.06, 10.87, { inDur: 0.42, outDur: 0.1 });

    const kick = $('.s2-kicker');
    const pk = ease.outCubic(seg(local, 0.25, 0.9));
    kick.style.opacity = String(pk);
    kick.style.transform = `translateX(${(1 - pk) * 18}px)`;

    const portal = $('#s2Portal');
    const p = ease.outCubic(seg(local, 0.1, 0.95));
    portal.style.opacity = String(p);
    const t1 = ease.outCubic(seg(local, 0, 4.8));
    const ry = lerp(-20, -7, t1) + Math.sin(local * 0.38) * 0.7;
    const rx = lerp(3.4, 1, t1) + Math.sin(local * 0.3) * 0.35;
    portal.style.transform = `perspective(1700px) translate3d(${(1 - p) * 90 + Math.sin(local * 0.38) * 4}px, ${(1 - p) * 26}px, 0) rotateY(${ry}deg) rotateX(${rx}deg)`;
    const ghost = $('.s2-ghost');
    ghost.style.opacity = String(0.85 * p);
    ghost.style.transform = `translate3d(-14px, 18px, -84px) rotateY(${ry + 8}deg) rotateX(${rx}deg)`;
  }

  function renderS3(local, time) {
    local = clamp(local, 0, 15.33);
    $('#cam3').style.transform = `translate3d(0,0,0) scale(${lerp(1.014, 1, ease.outCubic(seg(local, 0, 2.2)))})`;
    block($('#s3B1'), local, 0, 3.44, { inDur: 0.42, outDur: 0.08 });
    block($('#s3B2'), local, 3.54, 6.68, { inDur: 0.4, outDur: 0.08 });
    block($('#s3B3'), local, 6.80, 9.96, { inDur: 0.38, outDur: 0.08 });
    block($('#s3B4'), local, 10.10, 11.82, { inDur: 0.32, outDur: 0.08 });
    block($('#s3B5'), local, 11.94, 15.23, { inDur: 0.42, outDur: 0.1 });

    const grid = $('#s3Grid');
    const pg = ease.outCubic(seg(local, 0.05, 0.95));
    grid.style.opacity = String(pg);
    const t1 = ease.outCubic(seg(local, 0, 5.5));
    const ry = lerp(-22, -8, t1) + Math.sin(local * 0.32) * 0.7;
    const rx = lerp(7, 2.5, t1) + Math.sin(local * 0.27) * 0.3;
    grid.style.transform = `perspective(1450px) translate3d(${(1 - pg) * 70}px, ${(1 - pg) * 24}px, 0) rotateY(${ry}deg) rotateX(${rx}deg) scale(${lerp(0.97, 1, pg)})`;

    const cut = $('#s3Cut');
    const lineP = ease.outCubic(seg(local, 10.12, 10.68));
    const lineOp = clamp(1 - seg(local, 11.38, 11.8));
    cut.style.opacity = String(lineP > 0 ? lineOp : 0);
    cut.style.transform = `rotate(-24deg) scaleX(${lineP})`;

    const sep = ease.outCubic(seg(local, 10.20, 10.56)) * (1 - ease.inCubic(seg(local, 11.44, 11.86)));
    const dirs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    $$('.s3-tile', grid).forEach((tile, i) => {
      const [dx, dy] = dirs[i];
      tile.style.transform = `translate3d(${dx * sep * 24}px, ${dy * sep * 24}px, ${sep * 34}px) rotateZ(${dx * sep * 1.4}deg)`;
    });
  }

  function renderS4(local, time) {
    local = clamp(local, 0, 18.86);
    const en = E(time);
    $('#cam4').style.transform = `translate3d(0,0,0) scale(${lerp(1.006, 1.012, ease.inOut(seg(local, 0, 18.86)))})`;
    block($('#s4B2'), local, 2.47, 9.26, { inDur: 0.4, outDur: 0.1 });
    block($('#s4B3'), local, 9.42, 12.82, { inDur: 0.4, outDur: 0.12 });
    block($('#s4B4'), local, 13.0, 16.78, { inDur: 0.38, outDur: 0.12 });
    block($('#s4B5'), local, 16.98, 18.86, { inDur: 0.38, outDur: 0.08 });

    const pb = ease.outCubic(seg(local, 0.02, 0.75));
    const bite = $('#s4Bite');
    bite.style.opacity = String(0.15 + pb * 0.85);
    bite.style.clipPath = `inset(0 0 ${(1 - pb) * 100}% 0)`;
    bite.style.transform = `translateY(${(1 - pb) * 26}px) scale(${lerp(1.04, 1, pb) * (1 + en.low * 0.011)})`;

    const pc = ease.outCubic(seg(local, 0.45, 0.98));
    $('#s4Cn').style.opacity = String(pc);
    $('#s4Cn').style.transform = `translateX(${(1 - pc) * -40}px)`;
    const rule = $('.s4-rule');
    rule.style.transform = `scaleX(${ease.outCubic(seg(local, 0.35, 0.9))})`;

    const stack = $('#s4Stack');
    stack.style.opacity = String(pb);
    const p = ease.outCubic(seg(local, 0.08, 0.9));
    const t1 = ease.outCubic(seg(local, 0, 5.6));
    const relax = ease.inOut(seg(local, 9.42, 10.3)) * (1 - ease.inOut(seg(local, 12.95, 13.4)));
    const push = ease.inOut(seg(local, 13.0, 14.0));
    const ry = lerp(-22, -8, t1) + relax * 4 - push * 1.5 + Math.sin(local * 0.36) * 0.8;
    const rx = lerp(5, 2, t1) + Math.cos(local * 0.32) * 0.4;
    const main = $('#s4Main');
    main.style.transform = `translate3d(${(1 - p) * 90 + Math.sin(local * 0.4) * 5}px, ${(1 - p) * 26 + Math.sin(local * 0.47) * 4}px, 0) rotateY(${ry}deg) rotateX(${rx}deg)`;
    const back = $('.s4-back');
    back.style.opacity = String(0.55 * p);
    back.style.transform = `translate3d(${Math.sin(local * 0.28) * 10}px, ${Math.sin(local * 0.44) * 6 - 12}px, -120px) rotateY(${ry - 7}deg) rotateX(${rx}deg)`;
    const pmini = ease.outCubic(seg(local, 0.35, 1.05));
    const mini = $('#s4Mini');
    mini.style.opacity = String(pmini);
    mini.style.transform = `translate3d(${Math.sin(local * 0.5 + 1) * 8}px, ${(1 - pmini) * 50 + Math.sin(local * 0.46) * 4}px, ${70 + Math.sin(local * 0.5) * 10}px) rotateY(${lerp(-28, -14, pmini) + Math.sin(local * 0.34) * 1.2}deg) rotateZ(${lerp(-4, -1.5, pmini)}deg)`;
    const pr = ease.outCubic(seg(local, 0.25, 1.0));
    const rb = $('#s4Redbar');
    rb.style.opacity = String(pr);
    rb.style.transform = `scaleY(${lerp(0.2, 1, pr) + en.low * 0.025})`;

    const i1 = clamp(1 - (local - 6.0) / 0.55);
    const i2 = clamp((local - 6.0) / 0.55) - clamp((local - 12.2) / 0.55);
    const i3 = clamp((local - 12.2) / 0.55);
    $('.s4-img.i1').style.opacity = String(clamp(i1));
    $('.s4-img.i2').style.opacity = String(clamp(i2));
    $('.s4-img.i3').style.opacity = String(clamp(i3));
  }

  function renderS5(local, time) {
    local = clamp(local, 0, 14.66);
    $('#cam5').style.transform = `translate3d(0,0,0) scale(${lerp(1.008, 1, ease.outCubic(seg(local, 0, 3)))})`;
    block($('#s5B1'), local, 0, 2.92, { inDur: 0.42, outDur: 0.14 });
    block($('#s5B2'), local, 3.10, 6.28, { inDur: 0.42, outDur: 0.1 });
    block($('#s5B3'), local, 6.42, 9.78, { inDur: 0.4, outDur: 0.1 });
    block($('#s5B4'), local, 9.94, 13.24, { inDur: 0.4, outDur: 0.1 });
    block($('#s5B5'), local, 13.42, 14.66, { inDur: 0.38, outDur: 0.08 });

    const a = $('#s5BgA'), b = $('#s5BgB');
    const cb = ease.inOut(seg(local, 6.0, 6.8));
    b.style.opacity = String(cb);
    a.style.transform = `scale(${lerp(1.07, 1.0, ease.outCubic(seg(local, 0, 8)))}) translate3d(${lerp(26, -26, seg(local, 0, 8))}px, 0, 0)`;
    b.style.transform = `scale(${lerp(1.08, 1.01, ease.outCubic(seg(local, 6.0, 14.66)))}) translate3d(${lerp(-16, 20, seg(local, 6, 14.66))}px, 0, 0)`;

    const strip = $('#s5Strip');
    const ps = ease.outCubic(seg(local, 0.3, 1.1));
    strip.style.opacity = String(ps);
    const t1 = ease.outCubic(seg(local, 0, 5.5));
    strip.style.transform = `translate3d(0, ${(1 - ps) * 46 + Math.sin(local * 0.55) * 4}px, 0) rotateY(${lerp(-16, -4, t1)}deg) rotateX(${lerp(6, 2, t1)}deg)`;
    const cards = $$('.s5-card', strip);
    cards.forEach((c, i) => {
      const pp = ease.outCubic(seg(local, 0.3 + i * 0.12, 1.1 + i * 0.12));
      c.style.opacity = String(pp);
      c.style.transform = `translate3d(0, ${(1 - pp) * 60}px, ${(1 - pp) * -60 + Math.sin(local * 0.5 + i) * 7}px) rotateY(${lerp(-16, 0, pp) + Math.sin(local * 0.35 + i) * 1.2}deg)`;
    });
  }

  function renderS6(local, time) {
    local = clamp(local, 0, 16.91);
    $('#cam6').style.transform = `translate3d(0,0,0) scale(${lerp(1.01, 1, ease.outCubic(seg(local, 0, 2.2)))})`;

    const travel = local * 0.30 + 0.28 * (1 - Math.exp(-local * 0.9));
    tunnelFrames.forEach((f, i) => {
      let phase = ((travel + i / tunnelFrames.length) % 1 + 1) % 1;
      const z = lerp(-1150, 280, phase);
      const edge = Math.min(1, phase / 0.08, (1 - phase) / 0.10);
      f.style.opacity = String(clamp((0.24 + 0.52 * Math.pow(Math.sin(Math.PI * phase), 1.15)) * edge, 0, 0.78));
      f.style.transform = `translate3d(${Math.sin(i * 1.9) * 70 + Math.sin(local * 0.25 + i) * 10}px, ${Math.cos(i * 1.4) * 36}px, ${z}px) rotateY(${(i % 2 ? 1 : -1) * 6 + Math.sin(local * 0.2 + i) * 1.5}deg) rotateX(${Math.cos(i * 1.1) * 2}deg)`;
    });

    block($('#s6Intro'), local, 0, 2.80, { inDur: 0.42, outDur: 0.12 });
    const stats = [
      { el: $('#s6Stat1'), a: 2.94, b: 7.71, final: 135 },
      { el: $('#s6Stat2'), a: 7.71, b: 12.51, final: 742507 },
      { el: $('#s6Stat3'), a: 12.51, b: 16.91, final: 415743 },
    ];
    stats.forEach(st => {
      const active = local >= st.a - 0.001 && local < st.b - 0.001;
      st.el.classList.toggle('active', active);
      if (!active) return;
      const age = local - st.a;
      const pIn = ease.outCubic(clamp(age / 0.42));
      const pCount = ease.outCubic(clamp(age / 0.95));
      const num = st.el.querySelector('.stat-num');
      num.textContent = fmtInt(st.final * pCount);
      num.style.opacity = String(pIn);
      num.style.clipPath = `inset(0 0 ${(1 - pIn) * 100}% 0)`;
      num.style.transform = `translate3d(0, ${(1 - pIn) * 38}px, 0) rotateY(${(1 - pIn) * 5}deg)`;
      const kick = st.el.querySelector('.stat-kicker');
      const pk = ease.outCubic(seg(age, 0, 0.35));
      kick.style.opacity = String(pk);
      kick.style.transform = `translateX(${(1 - pk) * -18}px)`;
      const label = st.el.querySelector('.stat-label');
      const pl = ease.outCubic(seg(age, 0.28, 0.7));
      label.style.opacity = String(pl);
      label.style.transform = `translateX(${(1 - pl) * -22}px)`;
      const copy = st.el.querySelector('.stat-copy');
      const pc = ease.outCubic(seg(age, 0.48, 0.95));
      copy.style.opacity = String(pc);
      copy.style.transform = `translateY(${(1 - pc) * 10}px)`;
      const mini = st.el.querySelector('.stat-mini');
      if (mini) {
        const pm = ease.outCubic(seg(age, 0.4, 0.8));
        mini.style.opacity = String(pm);
        mini.style.transform = `translateX(${(1 - pm) * -16}px)`;
      }
    });
    const railActive = local >= 2.94 && local < 7.71 ? 0 : local >= 7.71 && local < 12.51 ? 1 : local >= 12.51 && local < 16.91 ? 2 : -1;
    $$('#s6Rail i').forEach((tick, i) => tick.classList.toggle('active', i === railActive));
  }

  function renderS6b(local, time) {
    local = clamp(local, 0, 9.59);
    $('#cam6b').style.transform = `translate3d(0,0,0) scale(${lerp(1.012, 1, ease.outCubic(seg(local, 0, 2.2)))})`;
    block($('#s6bA'), local, 0, 4.18, { inDur: 0.42, outDur: 0.1 });
    block($('#s6bB'), local, 4.38, 9.59, { inDur: 0.44, outDur: 0.1 });

    const note = $('#s6bNote');
    const pn = ease.outCubic(seg(local, 0.35, 1.0));
    note.style.opacity = String(pn);
    note.style.transform = `translateY(${(1 - pn) * 12}px)`;

    const receipt = $('#receipt');
    const pr = ease.outCubic(seg(local, 0.30, 0.74));
    receipt.style.opacity = String(clamp(0.05 + pr * 0.95, 0, 1));
    receipt.style.transform = `translate3d(0, ${(1 - pr) * -40}px, 0) rotateY(${lerp(-15, -4, pr) + Math.sin(local * 0.45) * 0.45}deg) rotateX(${lerp(2.2, 0.4, pr)}deg)`;
    const rows = $$('.r-row', receipt);
    rows.forEach((row, i) => {
      const p = ease.outCubic(seg(local, 0.78 + i * 0.30, 1.14 + i * 0.30));
      row.style.opacity = String(p);
      row.style.transform = `translateX(${(1 - p) * -14}px)`;
    });
  }

  function renderS7(time) {
    let activeIdx = -1;
    SHOTS.forEach((s, i) => {
      const on = time >= s.start - 1e-6 && time < s.end - 1e-6;
      const el = $(`.shot[data-shot="${s.key}"]`);
      el.classList.toggle('active', on);
      if (on) activeIdx = i;
    });
    if (activeIdx >= 0) {
      const s = SHOTS[activeIdx];
      state.activeShot = s.key;
      s.render(Math.max(0, time - s.start), time);
    }
  }

  function renderShotA(local) {
    const dur = 4.82;
    const wrap = $('.s7-a');
    wrap.style.transform = `scale(${lerp(1, 1.012, ease.inOut(seg(local, 0, dur)))})`;
    block($('.sa-copy'), local, 0, dur, { inDur: 0.4, outDur: 0.1 });
    const p = ease.outCubic(seg(local, 0.05, 0.78));
    const main = $('#saMain');
    main.style.opacity = String(p);
    main.style.transform = `perspective(1500px) translate3d(${(1 - p) * 120 + Math.sin(local * 0.42) * 5}px, ${(1 - p) * 36 + Math.sin(local * 0.5) * 4}px, 0) rotateY(${lerp(-32, -11, p) + Math.sin(local * 0.32) * 1.1}deg) rotateX(${lerp(7, 2, p)}deg)`;
    const p2 = ease.outCubic(seg(local, 0.32, 0.98));
    const small = $('#saSmall');
    small.style.opacity = String(p2);
    small.style.transform = `perspective(1300px) translate3d(${Math.sin(local * 0.5 + 1) * 6}px, ${(1 - p2) * 54 + Math.sin(local * 0.44) * 4}px, 90px) rotateY(${lerp(-30, -11, p2) + Math.sin(local * 0.34) * 1.2}deg) rotateZ(${lerp(-4, -1, p2)}deg)`;
  }

  function renderShotB(local, time) {
    const dur = 6.2;
    const wrap = $('.s7-b');
    wrap.style.transform = `scale(${lerp(1.0, 1.012, ease.inOut(seg(local, 0, dur)))})`;
    block($('#sbA'), local, 0, 3.96, { inDur: 0.36, outDur: 0.1 });
    block($('#sbB'), local, 4.12, 6.2, { inDur: 0.42, outDur: 0.08 });
    const p = ease.outCubic(seg(local, 0.08, 0.8));
    const ph = $('#sbPhoto');
    ph.style.opacity = String(p);
    ph.style.transform = `perspective(1500px) translate3d(${(1 - p) * 110}px, ${(1 - p) * 30 + Math.sin(local * 0.5) * 4}px, 0) rotateY(${lerp(-26, -7, p) + Math.sin(local * 0.36) * 1.0}deg) rotateX(${lerp(5, 1.4, p)}deg)`;
  }

  function renderShotC(local, time) {
    const dur = 6.56;
    const wrap = $('.s7-c');
    wrap.style.transform = `scale(${lerp(1.0, 1.01, ease.inOut(seg(local, 0, dur)))})`;
    block($('#scA'), local, 0, 3.52, { inDur: 0.4, outDur: 0.1 });
    block($('#scB'), local, 3.66, 6.56, { inDur: 0.42, outDur: 0.08 });
    const bg = $('#scBg');
    bg.style.transform = `translate3d(${lerp(22, -20, seg(local, 0, dur))}px, 0, 0) scale(${lerp(1.04, 1.13, ease.inOut(seg(local, 0, dur)))})`;
  }

  function renderShotD(local, time) {
    const dur = 6.84;
    const wrap = $('.s7-d');
    wrap.style.transform = `scale(${lerp(1.0, 1.01, ease.inOut(seg(local, 0, dur)))})`;
    block($('#sdA'), local, 0, 2.74, { inDur: 0.38, outDur: 0.1 });
    block($('#sdB'), local, 2.88, 6.84, { inDur: 0.42, outDur: 0.08 });
    const grid = $('#sdGrid');
    const pg = ease.outCubic(seg(local, 0.05, 0.9));
    grid.style.opacity = String(pg);
    const ry = lerp(-18, -7, ease.outCubic(seg(local, 0, 4.5))) + Math.sin(local * 0.32) * 0.7;
    const rx = lerp(6, 2.2, ease.outCubic(seg(local, 0, 4.5)));
    grid.style.transform = `perspective(1500px) translate3d(${(1 - pg) * 70}px, ${(1 - pg) * 24 + Math.sin(local * 0.45) * 4}px, 0) rotateY(${ry}deg) rotateX(${rx}deg)`;
    $$('.sd-tile', grid).forEach((tile, i) => {
      const dir = i % 2 === 0 ? -1 : 1;
      tile.style.transform = `translate3d(${Math.sin(local * 0.35 + i) * 4}px, ${Math.cos(local * 0.4 + i) * 3}px, ${Math.sin(local * 0.3 + i * 1.7) * 10 + dir * 2}px)`;
    });
  }

  function renderShotE(local, time) {
    const dur = 3.56;
    const wrap = $('.s7-e');
    wrap.style.transform = `scale(${lerp(1.0, 1.018, ease.inOut(seg(local, 0, dur)))})`;
    block($('.se-copy'), local, 0, dur, { inDur: 0.42, outDur: 0.08 });
    const p = ease.outCubic(seg(local, 0.03, 0.85));
    const mark = $('#seMark');
    mark.style.opacity = String(p);
    mark.style.transform = `perspective(1300px) translate3d(${(1 - p) * 90}px, ${(1 - p) * 32}px, 0) rotateY(${lerp(-36, -9, p) + Math.sin(local * 0.5) * 1.2}deg) rotateX(${lerp(8, 2.5, p)}deg)`;
    const frames = $$('.se-tile', mark);
    frames.forEach((f, i) => {
      const z = [42, -18][i] * p;
      f.style.transform = `translateZ(${z + Math.sin(local * 0.5 + i) * 5}px) rotateZ(${lerp(i === 0 ? -4 : 4, 0, p)}deg)`;
    });
  }

  function renderS8(local, time) {
    local = clamp(local, 0, DUR - 147);
    $('#cam8').style.transform = `translate3d(0,0,0) scale(${lerp(1.022, 1, ease.outCubic(seg(local, 0, 2.6)))})`;
    const pn = ease.outCubic(seg(local, 0.02, 0.42));
    $('#s8Next').style.opacity = String(pn);
    $('#s8Next').style.transform = `translateY(${(1 - pn) * 12}px)`;
    const py = ease.outCubic(seg(local, 0.08, 0.64));
    const year = $('#s8Year');
    year.style.opacity = String(0.2 + py * 0.8);
    year.style.clipPath = `inset(0 0 ${(1 - py) * 100}% 0)`;
    year.style.transform = `translateY(${(1 - py) * 34}px)`;
    const pt = ease.outCubic(seg(local, 0.34, 0.74));
    $('#s8Tagline').style.opacity = String(pt);
    $('#s8Tagline').style.transform = `translateY(${(1 - pt) * 12}px)`;

    const pm = ease.outCubic(seg(local, 0.18, 0.78));
    const mark = $('#s8Mark');
    mark.style.opacity = String(pm);
    mark.style.transform = `translateY(${(1 - pm) * 30}px) rotateY(${lerp(-34, -10, pm) + Math.sin(local * 0.45) * 1.4}deg) rotateX(${lerp(5, 1.5, pm)}deg)`;
    const pb = ease.outCubic(seg(local, 0.28, 0.86));
    const brand = $('#s8Brand');
    brand.style.opacity = String(pb);
    brand.style.transform = `translateX(${(1 - pb) * 24}px)`;
    const pu = ease.outCubic(seg(local, 0.40, 0.96));
    const url = $('#s8Url');
    url.style.opacity = String(pu);
    url.style.transform = `translateY(${(1 - pu) * 18}px)`;
    const pc = ease.outCubic(seg(local, 0.58, 0.98));
    $('#s8Credits').style.opacity = String(pc);
    $('#s8Credits').style.transform = `translateY(${(1 - pc) * 8}px)`;
  }

  const RENDERERS = { s0: renderS0, s1: renderS1, s2: renderS2, s3: renderS3, s4: renderS4, s5: renderS5, s6: renderS6, s6b: renderS6b, s8: renderS8 };

  /* ------------------------------------------------------------------ */
  /* global compositor: scenes, cuts, HUD, lyrics                        */
  /* ------------------------------------------------------------------ */
  function overlapCut(c, type) {
    return c.type === type;
  }

  function applySceneCuts(scene, time) {
    const idx = SCENES.indexOf(scene);
    let transform = 'none';
    let opacity = 1;
    let found = false;
    const prevCut = idx > 0 ? CUTS.find(c => Math.abs(c.t - scene.start) < 1e-6 && overlapCut(c, c.type) && (c.type === 'whip' || c.type === 'zoom')) : null;
    const nextCut = idx < SCENES.length - 1 ? CUTS.find(c => Math.abs(c.t - scene.end) < 1e-6 && (c.type === 'whip' || c.type === 'zoom')) : null;
    if (prevCut && time >= prevCut.t - prevCut.d / 2 - 1e-6 && time <= prevCut.t + prevCut.d / 2 + 1e-6) {
      const p = clamp((time - (prevCut.t - prevCut.d / 2)) / prevCut.d);
      found = true;
      if (prevCut.type === 'whip') {
        transform = `translate3d(${(1 - ease.inOut(p)) * 100}%, 0, 0)`;
      } else {
        const s = lerp(0.68, 1, ease.outCubic(p));
        transform = `scale(${s})`;
        // The old scene is already black under the zoom at the midpoint;
        // the new scene only becomes visible after the cut. This keeps text
        // from two scenes from ever sharing the same visible frame.
        opacity = clamp((p - 0.5) / 0.32);
      }
    }
    if (nextCut && time >= nextCut.t - nextCut.d / 2 - 1e-6 && time <= nextCut.t + nextCut.d / 2 + 1e-6) {
      const p = clamp((time - (nextCut.t - nextCut.d / 2)) / nextCut.d);
      found = true;
      if (nextCut.type === 'whip') {
        transform = `translate3d(${-ease.inOut(p) * 100}%, 0, 0)`;
      } else {
        transform = `scale(${1 + ease.inOut(p) * 0.55})`;
        opacity = 1 - ease.inCubic(clamp((p - 0.12) / 0.38));
      }
    }
    if (!found) { transform = 'none'; opacity = 1; }
    scene.el.style.transform = transform;
    scene.el.style.opacity = String(opacity);
  }

  function renderScenes(time) {
    const baseIdx = (() => {
      let b = 0;
      for (let i = 0; i < SCENES.length; i++) if (time >= SCENES[i].start - 1e-6) b = i;
      return b;
    })();
    state.baseIdx = baseIdx;
    const visibleIds = new Set();

    for (const s of SCENES) {
      let vis = (time >= s.start - 1e-6 && time < s.end - 1e-6);
      if (s.id === 's8') vis = (time >= s.start - 1e-6 && time <= DUR + 1e-6);
      if (!vis) {
        // pre-roll / post-roll for sliding & zooming scene cuts
        const cIn = CUTS.find(c => Math.abs(c.t - s.start) < 1e-6 && (c.type === 'whip' || c.type === 'zoom'));
        const cOut = CUTS.find(c => Math.abs(c.t - s.end) < 1e-6 && (c.type === 'whip' || c.type === 'zoom'));
        if (cIn && time >= cIn.t - cIn.d / 2 - 1e-6 && time <= cIn.t + cIn.d / 2 + 1e-6) vis = true;
        if (cOut && time >= cOut.t - cOut.d / 2 - 1e-6 && time <= cOut.t + cOut.d / 2 + 1e-6) vis = true;
      }
      s.el.classList.toggle('visible', vis);
      if (!vis) continue;
      visibleIds.add(s.id);
      applySceneCuts(s, time);
    }

    // cover-wipe transitions
    let fxType = '';
    let fxCut = null;
    for (const c of CUTS) {
      if ((c.type === 'sweep' || c.type === 'tiles' || c.type === 'blind') && Math.abs(time - c.t) <= c.d / 2 + 1e-6) { fxType = c.type; fxCut = c; break; }
    }
    const fx = $('#fx');
    if (fxType) {
      const p = clamp((time - (fxCut.t - fxCut.d / 2)) / fxCut.d);
      fx.dataset.type = fxType;
      if (fxType === 'sweep') {
        const sweep = $('.fx-sweep');
        const x = p < 0.5 ? (1 - ease.outCubic(p * 2)) * 102 : -ease.inCubic((p - 0.5) * 2) * 102;
        sweep.style.transform = `translateX(${x}%)`;
      } else if (fxType === 'tiles') {
        const grow = p < 0.5 ? ease.outCubic(p * 2) : 1 - ease.inCubic((p - 0.5) * 2);
        $$('.fx-tiles i').forEach((tile, i) => {
          tile.style.transformOrigin = p < 0.5 ? '50% 100%' : '50% 0%';
          tile.style.transform = `scaleY(${grow})`;
        });
      } else if (fxType === 'blind') {
        const grow = p < 0.5 ? ease.outCubic(p * 2) : 1 - ease.inCubic((p - 0.5) * 2);
        $$('.fx-blind i').forEach((row) => {
          row.style.transformOrigin = p < 0.5 ? '0% 50%' : '100% 50%';
          row.style.transform = `scaleX(${grow})`;
        });
      }
    } else {
      fx.dataset.type = '';
    }

    // camera flashes at structural hits
    let flash = 0;
    for (const f of FLASHES) {
      const age = time - f.t;
      if (age >= 0 && age <= f.d) flash = Math.max(flash, f.a * (1 - age / f.d));
    }
    $('#flash').style.opacity = String(flash);

    // render visible scenes
    for (const s of SCENES) {
      if (!visibleIds.has(s.id)) continue;
      const local = clamp(time - s.start, 0, s.end - s.start);
      if (s.id === 's7') {
        renderS7(time);
      } else if (RENDERERS[s.id]) {
        RENDERERS[s.id](local, time);
      }
    }
    state.visibleIds = visibleIds;
  }

  function renderHud(time, baseScene) {
    const stamp = $('#topClock');
    const tt = fmt(time);
    if (state.lastClock !== tt) { stamp.textContent = tt; state.lastClock = tt; }
    if (state.lastModule !== baseScene.label) { $('#topModule').textContent = baseScene.label; state.lastModule = baseScene.label; }

    // audio level meter
    const en = E(time);
    eqBars.forEach((bar, i) => {
      const band = i < 5 ? en.low : i < 11 ? en.mid : en.high;
      const v = clamp(band * 0.78 + en.energy * 0.22 + Math.sin(time * 2.1 + i * 0.9) * 0.025, 0, 1);
      bar.style.height = `${Math.round(4 + v * 30)}px`;
      bar.style.opacity = String(0.55 + v * 0.45);
    });

    // route
    const station = baseScene.station;
    routeMarks.forEach((m, i) => {
      m.classList.toggle('active', i === station);
      m.classList.toggle('done', i < station);
    });
    const pct = clamp(time / DUR) * 100;
    $('#routeFill').style.width = pct + '%';
    $('#routeHead').style.left = pct + '%';

    // bottom player progress
    const sf = clamp(time / DUR) * 100;
    $('#scrubFill').style.width = sf + '%';
    $('#scrubHead').style.left = sf + '%';
    const tc = fmt(time, false);
    if (state.lastTimeText !== tc) { $('#timeCur').textContent = tc; state.lastTimeText = tc; }
    scrub.setAttribute('aria-valuenow', String(Math.round(time)));
    scrub.setAttribute('aria-valuetext', `${fmt(time, false)} / 02:30`);
  }

  function render(time) {
    time = clamp(time, 0, DUR);
    state.t = time;
    renderScenes(time);
    const base = SCENES[state.baseIdx];
    renderLyrics(time, base.id);
    showTyped(time);
    renderHud(time, base);
    if (!state.capture) syncVideos(time);
  }

  /* ------------------------------------------------------------------ */
  /* video elements in the HTML film                                    */
  /* ------------------------------------------------------------------ */
  function videoTarget(v, time) {
    const scene = SCENES.find(s => s.id === v.scene);
    const local = Math.max(0, time - scene.start);
    const dur = Number.isFinite(v.el.duration) && v.el.duration > 0 ? v.el.duration : v.fallback;
    let x = local + v.voffset;
    x = ((x % dur) + dur) % dur;
    return clamp(x, 0, Math.max(0, dur - 0.025));
  }

  function syncVideos(time) {
    for (const v of videoItems) {
      const scene = SCENES.find(s => s.id === v.scene);
      const visible = state.visibleIds.has(v.scene) && time >= scene.start - 0.1 && time < scene.end + 0.1;
      if (!visible) { if (!v.el.paused) v.el.pause(); continue; }
      const target = videoTarget(v, time);
      if (!state.playing || state.dragging) {
        if (v.el.readyState >= 1) {
          if (Math.abs(v.el.currentTime - target) > 0.025) { try { v.el.currentTime = target; } catch (e) {} }
        }
        if (!v.el.paused) v.el.pause();
      } else {
        if (v.el.paused) {
          try { v.el.currentTime = target; } catch (e) {}
          const pr = v.el.play(); if (pr && pr.catch) pr.catch(() => {});
        } else if (v.el.readyState >= 2 && Math.abs(v.el.currentTime - target) > 0.24) {
          try { v.el.currentTime = target; } catch (e) {}
        }
      }
    }
  }

  function waitVideoReady(v, timeout = 3000) {
    return new Promise(resolve => {
      if (v.readyState >= 2) return resolve();
      let done = false;
      const finish = () => { if (done) return; done = true; v.removeEventListener('loadeddata', finish); v.removeEventListener('error', finish); resolve(); };
      v.addEventListener('loadeddata', finish, { once: true });
      v.addEventListener('error', finish, { once: true });
      setTimeout(finish, timeout);
      try { v.load(); } catch (e) {}
    });
  }

  async function seekVideosForCapture(time) {
    const jobs = [];
    for (const v of videoItems) {
      const scene = SCENES.find(s => s.id === v.scene);
      const visible = state.visibleIds.has(v.scene) && time >= scene.start - 0.05 && time < scene.end + 0.05;
      if (!v.el.paused) v.el.pause();
      if (!visible) continue;
      const target = videoTarget(v, time);
      if (v.el.readyState >= 2 && Math.abs(v.el.currentTime - target) < 0.005) continue;
      jobs.push(new Promise(resolve => {
        let done = false;
        const finish = () => { if (done) return; done = true; v.el.removeEventListener('seeked', finish); resolve(); };
        v.el.addEventListener('seeked', finish, { once: true });
        try { v.el.currentTime = target; } catch (e) { finish(); }
        setTimeout(finish, 650);
      }));
    }
    await Promise.all(jobs);
  }

  /* ------------------------------------------------------------------ */
  /* events / playback                                                  */
  /* ------------------------------------------------------------------ */
  function updatePlayButton() {
    const ico = btnPlay.querySelector('span');
    if (ico) ico.className = state.playing ? 'ico-pause' : 'ico-play';
    btnPlay.setAttribute('aria-label', state.playing ? '暂停' : '播放');
  }

  function setGate(open) {
    gate.classList.toggle('hidden', !open);
    document.body.classList.toggle('gate-open', open);
  }

  /* ------------------------------------------------------------------ */
  /* content preload gate (delivery.js): nothing plays until every asset */
  /* has been downloaded and decoded                                     */
  /* ------------------------------------------------------------------ */
  const preload = window.NCMPreload || null;
  const gatePlayBtn = $('#gatePlay');
  const gatePlayHtml = gatePlayBtn ? gatePlayBtn.innerHTML : '';
  let gateMode = '';

  function filmReady() { return state.capture || !preload || preload.state.ready; }

  function syncLoadUI() {
    if (!preload || state.capture) return;
    const s = preload.state;
    const root = document.documentElement;
    root.classList.toggle('film-loading', s.phase === 'loading' || s.phase === 'idle');
    root.classList.toggle('film-error', s.phase === 'error');
    root.classList.toggle('film-ready', s.phase === 'ready');
    if (!gatePlayBtn) return;
    if (s.phase === 'ready') {
      if (gateMode !== 'ready') { gatePlayBtn.innerHTML = gatePlayHtml; gateMode = 'ready'; }
    } else if (s.phase === 'error') {
      if (gateMode !== 'error') {
        gatePlayBtn.innerHTML = '<span class="ico-play"></span><b>加载失败</b><small>点击重试</small>';
        gateMode = 'error';
      }
    } else {
      if (gateMode !== 'loading') {
        gatePlayBtn.innerHTML = '<span class="ico-play"></span><b>加载中</b><small>0%</small>';
        gateMode = 'loading';
      }
      const small = gatePlayBtn.querySelector('small');
      if (small) small.textContent = s.percent + '%';
    }
  }

  function beginPreload() {
    if (!preload) return;
    preload.onUpdate(syncLoadUI);
    syncLoadUI();
    preload.start();
  }

  function safeSetAudio(t) {
    if (audio.readyState >= 1) {
      try { audio.currentTime = Math.max(0, Math.min(AUDIO_DUR - 0.005, t)); } catch (e) {}
    }
  }

  function startPlayback(at = 0) {
    if (!filmReady()) return false;
    at = clamp(at, 0, DUR - 0.02);
    if (at >= DUR - 0.04) at = 0;
    setGate(false);
    state.started = true;
    state.playing = true;
    state.t = at;
    state.anchorT = at;
    state.anchorPerf = performance.now();
    state.audioFailed = false;
    if (!state.muted) safeSetAudio(at);
    else safeSetAudio(at);
    if (at < AUDIO_DUR - 0.03) {
      safeSetAudio(at);
      try {
        const pr = audio.play();
        if (pr && pr.catch) pr.catch(() => { state.audioFailed = true; });
      } catch (e) { state.audioFailed = true; }
    } else {
      try { audio.pause(); } catch (e) {}
    }
    render(at);
    updatePlayButton();
    return true;
  }

  function pausePlayback() {
    state.playing = false;
    try { audio.pause(); } catch (e) {}
    state.anchorT = state.t;
    state.anchorPerf = performance.now();
    updatePlayButton();
    render(state.t);
  }

  function resumePlayback() {
    if (!filmReady()) return false;
    if (state.t >= DUR - 0.04) { return startPlayback(0); }
    state.playing = true;
    state.anchorT = state.t;
    state.anchorPerf = performance.now();
    state.audioFailed = false;
    if (state.t < AUDIO_DUR - 0.03) {
      safeSetAudio(state.t);
      try {
        const pr = audio.play();
        if (pr && pr.catch) pr.catch(() => { state.audioFailed = true; });
      } catch (e) { state.audioFailed = true; }
    }
    updatePlayButton();
    render(state.t);
  }

  function togglePlayback() {
    if (!filmReady()) return;
    if (!state.started || !gate.classList.contains('hidden')) {
      if (gate.classList.contains('hidden')) return;
      startPlayback(0);
    } else if (state.playing) {
      pausePlayback();
    } else {
      resumePlayback();
    }
  }

  function seekTo(nt, fromUser = false) {
    if (!filmReady()) return;
    nt = clamp(nt, 0, DUR - 0.001);
    if (!state.started) {
      // A scrub before the gate is dismissed is treated as starting there.
      startPlayback(nt);
      return;
    }
    state.t = nt;
    state.anchorT = nt;
    state.anchorPerf = performance.now();
    if (!state.capture) {
      if (nt < AUDIO_DUR - 0.03) {
        safeSetAudio(nt);
        if (state.playing) {
          try { const pr = audio.play(); if (pr && pr.catch) pr.catch(() => { state.audioFailed = true; }); } catch (e) {}
        }
      } else {
        try { audio.pause(); } catch (e) {}
      }
    }
    render(nt);
    updatePlayButton();
  }

  function setScrubFromPointer(e) {
    const r = scrub.getBoundingClientRect();
    const x = clamp((e.clientX - r.left) / r.width);
    const nt = x * (DUR - 0.01);
    seekTo(nt, true);
  }

  function fullscreen() {
    const target = $('#app');
    if (!document.fullscreenElement) {
      const pr = target.requestFullscreen && target.requestFullscreen();
      if (pr && pr.catch) pr.catch(() => {});
    } else if (document.exitFullscreen) document.exitFullscreen();
  }

  function attachEvents() {
    $('#gatePlay').addEventListener('click', () => {
      if (preload && !state.capture) {
        if (preload.state.phase === 'error') { preload.retry(); return; }
        if (!preload.state.ready) return;
      }
      startPlayback(0);
    });
    $$('.gate-quick button').forEach(b => b.addEventListener('click', () => {
      if (!filmReady()) return;
      startPlayback(parseFloat(b.dataset.start) || 0);
    }));
    btnPlay.addEventListener('click', togglePlayback);
    btnMute.addEventListener('click', () => {
      state.muted = !state.muted;
      audio.muted = state.muted;
      btnMute.textContent = state.muted ? '开声' : '静音';
    });
    btnFull.addEventListener('click', fullscreen);

    scrub.addEventListener('pointerdown', e => {
      if (e.button !== undefined && e.button !== 0) return;
      state.dragging = true;
      scrub.setPointerCapture && scrub.setPointerCapture(e.pointerId);
      setScrubFromPointer(e);
      e.preventDefault();
    });
    scrub.addEventListener('pointermove', e => { if (state.dragging) setScrubFromPointer(e); });
    const endDrag = e => {
      if (!state.dragging) return;
      state.dragging = false;
      state.anchorT = state.t; state.anchorPerf = performance.now();
      if (state.playing) {
        if (state.t < AUDIO_DUR - 0.04) {
          safeSetAudio(state.t);
          try { const pr = audio.play(); if (pr && pr.catch) pr.catch(() => { state.audioFailed = true; }); } catch (err) {}
        } else {
          try { audio.pause(); } catch (err) {}
        }
      }
    };
    scrub.addEventListener('pointerup', endDrag);
    scrub.addEventListener('pointercancel', endDrag);

    document.addEventListener('keydown', e => {
      if (e.defaultPrevented) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayback();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        if (state.started) seekTo(state.t - 5, true);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        if (state.started) seekTo(state.t + 5, true);
      } else if (e.key === 'm' || e.key === 'M') {
        if (state.started) btnMute.click();
      } else if (e.key === 'f' || e.key === 'F') {
        fullscreen();
      } else if (/^[1-8]$/.test(e.key)) {
        if (state.started) seekTo(ROUTE_TIMES[parseInt(e.key, 10) - 1], true);
      } else if (e.code === 'Home') {
        if (state.started) seekTo(0, true);
      }
    });

    document.addEventListener('fullscreenchange', () => {
      btnFull.textContent = document.fullscreenElement ? '退出' : '全屏';
    });

    viewport.addEventListener('click', e => {
      if (!state.started) return;
      if (e.target.closest('#gate')) return;
      // Space / controls are enough; clicking the video frame toggles playback.
      togglePlayback();
    });

    audio.addEventListener('loadedmetadata', () => { state.audioReady = true; });
    audio.addEventListener('canplay', () => { state.audioReady = true; });
    audio.addEventListener('ended', () => { state.audioReady = true; });
    audio.addEventListener('error', () => { state.audioFailed = true; }, true);

    audio.addEventListener('loadedmetadata', () => {
      if (state.started && state.playing && state.t < AUDIO_DUR - 0.03 && !state.muted) {
        safeSetAudio(state.t);
        try { const pr = audio.play(); if (pr && pr.catch) pr.catch(() => { state.audioFailed = true; }); } catch (e) {}
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.started && state.playing) {
        if (!state.audioFailed && !audio.paused && audio.readyState >= 2 && audio.currentTime < AUDIO_DUR - 0.04) {
          state.anchorT = audio.currentTime;
          state.anchorPerf = performance.now();
          state.t = audio.currentTime;
        } else {
          state.anchorT = state.t;
          state.anchorPerf = performance.now();
        }
        render(state.t);
      }
    });

    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', fit);
  }

  /* ------------------------------------------------------------------ */
  /* layout + capture API + main loop                                   */
  /* ------------------------------------------------------------------ */
  function fit() {
    const s = viewport.clientWidth / 1920;
    stage.style.transform = `scale(${s})`;
  }

  function tick(now) {
    requestAnimationFrame(tick);
    if (!state.playing) return;
    let nt = state.anchorT + (now - state.anchorPerf) / 1000;
    const audioLive = !state.audioFailed && !state.audioReady ? false : (!state.audioFailed && audio.readyState >= 2 && !audio.paused && !audio.ended && audio.currentTime > 0 && audio.currentTime < AUDIO_DUR - 0.04);
    if (audioLive) {
      const drift = nt - audio.currentTime;
      if (Math.abs(drift) > 0.10) {
        nt = audio.currentTime;
        state.anchorT = nt;
        state.anchorPerf = now;
      }
    }
    if (nt >= DUR) {
      state.playing = false;
      state.t = DUR;
      state.anchorT = DUR;
      state.anchorPerf = now;
      try { audio.pause(); } catch (e) {}
      render(DUR);
      updatePlayButton();
      return;
    }
    state.t = Math.max(0, nt);
    state.anchorT = state.t;
    state.anchorPerf = now;
    render(state.t);
  }

  function init() {
    const params = new URLSearchParams(location.search);
    state.capture = params.get('capture') === '1';
    const embed = params.get('embed') === '1';
    if (state.capture) {
      document.body.classList.add('capture');
      setGate(false);
      audio.preload = 'none';
    } else if (embed) {
      document.body.classList.add('embed');
      setGate(false);
    } else {
      document.body.classList.add('gate-open');
    }
    attachEvents();
    updatePlayButton();
    fit();
    beginPreload();
    state.anchorT = 0;
    state.anchorPerf = performance.now();

    if (state.capture) {
      state.t = clamp(parseFloat(params.get('t') || '0') || 0, 0, DUR);
      render(state.t);
    } else {
      // Render a live frame behind the start gate, then wait for the gate click.
      state.t = 0;
      render(0);
      requestAnimationFrame(tick);
    }

    window.__seek = async function (nt) {
      if (!document.body.classList.contains('capture')) {
        document.body.classList.add('capture');
        state.capture = true;
        state.playing = false;
        state.started = false;
        try { audio.pause(); } catch (e) {}
        setGate(false);
        fit();
      }
      state.t = clamp(Number(nt) || 0, 0, DUR);
      render(state.t);
      await seekVideosForCapture(state.t);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      return state.t;
    };

    window.__renderOnly = function (nt) {
      if (!document.body.classList.contains('capture')) {
        document.body.classList.add('capture');
        state.capture = true;
        state.playing = false;
        state.started = false;
        try { audio.pause(); } catch (e) {}
        setGate(false);
        fit();
      }
      state.t = clamp(Number(nt) || 0, 0, DUR);
      render(state.t);
      return state.t;
    };

    window.__ready = (async () => {
      try { if (preload) await preload.start(); } catch (e) {}
      try {
        const lyricFam = getComputedStyle($('#lyricText') || document.body).fontFamily || '';
        const want = lyricFam.indexOf('NCM Source Han Serif CDN') >= 0 ? '"NCM Source Han Serif CDN"' : '"NCM Source Han Serif"';
        await document.fonts.load('600 54px ' + want);
        await document.fonts.load('700 54px ' + want);
        await document.fonts.ready;
      } catch (e) {}
      const imgs = $$('img');
      await Promise.all(imgs.map(im => (im.decode ? im.decode().catch(() => {}) : Promise.resolve())));
      await Promise.all(videoItems.map(v => waitVideoReady(v.el, 4000)));
      fit();
      if (state.capture) {
        const t0 = clamp(parseFloat(params.get('t') || '0') || 0, 0, DUR);
        await window.__seek(t0);
      }
      return true;
    })();

    // If a lyric line was built before the lyric font finished loading, re-fit it.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (state.inner && state.lyricBuiltFor >= 0) {
          fitLyric($('#lyricText'), state.inner);
          if (!state.capture) render(state.t);
        }
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* availability window: after 2027-02-16 23:59:59 (UTC+8) the film is  */
  /* retired. Skip init, expose no player, keep the retired notice.      */
  /* ------------------------------------------------------------------ */
  const expired = window.NCM_REVIEW_EXPIRED
    ? window.NCM_REVIEW_EXPIRED()
    : Date.now() > 1802793599000;
  if (expired) {
    document.documentElement.classList.add('review-expired');
    return;
  }

  /* ------------------------------------------------------------------ */
  /* embed bridge: lets the host page (2026 review modal) drive playback */
  /* ------------------------------------------------------------------ */
  window.NCMPlayer = {
    duration: DUR,
    getTime: () => state.t,
    isStarted: () => state.started,
    isPlaying: () => state.playing,
    isMuted: () => !!(state.muted || audio.muted),
    isAudioBlocked: () => !!state.audioFailed,
    start: at => startPlayback(at || 0),
    pause: () => pausePlayback(),
    resume: () => resumePlayback(),
    toggle: () => togglePlayback(),
    seek: t => seekTo(t, true),
    setMuted: m => { state.muted = !!m; audio.muted = !!m; },
    getLoad: () => {
      if (!preload) return { ready: true, phase: 'ready', error: false, percent: 100, failed: [], source: 'local' };
      const ls = preload.state;
      return {
        ready: !!ls.ready, phase: ls.phase, error: !!ls.error, percent: ls.percent,
        done: ls.done, count: ls.count, loadedBytes: ls.loadedBytes, totalBytes: ls.totalBytes,
        failed: ls.failed.slice(), source: ls.source
      };
    },
    retry: () => (preload ? preload.retry() : Promise.resolve(true))
  };

  // background playhead: always runs (cheap when paused) so the player is ready
  init();
})();
