/* ============================================================
   Nanbin Studio - Interaction scripts
   Content is rendered from SITE_DATA (data.js), text via i18n (i18n.js)
   ============================================================ */

'use strict';

/* Carousel position kept across re-renders (e.g. language switch) */
var currentSlideIndex = 0;
var revealStarted = false;

function plainText(html) {
  return String(html || '').replace(/<[^>]*>/g, '').trim();
}

function padIndex(n) {
  return (n < 10 ? '0' : '') + n;
}

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* ============================================================
   Render engine - rebuilds all dynamic content
   Called on "i18n:ready" and on every "i18n:change"
   ============================================================ */
function renderDynamic() {
  var D = SITE_DATA;
  var slides = Array.isArray(D.carousel) ? D.carousel : [];
  var total = slides.length;
  if (currentSlideIndex >= total) currentSlideIndex = 0;

  /* ---- Hero carousel slides (data-driven, no invented slides) ---- */
  var carousel = document.getElementById('carousel');
  var track = document.getElementById('carouselTrack');
  var indexEl = document.getElementById('carouselIndex');
  var barEl = document.getElementById('carouselProgressBar');

  var slidesHtml = slides.map(function (item, i) {
    var badge = item.badge ? '<div class="carousel-badge">' + window.t(item.badge) + '</div>' : '';
    var title = item.title ? '<h1 class="carousel-title">' + window.t(item.title) + '</h1>' : '';
    var desc = item.desc ? '<p class="carousel-desc">' + window.t(item.desc) + '</p>' : '';
    var btn1 = (item.btnText && item.btnLink)
      ? '<a href="' + item.btnLink + '" class="btn btn-primary">' + window.t(item.btnText) + '</a>' : '';
    var btn2 = (item.btn2Text && item.btn2Link)
      ? '<a href="' + item.btn2Link + '" class="btn btn-outline">' + window.t(item.btn2Text) + '</a>' : '';
    var actions = (btn1 || btn2) ? '<div class="carousel-actions">' + btn1 + btn2 + '</div>' : '';
    var alt = plainText(window.t(item.title || item.badge || ''));
    var media = item.image
      ? '<div class="carousel-media"><img src="' + item.image + '" alt="' + alt + '"' +
        (item.asset ? ' data-asset="' + item.asset + '"' : '') +
        (i === 0 ? ' fetchpriority="high"' : ' loading="lazy"') + '></div>' +
        '<div class="carousel-scrim" aria-hidden="true"></div>'
      : '';

    return '<div class="carousel-slide"' +
        ' role="group" aria-roledescription="slide" aria-label="' + window.t('hero.slide.aria', { i: i + 1 }) + '">' +
      media +
      '<div class="carousel-overlay"><div class="container"><div class="carousel-content">' +
        badge + title + desc + actions +
      '</div></div></div>' +
    '</div>';
  }).join('');

  track.innerHTML = slidesHtml;
  track.classList.add('instant');
  track.style.transform = 'translateX(-' + (currentSlideIndex * 100) + '%)';
  void track.offsetWidth; // commit position before re-enabling transitions
  track.classList.remove('instant');
  carousel.classList.toggle('single-slide', total <= 1);
  updateSlideState(currentSlideIndex, total, indexEl, barEl);

  /* ---- Carousel controls (initialised before other sections) ---- */
  initCarousel();

  /* Entrance: first slide text fades in upward on load / language switch */
  var activeSlide = track.children[currentSlideIndex];
  if (activeSlide) {
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { activeSlide.classList.add('active'); });
    });
  }

  /* ---- Showcase: wide editorial feature, missing visual left blank ---- */
  var showcaseGrid = document.getElementById('showcaseGrid');
  var showcases = Array.isArray(D.showcases) ? D.showcases : [];
  showcaseGrid.innerHTML = showcases.map(function (s) {
    var title = window.t(s.title);
    var mark = s.image
      ? '<img class="showcase-mark" src="' + s.image + '" alt=""' +
        (s.asset ? ' data-asset="' + s.asset + '"' : '') + ' loading="lazy">'
      : '';
    var desc = s.desc ? '<p class="showcase-desc">' + window.t(s.desc) + '</p>' : '';
    var tags = Array.isArray(s.tags) && s.tags.length
      ? '<div class="showcase-tags">' + s.tags.map(function (tag) {
          return '<span class="showcase-tag">' + window.t(tag) + '</span>';
        }).join('') + '</div>'
      : '';
    var visual = s.visual
      ? '<img src="' + s.visual + '" alt="' + title + '"' +
        (s.visualAsset ? ' data-asset="' + s.visualAsset + '"' : '') + ' loading="lazy">'
      : '';
    var inner =
      '<div class="showcase-info">' + mark +
        '<h3 class="showcase-title">' + title + '</h3>' +
        desc + tags +
      '</div>' +
      '<div class="showcase-visual">' + visual + '</div>';

    return s.link
      ? '<a href="' + s.link + '" class="showcase-feature" target="_blank" rel="noopener noreferrer">' + inner + '</a>'
      : '<article class="showcase-feature">' + inner + '</article>';
  }).join('');

  /* ---- Footer ---- */
  var footerGrid = document.getElementById('footerGrid');
  var footerBrandHtml =
    '<div class="footer-brand">' +
      '<a href="#" class="navbar-logo"><span class="logo-icon"><img src="' + assetUrl('logo.svg') + '" data-asset="logo.svg" alt="Nanbin Studio 图标"></span><span>Nanbin Studio</span></a>' +
      '<p>' + window.t(D.footer.desc) + '</p>' +
    '</div>';
  var footerColsHtml = (D.footer.cols || []).map(function (col) {
    return '<div class="footer-col">' +
      '<h4>' + window.t(col.title) + '</h4>' +
      (col.links || []).map(function (link) { return '<a href="' + link.href + '">' + window.t(link.text) + '</a>'; }).join('') +
    '</div>';
  }).join('');
  footerGrid.innerHTML = footerBrandHtml + footerColsHtml;

  bindAssetFallback();

  if (!revealStarted) {
    revealStarted = true;
    initReveal();
  }
}

