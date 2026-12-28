/* Seasonal snow: flakes fall behind the page and pile up on one element.
   To remove it completely: delete this file and its <script> tag in index.html.
   Preview: add ?snow=on or ?snow=off to the URL. */
(function () {
  "use strict";

  var CONFIG = {
    enabled: true,
    target: ".ask-chat",          // the element the snow piles up on
    density: { desktop: 60, phone: 30 },
    speed: 1,                     // 1 = 20 to 50 px per second
    maxPile: 30,                  // px
    pileColor: "#E8E8E6",
    flakeColor: "226, 228, 232",  // r, g, b
    dates: { from: [12, 1], to: [12, 31] }, // [month, day], every year
    storageKey: "snow-pref",
    snowball: {
      enabled: true,              // press and hold on the pile to scoop a snowball (mouse and pen)
      maxSize: 22,                // px across, the biggest a ball can get
      minSize: 6,                 // px across; a press that would scoop less makes no ball
      pressReach: 24,             // px each side of the pointer checked for snow on a press
      scoopRadius: 16,            // px around the pointer the first scoop reaches
      dragRadius: 10,             // px around the pointer while dragging through snow
      gravity: 1400,              // px per second squared once thrown
      throwWindowMs: 90,          // release speed = the pointer's average over this window
      maxThrow: 1500,             // px per second
    },
  };

  // ---------- Should it run at all? ----------
  function inDateWindow(d) {
    var md = (d.getMonth() + 1) * 100 + d.getDate();
    var a = CONFIG.dates.from[0] * 100 + CONFIG.dates.from[1];
    var b = CONFIG.dates.to[0] * 100 + CONFIG.dates.to[1];
    return a <= b ? md >= a && md <= b : md >= a || md <= b;
  }
  function readPref() { try { return localStorage.getItem(CONFIG.storageKey); } catch (e) { return null; } }
  function writePref(v) { try { localStorage.setItem(CONFIG.storageKey, v); } catch (e) {} }

  var urlMode = null;
  try { urlMode = new URLSearchParams(location.search).get("snow"); } catch (e) {}
  if (urlMode === "off") return;
  var forced = urlMode === "on";
  if (!forced && (!CONFIG.enabled || !inDateWindow(new Date()))) return;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var on = forced || readPref() !== "off";

  // ---------- Layers ----------
  var css =
    ".app{z-index:1}" +
    ".snow-layer{position:fixed;left:0;top:0;pointer-events:none}" +
    "#snow-flakes{z-index:0;width:100vw;height:100vh}" +
    "#snow-pile{z-index:40}" +
    "#snow-fx{z-index:41;width:100vw;height:100vh}" +
    ".snow-toggle{position:fixed;right:16px;bottom:16px;z-index:45;width:36px;height:36px;border-radius:50%;" +
    "display:grid;place-items:center;background:rgba(17,19,26,.82);border:1px solid rgba(148,163,184,.28);" +
    "color:#cbd5e1;cursor:pointer;transition:color .2s,border-color .2s}" +
    ".snow-toggle:hover{color:#fff;border-color:#93c5fd}" +
    ".snow-toggle:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}" +
    ".snow-toggle[data-on=false]{color:#64748b}" +
    ".snow-toggle svg{width:18px;height:18px}" +
    "html.snow-grabbing,html.snow-grabbing *{cursor:grabbing!important;-webkit-user-select:none!important;user-select:none!important}";
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  function layer(id) {
    var c = document.createElement("canvas");
    c.id = id; c.className = "snow-layer";
    c.setAttribute("aria-hidden", "true");
    document.body.appendChild(c);
    return c;
  }
  var flakeCanvas = layer("snow-flakes");
  var pileCanvas = layer("snow-pile");
  var fxCanvas = layer("snow-fx"); // snowballs and their bursts, above the page
  var fctx = flakeCanvas.getContext("2d");
  var pctx = pileCanvas.getContext("2d");
  var xctx = fxCanvas.getContext("2d");

  // ---------- Toggle button ----------
  var btn = document.createElement("button");
  btn.type = "button";
  btn.className = "snow-toggle";
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">' +
    '<path d="M12 2v20M4.2 6.5l15.6 11M4.2 17.5l15.6-11"/>' +
    '<path d="M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5M3.6 9.6l3.4.9-.9 3.4M20.4 14.4l-3.4-.9.9-3.4M6.1 10.1 7 13.5M3.6 14.4l3.4-.9M20.4 9.6l-3.4.9"/></svg>';
  function syncButton() {
    var label = on ? "Turn snow off" : "Turn snow on";
    btn.setAttribute("aria-label", label);
    btn.title = label;
    btn.dataset.on = String(on);
  }
  btn.addEventListener("click", function () {
    on = !on;
    writePref(on ? "on" : "off");
    syncButton();
    if (on) start(); else stop();
  });
  syncButton();
  document.body.appendChild(btn);

  // ---------- Sizes ----------
  // The pile is small, so it keeps full sharpness. The two full-screen layers are capped:
  // at 2x a full-screen canvas is 4 times the pixels to clear and paint every frame.
  var dpr = 1, fdpr = 1, vw = 0, vh = 0;
  function sizeFlakes() {
    var d = window.devicePixelRatio || 1;
    dpr = Math.min(d, 2);
    fdpr = Math.min(d, quality.lowRes ? 1 : 1.5);
    vw = window.innerWidth; vh = window.innerHeight;
    flakeCanvas.width = Math.round(vw * fdpr);
    flakeCanvas.height = Math.round(vh * fdpr);
    fctx.setTransform(fdpr, 0, 0, fdpr, 0, 0);
    fxCanvas.width = flakeCanvas.width;
    fxCanvas.height = flakeCanvas.height;
    xctx.setTransform(fdpr, 0, 0, fdpr, 0, 0);
    if (grain) buildGrain();
    fxShown = true; hideFx();
  }
  var fxShown = true;
  function showFx() { if (!fxShown) { fxShown = true; fxCanvas.style.visibility = ""; } }
  function hideFx() {
    if (fxShown) { fxShown = false; xctx.clearRect(0, 0, vw, vh); fxCanvas.style.visibility = "hidden"; }
  }
  // Drops to fewer flakes and lower resolution if frames keep running long (slow or busy machine).
  var quality = { lowRes: false, level: 0, sum: 0, count: 0 };

  // ---------- Flakes ----------
  var flakes = [];
  function rand(a, b) { return a + Math.random() * (b - a); }
  function makeShape(size) {
    // torn-paper chip: 4 to 6 jittered points around an ellipse
    var n = 4 + Math.floor(Math.random() * 3), pts = [];
    var sx = size * rand(0.8, 1.2) / 2, sy = size * rand(0.55, 0.95) / 2;
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 + rand(-0.35, 0.35);
      var r = rand(0.65, 1.1);
      pts.push(Math.cos(a) * sx * r, Math.sin(a) * sy * r);
    }
    return pts;
  }
  function makeFlake(anywhere) {
    var r = Math.random();
    var size = r < 0.1 ? rand(1.4, 2) : r < 0.92 ? rand(2, 4) : rand(4, 5);
    var t = Math.min(1, Math.max(0, (size - 1.4) / 3.6)); // 0 small .. 1 large
    return {
      x: rand(0, vw), y: anywhere ? rand(-20, vh) : rand(-30, -8),
      size: size,
      vy: (20 + t * 26 + rand(-3, 4)) * CONFIG.speed,
      drift: rand(4, 12), freq: rand(0.25, 0.7), phase: rand(0, 6.28),
      rot: rand(0, 6.28), spin: rand(-1.2, 1.2),
      alpha: 0.32 + t * 0.5 + rand(-0.06, 0.06),
      shape: makeShape(size),
    };
  }
  function seedFlakes() {
    var n = vw < 600 ? CONFIG.density.phone : CONFIG.density.desktop;
    if (quality.level >= 2) n = Math.round(n / 2);
    flakes.length = 0;
    for (var i = 0; i < n; i++) flakes.push(makeFlake(true));
  }

  // ---------- Pile ----------
  var COL = 3;                 // px per column
  var EDGE = 2;                // overhang past the element on each side
  var ABOVE = CONFIG.maxPile + 70, BELOW = 90; // pile canvas band around the top edge
  var target = null, rect = null, radius = 0;
  var heights = [], capMul = [], rateMul = [], bottomWave = [];
  var clumps = [];
  var grain = null, fxGrain = null;

  function noiseFn() {
    var p = [rand(0, 6.28), rand(0, 6.28), rand(0, 6.28)];
    var f = [rand(0.006, 0.012), rand(0.018, 0.03), rand(0.04, 0.06)];
    return function (x) {
      return (Math.sin(x * f[0] + p[0]) * 0.55 + Math.sin(x * f[1] + p[1]) * 0.3 + Math.sin(x * f[2] + p[2]) * 0.15);
    };
  }
  var capNoise = noiseFn(), rateNoise = noiseFn(), waveNoise = noiseFn();

  function buildGrain() {
    var g = document.createElement("canvas");
    g.width = g.height = 96;
    var c = g.getContext("2d");
    for (var i = 0; i < 520; i++) {
      var v = Math.floor(rand(150, 200));
      c.fillStyle = "rgba(" + v + "," + v + "," + (v + 2) + "," + rand(0.08, 0.22).toFixed(2) + ")";
      c.fillRect(Math.random() * 96, Math.random() * 96, rand(0.6, 1.3), rand(0.6, 1.3));
    }
    grain = pctx.createPattern(g, "repeat");
    fxGrain = xctx.createPattern(g, "repeat");
  }

  function columnsFor(width) { return Math.max(2, Math.ceil((width + EDGE * 2) / COL) + 1); }

  function resizePile(width) {
    var n = columnsFor(width), old = heights;
    var next = new Array(n);
    for (var i = 0; i < n; i++) {
      // keep existing snow when the element changes width
      var j = old.length ? Math.min(old.length - 1, Math.round(i * (old.length - 1) / Math.max(1, n - 1))) : -1;
      next[i] = j >= 0 ? old[j] : 1;
      capMul[i] = 0.86 + 0.14 * capNoise(i * COL);
      rateMul[i] = 0.9 + 0.2 * rateNoise(i * COL);
      bottomWave[i] = 1.2 * waveNoise(i * COL * 1.7);
    }
    heights = next;
    capMul.length = rateMul.length = bottomWave.length = n;
  }

  function findTarget() {
    if (target && document.contains(target)) return target;
    target = document.querySelector(CONFIG.target);
    if (target) {
      radius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;
      if (window.ResizeObserver) {
        if (findTarget.ro) findTarget.ro.disconnect();
        findTarget.ro = new ResizeObserver(function () { rect = null; });
        findTarget.ro.observe(target);
      }
    }
    return target;
  }

  var pileW = 0, pileH = 0;
  function measure() {
    if (!findTarget()) { rect = null; return; }
    var r = target.getBoundingClientRect();
    if (!rect || Math.abs(r.width - rect.width) > 0.5) {
      resizePile(r.width);
      var w = Math.ceil(r.width + EDGE * 2 + 40), h = ABOVE + BELOW;
      if (w !== pileW || h !== pileH) {
        pileW = w; pileH = h;
        pileCanvas.width = Math.round(w * dpr);
        pileCanvas.height = Math.round(h * dpr);
        pileCanvas.style.width = w + "px";
        pileCanvas.style.height = h + "px";
        pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        buildGrain();
        pileDirty = true;
      }
    }
    if (!rect || r.width !== rect.width) pileDirty = true;
    if (!rect || r.left !== rect.left || r.top !== rect.top) {
      pileCanvas.style.transform = "translate(" + (r.left - EDGE - 20) + "px," + (r.top - ABOVE) + "px)";
    }
    rect = { left: r.left, top: r.top, width: r.width, height: r.height };
  }

  // Local pile coordinates: x = 0 at the element's left edge minus EDGE, baseline y = element top.
  function colX(i) { return i * COL; }
  function baseOffset(x) {
    // how far the element's top edge drops at the rounded corners
    var w = rect.width + EDGE * 2, R = Math.max(radius, 1);
    var d = Math.min(x, w - x) - EDGE;
    if (d >= R) return 0;
    var k = R - Math.max(d, -EDGE);
    return R - Math.sqrt(Math.max(0, R * R - Math.min(k, R) * Math.min(k, R)));
  }
  function edgeTaper(x) {
    var w = rect.width + EDGE * 2, R = Math.max(radius, 6);
    var d = Math.min(x, w - x);
    if (d >= R) return 1;
    var t = d / R;
    return Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
  }

  function deposit(x, amount) {
    var c = x / COL, spread = 4;
    for (var k = -spread; k <= spread; k++) {
      var i = Math.round(c) + k;
      if (i < 0 || i >= heights.length) continue;
      var wgt = Math.exp(-(k * k) / 6);
      heights[i] = Math.min(CONFIG.maxPile * capMul[i] + 2, heights[i] + amount * wgt);
    }
  }

  var pileDirty = true, drawnSum = -1;
  function growPile(dt) {
    var n = heights.length, cap = CONFIG.maxPile, i;
    for (i = 0; i < n; i++) {
      var c = cap * capMul[i], h = heights[i];
      if (h < c) heights[i] = h + 0.54 * rateMul[i] * (1 - Math.pow(h / c, 3)) * dt;
    }
    // slump: steep steps slide down, then a light smoothing pass
    var maxStep = 1.1;
    for (i = 0; i < n - 1; i++) {
      var diff = heights[i] - heights[i + 1];
      if (Math.abs(diff) > maxStep) {
        var move = (Math.abs(diff) - maxStep) * 0.22 * Math.sign(diff);
        heights[i] -= move; heights[i + 1] += move;
      }
    }
    var prev = heights[0];
    for (i = 1; i < n - 1; i++) {
      var cur = heights[i];
      heights[i] = cur + 0.04 * ((prev + heights[i + 1]) / 2 - cur);
      prev = cur;
    }
  }

  // ---------- Pointer ----------
  var lastPt = null;
  function brush(x0, y0, x1, y1) {
    if (!rect) return;
    var ox = rect.left - EDGE, top = rect.top;
    var dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    var steps = Math.max(1, Math.ceil(len / 3)), R = 9;
    var vx = dt0 > 0 ? dx / dt0 : 0;
    for (var s = 0; s <= steps; s++) {
      var px = x0 + (dx * s) / steps - ox, py = y0 + (dy * s) / steps - top;
      var i0 = Math.max(0, Math.floor((px - R) / COL)), i1 = Math.min(heights.length - 1, Math.ceil((px + R) / COL));
      for (var i = i0; i <= i1; i++) {
        var h = heights[i];
        if (h <= 1.6) continue;
        var x = colX(i), surface = baseOffset(x) - h * edgeTaper(x);
        if (py < surface - 8 || py > baseOffset(x) + 6) continue;
        var removed = h - 1.4;
        heights[i] = 1.4;
        var count = Math.min(3, Math.floor(removed / 6) + (Math.random() < (removed % 6) / 6 ? 1 : 0));
        for (var k = 0; k < count && clumps.length < 260; k++) {
          clumps.push({
            x: x + rand(-1, 1), y: surface + rand(0, removed * 0.8),
            vx: Math.max(-160, Math.min(160, vx * 0.12)) + rand(-45, 45),
            vy: rand(-170, -60), r: rand(1.2, 3), life: 0,
            rot: rand(0, 6.28), shape: makeShape(rand(2.4, 5)),
          });
        }
      }
    }
  }
  var dt0 = 0, lastMoveT = 0;
  function onMove(x, y) {
    var now = performance.now();
    if (lastPt && now - lastMoveT < 120) {
      dt0 = Math.max(0.001, (now - lastMoveT) / 1000);
      var ivx = (x - lastPt.x) / dt0, ivy = (y - lastPt.y) / dt0;
      vel.x = vel.x * 0.5 + ivx * 0.5; vel.y = vel.y * 0.5 + ivy * 0.5;
      if (on && running) {
        if (held) scoopAlong(lastPt.x, lastPt.y, x, y);
        else brush(lastPt.x, lastPt.y, x, y);
      }
    } else { vel.x = vel.y = 0; }
    lastPt = { x: x, y: y }; lastMoveT = now;
    if (held) { held.x = x; held.y = y; }
  }
  window.addEventListener("pointermove", function (e) { onMove(e.clientX, e.clientY); }, { passive: true });

  // ---------- Snowball ----------
  var SB = CONFIG.snowball;
  var held = null, balls = [], bursts = [], vel = { x: 0, y: 0 }, swallowClickUntil = 0;
  function areaOf(d) { return Math.PI * d * d / 4; }
  function sizeOf(area) { return Math.sqrt(area * 4 / Math.PI); }
  function ballOutline() {
    var pts = [], n = 14;
    for (var i = 0; i < n; i++) pts.push(rand(0.9, 1.04));
    return pts;
  }
  // Is a press here on the pile? Moving the cursor in has usually brushed the spot right
  // under it already, so the snow just beside it counts too.
  function pileHit(x, y) {
    if (!rect || !heights.length) return false;
    var lx = x - (rect.left - EDGE), ly = y - rect.top;
    if (lx < 0 || lx > rect.width + EDGE * 2) return false;
    var i = Math.min(heights.length - 1, Math.round(lx / COL)), reach = Math.ceil(SB.pressReach / COL), near = 0;
    for (var j = Math.max(0, i - reach); j <= Math.min(heights.length - 1, i + reach); j++) near = Math.max(near, heights[j]);
    var b = baseOffset(lx);
    return near >= 3 && ly >= b - near * edgeTaper(lx) - 6 && ly <= b + 8;
  }
  // Take snow from the columns around a point (most at the centre, less toward the edge),
  // up to `want` px^2 of packed ball; returns the packed area taken.
  function scoopAt(x, y, radius, want) {
    var lx = x - (rect.left - EDGE), ly = y - rect.top, got = 0;
    var i0 = Math.max(0, Math.floor((lx - radius) / COL)), i1 = Math.min(heights.length - 1, Math.ceil((lx + radius) / COL));
    for (var i = i0; i <= i1 && got < want; i++) {
      var cx = colX(i), b = baseOffset(cx), dx = Math.abs(cx - lx) / radius;
      if (dx >= 1) continue;
      if (ly < b - heights[i] * edgeTaper(cx) - 10 || ly > b + 8) continue;
      var nh = Math.max(1.4, heights[i] * dx * dx), take = heights[i] - nh;
      if (take <= 0) continue;
      heights[i] = nh; got += take * COL * 0.6;
    }
    return got;
  }
  function scoopAlong(x0, y0, x1, y1) {
    if (!rect) return;
    var steps = Math.min(60, Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 3)));
    for (var s = 1; s <= steps; s++) {
      var room = areaOf(SB.maxSize) - held.area;
      if (room <= 0.5) break;
      held.area += scoopAt(x0 + (x1 - x0) * s / steps, y0 + (y1 - y0) * s / steps, SB.dragRadius, room);
    }
    held.area = Math.min(areaOf(SB.maxSize), held.area);
  }
  function burst(x, y, size, intoPile) {
    var n = Math.round(6 + size * 0.9);
    for (var k = 0; k < n && bursts.length < 400; k++) {
      var a = rand(-Math.PI * 0.95, -Math.PI * 0.05);
      var sp = rand(60, 120 + size * 6);
      bursts.push({ x: x + rand(-size / 4, size / 4), y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        rot: rand(0, 6.28), shape: makeShape(rand(2, 4.6)), life: 0 });
    }
    if (intoPile && rect) {
      var lx = x - (rect.left - EDGE);
      deposit(lx, size * 0.8);
      deposit(lx - size / 3, size * 0.35);
      deposit(lx + size / 3, size * 0.35);
    }
  }
  if (SB.enabled) {
    var root = document.documentElement;
    window.addEventListener("pointerdown", function (e) {
      if (!on || !running || held || e.pointerType === "touch" || e.button !== 0) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (!pileHit(e.clientX, e.clientY)) return;
      var got = scoopAt(e.clientX, e.clientY, SB.scoopRadius, areaOf(SB.maxSize));
      if (got < areaOf(SB.minSize)) return; // too little snow here: the press goes to the page as usual
      held = { x: e.clientX, y: e.clientY, area: Math.min(areaOf(SB.maxSize), got),
        outline: ballOutline(), rot: rand(0, 6.28), hist: [{ x: e.clientX, y: e.clientY, t: performance.now() }] };
      lastPt = { x: e.clientX, y: e.clientY }; lastMoveT = performance.now(); vel.x = vel.y = 0;
      root.classList.add("snow-grabbing");
      e.preventDefault(); // no text selection, drag image or focus change while scooping
    });
    window.addEventListener("pointermove", function (e) {
      if (!held || e.pointerType === "touch") return;
      var t = performance.now(), h = held.hist;
      h.push({ x: e.clientX, y: e.clientY, t: t });
      while (h.length > 2 && t - h[0].t > 400) h.shift();
    }, { passive: true });
    window.addEventListener("dragstart", function (e) { if (held) e.preventDefault(); });
    // The click that ends a scoop started on snow, not on the page underneath, so it is dropped.
    window.addEventListener("click", function (ev) {
      if (performance.now() < swallowClickUntil) { ev.stopPropagation(); ev.preventDefault(); swallowClickUntil = 0; }
    }, true);
    var release = function (e) {
      if (!held) return;
      var now = performance.now(), h = held.hist, last = h[h.length - 1], first = null, tvx = 0, tvy = 0;
      var cancelled = !e || e.type !== "pointerup";
      if (!cancelled && now - last.t < SB.throwWindowMs) { // a pointer held still before letting go just drops the ball
        for (var i = h.length - 1; i >= 0 && last.t - h[i].t <= SB.throwWindowMs; i--) first = h[i];
        var dt = first ? (last.t - first.t) / 1000 : 0;
        if (dt > 0.008) { tvx = (last.x - first.x) / dt; tvy = (last.y - first.y) / dt; }
      }
      var sp = Math.hypot(tvx, tvy);
      if (sp > SB.maxThrow) { tvx *= SB.maxThrow / sp; tvy *= SB.maxThrow / sp; }
      balls.push({ x: held.x, y: held.y, vx: tvx, vy: tvy,
        size: sizeOf(held.area), outline: held.outline, rot: held.rot, spin: tvx * 0.004 });
      held = null;
      root.classList.remove("snow-grabbing");
      swallowClickUntil = now + 60;
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
  }
  function drawBall(x, y, size, outline, rot) {
    var r = size / 2, n = outline.length;
    xctx.beginPath();
    for (var i = 0; i <= n; i++) {
      var a = rot + (i / n) * Math.PI * 2, rr = r * outline[i % n];
      var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) xctx.moveTo(px, py); else xctx.lineTo(px, py);
    }
    xctx.closePath();
    xctx.fillStyle = CONFIG.pileColor; xctx.fill();
    if (fxGrain) { xctx.fillStyle = fxGrain; xctx.fill(); }
  }
  function stepBalls(dt) {
    if (!held && !balls.length && !bursts.length) { hideFx(); return; }
    showFx();
    xctx.clearRect(0, 0, vw, vh);
    if (held) drawBall(held.x, held.y, sizeOf(held.area), held.outline, held.rot);
    for (var i = balls.length - 1; i >= 0; i--) {
      var b = balls[i], py = b.y;
      b.vy += SB.gravity * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.spin * dt;
      var r = b.size / 2, done = false;
      if (rect && b.vy > 0) {
        var lx = b.x - (rect.left - EDGE);
        if (lx >= 0 && lx <= rect.width + EDGE * 2) {
          var ci = Math.min(heights.length - 1, Math.round(lx / COL));
          var surf = rect.top + baseOffset(lx) - heights[ci] * edgeTaper(lx);
          if (b.y + r * 0.6 >= surf && py + r * 0.6 < surf + 4) { burst(b.x, surf, b.size, true); done = true; }
        }
      }
      if (!done && b.y + r >= vh) { burst(b.x, vh - 1, b.size, false); done = true; }
      if (!done && (b.x < -200 || b.x > vw + 200 || b.y < -3000)) done = true;
      if (done) { balls.splice(i, 1); continue; }
      drawBall(b.x, b.y, b.size, b.outline, b.rot);
    }
    for (i = bursts.length - 1; i >= 0; i--) {
      var c = bursts[i];
      c.vy += 620 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.life += dt; c.rot += c.vx * 0.02 * dt;
      if (c.life > 1.6 || c.y > vh + 10) { bursts.splice(i, 1); continue; }
      xctx.globalAlpha = Math.max(0, Math.min(1, (1.6 - c.life) / 0.5));
      xctx.fillStyle = CONFIG.pileColor;
      xctx.beginPath(); drawChip(xctx, c.shape, c.x, c.y, c.rot); xctx.fill();
    }
    xctx.globalAlpha = 1;
  }
  window.addEventListener("touchmove", function (e) {
    var t = e.touches[0]; if (t) onMove(t.clientX, t.clientY);
  }, { passive: true });
  window.addEventListener("touchstart", function (e) {
    var t = e.touches[0]; if (t) { lastPt = { x: t.clientX, y: t.clientY }; lastMoveT = performance.now(); }
  }, { passive: true });

  // ---------- Drawing ----------
  function drawChip(ctx, shape, x, y, rot) {
    var c = Math.cos(rot), s = Math.sin(rot);
    ctx.moveTo(x + shape[0] * c - shape[1] * s, y + shape[0] * s + shape[1] * c);
    for (var i = 2; i < shape.length; i += 2) {
      ctx.lineTo(x + shape[i] * c - shape[i + 1] * s, y + shape[i] * s + shape[i + 1] * c);
    }
    ctx.closePath();
  }

  var BUCKETS = 6, bucketPaths = [];
  function overCard(x, y, pad) {
    // is the point within the target's rounded rect (grown by pad)?
    if (!rect) return false;
    var l = rect.left - pad, t = rect.top - pad, r = rect.left + rect.width + pad, b = rect.top + rect.height + pad;
    if (x < l || x > r || y < t || y > b) return false;
    var R = radius + pad, cx = Math.max(l + R, Math.min(r - R, x)), cy = Math.max(t + R, Math.min(b - R, y));
    var dx = x - cx, dy = y - cy;
    return dx * dx + dy * dy <= R * R;
  }
  function stepFlakes(dt, t) {
    fctx.clearRect(0, 0, vw, vh);
    for (var k = 0; k < BUCKETS; k++) bucketPaths[k] = null;
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.vy * dt;
      f.x += Math.sin(t * f.freq + f.phase) * f.drift * dt + 3 * dt;
      f.rot += f.spin * dt;
      if (f.x < -10) f.x += vw + 20; else if (f.x > vw + 10) f.x -= vw + 20;

      if (rect && heights.length) {
        var lx = f.x - (rect.left - EDGE);
        if (lx >= 0 && lx <= rect.width + EDGE * 2) {
          var ci = Math.min(heights.length - 1, Math.round(lx / COL));
          var surf = rect.top + baseOffset(lx) - heights[ci] * edgeTaper(lx);
          if (f.y >= surf && f.y - f.vy * dt < surf + 2) {
            deposit(lx, f.size * 0.35);
            flakes[i] = makeFlake(false);
            continue;
          }
        }
      }
      if (f.y > vh + 10) { flakes[i] = makeFlake(false); continue; }

      var a = f.alpha * Math.min(1, Math.max(0, (f.y + 8) / 90));
      if (a <= 0.01) continue;
      if (overCard(f.x, f.y, f.size / 2)) continue; // keep flakes from showing through the card
      // a few shared opacity levels: one fill per level instead of one per flake
      var bk = Math.min(BUCKETS - 1, Math.floor(a * BUCKETS));
      var path = bucketPaths[bk] || (bucketPaths[bk] = new Path2D());
      drawChip(path, f.shape, f.x, f.y, f.rot);
    }
    for (k = 0; k < BUCKETS; k++) {
      if (!bucketPaths[k]) continue;
      fctx.fillStyle = BUCKET_STYLES[k];
      fctx.fill(bucketPaths[k]);
    }
  }
  var BUCKET_STYLES = [];
  for (var bi = 0; bi < BUCKETS; bi++) BUCKET_STYLES.push("rgba(" + CONFIG.flakeColor + "," + ((bi + 0.5) / BUCKETS).toFixed(3) + ")");

  function drawPile(dt) {
    if (!rect || rect.top + rect.height < 0 || rect.top - ABOVE > vh) {
      if (drawnSum !== -2) { pctx.clearRect(0, 0, pileW, pileH); drawnSum = -2; }
      return;
    }
    // Redraw only when the snow moved by a visible amount or clumps are in the air.
    var sum = 0;
    for (var q = 0; q < heights.length; q++) sum += heights[q];
    if (!pileDirty && !clumps.length && Math.abs(sum - drawnSum) < 0.15 * heights.length / 10) return;
    pileDirty = false; drawnSum = sum;
    pctx.clearRect(0, 0, pileW, pileH);
    var ox = 20, oy = ABOVE; // local origin inside the pile canvas
    var n = heights.length, w = rect.width + EDGE * 2;
    var top = [], bottom = [];
    for (var i = 0; i < n; i++) {
      var x = Math.min(colX(i), w), b = baseOffset(x), tp = edgeTaper(x);
      top.push(x, b - Math.max(0.8, heights[i] * tp));
      bottom.push(x, b + 2.2 + bottomWave[i] * tp);
    }
    pctx.beginPath();
    pctx.moveTo(ox + top[0], oy + top[1]);
    for (i = 2; i < top.length - 2; i += 2) {
      var mx = (top[i] + top[i + 2]) / 2, my = (top[i + 1] + top[i + 3]) / 2;
      pctx.quadraticCurveTo(ox + top[i], oy + top[i + 1], ox + mx, oy + my);
    }
    var L = top.length;
    pctx.lineTo(ox + top[L - 2], oy + top[L - 1]);
    // rounded right end
    pctx.quadraticCurveTo(ox + w + 1.5, oy + (top[L - 1] + bottom[L - 1]) / 2, ox + bottom[L - 2], oy + bottom[L - 1]);
    for (i = L - 4; i >= 0; i -= 2) pctx.lineTo(ox + bottom[i], oy + bottom[i + 1]);
    // rounded left end
    pctx.quadraticCurveTo(ox - 1.5, oy + (top[1] + bottom[1]) / 2, ox + top[0], oy + top[1]);
    pctx.closePath();
    pctx.fillStyle = CONFIG.pileColor;
    pctx.fill();
    if (grain) { pctx.fillStyle = grain; pctx.fill(); }

    // clumps tossed by the cursor
    var g = 620;
    for (i = clumps.length - 1; i >= 0; i--) {
      var c = clumps[i];
      c.vy += g * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.life += dt; c.rot += c.vx * 0.02 * dt;
      var fade = 1 - Math.max(0, (c.y - 10) / (BELOW - 20));
      if (fade <= 0 || c.life > 2.5) { clumps.splice(i, 1); continue; }
      pctx.globalAlpha = Math.min(1, fade);
      pctx.fillStyle = CONFIG.pileColor;
      pctx.beginPath();
      drawChip(pctx, c.shape, ox + c.x, oy + c.y, c.rot);
      pctx.fill();
    }
    pctx.globalAlpha = 1;
  }

  // ---------- Loop ----------
  var running = false, raf = 0, last = 0, clock = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    var raw = now - last;
    var dt = Math.min(0.05, Math.max(0, raw / 1000));
    last = now; clock += dt;
    adapt(raw);
    measure();
    if (rect) growPile(dt);
    stepFlakes(dt, clock);
    drawPile(dt);
    stepBalls(dt);
  }
  function adapt(ms) {
    // ignore the first seconds (page still loading) and one-off stalls (tab switch, sleep, a busy machine)
    if (quality.level >= 2 || ms > 250 || clock < 6) return;
    quality.sum += ms; quality.count++;
    if (quality.sum < 3000) return;
    var avg = quality.sum / quality.count;
    quality.sum = quality.count = 0;
    quality.bad = avg > 24 ? (quality.bad || 0) + 1 : 0; // under about 40 fps
    if (quality.bad < 2) return; // two slow 3-second windows in a row
    quality.bad = 0;
    quality.level++;
    if (quality.level === 1) { quality.lowRes = true; sizeFlakes(); }
    else { flakes.length = Math.round(flakes.length / 2); }
  }
  function start() {
    if (running || !on) return;
    running = true;
    pileDirty = true;
    flakeCanvas.style.display = pileCanvas.style.display = fxCanvas.style.display = "";
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    if (!on) {
      fctx.clearRect(0, 0, vw, vh);
      pctx.clearRect(0, 0, pileW, pileH);
      xctx.clearRect(0, 0, vw, vh);
      held = null; balls.length = bursts.length = 0;
      document.documentElement.classList.remove("snow-grabbing");
      flakeCanvas.style.display = pileCanvas.style.display = fxCanvas.style.display = "none";
    }
  }

  window.addEventListener("resize", function () { sizeFlakes(); rect = null; }, { passive: true });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { running = false; cancelAnimationFrame(raf); }
    else start();
  });

  sizeFlakes();
  seedFlakes();
  if (on) start(); else stop();

})();
