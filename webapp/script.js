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

  // 4. Point the download buttons at the newest release. The links in the HTML
  //    already work (they name v1.0.0), so if this fails nothing breaks.
  if (window.fetch) {
    fetch('https://api.github.com/repos/Aman-0402/GhostCue/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rel) {
        if (!rel || !rel.assets) return;
        var exe = rel.assets.filter(function (a) { return /^GhostCue-Setup-.*\.exe$/.test(a.name); })[0];
        if (!exe) return;
        document.querySelectorAll('[data-download]').forEach(function (a) { a.href = exe.browser_download_url; });
        var meta = document.getElementById('dl-meta');
        if (meta) {
          var mb = (exe.size / 1048576).toFixed(1);
          var v = String(rel.tag_name || '').replace(/^v/, '');
          meta.innerHTML = 'Version ' + v + ', ' + mb + ' MB, for Windows 10/11 64-bit. <a href="https://github.com/Aman-0402/GhostCue/releases">All releases</a>';
        }
        var hash = document.getElementById('dl-hash');
        var shipped = meta && meta.getAttribute('data-version');
        if (hash && shipped && v !== shipped) hash.hidden = true; // the hash in the page belongs to the version it shipped with
      })
      .catch(function () {});
  }
})();