/* ============================================================
   Image fallback: try each gh-proxy mirror, then local repo file
   ============================================================ */
function bindAssetFallback() {
  document.querySelectorAll('img[data-asset]:not([data-asset-bound])').forEach(function (img) {
    img.setAttribute('data-asset-bound', '1');
    img.addEventListener('error', function () {
      var name = img.getAttribute('data-asset');
      var step = parseInt(img.getAttribute('data-asset-step') || '0', 10) + 1;
      var next = assetUrl(name, step);
      img.setAttribute('data-asset-step', String(step));
      if (img.src !== next) img.src = next;
    });
  });
}

function updateSlideState(index, total, indexEl, barEl) {
  var slides = document.querySelectorAll('.carousel-slide');
  slides.forEach(function (slide, i) {
    var active = i === index;
    slide.setAttribute('aria-hidden', active ? 'false' : 'true');
    if ('inert' in slide) slide.inert = !active;
  });
  if (indexEl) indexEl.textContent = padIndex(index + 1) + ' / ' + padIndex(total);
  if (barEl) barEl.style.width = (total > 0 ? ((index + 1) / total * 100) : 0) + '%';
}

/* ============================================================
   Carousel controls (re-entrant: safe to call after re-render)
   ============================================================ */
function initCarousel() {
  var carousel = document.getElementById('carousel');
  var track = document.getElementById('carouselTrack');
  var prevBtn = document.getElementById('carouselPrev');
  var nextBtn = document.getElementById('carouselNext');
  var indexEl = document.getElementById('carouselIndex');
  var barEl = document.getElementById('carouselProgressBar');
  var total = document.querySelectorAll('.carousel-slide').length;
  var index = currentSlideIndex;
  var autoTimer = null;
  var stateTimers = [];
  var paused = false;
  var motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  if (!total) return;

  // Remove any legacy blurred backdrop layer
  var oldBg = document.querySelector('.carousel-bg');
  if (oldBg) oldBg.remove();

  function clearStateTimers() {
    stateTimers.forEach(clearTimeout);
    stateTimers = [];
  }

  function goTo(i) {
    if (total <= 1) return;
    if (i < 0) i = total - 1;
    if (i >= total) i = 0;
    var prev = index;
    if (prev === i) return;
    clearStateTimers();
    index = i;
    currentSlideIndex = i; // persist across re-renders
    var slides = document.querySelectorAll('.carousel-slide');
    var reduced = prefersReducedMotion();

    // Exit: previous slide text fades out upward
    slides[prev].classList.remove('active');
    slides[prev].classList.add('is-leaving');
    // Other slides reset to the starting position (below, transparent)
    slides.forEach(function (slide, j) {
      if (j !== prev && j !== index) slide.classList.remove('active', 'is-leaving');
    });

    // Track moves with a short delay so the exit is readable first
    track.style.transform = 'translateX(-' + (index * 100) + '%)';

    // Enter: next slide text fades in upward, staggered after the slide arrives
    slides[index].classList.remove('is-leaving', 'active');
    stateTimers.push(setTimeout(function () {
      slides[index].classList.add('active');
    }, reduced ? 0 : 280));
    stateTimers.push(setTimeout(function () {
      slides[prev].classList.remove('is-leaving');
    }, reduced ? 0 : 340));

    updateSlideState(index, total, indexEl, barEl);
  }

  function next() { goTo(index + 1); }
  function prev() { goTo(index - 1); }

  function canAutoplay() {
    return total > 1 && !paused && !document.hidden && !(motionQuery && motionQuery.matches);
  }
  function stopAuto() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
  }
  function startAuto() {
    stopAuto();
    if (canAutoplay()) autoTimer = setInterval(next, 5000);
  }
  function syncAuto() { if (canAutoplay()) startAuto(); else stopAuto(); }

  // Tear down the previous instance: static buttons and carousel survive re-renders
  if (track._carouselTeardown) track._carouselTeardown();

  var ac = new AbortController();
  var signal = ac.signal;

  if (total > 1) {
    nextBtn.addEventListener('click', next, { signal: signal });
    prevBtn.addEventListener('click', prev, { signal: signal });
  }

  // Keyboard: arrow keys when focus is inside the carousel
  carousel.addEventListener('keydown', function (e) {
    if (total <= 1) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
  }, { signal: signal });

  // Touch swipe (horizontal only, so vertical scrolling stays natural)
  var touchStartX = 0, touchStartY = 0;
  carousel.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { signal: signal, passive: true });
  carousel.addEventListener('touchend', function (e) {
    if (total <= 1 || !e.changedTouches.length) return;
    var dx = e.changedTouches[0].clientX - touchStartX;
    var dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) next(); else prev();
    }
  }, { signal: signal, passive: true });

  // Pause on hover, keyboard focus and hidden tab
  carousel.addEventListener('mouseenter', function () { paused = true; stopAuto(); }, { signal: signal });
  carousel.addEventListener('mouseleave', function () { paused = false; syncAuto(); }, { signal: signal });
  carousel.addEventListener('focusin', function () { paused = true; stopAuto(); }, { signal: signal });
  carousel.addEventListener('focusout', function (e) {
    if (!carousel.contains(e.relatedTarget)) { paused = false; syncAuto(); }
  }, { signal: signal });
  document.addEventListener('visibilitychange', syncAuto, { signal: signal });
  if (motionQuery && motionQuery.addEventListener) {
    motionQuery.addEventListener('change', syncAuto, { signal: signal });
  }

  track._carouselTeardown = function () {
    ac.abort();
    stopAuto();
    clearStateTimers();
  };

  startAuto();
}

