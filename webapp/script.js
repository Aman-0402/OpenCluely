// Fade sections in as they scroll into view. Without JS, everything is visible.
(function () {
  document.documentElement.classList.add('js');
  var targets = document.querySelectorAll('.hero-copy, .hero-visual, .steps li, .feature, .privacy, .download, .faq');
  if (!('IntersectionObserver' in window)) {
    targets.forEach(function (el) { el.classList.add('reveal', 'in'); });
    return;
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  targets.forEach(function (el) {
    el.classList.add('reveal');
    io.observe(el);
  });
})();

// Point the download buttons at the newest release. The links in the HTML
// already work (they name v1.0.0), so if this fails nothing breaks.
(function () {
  if (!window.fetch) return;
  fetch('https://api.github.com/repos/Aman-0402/OpenCluely/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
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
        meta.innerHTML = 'Version ' + v + ' &middot; ' + mb + ' MB &middot; Windows 10/11, 64-bit. <a href="https://github.com/Aman-0402/OpenCluely/releases">All releases</a>';
      }
      var hash = document.querySelector('.hash');
      if (hash && hash.parentNode) hash.parentNode.hidden = true; // hash above is for the version shipped with this page
    })
    .catch(function () {});
})();
