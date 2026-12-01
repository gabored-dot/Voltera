/* ==========================================================================
   VOLTERRA — site behaviors
   No dependencies. No build step. Progressive enhancement throughout.
   ========================================================================== */

/**
 * Called via onerror on <img>/<video><source> tags inside a .media component.
 * Swaps the broken asset for the elegant built-in placeholder so the site
 * never shows a broken-image icon before real photography is added.
 */
function mediaFallback(el) {
  var wrap = el.closest('.media');
  if (wrap) wrap.classList.add('is-empty');
}

(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------- Mobile navigation ---------------------------- */
  var navToggle = document.querySelector('.nav-toggle');
  var mobileNav = document.querySelector('.mobile-nav');

  if (navToggle && mobileNav) {
    var closeNav = function () {
      navToggle.setAttribute('aria-expanded', 'false');
      mobileNav.classList.remove('is-open');
      document.body.style.overflow = '';
      navToggle.focus();
    };
    var openNav = function () {
      navToggle.setAttribute('aria-expanded', 'true');
      mobileNav.classList.add('is-open');
      document.body.style.overflow = 'hidden';
      var firstLink = mobileNav.querySelector('a');
      if (firstLink) firstLink.focus();
    };

    navToggle.addEventListener('click', function () {
      var isOpen = navToggle.getAttribute('aria-expanded') === 'true';
      isOpen ? closeNav() : openNav();
    });

    mobileNav.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        navToggle.setAttribute('aria-expanded', 'false');
        mobileNav.classList.remove('is-open');
        document.body.style.overflow = '';
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && navToggle.getAttribute('aria-expanded') === 'true') closeNav();
    });
  }

  /* ------------------------- Header + timeline scroll state -------------------- */
  /* One shared, rAF-throttled scroll handler drives both the header's
     transparent-over-hero → solid transition and the "How It Works" signal
     progress, so the page adds only a single scroll listener. */
  var header = document.querySelector('.site-header');
  var timelineTrack = document.querySelector('.timeline');
  var timelineSteps = timelineTrack ? Array.prototype.slice.call(timelineTrack.querySelectorAll('.timeline-step')) : [];
  var progressBar = document.querySelector('.scroll-progress');

  var scrollTicking = false;
  function onScrollFrame() {
    var y = window.scrollY;

    if (header) {
      header.classList.toggle('is-scrolled', y > 12);
    }

    if (progressBar) {
      var docHeight = document.documentElement.scrollHeight - window.innerHeight;
      var pct = docHeight > 0 ? Math.min(100, Math.max(0, (y / docHeight) * 100)) : 0;
      progressBar.style.width = pct + '%';
    }

    if (timelineTrack && timelineSteps.length) {
      var rect = timelineTrack.getBoundingClientRect();
      var vh = window.innerHeight || document.documentElement.clientHeight;
      // Progress across the section: 0 as it enters the lower half of the
      // viewport, 1 once its bottom has scrolled to the upper third.
      var start = vh * 0.85;
      var end = vh * 0.25;
      var raw = (start - rect.top) / (start - end + rect.height);
      var progress = Math.max(0, Math.min(1, raw));

      var activeIndex = Math.floor(progress * timelineSteps.length);
      if (progress >= 0.999) activeIndex = timelineSteps.length; // all complete

      timelineSteps.forEach(function (step, i) {
        step.classList.remove('is-active', 'is-complete');
        if (i < activeIndex) {
          step.classList.add('is-complete');
        } else if (i === activeIndex) {
          step.classList.add('is-active');
        }
      });
    }

    scrollTicking = false;
  }
  window.addEventListener('scroll', function () {
    if (!scrollTicking) {
      window.requestAnimationFrame(onScrollFrame);
      scrollTicking = true;
    }
  });
  onScrollFrame(); // set initial state without waiting for the first scroll

  /* ---------------------------------- FAQ ------------------------------------- */
  document.querySelectorAll('.faq-item').forEach(function (item) {
    var trigger = item.querySelector('.faq-item__trigger');
    var panel = item.querySelector('.faq-item__panel');
    if (!trigger || !panel) return;

    trigger.addEventListener('click', function () {
      var isOpen = trigger.getAttribute('aria-expanded') === 'true';

      // accordion behaviour: close any sibling panels within the same list
      var list = item.closest('.faq-list');
      if (list) {
        list.querySelectorAll('.faq-item__trigger[aria-expanded="true"]').forEach(function (openTrigger) {
          if (openTrigger !== trigger) {
            openTrigger.setAttribute('aria-expanded', 'false');
            var openPanel = openTrigger.closest('.faq-item').querySelector('.faq-item__panel');
            if (openPanel) openPanel.setAttribute('data-open', 'false');
          }
        });
      }

      trigger.setAttribute('aria-expanded', String(!isOpen));
      panel.setAttribute('data-open', String(!isOpen));
    });
  });

  /* ------------------------------ Scroll reveal -------------------------------- */
  var revealEls = document.querySelectorAll('.reveal');
  if (revealEls.length) {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      revealEls.forEach(function (el) { el.classList.add('is-visible'); });
    } else {
      var observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.15, rootMargin: '0px 0px -40px 0px' }
      );
      revealEls.forEach(function (el, i) {
        el.style.transitionDelay = reduceMotion ? '0s' : Math.min(i % 4, 3) * 0.08 + 's';
        observer.observe(el);
      });
    }
  }

  /* ------------------------------ Click-to-play video --------------------------- */
  document.querySelectorAll('.media__play').forEach(function (button) {
    var card = button.closest('.media--video');
    if (!card) return;
    var video = card.querySelector('video');
    if (!video) return;

    button.addEventListener('click', function () {
      video.load();
      var playPromise = video.play();
      card.classList.add('is-playing');
      video.setAttribute('controls', '');

      var handleUnavailable = function () {
        card.classList.remove('is-playing');
        card.classList.add('is-unavailable');
      };
      video.addEventListener('error', handleUnavailable, { once: true });
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(handleUnavailable);
      }
    });
  });

  /* --------------------------------- Contact form -------------------------------- */
  var form = document.querySelector('.service-request-form');
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
      var success = document.querySelector('.form-success');
      if (success) {
        success.classList.add('is-visible');
        success.setAttribute('tabindex', '-1');
        success.focus();
      }
      form.reset();
    });
  }


  /* ------------------------ YouTube autoplay video ------------------------ */
  /* Paste a YouTube link into data-youtube="" on a .yt-embed element.
     Accepts watch?v=, youtu.be/, /shorts/, /embed/ links or a bare video ID.
     It plays muted + looped automatically (browsers only allow autoplay when
     muted); the "Sound" button turns audio on. */
  function youtubeId(v) {
    v = (v || '').trim();
    if (!v) return '';
    if (/^[\w-]{11}$/.test(v)) return v;
    var m = v.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/))([\w-]{11})/);
    return m ? m[1] : '';
  }
  document.querySelectorAll('.yt-embed[data-youtube]').forEach(function (box) {
    var id = youtubeId(box.getAttribute('data-youtube'));
    var frame = box.querySelector('.yt-embed__frame');
    if (!id || !frame) return;

    var parts = (box.getAttribute('data-ratio') || '16/9').split('/');
    var ratio = (parseFloat(parts[0]) / parseFloat(parts[1])) || 16 / 9;

    var iframe = document.createElement('iframe');
    iframe.title = 'Video';
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.setAttribute('tabindex', '-1');
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + id +
      '?autoplay=1&mute=1&loop=1&playlist=' + id +
      '&controls=0&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&enablejsapi=1';
    frame.appendChild(iframe);
    box.classList.add('is-playing');

    function fit() {
      var w = box.clientWidth, h = box.clientHeight;
      if (!w || !h) return;
      var iw = w, ih = w / ratio;
      if (ih < h) { ih = h; iw = h * ratio; }
      iframe.style.width = Math.ceil(iw) + 'px';
      iframe.style.height = Math.ceil(ih) + 'px';
    }
    fit();
    window.addEventListener('resize', fit);
    if ('ResizeObserver' in window) new ResizeObserver(fit).observe(box);

    var sound = box.querySelector('.yt-embed__sound');
    if (sound) {
      sound.hidden = false;
      var on = false;
      sound.addEventListener('click', function () {
        on = !on;
        var send = function (func, args) {
          iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: func, args: args || [] }), '*');
        };
        if (on) { send('unMute'); send('setVolume', [80]); send('playVideo'); }
        else { send('mute'); }
        sound.classList.toggle('is-on', on);
        sound.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
      });
    }
  });

  /* ------------------------------------ Footer year ------------------------------- */
  document.querySelectorAll('[data-year]').forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

})();