/* ============================================================
   Scroll reveal (fires once per element)
   ============================================================ */
function initReveal() {
  if (prefersReducedMotion() || !('IntersectionObserver' in window)) return;
  var targets = document.querySelectorAll('.section-header, .showcase-feature, .footer-grid');
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.remove('reveal-pending');
      entry.target.classList.add('reveal-in');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -24px 0px' });

  targets.forEach(function (el) {
    el.classList.add('reveal-pending');
    observer.observe(el);
  });
}

/* ============================================================
   Navbar (static elements - bind once)
   ============================================================ */
(function navbar() {
  var navbar = document.getElementById('navbar');
  var toggle = document.getElementById('navToggle');
  var links = document.getElementById('navLinks');

  window.addEventListener('scroll', function () {
    navbar.classList.toggle('scrolled', window.scrollY > 50);
  }, { passive: true });

  toggle.addEventListener('click', function () {
    var isOpen = links.classList.toggle('open');
    toggle.classList.toggle('active');
    toggle.setAttribute('aria-expanded', isOpen);
  });

  links.querySelectorAll('a').forEach(function (link) {
    link.addEventListener('click', function () {
      links.classList.remove('open');
      toggle.classList.remove('active');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });
})();

/* ============================================================
   Smooth scrolling for anchor links
   ============================================================ */
document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
  anchor.addEventListener('click', function (e) {
    var targetId = this.getAttribute('href');
    if (targetId === '#') return;
    var target = document.querySelector(targetId);
    if (target) {
      e.preventDefault();
      var navHeight = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--nav-height'), 10) || 68;
      var top = target.getBoundingClientRect().top + window.pageYOffset - navHeight;
      window.scrollTo({ top: top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  });
});

/* ============================================================
   Bootstrap: first render waits for the i18n dictionary and runs
   exactly once; later language switches re-render via "i18n:change"
   ============================================================ */
var firstRenderDone = false;
function firstRender() {
  if (firstRenderDone) return;
  firstRenderDone = true;
  renderDynamic();
}
document.addEventListener('i18n:ready', firstRender);
document.addEventListener('i18n:change', function () {
  firstRenderDone = true; // a switch implies the first render already happened
  renderDynamic();
});
/* Defensive: if the ready event fired before main.js registered its listener
   (possible when fetch resolves from cache between synchronous scripts),
   render right away instead of waiting for an event that never comes */
if (window.i18nLang) firstRender();

console.log('%c Nanbin Studio %c Reshaping digital experiences with creativity and technology ',
  'background:#009E96;color:white;font-size:14px;font-weight:bold;padding:6px 10px;border-radius:4px 0 0 4px;',
  'background:#171C20;color:white;font-size:14px;padding:6px 10px;border-radius:0 4px 4px 0;');

/* ============================================================
   2026 Year in Review modal
   - Opens from the navbar button, auto-opens once per session
   - Renders the interactive "BITE!" HTML film in a same-origin iframe
     (review/film/) and drives it through its NCMPlayer bridge
   - Own control bar; in fullscreen it becomes a floating frosted-glass
     bar that auto-hides while the film is playing
   - Handles focus trap, Esc, scroll lock, fullscreen, language switches
   ============================================================ */
(function reviewModal() {
  var modal = document.getElementById('reviewModal');
  var dialog = document.getElementById('reviewDialog');
  if (!modal || !dialog) return;

  var frame = document.getElementById('reviewFrame');
  var stage = document.getElementById('reviewStage');
  var player = document.getElementById('reviewPlayer');
  var loading = document.getElementById('reviewLoading');
  var startBtn = document.getElementById('reviewStart');
  var startText = document.getElementById('reviewStartText');
  var startMeta = document.getElementById('reviewStartMeta');
  var toggleBtn = document.getElementById('reviewToggle');
  var muteBtn = document.getElementById('reviewMute');
  var fsBtn = document.getElementById('reviewFullscreen');
  var seek = document.getElementById('reviewSeek');
  var curEl = document.getElementById('reviewCurrent');
  var durEl = document.getElementById('reviewDuration');
  var openBtn = document.getElementById('reviewOpen');
  var closeNodes = modal.querySelectorAll('[data-review-close]');

  /* ---- Availability window: after 2027-02-16 23:59:59 (UTC+8) the review is
     retired. Hide the nav entry, skip auto-open and never load the film. ---- */
  var expired = window.NCM_REVIEW_EXPIRED
    ? window.NCM_REVIEW_EXPIRED()
    : Date.now() > 1802793599000;
  if (expired) {
    document.documentElement.classList.add('review-expired');
    if (openBtn) { openBtn.hidden = true; openBtn.setAttribute('aria-hidden', 'true'); }
    return;
  }

  var CHAPTERS = [0, 17.49, 32.80, 43.67, 59.00, 77.86, 92.52, 119.02, 147.00];
  var SEEN_KEY = 'ncm-review-2026-seen';
  var FALLBACK = {
    'review.play': '播放', 'review.replay': '重播', 'review.pause': '暂停',
    'review.mute': '静音', 'review.unmute': '取消静音',
    'review.loading': '加载中 {p}%', 'review.loadError': '加载失败', 'review.retry': '点击重试'
  };
  var lastFocus = null;
  var closeTimer = null;
  var fsIdleTimer = null;
  var rafId = null;
  var seeking = false;
  var pendingPlay = false;
  var autoplayIntent = false;
  var autoTriggered = false;
  var lastStateKey = '';
  var lastMotionKey = '';

  function label(key) {
    var text = window.t ? window.t(key) : key;
    return (text === key && FALLBACK[key]) ? FALLBACK[key] : text;
  }

  function loadLabel(key, params) {
    var text = window.t ? window.t(key, params) : key;
    if (text === key && FALLBACK[key]) {
      text = FALLBACK[key];
      if (params) Object.keys(params).forEach(function (k) {
        text = text.replace(new RegExp('\\{' + k + '\\}', 'g'), params[k]);
      });
    }
    return text;
  }

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* ---- Bridge to the film inside the iframe ---- */
  function getPlayer() {
    try {
      return (frame.contentWindow && frame.contentWindow.NCMPlayer) || null;
    } catch (err) {
      return null;
    }
  }

  function loadFilm() {
    if (frame.getAttribute('src')) return;
    if (loading) {
      loading.hidden = false;
      loading.classList.remove('is-determinate');
      loading.style.removeProperty('--pct');
    }
    frame.src = frame.getAttribute('data-src');
  }

  frame.addEventListener('load', function () {
    // The iframe document is in, but the film has not finished preloading its
    // assets (delivery.js). The frame loop starts playback only once the film
    // reports every asset ready - never before.
    if (!getPlayer()) {
      if (loading) loading.hidden = true;
      stage.classList.remove('is-loading');
      stage.classList.add('load-error');
      if (startText) startText.textContent = loadLabel('review.loadError');
      if (startMeta) startMeta.textContent = loadLabel('review.retry');
      return;
    }
    syncAll(true);
  });

  /* ---- Player state -> UI ---- */
  function snapshot() {
    var p = getPlayer();
    if (!p) return null;
    var dur = p.duration || 150.0167;
    var t = p.getTime() || 0;
    var started = !!p.isStarted();
    var playing = !!p.isPlaying();
    var load = p.getLoad ? p.getLoad() : null;
    return {
      dur: dur, t: t, started: started, playing: playing,
      ended: started && !playing && t >= dur - 0.05,
      muted: !!p.isMuted(),
      ready: load ? !!load.ready : true,
      loadError: load ? !!load.error : false,
      loadPercent: load ? (load.percent || 0) : 100,
      loadPhase: load ? load.phase : 'ready'
    };
  }

  function renderState(s, force) {
    if (!s) return;
    var loadKey = s.ready ? 'r' : (s.loadError ? 'e' : 'l');
    var motionKey = (s.started ? 's' : '-') + (s.playing ? 'p' : '-') + (s.ended ? 'e' : '-');
    var key = loadKey + motionKey + (s.muted ? 'm' : '-');
    if (force || key !== lastStateKey) {
      var stateChanged = motionKey !== lastMotionKey;
      lastMotionKey = motionKey;
      lastStateKey = key;
      stage.classList.toggle('is-loading', !s.ready && !s.loadError);
      stage.classList.toggle('load-error', !s.ready && s.loadError);
      stage.classList.toggle('started', s.started);
      stage.classList.toggle('ended', s.ended);
      toggleBtn.disabled = !s.ready;
      seek.disabled = !s.ready;
      toggleBtn.classList.toggle('is-playing', s.playing && !s.ended);
      toggleBtn.setAttribute('aria-label', label(s.playing ? 'review.pause' : (s.ended ? 'review.replay' : 'review.play')));
      muteBtn.classList.toggle('is-muted', s.muted);
      muteBtn.setAttribute('aria-pressed', s.muted ? 'true' : 'false');
      muteBtn.setAttribute('aria-label', label(s.muted ? 'review.unmute' : 'review.mute'));
      if (!s.ready) {
        var pendingLabel = s.loadError
          ? loadLabel('review.loadError')
          : loadLabel('review.loading', { p: s.loadPercent });
        startBtn.setAttribute('aria-label', pendingLabel);
        if (startText) startText.textContent = pendingLabel;
        if (startMeta) startMeta.textContent = s.loadError ? loadLabel('review.retry') : fmt(s.dur);
      } else {
        var startKey = s.ended ? 'review.replay' : 'review.play';
        startBtn.setAttribute('aria-label', label(startKey));
        if (startText) startText.textContent = label(startKey);
        if (startMeta) startMeta.textContent = fmt(s.dur);
      }
      if (stateChanged && isFullscreen()) wakeControls();
    }
    if (loading) {
      if (s.ready || s.loadError) {
        loading.hidden = true;
      } else {
        loading.hidden = false;
        loading.classList.add('is-determinate');
        loading.style.setProperty('--pct', Math.max(3, s.loadPercent) + '%');
      }
    }
    if (!s.ready && !s.loadError) {
      // Percentage changes every few frames while assets stream in.
      var loadingText = loadLabel('review.loading', { p: s.loadPercent });
      if (startText && startText.textContent !== loadingText) startText.textContent = loadingText;
      startBtn.setAttribute('aria-label', loadingText);
    }
    if (!seeking) {
      var pct = s.started ? Math.min(100, (s.t / s.dur) * 100) : 0;
      var pctText = pct.toFixed(2);
      var pctCss = pctText + '%';
      if (seek.style.getPropertyValue('--pct') !== pctCss) {
        seek.value = pctText;
        seek.style.setProperty('--pct', pctCss);
      }
    }
    var curText = fmt(s.started ? s.t : 0);
    if (curEl.textContent !== curText) curEl.textContent = curText;
    var durText = fmt(s.dur);
    if (durEl.textContent !== durText) durEl.textContent = durText;
  }

  function syncAll(force) {
    renderState(snapshot(), force);
  }

  /* ---- Transport ---- */
  function startFilm() {
    var p = getPlayer();
    if (!p) { pendingPlay = true; loadFilm(); return; }
    var s = snapshot();
    if (s && !s.ready) {
      // Preload still running (or failed): remember the intent, never start early.
      if (s.loadError) { if (p.retry) p.retry(); autoplayIntent = true; }
      else pendingPlay = true;
      syncAll(true);
      return;
    }
    if (!p.isStarted() || p.getTime() >= (p.duration || 150.0167) - 0.05) p.start(0);
    else p.resume();
    syncAll(true);
  }

  function togglePlay() {
    var p = getPlayer();
    if (!p) {
      // Iframe document still loading: remember the intent, never reload it.
      if (stage.classList.contains('load-error') && frame.getAttribute('src')) {
        if (loading) loading.hidden = false;
        stage.classList.remove('load-error');
        frame.src = frame.getAttribute('data-src');
      } else {
        pendingPlay = true;
        loadFilm();
      }
      return;
    }
    var s = snapshot();
    if (s && !s.ready) {
      if (s.loadError) { if (p.retry) p.retry(); }
      else pendingPlay = true;
      syncAll(true);
      return;
    }
    if (!p.isStarted()) p.start(0);
    else if (p.isPlaying()) p.pause();
    else if (p.getTime() >= (p.duration || 150.0167) - 0.04) p.start(0);
    else p.resume();
    syncAll(true);
  }

  function seekFilm(t) {
    var p = getPlayer();
    if (!p) return;
    var s = snapshot();
    if (s && !s.ready) return;
    p.seek(Math.max(0, Math.min((p.duration || 150.0167) - 0.02, t)));
    syncAll(true);
  }

  function nudge(d) {
    var p = getPlayer();
    if (!p || !p.isStarted()) return;
    seekFilm(p.getTime() + d);
  }

  /* ---- Frame loop while the modal is open ---- */
  function loop() {
    if (modal.hidden) return;
    var s = snapshot();
    renderState(s, false);
    // Playback starts here - only after the film reports every asset loaded.
    if (s && s.ready && !s.started && (pendingPlay || autoplayIntent)) {
      pendingPlay = false;
      autoplayIntent = false;
      startFilm();
    }
    rafId = requestAnimationFrame(loop);
  }

  /* ---- Open / close ---- */
  function openReview(autoplay) {
    if (!modal.hidden) return;
    clearTimeout(closeTimer);
    lastFocus = document.activeElement;
    var sbw = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.style.setProperty('--review-sbw', Math.max(0, sbw) + 'px');
    modal.hidden = false;
    void modal.offsetWidth; // commit [hidden] removal before the open transition
    modal.classList.add('open');
    document.body.classList.add('review-open');
    dialog.focus({ preventScroll: true });
    loadFilm();
    syncAll(true);
    if (autoplay) startFilm();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function closeReview() {
    if (modal.hidden) return;
    modal.classList.remove('open');
    document.body.classList.remove('review-open');
    pendingPlay = false;
    autoplayIntent = false;
    var p = getPlayer();
    if (p && p.isPlaying()) p.pause();
    cancelAnimationFrame(rafId);
    if (document.fullscreenElement === player && document.exitFullscreen) {
      var pr = document.exitFullscreen();
      if (pr && pr.catch) pr.catch(function () {});
    }
    clearTimeout(fsIdleTimer);
    player.classList.remove('idle');
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () { modal.hidden = true; }, 340);
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus({ preventScroll: true });
  }

  /* ---- Fullscreen + auto-hiding glass controls ---- */
  function isFullscreen() { return document.fullscreenElement === player; }

  function wakeControls() {
    if (!isFullscreen()) return;
    player.classList.remove('idle');
    clearTimeout(fsIdleTimer);
    var p = getPlayer();
    if (p && p.isPlaying()) {
      fsIdleTimer = setTimeout(function () { player.classList.add('idle'); }, 2600);
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen();
    } else if (player.requestFullscreen) {
      var pr = player.requestFullscreen();
      if (pr && pr.catch) pr.catch(function () {});
    }
  }

  player.addEventListener('mousemove', wakeControls);
  player.addEventListener('pointerdown', wakeControls);
  player.addEventListener('touchstart', wakeControls, { passive: true });

  document.addEventListener('fullscreenchange', function () {
    var fs = isFullscreen();
    fsBtn.setAttribute('aria-pressed', fs ? 'true' : 'false');
    clearTimeout(fsIdleTimer);
    player.classList.remove('idle');
    if (fs) wakeControls();
  });

  /* ---- Bindings ---- */
  if (openBtn) {
    openBtn.addEventListener('click', function () {
      var links = document.getElementById('navLinks');
      var navToggle = document.getElementById('navToggle');
      if (links) links.classList.remove('open');
      if (navToggle) { navToggle.classList.remove('active'); navToggle.setAttribute('aria-expanded', 'false'); }
      openReview(true);
    });
  }
  closeNodes.forEach(function (node) { node.addEventListener('click', closeReview); });

  // Clicking the film (or the start overlay, which sits inside the stage) toggles playback
  stage.addEventListener('click', function () { togglePlay(); });
  toggleBtn.addEventListener('click', function () { togglePlay(); });
  muteBtn.addEventListener('click', function () {
    var p = getPlayer();
    if (!p) return;
    p.setMuted(!p.isMuted());
    syncAll(true);
  });
  fsBtn.addEventListener('click', toggleFullscreen);

  seek.addEventListener('input', function () {
    var p = getPlayer();
    if (!p) return;
    var s = snapshot();
    if (s && !s.ready) return;
    seeking = true;
    var dur = p.duration || 150.0167;
    var t = (parseFloat(seek.value) / 100) * dur;
    seek.style.setProperty('--pct', seek.value + '%');
    curEl.textContent = fmt(t);
    p.seek(t);
    syncAll(false);
  });
  seek.addEventListener('change', function () { seeking = false; syncAll(true); });

  /* ---- Keyboard: Esc, focus trap, playback shortcuts ---- */
  function trapFocus(e) {
    var nodes = dialog.querySelectorAll('button, input, [href], [tabindex]:not([tabindex="-1"])');
    var list = Array.prototype.filter.call(nodes, function (el) {
      return el.getClientRects().length > 0 && !el.disabled;
    });
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  document.addEventListener('keydown', function (e) {
    if (modal.hidden) return;
    if (e.key === 'Escape') {
      if (isFullscreen()) return; // browser exits fullscreen first
      e.preventDefault(); closeReview(); return;
    }
    if (e.key === 'Tab') { trapFocus(e); return; }
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'BUTTON') return;
    if (e.key === ' ' || e.key === 'k' || e.key === 'K') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); nudge(5); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); nudge(-5); }
    else if (e.key === 'm' || e.key === 'M') { muteBtn.click(); }
    else if (e.key === 'f' || e.key === 'F') { toggleFullscreen(); }
    else if (e.key === 'Home') { e.preventDefault(); seekFilm(0); }
    else if (/^[1-8]$/.test(e.key)) { seekFilm(CHAPTERS[parseInt(e.key, 10) - 1]); }
  });

  /* ---- React to language switches ---- */
  document.addEventListener('i18n:ready', function () { syncAll(true); });
  document.addEventListener('i18n:change', function () { syncAll(true); });

  /* ---- Auto-open once per browser session (no autoplay: sound needs a click) ---- */
  function maybeAutoOpen() {
    if (autoTriggered || window.location.hash) return;
    autoTriggered = true;
    try { if (sessionStorage.getItem(SEEN_KEY)) return; } catch (err) {}
    openReview(false);
    try { sessionStorage.setItem(SEEN_KEY, '1'); } catch (err) {}
  }
  setTimeout(maybeAutoOpen, 900);
})();
