/* AUREN 39 · candidate A "Wind it"
 * Live watch on the visitor's real time; drag the crown to wind it; when full it sets itself to 10:10 and turns over
 * (flip frame sequence). Then three scrubbed scroll moments: heartbeat, strap picker, on the wrist. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DPR = Math.min(devicePixelRatio || 1, 2);
  const TAU = Math.PI * 2;
  const NOTCHES = 24;          // notches to a full wind
  const NOTCH_PX = 10;         // drag distance per notch
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  scrollTo(0, 0);

  gsap.registerPlugin(ScrollTrigger);
  const body = document.body;
  const stage = $('.hero__stage');
  const obj = $('.obj');
  const still = $('.obj__still');
  const dialImg = $('.obj__dial');
  const linesImg = $('.obj__lines');
  const hands = $('.obj__hands');
  const hctx = hands.getContext('2d');
  const flip = $('.obj__flip');
  const fctx = flip.getContext('2d');
  const arcSvg = $('.arc');
  const buildSvg = $('.build');
  const crown = $('.crown');

  // ---------- time ----------
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
  const city = tz.includes('/') ? tz.split('/').pop().replace(/_/g, ' ') : (tz || 'here');
  $('.js-city').textContent = `Your time · ${city}`;
  function live(now = new Date()) {
    const ms = now.getMilliseconds(), s = now.getSeconds(), m = now.getMinutes(), h = now.getHours() % 12;
    const sec = s + Math.floor(ms / 125) / 8;          // 8 beats a second, like the movement
    return { h: (h + m / 60 + s / 3600) * 30, m: (m + s / 60 + ms / 60000) * 6, s: sec * 6 };
  }
  const shortest = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;

  // ---------- state ----------
  const S = { intro: reduce ? 1 : 0, g: 0, x: 0, p: 0, wind: 0, arcShow: 0 };
  let M = null, G = null;               // media.json, geometry
  let notches = 0, phase = 'intro';     // intro | live | wound | flip
  const target = { h: 305, m: 53.5, s: 216.5 };

  // ---------- geometry ----------
  function layout() {
    if (!M) return;
    const W = stage.clientWidth, H = stage.clientHeight;
    const phone = W < 760;
    const cx = W / 2, cy = H * (phone ? 0.5 : 0.515);
    const R = Math.min(H * (phone ? 0.21 : 0.278), W * (phone ? 0.3 : 0.25));
    const k = R / M.flip0.r;
    const box = { w: M.flip0.w * k, h: M.flip0.h * k };
    box.l = cx - M.flip0.cx * k; box.t = cy - M.flip0.cy * k;
    Object.assign(obj.style, { left: box.l + 'px', top: box.t + 'px', width: box.w + 'px', height: box.h + 'px' });
    const s = R / M.still.r;
    const iw = M.still.w * s;
    const il = cx - M.still.cx * s - box.l, it = cy - M.still.cy * s - box.t;
    for (const im of [dialImg, linesImg]) Object.assign(im.style, { left: il + 'px', top: it + 'px', width: iw + 'px', height: iw + 'px' });
    dialImg.style.setProperty('--dx', (M.still.cx / M.still.w * 100) + '%');
    dialImg.style.setProperty('--dy', (M.still.cy / M.still.h * 100) + '%');
    const hs = R * 2.2;
    hands.width = Math.round(hs * DPR); hands.height = Math.round(hs * DPR);
    Object.assign(hands.style, { left: (cx - box.l - hs / 2) + 'px', top: (cy - box.t - hs / 2) + 'px', width: hs + 'px', height: hs + 'px' });
    const caseR = M.still.caseR * s;
    const c = M.crown;
    const crx = cx + ((c.x0 + c.x1) / 2 - M.still.cx) * s, cry = cy + ((c.y0 + c.y1) / 2 - M.still.cy) * s;
    Object.assign(crown.style, { left: crx + 'px', top: cry + 'px' });
    const kw = (c.x1 - c.x0) * s, kh = (c.y1 - c.y0) * s;
    crown.style.setProperty('--kx', (66 - kw / 2 + 2) + 'px'); crown.style.setProperty('--ky', (95 - kh / 2) + 'px');
    crown.style.setProperty('--kw', kw * 0.82 + 'px'); crown.style.setProperty('--kh', kh * 0.9 + 'px');
    G = { W, H, cx, cy, R, caseR, s, k, box, crx, cry, phone };
    // words around the watch
    const L = $('.line--l'), Rr = $('.line--r');
    if (!phone) {
      Object.assign(L.style, { left: (cx - caseR - W * 0.045) + 'px', top: (cy - caseR * 0.92) + 'px' });
      Object.assign(Rr.style, { left: Math.min(crx + 96, W - Rr.offsetWidth - W * 0.04) + 'px', top: (cy + caseR * 0.92) + 'px' });
    } else {
      L.style.cssText = ''; Rr.style.cssText = '';
    }
    $('.wound').style.top = (cy - caseR - 62) + 'px';
    $('.settag').style.top = (cy - caseR - 70) + 'px';
    drawArc(); drawBuild();
  }

  // ---------- power-reserve arc ----------
  const svgNS = 'http://www.w3.org/2000/svg';
  const el = (n, a) => { const e = document.createElementNS(svgNS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
  let arcFill, arcTicks = [], arcHead;
  function drawArc() {
    arcSvg.innerHTML = '';
    const { cx, cy, caseR } = G;
    const r = caseR + (G.phone ? 16 : 30);
    const g = el('g', { opacity: 0, class: 'arc__g' });
    g.appendChild(el('circle', { cx, cy, r, fill: 'none', stroke: 'rgba(243,234,216,.14)', 'stroke-width': 1 }));
    arcTicks = [];
    for (let i = 0; i < NOTCHES; i++) {
      const a = i / NOTCHES * TAU - Math.PI / 2;
      const t = el('line', {
        x1: cx + Math.cos(a) * (r + 6), y1: cy + Math.sin(a) * (r + 6), x2: cx + Math.cos(a) * (r + 13), y2: cy + Math.sin(a) * (r + 13),
        stroke: '#F3EAD8', 'stroke-width': 1.2, opacity: .22,
      });
      g.appendChild(t); arcTicks.push(t);
    }
    arcFill = el('circle', {
      cx, cy, r, fill: 'none', stroke: '#F3EAD8', 'stroke-width': 2, 'stroke-linecap': 'round', pathLength: 1,
      'stroke-dasharray': '0 1', transform: `rotate(-90 ${cx} ${cy})`,
    });
    g.appendChild(arcFill);
    arcHead = el('circle', { cx, cy: cy - r, r: 4, fill: '#E69A86' });
    g.appendChild(arcHead);
    arcSvg.appendChild(g);
    G.arcR = r;
    renderArc();
  }
  function renderArc() {
    if (!arcFill) return;
    const w = S.wind;
    arcFill.setAttribute('stroke-dasharray', `${w} 1`);
    const a = w * TAU - Math.PI / 2;
    arcHead.setAttribute('cx', G.cx + Math.cos(a) * G.arcR); arcHead.setAttribute('cy', G.cy + Math.sin(a) * G.arcR);
    arcSvg.firstChild.setAttribute('opacity', S.arcShow);
    const lit = Math.round(w * NOTCHES);
    arcTicks.forEach((t, i) => t.setAttribute('opacity', i < lit ? .9 : .22));
  }

  // ---------- intro construction lines ----------
  let buildEls = [];
  function drawBuild() {
    buildSvg.innerHTML = '';
    const { cx, cy, R, caseR, W, H, crx, cry, s } = G;
    const st = { fill: 'none', stroke: '#F3EAD8', 'stroke-width': 1, pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 };
    const items = [
      el('line', { x1: cx - W * .48, y1: cy, x2: cx + W * .48, y2: cy, ...st, opacity: .28 }),
      el('line', { x1: cx, y1: cy - H * .46, x2: cx, y2: cy + H * .46, ...st, opacity: .28 }),
      el('circle', { cx, cy, r: caseR, ...st, opacity: .6, transform: `rotate(-90 ${cx} ${cy})` }),
      el('circle', { cx, cy, r: R, ...st, opacity: .45, transform: `rotate(90 ${cx} ${cy})` }),
      el('circle', { cx, cy, r: R * .62, ...st, opacity: .25, 'stroke-dasharray': '1 1' }),
    ];
    const kw = (M.crown.x1 - M.crown.x0) * s, kh = (M.crown.y1 - M.crown.y0) * s;
    items.push(el('rect', { x: crx - kw / 2, y: cry - kh / 2, width: kw, height: kh, rx: 4, ...st, opacity: .6 }));
    // registration handles on the case, like a drafting sheet
    for (const [x, y] of [[cx, cy - caseR], [cx + caseR, cy], [cx, cy + caseR], [cx - caseR, cy]]) {
      items.push(el('rect', { x: x - 3.5, y: y - 3.5, width: 7, height: 7, fill: '#E69A86', opacity: 0, class: 'h' }));
    }
    const lab = el('text', { x: cx + caseR + 14, y: cy - caseR + 4, fill: '#F3EAD8', opacity: 0, 'font-size': 11, 'letter-spacing': '2', 'font-family': 'Archivo, sans-serif', class: 'h' });
    lab.textContent = 'Ø 39 MM';
    items.push(lab);
    items.forEach((e) => buildSvg.appendChild(e));
    buildEls = items;
  }

  // ---------- hands ----------
  function leaf(ctx, len, w, tail, lightL, darkR) {
    // faceted dauphine hand pointing up from (0,0): left facet light, right facet dark
    ctx.beginPath(); ctx.moveTo(0, tail); ctx.lineTo(-w, -len * .18); ctx.lineTo(0, -len); ctx.closePath(); ctx.fillStyle = lightL; ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, tail); ctx.lineTo(w, -len * .18); ctx.lineTo(0, -len); ctx.closePath(); ctx.fillStyle = darkR; ctx.fill();
  }
  function drawHands(a) {
    const c = hctx, n = hands.width, R = G.R * DPR;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, n, n);
    c.translate(n / 2, n / 2);
    const shadow = (blur, ox, oy, col) => { c.shadowBlur = blur * R; c.shadowOffsetX = ox * R; c.shadowOffsetY = oy * R; c.shadowColor = col; };
    const hand = (deg, fn) => { c.save(); c.rotate(deg * Math.PI / 180); fn(); c.restore(); };
    // hour
    shadow(.035, .012, .03, 'rgba(70,25,15,.38)');
    hand(a.h, () => leaf(c, R * .6, R * .045, R * .06, '#F7F5F0', '#8E9498'));
    // minute
    hand(a.m, () => leaf(c, R * .9, R * .036, R * .07, '#FBFAF6', '#979DA1'));
    // seconds: thin salmon-red with a counterweight tail
    shadow(.02, .008, .022, 'rgba(70,25,15,.3)');
    hand(a.s, () => {
      c.fillStyle = '#C8664F';
      c.beginPath(); c.moveTo(-R * .006, R * .26); c.lineTo(-R * .0035, -R * .95); c.lineTo(R * .0035, -R * .95); c.lineTo(R * .006, R * .26); c.closePath(); c.fill();
      c.beginPath(); c.arc(0, 0, R * .028, 0, TAU); c.fill();
    });
    shadow(0, 0, 0, 'transparent');
    const g = c.createRadialGradient(-R * .01, -R * .01, 0, 0, 0, R * .026);
    g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, '#A4A8AA');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, R * .022, 0, TAU); c.fill();
  }
  function handAngles() {
    const L = live();
    let a = L;
    if (S.intro < 1) {
      const t = S.intro;
      a = { h: L.h * t, m: (L.m + 360) * t, s: (L.s + 720) * t };
    }
    if (S.g > 0) {
      a = { h: a.h + shortest(a.h, target.h) * S.g, m: a.m + shortest(a.m, target.m) * S.g, s: a.s + shortest(a.s, target.s) * S.g };
    }
    return a;
  }

  // ---------- flip frames ----------
  const frames = [];
  let frameDir = 'assets/flip', loadStarted = false, drawnFrame = -1;
  function loadFrames() {
    if (loadStarted || !M) return; loadStarted = true;
    frameDir = (innerWidth < 800 ? 'assets/flip/m' : 'assets/flip');
    const n = M.flip.count;
    const order = [];
    for (let step = 8; step >= 1; step = Math.floor(step / 2)) for (let i = 0; i < n; i += step) if (!order.includes(i)) order.push(i);
    let k = 0;
    const next = () => {
      if (k >= order.length) return;
      const i = order[k++];
      const im = new Image(); im.decoding = 'async';
      im.src = `${frameDir}/${String(i + 1).padStart(4, '0')}.webp`;
      frames[i] = im;
      im.decode().then(() => { im.ok = true; if (i === 0) firstFrame.resolve(); drawnFrame = -1; }, () => {}).finally(next);
    };
    for (let j = 0; j < 6; j++) next();
  }
  const firstFrame = {}; firstFrame.p = new Promise((r) => (firstFrame.resolve = r));
  function nearest(i) {
    for (let d = 0; d < frames.length; d++) { if (frames[i - d]?.ok) return i - d; if (frames[i + d]?.ok) return i + d; }
    return -1;
  }
  function drawFlip() {
    const n = M.flip.count;
    const i = nearest(Math.round(S.p * (n - 1)));
    if (i < 0 || i === drawnFrame) return;
    const im = frames[i];
    if (flip.width !== im.naturalWidth) { flip.width = im.naturalWidth; flip.height = im.naturalHeight; }
    fctx.drawImage(im, 0, 0, flip.width, flip.height);
    drawnFrame = i;
  }

  // ---------- the flip timeline (one timeline, played or reversed: never stuck) ----------
  const tl = gsap.timeline({ paused: true, onUpdate: syncFlipClasses, onReverseComplete: backToLive, onComplete: syncFlipClasses });
  tl.to(S, { g: 1, duration: 1.15, ease: 'power3.inOut' })
    .to(S, { arcShow: .35, duration: .4 }, '<.3')
    .to(S, { x: 1, duration: .34, ease: 'none' }, '+=.08')
    .to(S, { p: 1, duration: 3.1, ease: 'power2.inOut' }, '+=.02')
    .to(S, { arcShow: 0, duration: .6 }, '<');
  function syncFlipClasses() {
    const t = tl.time();
    body.classList.toggle('is-setting', S.g > .05 && S.p < .05 && !tl.reversed());
    body.classList.toggle('is-flipped', S.p > .55 && !tl.reversed());
    body.classList.toggle('is-flipping', S.g > .02);
    void t;
  }
  function backToLive() {
    body.classList.remove('is-setting', 'is-flipped', 'is-wound', 'is-flipping');
    phase = 'live';
    notches = 0;
    gsap.to(S, { wind: 0, duration: .9, ease: 'power3.inOut', onUpdate: renderArc });
    gsap.to(S, { arcShow: 0, duration: .9 });
    crown.setAttribute('aria-valuenow', 0);
    tl.pause(0).reversed(false).timeScale(1);
  }
  async function turnOver() {
    phase = 'flip';
    loadFrames();
    await Promise.race([firstFrame.p, new Promise((r) => setTimeout(r, 2500))]);
    if (phase !== 'flip') return;
    tl.timeScale(1).reversed(false).play();
  }
  function turnBack() {
    if (tl.progress() === 0) return;
    body.classList.remove('is-flipped');
    tl.timeScale(1.6).reverse();
  }
  $('.turnback').addEventListener('click', turnBack);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') turnBack(); });
  obj.addEventListener('click', () => { if (body.classList.contains('is-flipped')) turnBack(); });

  // ---------- winding ----------
  let audio = null;
  function tick(strong) {
    if (!audio) return;
    const t = audio.currentTime;
    const len = 0.03;
    const buf = audio.createBuffer(1, Math.floor(audio.sampleRate * len), audio.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6);
    const src = audio.createBufferSource(); src.buffer = buf;
    const bp = audio.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = strong ? 2400 : 3600; bp.Q.value = 6;
    const g = audio.createGain(); g.gain.value = strong ? 0.5 : 0.28;
    src.connect(bp).connect(g).connect(audio.destination); src.start(t);
  }
  function unlockAudio() {
    if (audio) return;
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; }
  }
  let roll = 0;
  function notch(dir = 1) {
    if (phase !== 'live' && phase !== 'intro') return;
    if (notches >= NOTCHES) return;
    notches++;
    body.classList.add('is-winding');
    clearTimeout(notch.t); notch.t = setTimeout(() => body.classList.remove('is-winding'), 1400);
    loadFrames();
    tick(notches === NOTCHES);
    roll += dir * 3.5;
    crown.style.setProperty('--roll', roll + 'px');
    const w = notches / NOTCHES;
    $('.js-wound').textContent = Math.round(w * 100);
    crown.setAttribute('aria-valuenow', Math.round(w * 100));
    gsap.to(S, { wind: w, duration: .22, ease: 'power3.out', overwrite: 'auto', onUpdate: renderArc });
    gsap.to(S, { arcShow: 1, duration: .2, overwrite: 'auto', onUpdate: renderArc });
    // weight: the watch gives a hair to each notch
    gsap.fromTo(obj, { x: -1.5 }, { x: 0, duration: .28, ease: 'elastic.out(1, .4)', overwrite: true });
    const t = arcTicks[notches - 1];
    if (t) gsap.fromTo(t, { attr: { 'stroke-width': 3.2 } }, { attr: { 'stroke-width': 1.2 }, duration: .4 });
    if (notches >= NOTCHES) {
      phase = 'wound';
      body.classList.add('is-wound');
      gsap.fromTo(arcFill, { attr: { 'stroke-width': 5 } }, { attr: { 'stroke-width': 2 }, duration: .7, ease: 'power2.out' });
      setTimeout(() => { body.classList.remove('is-winding'); turnOver(); }, 380);
    }
  }
  let dragY = null, acc = 0;
  crown.addEventListener('pointerdown', (e) => {
    unlockAudio();
    crown.setPointerCapture(e.pointerId);
    dragY = e.clientY; acc = 0;
    crown.classList.add('is-drag');
    e.preventDefault();
  });
  crown.addEventListener('pointermove', (e) => {
    if (dragY === null) return;
    const dy = e.clientY - dragY; dragY = e.clientY;
    acc += Math.abs(dy);
    roll += dy * .5; crown.style.setProperty('--roll', roll + 'px');
    while (acc >= NOTCH_PX) { acc -= NOTCH_PX; notch(dy < 0 ? 1 : -1); }
  });
  const endDrag = () => { dragY = null; crown.classList.remove('is-drag'); };
  crown.addEventListener('pointerup', endDrag);
  crown.addEventListener('pointercancel', endDrag);
  crown.addEventListener('wheel', (e) => { e.preventDefault(); unlockAudio(); notch(e.deltaY < 0 ? 1 : -1); }, { passive: false });
  crown.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); unlockAudio(); notch(); notch(); }
  });

  // ---------- main loop ----------
  function frame() {
    if (G) {
      if (S.x < 1) drawHands(handAngles());
      still.style.opacity = 1 - S.x;
      flip.style.opacity = S.x;
      if (S.x > 0) drawFlip();
      if (beatVisible) beatCount();
    }
    requestAnimationFrame(frame);
  }

  // ---------- intro ----------
  function intro() {
    const d = (e) => e.tagName === 'rect' && e.classList.contains('h') || e.tagName === 'text';
    const strokes = buildEls.filter((e) => !d(e));
    const handles = buildEls.filter(d);
    if (reduce) {
      dialImg.style.clipPath = 'none'; S.intro = 1; phase = 'live'; body.classList.remove('is-intro'); return;
    }
    const sweep = { a: 0 };
    const t = gsap.timeline({ onComplete: () => { phase = phase === 'intro' ? 'live' : phase; } });
    t.to(strokes, { attr: { 'stroke-dashoffset': 0 }, duration: .85, ease: 'power3.inOut', stagger: .06 }, 0)
      .to(handles, { opacity: 1, duration: .2, stagger: .04 }, .35)
      .set(linesImg, { opacity: 1 }, .25)
      .fromTo(hands, { opacity: 0 }, { opacity: 1, duration: .4 }, 1.05)
      .fromTo(sweep, { a: 0 }, {
        a: 360, duration: .85, ease: 'power2.inOut',
        onUpdate: () => {
          const m = `conic-gradient(from 0deg at ${M.still.cx / M.still.w * 100}% ${M.still.cy / M.still.h * 100}%, #000 ${sweep.a}deg, transparent ${sweep.a + .5}deg)`;
          linesImg.style.webkitMaskImage = m; linesImg.style.maskImage = m;
        },
      }, .25)
      .fromTo(dialImg, { clipPath: `circle(0% at ${M.still.cx / M.still.w * 100}% ${M.still.cy / M.still.h * 100}%)` },
        { clipPath: `circle(75% at ${M.still.cx / M.still.w * 100}% ${M.still.cy / M.still.h * 100}%)`, duration: .8, ease: 'power3.in' }, 1.0)
      .to(linesImg, { opacity: 0, duration: .5 }, 1.55)
      .to(buildEls, { opacity: 0, duration: .6, ease: 'power1.out' }, 1.5)
      .fromTo(S, { intro: 0 }, { intro: 1, duration: 1.15, ease: 'power3.out' }, 1.3)
      .add(() => body.classList.remove('is-intro'), 1.75)
      .set(dialImg, { clipPath: 'none' }, 1.85);
  }

  // ---------- scroll: lenis + scrubbed moments ----------
  let lenis = null;
  if (!reduce && window.Lenis) {
    lenis = new Lenis({ lerp: .11, wheelMultiplier: .9 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  // hero leaves: the watch settles back as the page moves on
  gsap.to('.hero__stage', {
    yPercent: 18, opacity: .15, ease: 'none',
    scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
  });

  // 1 · heartbeat
  const beat = $('.beat');
  const video = $('.beat__video');
  const beatsEl = $('.js-beats');
  let beatVisible = false, lastBeats = -1;
  function beatCount() {
    const n = new Date();
    const v = Math.floor(((n.getMinutes() * 60 + n.getSeconds()) * 1000 + n.getMilliseconds()) / 125);
    if (v !== lastBeats) { beatsEl.textContent = v.toLocaleString('en-US'); lastBeats = v; }
  }
  const btl = gsap.timeline({ scrollTrigger: { trigger: beat, start: 'top bottom', end: 'bottom bottom', scrub: .6 } });
  btl.fromTo('.beat__eye', { '--eye': '3%', '--vz': 1.6 }, { '--eye': '50%', '--vz': 1, ease: 'power2.inOut', duration: .55 }, 0)
    .fromTo('.beat__count', { yPercent: 60, opacity: 0 }, { yPercent: 0, opacity: 1, duration: .3, ease: 'power2.out' }, .22)
    .fromTo('.beat__kicker', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: .2 }, .28)
    .fromTo('.beat__of', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: .2 }, .34)
    .to('.beat__eye', { scale: .92, duration: .45, ease: 'none' }, .55);
  new IntersectionObserver(([e]) => {
    beatVisible = e.isIntersecting;
    if (e.isIntersecting) {
      if (!video.src) { video.src = innerWidth < 800 ? video.dataset.srcM : video.dataset.src; }
      video.play().catch(() => {});
    } else video.pause();
  }, { rootMargin: '20% 0px' }).observe(beat);

  // 2 · strap
  const strapImgs = $$('.strap__obj img');
  const strapBtns = $$('.strap__picks button');
  const names = { leather: 'Green leather', rubber: 'Black rubber', steel: 'Steel bracelet', suede: 'Tan suede' };
  const keys = Object.keys(names);
  let strapK = 'leather';
  const nameEl = $('.js-strap-name');
  function setStrap(k, from = 'scroll') {
    if (k === strapK) return;
    const dir = keys.indexOf(k) > keys.indexOf(strapK) ? 1 : -1;
    strapK = k;
    strapImgs.forEach((im) => im.classList.toggle('is-on', im.dataset.k === k));
    strapBtns.forEach((b) => b.classList.toggle('is-on', b.dataset.k === k));
    $('.js-strap-n').textContent = `0${keys.indexOf(k) + 1} / 04`;
    gsap.killTweensOf(nameEl);
    nameEl.textContent = names[k];
    gsap.fromTo(nameEl, { yPercent: 40 * dir, opacity: 0 }, { yPercent: 0, opacity: 1, duration: .38, ease: 'power3.out' });
    void from;
  }
  strapImgs[0].classList.add('is-on');
  strapBtns.forEach((b) => {
    b.addEventListener('pointerenter', () => setStrap(b.dataset.k, 'hover'));
    b.addEventListener('click', () => setStrap(b.dataset.k, 'click'));
    b.addEventListener('focus', () => setStrap(b.dataset.k, 'focus'));
  });
  let scrollIdx = 0;
  gsap.timeline({
    scrollTrigger: {
      trigger: '.strap', start: 'top top', end: 'bottom bottom', scrub: true,
      onUpdate: (st) => {
        const i = Math.min(3, Math.floor(st.progress * 4.4));
        if (i !== scrollIdx) { scrollIdx = i; setStrap(keys[i]); }
      },
    },
  });
  gsap.fromTo('.strap__obj', { '--sz': .82 }, { '--sz': 1, ease: 'none', scrollTrigger: { trigger: '.strap', start: 'top bottom', end: 'top top', scrub: true } });
  gsap.fromTo(['.strap__name', '.strap__kicker'], { opacity: 0, y: 40 }, { opacity: 1, y: 0, ease: 'none', scrollTrigger: { trigger: '.strap', start: 'top 60%', end: 'top 5%', scrub: true } });
  // drag / swipe sideways
  const sStage = $('.strap__stage');
  let sx = null;
  sStage.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; sx = e.clientX; });
  addEventListener('pointermove', (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx;
    if (Math.abs(dx) > 70) {
      const i = keys.indexOf(strapK) + (dx < 0 ? 1 : -1);
      setStrap(keys[(i + 4) % 4], 'drag'); sx = e.clientX;
    }
  });
  addEventListener('pointerup', () => { sx = null; });
  addEventListener('pointercancel', () => { sx = null; });

  // 3 · wrist
  const wtl = gsap.timeline({ scrollTrigger: { trigger: '.wrist', start: 'top bottom', end: 'bottom bottom', scrub: .5 } });
  wtl.fromTo('.wrist__pic', { '--wz': 1.25, opacity: .2 }, { '--wz': 1, opacity: 1, duration: .5, ease: 'power2.out' }, 0)
    .to('.wrist__word span', { opacity: 1, y: 0, yPercent: 0, duration: .25, stagger: .05, ease: 'power3.out' }, .45)
    .fromTo('.wrist__buy', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: .2 }, .75);

  // ---------- pre-order toast ----------
  const toast = $('.toast');
  $$('.js-preorder').forEach((b) => b.addEventListener('click', () => {
    toast.innerHTML = '<b>AUREN 39 · CHF 4,800.</b> Pre-order noted. A concept site, so nothing is charged.';
    toast.classList.add('is-on');
    clearTimeout(toast.t); toast.t = setTimeout(() => toast.classList.remove('is-on'), 3200);
  }));

  // ---------- start ----------
  fetch('assets/media.json').then((r) => r.json()).then(async (m) => {
    M = m;
    Object.assign(target, m.hands);
    await Promise.all([dialImg, linesImg].map((im) => im.decode().catch(() => {})));
    // strap pictures share one pose: nudge each onto the leather one so the crossfade never jumps
    const lead = m.straps.leather;
    strapImgs.forEach((im) => {
      const g = m.straps[im.dataset.k]; if (!g) return;
      const sc = lead.r / g.r;
      im.style.transform = `translate(${(lead.cx - g.cx) / 1024 * 100}%, ${(lead.cy - g.cy) / 1024 * 100}%) scale(${sc})`;
    });
    layout();
    requestAnimationFrame(frame);
    intro();
    setTimeout(() => loadFrames(), 2600);
    window.__auren = { S, tl, get phase() { return phase; }, get notches() { return notches; } };
  });
  let rz;
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { layout(); ScrollTrigger.refresh(); }, 120); });
})();
