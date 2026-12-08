/* scene.js: the living network behind every slide.
   Canvas 2D only (no WebGL, no libraries), so it runs on almost any school computer.

   Two layers:
   1. Ambient network: ~240 glowing nodes in 3D that re-form into a new shape for
      each chapter (sphere, helix, ring, orbit, lattice, expanding cloud).
   2. Diagram layer: nodes and edges read from the current slide's HTML
      (.dnode / .dedge with data-* attributes) and drawn on the focal plane,
      so the HTML labels line up exactly with the glowing shapes. */
(function (global) {
  'use strict';

  var SW = 1920, SH = 1080;           // stage size (16:9)
  var FOCAL = 1100;                   // perspective focal length, stage px
  var TAU = Math.PI * 2;

  // ---------- small helpers ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }

  // ---------- ambient shapes (coordinates relative to the shape centre) ----------
  var SHAPES = {
    ellipsoid: function (n, rnd) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        var u = rnd() * 2 - 1, th = rnd() * TAU, s = Math.sqrt(1 - u * u);
        var surface = rnd() < 0.74;
        var r = surface ? 0.9 + rnd() * 0.16 : 0.22 + Math.pow(rnd(), 0.7) * 0.62;
        pts.push({ x: s * Math.cos(th) * r * 450, y: u * r * 340, z: s * Math.sin(th) * r * 450 });
      }
      return pts;
    },
    helix: function (n, rnd) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        if (rnd() < 0.7) {
          var strand = i % 2, t = rnd() * 2 - 1;
          var a = t * TAU * 1.5 + strand * Math.PI, r = 215 + (rnd() - 0.5) * 34;
          pts.push({ x: Math.cos(a) * r, y: t * 430, z: Math.sin(a) * r });
        } else {
          var a2 = rnd() * TAU, r2 = 270 + rnd() * 200;
          pts.push({ x: Math.cos(a2) * r2, y: (rnd() * 2 - 1) * 470, z: Math.sin(a2) * r2 });
        }
      }
      return pts;
    },
    torus: function (n, rnd) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        if (rnd() < 0.62) {
          var a = rnd() * TAU, b = rnd() * TAU, tube = 30 + rnd() * 18;
          var R = 290 + Math.cos(b) * tube;
          pts.push({ x: Math.cos(a) * R, y: Math.sin(a) * R, z: Math.sin(b) * tube });
        } else {
          var u = rnd() * 2 - 1, th = rnd() * TAU, s = Math.sqrt(1 - u * u), r = 520 + rnd() * 260;
          pts.push({ x: s * Math.cos(th) * r, y: u * r * 0.8, z: s * Math.sin(th) * r + 200 });
        }
      }
      return pts;
    },
    orbit: function (n, rnd) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        var a = rnd() * TAU;
        if (rnd() < 0.78) {
          var j = (rnd() - 0.5) * 70;
          pts.push({ x: Math.cos(a) * (860 + j), y: (rnd() - 0.5) * 46, z: Math.sin(a) * (300 + j * 0.5) });
        } else {
          var r = 300 + rnd() * 900;
          pts.push({ x: Math.cos(a) * r, y: (rnd() - 0.5) * 520, z: Math.sin(a) * r * 0.5 + 300 });
        }
      }
      return pts;
    },
    lattice: function (n, rnd) {
      var pts = [], cols = 13, cell = 190;
      var rows = Math.max(4, Math.floor((n * 0.62) / cols));
      for (var r = 0; r < rows && pts.length < n; r++) {
        for (var c = 0; c < cols && pts.length < n; c++) {
          pts.push({ x: (c - (cols - 1) / 2) * cell, y: 420, z: r * cell - 120 });
        }
      }
      // floating blocks above the floor, like platforms in a level
      var blocks = [[-760, 120, 700], [-260, -80, 1100], [420, 40, 900], [900, -160, 1500], [60, -260, 1900]];
      var k = 0;
      while (pts.length < n) {
        var b = blocks[k % blocks.length];
        pts.push({ x: b[0] + (rnd() - 0.5) * 240, y: b[1] + (rnd() - 0.5) * 30, z: b[2] + (rnd() - 0.5) * 120 });
        k++;
      }
      return pts;
    },
    expand: function (n, rnd) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        var u = rnd() * 2 - 1, th = rnd() * TAU, s = Math.sqrt(1 - u * u);
        var r = 170 + 560 * Math.pow(rnd(), 0.85);
        pts.push({ x: s * Math.cos(th) * r, y: u * r * 0.82, z: s * Math.sin(th) * r });
      }
      return pts;
    },
    drift: function (n, rnd) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        pts.push({ x: (rnd() * 2 - 1) * 1150, y: (rnd() * 2 - 1) * 650, z: rnd() * 1100 - 250 });
      }
      return pts;
    }
  };

  // Where and how each chapter's shape sits on the stage.
  var PRESETS = {
    brain:        { shape: 'ellipsoid', cx: 1400, cy: 430, cz: 80,  scale: 1.0,  spin: 0.05,  axis: 'y', tilt: 0.28, alpha: 1.0,  energy: 0.8, maxEdge: 230 },
    'brain-near': { shape: 'ellipsoid', cx: 1390, cy: 540, cz: -20, scale: 1.04, spin: 0.065, axis: 'y', tilt: 0.16, alpha: 0.95, energy: 1.0, maxEdge: 230 },
    helix:        { shape: 'helix',     cx: 1580, cy: 540, cz: 520, scale: 1.0,  spin: 0.12,  axis: 'y', tilt: 0.12, alpha: 0.55, energy: 0.8, maxEdge: 200 },
    ring:         { shape: 'torus',     cx: 1250, cy: 520, cz: 0,   scale: 1.0,  spin: 0.045, axis: 'z', tilt: 0,    alpha: 0.6,  energy: 0.9, maxEdge: 150 },
    orbit:        { shape: 'orbit',     cx: 950,  cy: 640, cz: 260, scale: 1.0,  spin: 0.08,  axis: 'y', tilt: 0.3,  alpha: 0.5,  energy: 0.8, maxEdge: 230 },
    lattice:      { shape: 'lattice',   cx: 960,  cy: 560, cz: 0,   scale: 1.0,  spin: 0,     axis: 'y', tilt: 0,    alpha: 0.42, energy: 0.7, maxEdge: 200 },
    expand:       { shape: 'expand',    cx: 1380, cy: 540, cz: 40,  scale: 1.0,  spin: 0.04,  axis: 'y', tilt: 0.22, alpha: 1.0,  energy: 1.3, maxEdge: 200, grow: true },
    drift:        { shape: 'drift',     cx: 960,  cy: 540, cz: 600, scale: 1.0,  spin: 0.012, axis: 'y', tilt: 0,    alpha: 0.4,  energy: 0.35, maxEdge: 240 }
  };

  // k-nearest-neighbour edges inside one shape
  function buildEdges(pts, k, maxDist) {
    var n = pts.length, seen = {}, edges = [], adj = [];
    for (var i = 0; i < n; i++) adj.push([]);
    var max2 = maxDist * maxDist;
    for (var a = 0; a < n; a++) {
      var best = [];
      for (var b = 0; b < n; b++) {
        if (a === b) continue;
        var dx = pts[a].x - pts[b].x, dy = pts[a].y - pts[b].y, dz = pts[a].z - pts[b].z;
        var d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > max2) continue;
        if (best.length < k) { best.push([d2, b]); best.sort(function (p, q) { return p[0] - q[0]; }); }
        else if (d2 < best[k - 1][0]) { best[k - 1] = [d2, b]; best.sort(function (p, q) { return p[0] - q[0]; }); }
      }
      for (var j = 0; j < best.length; j++) {
        var c = best[j][1], lo = a < c ? a : c, hi = a < c ? c : a, key = lo * 4096 + hi;
        if (seen[key]) continue;
        seen[key] = 1;
        edges.push(lo, hi);
        adj[lo].push(hi); adj[hi].push(lo);
      }
    }
    return { list: edges, adj: adj };
  }

  // ---------- sprites ----------
  function makeGlowSprite(size, stops) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    paintGlowSprite(c, stops);
    return c;
  }

  function paintGlowSprite(c, stops) {
    var size = c.width, g = c.getContext('2d');
    var grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (var i = 0; i < stops.length; i++) grad.addColorStop(stops[i][0], stops[i][1]);
    g.clearRect(0, 0, size, size);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }

  // ---------- colour themes ----------
  // Each slide chooses a theme with data-theme ("violet" or "green"). Stops are
  // [position, r, g, b, alpha] and line up between themes, so a change of theme
  // blends every colour smoothly (THEME_DUR seconds).
  var THEME_DUR = 1.8;
  var THEMES = {
    violet: {
      accent: [180, 130, 255],
      core: [240, 236, 248],
      glow: [[0, 244, 236, 255, 1], [0.08, 200, 166, 255, 0.95], [0.22, 150, 96, 255, 0.42], [0.5, 180, 130, 255, 0.1], [1, 180, 130, 255, 0]],
      soft: [[0, 160, 104, 255, 0.5], [0.55, 160, 104, 255, 0.18], [1, 160, 104, 255, 0]]
    },
    green: {
      accent: [0, 200, 120],
      core: [234, 246, 239],
      glow: [[0, 225, 255, 238, 1], [0.08, 120, 255, 190, 0.95], [0.22, 0, 214, 130, 0.42], [0.5, 0, 200, 120, 0.1], [1, 0, 200, 120, 0]],
      soft: [[0, 0, 200, 120, 0.5], [0.55, 0, 200, 120, 0.18], [1, 0, 200, 120, 0]]
    }
  };

  function mixRgb(a, b, t) {
    return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
  }
  function mixStops(a, b, t) {
    var out = [];
    for (var i = 0; i < a.length; i++) {
      var c = mixRgb(a[i].slice(1, 4), b[i].slice(1, 4), t);
      var al = a[i][4] + (b[i][4] - a[i][4]) * t;
      out.push([a[i][0], 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + al.toFixed(3) + ')']);
    }
    return out;
  }
  function rgbCss(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }

  // ---------- step helpers shared with deck.js ----------
  function parseSteps(str) {
    // "1,3" | "2-4" | "2+" -> { set: {1:true,...}, from: Infinity }
    var out = { set: {}, from: Infinity };
    if (!str) return out;
    str.split(',').forEach(function (part) {
      part = part.trim();
      if (!part) return;
      if (/^\d+\+$/.test(part)) { out.from = Math.min(out.from, parseInt(part, 10)); return; }
      var m = part.match(/^(\d+)-(\d+)$/);
      if (m) { for (var i = +m[1]; i <= +m[2]; i++) out.set[i] = true; return; }
      out.set[parseInt(part, 10)] = true;
    });
    return out;
  }
  function stepHas(parsed, step) { return !!parsed.set[step] || step >= parsed.from; }
  function isShown(el, step) {
    var a = el.getAttribute('data-appear'), u = el.getAttribute('data-until');
    var appear = a === null ? 0 : parseInt(a, 10);
    var until = u === null ? Infinity : parseInt(u, 10);
    return step >= appear && step <= until;
  }

  // ---------- Diagram (built from the slide's HTML) ----------
  function parseFlow(str) {
    // "1:fwd,2:both" -> {1:'fwd', 2:'both'}
    var out = {};
    if (!str) return out;
    str.split(',').forEach(function (p) {
      var kv = p.split(':');
      if (kv.length === 2) out[parseInt(kv[0], 10)] = kv[1].trim();
    });
    return out;
  }

  function buildDiagram(slideEl) {
    var root = slideEl.querySelector('.diagram');
    if (!root) return null;
    var nodes = {}, nodeList = [], edges = [];
    root.querySelectorAll('.dnode').forEach(function (el) {
      var n = {
        el: el,
        id: el.getAttribute('data-id'),
        x: parseFloat(el.getAttribute('data-x')) || 0,
        y: parseFloat(el.getAttribute('data-y')) || 0,
        r: parseFloat(el.getAttribute('data-r')) || 0,
        kind: el.getAttribute('data-kind') || 'node',
        active: parseSteps(el.getAttribute('data-active')),
        vis: 0, act: 0, flash: 0, draw: 0, phase: Math.random() * TAU
      };
      nodes[n.id] = n;
      nodeList.push(n);
    });
    root.querySelectorAll('.dedge').forEach(function (el) {
      var a = nodes[el.getAttribute('data-from')], b = nodes[el.getAttribute('data-to')];
      if (!a || !b) return;
      var cx, cy, c = el.getAttribute('data-c'), bend = parseFloat(el.getAttribute('data-bend')) || 0;
      if (c) { var cc = c.split(','); cx = +cc[0]; cy = +cc[1]; }
      else {
        var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        cx = mx - (dy / len) * bend; cy = my + (dx / len) * bend;
      }
      var pts = [], N = 40;
      for (var i = 0; i <= N; i++) {
        var t = i / N, mt = 1 - t;
        pts.push(mt * mt * a.x + 2 * mt * t * cx + t * t * b.x, mt * mt * a.y + 2 * mt * t * cy + t * t * b.y);
      }
      var length = 0;
      for (var j = 2; j < pts.length; j += 2) length += Math.hypot(pts[j] - pts[j - 2], pts[j + 1] - pts[j - 1]);
      edges.push({
        el: el, a: a, b: b, pts: pts, length: length,
        flow: parseFlow(el.getAttribute('data-flow')),
        active: parseSteps(el.getAttribute('data-active')),
        ambient: el.getAttribute('data-appear') === null && el.getAttribute('data-flow') === null,
        vis: 0, draw: 0, act: 0, spawnIn: Math.random() * 0.6
      });
    });
    return { nodes: nodes, nodeList: nodeList, edges: edges, pulses: [], fade: 1 };
  }

  function nodeRadius(n) {
    switch (n.kind) {
      case 'hub': return 46;
      case 'tool': return 24;
      case 'stage': return 32;
      case 'memory': return 9;
      case 'end': return 10;
      case 'slot': return 4;
      default: return 0;
    }
  }

  // point along an edge polyline, t in 0..1
  function edgePoint(e, t, out) {
    var N = e.pts.length / 2 - 1, f = clamp(t, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), r = f - i;
    out[0] = e.pts[i * 2] + (e.pts[i * 2 + 2] - e.pts[i * 2]) * r;
    out[1] = e.pts[i * 2 + 1] + (e.pts[i * 2 + 3] - e.pts[i * 2 + 1]) * r;
    return out;
  }

  // ---------- Scene ----------
  function Scene(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    if (!this.ctx) throw new Error('Canvas 2D is not available');
    this.reduced = !!opts.reducedMotion;
    this.lite = !!opts.lite;
    this.time = 0;
    this.last = 0;
    this.running = false;
    this.mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    this.fps = { start: 0, frames: 0, time: 0, slowWindows: 0 };
    this.onLowFps = opts.onLowFps || null;
    this.lowFpsReported = false;

    // colour theme: themeT is 0 for violet and 1 for green; it moves towards themeTarget
    this.glow = makeGlowSprite(128, []);
    this.soft = makeGlowSprite(128, []);
    this.themeT = 1;
    this.themeTarget = 1;
    this.themeReady = false;
    this.applyTheme(1);
    this.redGlow = makeGlowSprite(64, [
      [0, 'rgba(255,220,210,1)'], [0.2, 'rgba(255,107,91,0.6)'], [1, 'rgba(255,107,91,0)']
    ]);

    this.build(this.lite ? 130 : 240);
    this.dust = [];
    var rnd = mulberry32(99);
    for (var i = 0; i < 22; i++) {
      this.dust.push({ x: rnd() * SW, y: rnd() * SH, r: 40 + rnd() * 120, a: 0.025 + rnd() * 0.05, vx: (rnd() - 0.5) * 6, vy: -2 - rnd() * 5 });
    }

    this.preset = PRESETS.brain;
    this.fromPreset = null;
    this.morph = 1;
    this.morphDur = 1.9;
    this.presetTime = 0;
    this.energy = this.preset.energy;
    this.diagram = null;
    this.oldDiagram = null;
    this.step = 0;
    this.pulses = [];
    this.intro = 0;            // 0..1 opening fade-in of the network

    this.resize();
    var self = this;
    global.addEventListener('resize', function () { self.resize(); });
    global.addEventListener('pointermove', function (e) {
      self.mouse.tx = (e.clientX / global.innerWidth - 0.5) * 2;
      self.mouse.ty = (e.clientY / global.innerHeight - 0.5) * 2;
    }, { passive: true });
  }

  Scene.prototype.build = function (n) {
    this.n = n;
    var rnd = mulberry32(7);
    this.shapes = {};
    var self = this;
    Object.keys(SHAPES).forEach(function (name) {
      var pts = SHAPES[name](n, mulberry32(name.length * 31 + 5));
      // sort so that node i in one shape is near node i in the next: coherent morphs
      pts.sort(function (p, q) { return (p.x + p.y * 0.35) - (q.x + q.y * 0.35); });
      self.shapes[name] = { pts: pts, edgesByMax: {} };
    });
    this.nodes = [];
    for (var i = 0; i < n; i++) {
      this.nodes.push({ x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, flash: 0, delay: rnd() * 0.35, size: 0.7 + rnd() * 0.7, twinkle: rnd() * TAU });
    }
    this.sx = new Float32Array(n);
    this.sy = new Float32Array(n);
    this.sp = new Float32Array(n);
    this.sa = new Float32Array(n);
  };

  Scene.prototype.edgesFor = function (preset) {
    var shape = this.shapes[preset.shape];
    var key = preset.maxEdge;
    if (!shape.edgesByMax[key]) shape.edgesByMax[key] = buildEdges(shape.pts, preset.shape === 'lattice' ? 4 : 3, preset.maxEdge);
    return shape.edgesByMax[key];
  };

  Scene.prototype.resize = function () {
    var w = global.innerWidth, h = global.innerHeight;
    var maxDpr = this.lite ? 1 : 1.5;
    this.dpr = Math.min(global.devicePixelRatio || 1, maxDpr);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.w = w; this.h = h;
    this.s = Math.min(w / SW, h / SH);
    this.ox = (w - SW * this.s) / 2;
    this.oy = (h - SH * this.s) / 2;
  };

  Scene.prototype.setLite = function (on) {
    if (this.lite === on) return;
    this.lite = on;
    var preset = this.preset;
    this.build(on ? 130 : 240);
    this.fromPreset = null;
    this.morph = 1;
    this.preset = preset;
    this.pulses = [];
    this.resize();
  };

  // Repaints the glow sprites and line colours for a blend between the themes.
  Scene.prototype.applyTheme = function (t) {
    var A = THEMES.violet, B = THEMES.green;
    paintGlowSprite(this.glow, mixStops(A.glow, B.glow, t));
    paintGlowSprite(this.soft, mixStops(A.soft, B.soft, t));
    this.accent = rgbCss(mixRgb(A.accent, B.accent, t));
    this.core = rgbCss(mixRgb(A.core, B.core, t));
  };

  // Called by the deck on every slide or step change.
  Scene.prototype.setSlide = function (slideEl, step, isNewSlide) {
    this.step = step;
    this.themeTarget = slideEl.getAttribute('data-theme') === 'violet' ? 0 : 1;
    if (!this.themeReady) {
      // first slide: start in its colours without a transition
      this.themeReady = true;
      this.themeT = this.themeTarget;
      this.applyTheme(this.themeT);
    }
    var name = slideEl.getAttribute('data-formation') || 'brain';
    var preset = PRESETS[name] || PRESETS.brain;
    if (isNewSlide) {
      if (preset !== this.preset) {
        // freeze the current positions and morph from there
        for (var i = 0; i < this.n; i++) {
          var nd = this.nodes[i];
          nd.fx = nd.x; nd.fy = nd.y; nd.fz = nd.z;
        }
        this.fromPreset = this.preset;
        this.preset = preset;
        this.morph = 0;
        this.presetTime = 0;
        this.pulses = [];
      }
      if (this.diagram) { this.oldDiagram = this.diagram; this.oldDiagram.fade = 1; }
      this.diagram = buildDiagram(slideEl);
    }
    this.energy = preset.energy * (1 + step * 0.18);
    if (this.diagram) this.diagram.step = step;
  };

  Scene.prototype.start = function () {
    if (this.running) return;
    this.running = true;
    var self = this;
    function frame(ts) {
      if (!self.running) return;
      var t = ts / 1000;
      var raw = self.last ? t - self.last : 0;
      var dt = raw ? Math.min(raw, 0.05) : 1 / 60;
      self.last = t;
      self.trackFps(raw, t);
      self.update(dt);
      self.render();
      global.requestAnimationFrame(frame);
    }
    global.requestAnimationFrame(frame);
  };

  // Real-time frame-rate check. After the page settles (2.5 s), every 2 s of
  // real time counts as one window; two slow windows in a row (< 36 fps) ask
  // the deck to switch to light mode. Long gaps (hidden tab) are ignored.
  Scene.prototype.trackFps = function (raw, t) {
    var f = this.fps;
    if (this.lite || this.lowFpsReported || !raw) return;
    if (!f.start) f.start = t;
    if (t - f.start < 2.5) return;
    if (raw > 0.5) { f.frames = 0; f.time = 0; return; }
    f.frames++;
    f.time += raw;
    if (f.time < 2) return;
    f.slowWindows = f.frames / f.time < 36 ? f.slowWindows + 1 : 0;
    f.frames = 0;
    f.time = 0;
    if (f.slowWindows >= 2) {
      this.lowFpsReported = true;
      if (this.onLowFps) this.onLowFps();
    }
  };

  // ---------- update ----------
  Scene.prototype.presetPos = function (preset, p, t, out) {
    var sc = preset.scale;
    if (preset.grow) sc *= 0.7 + 0.42 * (1 - Math.exp(-t / 3.5));
    var x = p.x * sc, y = p.y * sc, z = p.z * sc;
    var a = this.reduced ? 0.4 : preset.spin * t + 0.4, ca = Math.cos(a), sa = Math.sin(a), x2, y2, z2;
    if (preset.axis === 'z') { x2 = x * ca - y * sa; y2 = x * sa + y * ca; z2 = z; }
    else { x2 = x * ca + z * sa; z2 = -x * sa + z * ca; y2 = y; }
    var ct = Math.cos(preset.tilt), st = Math.sin(preset.tilt);
    var y3 = y2 * ct - z2 * st, z3 = y2 * st + z2 * ct;
    out.x = x2 + preset.cx - SW / 2;
    out.y = y3 + preset.cy - SH / 2;
    out.z = z3 + preset.cz;
    return out;
  };

  Scene.prototype.update = function (dt) {
    var motion = this.reduced ? 0 : 1;
    this.time += dt;
    this.presetTime += dt * motion;
    this.intro = Math.min(1, this.intro + dt / 2.2);
    if (this.morph < 1) this.morph = Math.min(1, this.morph + dt / (this.reduced ? 0.01 : this.morphDur));
    if (this.themeT !== this.themeTarget) {
      var stepT = this.reduced ? 1 : dt / THEME_DUR;
      this.themeT = this.themeTarget > this.themeT
        ? Math.min(this.themeTarget, this.themeT + stepT)
        : Math.max(this.themeTarget, this.themeT - stepT);
      this.applyTheme(easeInOut(this.themeT));
    }

    this.mouse.x = damp(this.mouse.x, this.mouse.tx * motion, 1.5, dt);
    this.mouse.y = damp(this.mouse.y, this.mouse.ty * motion, 1.5, dt);

    var shape = this.shapes[this.preset.shape].pts, tmp = { x: 0, y: 0, z: 0 };
    for (var i = 0; i < this.n; i++) {
      var nd = this.nodes[i];
      this.presetPos(this.preset, shape[i], this.presetTime, tmp);
      if (this.morph < 1) {
        var local = easeInOut(clamp((this.morph - nd.delay * 0.5) / (1 - nd.delay * 0.5), 0, 1));
        nd.x = nd.fx + (tmp.x - nd.fx) * local;
        nd.y = nd.fy + (tmp.y - nd.fy) * local;
        nd.z = nd.fz + (tmp.z - nd.fz) * local;
      } else {
        nd.x = tmp.x; nd.y = tmp.y; nd.z = tmp.z;
      }
      nd.flash = Math.max(0, nd.flash - dt * 1.6);
    }

    // signals travelling through the network ("neurons firing")
    if (!this.reduced && this.morph > 0.85) {
      var edges = this.edgesFor(this.preset);
      var rate = this.energy * (this.lite ? 2.5 : 5);
      var maxPulses = this.lite ? 14 : 34;
      if (this.pulses.length < maxPulses && Math.random() < rate * dt && edges.list.length) {
        var e = Math.floor(Math.random() * (edges.list.length / 2)) * 2;
        var fwd = Math.random() < 0.5;
        this.pulses.push({ a: edges.list[fwd ? e : e + 1], b: edges.list[fwd ? e + 1 : e], t: 0, hops: 0 });
      }
      for (var p = this.pulses.length - 1; p >= 0; p--) {
        var pl = this.pulses[p], A = this.nodes[pl.a], B = this.nodes[pl.b];
        var len = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z) || 1;
        pl.t += (dt * 340) / len;
        if (pl.t >= 1) {
          B.flash = 1;
          var nb = edges.adj[pl.b];
          if (pl.hops < 5 && nb.length > 1 && Math.random() < 0.72) {
            var next = nb[Math.floor(Math.random() * nb.length)];
            if (next === pl.a) next = nb[(nb.indexOf(next) + 1) % nb.length];
            pl.a = pl.b; pl.b = next; pl.t = 0; pl.hops++;
          } else this.pulses.splice(p, 1);
        }
      }
    } else if (this.morph <= 0.85) this.pulses.length = 0;

    for (var d = 0; d < this.dust.length; d++) {
      var du = this.dust[d];
      du.x += du.vx * dt * motion; du.y += du.vy * dt * motion;
      if (du.y < -200) du.y = SH + 200;
      if (du.x < -200) du.x = SW + 200; else if (du.x > SW + 200) du.x = -200;
    }

    if (this.diagram) this.updateDiagram(this.diagram, dt, true);
    if (this.oldDiagram) {
      this.oldDiagram.fade -= dt / 0.45;
      this.updateDiagram(this.oldDiagram, dt, false);
      if (this.oldDiagram.fade <= 0) this.oldDiagram = null;
    }
  };

  Scene.prototype.updateDiagram = function (dg, dt, live) {
    var step = dg.step || 0, i;
    for (i = 0; i < dg.nodeList.length; i++) {
      var n = dg.nodeList[i];
      var shown = live && isShown(n.el, step);
      var active = live && shown && stepHas(n.active, step);
      n.vis = damp(n.vis, shown ? 1 : 0, shown ? 4 : 8, dt);
      n.act = damp(n.act, active ? 1 : 0, 4, dt);
      n.flash = Math.max(0, n.flash - dt * 2);
      n.draw = shown ? Math.min(1, n.draw + dt / 1.6) : Math.max(0, n.draw - dt / 0.4);
    }
    for (i = 0; i < dg.edges.length; i++) {
      var e = dg.edges[i];
      var vis = live && isShown(e.el, step) && e.a.vis > 0.05 && e.b.vis > 0.05;
      e.vis = damp(e.vis, vis ? 1 : 0, 5, dt);
      e.draw = vis ? Math.min(1, e.draw + dt / 0.9) : Math.max(0, e.draw - dt / 0.35);
      e.act = damp(e.act, live && stepHas(e.active, step) ? 1 : 0, 4, dt);
      var dir = live ? e.flow[step] : null;
      if (dir && e.draw >= 1 && !this.reduced) {
        e.spawnIn -= dt;
        if (e.spawnIn <= 0) {
          e.spawnIn = 0.55 + Math.random() * 0.55;
          if (dir === 'fwd' || dir === 'both') dg.pulses.push({ e: e, t: 0, dir: 1 });
          if (dir === 'back' || (dir === 'both' && Math.random() < 0.6)) dg.pulses.push({ e: e, t: 1, dir: -1, delay: dir === 'both' ? 0.35 : 0 });
        }
      }
    }
    for (i = dg.pulses.length - 1; i >= 0; i--) {
      var p = dg.pulses[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.t += p.dir * dt * (380 / Math.max(160, p.e.length));
      if (p.t > 1 || p.t < 0) {
        (p.dir > 0 ? p.e.b : p.e.a).flash = 1;
        dg.pulses.splice(i, 1);
      }
    }
  };

  // ---------- render ----------
  Scene.prototype.render = function () {
    var ctx = this.ctx, dpr = this.dpr, k = this.s * dpr, ox = this.ox * dpr, oy = this.oy * dpr;
    var W = this.canvas.width, H = this.canvas.height;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    var intro = easeInOut(this.intro);
    var presetAlpha = this.fromPreset && this.morph < 1
      ? this.fromPreset.alpha + (this.preset.alpha - this.fromPreset.alpha) * easeInOut(this.morph)
      : this.preset.alpha;
    var alpha = presetAlpha * intro;

    // key light: a soft bloom in the theme colour behind the formation
    var lcx = ox + this.preset.cx * k, lcy = oy + this.preset.cy * k, lr = 760 * k;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22 * alpha;
    ctx.drawImage(this.soft, lcx - lr, lcy - lr, lr * 2, lr * 2);

    // camera: slow drift + a little mouse parallax (ambient layer only)
    var tt = this.reduced ? 0 : this.time;
    var yaw = Math.sin(tt * 0.07) * 0.05 + this.mouse.x * 0.035;
    var pitch = Math.sin(tt * 0.05 + 1) * 0.03 + this.mouse.y * 0.025;
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    var zoom = 1 + (1 - intro) * 0.25;

    var n = this.n, i;
    for (i = 0; i < n; i++) {
      var nd = this.nodes[i];
      var x = nd.x * cy + nd.z * sy, z = -nd.x * sy + nd.z * cy;
      var y = nd.y * cp - z * sp; z = nd.y * sp + z * cp;
      z = z / zoom + (1 - intro) * 900;
      var d = FOCAL + z;
      if (d < 80) { this.sa[i] = 0; continue; }
      var p = FOCAL / d;
      this.sx[i] = ox + (SW / 2 + x * p) * k;
      this.sy[i] = oy + (SH / 2 + y * p) * k;
      this.sp[i] = p;
      this.sa[i] = clamp(1.3 - (z + 200) / 1500, 0.12, 1);
    }

    // edges, batched into alpha buckets
    var curEdges = this.edgesFor(this.preset).list;
    var edgeFadeIn = smooth(0.45, 1, this.morph);
    this.drawEdgeSet(curEdges, alpha * edgeFadeIn, k);
    if (this.fromPreset && this.morph < 1) {
      this.drawEdgeSet(this.edgesFor(this.fromPreset).list, alpha * (1 - smooth(0, 0.35, this.morph)), k);
    }

    // nodes
    ctx.globalCompositeOperation = 'lighter';
    var glow = this.glow;
    for (i = 0; i < n; i++) {
      var a = this.sa[i];
      if (a <= 0) continue;
      var ndd = this.nodes[i];
      var tw = this.reduced ? 1 : 0.82 + 0.18 * Math.sin(this.time * 1.7 + ndd.twinkle);
      var sz = (13 + ndd.flash * 30) * ndd.size * this.sp[i] * k;
      ctx.globalAlpha = clamp(a * alpha * (0.55 * tw + ndd.flash * 0.8), 0, 1);
      ctx.drawImage(glow, this.sx[i] - sz, this.sy[i] - sz, sz * 2, sz * 2);
    }

    // signals
    if (this.pulses.length) {
      for (i = 0; i < this.pulses.length; i++) {
        var pl = this.pulses[i], A = pl.a, B = pl.b;
        if (this.sa[A] <= 0 || this.sa[B] <= 0) continue;
        var px = this.sx[A] + (this.sx[B] - this.sx[A]) * pl.t;
        var py = this.sy[A] + (this.sy[B] - this.sy[A]) * pl.t;
        var pp = this.sp[A] + (this.sp[B] - this.sp[A]) * pl.t;
        var ps = 20 * pp * k;
        ctx.globalAlpha = clamp(alpha * this.sa[A] * 0.95, 0, 1);
        ctx.drawImage(glow, px - ps, py - ps, ps * 2, ps * 2);
        // short trail
        var tx = this.sx[A] + (this.sx[B] - this.sx[A]) * Math.max(0, pl.t - 0.12);
        var ty = this.sy[A] + (this.sy[B] - this.sy[A]) * Math.max(0, pl.t - 0.12);
        ctx.globalAlpha = clamp(alpha * 0.35, 0, 1);
        ctx.drawImage(glow, tx - ps * 0.7, ty - ps * 0.7, ps * 1.4, ps * 1.4);
      }
    }

    // floating dust: out-of-focus particles close to the "camera"
    if (!this.lite) {
      for (i = 0; i < this.dust.length; i++) {
        var du = this.dust[i], dr = du.r * k;
        ctx.globalAlpha = du.a * intro;
        ctx.drawImage(this.soft, ox + du.x * k - dr, oy + du.y * k - dr, dr * 2, dr * 2);
      }
    }

    // diagram layer (focal plane, no camera movement)
    if (this.oldDiagram) this.renderDiagram(this.oldDiagram, Math.max(0, this.oldDiagram.fade), k, ox, oy);
    if (this.diagram) this.renderDiagram(this.diagram, 1, k, ox, oy);

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  Scene.prototype.drawEdgeSet = function (list, alpha, k) {
    if (alpha <= 0.01) return;
    var ctx = this.ctx, BUCKETS = 4, b, i;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = Math.max(0.6, 1.1 * k);
    for (b = 0; b < BUCKETS; b++) {
      var lo = b / BUCKETS, hi = (b + 1) / BUCKETS, any = false;
      ctx.beginPath();
      for (i = 0; i < list.length; i += 2) {
        var A = list[i], B = list[i + 1];
        var aa = this.sa[A], ab = this.sa[B];
        if (aa <= 0 || ab <= 0) continue;
        var depth = (aa + ab) * 0.5;
        var f = Math.max(this.nodes[A].flash, this.nodes[B].flash);
        var v = clamp(depth * 0.8 + f * 0.25, 0, 0.999);
        if (v < lo || v >= hi) continue;
        ctx.moveTo(this.sx[A], this.sy[A]);
        ctx.lineTo(this.sx[B], this.sy[B]);
        any = true;
      }
      if (any) {
        ctx.globalAlpha = clamp(alpha * (0.07 + hi * 0.3), 0, 1);
        ctx.strokeStyle = this.accent;
        ctx.stroke();
      }
    }
  };

  Scene.prototype.renderDiagram = function (dg, fade, k, ox, oy) {
    if (fade <= 0) return;
    var ctx = this.ctx, i, pt = [0, 0];
    var X = function (x) { return ox + x * k; }, Y = function (y) { return oy + y * k; };
    var t = this.reduced ? 0 : this.time;

    // edges
    ctx.lineCap = 'round';
    for (i = 0; i < dg.edges.length; i++) {
      var e = dg.edges[i];
      var drawAmt = e.ambient ? Math.min(e.a.vis, e.b.vis) : e.draw;
      if (drawAmt <= 0.001) continue;
      var visA = e.ambient ? Math.min(e.a.vis, e.b.vis) * 0.5 : e.vis;
      var energy = Math.max(e.act, (e.flow[dg.step] ? 0.55 : 0));
      var trimA = nodeRadius(e.a) / Math.max(1, e.length), trimB = nodeRadius(e.b) / Math.max(1, e.length);
      var t0 = trimA, t1 = t0 + (1 - trimB - t0) * drawAmt;
      if (t1 <= t0) continue;
      var N = e.pts.length / 2 - 1;
      ctx.beginPath();
      edgePoint(e, t0, pt); ctx.moveTo(X(pt[0]), Y(pt[1]));
      for (var s = Math.ceil(t0 * N); s <= Math.floor(t1 * N); s++) ctx.lineTo(X(e.pts[s * 2]), Y(e.pts[s * 2 + 1]));
      edgePoint(e, t1, pt); ctx.lineTo(X(pt[0]), Y(pt[1]));
      ctx.globalCompositeOperation = 'lighter';
      if (energy > 0.05) {
        ctx.globalAlpha = 0.1 * energy * fade * visA;
        ctx.lineWidth = 9 * k;
        ctx.strokeStyle = this.accent;
        ctx.stroke();
      }
      ctx.globalAlpha = clamp((0.22 + 0.6 * energy) * fade * visA, 0, 1);
      ctx.lineWidth = Math.max(1, 1.8 * k);
      ctx.strokeStyle = this.accent;
      ctx.stroke();
    }

    // pulses on edges
    for (i = 0; i < dg.pulses.length; i++) {
      var p = dg.pulses[i];
      if (p.delay > 0) continue;
      edgePoint(p.e, p.t, pt);
      var ps = 26 * k;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.95 * fade;
      ctx.drawImage(this.glow, X(pt[0]) - ps, Y(pt[1]) - ps, ps * 2, ps * 2);
      for (var tr = 1; tr <= 3; tr++) {
        edgePoint(p.e, p.t - p.dir * tr * 0.035, pt);
        var ts = ps * (1 - tr * 0.2);
        ctx.globalAlpha = 0.28 * fade / tr;
        ctx.drawImage(this.glow, X(pt[0]) - ts, Y(pt[1]) - ts, ts * 2, ts * 2);
      }
    }

    // nodes
    for (i = 0; i < dg.nodeList.length; i++) {
      var n = dg.nodeList[i];
      var v = n.vis * fade;
      if (v <= 0.01 || n.kind === 'none') continue;
      var x = X(n.x), y = Y(n.y), act = n.act, fl = n.flash;
      var breathe = this.reduced ? 1 : 0.85 + 0.15 * Math.sin(t * 2.2 + n.phase);
      ctx.globalCompositeOperation = 'lighter';

      if (n.kind === 'hub') {
        var g = (150 + 60 * act + 40 * fl) * k * breathe;
        ctx.globalAlpha = 0.55 * v;
        ctx.drawImage(this.glow, x - g, y - g, g * 2, g * 2);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = v;
        ctx.fillStyle = this.core;
        ctx.beginPath(); ctx.arc(x, y, 13 * k, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = this.accent;
        ctx.lineWidth = Math.max(1, 2 * k);
        ctx.globalAlpha = (0.55 + 0.4 * act) * v;
        ctx.beginPath(); ctx.arc(x, y, 30 * k, t * 0.9, t * 0.9 + TAU * 0.32); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 30 * k, t * 0.9 + Math.PI, t * 0.9 + Math.PI + TAU * 0.18); ctx.stroke();
        ctx.globalAlpha = (0.3 + 0.35 * act) * v;
        ctx.beginPath(); ctx.arc(x, y, 44 * k, -t * 0.6, -t * 0.6 + TAU * 0.55); ctx.stroke();
      } else if (n.kind === 'tool' || n.kind === 'stage') {
        var R = (n.kind === 'tool' ? 22 : 30) * k;
        var gg = (R / k * 3.2 + 50 * act + 30 * fl) * k;
        ctx.globalAlpha = (0.12 + 0.45 * act + 0.4 * fl) * v;
        ctx.drawImage(this.glow, x - gg, y - gg, gg * 2, gg * 2);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.92 * v;
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (0.45 + 0.55 * Math.max(act, fl)) * v;
        ctx.strokeStyle = this.accent;
        ctx.lineWidth = Math.max(1, (1.6 + act) * k);
        ctx.beginPath(); ctx.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + TAU * n.draw); ctx.stroke();
        if (n.kind === 'tool') {
          ctx.globalAlpha = (0.5 + 0.5 * act) * v;
          ctx.fillStyle = this.accent;
          ctx.beginPath(); ctx.arc(x, y, 3.5 * k, 0, TAU); ctx.fill();
        }
      } else if (n.kind === 'ring') {
        var rr = n.r * k;
        ctx.globalAlpha = (0.08 + 0.1 * act) * v;
        ctx.lineWidth = 14 * k;
        ctx.strokeStyle = this.accent;
        var a0 = -Math.PI / 2;
        ctx.beginPath(); ctx.arc(x, y, rr, a0, a0 + TAU * n.draw); ctx.stroke();
        ctx.globalAlpha = (0.5 + 0.3 * act * breathe) * v;
        ctx.lineWidth = Math.max(1, 1.6 * k);
        ctx.beginPath(); ctx.arc(x, y, rr, a0, a0 + TAU * n.draw); ctx.stroke();
        // small markers travelling around the ring: someone is watching
        if (n.draw >= 1) {
          for (var m = 0; m < 3; m++) {
            var ang = t * 0.35 + m * TAU / 3, ms = 18 * k;
            ctx.globalAlpha = 0.8 * v;
            ctx.drawImage(this.glow, x + Math.cos(ang) * rr - ms, y + Math.sin(ang) * rr - ms, ms * 2, ms * 2);
          }
        }
      } else {
        // memory, slot, end
        var base = n.kind === 'slot' ? 26 : n.kind === 'end' ? 46 : 40;
        var gs = (base + 50 * act + 40 * fl) * k * (n.kind === 'slot' ? 1 : breathe);
        ctx.globalAlpha = (n.kind === 'slot' ? 0.35 : 0.6 + 0.4 * act) * v;
        ctx.drawImage(this.glow, x - gs, y - gs, gs * 2, gs * 2);
        if (n.kind === 'memory' && act > 0.05) {
          ctx.globalAlpha = 0.8 * act * v;
          ctx.strokeStyle = this.accent;
          ctx.lineWidth = Math.max(1, 1.5 * k);
          ctx.beginPath(); ctx.arc(x, y, (18 + 4 * breathe) * k, 0, TAU); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  global.AIP = global.AIP || {};
  global.AIP.Scene = Scene;
  global.AIP.steps = { parse: parseSteps, has: stepHas, isShown: isShown };
  global.AIP.STAGE = { w: SW, h: SH };
})(window);
