(() => {
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FINE = matchMedia('(pointer: fine)').matches;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const GREEN = '#3cf0a6';
  const FLY_K = 2.6;              // final zoom of a star (map → section head)
  const LN_K = Math.log(FLY_K);   // exponential zoom: scale = e^(t·lnK) feels like constant speed
  const INK = [3, 4, 28];

  const lerp = (a, b, k) => a + (b - a) * k;
  const clamp = v => Math.min(1, Math.max(0, v));
  const ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const smooth = k => k * k * (3 - 2 * k);
  const rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mixRGB = (a, b, k) => a.map((v, i) => Math.round(lerp(v, b[i], k)));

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
  addEventListener('pointermove', e => {
    P.tx = e.clientX / innerWidth; P.ty = e.clientY / innerHeight;
    P.cx = e.clientX; P.cy = e.clientY;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { P.cx = P.cy = -999; });
  const SC = { last: scrollY, v: 0 };

  // ---------- sections & navigation ----------
  const sections = [...document.querySelectorAll('.sec')];
  const navList = document.querySelector('#sidenav ol');
  const heroIndex = document.getElementById('heroIndex');
  sections.forEach((s, i) => {
    const label = s.dataset.label;
    navList.insertAdjacentHTML('beforeend', `<li><a href="#${s.id}" data-id="${s.id}">${label}</a></li>`);
    heroIndex.insertAdjacentHTML('beforeend',
      `<li><a href="#${s.id}" data-id="${s.id}" style="--i:${i}">${label}<span>${String(i + 1).padStart(2, '0')}</span></a></li>`);
  });
  const navLinks = [...navList.querySelectorAll('a')];

  const ticks = document.getElementById('clockTicks');
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x1 = 120 + Math.sin(a) * 46, y1 = 76 - Math.cos(a) * 46;
    const x2 = 120 + Math.sin(a) * (i % 3 ? 50 : 54), y2 = 76 - Math.cos(a) * (i % 3 ? 50 : 54);
    ticks.insertAdjacentHTML('beforeend', `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fff" stroke-opacity="${i === 4 ? 1 : .6}"/>`);
  }

  // ---------- tools grid ----------
  const TOOLS = [
    ['залізо', '#3d4a6b', '<path d="M20 80 L70 30 M62 22 l16 16 M30 70 l-8 8" stroke="#dfe6ff" stroke-width="6" stroke-linecap="round"/>'],
    ['дерево', '#6b3f1d', '<circle cx="50" cy="50" r="34" fill="none" stroke="#f0c48a" stroke-width="3"/><circle cx="50" cy="50" r="22" fill="none" stroke="#f0c48a" stroke-width="3"/><circle cx="50" cy="50" r="9" fill="#f0c48a"/>'],
    ['трави', '#3c5a24', '<path d="M50 90 V20 M50 40 C35 35 30 25 28 15 M50 55 C65 50 72 40 74 28 M50 70 C38 66 32 58 28 50" fill="none" stroke="#c8e29a" stroke-width="4" stroke-linecap="round"/>'],
    ['вогонь', '#8c2a0a', '<path d="M50 88 C25 80 28 52 46 34 C46 50 58 50 56 22 C80 40 82 80 50 88 Z" fill="#ffb347"/><path d="M50 86 C40 80 42 66 50 58 C58 68 60 80 50 86Z" fill="#fff3c4"/>'],
    ['звук', '#28306e', '<path d="M10 50 H22 L28 30 L36 72 L44 20 L52 80 L60 36 L68 62 L74 44 L80 50 H92" fill="none" stroke="#b5c2ff" stroke-width="4" stroke-linejoin="round"/>'],
    ['образи', '#6e1d4a', '<rect x="24" y="18" width="40" height="58" rx="4" fill="#f4d9e6" transform="rotate(-10 44 47)"/><rect x="38" y="24" width="40" height="58" rx="4" fill="#ff8fb8" transform="rotate(8 58 53)"/>'],
    ['камінь', '#4a4a4a', '<path d="M18 70 C16 48 32 30 54 32 C76 34 86 52 82 70 C70 82 30 84 18 70Z" fill="#b9b2a6"/>'],
    ['свічка', '#3b2a12', '<rect x="40" y="44" width="20" height="44" rx="2" fill="#f2e6c8"/><path d="M50 16 C42 28 44 38 50 40 C56 38 58 28 50 16Z" fill="#ffcf5c"/>'],
    ['нитка', '#7a1f1f', '<path d="M14 60 C30 20 46 90 60 40 S86 50 88 30" fill="none" stroke="#ff5a5a" stroke-width="4"/><circle cx="14" cy="60" r="5" fill="#ff5a5a"/>'],
    ['вода', '#0f4a66', '<path d="M50 14 C36 40 26 52 26 64 A24 24 0 0 0 74 64 C74 52 64 40 50 14Z" fill="#8fd8ff"/>'],
    ['сіль', '#5b5f6e', '<g fill="#fff">' + Array.from({ length: 14 }, (_, i) => `<rect x="${22 + (i * 37) % 56}" y="${26 + (i * 23) % 48}" width="6" height="6" transform="rotate(${i * 25} ${25 + (i * 37) % 56} ${29 + (i * 23) % 48})"/>`).join('') + '</g>'],
    ['ключ', '#5a4a12', '<circle cx="34" cy="50" r="14" fill="none" stroke="#ffd96b" stroke-width="6"/><path d="M48 50 H86 M74 50 V62 M84 50 V60" stroke="#ffd96b" stroke-width="6"/>'],
  ];
  const grid = document.getElementById('toolsGrid');
  TOOLS.forEach(([name, bg, svg]) => {
    grid.insertAdjacentHTML('beforeend',
      `<div class="tool" style="background:linear-gradient(145deg, ${bg}, rgba(0,0,0,.35))"><svg viewBox="0 0 100 100" aria-hidden="true">${svg}</svg><span>${name}</span></div>`);
  });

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
    const { w, h } = ST;
    const v = REDUCED ? 0 : SC.v;
    const warp = Math.abs(v) > 1.5;
    const cx = w / 2, cy = h / 2, half = Math.hypot(cx, cy);
    ctx.lineWidth = 1;
    for (const p of ST.pts) {
      let [x, y] = starPos(p); x -= ox; y -= oy;
      const a = p.a * alpha;
      if (warp) {
        const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1;
        const L = Math.min(140, Math.abs(v) * p.z * 2.2) * (d / half) * Math.sign(v);
        ctx.strokeStyle = `rgba(255,255,255,${a})`;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx / d * L, y + dy / d * L); ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.fillRect(x, y, p.s, p.s);
      }
    }
    ctx.strokeStyle = `rgba(255,255,255,${.05 * alpha})`;
    for (const [i, j] of ST.links) {
      const a = starPos(ST.pts[i]), b = starPos(ST.pts[j]);
      if (Math.abs(a[1] - b[1]) > h * .6) continue;
      ctx.beginPath(); ctx.moveTo(a[0] - ox, a[1] - oy); ctx.lineTo(b[0] - ox, b[1] - oy); ctx.stroke();
    }
  }
  function drawStars() {
    ST.ctx.clearRect(0, 0, ST.w, ST.h);
    paintStars(ST.ctx, 1);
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
    G.hub = { x: w * .5, y: h * .5, z: .8 };
    G.clusters = sections.map((sec, i) => {
      const [nx, ny] = LAYOUT[i % LAYOUT.length];
      const count = +sec.dataset.count || 10;
      const leaves = [];
      for (let k = 0; k < count; k++) {
        leaves.push({
          a: r() * Math.PI * 2,
          r: (34 + Math.pow(r(), 1.4) * 190) * Math.max(s, .55),
          ph: r() * 6.28,
          art: r() < .16,
          green: r() < .35,
          fill: r() < .3,
        });
      }
      return { id: sec.id, label: sec.dataset.label, count, x: nx * w, y: ny * h, z: .5 + r() * 1.1, h: 0, leaves };
    });
    G.cross = [];
    for (let i = 0; i < 16; i++) {
      const a = G.clusters[(r() * G.clusters.length) | 0];
      const b = G.clusters[(r() * G.clusters.length) | 0];
      if (a !== b) G.cross.push([a, a.leaves[(r() * a.leaves.length) | 0], b]);
    }
    G.stars = Array.from({ length: Math.round(w * h / 7000) }, () => [r() * w, r() * h, r()]);
  }

  // map-space position with mouse parallax (deeper clusters drift more)
  const cpos = c => [c.x + (P.x - .5) * -46 * c.z, c.y + (P.y - .5) * -34 * c.z];

  // one leaf in screen space. k = how far the star has "become" a section star (0 map look … 1 section look).
  // Shared by the map, the fly transitions and the section heads, so all three line up exactly.
  function leafGeom(l, t, k, cx, cy, s, h = 0, rot = 0) {
    const a = l.a + Math.sin(t * .00025 + l.ph) * .035 + k * t * .00003 + rot;
    const rr = l.r * s * (1 + h * .16) * (1 + k * .05 * Math.sin(t * .0009 + l.ph));
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
  }
  const FINAL_LINE = [255, 255, 255, .4], FINAL_GREEN = [60, 240, 166, .9];
  function paintLeaf(ctx, l, t, k, al, cx, cy, x, y, near = 0, dim = false) {
    const fin = l.green ? FINAL_GREEN : FINAL_LINE;
    const base = (dim ? .22 : .5) + near * .5;
    const a0 = [70, 110, 255, Math.min(1, base)], a1 = l.green ? [60, 240, 166, Math.min(1, base)] : [90, 120, 255, Math.min(1, base) * .7];
    const s0 = a0.map((v, i) => lerp(v, fin[i], k)), s1 = a1.map((v, i) => lerp(v, fin[i], k));
    const col = c => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${c[3] * al})`;
    if (k > .98) ctx.strokeStyle = col(s0);
    else { const g = ctx.createLinearGradient(cx, cy, x, y); g.addColorStop(0, col(s0)); g.addColorStop(1, col(s1)); ctx.strokeStyle = g; }
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
    // light riding outward along the leaf (idea from the y = eˣ console art: dots riding a curve)
    if (!REDUCED) {
      const f = ((t * .00016 + l.ph * .159) % 1 + 1) % 1;
      const ra = Math.sin(f * Math.PI) * lerp(.55, .95, k) * al;
      ctx.fillStyle = l.green ? `rgba(120,255,200,${ra})` : `rgba(255,255,255,${ra})`;
      const e = f * f;
      ctx.fillRect(cx + (x - cx) * e - 1, cy + (y - cy) * e - 1, 2, 2);
    }
    if (l.art) {
      const sc = 1 + near * .5;
      ctx.fillStyle = l.fill && k < .5 ? `rgba(122,31,42,${al})` : `rgba(10,12,42,${al})`;
      ctx.fillRect(x - 8 * sc, y - 6 * sc, 16 * sc, 12 * sc);
      ctx.strokeStyle = `rgba(255,255,255,${(dim ? .4 : 1) * al})`;
      ctx.strokeRect(x - 8.5 * sc, y - 6.5 * sc, 17 * sc, 13 * sc);
      ctx.fillStyle = `rgba(255,255,255,${(dim ? .4 : 1) * al})`;
      ctx.fillRect(x - 5 * sc, y - 2 * sc, 10 * sc, 4 * sc);
    } else {
      if (k < 1) {
        const sz = 2 + near * 2.5;
        ctx.fillStyle = near > .2 ? `rgba(255,255,255,${al * (1 - k)})` : l.green ? `rgba(120,255,200,${.9 * al * (1 - k)})` : `rgba(140,160,255,${.9 * al * (1 - k)})`;
        ctx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
      }
      if (k > 0) {
        ctx.strokeStyle = `rgba(255,255,255,${.8 * k * al})`;
        ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 6.29); ctx.stroke();
      }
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
      ctx.fillStyle = `rgba(160,180,255,${(.15 + .25 * Math.abs(Math.sin(t * .0006 + a * 20))) * (1 - handoff)})`;
      ctx.fillRect(fx + (bx - fp[0]) * ss, fy + (by - fp[1]) * ss, 1.2, 1.2);
    }
    if (handoff > 0) paintStars(ctx, handoff, ox, oy);

    if (oa > 0) {
      const hp = cam(G.hub.x + (P.x - .5) * -46 * G.hub.z, G.hub.y + (P.y - .5) * -34 * G.hub.z);
      ctx.lineWidth = 1;
      for (const c of G.clusters) {
        const [cx, cy] = cam(...cpos(c));
        ctx.strokeStyle = c === G.hover ? `rgba(60,240,166,${.55 * oa})` : `rgba(80,110,255,${.18 * oa})`;
        ctx.beginPath(); ctx.moveTo(hp[0], hp[1]); ctx.lineTo(cx, cy); ctx.stroke();
      }
      ctx.strokeStyle = `rgba(120,140,255,${.6 * oa})`;
      ctx.beginPath(); ctx.arc(hp[0], hp[1], 4, 0, 6.29); ctx.stroke();
      for (const [a, l, b] of G.cross) {
        const [ax, ay] = cam(...cpos(a)), [bx, by] = cam(...cpos(b));
        const [lx, ly] = leafGeom(l, t, 0, ax, ay, s, a.h);
        ctx.strokeStyle = (a === G.hover || b === G.hover) ? `rgba(120,150,255,${.4 * oa})` : `rgba(80,110,255,${.1 * oa})`;
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(bx, by); ctx.stroke();
      }
    }

    for (const c of G.clusters) {
      const isF = c === focus;
      const al = isF ? 1 : oa;
      if (al <= .01) continue;
      const kk = isF ? k : 0;
      const dim = !!G.hover && c !== G.hover;
      const [cx, cy] = cam(...cpos(c));
      for (const l of c.leaves) {
        let [x, y] = leafGeom(l, t, kk, cx, cy, s, c.h);
        let near = 0;
        if (inter) {
          const dx = x - cur[0], dy = y - cur[1], d = Math.hypot(dx, dy);
          if (d < 130 && d > 0) { near = 1 - d / 130; const f = near * near * 34; x += dx / d * f; y += dy / d * f; }
        }
        paintLeaf(ctx, l, t, kk, al, cx, cy, x, y, near, dim);
      }
      if (kk > .5) paintHub(ctx, cx, cy, kk, t, al);
      else {
        const ns = 7 + c.h * 5;
        ctx.fillStyle = c.h > .5 ? GREEN : `rgba(95,123,255,${al})`;
        ctx.fillRect(cx - ns / 2, cy - ns / 2, ns, ns);
      }
      const la = (isF ? lab : oa * lab) * (dim ? .5 : 1);
      if (la > .01) {
        ctx.font = '12px "JetBrains Mono", monospace';
        ctx.fillStyle = `rgba(255,255,255,${la})`;
        const tw = ctx.measureText(c.label).width;
        ctx.fillText(c.label, cx + 9, cy - 8);
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.fillStyle = `rgba(255,255,255,${.55 * la})`;
        ctx.fillText(String(c.count), cx + 13 + tw, cy - 14);
      }
    }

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
    seed: 11 + i * 13, hub: null, cl: null, pi: 0, po: 0,
  }));
  function buildBurst(b) {
    const w = b.head.clientWidth, h = b.head.clientHeight;
    const r = rng(b.seed);
    b.hub = { x: w * (.42 + r() * .2), y: h * (.38 + r() * .14) };
    b.cl = G.clusters.find(c => c.id === b.sec.id);
  }
  const burstPar = () => [(P.x - .5) * -40, (P.y - .5) * -30];
  // where a section's star sits on screen when its head is at the top of the viewport
  const burstHome = b => { const [px, py] = burstPar(); return [b.hub.x + px, b.hub.y + py]; };

  function drawBursts(t) {
    const { ctx, w: vw, h: vh } = BL;
    ctx.clearRect(0, 0, vw, vh);
    const [px, py] = burstPar();
    for (const b of bursts) {
      const r = b.head.getBoundingClientRect();
      if (r.bottom < -vh * .3 || r.top > vh) { b.title.style.translate = b.title.style.scale = b.title.style.filter = ''; b.pi = 0; continue; }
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
      const S = FLY_K * lerp(.25, 1, e) * Math.exp(b.po * b.po * 1.3);
      const rot = (1 - e) * .6;
      const alpha = (1 - b.po) * lerp(.15, 1, e);
      const hx = r.left + b.hub.x + px, hy = r.top + b.hub.y + py;
      for (const l of b.cl.leaves) {
        const [x, y] = leafGeom(l, t, 1, hx, hy, S, 0, rot);
        paintLeaf(ctx, l, t, 1, alpha, hx, hy, x, y);
      }
      paintHub(ctx, hx, hy, 1, t, alpha);
      if (!REDUCED) {
        b.title.style.translate = `${(P.x - .5) * -16}px ${-b.po * 90 + (P.y - .5) * -10}px`;
        b.title.style.scale = String(1 + b.po * .25);
        b.title.style.filter = `opacity(${1 - b.po})`;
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
    let best = null, bd = 60;
    for (const c of G.clusters) {
      const [cx, cy] = cpos(c);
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
  graphC.addEventListener('mousemove', e => setHover(pickCluster(...mapLocal(e))));
  graphC.addEventListener('mouseleave', () => setHover(null));
  graphC.addEventListener('click', e => { const c = pickCluster(...mapLocal(e)); if (c) flyTo(c); });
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
    F.parts = Array.from({ length: 160 }, () => ({ x: r() * F.w, y: r() * F.h, v: .2 + r() * .5, lane: (r() * 4) | 0, j: r() * 6.28 }));
  }
  function drawFlow(t) {
    const { ctx, w, h } = F;
    ctx.clearRect(0, 0, w, h);
    const split = w * .45;
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath(); ctx.moveTo(split, 4); ctx.lineTo(split, h - 4); ctx.stroke();
    const lanes = [.2, .4, .6, .8].map(k => k * h);
    ctx.strokeStyle = 'rgba(255,255,255,.18)';
    lanes.forEach(y => { ctx.beginPath(); ctx.moveTo(split + w * .2, y); ctx.lineTo(w, y); ctx.stroke(); });
    for (const p of F.parts) {
      if (!REDUCED) { p.x += p.v; if (p.x > w) p.x = 0; }
      const k = clamp((p.x - split) / (w * .22));
      const e = smooth(k);
      const jit = (1 - e) * Math.sin(t * .002 + p.j) * 3;
      const y = p.y + (lanes[p.lane] - p.y) * e + jit;
      ctx.fillStyle = e > .9 ? 'rgba(60,240,166,.95)' : 'rgba(255,255,255,.85)';
      ctx.fillRect(p.x, y, 1.6, 1.6);
    }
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

  // ---------- wires: nav dot → visible cards, cards → notes, cursor → card ----------
  const wires = document.getElementById('wires');
  let hoverCard = null;
  function drawWires() {
    if (!active || !sidenav.classList.contains('on') || innerWidth <= 1000) { wires.innerHTML = ''; return; }
    const link = navLinks.find(a => a.dataset.id === active.id);
    const lr = link.getBoundingClientRect();
    const sx = lr.right - 2, sy = lr.top + lr.height / 2;
    let out = '';
    const targets = active.querySelectorAll('.sec-main > .card, .sec-main > .card-row > .card, .sec-main > .grid4 > p, .sec-main > .stories > .card, .sec-main > .prices > .card');
    let firstCard = null;
    targets.forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.top > 40 && r.top < innerHeight - 40) {
        out += `<line x1="${sx}" y1="${sy}" x2="${r.left + 1}" y2="${r.top + 1}"/>`;
        if (!firstCard && el.classList.contains('card')) firstCard = r;
      }
    });
    const note = active.querySelector('.note-box');
    if (firstCard && note && innerWidth > 1280) {
      const nr = note.getBoundingClientRect();
      if (nr.top > 0 && nr.top < innerHeight) out += `<line class="g" x1="${firstCard.right}" y1="${firstCard.top + 1}" x2="${nr.left}" y2="${nr.top + 10}"/>`;
    }
    if (FINE && hoverCard) {
      const r = hoverCard.getBoundingClientRect();
      out += `<line class="g" x1="${P.cx}" y1="${P.cy}" x2="${r.left + 1}" y2="${r.top + 1}"/>`;
    }
    wires.innerHTML = out;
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

  // ---------- form ----------
  const form = document.getElementById('entryForm');
  form.addEventListener('submit', e => {
    e.preventDefault();
    const msg = form.querySelector('.form-msg');
    let ok = true;
    form.querySelectorAll('[required]').forEach(f => {
      const bad = f.type === 'checkbox' ? !f.checked : !f.value.trim();
      f.classList.toggle('invalid', bad);
      if (bad) ok = false;
    });
    if (!ok) { msg.style.color = 'var(--accent)'; msg.textContent = 'Заповніть ім\'я, контакт і підтвердіть кодекс простору.'; return; }
    // TODO: під'єднати відправку (Telegram-бот, Formspree, Google Forms тощо)
    msg.style.color = ''; msg.textContent = 'Дякуємо. Майстер напише вам протягом доби.';
    form.reset();
  });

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
  }
  let resizeT;
  addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { buildAll(); frame(performance.now(), true); }, 150); });

  let heroVisible = true;
  new IntersectionObserver(([e]) => { heroVisible = e.isIntersecting; }).observe(hero);

  function frame(t, force) {
    P.x += (P.tx - P.x) * .07; P.y += (P.ty - P.y) * .07;
    const dy = scrollY - SC.last; SC.last = scrollY;
    SC.v += (dy - SC.v) * .18;
    for (const c of G.clusters) c.h += ((c === G.hover ? 1 : 0) - c.h) * .12;
    drawStars();
    if (heroVisible || force) { drawHero(t); drawFlow(t); }
    drawBursts(t);
    updateActive();
    drawWires();
    drawCursor();
  }
  function loop(t) { frame(t); requestAnimationFrame(loop); }

  buildAll();
  if (document.fonts) document.fonts.ready.then(() => frame(performance.now(), true));
  if (REDUCED) {
    frame(0, true);
    addEventListener('scroll', () => frame(0, true), { passive: true });
  } else {
    requestAnimationFrame(loop);
  }
})();
