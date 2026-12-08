/* deck.js: slides, builds (steps), keyboard and remote control, fullscreen,
   progress, presenter sync. Works from a web server and from a local file. */
(function (global) {
  'use strict';

  var doc = document, root = doc.documentElement;
  var AIP = global.AIP || {};
  var STEPS = AIP.steps;

  var slides = Array.prototype.slice.call(doc.querySelectorAll('.slide'));
  var total = slides.length;
  var state = { slide: -1, step: 0 };
  var maxSteps = slides.map(computeMaxStep);
  var scene = null, game = null, sync = null;
  var docMode = root.classList.contains('doc-mode');

  var el = {
    progress: doc.getElementById('progress'),
    now: doc.getElementById('counter-now'),
    total: doc.getElementById('counter-total'),
    help: doc.getElementById('help'),
    blackout: doc.getElementById('blackout'),
    toast: doc.getElementById('toast'),
    live: doc.getElementById('live'),
    controls: doc.getElementById('controls')
  };

  // ---------- setup ----------

  function computeMaxStep(slide) {
    var max = 0;
    var explicit = slide.getAttribute('data-steps');
    if (explicit !== null) return parseInt(explicit, 10);
    slide.querySelectorAll('[data-appear],[data-active],[data-until]').forEach(function (n) {
      ['data-appear', 'data-until'].forEach(function (attr) {
        var v = n.getAttribute(attr);
        if (v !== null) max = Math.max(max, parseInt(v, 10) || 0);
      });
      var a = n.getAttribute('data-active');
      if (a) a.split(',').forEach(function (part) {
        var nums = part.match(/\d+/g);
        if (nums) nums.forEach(function (x) { max = Math.max(max, parseInt(x, 10)); });
      });
    });
    return max;
  }

  function prepareSlides() {
    slides.forEach(function (slide, i) {
      slide.setAttribute('aria-label', (i + 1) + ' of ' + total + ': ' + (slide.getAttribute('data-title') || ''));
      slide.querySelectorAll('.rv').forEach(function (n, j) { n.style.setProperty('--d', j); });
      slide.querySelectorAll('.dnode').forEach(function (n) {
        n.style.left = (parseFloat(n.getAttribute('data-x')) || 0) + 'px';
        n.style.top = (parseFloat(n.getAttribute('data-y')) || 0) + 'px';
        var r = n.getAttribute('data-r');
        if (r) n.style.setProperty('--r', r + 'px');
      });
    });
    var frag = doc.createDocumentFragment();
    for (var i = 0; i < total; i++) {
      var seg = doc.createElement('span');
      seg.className = 'seg';
      seg.appendChild(doc.createElement('i'));
      frag.appendChild(seg);
    }
    el.progress.appendChild(frag);
    el.total.textContent = pad(total);
  }

  function fitStage() {
    var s = Math.min(global.innerWidth / 1920, global.innerHeight / 1080);
    root.style.setProperty('--scale', s.toFixed(5));
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // ---------- navigation ----------

  function go(slide, step, opts) {
    opts = opts || {};
    slide = Math.max(0, Math.min(total - 1, slide));
    step = Math.max(0, Math.min(maxSteps[slide], step | 0));
    var slideChanged = slide !== state.slide;
    if (!slideChanged && step === state.step && !opts.force) return;
    state.slide = slide;
    state.step = step;
    render(slideChanged);
  }

  function next() {
    if (state.step < maxSteps[state.slide]) go(state.slide, state.step + 1);
    else if (state.slide < total - 1) go(state.slide + 1, 0);
  }

  function prev() {
    if (state.step > 0) go(state.slide, state.step - 1);
    else if (state.slide > 0) go(state.slide - 1, maxSteps[state.slide - 1]);
  }

  function restart() {
    go(0, 0);
    toast('Back to the start');
  }

  function render(slideChanged) {
    var current = slides[state.slide], step = state.step;

    slides.forEach(function (s, i) {
      var on = i === state.slide;
      s.classList.toggle('is-current', on);
      if (on) { s.removeAttribute('aria-hidden'); s.inert = false; }
      else { s.setAttribute('aria-hidden', 'true'); s.inert = true; }
    });

    var anyActive = false;
    current.querySelectorAll('[data-appear],[data-until],[data-active]').forEach(function (n) {
      n.classList.toggle('is-shown', STEPS.isShown(n, step));
      // built in an earlier step: show at once when jumping straight to a later step
      var appear = parseInt(n.getAttribute('data-appear'), 10);
      n.classList.toggle('is-past', appear < step);
      if (n.hasAttribute('data-active')) {
        var on = STEPS.has(STEPS.parse(n.getAttribute('data-active')), step) && STEPS.isShown(n, step);
        n.classList.toggle('is-active', on);
        if (on && !n.classList.contains('dedge')) anyActive = true;
      }
    });
    current.classList.toggle('has-active', anyActive);
    current.setAttribute('data-step', step);
    // page colours (controls, progress, fallback) follow the current slide's theme
    root.setAttribute('data-theme', current.getAttribute('data-theme') || 'green');

    // progress: one segment per slide, the current one fills with its steps
    var segs = el.progress.children;
    for (var i = 0; i < segs.length; i++) {
      var fill = i < state.slide ? 1 : i > state.slide ? 0 : (step + 1) / (maxSteps[i] + 1);
      segs[i].firstChild.style.width = (fill * 100).toFixed(1) + '%';
    }
    el.now.textContent = pad(state.slide + 1);

    if (slideChanged) {
      el.live.textContent = 'Slide ' + (state.slide + 1) + ' of ' + total + ': ' + (current.getAttribute('data-title') || '');
    }

    var hash = '#' + (state.slide + 1) + (step ? '.' + step : '');
    if (global.location.hash !== hash) {
      try { global.history.replaceState(null, '', hash); } catch (e) { /* file:// in some browsers */ }
    }

    if (scene) {
      if (docMode) scene.setSlide(slides[0], 0, slideChanged);
      else scene.setSlide(current, step, slideChanged);
    }
    if (game) {
      var isGame = current.id === 's-game' && !docMode;
      game.setActive(isGame);
      if (isGame) game.setStep(step);
    }
    broadcast();
  }

  // ---------- presenter sync ----------

  function textOf(n) {
    return (n.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function nextHint() {
    var cur = slides[state.slide], step = state.step;
    if (step < maxSteps[state.slide]) {
      var target = step + 1, candidates = [];
      cur.querySelectorAll('[data-active]').forEach(function (n) {
        if (n.closest('.diagram') || n.classList.contains('dedge')) return;
        if (STEPS.has(STEPS.parse(n.getAttribute('data-active')), target)) candidates.push(n);
      });
      if (!candidates.length) {
        cur.querySelectorAll('[data-appear]').forEach(function (n) {
          if (n.classList.contains('dedge') || n.closest('.notes')) return;
          if (parseInt(n.getAttribute('data-appear'), 10) === target) candidates.push(n);
        });
      }
      var txt = candidates.length ? textOf(candidates[0]) : '';
      return 'Next build: ' + (txt.length > 110 ? txt.slice(0, 107) + '…' : txt || 'next step');
    }
    if (state.slide < total - 1) return 'Next slide: ' + slides[state.slide + 1].getAttribute('data-title');
    return 'This is the last slide.';
  }

  function broadcast() {
    if (!sync) return;
    var cur = slides[state.slide];
    var notes = cur.querySelector('.notes');
    sync.send({
      type: 'state',
      slide: state.slide,
      step: state.step,
      steps: maxSteps[state.slide],
      total: total,
      title: cur.getAttribute('data-title') || '',
      titles: slides.map(function (s) { return s.getAttribute('data-title') || ''; }),
      // plain text only: the presenter window builds its own elements from this
      notes: notes ? Array.prototype.map.call(notes.querySelectorAll('p'), function (n) {
        return { step: n.getAttribute('data-step'), text: n.textContent.replace(/\s+/g, ' ').trim() };
      }) : [],
      next: nextHint(),
      blackout: el.blackout.classList.contains('is-on')
    });
  }

  function onMessage(msg) {
    if (!msg || msg.type !== 'cmd') return;
    switch (msg.cmd) {
      case 'hello': broadcast(); break;
      case 'next': next(); break;
      case 'prev': prev(); break;
      case 'restart': restart(); break;
      case 'goto': go(msg.slide | 0, 0); break;
      case 'blackout': toggleBlackout(); break;
    }
  }

  function openPresenter() {
    var w = null;
    try { w = global.open('presenter.html', 'ai-agents-presenter', 'popup=yes,width=1200,height=760'); } catch (e) { w = null; }
    if (!w) toast('Allow pop-ups for this page to open the presenter view');
    else setTimeout(broadcast, 600);
  }

  // ---------- UI helpers ----------

  var toastTimer = 0;
  function toast(msg, ms) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, ms || 1800);
  }

  function isFullscreen() { return !!(doc.fullscreenElement || doc.webkitFullscreenElement); }

  function toggleFullscreen() {
    try {
      if (isFullscreen()) {
        (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
      } else {
        var req = root.requestFullscreen || root.webkitRequestFullscreen;
        if (req) {
          var p = req.call(root);
          if (p && p.catch) p.catch(function () { toast('Fullscreen is not allowed here. Try F11.'); });
        } else toast('Fullscreen is not supported here. Try F11.');
      }
    } catch (e) { toast('Fullscreen is not supported here. Try F11.'); }
  }

  function onFullscreenChange() {
    var on = isFullscreen();
    root.classList.toggle('is-fullscreen', on);
    var btn = doc.querySelector('[data-cmd="fullscreen"]');
    if (btn) btn.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Enter fullscreen');
    setTimeout(function () { fitStage(); if (game) game.resize(); }, 60);
  }

  var lastFocus = null;
  function toggleHelp(force) {
    var open = typeof force === 'boolean' ? force : el.help.hidden;
    if (open) {
      lastFocus = doc.activeElement;
      el.help.hidden = false;
      var close = el.help.querySelector('.help-close');
      if (close) close.focus();
    } else {
      el.help.hidden = true;
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
  }

  function toggleBlackout() {
    var on = !el.blackout.classList.contains('is-on');
    el.blackout.classList.toggle('is-on', on);
    broadcast();
  }

  function setLite(on, silent) {
    root.classList.toggle('lite', on);
    if (scene) scene.setLite(on);
    try { global.localStorage.setItem('aip-lite', on ? '1' : '0'); } catch (e) { /* ignore */ }
    if (!silent) toast(on ? 'Light mode on: fewer effects' : 'Light mode off: full effects');
  }

  // controls fade away while presenting, return on mouse movement
  var idleTimer = 0;
  function wake() {
    root.classList.add('ui-awake');
    root.classList.remove('ui-idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (el.controls.matches(':hover')) return wake();
      root.classList.remove('ui-awake');
      root.classList.add('ui-idle');
    }, 2400);
  }

  // ---------- input ----------

  function onKey(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    var key = e.key;
    var tag = e.target && e.target.tagName;
    var onControl = tag === 'BUTTON' || tag === 'A';

    if (!el.help.hidden) {
      if (key === 'Escape' || key === '?' || key === 'h' || key === 'H') { e.preventDefault(); toggleHelp(false); }
      return;
    }

    switch (key) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown':
        e.preventDefault(); next(); break;
      case ' ': case 'Spacebar': case 'Enter':
        if (onControl) return;
        e.preventDefault();
        if (e.shiftKey) prev(); else next();
        break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': case 'Backspace':
        e.preventDefault(); prev(); break;
      case 'Home': case 'r': case 'R':
        e.preventDefault(); restart(); break;
      case 'End':
        e.preventDefault(); go(total - 1, 0); break;
      case 'f': case 'F':
        e.preventDefault(); toggleFullscreen(); break;
      case 'Escape':
        if (el.blackout.classList.contains('is-on')) toggleBlackout();
        else if (isFullscreen()) toggleFullscreen();
        break;
      case 'p': case 'P':
        e.preventDefault(); openPresenter(); break;
      case 'b': case 'B': case '.':
        e.preventDefault(); toggleBlackout(); break;
      case 'l': case 'L':
        e.preventDefault(); setLite(!root.classList.contains('lite')); break;
      case '?': case 'h': case 'H':
        e.preventDefault(); toggleHelp(true); break;
      default:
        if (/^[1-9]$/.test(key)) {
          var n = parseInt(key, 10) - 1;
          if (n < total) { e.preventDefault(); go(n, 0); }
        }
    }
  }

  function onCommand(cmd, ev) {
    switch (cmd) {
      case 'prev': prev(); break;
      case 'next': next(); break;
      case 'restart': restart(); break;
      case 'fullscreen': toggleFullscreen(); break;
      case 'presenter': openPresenter(); break;
      case 'help': toggleHelp(); break;
    }
    // a mouse click should not leave focus on the button (Space would press it again)
    if (ev && ev.detail > 0 && ev.currentTarget && ev.currentTarget.blur && cmd !== 'help') ev.currentTarget.blur();
  }

  function bindInput() {
    doc.addEventListener('keydown', onKey);
    doc.querySelectorAll('[data-cmd]').forEach(function (b) {
      b.addEventListener('click', function (ev) { onCommand(b.getAttribute('data-cmd'), ev); });
    });
    el.help.addEventListener('click', function (e) { if (e.target === el.help) toggleHelp(false); });
    el.blackout.addEventListener('click', toggleBlackout);
    doc.addEventListener('fullscreenchange', onFullscreenChange);
    doc.addEventListener('webkitfullscreenchange', onFullscreenChange);
    global.addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') wake(); }, { passive: true });
    global.addEventListener('resize', fitStage);

    // swipe on touch screens
    var sx = 0, sy = 0, st = 0;
    doc.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
    }, { passive: true });
    doc.addEventListener('touchend', function (e) {
      if (docMode || !st) return;
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Date.now() - st < 700 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0) next(); else prev();
      } else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) wake();
      st = 0;
    }, { passive: true });

    global.addEventListener('hashchange', function () {
      var h = parseHash();
      if (h) go(h.slide, h.step);
    });

    try {
      var mq = global.matchMedia('(max-width: 820px) and (orientation: portrait)');
      var onMq = function () {
        docMode = mq.matches;
        root.classList.toggle('doc-mode', docMode);
        render(true);
      };
      if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
    } catch (e) { /* ignore */ }
  }

  function parseHash() {
    var m = /^#(\d+)(?:\.(\d+))?$/.exec(global.location.hash || '');
    if (!m) return null;
    return { slide: parseInt(m[1], 10) - 1, step: m[2] ? parseInt(m[2], 10) : 0 };
  }

  // ---------- boot ----------

  function init() {
    prepareSlides();
    fitStage();

    // ?quality=full or ?quality=lite overrides the saved choice and the automatic switch
    var quality = (/[?&]quality=(full|lite)\b/.exec(global.location.search) || [])[1] || '';
    var lite = quality === 'lite';
    if (!quality) {
      try { lite = global.localStorage.getItem('aip-lite') === '1'; } catch (e) { /* ignore */ }
    }
    if (lite) root.classList.add('lite');

    try {
      scene = new AIP.Scene(doc.getElementById('scene'), {
        reducedMotion: root.classList.contains('reduced-motion'),
        lite: lite,
        onLowFps: quality ? null : function () {
          setLite(true, true);
          toast('Light mode is on for smoother animation. Press L to switch it off.', 4200);
        }
      });
    } catch (e) {
      scene = null;
      root.classList.add('no-canvas');
      if (global.console) console.warn('Animated background unavailable, using the static fallback.', e);
    }

    try {
      var gc = doc.getElementById('game-canvas');
      if (gc && AIP.Game) game = new AIP.Game(gc, doc.getElementById('game-window'));
    } catch (e) { game = null; }

    try {
      if (AIP.createSync) { sync = AIP.createSync(); sync.on(onMessage); }
    } catch (e) { sync = null; }

    bindInput();

    var started = false;
    var start = function () {
      if (started) return;
      started = true;
      root.classList.remove('booting');
      root.classList.add('scene-ready');
      if (scene) scene.start();
      var h = parseHash();
      go(h ? h.slide : 0, h ? h.step : 0, { force: true });
    };
    // wait (briefly) for the fonts so the title reveal uses the right typeface
    if (doc.fonts && doc.fonts.ready) {
      doc.fonts.ready.then(start, start);
      setTimeout(start, 1200);
    } else start();

    AIP.deck = {
      next: next, prev: prev, go: go, restart: restart,
      state: function () { return { slide: state.slide, step: state.step, steps: maxSteps[state.slide], total: total }; },
      maxSteps: maxSteps
    };
  }

  if (!STEPS) {
    // scene.js failed to load: keep the readable document layout
    root.classList.remove('js');
    return;
  }
  init();
})(window);
