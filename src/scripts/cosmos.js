/**
 * «Космос»: зоряне тло, мапа гри в інтро, переліт камери в розділ, зірки-заголовки,
 * дроти від навігації до карток, курсор і нахил карток.
 * Перенесено з прототипу (prototype/main.js) без змін логіки — розмітку тепер генерує Astro.
 */
(() => {
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FINE = matchMedia('(pointer: fine)').matches;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const FLY_K = 2.6;              // final zoom of a star (map → section head)
  const LN_K = Math.log(FLY_K);   // exponential zoom: scale = e^(t·lnK) feels like constant speed
  const INK = [3, 4, 28];
  const SHOW_LETTERS = false;     // Latin capitals on some ray tips (map + section stars); off for now

  const lerp = (a, b, k) => a + (b - a) * k;
  const clamp = v => Math.min(1, Math.max(0, v));
  const ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const smooth = k => k * k * (3 - 2 * k);
  const rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mixRGB = (a, b, k) => a.map((v, i) => Math.round(lerp(v, b[i], k)));
  const mix4 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
  const rgba = (c, al) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${Math.max(0, Math.min(1, c[3] * al))})`;
  const NEON = [57, 255, 140];
  const FLARE_MS = 900;           // one random ray flare
  const TITLE_MS = 2000;          // section title entrance: rays focus → text fills → title settles
  let NOW = 0;

  // soft round glow sprites, drawn additively (cheaper than shadowBlur)
  function sprite(c) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${c},1)`); gr.addColorStop(.22, `rgba(${c},.5)`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return cv;
  }
  const GLOW_W = sprite('255,255,255'), GLOW_N = sprite(NEON.join(',')), GLOW_B = sprite('110,140,255');
  function glow(ctx, spr, x, y, r, a) {
    if (a <= .01) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  const rng = (seed) => () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  function fitCanvas(c) {
    const r = c.getBoundingClientRect();
    c.width = Math.max(1, r.width * DPR);
    c.height = Math.max(1, r.height * DPR);
    const ctx = c.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    return { ctx, w: r.width, h: r.height };
  }
  function layer(id, z) {
    const c = document.createElement('canvas');
    c.id = id; c.className = 'layer'; c.style.zIndex = z;
    document.body.insertBefore(c, document.body.firstChild);
    return c;
  }

  // ---------- pointer & scroll state ----------
  const P = { tx: .5, ty: .5, x: .5, y: .5, cx: -999, cy: -999 };
  // sparkles: tiny twinkling stars left behind the cursor (screen space)
  const SPK = [];
  const SPK_COL = ['160,180,255', '160,180,255', '200,210,255', '255,255,255'];
  let spAcc = 0, spPrev = null;
  function spawnSpark(x, y) {
    const a = Math.random() * 6.283, d = 10 + Math.random() * 60;
    const ux = Math.cos(a), uy = Math.sin(a);
    SPK.push({
      x: x + ux * d, y: y + uy * d, vx: ux * .004, vy: uy * .004,
      b: performance.now(), life: 1400 + Math.random() * 1600, s: 1 + Math.random() * 1.6,
      ph: Math.random() * 6.283, c: SPK_COL[(Math.random() * SPK_COL.length) | 0],
    });
    if (SPK.length > 90) SPK.shift();
  }
  // barely-there: tiny dim dots that slowly flicker in and out
  function paintSparks(ctx, now, ox = 0, oy = 0) {
    for (const p of SPK) {
      const dt = now - p.b, k = dt / p.life;
      if (k < 0 || k >= 1) continue;
      const x = p.x + p.vx * dt - ox, y = p.y + p.vy * dt - oy;
      const tw = .6 + .4 * Math.sin(dt * .012 + p.ph);
      const a = Math.sin(k * Math.PI) * tw * .32;
      const sz = p.s;
      ctx.fillStyle = `rgba(${p.c},${a})`;
      ctx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
    }
  }
  addEventListener('pointermove', e => {
    P.tx = e.clientX / innerWidth; P.ty = e.clientY / innerHeight;
    P.cx = e.clientX; P.cy = e.clientY;
    if (FINE && !REDUCED) {
      if (spPrev) spAcc += Math.hypot(e.clientX - spPrev[0], e.clientY - spPrev[1]);
      spPrev = [e.clientX, e.clientY];
      while (spAcc > 22) { spAcc -= 22; spawnSpark(e.clientX, e.clientY); }
    }
  }, { passive: true });
  document.addEventListener('pointerleave', () => { P.cx = P.cy = -999; spPrev = null; });
  const SC = { last: scrollY, v: 0 };

  // ---------- sections & navigation (markup is rendered by Astro: Chrome.astro, Hero.astro) ----------
  const sections = [...document.querySelectorAll('.sec')];
  const heroIndex = document.getElementById('heroIndex');
  const navLinks = [...document.querySelectorAll('#sidenav a')];

  // ---------- background stars (depth layers + warp on scroll) ----------
  const starsC = document.getElementById('stars');
  const ST = { ctx: null, w: 0, h: 0, pts: [], links: [] };
  function buildStars() {
    Object.assign(ST, fitCanvas(starsC));
    const r = rng(7);
    const n = Math.round(ST.w * ST.h / 7000);
    ST.pts = Array.from({ length: n }, () => ({ x: r() * ST.w, y: r() * ST.h, z: .15 + r() * .85, a: .12 + r() * .4, s: r() < .1 ? 2 : 1.2 }));
    ST.links = Array.from({ length: 22 }, () => [(r() * n) | 0, (r() * n) | 0]);
  }
  function starPos(p) {
    const x = p.x + (P.x - .5) * -60 * p.z;
    const y = ((p.y - scrollY * .18 * p.z) % ST.h + ST.h) % ST.h + (P.y - .5) * -44 * p.z;
    return [x, y];
  }
  // draws the screen-space star field into any ctx (also used by the intro to hand off seamlessly)
  function paintStars(ctx, alpha, ox = 0, oy = 0) {
    const { h } = ST;
    ctx.lineWidth = 1;
    const mx = P.cx - ox, my = P.cy - oy, TW = 150;
    for (const p of ST.pts) {
      let [x, y] = starPos(p); x -= ox; y -= oy;
      let a = p.a * alpha, sz = p.s;
      // stars near the cursor wake up and twinkle
      if (FINE && !REDUCED && Math.abs(x - mx) < TW && Math.abs(y - my) < TW) {
        const n = 1 - Math.hypot(x - mx, y - my) / TW;
        if (n > 0) {
          const tw = n * n * (.5 + .5 * Math.sin(NOW * .003 + p.x * 3.1 + p.y));
          a = Math.min(1, a + tw * .25 * alpha); sz += tw * .5;
        }
      }
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(x, y, sz, sz);
    }
    ctx.strokeStyle = `rgba(255,255,255,${.05 * alpha})`;
    for (const [i, j] of ST.links) {
      const a = starPos(ST.pts[i]), b = starPos(ST.pts[j]);
      if (Math.abs(a[1] - b[1]) > h * .6) continue;
      ctx.beginPath(); ctx.moveTo(a[0] - ox, a[1] - oy); ctx.lineTo(b[0] - ox, b[1] - oy); ctx.stroke();
    }
  }
  // ---------- warp: a 3D star tunnel that appears while scrolling (flying forward / backward) ----------
  const WP = { pts: [], a: 0 };
  const warpStar = (p, z) => {
    const ang = Math.random() * 6.283, rad = .04 + Math.sqrt(Math.random()) * 1.3;
    p.x = Math.cos(ang) * rad; p.y = Math.sin(ang) * rad; p.z = z; p.b = .45 + Math.random() * .55;
    return p;
  };
  for (let i = 0; i < 140; i++) WP.pts.push(warpStar({}, .03 + Math.random() * .97));
  function drawWarp() {
    if (REDUCED) return;
    const v = SC.v, av = Math.abs(v);
    WP.a += (clamp((av - 1.2) / 16) - WP.a) * .1;
    // scroll down = forward into depth, scroll up = backward
    const dz = Math.sign(v) * Math.min(.05, av * .0011);
    if (av > .2) {
      for (const p of WP.pts) {
        p.z -= dz;
        if (p.z < .03) warpStar(p, 1);
        else if (p.z > 1) warpStar(p, .03);
      }
    }
    if (WP.a < .01) return;
    const { ctx, w, h } = ST;
    const cx = w / 2, cy = h / 2, f = Math.min(w, h) * .42;
    const tailK = 5 + WP.a * 3;
    ctx.lineCap = 'round';
    for (const p of WP.pts) {
      const z0 = p.z, z1 = Math.min(1.1, Math.max(.025, z0 + dz * tailK));
      const x0 = cx + p.x / z0 * f, y0 = cy + p.y / z0 * f;
      if (x0 < -50 || x0 > w + 50 || y0 < -50 || y0 > h + 50) continue;
      const x1 = cx + p.x / z1 * f, y1 = cy + p.y / z1 * f;
      const near = 1 - z0;
      const a = WP.a * p.b * clamp(near * 1.6) ;
      if (a < .02) continue;
      ctx.lineWidth = .5 + near * near * 2;
      ctx.strokeStyle = `rgba(215,228,255,${a})`;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x0, y0); ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  // reading areas: the star dust, its links, the warp and the sparkles are wiped out behind text,
  // with a soft stepped edge, so the copy reads clean while space stays alive around it
  let textEls = null;
  const CLEAR_STEPS = [[36, .4], [22, .4], [10, .45], [0, .6]];
  function clearText(ctx) {
    if (!textEls) textEls = [...document.querySelectorAll('.sec-main > *, .note-box, .foot')];
    ctx.globalCompositeOperation = 'destination-out';
    for (const el of textEls) {
      const r = el.getBoundingClientRect();
      if (r.bottom < -40 || r.top > ST.h + 40 || !r.width) continue;
      for (const [pad, a] of CLEAR_STEPS) {
        ctx.fillStyle = `rgba(0,0,0,${a})`;
        ctx.beginPath();
        ctx.roundRect(r.left - pad, r.top - pad, r.width + pad * 2, r.height + pad * 2, pad);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawStars() {
    ST.ctx.clearRect(0, 0, ST.w, ST.h);
    paintStars(ST.ctx, 1);
    drawWarp();
    paintSparks(ST.ctx, NOW);
    clearText(ST.ctx);
  }

  // ---------- the map: clusters (= sections) with leaves ----------
  const scene = document.getElementById('scene');
  const hero = document.getElementById('top');
  const panel = hero.querySelector('.hero-panel');
  const mapEl = hero.querySelector('.hero-map');
  const hint = hero.querySelector('.hero-hint');
  const graphC = document.getElementById('graph');
  const LAYOUT = [
    [.42, .12], [.66, .20], [.14, .30], [.38, .34], [.72, .43], [.25, .55],
    [.94, .44], [.14, .78], [.60, .72], [.86, .72], [.47, .91], [.33, .74],
  ];
  // M = map rect inside the hero (canvas covers the whole hero)
  const G = { clusters: [], hub: null, hover: null, ctx: null, W: 0, H: 0, M: null, stars: [], cross: [] };

  function buildGraph() {
    const f = fitCanvas(graphC);
    G.ctx = f.ctx; G.W = f.w; G.H = f.h;
    const hr = hero.getBoundingClientRect(), mr = mapEl.getBoundingClientRect();
    G.M = { x: mr.left - hr.left, y: mr.top - hr.top, w: mr.width, h: mr.height };
    const { w, h } = G.M;
    const r = rng(42);
    const s = Math.min(w, h) / 900;
    // the hub is the fixed centre of the whole map: no parallax, no drift
    G.hub = { x: w * .5, y: h * .5 };
    // ray length: follows the map size, and also its width, so a narrow map (≈1024px screens,
    // phones) gets shorter rays and the clusters stop overlapping
    const sc = Math.max(.4, Math.min(s, w / 1300));
    G.clusters = sections.map((sec, i) => {
      const [nx, ny] = LAYOUT[i % LAYOUT.length];
      const count = +sec.dataset.count || 10;
      // key sections: a bigger, brighter star with longer rays
      const key = sec.dataset.key === '1';
      // rays spread around the circle (evenly, with jitter) at varied lengths
      const leaves = [];
      for (let k = 0; k < count; k++) {
        const l = {
          a: (k / count) * Math.PI * 2 + (r() - .5) * (Math.PI * 2 / count) * .8,
          r: (40 + Math.pow(r(), 1.2) * 170) * sc,
          ph: r() * 6.28, sp: .00007 + r() * .00005,
          // r() is drawn first either way, so switching letters off doesn't reshuffle the map
          art: r() < .16 && SHOW_LETTERS, green: r() < .35, fill: r() < .3, ghost: false, depth: 1,
          // smoothed push away from the cursor (screen px), so rays glide apart instead of snapping
          qx: 0, qy: 0,
        };
        // a few "main" rays per star: longer, thicker, brighter (derived from the phase, so the map isn't reshuffled)
        l.main = ((l.ph * 7.31) % 1) < (key ? .3 : .14);
        l.r *= (key ? 1.22 : 1) * (l.main ? 1.25 : 1);
        l.w = (l.main ? 1.7 : 1) * (key ? 1.15 : 1);
        leaves.push(l);
      }
      return {
        // labels sit to the right of their node: keep room for them at the map's right edge
        id: sec.id, label: sec.dataset.label, count, key, x: nx * (w - 120), y: ny * h, z: .5 + r() * 1.1, h: 0, leaves,
        // drift through space + cursor push (map px) + slow breathing
        dx: 0, dy: 0, px: 0, py: 0, br: 1,
        A: 10 + r() * 14, f1: .00009 + r() * .00008, f2: .00015 + r() * .0001,
        p1: r() * 6.28, p2: r() * 6.28, p3: r() * 6.28,
      };
    });
    G.cross = [];
    for (let i = 0; i < 16; i++) {
      const a = G.clusters[(r() * G.clusters.length) | 0];
      const b = G.clusters[(r() * G.clusters.length) | 0];
      const real = a.leaves.filter(l => !l.ghost);
      if (a !== b) G.cross.push([a, real[(r() * real.length) | 0], b]);
    }
    G.stars = Array.from({ length: Math.round(w * h / 7000) }, () => [r() * w, r() * h, r()]);
    // built after everything that uses r(), so adding it didn't reshuffle the map
    G.xp = { x: XP.at[0] * (w - 120), y: XP.at[1] * h, z: .8, dx: 0, dy: 0, h: G.xp ? G.xp.h : 0, hit: null };
  }

  // ---------- extra node: its own ray from the centre to the 3D «Мольфар» scene ----------
  // Not a section: clicking it opens the scene full screen (Molfar.astro listens for 'xp:open').
  const XP = { at: [.44, .62], label: 'Мольфар', more: 'відкрити ↗' };
  const xpPos = () => {
    const X = G.xp;
    return [X.x + X.dx + (P.x - .5) * -46 * X.z, X.y + X.dy + (P.y - .5) * -34 * X.z];
  };
  // the ray from the hub (drawn under the stars) …
  function paintXPRay(ctx, hp, n, t, oa) {
    const hv = G.xp.h;
    const dx = n[0] - hp[0], dy = n[1] - hp[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    // stops at the thumbnail's frame
    const edge = (xpSize() / 2 + 4) / Math.max(Math.abs(ux), Math.abs(uy));
    const ex = n[0] - ux * edge, ey = n[1] - uy * edge;
    const g = ctx.createLinearGradient(hp[0], hp[1], ex, ey);
    g.addColorStop(0, rgba(mix4([90, 120, 255, .12], [...NEON, .3], hv), oa));
    g.addColorStop(1, rgba(mix4([170, 190, 255, .75], [...NEON, .95], hv), oa));
    ctx.strokeStyle = g; ctx.lineWidth = 1.2 + hv * .6;
    ctx.beginPath(); ctx.moveTo(hp[0], hp[1]); ctx.lineTo(ex, ey); ctx.stroke();
    if (!REDUCED) {
      const cc = hv > .3 ? NEON.join(',') : '200,215,255';
      for (let i = 0; i < 2; i++) {
        const f = (t * .00016 + i * .5) % 1;
        paintPulse(ctx, hp[0], hp[1], ex, ey, f, Math.sin(f * Math.PI) * (.6 + hv * .4) * oa, cc, Math.min(.3, 60 / d));
      }
    }
    glow(ctx, hv > .3 ? GLOW_N : GLOW_B, ex, ey, 10, .35 * oa);
  }
  const xpSize = () => 30 + G.xp.h * 6;
  // … and the thumbnail + label (drawn over them). `hit` keeps the clickable area while the map is at rest.
  function paintXPNode(ctx, n, t, oa, dim, inter) {
    const hv = G.xp.h, S = xpSize(), [x, y] = n;
    const al = oa * (dim ? .55 : 1);
    ctx.save();
    ctx.globalAlpha = al;
    glow(ctx, hv > .3 ? GLOW_N : GLOW_B, x, y, 34 + hv * 10, (.35 + hv * .2) * al);
    ctx.globalAlpha = al;
    // the window into the scene: site blue, a tiny gnome under two spinning orbits
    ctx.fillStyle = '#0b1fb0';
    ctx.fillRect(x - S / 2, y - S / 2, S, S);
    ctx.beginPath(); ctx.rect(x - S / 2, y - S / 2, S, S); ctx.clip();
    const u = S / 30;
    ctx.fillStyle = '#c9c9d2';                                   // beard
    ctx.beginPath(); ctx.ellipse(x, y + 6 * u, 5.5 * u, 6 * u, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f2c3a6';                                   // face
    ctx.beginPath(); ctx.arc(x, y + .5 * u, 3.4 * u, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#8a7f5e';                                   // hat
    ctx.beginPath(); ctx.moveTo(x - 5 * u, y - 1 * u); ctx.lineTo(x + 5 * u, y - 1 * u); ctx.lineTo(x + 2.5 * u, y - 12 * u); ctx.closePath(); ctx.fill();
    const rp = REDUCED ? 1 : .7 + .3 * Math.sin(t * .003);       // rune glow on the staff
    glow(ctx, GLOW_W, x + 8 * u, y + 1 * u, 6 * u, .5 * rp * al);
    ctx.globalAlpha = al;
    ctx.fillStyle = `rgba(255,190,90,${rp})`; ctx.fillRect(x + 7.4 * u, y - .5 * u, 1.4 * u, 3 * u);
    ctx.lineWidth = .8;
    for (let k = 0; k < 2; k++) {
      const sp = REDUCED ? .6 : Math.cos(t * .0009 + k * 1.6);
      ctx.strokeStyle = `rgba(255,255,255,${.55 + hv * .3})`;
      ctx.beginPath(); ctx.ellipse(x, y, 12 * u, Math.max(.6, Math.abs(sp) * 12 * u), k ? .5 : -.4, 0, 6.29); ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = al;
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(mix4([150, 170, 255, .7], [...NEON, .9], hv), 1);
    ctx.strokeRect(x - S / 2 - .5, y - S / 2 - .5, S + 1, S + 1);
    if (hv > .01) {
      ctx.strokeStyle = rgba([...NEON, .5], hv);
      ctx.strokeRect(x - S / 2 - 4.5, y - S / 2 - 4.5, S + 9, S + 9);
    }
    // label: a blue tag hanging off the thumbnail's top-left corner
    const fs = 14 + hv * 2;
    ctx.font = `${fs}px "JetBrains Mono", monospace`;
    const tw = ctx.measureText(XP.label).width, pad = 6, lh = fs + 10;
    const lx = x - S / 2 + 8, ly = y - S / 2 - lh - 4;
    ctx.fillStyle = rgba(mix4([11, 31, 176, 1], [24, 60, 230, 1], hv), 1);
    ctx.fillRect(lx, ly, tw + pad * 2, lh);
    ctx.fillStyle = '#fff';
    ctx.fillText(XP.label, lx + pad, ly + lh - 8);
    if (hv > .01) {
      ctx.font = '12px "JetBrains Mono", monospace';
      ctx.fillStyle = rgba([...NEON, 1], hv);
      ctx.fillText(XP.more, x - S / 2, y + S / 2 + 18);
    }
    ctx.globalAlpha = 1;
    if (inter) G.xp.hit = { x, y, r: S / 2 + 10, lx, ly, lw: tw + pad * 2, lh };
  }
  // hit test in hero coordinates (the graph canvas covers the hero)
  function xpHit(e) {
    const h = G.xp && G.xp.hit;
    if (!h || Q.v > .01) return false;
    const hr = hero.getBoundingClientRect(), x = e.clientX - hr.left, y = e.clientY - hr.top;
    return Math.hypot(x - h.x, y - h.y) < h.r || (x > h.lx && x < h.lx + h.lw && y > h.ly && y < h.ly + h.lh);
  }

  // map-space position with mouse parallax (deeper clusters drift more) + own drift through space.
  // cbase = where the cluster "wants" to be, cpos = after being nudged away by the cursor.
  const cbase = c => [c.x + c.dx + (P.x - .5) * -46 * c.z, c.y + c.dy + (P.y - .5) * -34 * c.z];
  const cpos = c => { const [x, y] = cbase(c); return [x + c.px, y + c.py]; };

  // per frame: drift, breathing and a gentle push away from an approaching cursor
  function updateClusters(t) {
    if (!G.M) return;
    let mx = -1e5, my = -1e5;
    const inter = FINE && !REDUCED && Q.v < .01 && P.cx > -900 && heroVisible;
    if (inter) {
      const hr = hero.getBoundingClientRect();
      mx = P.cx - hr.left - G.M.x; my = P.cy - hr.top - G.M.y;
    }
    for (const c of G.clusters) {
      if (REDUCED) { c.dx = c.dy = c.px = c.py = 0; c.br = 1; continue; }
      c.dx = Math.sin(t * c.f1 + c.p1) * c.A + Math.sin(t * c.f2 + c.p3) * c.A * .45;
      c.dy = Math.cos(t * c.f1 * .9 + c.p2) * c.A * .8 + Math.sin(t * c.f2 * 1.2 + c.p1) * c.A * .4;
      c.br = 1 + Math.sin(t * .00045 + c.p3) * .035;
      let tx = 0, ty = 0;
      if (inter) {
        const [bx, by] = cbase(c);
        const ddx = bx - mx, ddy = by - my, d = Math.hypot(ddx, ddy), RR = 240;
        // shy at first; once hovered it stops running away and lets the cursor in
        if (d < RR && d > .1) { const f = Math.pow(1 - d / RR, 1.5) * 40 * (1 - c.h); tx = ddx / d * f; ty = ddy / d * f; }
      }
      c.px += (tx - c.px) * .06; c.py += (ty - c.py) * .06;
    }
    if (G.xp && !REDUCED) {
      G.xp.dx = Math.sin(t * .00011 + 1.3) * 9;
      G.xp.dy = Math.cos(t * .00013) * 7;
    }
  }

  // one leaf in screen space. k = how far the star has "become" a section star (0 map look … 1 section look).
  // Shared by the map, the fly transitions and the section heads, so all three line up exactly.
  // h (hover) gathers the cluster a little tighter.
  // On hover (map look only) the rays come alive: they sway wider and faster and stretch in and out.
  function leafGeom(l, t, k, cx, cy, s, h = 0, rot = 0) {
    const live = REDUCED ? 0 : h * (1 - k);
    const a = l.a + Math.sin(t * .00025 + l.ph) * .035 + k * t * .00003 + rot
      + live * (Math.sin(t * .0021 + l.ph * 3) * .055 + Math.sin(t * .0047 + l.ph * 5) * .02);
    const rr = l.r * s * (1 - h * .14) * (1 + k * .05 * Math.sin(t * .0009 + l.ph))
      * (1 + live * .07 * Math.sin(t * .0033 + l.ph * 2));
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
  }
  const FINAL_LINE = [255, 255, 255, .4], FINAL_GREEN = [60, 240, 166, .9];
  // an impulse travelling along a segment — same look as the ones on the stems from the centre
  function paintPulse(ctx, x0, y0, x1, y1, f, a, cc, tail) {
    if (a <= .02) return;
    const hx = lerp(x0, x1, f), hy = lerp(y0, y1, f);
    const u = Math.max(0, f - tail);
    const tx = lerp(x0, x1, u), ty = lerp(y0, y1, u);
    const g = ctx.createLinearGradient(tx, ty, hx, hy);
    g.addColorStop(0, `rgba(${cc},0)`); g.addColorStop(1, `rgba(${cc},${a})`);
    ctx.strokeStyle = g; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
  }
  // hv = hover 0…1: rays turn neon green, tips open into rings
  // main rays are thicker (l.w)
  // boost 0…1: extra light on the ray (a section title being focused)
  function paintLeaf(ctx, l, t, k, al, cx, cy, x, y, near = 0, dim = false, hv = 0, boost = 0) {
    const fin = l.green ? FINAL_GREEN : FINAL_LINE;
    // random flare: the ray lights up for a moment (l.fb = flare start, see frame())
    const fp = l.fb ? (t - l.fb) / FLARE_MS : 1;
    const fl = REDUCED ? 0 : Math.max(boost, fp >= 0 && fp < 1 ? Math.sin(fp * Math.PI) : 0);
    const base = Math.min(1, (dim ? .22 : .5) * (l.main ? 1.4 : 1) + near * .5);
    let s0 = [70, 110, 255, base], s1 = l.green ? [60, 240, 166, base] : [90, 120, 255, base * .7];
    if (hv > .005) { s0 = mix4(s0, [...NEON, .5], hv); s1 = mix4(s1, [...NEON, .75], hv); }
    s0 = mix4(s0, fin, k); s1 = mix4(s1, fin, k);
    if (fl > .01) { s0 = mix4(s0, [255, 255, 255, 1], fl * .8); s1 = mix4(s1, [255, 255, 255, 1], fl); }
    const dx = x - cx, dy = y - cy, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    // on hover the ray stops at the edge of the tip ring
    // letter tips: the ray stops short of the glyph
    const ringR = l.art ? 9 * (1 + near * .5 + hv * .3) : 5.5 * hv * (1 - k);
    const ex = x - ux * ringR, ey = y - uy * ringR;
    ctx.lineWidth = lerp(l.w || 1, 1, k) + fl * .9;
    if (k > .98) ctx.strokeStyle = rgba(s0, al);
    else { const g = ctx.createLinearGradient(cx, cy, x, y); g.addColorStop(0, rgba(s0, al)); g.addColorStop(1, rgba(s1, al)); ctx.strokeStyle = g; }
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
    if (l.main && k < 1) glow(ctx, hv > .3 ? GLOW_N : GLOW_B, x, y, 10 + hv * 4, (dim ? .12 : .3) * al * (1 - k));
    if (fl > .01) glow(ctx, GLOW_W, x, y, 8 + fl * 10, fl * .45 * al * (dim ? .5 : 1));

    if (!REDUCED) {
      const f = ((t * l.sp + l.ph * .159) % 1 + 1) % 1;
      const ra = Math.sin(f * Math.PI) * (.45 + hv * .5) * al;
      const cc = hv > .3 ? NEON.join(',') : '170,190,255';
      paintPulse(ctx, cx, cy, ex, ey, f, ra, cc, Math.min(.35, 26 / len));
    }

    if (l.art) {
      // a Latin capital at the tip (derived from the leaf's phase, so it's stable across rebuilds)
      const ch = String.fromCharCode(65 + (Math.floor(l.ph / 6.2832 * 26) % 26 + 26) % 26);
      const sc = 1 + near * .5 + hv * .3;
      const baseC = l.fill && k < .5 ? [255, 120, 90, 1] : [255, 255, 255, 1];
      const col = mix4([baseC[0], baseC[1], baseC[2], dim ? .4 : 1], [...NEON, 1], hv);
      ctx.font = `200 ${16 * sc}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = rgba(col, al);
      ctx.fillText(ch, x, y + .5);
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
      glow(ctx, GLOW_N, x, y, 16, hv * .3 * al);
      return;
    }
    if (k < 1) {
      const fade = al * (1 - k);
      // the round tip dot fades out as the ring opens
      const dotA = fade * (1 - hv);
      if (dotA > .01) {
        const sz = (2.2 + near * 1.6) * (l.main ? 1.3 : 1);
        ctx.fillStyle = near > .2 ? `rgba(255,255,255,${dotA})` : l.green ? `rgba(120,255,200,${.9 * dotA})` : `rgba(140,160,255,${.9 * dotA})`;
        ctx.beginPath(); ctx.arc(x, y, sz, 0, 6.29); ctx.fill();
      }
      if (hv > .01) {
        glow(ctx, GLOW_N, x, y, 12, hv * .18 * fade);
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(220,230,235,${.85 * hv * fade})`;
        ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 6.29); ctx.stroke();
      }
    }
    if (k > 0) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(255,255,255,${.8 * k * al})`;
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 6.29); ctx.stroke();
    }
  }
  function paintHub(ctx, x, y, k, t, al, size = 7) {
    ctx.fillStyle = `rgba(255,255,255,${al})`;
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
    if (k > 0 && !REDUCED) {
      const f = (t * .0004) % 1;
      ctx.strokeStyle = `rgba(255,255,255,${(1 - f) * .35 * k * al})`;
      ctx.beginPath(); ctx.arc(x, y, 6 + f * 40, 0, 6.29); ctx.stroke();
    }
  }

  // camera: the focus cluster sits at screen (fx, fy) and everything scales by s around it.
  function renderMap(ctx, o) {
    const { t, focus, s, fx, fy, rect, bg, oa, k, lab, inter, cur, ox, oy, handoff } = o;
    ctx.fillStyle = `rgb(${bg.join(',')})`;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.save();
    ctx.beginPath(); ctx.rect(rect.x, rect.y, rect.w, rect.h); ctx.clip();
    const fp = cpos(focus);
    const cam = (x, y) => [fx + (x - fp[0]) * s, fy + (y - fp[1]) * s];

    // map's own star dust, then the page star field fading in for the hand-off
    const ss = Math.sqrt(s);
    for (const [x, y, a] of G.stars) {
      const bx = x + (P.x - .5) * -14 * a, by = y + (P.y - .5) * -10 * a;
      const sx = fx + (bx - fp[0]) * ss, sy = fy + (by - fp[1]) * ss;
      let al = (.15 + .25 * Math.abs(Math.sin(t * .0006 + a * 20))) * (1 - handoff), sz = 1.2;
      // dust near the cursor twinkles
      if (inter && Math.abs(sx - cur[0]) < 160 && Math.abs(sy - cur[1]) < 160) {
        const n = 1 - Math.hypot(sx - cur[0], sy - cur[1]) / 160;
        if (n > 0) { const tw = n * n * (.5 + .5 * Math.sin(t * .003 + a * 90)); al = Math.min(1, al + tw * .3); sz += tw * .6; }
      }
      ctx.fillStyle = `rgba(160,180,255,${al})`;
      ctx.fillRect(sx - sz / 2, sy - sz / 2, sz, sz);
    }
    if (handoff > 0) paintStars(ctx, handoff, ox, oy);
    if (inter) paintSparks(ctx, t, ox, oy);

    if (oa > 0) {
      // fixed centre: every dandelion hangs on a gently swaying stem from it
      const hp = cam(G.hub.x, G.hub.y);
      G.clusters.forEach((c, i) => {
        const [cx, cy] = cam(...cpos(c));
        const dx = cx - hp[0], dy = cy - hp[1], d = Math.hypot(dx, dy) || 1;
        const bend = (REDUCED ? .5 : Math.sin(t * .00035 + i * 1.7)) * d * .07;
        const qx = (hp[0] + cx) / 2 - dy / d * bend, qy = (hp[1] + cy) / 2 + dx / d * bend;
        const hv = c.h;
        ctx.lineWidth = 1 + hv * .6;
        ctx.strokeStyle = rgba(mix4([80, 110, 255, .2], [...NEON, .6], hv), oa);
        ctx.beginPath(); ctx.moveTo(hp[0], hp[1]); ctx.quadraticCurveTo(qx, qy, cx, cy); ctx.stroke();
        // a faint comet travelling from the centre out to the dandelion
        if (!REDUCED) {
          const f = (t * .00009 + i * .37) % 1;
          const q = u => { const v = 1 - u; return [v * v * hp[0] + 2 * v * u * qx + u * u * cx, v * v * hp[1] + 2 * v * u * qy + u * u * cy]; };
          const [hx, hy] = q(f), [tx, ty] = q(Math.max(0, f - .09));
          const ra = Math.sin(f * Math.PI) * (.45 + hv * .5) * oa;
          paintPulse(ctx, tx, ty, hx, hy, 1, ra, hv > .3 ? NEON.join(',') : '170,190,255', 1);
        }
      });
      // the centre itself
      const pulse = REDUCED ? 0 : (t * .00035) % 1;
      glow(ctx, GLOW_B, hp[0], hp[1], 34, .55 * oa);
      ctx.fillStyle = `rgba(255,255,255,${oa})`;
      ctx.beginPath(); ctx.arc(hp[0], hp[1], 3.5, 0, 6.29); ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(150,170,255,${.6 * oa})`;
      ctx.beginPath(); ctx.arc(hp[0], hp[1], 7, 0, 6.29); ctx.stroke();
      ctx.strokeStyle = `rgba(150,170,255,${(1 - pulse) * .4 * oa})`;
      ctx.beginPath(); ctx.arc(hp[0], hp[1], 7 + pulse * 34, 0, 6.29); ctx.stroke();
      ctx.lineWidth = 1;
      for (const [a, l, b] of G.cross) {
        const [ax, ay] = cam(...cpos(a)), [bx, by] = cam(...cpos(b));
        const [lx, ly] = leafGeom(l, t, 0, ax, ay, s * a.br, a.h);
        ctx.strokeStyle = (a === G.hover || b === G.hover) ? `rgba(120,150,255,${.4 * oa})` : `rgba(80,110,255,${.1 * oa})`;
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(bx, by); ctx.stroke();
      }
      if (G.xp) paintXPRay(ctx, hp, cam(...xpPos()), t, oa);
    }

    for (const c of G.clusters) {
      const isF = c === focus;
      const al = isF ? 1 : oa;
      if (al <= .01) continue;
      const kk = isF ? k : 0;
      const dim = !!G.hover && c !== G.hover;
      const [cx, cy] = cam(...cpos(c));
      const hv = c.h;
      // breathing fades out as the star becomes a section star, so the hand-off stays exact
      const sc = s * lerp(c.br, 1, kk);
      if (c.key && kk < 1) glow(ctx, hv > .3 ? GLOW_N : GLOW_B, cx, cy, 30 + hv * 10, (dim ? .2 : .45) * al * (1 - kk));
      // ray tips part around the cursor; on a hovered star they part wider and harder
      const PR = 130 + hv * 90, PF = 34 + hv * 50;
      for (const l of c.leaves) {
        let [x, y] = leafGeom(l, t, kk, cx, cy, sc, hv * (1 - kk));
        let near = 0, tx = 0, ty = 0;
        if (inter) {
          const dx = x - cur[0], dy = y - cur[1], d = Math.hypot(dx, dy);
          if (d < PR && d > 0) { near = 1 - d / PR; const f = Math.pow(near, 1.6) * PF; tx = dx / d * f; ty = dy / d * f; }
        }
        // with a little inertia, so the rays glide apart and settle back instead of snapping
        if (REDUCED) { l.qx = tx; l.qy = ty; }
        else { l.qx += (tx - l.qx) * .16; l.qy += (ty - l.qy) * .16; }
        x += l.qx; y += l.qy;
        paintLeaf(ctx, l, t, kk, al, cx, cy, x, y, near, dim, hv);
      }
      if (kk > .5) paintHub(ctx, cx, cy, kk, t, al);
      else {
        const ns = (c.key ? 13 : 10) + hv * 2;
        ctx.fillStyle = rgba(mix4([95, 123, 255, 1], [...NEON, 1], hv), al);
        ctx.fillRect(cx - ns / 2, cy - ns / 2, ns, ns);
        if (c.key) {
          // key sections: a thin frame around the node
          ctx.lineWidth = 1;
          ctx.strokeStyle = rgba(mix4([150, 170, 255, .55], [...NEON, .7], hv), al * (1 - kk * 2));
          ctx.strokeRect(cx - ns / 2 - 4, cy - ns / 2 - 4, ns + 8, ns + 8);
        }
      }
      const la = (isF ? lab : oa * lab) * (dim ? .5 : 1) * (c.key ? 1 : .8);
      if (la > .01) {
        // the label grows on hover
        const fs = (c.key ? 16 : 14) + hv * 18;
        ctx.font = `${fs}px "JetBrains Mono", monospace`;
        const tw = ctx.measureText(c.label).width;
        const lx = cx + (c.key ? 18 : 14) + hv * 2, ly = cy - (c.key ? 15 : 12) - hv * 2;
        ctx.fillStyle = `rgba(255,255,255,${la})`;
        ctx.fillText(c.label, lx, ly);
        ctx.font = `${12 + hv * 2}px "JetBrains Mono", monospace`;
        ctx.fillStyle = `rgba(255,255,255,${.55 * la})`;
        ctx.fillText(String(c.count), lx + 6 + tw, ly - fs * .45);
      }
    }

    if (G.xp && oa > .01) paintXPNode(ctx, cam(...xpPos()), t, oa, !!G.hover, inter);
    else if (G.xp && inter) G.xp.hit = null;

    if (inter && FINE) {
      let best = null, bd = 280;
      for (const c of G.clusters) {
        const [cx, cy] = cam(...cpos(c));
        const d = Math.hypot(cx - cur[0], cy - cur[1]);
        if (d < bd) { bd = d; best = [cx, cy]; }
      }
      if (best) {
        ctx.setLineDash([2, 4]);
        ctx.strokeStyle = `rgba(60,240,166,${.25 + (1 - bd / 280) * .55})`;
        ctx.beginPath(); ctx.moveTo(cur[0], cur[1]); ctx.lineTo(best[0], best[1]); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath(); ctx.arc(cur[0], cur[1], 32, 0, 6.29); ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- section heads: their star is the map cluster at zoom FLY_K ----------
  const burstC = layer('burstLayer', 1);
  const BL = { ctx: null, w: 0, h: 0 };
  const bursts = sections.map((sec, i) => ({
    sec, head: sec.querySelector('.sec-head'), title: sec.querySelector('.sec-head h2'),
    seed: 11 + i * 13, hub: null, cl: null, pi: 0, po: 0, t0: null, lift: [0, 0],
  }));
  function buildBurst(b) {
    const w = b.head.clientWidth, h = b.head.clientHeight;
    const r = rng(b.seed);
    b.hub = { x: w * (.42 + r() * .2), y: h * (.38 + r() * .14) };
    b.cl = G.clusters.find(c => c.id === b.sec.id);
    // the title enters lifted toward its star, then settles into place
    const tl = b.title, tcx = tl.offsetLeft + tl.offsetWidth / 2, tcy = tl.offsetTop + tl.offsetHeight / 2;
    const vx = b.hub.x - tcx, vy = b.hub.y - tcy, d = Math.hypot(vx, vy) || 1, m = Math.min(90, d * .14);
    b.lift = [vx / d * m, vy / d * m];
  }
  const burstPar = () => [(P.x - .5) * -40, (P.y - .5) * -30];
  // where a section's star sits on screen when its head is at the top of the viewport
  const burstHome = b => { const [px, py] = burstPar(); return [b.hub.x + px, b.hub.y + py]; };

  // jump via an in-page link (menu, CTA): only the destination's star may show while the page glides
  // past the sections in between — they are all pinned to the same spot and would flash one by one.
  const JUMP = { target: null, t0: 0, still: 0 };
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.closest('#heroIndex')) return;
    const el = document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)));
    const sec = el && el.closest('.sec');
    if (!sec) return;
    JUMP.target = sec; JUMP.t0 = performance.now(); JUMP.still = 0;
  });
  function jumpActive(t) {
    if (!JUMP.target) return false;
    JUMP.still = Math.abs(SC.v) < .3 ? JUMP.still + 1 : 0;
    // done once the scroll has settled (or after a safety timeout)
    if ((JUMP.still > 8 && t - JUMP.t0 > 250) || t - JUMP.t0 > 3000) JUMP.target = null;
    return !!JUMP.target;
  }

  // focus rays: thin lines growing from the hub to their own spots on the title, staggered,
  // each with a faint impulse running toward the text
  const FOCUS_N = 16;
  function paintFocusRays(ctx, b, t, dt, a, hx, hy, tr) {
    if (!b.fr) {
      const r = rng(b.seed * 7 + 1);
      b.fr = Array.from({ length: FOCUS_N }, () => ({ u: .03 + r() * .94, v: .3 + r() * .45, d: r() * 380, sp: .0006 + r() * .0005, ph: r() }));
    }
    ctx.lineWidth = .7;
    for (const f of b.fr) {
      const g = smooth(clamp((dt - f.d) / 500));
      if (g <= .001) continue;
      const tx = tr.left + tr.width * f.u, ty = tr.top + tr.height * f.v;
      const ex = lerp(hx, tx, g), ey = lerp(hy, ty, g);
      const gr = ctx.createLinearGradient(hx, hy, ex, ey);
      gr.addColorStop(0, `rgba(255,255,255,${.04 * a})`); gr.addColorStop(1, `rgba(255,255,255,${.28 * a})`);
      ctx.strokeStyle = gr;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(ex, ey); ctx.stroke();
      if (g > .98) {
        const p = (t * f.sp + f.ph) % 1;
        paintPulse(ctx, hx, hy, tx, ty, p, Math.sin(p * Math.PI) * .45 * a, '255,255,255', .18);
        glow(ctx, GLOW_W, tx, ty, 7, .25 * a);
      }
    }
    ctx.lineWidth = 1;
  }

  function drawBursts(t) {
    const { ctx, w: vw, h: vh } = BL;
    ctx.clearRect(0, 0, vw, vh);
    const [px, py] = burstPar();
    const jumping = jumpActive(t);
    // safety for very fast manual scrolling too: stars passing at high speed stay hidden
    const speedFade = 1 - clamp((Math.abs(SC.v) - 45) / 50);
    for (const b of bursts) {
      const r = b.head.getBoundingClientRect();
      const skip = jumping && b.sec !== JUMP.target;
      if (skip || r.bottom < -vh * .3 || r.top > vh) {
        b.title.style.translate = b.title.style.scale = b.title.style.filter = ''; b.pi = 0; b.po = 0;
        // below the viewport: reset, so the entrance plays again next time it scrolls in
        if (r.top > vh && !skip) { b.t0 = null; b.title.style.setProperty('--fill', '-8%'); }
        continue;
      }
      let pin = clamp((vh - r.top) / (vh * .85));
      let pout = clamp(-r.top / (r.height * .75));
      // the first star arrives through the intro flight, so it is already in place
      if (b === bursts[0] && sceneOn()) pin = 1;
      if (REDUCED) { pin = 1; pout = 0; }
      // inertia: the star glides after the scroll instead of being glued to it
      b.pi += (pin - b.pi) * .1; b.po += (pout - b.po) * .14;
      if (Math.abs(pin - b.pi) < .002) b.pi = pin;
      if (Math.abs(pout - b.po) < .002) b.po = pout;
      const e = ease(b.pi);
      // leaving: the star stops scrolling and flies forward past the camera (grows, fades)
      const po = b.po;
      // arriving: it doesn't scroll in from below — it emerges from the depth in place
      const S = FLY_K * lerp(.04, 1, e) * Math.exp(Math.pow(po, 1.6) * 2.8);
      const rot = (1 - e) * .6;
      const alpha = Math.pow(1 - po, 1.4) * smooth(e) * speedFade;
      // pinned to its home spot on screen for the whole arrive → leave journey
      const hx = r.left + b.hub.x + px, hy = b.hub.y + py;
      // title entrance timeline, started once the title scrolls into view
      const tr = b.title.getBoundingClientRect();
      if (b.t0 == null && tr.top < vh * .92 && tr.bottom > 0) b.t0 = t;
      const dt = REDUCED ? TITLE_MS : b.t0 == null ? -1 : t - b.t0;
      const on = dt >= 0;
      const appear = on ? smooth(clamp(dt / 350)) : 0;
      // rays reach for the title, hold while it fills, then let go
      const foc = on ? smooth(clamp(dt / 300)) * (1 - smooth(clamp((dt - 1500) / 900))) : 0;
      const fill = on ? smooth(clamp((dt - 250) / 950)) : 0;
      const set = on ? ease(clamp((dt - 1000) / 900)) : 0;
      for (const l of b.cl.leaves) {
        if (l.ghost) continue;
        const [x, y] = leafGeom(l, t, 1, hx, hy, S, 0, rot);
        paintLeaf(ctx, l, t, 1, alpha, hx, hy, x, y);
      }
      // extra faint rays shoot from the star onto the lettering (the star's own rays stay put)
      if (foc > .001 && alpha > .01) paintFocusRays(ctx, b, t, dt, foc * alpha, hx, hy, tr);
      paintHub(ctx, hx, hy, 1, t, alpha);
      if (!REDUCED) {
        // enters lifted toward its star, settles into place; grows toward the viewer as it leaves
        const lk = 1 - set;
        b.title.style.translate = `${(P.x - .5) * -16 + b.lift[0] * lk}px ${-po * 60 + (P.y - .5) * -10 + b.lift[1] * lk}px`;
        b.title.style.scale = String(Math.exp(Math.pow(po, 1.6) * 1.1) * lerp(1.05, 1, set));
        b.title.style.filter = `opacity(${Math.pow(1 - po, 2) * appear})`;
        b.title.style.setProperty('--fill', `${lerp(-8, 108, fill).toFixed(1)}%`);
      }
    }
  }

  // ---------- intro scene: scroll flies the camera into the first star ----------
  const sceneOn = () => !REDUCED && innerWidth > 1000;
  const Q = { v: 0 };
  function sceneProgress() {
    if (!sceneOn()) return 0;
    const r = scene.getBoundingClientRect();
    return clamp(-r.top / (r.height - innerHeight));
  }

  function drawHero(t) {
    const q = sceneProgress();
    Q.v += (q - Q.v) * .12;
    if (Math.abs(q - Q.v) < .0015 || q >= 1 || q === 0 && Q.v < .01) Q.v = q;
    const p = Q.v;
    const { ctx, W, H, M } = G;
    ctx.clearRect(0, 0, W, H);

    const ep = ease(clamp(p / .3));
    panel.style.transform = p > 0 ? `translateX(${-112 * ep}%)` : '';
    panel.style.opacity = p > 0 ? String(1 - ep * .6) : '';
    hint.style.opacity = String(.5 * (1 - clamp(p * 8)));
    if (p >= 1) return; // hand-off: the section layer underneath now shows the same star

    const hr = hero.getBoundingClientRect();
    const first = G.clusters[0];
    const b0 = bursts[0];
    // blue frame around the map dissolves while the map opens to full screen
    const er = ease(clamp(p / .3));
    ctx.fillStyle = `rgba(11,31,176,${1 - er})`;
    ctx.fillRect(0, 0, W, H);
    const rect = { x: lerp(M.x, 0, er), y: lerp(M.y, 0, er), w: lerp(M.w, W, er), h: lerp(M.h, H, er) };

    const e = ease(clamp((p - .06) / .94));
    const s = Math.exp(LN_K * e);
    const fp = cpos(first);
    const home = burstHome(b0);
    const fx = lerp(M.x + fp[0], home[0] - hr.left, e);
    const fy = lerp(M.y + fp[1], home[1] - hr.top, e);
    const k = smooth(clamp((p - .3) / .6));
    renderMap(ctx, {
      t, focus: first, s, fx, fy, rect,
      bg: mixRGB(INK, rgb(b0.sec.dataset.bg), smooth(clamp((p - .3) / .55))),
      oa: 1 - clamp((p - .04) / .4), k, lab: 1 - clamp(p * 4),
      inter: p < .01, cur: [P.cx - hr.left, P.cy - hr.top],
      ox: hr.left, oy: hr.top, handoff: smooth(clamp((p - .55) / .45)),
    });
    // a soft flash of the panel's blue sweeping off to the left
    if (p > 0 && p < .3) {
      const g = ctx.createLinearGradient(0, 0, W * .5, 0);
      g.addColorStop(0, `rgba(11,31,176,${.35 * (1 - ep)})`); g.addColorStop(1, 'rgba(11,31,176,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W * .5, H);
    }
  }

  // hover / click on the map (only while the map is at rest)
  function mapLocal(e) {
    const hr = hero.getBoundingClientRect();
    return [e.clientX - hr.left - G.M.x, e.clientY - hr.top - G.M.y];
  }
  function pickCluster(x, y) {
    if (Q.v > .01) return null;
    // picks against where the cluster wants to be, so its shy push-away can't dodge the hover
    let best = null, bd = 72;
    for (const c of G.clusters) {
      const [cx, cy] = cbase(c);
      const d = Math.hypot(cx - x, cy - y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function setHover(c) {
    G.hover = c;
    graphC.style.cursor = c ? 'pointer' : 'default';
    heroIndex.querySelectorAll('a').forEach(a => a.classList.toggle('hl', !!c && a.dataset.id === c.id));
  }
  let xpOver = false;
  graphC.addEventListener('mousemove', e => {
    xpOver = xpHit(e);
    setHover(xpOver ? null : pickCluster(...mapLocal(e)));
    if (xpOver) graphC.style.cursor = 'pointer';
  });
  graphC.addEventListener('mouseleave', () => { xpOver = false; setHover(null); });
  graphC.addEventListener('click', e => {
    if (xpHit(e)) { document.dispatchEvent(new CustomEvent('xp:open', { detail: { x: e.clientX, y: e.clientY } })); return; }
    const c = pickCluster(...mapLocal(e)); if (c) flyTo(c);
  });
  heroIndex.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    flyTo(G.clusters.find(c => c.id === a.dataset.id));
  });
  heroIndex.addEventListener('mouseover', e => {
    const a = e.target.closest('a');
    if (a) setHover(G.clusters.find(c => c.id === a.dataset.id));
  });
  heroIndex.addEventListener('mouseleave', () => setHover(null));

  // ---------- flow card (chaos → lanes) ----------
  const flowC = document.getElementById('flowCanvas');
  const F = { parts: [], w: 0, h: 0, ctx: null };
  function buildFlow() {
    Object.assign(F, fitCanvas(flowC));
    const r = rng(3);
    F.parts = Array.from({ length: 170 }, () => ({
      x: r() * F.w, y: 6 + r() * (F.h - 12), v: .25 + r() * .55, lane: (r() * 4) | 0,
      j: r() * 6.28, f: .6 + r() * .9, A: 3 + r() * 9, s: r() < .1 ? 2 : 1.3, hot: r() < .06,
      lo: (r() - .5) * 5, // small spread inside a lane, so lanes read as streams, not threads
    }));
  }
  function drawFlow(t) {
    const { ctx, w, h } = F;
    ctx.clearRect(0, 0, w, h);
    const split = w * .42, conv = w * .14;
    const lanes = [.2, .4, .6, .8].map(k => k * h);
    // y of a particle at a given x: wandering in chaos, easing into its lane after the gate
    const posY = (p, x) => {
      const e = smooth(clamp((x - split) / conv));
      const wob = (1 - e) * (Math.sin(t * .0016 * p.f + p.j + x * .03) * p.A + Math.cos(t * .0011 + p.j * 2 + x * .05) * p.A * .5);
      return [lerp(p.y, lanes[p.lane] + p.lo, e) + wob, e];
    };

    // lanes: soft bands with dashes flowing to the right
    ctx.lineCap = 'round';
    lanes.forEach((y, i) => {
      const x0 = split + conv * .4;
      const g = ctx.createLinearGradient(x0, 0, w, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.35, 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(255,255,255,.1)');
      ctx.strokeStyle = g; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(w, y); ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.25)';
      ctx.setLineDash([2, 9]); ctx.lineDashOffset = REDUCED ? 0 : -t * .04 - i * 3;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(w, y); ctx.stroke();
      ctx.setLineDash([]);
    });

    // the gate: a glowing line with a pulse running along it
    const gg = ctx.createLinearGradient(0, 0, 0, h);
    gg.addColorStop(0, 'rgba(255,255,255,.1)'); gg.addColorStop(.5, 'rgba(255,255,255,.5)'); gg.addColorStop(1, 'rgba(255,255,255,.1)');
    ctx.strokeStyle = gg; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(split, 2); ctx.lineTo(split, h - 2); ctx.stroke();
    if (!REDUCED) {
      const gy = (Math.sin(t * .0012) * .5 + .5) * (h - 20) + 10;
      glow(ctx, GLOW_W, split, gy, 10, .25);
      glow(ctx, GLOW_B, split, h / 2, 30, .1);
    }

    // particles: move, then chaos links, then trails + heads
    const pts = [];
    for (const p of F.parts) {
      if (!REDUCED) {
        const e0 = smooth(clamp((p.x - split) / conv));
        p.x += p.v * (1 + e0 * 1.3);
        if (p.x > w + 4) { p.x = -4; p.y = 6 + Math.random() * (h - 12); }
      }
      const [y, e] = posY(p, p.x);
      pts.push([p, p.x, y, e]);
    }
    // the chaos is a restless constellation: nearby particles link up and let go
    ctx.lineWidth = .6;
    const chaos = pts.filter(q => q[1] < split);
    for (let i = 0; i < chaos.length; i++) {
      const [, ax, ay] = chaos[i];
      for (let j = i + 1; j < chaos.length; j++) {
        const [, bx, by] = chaos[j];
        const dx = bx - ax, dy = by - ay;
        if (dx > 26 || dx < -26 || dy > 26 || dy < -26) continue;
        const d = Math.hypot(dx, dy);
        if (d > 26) continue;
        ctx.strokeStyle = `rgba(170,190,255,${(1 - d / 26) * .2})`;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      }
    }
    for (const [p, x, y, e] of pts) {
      const c = mixRGB([175, 195, 255], [255, 255, 255], smooth(clamp((e - .4) / .6)));
      // trail grows as the particle finds its line and speeds up
      const L = 3 + e * 22 * p.v;
      if (!REDUCED && L > 4) {
        const [ty] = posY(p, x - L);
        const g = ctx.createLinearGradient(x - L, ty, x, y);
        g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(1, `rgba(${c},${.2 + e * .25})`);
        ctx.strokeStyle = g; ctx.lineWidth = p.s * .6;
        ctx.beginPath(); ctx.moveTo(x - L, ty); ctx.lineTo(x, y); ctx.stroke();
      }
      ctx.fillStyle = `rgba(${c},${.55 + e * .25})`;
      ctx.fillRect(x - p.s / 2, y - p.s / 2, p.s, p.s);
      if (p.hot) glow(ctx, GLOW_W, x, y, 4 + e * 2, .12 + e * .1);
    }
    ctx.lineCap = 'butt';
  }

  // ---------- section observer: bg colour, active nav, reveal ----------
  const sidenav = document.getElementById('sidenav');
  let active = null;
  const secIO = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('seen'); });
  }, { threshold: .25 });
  sections.forEach(s => secIO.observe(s));

  function updateActive() {
    const mid = innerHeight * .5;
    let cur = null;
    for (const s of sections) {
      const r = s.getBoundingClientRect();
      if (r.top <= mid && r.bottom > mid) { cur = s; break; }
    }
    const heroOut = sceneOn()
      ? scene.getBoundingClientRect().bottom <= innerHeight + 2
      : hero.getBoundingClientRect().bottom < innerHeight * .4;
    sidenav.classList.toggle('on', heroOut);
    if (cur !== active) {
      active = cur;
      document.body.style.backgroundColor = cur ? cur.dataset.bg : '';
      navLinks.forEach(a => a.classList.toggle('active', !!cur && a.dataset.id === cur.id));
    }
  }

  const revIO = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); revIO.unobserve(e.target); } });
  }, { threshold: .12 });
  document.querySelectorAll('.sec-main > *, .note-box').forEach(el => { el.classList.add('reveal'); revIO.observe(el); });

  // ---------- wires: one ray nav → the section's main block, rays block → floating notes ----------
  // Same look as the focus rays on the titles: grows out from its source, faint → bright gradient,
  // an impulse running toward the target and a soft glow where it lands.
  const wiresC = document.getElementById('wires');
  const WR = { ctx: null, w: 0, h: 0, rays: new Map() };
  const WIRE_W = '255,255,255', WIRE_G = NEON.join(',');
  let hoverCard = null;
  // the section's main block: its first card (or, in a section without cards, its first real block)
  const mainOf = new Map();
  const mainBlock = sec => {
    if (!mainOf.has(sec)) mainOf.set(sec, sec.querySelector('.sec-main .card') || sec.querySelector('.sec-main > :not(.intro-line):not(.sample-note)'));
    return mainOf.get(sec);
  };
  const blocksOf = new Map();
  const blocks = sec => {
    if (!blocksOf.has(sec)) blocksOf.set(sec, [...sec.querySelectorAll('.sec-main > :not(.intro-line):not(.sample-note)')]);
    return blocksOf.get(sec);
  };

  // key = identity of the ray: it grows again whenever it appears anew
  function wireRay(ctx, key, x0, y0, x1, y1, t, cc, a, ease0 = 1) {
    let r = WR.rays.get(key);
    if (!r) {
      r = { t0: t, sx: x0, sy: y0, ph: Math.random(), sp: .00045 + Math.random() * .0003 };
      WR.rays.set(key, r);
    }
    r.seen = t;
    // the source may glide (notes switch to the block beside them), the target is exact
    r.sx += (x0 - r.sx) * ease0; r.sy += (y0 - r.sy) * ease0;
    const sx = r.sx, sy = r.sy;
    const g = REDUCED ? 1 : smooth(clamp((t - r.t0) / 650));
    if (g <= .001) return;
    const ex = lerp(sx, x1, g), ey = lerp(sy, y1, g);
    const gr = ctx.createLinearGradient(sx, sy, ex, ey);
    gr.addColorStop(0, `rgba(${cc},${.05 * a})`); gr.addColorStop(1, `rgba(${cc},${.38 * a})`);
    ctx.strokeStyle = gr; ctx.lineWidth = .8;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    // the growing tip carries a spark; once it lands, impulses run along it
    if (g < .98) glow(ctx, GLOW_W, ex, ey, 6, .35 * a);
    else {
      if (!REDUCED) {
        const p = (t * r.sp + r.ph) % 1;
        paintPulse(ctx, sx, sy, x1, y1, p, Math.sin(p * Math.PI) * .55 * a, cc, Math.min(.3, 60 / (Math.hypot(x1 - sx, y1 - sy) || 1)));
      }
      glow(ctx, cc === WIRE_G ? GLOW_N : GLOW_W, x1, y1, 8, .3 * a);
      ctx.fillStyle = `rgba(${cc},${.8 * a})`;
      ctx.fillRect(x1 - 1, y1 - 1, 2, 2);
    }
  }

  // notes drift gently in free space, a little apart from the blocks
  // (only beside the content: at ≤1280px the notes wrap under it and stay put)
  const noteBoxes = [...document.querySelectorAll('.note-box')];
  let floated = false;
  function floatNotes(t) {
    if (innerWidth <= 1280 || REDUCED) {
      if (floated) { noteBoxes.forEach(n => { n.style.translate = ''; }); floated = false; }
      return;
    }
    floated = true;
    noteBoxes.forEach((n, i) => {
      const r = n.getBoundingClientRect();
      if (r.bottom < -100 || r.top > innerHeight + 100) return;
      const x = 18 + Math.sin(t * .00041 + i * 1.9) * 7 + Math.sin(t * .00017 + i) * 4;
      const y = Math.sin(t * .00033 + i * 2.7) * 9 + Math.cos(t * .00013 + i * .7) * 5;
      n.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    });
  }

  function drawWires(t) {
    const { ctx, w, h } = WR;
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (active && sidenav.classList.contains('on') && innerWidth > 1000) {
      const fade = 1 - clamp((Math.abs(SC.v) - 30) / 40);
      // 1) nav → main block: lands on its top-left corner, then slides down the left edge as it scrolls
      const link = navLinks.find(a => a.dataset.id === active.id);
      const main = mainBlock(active);
      if (link && main) {
        const lr = link.getBoundingClientRect(), mr = main.getBoundingClientRect();
        if (mr.bottom > 60 && mr.top < h - 40) {
          const ty = Math.min(Math.max(mr.top + 1, 40), mr.bottom - 20);
          wireRay(ctx, 'nav:' + active.id, lr.right - 2, lr.top + lr.height / 2, mr.left + 1, ty, t, WIRE_W, fade);
        }
      }
      // 2) block → each note: from the right edge of the block beside the note
      if (innerWidth > 1280) {
        active.querySelectorAll('.note-box').forEach((note, i) => {
          const nr = note.getBoundingClientRect();
          if (nr.bottom < 20 || nr.top > h - 20) return;
          const ty = nr.top + 12;
          let best = null, bd = Infinity;
          for (const b of blocks(active)) {
            const br = b.getBoundingClientRect();
            if (br.bottom < 0 || br.top > h) continue;
            const d = ty < br.top ? br.top - ty : ty > br.bottom ? ty - br.bottom : 0;
            if (d < bd) { bd = d; best = br; }
          }
          if (!best) return;
          const sy = Math.min(Math.max(ty, best.top + 12), best.bottom - 12);
          const key = 'note:' + active.id + ':' + i;
          wireRay(ctx, key, best.right, sy, nr.left, ty, t, WIRE_G, fade, WR.rays.has(key) ? .18 : 1);
        });
      }
      if (FINE && hoverCard) {
        const r = hoverCard.getBoundingClientRect();
        ctx.strokeStyle = 'rgba(60,240,166,.5)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(P.cx, P.cy); ctx.lineTo(r.left + 1, r.top + 1); ctx.stroke();
      }
    }
    // rays that weren't drawn this frame grow again next time they appear
    for (const [k, r] of WR.rays) if (r.seen !== t) WR.rays.delete(k);
  }

  // ---------- cursor ring + card tilt ----------
  const ring = document.createElement('div');
  ring.id = 'cursor';
  if (FINE && !REDUCED) document.body.appendChild(ring);
  const R = { x: -100, y: -100 };
  document.addEventListener('pointerover', e => {
    const card = e.target.closest('.card, .tool, .tiles-pain > div');
    if (hoverCard && hoverCard !== card) hoverCard.style.transform = '';
    hoverCard = card && card.classList.contains('card') ? card : null;
    ring.classList.toggle('link', !!e.target.closest('a, button, summary, .ev, label'));
    ring.classList.toggle('card', !!card);
  });
  document.addEventListener('pointermove', e => {
    if (!FINE || REDUCED) return;
    const card = e.target.closest('.card');
    if (card && !card.closest('.price.hot')) {
      const r = card.getBoundingClientRect();
      const kx = (e.clientX - r.left) / r.width - .5, ky = (e.clientY - r.top) / r.height - .5;
      const amp = Math.min(3, 900 / r.width);
      card.style.transform = `perspective(1200px) rotateX(${-ky * amp}deg) rotateY(${kx * amp}deg)`;
      card.style.setProperty('--mx', `${(kx + .5) * 100}%`);
      card.style.setProperty('--my', `${(ky + .5) * 100}%`);
    }
  }, { passive: true });
  function drawCursor() {
    if (!ring.isConnected) return;
    R.x += (P.cx - R.x) * .22; R.y += (P.cy - R.y) * .22;
    ring.style.transform = `translate(${R.x}px, ${R.y}px)`;
  }

  // ---------- click flight: map node → any section ----------
  const fly = layer('fly', 60);
  let flying = false;

  function flyTo(c) {
    if (!c || flying) return;
    const sec = document.getElementById(c.id);
    if (REDUCED) { sec.scrollIntoView(); return; }
    // the first star is the scroll scene's own destination: just glide down and let the scene fly
    if (c === G.clusters[0] && sceneOn()) {
      scrollTo({ top: scene.offsetTop + scene.offsetHeight - innerHeight, behavior: 'smooth' });
      return;
    }
    flying = true;
    const b = bursts.find(x => x.sec === sec);
    b.pi = 1; b.po = 0;
    fly.style.transition = 'none';
    fly.style.opacity = 1;
    fly.style.display = 'block';
    const { ctx, w: vw, h: vh } = fitCanvas(fly);
    const hr = hero.getBoundingClientRect();
    const M = G.M;
    const fp = cpos(c);
    const from = [hr.left + M.x + fp[0], hr.top + M.y + fp[1]];
    const col = rgb(sec.dataset.bg);
    const t0 = performance.now(), D = 1800;
    panel.style.transition = 'transform .9s cubic-bezier(.7,0,.3,1), opacity .9s';
    panel.style.transform = 'translateX(-112%)';
    panel.style.opacity = '.4';

    function step(now) {
      const p = clamp((now - t0) / D);
      const e = ease(p);
      const er = ease(clamp(p * 1.8));
      const rect = {
        x: lerp(hr.left + M.x, 0, er), y: lerp(hr.top + M.y, 0, er),
        w: lerp(M.w, vw, er), h: lerp(M.h, vh, er),
      };
      const home = burstHome(b);
      ctx.clearRect(0, 0, vw, vh);
      renderMap(ctx, {
        t: now, focus: c, s: Math.exp(LN_K * e),
        fx: lerp(from[0], home[0], e), fy: lerp(from[1], home[1], e), rect,
        bg: mixRGB(INK, col, smooth(clamp((p - .2) / .6))),
        oa: 1 - clamp(p * 1.7), k: smooth(clamp((p - .2) / .6)), lab: 1 - clamp(p * 2),
        inter: false, cur: [0, 0], ox: 0, oy: 0, handoff: 0,
      });
      if (p < 1) requestAnimationFrame(step); else land();
    }

    function land() {
      const root = document.documentElement;
      root.style.scrollBehavior = 'auto';
      document.body.style.transition = 'none';
      sec.classList.remove('seen');
      scrollTo(0, sec.getBoundingClientRect().top + scrollY);
      SC.last = scrollY; SC.v = 0;
      frame(performance.now(), true);
      requestAnimationFrame(() => {
        root.style.scrollBehavior = '';
        document.body.style.transition = '';
        panel.style.transition = '';
        sec.classList.add('seen');
        fly.style.transition = 'opacity .7s ease';
        fly.style.opacity = 0;
        setTimeout(() => { fly.style.display = 'none'; flying = false; }, 750);
      });
    }
    requestAnimationFrame(step);
  }

  // ---------- loop ----------
  function buildAll() {
    buildStars(); buildGraph(); buildFlow();
    Object.assign(BL, fitCanvas(burstC));
    bursts.forEach(buildBurst);
    Object.assign(WR, fitCanvas(wiresC));
  }
  let resizeT;
  addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { buildAll(); frame(performance.now(), true); }, 150); });

  let heroVisible = true;
  new IntersectionObserver(([e]) => { heroVisible = e.isIntersecting; }).observe(hero);

  function frame(t, force) {
    P.x += (P.tx - P.x) * .07; P.y += (P.ty - P.y) * .07;
    const dy = scrollY - SC.last; SC.last = scrollY;
    SC.v += (dy - SC.v) * .18;
    NOW = t;
    for (const c of G.clusters) c.h += ((c === G.hover ? 1 : 0) - c.h) * .08;
    if (G.xp) G.xp.h += ((xpOver && Q.v < .01 ? 1 : 0) - G.xp.h) * .1;
    // random ray flares, across all stars (only the visible ones get drawn)
    if (!REDUCED && G.clusters.length && Math.random() < .25) {
      const c = G.clusters[(Math.random() * G.clusters.length) | 0];
      const l = c.leaves[(Math.random() * c.leaves.length) | 0];
      if (l && !(l.fb && t - l.fb < FLARE_MS)) l.fb = t;
    }
    updateClusters(t);
    for (let i = SPK.length - 1; i >= 0; i--) if (t - SPK[i].b > SPK[i].life) SPK.splice(i, 1);
    drawStars();
    if (heroVisible || force) { drawHero(t); drawFlow(t); }
    drawBursts(t);
    updateActive();
    floatNotes(t);
    drawWires(t);
    drawCursor();
  }
  function loop(t) { frame(t); requestAnimationFrame(loop); }

  if (!REDUCED) document.documentElement.classList.add('fx');
  buildAll();
  if (document.fonts) {
    document.fonts.ready.then(() => frame(performance.now(), true));
    document.fonts.load('200 16px "JetBrains Mono"').catch(() => {});
  }
  if (REDUCED) {
    frame(0, true);
    addEventListener('scroll', () => frame(0, true), { passive: true });
  } else {
    requestAnimationFrame(loop);
  }
})();
