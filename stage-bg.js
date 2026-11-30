/* ===== Dynamic Scenic Stage Engine (stage-bg.js) =====
 * Multi-layer panoramic scroll + real-time 2D sprite-cached atmospheric & light physics
 * for all 9 equal-peer exhibition themes. Automatically adapts to quality tiers
 * (ultra / high / balanced / saver), motion settings, and tab visibility.
 */
(() => {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const root = document.documentElement;

  const THEME_SPECS = {
    mural: {
      mode: 'palace-embers',
      rays: ['rgba(238, 188, 108, 0.13)', 'rgba(196, 92, 62, 0.08)'],
      emberColors: ['rgba(255, 196, 104, 1)', 'rgba(236, 112, 68, 1)', 'rgba(255, 228, 158, 1)'],
      moteColor: 'rgba(232, 192, 116, 1)',
      baseCount: 68,
      silhouette: 'palace'
    },
    paper: {
      mode: 'ink-geese',
      rays: ['rgba(120, 98, 74, 0.07)', 'rgba(255, 248, 232, 0.10)'],
      moteColor: 'rgba(92, 74, 58, 0.85)',
      seedColor: 'rgba(255, 250, 240, 0.95)',
      baseCount: 46,
      silhouette: 'watchtower'
    },
    jade: {
      mode: 'bamboo-rain',
      rays: ['rgba(180, 232, 206, 0.12)', 'rgba(46, 120, 92, 0.07)'],
      rainColor: 'rgba(210, 242, 228, 0.34)',
      leafColors: ['#2d6e53', '#3f8666', '#1f533e'],
      moteColor: 'rgba(198, 242, 220, 1)',
      baseCount: 64,
      silhouette: 'none'
    },
    blue: {
      mode: 'cobalt-mist',
      rays: ['rgba(162, 198, 242, 0.14)', 'rgba(66, 108, 168, 0.08)'],
      moteColor: 'rgba(210, 230, 255, 1)',
      glintColor: 'rgba(130, 178, 236, 1)',
      baseCount: 54,
      silhouette: 'none'
    },
    night: {
      mode: 'palace-lanterns',
      rays: ['rgba(188, 210, 255, 0.09)', 'rgba(235, 189, 132, 0.08)'],
      lanternColors: ['rgba(255, 196, 118, 1)', 'rgba(255, 158, 88, 1)', 'rgba(255, 226, 168, 1)'],
      starColor: 'rgba(226, 236, 255, 1)',
      baseCount: 66,
      silhouette: 'palace-dark'
    },
    amber: {
      mode: 'ginkgo-wind',
      rays: ['rgba(255, 204, 112, 0.16)', 'rgba(188, 112, 42, 0.09)'],
      leafColors: ['#e2a83b', '#d48b28', '#f0c45a', '#b96f22'],
      moteColor: 'rgba(255, 216, 136, 1)',
      baseCount: 52,
      silhouette: 'palace'
    },
    frost: {
      mode: 'plum-snow',
      rays: ['rgba(255, 242, 250, 0.15)', 'rgba(164, 96, 128, 0.07)'],
      petalColors: ['#b84a6e', '#cf6688', '#963556'],
      snowColor: 'rgba(255, 252, 255, 1)',
      baseCount: 74,
      silhouette: 'none'
    },
    cyber: {
      mode: 'neon-pulse',
      rays: ['rgba(103, 227, 239, 0.12)', 'rgba(250, 118, 188, 0.11)'],
      neonColors: ['rgba(103, 227, 239, 1)', 'rgba(250, 118, 188, 1)', 'rgba(162, 132, 255, 1)'],
      rainColor: 'rgba(138, 236, 255, 0.28)',
      baseCount: 72,
      silhouette: 'none'
    },
    pets: {
      mode: 'cozy-bokeh',
      rays: ['rgba(255, 214, 188, 0.18)', 'rgba(232, 152, 164, 0.10)'],
      bokehColors: ['rgba(255, 186, 162, 1)', 'rgba(255, 218, 152, 1)', 'rgba(232, 146, 168, 1)'],
      baseCount: 44,
      silhouette: 'none'
    }
  };

  function makeGlowSprite(rgba, size = 64) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const r = size / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, rgba);
    grd.addColorStop(0.28, rgba.replace(/[\d.]+\)$/, '0.46)'));
    grd.addColorStop(0.68, rgba.replace(/[\d.]+\)$/, '0.12)'));
    grd.addColorStop(1, rgba.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function buildPalaceSvg() {
    // Stylized Northern Dynasties sweeping palace eaves with Chiwei (鸱尾) ridge ornaments & distant watchtower
    return `<svg class="qi-stage-palace-svg" viewBox="0 0 1440 420" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="qi-mt-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="currentColor" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="currentColor" stop-opacity="0.02"/>
        </linearGradient>
        <linearGradient id="qi-palace-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="currentColor" stop-opacity="0.26"/>
          <stop offset="100%" stop-color="currentColor" stop-opacity="0.06"/>
        </linearGradient>
        <radialGradient id="qi-win-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#ffdca0" stop-opacity="0.85"/>
          <stop offset="100%" stop-color="#ffdca0" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <path d="M0 320 Q220 250 430 288 T860 236 T1240 198 L1440 226 L1440 420 L0 420 Z" fill="url(#qi-mt-far)"/>
      <g transform="translate(860, 118)" fill="url(#qi-palace-body)">
        <!-- Distant Tongque Watchtower (铜雀高台) -->
        <path d="M40 156 Q118 134 196 156 L184 164 Q118 148 52 164 Z"/>
        <path d="M36 154 L28 140 L44 148 Z M200 154 L208 140 L192 148 Z"/>
        <rect x="64" y="164" width="108" height="36"/>
        <path d="M22 200 Q118 176 214 200 L200 210 Q118 192 36 210 Z"/>
        <path d="M48 210 L188 210 L206 302 L30 302 Z"/>
        <!-- Main Imperial Hall with Chiwei (北齐正殿重檐与鸱尾) -->
        <path d="M236 96 Q380 58 524 96 L504 110 Q380 80 256 110 Z"/>
        <path d="M236 96 C224 80 220 66 232 62 C240 60 244 74 250 88 Z"/>
        <path d="M524 96 C536 80 540 66 528 62 C520 60 516 74 510 88 Z"/>
        <rect x="272" y="110" width="216" height="42"/>
        <path d="M204 152 Q380 112 556 152 L536 168 Q380 136 224 168 Z"/>
        <path d="M204 152 C192 138 188 124 198 120 C206 118 212 132 218 146 Z"/>
        <path d="M556 152 C568 138 572 124 562 120 C554 118 548 132 542 146 Z"/>
        <rect x="246" y="168" width="268" height="96"/>
        <path d="M216 264 L544 264 L568 302 L192 302 Z"/>
      </g>
      <!-- Warm Palace Lattice Windows (宫灯暖窗) -->
      <g class="qi-palace-windows" opacity="0.72">
        <circle cx="1210" cy="312" r="24" fill="url(#qi-win-glow)"/>
        <circle cx="1270" cy="312" r="24" fill="url(#qi-win-glow)"/>
        <circle cx="978" cy="296" r="18" fill="url(#qi-win-glow)"/>
        <rect x="1202" y="302" width="16" height="22" rx="1.5" fill="#ffdfa6" fill-opacity="0.52"/>
        <rect x="1226" y="302" width="16" height="22" rx="1.5" fill="#ffdfa6" fill-opacity="0.44"/>
        <rect x="1258" y="302" width="16" height="22" rx="1.5" fill="#ffdfa6" fill-opacity="0.52"/>
        <rect x="972" y="288" width="12" height="16" rx="1" fill="#ffdfa6" fill-opacity="0.45"/>
      </g>
    </svg>`;
  }

  function mountStage() {
    if (document.getElementById('qi-scenic-stage')) return;
    // Skip mounting full-bleed stage inside survival.html's dedicated arena only if saver
    const stage = document.createElement('div');
    stage.id = 'qi-scenic-stage';
    stage.className = 'qi-scenic-stage';
    stage.setAttribute('aria-hidden', 'true');
    stage.innerHTML = `
      <div class="qi-stage-art"></div>
      <div class="qi-stage-rays"></div>
      <div class="qi-stage-silhouette">${buildPalaceSvg()}</div>
      <div class="qi-stage-mist qi-stage-mist-a"></div>
      <div class="qi-stage-mist qi-stage-mist-b"></div>
      <canvas class="qi-stage-canvas"></canvas>
      <div class="qi-stage-vignette"></div>
    `;
    document.body.prepend(stage);

    const canvas = stage.querySelector('.qi-stage-canvas');
    const ctx = canvas.getContext('2d', {alpha: true});
    if (!ctx) return;

    let W = 0;
    let H = 0;
    let DPR = 1;
    let raf = 0;
    let running = false;
    let lastTs = 0;
    let curTheme = '';
    let particles = [];
    let flock = [];
    let sprites = {};

    const rnd = (a, b) => a + Math.random() * (b - a);

    function currentSettings() {
      const ds = root.dataset;
      return {
        theme: ds.uiTheme || 'mural',
        quality: ds.uiQuality || 'high',
        motion: ds.uiMotion || 'full',
        bg: ds.uiBg || 'normal'
      };
    }

    function shouldAnimate() {
      if (document.hidden) return false;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      const s = currentSettings();
      if (s.quality === 'saver' || s.motion === 'off') return false;
      return true;
    }

    function buildSprites(spec) {
      sprites = {};
      if (spec.moteColor) sprites.mote = makeGlowSprite(spec.moteColor, 48);
      if (spec.glintColor) sprites.glint = makeGlowSprite(spec.glintColor, 56);
      if (spec.snowColor) sprites.snow = makeGlowSprite(spec.snowColor, 44);
      if (spec.starColor) sprites.star = makeGlowSprite(spec.starColor, 36);
      if (spec.emberColors) sprites.embers = spec.emberColors.map(c => makeGlowSprite(c, 56));
      if (spec.lanternColors) sprites.lanterns = spec.lanternColors.map(c => makeGlowSprite(c, 72));
      if (spec.neonColors) sprites.neons = spec.neonColors.map(c => makeGlowSprite(c, 64));
      if (spec.bokehColors) sprites.bokehs = spec.bokehColors.map(c => makeGlowSprite(c, 80));
    }

    function spawnParticles() {
      const s = currentSettings();
      const spec = THEME_SPECS[s.theme] || THEME_SPECS.mural;
      curTheme = s.theme;
      buildSprites(spec);

      const scale = s.quality === 'ultra' ? 1.35 : s.quality === 'high' ? 1.0 : 0.52;
      const densityBoost = s.bg === 'vivid' ? 1.22 : s.bg === 'subtle' ? 0.65 : 1.0;
      const count = Math.max(14, Math.round(spec.baseCount * scale * densityBoost * Math.min(1.3, Math.max(0.65, W / 1360))));

      particles = [];
      flock = [];

      for (let i = 0; i < count; i++) {
        if (spec.mode === 'palace-embers') {
          const isEmber = i < count * 0.46;
          particles.push({
            kind: isEmber ? 'ember' : 'gold',
            x: isEmber ? rnd(W * 0.38, W * 1.02) : rnd(0, W),
            y: rnd(0, H),
            vx: isEmber ? rnd(-16, -4) : rnd(-8, 8),
            vy: isEmber ? rnd(-42, -16) : rnd(-12, -3),
            r: isEmber ? rnd(2.2, 5.4) : rnd(1.4, 3.2),
            ph: rnd(0, Math.PI * 2),
            sp: rnd(1.2, 3.2),
            a: isEmber ? rnd(0.45, 0.92) : rnd(0.28, 0.72),
            ci: i % spec.emberColors.length
          });
        } else if (spec.mode === 'ginkgo-wind') {
          const isLeaf = i < count * 0.58;
          particles.push({
            kind: isLeaf ? 'ginkgo' : 'mote',
            x: rnd(0, W),
            y: rnd(0, H),
            vx: isLeaf ? rnd(-34, -12) : rnd(-10, 6),
            vy: isLeaf ? rnd(22, 52) : rnd(-10, 10),
            sz: isLeaf ? rnd(8, 16) : rnd(2, 4),
            rot: rnd(0, Math.PI * 2),
            vrot: rnd(-1.8, 1.8),
            tilt: rnd(0, Math.PI * 2),
            vtilt: rnd(1.5, 3.6),
            color: spec.leafColors[i % spec.leafColors.length],
            a: rnd(0.55, 0.92)
          });
        } else if (spec.mode === 'plum-snow') {
          const isPetal = i < count * 0.22;
          const depth = Math.random();
          particles.push({
            kind: isPetal ? 'petal' : 'snow',
            x: rnd(0, W),
            y: rnd(0, H),
            vx: isPetal ? rnd(-32, -14) : rnd(-18, -4) * (0.5 + depth),
            vy: isPetal ? rnd(26, 48) : rnd(18, 56) * (0.45 + depth),
            sz: isPetal ? rnd(5.5, 10) : rnd(2.2, 7.5) * (0.45 + depth),
            rot: rnd(0, Math.PI * 2),
            vrot: rnd(-2.1, 2.1),
            ph: rnd(0, Math.PI * 2),
            color: spec.petalColors[i % spec.petalColors.length],
            a: isPetal ? rnd(0.65, 0.92) : rnd(0.32, 0.86)
          });
        } else if (spec.mode === 'bamboo-rain') {
          const isLeaf = i < count * 0.24;
          particles.push({
            kind: isLeaf ? 'bamboo' : 'rain',
            x: rnd(0, W + 120),
            y: rnd(0, H),
            vx: isLeaf ? rnd(-46, -20) : -72,
            vy: isLeaf ? rnd(18, 40) : rnd(340, 520),
            len: rnd(16, 32),
            sz: rnd(7, 13),
            rot: rnd(-0.6, 0.4),
            vrot: rnd(-1.4, 1.4),
            color: spec.leafColors[i % spec.leafColors.length],
            a: isLeaf ? rnd(0.55, 0.88) : rnd(0.16, 0.38)
          });
        } else if (spec.mode === 'palace-lanterns') {
          const isLantern = i < count * 0.34;
          particles.push({
            kind: isLantern ? 'lantern' : 'star',
            x: isLantern ? rnd(W * 0.22, W * 0.98) : rnd(0, W),
            y: isLantern ? rnd(0, H) : rnd(0, H * 0.68),
            vx: isLantern ? rnd(-10, 8) : 0,
            vy: isLantern ? rnd(-26, -10) : 0,
            sz: isLantern ? rnd(8, 18) : rnd(1.5, 3.6),
            ph: rnd(0, Math.PI * 2),
            sp: rnd(0.8, 2.4),
            ci: i % spec.lanternColors.length,
            a: isLantern ? rnd(0.55, 0.95) : rnd(0.25, 0.85)
          });
        } else if (spec.mode === 'neon-pulse') {
          const roll = Math.random();
          const kind = roll < 0.22 ? 'streak' : roll < 0.72 ? 'cyber-rain' : 'bokeh';
          particles.push({
            kind,
            x: rnd(0, W),
            y: rnd(0, H),
            vx: kind === 'streak' ? rnd(160, 360) * (Math.random() < 0.5 ? 1 : -1) : kind === 'cyber-rain' ? -48 : rnd(-12, 12),
            vy: kind === 'streak' ? 0 : kind === 'cyber-rain' ? rnd(380, 620) : rnd(-18, -5),
            len: kind === 'streak' ? rnd(70, 190) : rnd(14, 28),
            sz: rnd(4, 14),
            ci: i % spec.neonColors.length,
            ph: rnd(0, Math.PI * 2),
            a: kind === 'streak' ? rnd(0.45, 0.88) : rnd(0.2, 0.62)
          });
        } else if (spec.mode === 'ink-geese') {
          particles.push({
            kind: i % 3 === 0 ? 'ink' : 'seed',
            x: rnd(0, W),
            y: rnd(0, H),
            vx: rnd(-28, -8),
            vy: rnd(-8, 12),
            sz: rnd(2, 5.5),
            ph: rnd(0, Math.PI * 2),
            a: rnd(0.24, 0.68)
          });
        } else if (spec.mode === 'cobalt-mist') {
          particles.push({
            kind: i % 2 === 0 ? 'glint' : 'mote',
            x: rnd(0, W),
            y: rnd(0, H),
            vx: rnd(-14, 14),
            vy: rnd(-12, 6),
            sz: rnd(2.2, 6.5),
            ph: rnd(0, Math.PI * 2),
            sp: rnd(0.9, 2.2),
            a: rnd(0.28, 0.78)
          });
        } else {
          // cozy-bokeh (pets)
          particles.push({
            kind: i % 4 === 0 ? 'sparkle' : 'bubble',
            x: rnd(0, W),
            y: rnd(0, H),
            vx: rnd(-10, 10),
            vy: rnd(-20, -6),
            sz: i % 4 === 0 ? rnd(5, 9) : rnd(10, 26),
            ph: rnd(0, Math.PI * 2),
            sp: rnd(1.0, 2.5),
            ci: i % spec.bokehColors.length,
            a: rnd(0.25, 0.65)
          });
        }
      }

      if (spec.mode === 'ink-geese') {
        const originX = W * 0.88;
        const originY = H * 0.20;
        for (let k = 0; k < 7; k++) {
          const side = k % 2 === 0 ? 1 : -1;
          const rank = Math.ceil(k / 2);
          flock.push({
            ox: rank * 22,
            oy: side * rank * 11,
            ph: k * 0.55
          });
        }
        flock.cx = originX;
        flock.cy = originY;
      }
    }

    function resize() {
      const s = currentSettings();
      const rawDpr = window.devicePixelRatio || 1;
      DPR = s.quality === 'ultra' ? Math.min(rawDpr, 2.0) : s.quality === 'high' ? Math.min(rawDpr, 1.5) : 1.0;
      W = window.innerWidth || document.documentElement.clientWidth || 1280;
      H = window.innerHeight || document.documentElement.clientHeight || 800;
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      spawnParticles();
    }

    function drawGinkgoLeaf(p) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.max(0.28, Math.abs(Math.cos(p.tilt))));
      ctx.globalAlpha = p.a;
      ctx.fillStyle = p.color;
      const r = p.sz;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.65);
      ctx.quadraticCurveTo(-r * 0.95, r * 0.1, -r * 0.85, -r * 0.55);
      ctx.quadraticCurveTo(-r * 0.25, -r * 0.82, -r * 0.06, -r * 0.32);
      ctx.lineTo(0, -r * 0.55);
      ctx.quadraticCurveTo(r * 0.32, -r * 0.82, r * 0.85, -r * 0.55);
      ctx.quadraticCurveTo(r * 0.95, r * 0.1, 0, r * 0.65);
      ctx.fill();
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.62);
      ctx.lineTo(0, r * 1.08);
      ctx.stroke();
      ctx.restore();
    }

    function drawPlumPetal(p) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = p.a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.sz * 0.72, p.sz * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawBambooLeaf(p) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = p.a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(-p.sz * 1.2, 0);
      ctx.quadraticCurveTo(0, -p.sz * 0.34, p.sz * 1.2, 0);
      ctx.quadraticCurveTo(0, p.sz * 0.34, -p.sz * 1.2, 0);
      ctx.fill();
      ctx.restore();
    }

    function drawSparkle(x, y, sz, alpha) {
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#fff9ee';
      ctx.beginPath();
      ctx.moveTo(0, -sz);
      ctx.quadraticCurveTo(sz * 0.18, -sz * 0.18, sz, 0);
      ctx.quadraticCurveTo(sz * 0.18, sz * 0.18, 0, sz);
      ctx.quadraticCurveTo(-sz * 0.18, sz * 0.18, -sz, 0);
      ctx.quadraticCurveTo(-sz * 0.18, -sz * 0.18, 0, -sz);
      ctx.fill();
      ctx.restore();
    }

    function renderFrame(ts) {
      if (!running) return;
      raf = requestAnimationFrame(renderFrame);

      const s = currentSettings();
      const minInterval = s.quality === 'balanced' || s.motion === 'calm' ? 42 : 16;
      if (ts - lastTs < minInterval) return;
      const dt = Math.min(0.065, (ts - lastTs) / 1000 || 0.016);
      lastTs = ts;

      if (s.theme !== curTheme) spawnParticles();
      const spec = THEME_SPECS[s.theme] || THEME_SPECS.mural;
      const motionMul = s.motion === 'calm' ? 0.42 : 1.0;
      const t = ts * 0.001;

      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);

      for (const p of particles) {
        if (p.kind === 'ember') {
          p.x += (p.vx + Math.sin(t * p.sp + p.ph) * 18) * dt * motionMul;
          p.y += p.vy * dt * motionMul;
          if (p.y < -30 || p.x < -30) {
            p.x = rnd(W * 0.35, W * 1.04);
            p.y = H + rnd(6, 40);
          }
          const flicker = 0.65 + 0.35 * Math.sin(t * p.sp * 2.2 + p.ph);
          const g = p.r * 5.2;
          ctx.globalAlpha = p.a * flicker;
          ctx.drawImage(sprites.embers[p.ci], p.x - g, p.y - g, g * 2, g * 2);
        } else if (p.kind === 'gold' || p.kind === 'mote') {
          p.x += (p.vx + Math.cos(t * 0.9 + p.ph) * 8) * dt * motionMul;
          p.y += (p.vy + Math.sin(t * 0.7 + p.ph) * 5) * dt * motionMul;
          if (p.y < -20) p.y = H + 20;
          if (p.y > H + 20) p.y = -20;
          if (p.x < -20) p.x = W + 20;
          if (p.x > W + 20) p.x = -20;
          const shimmer = 0.45 + 0.55 * Math.max(0, Math.sin(t * (p.sp || 1.6) + p.ph));
          const r = (p.r || p.sz || 2.5) * 3.8;
          ctx.globalAlpha = p.a * shimmer;
          if (sprites.mote) ctx.drawImage(sprites.mote, p.x - r, p.y - r, r * 2, r * 2);
        } else if (p.kind === 'ginkgo') {
          p.x += (p.vx + Math.sin(t * 1.3 + p.tilt) * 22) * dt * motionMul;
          p.y += p.vy * dt * motionMul;
          p.rot += p.vrot * dt * motionMul;
          p.tilt += p.vtilt * dt * motionMul;
          if (p.y > H + 30 || p.x < -40) {
            p.x = rnd(W * 0.1, W + 60);
            p.y = -24;
          }
          drawGinkgoLeaf(p);
        } else if (p.kind === 'snow') {
          p.x += (p.vx + Math.sin(t * 1.1 + p.ph) * 14) * dt * motionMul;
          p.y += p.vy * dt * motionMul;
          if (p.y > H + 24) { p.y = -18; p.x = rnd(0, W + 40); }
          if (p.x < -24) p.x = W + 18;
          const g = p.sz * 2.1;
          ctx.globalAlpha = p.a;
          ctx.drawImage(sprites.snow, p.x - g, p.y - g, g * 2, g * 2);
        } else if (p.kind === 'petal') {
          p.x += (p.vx + Math.cos(t * 1.6 + p.ph) * 20) * dt * motionMul;
          p.y += p.vy * dt * motionMul;
          p.rot += p.vrot * dt * motionMul;
          if (p.y > H + 24 || p.x < -30) { p.y = -18; p.x = rnd(W * 0.15, W + 40); }
          drawPlumPetal(p);
        } else if (p.kind === 'rain' || p.kind === 'cyber-rain') {
          p.x += p.vx * dt * motionMul;
          p.y += p.vy * dt * motionMul;
          if (p.y > H + 30 || p.x < -40) {
            p.y = -28;
            p.x = rnd(0, W + 140);
          }
          ctx.globalAlpha = p.a;
          ctx.strokeStyle = spec.rainColor;
          ctx.lineWidth = p.kind === 'cyber-rain' ? 1.15 : 1.0;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + (p.vx / p.vy) * p.len, p.y + p.len);
          ctx.stroke();
        } else if (p.kind === 'bamboo') {
          p.x += (p.vx + Math.sin(t * 1.4 + p.rot) * 14) * dt * motionMul;
          p.y += p.vy * dt * motionMul;
          p.rot += p.vrot * dt * 0.35 * motionMul;
          if (p.y > H + 24 || p.x < -40) { p.y = rnd(-20, H * 0.35); p.x = W + 24; }
          drawBambooLeaf(p);
        } else if (p.kind === 'lantern') {
          p.x += (p.vx + Math.sin(t * p.sp + p.ph) * 10) * dt * motionMul;
          p.y += p.vy * dt * motionMul;
          if (p.y < -40) { p.y = H + 30; p.x = rnd(W * 0.25, W * 0.98); }
          const pulse = 0.78 + 0.22 * Math.sin(t * p.sp * 1.8 + p.ph);
          const halo = p.sz * 2.8;
          ctx.globalAlpha = p.a * pulse;
          ctx.drawImage(sprites.lanterns[p.ci], p.x - halo, p.y - halo, halo * 2, halo * 2);
          ctx.globalAlpha = p.a * 0.85;
          ctx.fillStyle = '#ffefc8';
          ctx.fillRect(p.x - p.sz * 0.24, p.y - p.sz * 0.32, p.sz * 0.48, p.sz * 0.64);
        } else if (p.kind === 'star') {
          const tw = 0.25 + 0.75 * Math.max(0, Math.sin(t * p.sp + p.ph));
          const g = p.sz * 2.4;
          ctx.globalAlpha = p.a * tw;
          ctx.drawImage(sprites.star, p.x - g, p.y - g, g * 2, g * 2);
        } else if (p.kind === 'streak') {
          p.x += p.vx * dt * motionMul;
          if (p.vx > 0 && p.x - p.len > W) { p.x = -20; p.y = rnd(H * 0.08, H * 0.82); }
          if (p.vx < 0 && p.x + p.len < 0) { p.x = W + 20; p.y = rnd(H * 0.08, H * 0.82); }
          const tailX = p.x - Math.sign(p.vx) * p.len;
          const grad = ctx.createLinearGradient(tailX, p.y, p.x, p.y);
          const col = spec.neonColors[p.ci];
          grad.addColorStop(0, col.replace(/[\d.]+\)$/, '0)'));
          grad.addColorStop(1, col);
          ctx.globalAlpha = p.a;
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(tailX, p.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          ctx.drawImage(sprites.neons[p.ci], p.x - 14, p.y - 14, 28, 28);
        } else if (p.kind === 'bokeh' || p.kind === 'bubble') {
          p.x += (p.vx + Math.sin(t * 0.8 + p.ph) * 8) * dt * motionMul;
          p.y += p.vy * dt * motionMul;
          if (p.y < -40) { p.y = H + 36; p.x = rnd(0, W); }
          const spList = sprites.neons || sprites.bokehs;
          if (spList) {
            const g = p.sz * 2.2;
            ctx.globalAlpha = p.a * (0.7 + 0.3 * Math.sin(t * 1.4 + p.ph));
            ctx.drawImage(spList[p.ci % spList.length], p.x - g, p.y - g, g * 2, g * 2);
          }
        } else if (p.kind === 'sparkle') {
          p.y += p.vy * 0.5 * dt * motionMul;
          if (p.y < -20) { p.y = H + 20; p.x = rnd(0, W); }
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * p.sp + p.ph));
          drawSparkle(p.x, p.y, p.sz * tw, p.a * tw);
        } else if (p.kind === 'glint') {
          p.x += Math.sin(t * 0.6 + p.ph) * 6 * dt;
          const tw = Math.max(0, Math.sin(t * p.sp + p.ph));
          if (tw > 0.2 && sprites.glint) {
            const g = p.sz * 3.2;
            ctx.globalAlpha = p.a * tw;
            ctx.drawImage(sprites.glint, p.x - g, p.y - g, g * 2, g * 2);
          }
        } else {
          // seed / ink
          p.x += (p.vx + Math.sin(t + p.ph) * 10) * dt * motionMul;
          p.y += (p.vy + Math.cos(t * 0.8 + p.ph) * 6) * dt * motionMul;
          if (p.x < -20) p.x = W + 20;
          if (p.y > H + 20) p.y = -20;
          if (p.y < -20) p.y = H + 20;
          ctx.globalAlpha = p.a;
          ctx.fillStyle = p.kind === 'ink' ? 'rgba(68, 54, 42, 0.32)' : 'rgba(255, 250, 240, 0.78)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.sz * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Distant wild geese V-formation in 'paper' theme
      if (spec.mode === 'ink-geese' && flock.length) {
        flock.cx -= 18 * dt * motionMul;
        flock.cy -= 2.2 * dt * motionMul;
        if (flock.cx < -180 || flock.cy < -60) {
          flock.cx = W + 80;
          flock.cy = rnd(H * 0.14, H * 0.30);
        }
        ctx.save();
        ctx.strokeStyle = 'rgba(58, 46, 36, 0.46)';
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        for (const bird of flock) {
          const bx = flock.cx + bird.ox;
          const by = flock.cy + bird.oy + Math.sin(t * 3.4 + bird.ph) * 2.2;
          const wing = Math.sin(t * 4.6 + bird.ph) * 3.6;
          ctx.beginPath();
          ctx.moveTo(bx - 6, by - wing);
          ctx.quadraticCurveTo(bx - 2, by - 2, bx, by);
          ctx.quadraticCurveTo(bx + 2, by - 2, bx + 6, by - wing);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.globalAlpha = 1;
    }

    function start() {
      if (running || !shouldAnimate()) return;
      running = true;
      resize();
      lastTs = 0;
      raf = requestAnimationFrame(renderFrame);
    }

    function stop() {
      running = false;
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    function sync() {
      const s = currentSettings();
      const spec = THEME_SPECS[s.theme] || THEME_SPECS.mural;
      stage.dataset.silhouette = spec.silhouette || 'none';
      stage.style.setProperty('--qi-ray-a', spec.rays[0]);
      stage.style.setProperty('--qi-ray-b', spec.rays[1]);
      if (shouldAnimate()) {
        if (!running) start();
        else resize();
      } else {
        stop();
      }
    }

    // Subtle scroll & pointer depth parallax (GPU transform variables only, zero layout reads)
    let scrollTick = false;
    window.addEventListener('scroll', () => {
      if (scrollTick) return;
      scrollTick = true;
      requestAnimationFrame(() => {
        scrollTick = false;
        const s = currentSettings();
        if (s.quality === 'saver' || s.motion === 'off') return;
        const shift = Math.max(-36, Math.min(36, -(window.scrollY || 0) * 0.018));
        stage.style.setProperty('--qi-scroll-y', shift.toFixed(1) + 'px');
      });
    }, {passive: true});

    if (window.matchMedia('(hover: hover)').matches) {
      let ptrTick = false;
      let px = 0;
      let py = 0;
      window.addEventListener('pointermove', e => {
        px = (e.clientX / Math.max(1, W) - 0.5) * -14;
        py = (e.clientY / Math.max(1, H) - 0.5) * -10;
        if (ptrTick) return;
        ptrTick = true;
        requestAnimationFrame(() => {
          ptrTick = false;
          const s = currentSettings();
          if (s.quality === 'saver' || s.motion !== 'full') return;
          stage.style.setProperty('--qi-ptr-x', px.toFixed(1) + 'px');
          stage.style.setProperty('--qi-ptr-y', py.toFixed(1) + 'px');
        });
      }, {passive: true});
    }

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { if (running) resize(); }, 140);
    }, {passive: true});

    document.addEventListener('visibilitychange', sync);
    document.addEventListener('ui-settings-change', sync);
    document.addEventListener('ui-theme-change', sync);
    new MutationObserver(sync).observe(root, {
      attributes: true,
      attributeFilter: ['data-ui-theme', 'data-ui-quality', 'data-ui-motion', 'data-ui-bg']
    });

    sync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountStage, {once: true});
  } else {
    mountStage();
  }
})();
