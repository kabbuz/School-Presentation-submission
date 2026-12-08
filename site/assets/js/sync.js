/* sync.js: messages between the audience window and the presenter window.
   Uses BroadcastChannel; falls back to localStorage events (same origin only).
   No network, no server. */
(function (global) {
  'use strict';

  var CHANNEL = 'ai-agents-presentation';
  var STORAGE_KEY = 'ai-agents-presentation:msg';

  function createSync() {
    var listeners = [];
    var channel = null;
    var id = Math.random().toString(36).slice(2);

    function emit(data) {
      for (var i = 0; i < listeners.length; i++) {
        try { listeners[i](data); } catch (e) { if (global.console) console.error(e); }
      }
    }

    try {
      if ('BroadcastChannel' in global) {
        channel = new BroadcastChannel(CHANNEL);
        channel.onmessage = function (ev) { if (ev && ev.data) emit(ev.data); };
      }
    } catch (e) { channel = null; }

    // localStorage fallback (also catches browsers without BroadcastChannel).
    global.addEventListener('storage', function (ev) {
      if (ev.key !== STORAGE_KEY || !ev.newValue) return;
      try {
        var msg = JSON.parse(ev.newValue);
        if (msg && msg.from !== id) emit(msg.data);
      } catch (e) { /* ignore malformed */ }
    });

    return {
      send: function (data) {
        if (channel) {
          try { channel.postMessage(data); return; } catch (e) { /* fall through */ }
        }
        try {
          global.localStorage.setItem(STORAGE_KEY, JSON.stringify({ from: id, t: Date.now() + Math.random(), data: data }));
        } catch (e) { /* storage blocked: presenter view unavailable */ }
      },
      on: function (fn) { listeners.push(fn); }
    };
  }

  global.AIP = global.AIP || {};
  global.AIP.createSync = createSync;
})(window);
