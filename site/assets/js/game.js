/* game.js: the tiny platform game that the "agent" builds on slide 05.
   Step 3 builds the level, step 4 runs a test with a bug (no platform collision),
   step 5 freezes on the bug, step 6 runs the fixed game until the level is complete.
   Timings match the code lines in main.css (.code-lines --cd). */
(function (global) {
  'use strict';

  var W = 920, H = 500;
  var GRAVITY = 1800, JUMP = -760, RUN = 220, SIZE = 28;
  var PLATFORMS = [
    { x: 40, y: 420, w: 260 },
    { x: 380, y: 340, w: 180 },
    { x: 640, y: 260, w: 240 }
  ];
  var COIN = { x: 760, y: 236, r: 11 };
  var JUMP_AT = [270, 520];
  var STEP_DT = 1 / 120;

  function Game(canvas, windowEl) {
    this.canvas = canvas;
    this.win = windowEl;
    this.ctx = canvas.getContext('2d');
    this.step = 0;
    this.active = false;
    this.t = 0;
    this.acc = 0;
    this.last = 0;
    this.sparks = [];
    this.resetSim();
    this.resize();
    var self = this;
    global.addEventListener('resize', function () { self.resize(); });
  }

  Game.prototype.resize = function () {
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scale')) || 1;
    var ratio = Math.max(1, Math.min(2.5, dpr * scale));
    this.canvas.width = Math.round(W * ratio);
    this.canvas.height = Math.round(H * ratio);
    this.ratio = ratio;
  };

  Game.prototype.resetSim = function () {
    this.p = { x: 60, y: 420 - SIZE, vx: 0, vy: 0, ground: true, jumps: 0, dead: false, won: false };
    this.coinTaken = false;
    this.endTimer = 0;
    this.sparks = [];
  };

  Game.prototype.setStep = function (step) {
    if (step === this.step && this.t > 0) return;
    this.step = step;
    this.t = 0;
    this.resetSim();
    this.win.classList.remove('is-failing', 'is-passing');
    if (step === 5) {
      // freeze on the moment the player falls through the second platform
      this.p.x = 428; this.p.y = 340 - SIZE * 0.4; this.p.dead = true;
      this.win.classList.add('is-failing');
    }
  };

  Game.prototype.setActive = function (on) {
    if (on === this.active) return;
    this.active = on;
    if (on) {
      this.last = 0;
      var self = this;
      var loop = function (ts) {
        if (!self.active) return;
        var now = ts / 1000;
        var dt = self.last ? Math.min(now - self.last, 0.05) : 1 / 60;
        self.last = now;
        self.update(dt);
        self.render();
        global.requestAnimationFrame(loop);
      };
      global.requestAnimationFrame(loop);
    }
  };

  // ---------- simulation ----------
  Game.prototype.update = function (dt) {
    this.t += dt;
    var running = this.step === 4 || this.step === 6;
    if (running) {
      var startDelay = this.step === 4 ? 0.5 : 1.0;
      if (this.t > startDelay) {
        this.acc += dt;
        while (this.acc >= STEP_DT) { this.tick(STEP_DT, this.step === 6); this.acc -= STEP_DT; }
      }
      if (this.p.dead || this.p.won) {
        this.endTimer += dt;
        if (this.p.dead) this.win.classList.add('is-failing');
        if (this.p.won) this.win.classList.add('is-passing');
        if (this.endTimer > (this.p.won ? 2.6 : 1.6)) {
          this.resetSim();
          this.t = startDelay - 0.2;
          if (this.step === 4) this.win.classList.remove('is-failing');
        }
      }
    }
    for (var i = this.sparks.length - 1; i >= 0; i--) {
      var s = this.sparks[i];
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 600 * dt; s.life -= dt;
      if (s.life <= 0) this.sparks.splice(i, 1);
    }
  };

  Game.prototype.tick = function (dt, collide) {
    var p = this.p;
    if (p.dead || p.won) return;
    p.vx = RUN;
    if (p.ground && p.jumps < JUMP_AT.length && p.x >= JUMP_AT[p.jumps]) {
      p.vy = JUMP; p.ground = false; p.jumps++;
    }
    var prevBottom = p.y + SIZE;
    p.vy += GRAVITY * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    var bottom = p.y + SIZE;
    p.ground = false;
    for (var i = 0; i < PLATFORMS.length; i++) {
      // The bug: before the fix, only the starting floor stops the player.
      if (!collide && i > 0) continue;
      var pf = PLATFORMS[i];
      var overlap = p.x + SIZE > pf.x && p.x < pf.x + pf.w;
      if (overlap && p.vy >= 0 && prevBottom <= pf.y + 0.5 && bottom >= pf.y) {
        p.y = pf.y - SIZE; p.vy = 0; p.ground = true;
      }
    }
    if (!this.coinTaken && collide) {
      var cx = Math.max(p.x, Math.min(COIN.x, p.x + SIZE)), cy = Math.max(p.y, Math.min(COIN.y, p.y + SIZE));
      if (Math.hypot(cx - COIN.x, cy - COIN.y) < COIN.r) {
        this.coinTaken = true;
        for (var s = 0; s < 14; s++) {
          var a = (s / 14) * Math.PI * 2;
          this.sparks.push({ x: COIN.x, y: COIN.y, vx: Math.cos(a) * 180, vy: Math.sin(a) * 180 - 120, life: 0.8 });
        }
      }
    }
    if (p.y > H + 60) p.dead = true;
    if (collide && p.ground && p.x >= 812) { p.won = true; p.vx = 0; }
  };

  // ---------- drawing ----------
  Game.prototype.render = function () {
    var ctx = this.ctx, r = this.ratio, step = this.step, t = this.t;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // faint grid
    ctx.strokeStyle = 'rgba(0,200,120,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var gx = 40; gx < W; gx += 40) { ctx.moveTo(gx + 0.5, 0); ctx.lineTo(gx + 0.5, H); }
    for (var gy = 20; gy < H; gy += 40) { ctx.moveTo(0, gy + 0.5); ctx.lineTo(W, gy + 0.5); }
    ctx.stroke();

    if (step < 3) return;

    // build timings (seconds after step 3 starts); afterwards everything is built
    var build = step === 3 ? t : 99;
    var playerIn = clamp01((build - 0.35) / 0.4);
    var platIn = clamp01((build - 1.1) / 0.7);
    var jumpHint = step === 3 && build > 2.0 && build < 2.6;
    var coinIn = clamp01((build - 3.0) / 0.4);

    // platforms
    for (var i = 0; i < PLATFORMS.length; i++) {
      var pf = PLATFORMS[i];
      var amt = clamp01(platIn * 1.6 - i * 0.3);
      if (amt <= 0) continue;
      var w = pf.w * easeOut(amt);
      var bugSpot = step === 5 && i === 1;
      var col = bugSpot ? '255,107,91' : '0,200,120';
      ctx.fillStyle = 'rgba(' + col + ',0.12)';
      ctx.fillRect(pf.x, pf.y, w, 16);
      ctx.strokeStyle = 'rgba(' + col + ',0.55)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pf.x + 0.75, pf.y + 0.75, w - 1.5, 14.5);
      ctx.save();
      ctx.shadowColor = 'rgb(' + col + ')';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = 'rgb(' + col + ')';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(pf.x, pf.y + 1); ctx.lineTo(pf.x + w, pf.y + 1); ctx.stroke();
      ctx.restore();
    }

    // coin
    if (coinIn > 0 && !this.coinTaken) {
      var sx = Math.abs(Math.cos(t * 3.2));
      ctx.save();
      ctx.globalAlpha = coinIn;
      ctx.translate(COIN.x, COIN.y);
      ctx.scale(Math.max(0.15, sx), 1);
      ctx.shadowColor = '#b8ffe0';
      ctx.shadowBlur = 14;
      ctx.strokeStyle = '#eaf6ef';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, COIN.r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // sparks
    for (var s = 0; s < this.sparks.length; s++) {
      var sp = this.sparks[s];
      ctx.globalAlpha = Math.max(0, sp.life / 0.8);
      ctx.fillStyle = '#b8ffe0';
      ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    // player
    if (playerIn > 0) {
      var p = this.p, hop = jumpHint ? -Math.sin(((build - 2.0) / 0.6) * Math.PI) * 40 : 0;
      var failing = p.dead || (step === 4 && p.jumps > 0 && p.y + SIZE > 345);
      var colr = failing ? '#ff6b5b' : '#00c878';
      ctx.save();
      ctx.globalAlpha = playerIn;
      ctx.shadowColor = colr;
      ctx.shadowBlur = 22;
      ctx.fillStyle = colr;
      roundRect(ctx, p.x, p.y + hop, SIZE, SIZE, 5);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#000';
      ctx.fillRect(p.x + 16, p.y + hop + 8, 7, 6);
      ctx.restore();
    }

    // bug marker on step 5
    if (step === 5) {
      var pulse = 1 + 0.08 * Math.sin(t * 4);
      ctx.save();
      ctx.strokeStyle = '#ff6b5b';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = -t * 20;
      ctx.beginPath(); ctx.arc(442, 340, 48 * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  };

  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  global.AIP = global.AIP || {};
  global.AIP.Game = Game;
})(window);
