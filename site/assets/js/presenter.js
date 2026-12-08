/* presenter.js: the speaker's window. Shows notes for the current build,
   what comes next, a timer, and remote buttons. Talks to index.html via sync.js. */
(function (global) {
  'use strict';

  var doc = document;
  var sync = global.AIP && global.AIP.createSync ? global.AIP.createSync() : null;
  var $ = function (id) { return doc.getElementById(id); };
  var startedAt = Date.now();
  var lastState = null;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function send(cmd, extra) {
    if (!sync) return;
    var msg = { type: 'cmd', cmd: cmd };
    if (extra) for (var k in extra) msg[k] = extra[k];
    sync.send(msg);
  }

  function renderToc(titles, current) {
    var toc = $('p-toc');
    if (toc.children.length !== titles.length) {
      toc.textContent = '';
      titles.forEach(function (t, i) {
        var li = doc.createElement('li');
        var b = doc.createElement('button');
        b.type = 'button';
        b.textContent = t;
        b.addEventListener('click', function () { send('goto', { slide: i }); });
        li.appendChild(b);
        toc.appendChild(li);
      });
    }
    Array.prototype.forEach.call(toc.children, function (li, i) {
      li.classList.toggle('is-current', i === current);
      if (i === current) li.firstChild.setAttribute('aria-current', 'step');
      else li.firstChild.removeAttribute('aria-current');
    });
  }

  function para(text, cls) {
    var p = doc.createElement('p');
    p.textContent = text;
    if (cls) p.className = cls;
    return p;
  }

  function render(s) {
    lastState = s;
    $('p-slide').textContent = 'Slide ' + (s.slide + 1) + ' of ' + s.total + ': ' + s.title;
    $('p-build').textContent = s.steps > 0 ? 'Build ' + s.step + ' of ' + s.steps : '';
    $('p-next').textContent = s.next || '';
    $('p-black').classList.toggle('is-on', !!s.blackout);

    // Notes arrive as plain text and are added with textContent (never as HTML).
    var box = $('p-notes');
    var list = Array.isArray(s.notes) ? s.notes : [];
    box.textContent = '';
    if (!list.length) box.appendChild(para('No notes for this slide.', 'empty'));
    list.forEach(function (n) {
      var p = para(String(n && n.text || ''));
      if (n && n.step !== null && n.step !== undefined) p.setAttribute('data-step', String(n.step));
      box.appendChild(p);
    });
    var paras = box.querySelectorAll('p:not(.empty)');
    var currentPara = null;
    paras.forEach(function (p) {
      var st = p.getAttribute('data-step');
      var stepNum = st === null ? 0 : parseInt(st, 10);
      if (stepNum === s.step) currentPara = p;
      if (stepNum > s.step) p.classList.add('is-later');
    });
    if (!currentPara && paras.length) {
      // highlight the last paragraph that is already due
      for (var i = paras.length - 1; i >= 0; i--) {
        if (!paras[i].classList.contains('is-later')) { currentPara = paras[i]; break; }
      }
    }
    if (currentPara) {
      currentPara.classList.add('is-now');
      currentPara.scrollIntoView({ block: 'nearest' });
    }
    renderToc(s.titles || [], s.slide);
  }

  function tick() {
    var sec = Math.floor((Date.now() - startedAt) / 1000);
    $('p-timer').textContent = pad(Math.floor(sec / 60)) + ':' + pad(sec % 60);
  }

  if (sync) {
    sync.on(function (msg) { if (msg && msg.type === 'state') render(msg); });
    send('hello');
    // ask again in case the presentation window was opened after this one
    var tries = 0;
    var retry = setInterval(function () {
      if (lastState || tries++ > 20) { clearInterval(retry); return; }
      send('hello');
    }, 1000);
  } else {
    $('p-notes').textContent = '';
    $('p-notes').appendChild(para('This browser cannot connect the two windows. Use the presentation window directly.', 'empty'));
  }

  doc.querySelectorAll('[data-cmd]').forEach(function (b) {
    b.addEventListener('click', function () { send(b.getAttribute('data-cmd')); });
  });
  $('p-timer-reset').addEventListener('click', function () { startedAt = Date.now(); tick(); });

  doc.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var tag = e.target && e.target.tagName;
    if ((e.key === ' ' || e.key === 'Enter') && tag === 'BUTTON') return;
    switch (e.key) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': case 'Enter':
        e.preventDefault(); send(e.shiftKey && e.key === ' ' ? 'prev' : 'next'); break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp':
        e.preventDefault(); send('prev'); break;
      case 'Home': e.preventDefault(); send('restart'); break;
      case 'b': case 'B': case '.': e.preventDefault(); send('blackout'); break;
    }
  });

  tick();
  setInterval(tick, 1000);
})(window);
