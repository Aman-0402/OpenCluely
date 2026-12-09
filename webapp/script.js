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
