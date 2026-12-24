/* ==========================================================================
   snow.js — Lightweight <canvas> snowfall for the twilight atmosphere
   --------------------------------------------------------------------------
   • Pre-rendered soft sprite + drawImage (no per-frame gradients/shadows)
   • DPR capped, particle count capped, fewer flakes on small screens
   • Pauses when the tab is hidden; fully disabled for prefers-reduced-motion
   ========================================================================== */
(function (global) {
  'use strict';

  const FT = global.FT = global.FT || {};
  const CONFIG = (FT.CONFIG && FT.CONFIG.SNOW) || {};
  const canvas = document.getElementById('snowfall');
  if (!canvas || !canvas.getContext) return;

  const ctx = canvas.getContext('2d', { alpha: true });
  const reducedMotionQuery = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;

  let width = 0, height = 0, dpr = 1;
  let flakes = [];
  let rafId = 0;
  let lastTime = 0;
  let running = false;
  let sprite = null;
  let resizeTimer = 0;

  function rand(min, max) { return min + Math.random() * (max - min); }
  function isReduced() { return !!(reducedMotionQuery && reducedMotionQuery.matches); }
  function maxParticles() {
    const cfgMax = Number(CONFIG.maxParticles) || 90;
    const mobile = width < 768;
    return Math.max(8, Math.min(cfgMax, mobile ? (Number(CONFIG.mobileParticles) || 34) : cfgMax));
  }

  function buildSprite() {
    const size = 32, c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(240, 247, 255, 1)');
    grad.addColorStop(0.32, 'rgba(224, 238, 255, 0.86)');
    grad.addColorStop(0.62, 'rgba(190, 216, 255, 0.28)');
    grad.addColorStop(1, 'rgba(170, 200, 255, 0)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); g.fill();
    sprite = c;
  }

  function makeFlake(randomY) {
    const depth = Math.random(); // 0 = distant/tiny, 1 = near/larger
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -rand(8, 40),
      size: 0.55 + depth * 2.15,
      speed: (Number(CONFIG.speed) || 18) * (0.38 + depth * 0.72) * rand(0.72, 1.25),
      drift: rand(-5, 7) * (0.4 + depth * 0.6),
      sway: rand(4, 13) * (0.45 + depth * 0.6),
      swaySpeed: rand(0.25, 0.7),
      phase: Math.random() * Math.PI * 2,
      alpha: (0.15 + depth * 0.48) * (Number(CONFIG.opacity) || 0.72),
      twinkle: rand(0.4, 1.3),
      twinklePhase: Math.random() * Math.PI * 2
    };
  }

  function resize() {
    width = global.innerWidth || document.documentElement.clientWidth || 320;
    height = global.innerHeight || document.documentElement.clientHeight || 480;
    dpr = Math.min(global.devicePixelRatio || 1, width < 768 ? 1.25 : 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const count = maxParticles();
    if (flakes.length > count) flakes.length = count;
    while (flakes.length < count) flakes.push(makeFlake(true));
  }

  function step(now) {
    if (!running) return;
    if (!lastTime) lastTime = now;
    const dt = Math.min((now - lastTime) / 1000, 0.05); // clamp after tab switches
    lastTime = now;

    ctx.clearRect(0, 0, width, height);
    const t = now / 1000;

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.speed * dt;
      f.x += (f.drift + Math.sin(t * f.swaySpeed + f.phase) * f.sway) * dt;

      if (f.y - f.size * 2 > height) {
        flakes[i] = makeFlake(false);
        continue;
      }
      if (f.x < -12) f.x = width + 10;
      else if (f.x > width + 12) f.x = -10;

      const twinkle = 0.78 + 0.22 * Math.sin(t * f.twinkle + f.twinklePhase);
      ctx.globalAlpha = Math.max(0, Math.min(1, f.alpha * twinkle));
      const drawSize = f.size * 5.2;
      ctx.drawImage(sprite, f.x - drawSize / 2, f.y - drawSize / 2, drawSize, drawSize);
    }
    ctx.globalAlpha = 1;

    rafId = global.requestAnimationFrame(step);
  }

  function start() {
    if (running || isReduced()) return;
    running = true;
    lastTime = 0;
    rafId = global.requestAnimationFrame(step);
  }

  function stop() {
    running = false;
    if (rafId) global.cancelAnimationFrame(rafId);
    rafId = 0;
    lastTime = 0;
  }

  function syncMotionPreference() {
    if (isReduced() || document.hidden) {
      stop();
      if (isReduced()) ctx.clearRect(0, 0, width, height);
    } else {
      start();
    }
  }

  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resize();
      if (isReduced()) ctx.clearRect(0, 0, width, height);
    }, 150);
  }

  buildSprite();
  resize();
  start();

  global.addEventListener('resize', onResize, { passive: true });
  global.addEventListener('orientationchange', onResize, { passive: true });
  document.addEventListener('visibilitychange', syncMotionPreference);
  if (reducedMotionQuery) {
    if (typeof reducedMotionQuery.addEventListener === 'function') reducedMotionQuery.addEventListener('change', syncMotionPreference);
    else if (typeof reducedMotionQuery.addListener === 'function') reducedMotionQuery.addListener(syncMotionPreference);
  }

  FT.Snow = { pause: stop, resume: syncMotionPreference };
})(window);
