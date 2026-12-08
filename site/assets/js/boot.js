/* Runs before first paint: marks JS support so the page never flashes the no-JS document layout. */
(function () {
  var root = document.documentElement;
  root.classList.add('js', 'booting');
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) root.classList.add('reduced-motion');
    if (window.matchMedia('(max-width: 820px) and (orientation: portrait)').matches) root.classList.add('doc-mode');
  } catch (e) { /* matchMedia unsupported: keep defaults */ }
})();
