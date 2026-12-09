// GhostCue site behaviour. No scroll listeners: everything runs on
// IntersectionObserver, and the heavier scroll effects live in CSS.
(function () {
  'use strict';

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 1. Reveal blocks as they enter the viewport.
  var reveals = document.querySelectorAll('.reveal');
  if (reduce || !('IntersectionObserver' in window)) {
    reveals.forEach(function (el) { el.classList.add('in'); });
  } else {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
    reveals.forEach(function (el) { revealObserver.observe(el); });
  }

  // 2. Nav gets a hairline once the page has scrolled.
  var nav = document.querySelector('.nav');
  if (nav && 'IntersectionObserver' in window) {
    var sentinel = document.createElement('div');
    sentinel.setAttribute('aria-hidden', 'true');
    sentinel.className = 'nav-sentinel';
    document.body.prepend(sentinel);
    new IntersectionObserver(function (entries) {
      nav.classList.toggle('is-stuck', !entries[0].isIntersecting);
    }).observe(sentinel);
  }

  // 3. "How it works": the sticky stage follows whichever step is in the middle of the screen.
  var steps = document.querySelectorAll('.step');
  var panels = document.querySelectorAll('.panel');
  if (steps.length && panels.length && 'IntersectionObserver' in window) {
    var stepObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var n = entry.target.getAttribute('data-step');
        steps.forEach(function (s) { s.classList.toggle('is-active', s === entry.target); });
        panels.forEach(function (p) { p.classList.toggle('is-active', p.getAttribute('data-panel') === n); });
      });
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    steps.forEach(function (s) { stepObserver.observe(s); });
  }

  // 4. "Copy message" buttons on the Get page.
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    var label = btn.querySelector('span');
    var original = label ? label.textContent : '';
    btn.addEventListener('click', function () {
      var target = document.getElementById(btn.getAttribute('data-copy'));
      var text = target ? target.textContent.trim() : '';
      var done = function () {
        if (label) { label.textContent = 'Copied'; setTimeout(function () { label.textContent = original; }, 1800); }
      };
      if (text && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () {});
      }
    });
  });

  // 5. Close the mobile menu after picking a link or pressing Escape.
  var menu = document.querySelector('details.menu');
  if (menu) {
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) menu.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') menu.open = false; });
  }
})();
