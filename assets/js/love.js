/* ============================================================
   爱心 · 网页版（爱心.py 的 canvas 复刻）
   对应关系：
     heart_points(n, w, h)  →  buildHeart(n, w, h)
     create_popup(tip)      →  Bubble
     0.05s 间隔             →  heart 阶段每 50ms/速度 加一个
     count = w/150*h/40+50  →  burst 数量
 ============================================================ */
(function () {
  'use strict';

  var cvs = document.getElementById('stage');
  var ctx = cvs.getContext('2d');

  var COLORS = ['#ff9ecb', '#a5d8ff', '#b2f2bb', '#fff3bf', '#ff6fa5', '#8fd3ff'];
  var TIPS = ['学业有成', '好好爱自己', '好好吃饭', '保持好心情', '身体健康', '只对你好'];
  var LAST_TIP = '我喜欢你';

  var W = 0, H = 0, DPR = 1;
  var bubbles = [];
  var state = 'idle';        // idle | heart | burst | hold | fade
  var t0 = 0;
  var heartStart = 0;
  var pending = [];          // 心形待出现的点
  var emited = 0;
  var count = 0;

  var cfg = { points: 200, speed: 2, tips: TIPS };

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    cvs.width = Math.floor(W * DPR);
    cvs.height = Math.floor(H * DPR);
    cvs.style.width = W + 'px';
    cvs.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  /* ---------- 心形参数方程（与 Python 版一致） ---------- */
  function buildHeart(n, w, h) {
    var pts = [];
    // 留出底部控制条的位置，心形整体略偏上
    var scale = Math.min(w / 34, h / 40);
    for (var i = 0; i < n; i++) {
      var t = i / n * 2 * Math.PI;
      var x = 16 * Math.pow(Math.sin(t), 3);
      var y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      var sx = w / 2 + x * scale;
      var sy = h * 0.47 - y * scale;
      pts.push({ x: sx, y: sy });
    }
    return pts;
  }

  /* ---------- 气泡 ---------- */
  function Bubble(x, y, text, opt) {
    this.x = x; this.y = y;
    this.text = text;
    this.color = COLORS[(Math.random() * COLORS.length) | 0];
    this.w = 0; this.h = 34;
    this.alpha = 0;
    this.targetAlpha = 1;
    this.vx = (opt && opt.vx) || 0;
    this.vy = (opt && opt.vy) || 0;
    this.scale = 0.6;
    this.pop = 0;         // 弹出动画进度
    this.last = text === LAST_TIP;
  }

  function measure(b) {
    ctx.font = '600 13px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    var tw = ctx.measureText(b.text).width;
    b.w = Math.max(72, Math.min(tw + 26, 190));
    b.h = 34;
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBubble(b) {
    if (b.alpha <= 0.01) return;
    measure(b);
    var w = b.w * b.scale, h = b.h * b.scale;
    var x = b.x - w / 2, y = b.y - h / 2;

    ctx.globalAlpha = b.alpha * 0.92;
    var grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, b.color);
    grad.addColorStop(1, 'rgba(255,255,255,.72)');
    ctx.fillStyle = grad;
    roundRect(x, y, w, h, 10 * b.scale);
    ctx.fill();

    ctx.globalAlpha = b.alpha;
    ctx.strokeStyle = b.last ? '#ff3d7f' : 'rgba(255,255,255,.55)';
    ctx.lineWidth = b.last ? 2 : 1;
    roundRect(x, y, w, h, 10 * b.scale);
    ctx.stroke();

    ctx.fillStyle = '#20161a';
    ctx.font = '600 ' + Math.round(13 * b.scale) + 'px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, b.x, b.y + 0.5);
    ctx.globalAlpha = 1;
  }

  /* ---------- 主循环 ---------- */
  var lastTs = 0;
  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dt = Math.min((ts - lastTs) / 1000, 0.05);
    lastTs = ts;

    // 背景（带一点拖尾）
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(7, 8, 12, 0.30)';
    ctx.fillRect(0, 0, W, H);

    if (state === 'idle') {
      // 静止预览态：把已有气泡画出来，但不推进阶段
      drawAll(dt);
      requestAnimationFrame(frame);
      return;
    }

    var elapsed = (ts - t0) / 1000;

    if (state === 'heart') {
      // 每 50ms / speed 出现一个心形点
      var step = 0.05 / cfg.speed;
      var want = Math.min(Math.floor(elapsed / step), pending.length);
      while (emited < want) {
        var p = pending[emited];
        var tip = emited === pending.length - 1 ? LAST_TIP : pick(cfg.tips);
        bubbles.push(new Bubble(p.x, p.y, tip));
        emited++;
      }
      if (emited >= pending.length && elapsed > want * step + 1.0) {
        state = 'burst';
        startBurst();
      }
    } else if (state === 'burst') {
      // 1.2 秒内铺满：对应 Python 的 count+50 个窗口
      var ratio = Math.min(elapsed / 1.2, 1);
      var target = Math.floor(count * ratio);
      while (bubbles.length < target + emited) {
        var bx = 40 + Math.random() * (W - 80);
        var by = 40 + Math.random() * (H - 80);
        bubbles.push(new Bubble(bx, by, pick(cfg.tips)));
      }
      if (ratio >= 1) { state = 'hold'; t0 = ts; }
    } else if (state === 'hold') {
      if ((ts - t0) / 1000 > 2.6) { state = 'fade'; }
    } else if (state === 'fade') {
      for (var i = 0; i < bubbles.length; i++) {
        bubbles[i].alpha -= dt * 1.6;
        if (bubbles[i].alpha < 0) bubbles[i].alpha = 0;
      }
      if (bubbles.every(function (b) { return b.alpha <= 0; })) {
        bubbles = [];
        state = 'idle';
      }
    }

    // 更新与绘制
    drawAll(dt);

    requestAnimationFrame(frame);
  }

  function drawAll(dt) {
    for (var j = 0; j < bubbles.length; j++) {
      var b = bubbles[j];
      if (b.alpha < b.targetAlpha && state !== 'fade') b.alpha = Math.min(1, b.alpha + dt * 4);
      if (b.scale < 1) b.scale = Math.min(1, b.scale + dt * 3.4);
      drawBubble(b);
    }
  }

  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  /* ---------- 控制 ---------- */
  function start() {
    resize();
    bubbles = [];
    ctx.clearRect(0, 0, W, H);
    pending = buildHeart(cfg.points, W, H);
    emited = 0;
    count = Math.floor(W / 150) * Math.floor(H / 40) + 50;
    state = 'heart';
    t0 = performance.now();
  }

  // 静止预览：一进页面就摆好一颗心，点「开始」才播放动画
  function preview() {
    resize();
    ctx.clearRect(0, 0, W, H);
    var pts = buildHeart(cfg.points, W, H);
    bubbles = pts.map(function (p, i) {
      var b = new Bubble(p.x, p.y, i === pts.length - 1 ? LAST_TIP : pick(cfg.tips));
      b.alpha = 1; b.scale = 1;
      return b;
    });
    state = 'idle';
  }

  function startBurst() { t0 = performance.now(); }

  function clearAll() {
    state = 'idle';
    bubbles = [];
    ctx.clearRect(0, 0, W, H);
  }

  document.addEventListener('DOMContentLoaded', function () {
    resize();
    requestAnimationFrame(frame);

    document.getElementById('btn-start').addEventListener('click', start);

    var rp = document.getElementById('r-points');
    var vp = document.getElementById('v-points');
    rp.addEventListener('input', function () { cfg.points = +rp.value; vp.textContent = rp.value; });

    var rs = document.getElementById('r-speed');
    var vs = document.getElementById('v-speed');
    rs.addEventListener('input', function () { cfg.speed = +rs.value; vs.textContent = rs.value + '×'; });

    var tt = document.getElementById('txt-tips');
    tt.addEventListener('change', function () {
      var arr = tt.value.split(/[,，\s]+/).filter(Boolean);
      if (arr.length) cfg.tips = arr;
    });

    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space') { e.preventDefault(); start(); }
      if (e.code === 'Escape') { clearAll(); }
    });

    window.addEventListener('resize', function () {
      resize();
      if (state === 'idle') { preview(); } else { start(); }
    });

    // 一进页面先摆好静态的心形
    setTimeout(preview, 300);
  });
})();
