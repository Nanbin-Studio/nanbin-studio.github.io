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
