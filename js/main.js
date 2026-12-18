/* Shreshtha Gupta — personal site
   Vanilla JS, no dependencies. Nothing here needs a secure context (the site
   is served over plain http on homepages.iitb.ac.in), so no clipboard API
   without a fallback, no service workers, etc. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const css = (name) => getComputedStyle(root).getPropertyValue(name).trim();
  const TAU = Math.PI * 2;

  /* ───────────────── geometry helpers ───────────────── */

  // Box–Muller: one standard-normal sample.
  function gauss() {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  function pointInPoly(x, y, P) {
    let inside = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const a = P[i], b = P[j];
      if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }

  function polySegs(P) {
    return P.map((a, i) => {
      const b = P[(i + 1) % P.length];
      return { ax: a.x, ay: a.y, bx: b.x, by: b.y };
    });
  }

  /* Visibility polygon from (px, py) among wall segments.
     Cast a ray at every vertex angle (and a hair either side), keep the nearest hit,
     sort by angle: the result is star-shaped around the viewer, so a fan fill works. */
  function visibility(px, py, segs, verts) {
    const angles = [];
    for (const p of verts) {
      const a = Math.atan2(p.y - py, p.x - px);
      angles.push(a - 1e-4, a, a + 1e-4);
    }
    angles.sort((a, b) => a - b);

    const out = [];
    for (const a of angles) {
      const dx = Math.cos(a), dy = Math.sin(a);
      let best = Infinity;
      for (const s of segs) {
        const ex = s.bx - s.ax, ey = s.by - s.ay;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const wx = s.ax - px, wy = s.ay - py;
        const t = (wx * ey - wy * ex) / den;   // distance along the ray
        const u = (wx * dy - wy * dx) / den;   // position along the segment
        if (t > 1e-6 && u >= 0 && u <= 1 && t < best) best = t;
      }
      if (best < Infinity) out.push({ x: px + dx * best, y: py + dy * best });
    }
    return out;
  }

  function tracePath(ctx, pts) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  }

  // A small diagonal-hatch tile, as a canvas pattern.
  function makeHatch(ctx, color, alpha, gap, lw) {
    const c = document.createElement('canvas');
    c.width = c.height = gap;
    const g = c.getContext('2d');
    g.strokeStyle = color; g.globalAlpha = alpha; g.lineWidth = lw;
    g.beginPath();
    g.moveTo(0, gap); g.lineTo(gap, 0);
    g.moveTo(-1, 1); g.lineTo(1, -1);
    g.moveTo(gap - 1, gap + 1); g.lineTo(gap + 1, gap - 1);
    g.stroke();
    return ctx.createPattern(c, 'repeat');
  }

  /* A constant-velocity Kalman filter for one axis.
     State [position, velocity]; we only measure position. */
  class Kalman1D {
    constructor(x0) { this.x = x0; this.v = 0; this.p00 = 1e3; this.p01 = 0; this.p10 = 0; this.p11 = 1e3; }
    step(z, dt, sigmaA, sigmaZ) {
      const dt2 = dt * dt, dt3 = dt2 * dt, dt4 = dt2 * dt2, q = sigmaA * sigmaA;
      // predict:  x' = F x,  P' = F P Fᵀ + Q
      this.x += this.v * dt;
      const p00 = this.p00 + dt * (this.p10 + this.p01) + dt2 * this.p11 + (q * dt4) / 4;
      const p01 = this.p01 + dt * this.p11 + (q * dt3) / 2;
      const p10 = this.p10 + dt * this.p11 + (q * dt3) / 2;
      const p11 = this.p11 + q * dt2;
      // update with measurement z
      const S = p00 + sigmaZ * sigmaZ;
      const k0 = p00 / S, k1 = p10 / S, y = z - this.x;
      this.x += k0 * y;
      this.v += k1 * y;
      this.p00 = (1 - k0) * p00; this.p01 = (1 - k0) * p01;
      this.p10 = p10 - k1 * p00; this.p11 = p11 - k1 * p01;
    }
  }

  /* ───────────────── theme switch ───────────────── */

  const themeBtn = $('#theme');
  function applyTheme(t, persist) {
    root.dataset.theme = t;
    if (persist) { try { localStorage.setItem('theme', t); } catch (e) {} }
    if (themeBtn) {
      themeBtn.textContent = t === 'paper' ? 'blueprint' : 'paper';
      themeBtn.setAttribute('aria-pressed', String(t === 'blueprint'));
    }
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.content = css('--paper');
    document.dispatchEvent(new CustomEvent('themechange'));
  }
  applyTheme(root.dataset.theme || 'paper', false);
  themeBtn?.addEventListener('click', () => applyTheme(root.dataset.theme === 'paper' ? 'blueprint' : 'paper', true));

  /* ───────────────── hero: you are the museum guard ───────────────── */

  function initGallery() {
    const hero = $('.hero');
    const cv = $('#gallery');
    if (!hero || !cv || !cv.getContext) return;
    const ctx = cv.getContext('2d');

    // Obstacles as fractions of the hero box, so the room scales with the viewport.
    const LAYOUT = [
      // kept mostly to the right and top so the text on the left stays easy to read
      [[.02, .05], [.09, .04], [.10, .12], [.03, .13]],
      [[.40, .04], [.44, .04], [.44, .20], [.40, .20]],
      [[.50, .30], [.58, .30], [.58, .38], [.50, .38]],
      [[.62, .45], [.88, .45], [.88, .51], [.68, .51], [.68, .66], [.62, .66]],
      [[.70, .12], [.77, .08], [.84, .15], [.82, .28], [.73, .30]],
      [[.93, .44], [.97, .44], [.97, .58], [.93, .58]],
      [[.90, .08], [.97, .08], [.97, .20], [.94, .20]],
    ];
    // On a phone the text fills the hero, so the walls go in the free strip above it
    // (as fractions of that strip instead of the whole hero).
    const LAYOUT_NARROW = [
      [[.04, .10], [.22, .10], [.22, .35], [.12, .35], [.12, .90], [.04, .90]],
      [[.34, .20], [.46, .12], [.52, .55], [.38, .70]],
      [[.60, .05], [.70, .05], [.70, .60], [.60, .60]],
      [[.80, .30], [.96, .20], [.97, .80], [.84, .95]],
    ];

    let W = 0, H = 0, dpr = 1;
    let obstacles = [], segs = [], verts = [];
    let shadeHatch, wallHatch, colors = {};
    let kx, ky;
    const trail = [];
    const pointer = { x: 0, y: 0, t: -1e9 };
    let lastGood = null;
    let visible = true, raf = 0, last = 0, clock = 0;

    const SIGMA_Z = 11;     // how noisy the "sensor" (your cursor) is, in px
    const SIGMA_A = 2600;   // how much we let the guard accelerate, px/s²

    function readColors() {
      colors = {
        shade: `rgba(${css('--shade')}, ${css('--shade-a')})`,
        glow: css('--glow'), glowA: parseFloat(css('--glow-a')),
        wall: css('--wall'), ray: css('--ray'), edge: css('--edge'),
        pen: css('--pen'), ink: css('--ink'),
      };
      shadeHatch = makeHatch(ctx, colors.ink, .1, 7, 1);
      wallHatch = makeHatch(ctx, colors.wall, .5, 6, 1.2);
    }

    function insideAny(x, y) { return obstacles.some((P) => pointInPoly(x, y, P)); }

    function resize() {
      const r = hero.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let layout = LAYOUT, top = 0, h = H;
      if (W < 760) {
        const eb = $('.eyebrow');
        const free = eb ? eb.getBoundingClientRect().top - r.top - 14 : H * .2;
        layout = LAYOUT_NARROW; top = 10; h = Math.max(60, free - 10);
      }
      obstacles = layout.map((P) => P.map(([fx, fy]) => ({ x: fx * W, y: top + fy * h })));
      const bounds = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
      segs = polySegs(bounds).concat(...obstacles.map(polySegs));
      verts = bounds.concat(...obstacles);
      readColors();

      if (!kx) {
        kx = new Kalman1D(W * .72); ky = new Kalman1D(H * .3);
      } else if (insideAny(kx.x, ky.x)) {
        kx.x = W * .72; ky.x = H * .3; kx.v = ky.v = 0;
      }
      lastGood = [kx.x, ky.x];
      draw();
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      const gx = kx.x, gy = ky.x;
      const lit = visibility(gx, gy, segs, verts);

      // 1. everything is in the dark…
      ctx.fillStyle = colors.shade; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = shadeHatch;   ctx.fillRect(0, 0, W, H);

      // 2. …except what the guard can see.
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      tracePath(ctx, lit); ctx.fillStyle = '#000'; ctx.fill();
      ctx.restore();

      // 3. warm light + the scan rays, clipped to the lit region
      ctx.save();
      tracePath(ctx, lit); ctx.clip();
      const R = Math.max(W, H) * .7;
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, R);
      g.addColorStop(0, `rgba(${colors.glow}, ${colors.glowA})`);
      g.addColorStop(1, `rgba(${colors.glow}, 0)`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = colors.ray; ctx.lineWidth = 1;
      ctx.beginPath();
      for (const p of lit) { ctx.moveTo(gx, gy); ctx.lineTo(p.x, p.y); }
      ctx.stroke();
      ctx.restore();

      // 4. the edge of what's visible
      tracePath(ctx, lit);
      ctx.strokeStyle = colors.edge; ctx.lineWidth = 1.25; ctx.setLineDash([5, 5]); ctx.stroke(); ctx.setLineDash([]);

      // 5. walls (hatched, outlined — drawn translucent so the text above stays readable)
      for (const P of obstacles) {
        tracePath(ctx, P);
        ctx.fillStyle = wallHatch; ctx.fill();
        ctx.strokeStyle = colors.wall; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.stroke();
      }

      // 6. the raw, noisy measurements, and the filtered guard
      ctx.strokeStyle = colors.ink; ctx.lineWidth = 1;
      trail.forEach((m, i) => {
        ctx.globalAlpha = (i + 1) / trail.length * .55;
        ctx.beginPath();
        ctx.moveTo(m.x - 3, m.y - 3); ctx.lineTo(m.x + 3, m.y + 3);
        ctx.moveTo(m.x + 3, m.y - 3); ctx.lineTo(m.x - 3, m.y + 3);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;

      ctx.beginPath(); ctx.arc(gx, gy, 15, 0, TAU);
      ctx.strokeStyle = colors.pen; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(gx, gy, 6.5, 0, TAU);
      ctx.fillStyle = colors.pen; ctx.fill();
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000 || 1 / 60, 1 / 20);
      last = now; clock += dt;

      let tx, ty;
      if (now - pointer.t < 4500) { tx = pointer.x; ty = pointer.y; }
      else {
        // nobody's steering: wander on a slow Lissajous curve
        tx = W * (.5 + .36 * Math.sin(clock * .31));
        ty = H * (.5 + .3 * Math.sin(clock * .23 + 1.3));
      }
      if (insideAny(tx, ty)) [tx, ty] = lastGood; else lastGood = [tx, ty];

      const zx = tx + gauss() * SIGMA_Z, zy = ty + gauss() * SIGMA_Z;
      trail.push({ x: zx, y: zy });
      if (trail.length > 14) trail.shift();

      const px = kx.x, py = ky.x;
      kx.step(zx, dt, SIGMA_A, SIGMA_Z);
      ky.step(zy, dt, SIGMA_A, SIGMA_Z);
      kx.x = Math.min(W, Math.max(0, kx.x)); ky.x = Math.min(H, Math.max(0, ky.x));
      if (insideAny(kx.x, ky.x)) { kx.x = px; ky.x = py; kx.v = ky.v = 0; }
      draw();
    }

    function start() { if (!raf && visible && !reduceMotion.matches) { last = performance.now(); raf = requestAnimationFrame(frame); } }
    function stop() { cancelAnimationFrame(raf); raf = 0; }

    function setPointer(e) {
      const r = hero.getBoundingClientRect();
      pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; pointer.t = performance.now();
      if (reduceMotion.matches) {
        // no animation: the guard simply follows you, noise-free
        if (!insideAny(pointer.x, pointer.y)) { kx.x = pointer.x; ky.x = pointer.y; draw(); }
      }
    }
    hero.addEventListener('pointermove', setPointer);
    hero.addEventListener('pointerdown', setPointer);

    new ResizeObserver(() => { resize(); }).observe(hero);
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; visible ? start() : stop(); }).observe(hero);
    document.addEventListener('themechange', () => { readColors(); draw(); });
    reduceMotion.addEventListener?.('change', () => { stop(); start(); });

    resize();
    start();
  }

  /* ───────────────── project toy: ear clipping → 3-colouring → guards ───────────────── */

  function earClip(P) {
    const n = P.length, idx = [...Array(n).keys()], tris = [];
    const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const inTri = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
    while (idx.length > 3) {
      let clipped = false;
      for (let k = 0; k < idx.length; k++) {
        const ia = idx[(k + idx.length - 1) % idx.length], ib = idx[k], ic = idx[(k + 1) % idx.length];
        const a = P[ia], b = P[ib], c = P[ic];
        if (cross(a, b, c) <= 1e-6) continue;               // reflex vertex: not an ear
        let ear = true;
        for (const j of idx) {
          if (j === ia || j === ib || j === ic) continue;
          if (inTri(P[j], a, b, c)) { ear = false; break; }
        }
        if (!ear) continue;
        tris.push([ia, ib, ic]); idx.splice(k, 1); clipped = true; break;
      }
      if (!clipped) return null;
    }
    tris.push([...idx]);
    return tris.length === n - 2 ? tris : null;
  }

  // Walk the dual tree of the triangulation; each new triangle's last vertex is forced.
  function threeColour(n, tris) {
    const col = Array(n).fill(-1);
    const edges = new Map();
    const key = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
    tris.forEach((t, ti) => {
      for (let e = 0; e < 3; e++) {
        const k = key(t[e], t[(e + 1) % 3]);
        if (!edges.has(k)) edges.set(k, []);
        edges.get(k).push(ti);
      }
    });
    col[tris[0][0]] = 0; col[tris[0][1]] = 1; col[tris[0][2]] = 2;
    const seen = new Set([0]), queue = [0];
    while (queue.length) {
      const t = tris[queue.shift()];
      for (let e = 0; e < 3; e++) {
        const a = t[e], b = t[(e + 1) % 3];
        for (const tj of edges.get(key(a, b))) {
          if (seen.has(tj)) continue;
          seen.add(tj);
          const third = tris[tj].find((v) => v !== a && v !== b);
          col[third] = 3 - col[a] - col[b];
          queue.push(tj);
        }
      }
    }
    return col;
  }

  function initToy() {
    const cv = $('#toy');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const range = $('#toy-n'), out = $('#toy-n-out'), cap = $('#toy-caption'), btn = $('#toy-new');

    let W = 0, H = 0, dpr = 1;
    let unit = [];           // polygon in unit-ish coordinates (x, y in 0..1)
    let tris = [], col = [], best = 0, counts = [0, 0, 0];
    let st = { tri: 0, colours: false, guards: false };
    let run = 0;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    function generate(n) {
      for (let tries = 0; tries < 40; tries++) {
        // a star-shaped polygon: always simple, often wonderfully awkward
        const pts = [];
        for (let i = 0; i < n; i++) {
          const a = ((i + .12 + Math.random() * .76) / n) * TAU;
          const r = .3 + .7 * Math.random() ** .8;
          pts.push({ x: .5 + .46 * r * Math.cos(a), y: .5 + .46 * r * Math.sin(a) });
        }
        const t = earClip(pts);
        if (t) { unit = pts; tris = t; return true; }
      }
      return false;
    }

    function px(p) {   // unit square → canvas px (an affine map, so the triangulation stays valid)
      const pad = 18;
      return { x: pad + p.x * (W - 2 * pad), y: pad + p.y * (H - 2 * pad) };
    }

    function size() {
      const r = cv.getBoundingClientRect();
      W = r.width; H = r.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw() {
      if (!W) return;
      ctx.clearRect(0, 0, W, H);
      const P = unit.map(px);
      const palette = [css('--pen'), css('--blue'), css('--green')];
      const ink = css('--ink'), blue = css('--blue'), pen = css('--pen');

      ctx.lineJoin = 'round';

      // guards' fields of view (visibility inside the polygon from each guard)
      if (st.guards) {
        const segs = polySegs(P);
        const cx = P.reduce((s, p) => s + p.x, 0) / P.length, cy = P.reduce((s, p) => s + p.y, 0) / P.length;
        ctx.fillStyle = pen; ctx.globalAlpha = .13;
        P.forEach((p, i) => {
          if (col[i] !== best) return;
          // nudge a hair towards the centre so the ray-cast starts inside the polygon
          const gx = p.x + (cx - p.x) * .012, gy = p.y + (cy - p.y) * .012;
          tracePath(ctx, visibility(gx, gy, segs, P)); ctx.fill();
        });
        ctx.globalAlpha = 1;
      }

      // triangles
      for (let i = 0; i < st.tri; i++) {
        const t = tris[i].map((k) => P[k]);
        tracePath(ctx, t);
        ctx.fillStyle = blue; ctx.globalAlpha = i === st.tri - 1 && !st.colours ? .22 : .07; ctx.fill(); ctx.globalAlpha = 1;
        ctx.strokeStyle = blue; ctx.lineWidth = 1; ctx.stroke();
      }

      // outline
      tracePath(ctx, P);
      ctx.strokeStyle = ink; ctx.lineWidth = 2.6; ctx.stroke();

      // vertices
      P.forEach((p, i) => {
        ctx.beginPath(); ctx.arc(p.x, p.y, st.colours ? 6 : 3.2, 0, TAU);
        ctx.fillStyle = st.colours ? palette[col[i]] : ink; ctx.fill();
        if (st.colours) { ctx.strokeStyle = css('--paper'); ctx.lineWidth = 1.5; ctx.stroke(); }
      });

      // guards
      if (st.guards) {
        P.forEach((p, i) => {
          if (col[i] !== best) return;
          ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, TAU);
          ctx.strokeStyle = pen; ctx.lineWidth = 2; ctx.stroke();
        });
      }
    }

    function caption() {
      const n = unit.length;
      const label = ['red', 'blue', 'green'];
      cap.textContent =
        `n = ${n} vertices → ${tris.length} triangles. ` +
        `colour classes: ${counts.map((c, i) => `${label[i]} ${c}`).join(' · ')}. ` +
        `⌊n/3⌋ = ${Math.floor(n / 3)}; the ${label[best]} class has ${counts[best]}, so ${counts[best]} guard${counts[best] === 1 ? '' : 's'} cover the whole room.`;
    }

    async function play(fresh) {
      const id = ++run;
      const n = +range.value;
      out.textContent = n;
      if (fresh && !generate(n)) return;
      col = threeColour(unit.length, tris);
      counts = [0, 1, 2].map((c) => col.filter((x) => x === c).length);
      best = counts.indexOf(Math.min(...counts));
      cap.textContent = '';

      if (reduceMotion.matches) {
        st = { tri: tris.length, colours: true, guards: true }; draw(); caption(); return;
      }
      st = { tri: 0, colours: false, guards: false }; draw();
      await sleep(350);
      const step = Math.max(45, Math.min(130, 1500 / tris.length));
      for (let i = 1; i <= tris.length; i++) {
        if (id !== run) return;
        st.tri = i; draw(); await sleep(step);
      }
      await sleep(350); if (id !== run) return;
      st.colours = true; draw();
      await sleep(900); if (id !== run) return;
      st.guards = true; draw(); caption();
    }

    function ready() { size(); play(true); }

    btn.addEventListener('click', () => play(true));
    let debounce;
    range.addEventListener('input', () => { out.textContent = range.value; clearTimeout(debounce); debounce = setTimeout(() => play(true), 220); });
    new ResizeObserver(() => { if (cv.offsetParent) { size(); draw(); } }).observe(cv);
    document.addEventListener('themechange', draw);

    // start when first seen (and again if the row is re-opened after being closed)
    let started = false;
    const details = cv.closest('details');
    const io = new IntersectionObserver(([en]) => {
      if (en.isIntersecting && !started) { started = true; ready(); }
    }, { threshold: .35 });
    io.observe(cv);
    details?.addEventListener('toggle', () => { if (details.open && started) { size(); draw(); } });
  }

  /* ───────────────── periodic table of tools ───────────────── */

  function initTable() {
    const list = $('#pt');
    if (!list) return;
    // [category, name, symbol, collides-with-a-real-element]
    const T = [
      ['lang', 'C / C++', 'C+'], ['lang', 'Python', 'Py'], ['lang', 'Bash', 'Sh'], ['lang', 'Assembly', 'As', 1],
      ['lang', 'Verilog', 'Vl'], ['lang', 'MATLAB', 'Ml'], ['lang', 'JavaScript', 'Js'], ['lang', 'HTML', 'Ht'], ['lang', 'CSS', 'Cs', 1],
      ['tool', 'Git', 'Gt'], ['tool', 'GitHub', 'Gh'], ['tool', 'Make', 'Mk'], ['tool', 'LaTeX', 'Tx'],
      ['tool', 'sed', 'Sd'], ['tool', 'awk', 'Aw'], ['tool', 'Jupyter', 'Jp'], ['tool', 'Fusion 360', 'Fu'],
      ['tool', 'Fractory', 'Fr', 1], ['tool', 'LaserCAD', 'Lc'],
      ['lib', 'Django', 'Dj'], ['lib', 'React', 'Re', 1], ['lib', 'Celery', 'Ce', 1], ['lib', 'NumPy', 'Np', 1],
      ['lib', 'pandas', 'Pd', 1], ['lib', 'Matplotlib', 'Mp'], ['lib', 'PyTorch', 'Pt', 1],
      ['lib', 'TensorFlow', 'Tf'], ['lib', 'scikit-learn', 'Sk'],
    ];
    list.innerHTML = T.map(([cat, name, sym, real], i) =>
      `<li class="el el--${cat}${real ? ' is-real' : ''}"><span class="el__n">${i + 1}</span><span class="el__s">${sym}</span><span class="el__name">${name}</span></li>`
    ).join('');
  }

  /* ───────────────── scroll reveal ───────────────── */

  function initReveal() {
    const els = $$('.rv');
    if (!('IntersectionObserver' in window) || reduceMotion.matches) { els.forEach((e) => e.classList.add('in')); return; }
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });
    els.forEach((e) => io.observe(e));
  }

  /* ───────────────── copy email (works on plain http, too) ───────────────── */

  function initCopy() {
    const btn = $('#copy'), a = $('#mail');
    if (!btn || !a) return;
    const text = a.getAttribute('href').replace(/^mailto:/, '');
    btn.addEventListener('click', async () => {
      let ok = false;
      try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) {}
      if (!ok) {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-100px;opacity:0';
        document.body.appendChild(ta); ta.select();
        try { ok = document.execCommand('copy'); } catch (e) {}
        ta.remove();
      }
      btn.textContent = ok ? 'copied' : 'press ctrl/⌘+c';
      setTimeout(() => (btn.textContent = 'copy'), 1800);
    });
  }

  /* ───────────────── go ───────────────── */

  window.__sg = true;
  // each feature is independent: if one breaks, the rest of the page still works
  [initReveal, initTable, initCopy, initGallery, initToy].forEach((fn) => {
    try { fn(); } catch (err) { console.error(fn.name, err); }
  });
})();
