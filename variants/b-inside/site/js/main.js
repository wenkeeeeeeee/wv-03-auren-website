/* AUREN B · Inside one second.
 * One fixed stage, one 2D canvas. Scroll (Lenis-smoothed) is the only clock for the story; the watch hands run on
 * the visitor's real time. All alignment numbers come from assets/media.json (prepare-media.py).
 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 4);
const mod = (a, n) => ((a % n) + n) % n;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// story, in screens of scroll
const T = {
  heroOut: [0.04, 0.42], set: [0.25, 1.08], hand: [1.08, 1.24], explode: [1.24, 3.6], rebuild: [4.05, 5.5],
  dive: [5.72, 8.0], loopIn: [7.9, 8.12], beat: [8.12, 9.7], pull: [9.7, 10.45], straps: [10.45, 13.35],
  toWrist: [13.35, 13.95], wrist: [13.95, 14.6], foot: [14.55, 14.85],
};
const seg = (s, [a, b]) => clamp((s - a) / (b - a));
const win = (s, a, b, c, d) => seg(s, [a, b]) * (1 - seg(s, [c, d]));

const media = await fetch('assets/media.json').then((r) => r.json());
const BG = media.bg;
const canvas = $('.gl');
const ctx = canvas.getContext('2d');
const video = $('.loop');
const svgLines = $('.lineart');
const svgLabels = $('.labels');
const phone = () => innerWidth < 800;

let W = 0, H = 0, DPR = 1;
function resize() {
  W = innerWidth; H = innerHeight; DPR = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
resize();
addEventListener('resize', resize);

// ---------------------------------------------------------------- images
const loadImg = (src) => new Promise((res) => {
  const im = new Image(); im.decoding = 'async'; im.src = src;
  im.decode().then(() => res(im), () => res(null));
});
const S = media.still.files;
const stillSrc = (k) => (phone() ? S[k].replace('.webp', '-m.webp') : S[k]);
const stills = {};
const dialStill = await loadImg(stillSrc('watch-dial-nohands'));
stills['watch-dial-nohands'] = dialStill;
['watch-front', 'strap-rubber', 'strap-steel', 'strap-suede', 'wrist'].forEach((k) => loadImg(stillSrc(k)).then((im) => (stills[k] = im)));

// at most 6 frame requests in flight, so nothing fails under load
let inFlight = 0;
const waiting = [];
const slot = (job) => new Promise((res) => {
  const run = () => { inFlight++; job().then(res).finally(() => { inFlight--; waiting.length && waiting.shift()(); }); };
  inFlight < 6 ? run() : waiting.push(run);
});
class Seq {
  constructor(base) { this.base = base; this.imgs = []; this.n = 0; }
  async init() {
    const meta = await fetch(this.base + '/frames.json').then((r) => r.json());
    this.n = meta.count; this.dir = meta.mobile && phone() ? this.base + '/m' : this.base;
    this.imgs = new Array(this.n);
    await this.load(0);
    return this;
  }
  load(i) {
    if (this.imgs[i]) return this.imgs[i].p;
    const im = new Image(); im.decoding = 'async';
    this.imgs[i] = im;
    const src = `${this.dir}/${String(i + 1).padStart(4, '0')}.webp`;
    im.p = slot(() => new Promise((res) => {
      let tries = 0;
      const go = () => { im.src = src + (tries ? `?r=${tries}` : ''); im.decode().then(() => { im.ok = true; res(); }, () => (++tries < 4 ? setTimeout(go, 250 * tries) : res())); };
      go();
    }));
    return im.p;
  }
  async all() {
    for (const stride of [16, 8, 4, 2, 1]) {
      const batch = [];
      for (let i = 0; i < this.n; i += stride) if (!this.imgs[i]) batch.push(this.load(i));
      await Promise.all(batch);
    }
  }
  nearest(i) {
    for (let d = 0; d < this.n; d++) {
      if (this.imgs[i - d]?.ok) return this.imgs[i - d];
      if (this.imgs[i + d]?.ok) return this.imgs[i + d];
    }
    return null;
  }
}
const explode = new Seq('assets/scrub/explode');
const dive = new Seq('assets/scrub/dive');
const seqReady = (async () => {
  await explode.init(); await dive.init();
  await explode.all(); await dive.all();
})();

// ---------------------------------------------------------------- geometry
const C = media.clip, A = media.align;
const dialS = A['watch-dial-nohands'], dialC = A.explode0;
function geo() {
  const caseC = (dialC.caseHalf || dialC.r * 1.17) * 2;
  const kClip = Math.min(H / C.h, (0.92 * W) / caseC);
  const kCover = Math.max(W / C.w, H / C.h);
  const caseS = (dialS.caseHalf || dialS.r * 1.17) * 2;
  const kHero = phone() ? Math.min(H * 0.7 / 1024, (0.8 * W) / (caseS * 1.12)) : Math.min(H / 1024, (0.8 * W) / caseS);
  const kAlign = (kClip * dialC.r) / dialS.r;
  // clip frame drawn centred on the screen; the still's dial sits exactly on the clip's dial
  const clipRect = (k) => ({ x: W / 2 - (C.w * k) / 2, y: H / 2 - (C.h * k) / 2, w: C.w * k, h: C.h * k });
  const r0 = clipRect(kClip);
  const alignC = { x: r0.x + dialC.x * kClip, y: r0.y + dialC.y * kClip };
  const heroC = { x: W / 2, y: phone() ? H * 0.53 : H / 2 };
  return { kClip, kCover, kHero, kAlign, clipRect, alignC, heroC };
}

// ---------------------------------------------------------------- drawing
function drawStill(key, cx, cy, k, alpha = 1) {
  const dial = A[key] || dialS;
  const im = stills[key];
  if (!im || alpha <= 0) return;
  ctx.globalAlpha = alpha;
  const s = 1024 * k;
  ctx.drawImage(im, cx - dial.x * k, cy - dial.y * k, s, s);
  ctx.globalAlpha = 1;
}
function feather(r) {
  const f = r.h * 0.1;
  const g = (x0, y0, x1, y1, rx, ry, rw, rh) => {
    const gr = ctx.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, BG); gr.addColorStop(1, `rgba(${getRGB()},0)`);
    ctx.fillStyle = gr; ctx.fillRect(rx, ry, rw, rh);
  };
  if (r.y > 1) g(0, r.y, 0, r.y + f, r.x, r.y - 1, r.w, f + 1);
  if (r.y + r.h < H - 1) g(0, r.y + r.h, 0, r.y + r.h - f, r.x, r.y + r.h - f, r.w, f + 1);
  if (r.x > 1) g(r.x, 0, r.x + f, 0, r.x - 1, r.y, f + 1, r.h);
  if (r.x + r.w < W - 1) g(r.x + r.w, 0, r.x + r.w - f, 0, r.x + r.w - f, r.y, f + 1, r.h);
}
let rgbCache;
const getRGB = () => rgbCache || (rgbCache = BG.match(/\w\w/g).map((h) => parseInt(h, 16)).join(','));

function drawSeq(seq, fi, r) {
  const i0 = Math.floor(fi), f = fi - i0;
  const a = seq.nearest(i0);
  if (!a) return false;
  ctx.drawImage(a, r.x, r.y, r.w, r.h);
  const b = f > 0.02 && seq.imgs[i0 + 1]?.ok ? seq.imgs[i0 + 1] : null;
  if (b && a === seq.imgs[i0]) { ctx.globalAlpha = f; ctx.drawImage(b, r.x, r.y, r.w, r.h); ctx.globalAlpha = 1; }
  feather(r);
  return true;
}

// hands: polished steel lances, a thin seconds needle, all in dial-radius units
function lance(L, w, tail) {
  ctx.beginPath();
  ctx.moveTo(0, -L); ctx.lineTo(w / 2, -L * 0.8); ctx.lineTo(w * 0.36, 0); ctx.lineTo(w * 0.24, tail);
  ctx.lineTo(-w * 0.24, tail); ctx.lineTo(-w * 0.36, 0); ctx.lineTo(-w / 2, -L * 0.8); ctx.closePath();
}
function drawHands(cx, cy, R, ang, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  const steel = (w) => {
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, '#fbfbf8'); g.addColorStop(0.48, '#dcdedd'); g.addColorStop(0.52, '#8f9599'); g.addColorStop(1, '#b9bdbf');
    return g;
  };
  ctx.shadowColor = 'rgba(80,30,15,.38)'; ctx.shadowBlur = R * 0.02; ctx.shadowOffsetX = R * 0.01; ctx.shadowOffsetY = R * 0.018;
  const hand = (deg, L, w, tail) => {
    ctx.save(); ctx.rotate((deg * Math.PI) / 180);
    lance(L * R, w * R, tail * R); ctx.fillStyle = steel(w * R); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(90,95,98,.55)'; ctx.lineWidth = Math.max(0.5, R * 0.0025); ctx.stroke();
    ctx.restore();
  };
  hand(ang.hour, 0.52, 0.068, 0.1);
  hand(ang.minute, 0.84, 0.05, 0.12);
  ctx.save(); ctx.rotate((ang.second * Math.PI) / 180);
  ctx.strokeStyle = '#a8473d'; ctx.lineWidth = Math.max(1, R * 0.0075); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, R * 0.2); ctx.lineTo(0, -R * 0.9); ctx.stroke();
  ctx.restore();
  ctx.shadowColor = 'transparent';
  const cap = ctx.createRadialGradient(-R * 0.01, -R * 0.01, 0, 0, 0, R * 0.035);
  cap.addColorStop(0, '#ffffff'); cap.addColorStop(1, '#9aa0a3');
  ctx.fillStyle = cap; ctx.beginPath(); ctx.arc(0, 0, R * 0.032, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a8473d'; ctx.beginPath(); ctx.arc(0, 0, R * 0.012, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- live time
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
const city = (tz.split('/').pop() || 'Here').replace(/_/g, ' ');
$('.yt-city').textContent = city === 'UTC' || !tz ? 'UTC' : city;
const fmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
function liveAngles(now = new Date()) {
  const ms = now.getMilliseconds();
  const beats = Math.floor(ms / 125) + easeOut(clamp((ms % 125) / 40)); // 8 beats a second, each a crisp little step
  const sec = now.getSeconds() + beats / 8;
  const min = now.getMinutes() + sec / 60;
  const hr = (now.getHours() % 12) + min / 60;
  return { hour: hr * 30, minute: min * 6, second: sec * 6 };
}
const H1010 = media.hands; // angles of the hands in the clips' first frame (detected)

// ---------------------------------------------------------------- line art (intro)
const NS = 'http://www.w3.org/2000/svg';
svgLines.setAttribute('viewBox', media.lineart.viewBox);
svgLines.setAttribute('preserveAspectRatio', 'none');
// construction first (from the detected dial and case), then the traced watch
{
  const { x, y, r } = dialS, R = dialS.caseHalf || r * 1.17;
  const circ = (rr) => `M${x - rr},${y} A${rr},${rr} 0 1 1 ${x + rr},${y} A${rr},${rr} 0 1 1 ${x - rr},${y}`;
  media.lineart.paths.unshift(`M${x},${y - R * 1.9} L${x},${y + R * 1.9}`, `M${x - R * 1.9},${y} L${x + R * 1.9},${y}`, circ(R), circ(r), circ(r * 0.12));
}
const CONSTRUCT = 5;
const linePaths = media.lineart.paths.map((d, i) => {
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d); p.setAttribute('pathLength', '1');
  p.style.strokeDasharray = '1 1'; p.style.strokeDashoffset = '1';
  if (i < CONSTRUCT) p.classList.add('cons');
  svgLines.appendChild(p);
  return p;
});

// ---------------------------------------------------------------- part labels
const LBL = media.labels.map((L) => {
  const g = document.createElementNS(NS, 'g');
  g.innerHTML = '<line class="ln"/><circle class="ring" r="7"/><circle class="dot" r="2.5"/><text class="n"></text><text class="t"></text>';
  g.querySelector('.n').textContent = L.n;
  g.querySelector('.t').textContent = L.name;
  svgLabels.appendChild(g);
  return { ...L, g, ln: g.querySelector('.ln'), ring: g.querySelector('.ring'), dot: g.querySelector('.dot'),
           n: g.querySelector('.n'), t: g.querySelector('.t') };
});
function keyAt(keys, t) {
  if (t <= keys[0][0]) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const a = keys[i - 1], b = keys[i], f = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return [t, lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
    }
  }
  return keys[keys.length - 1];
}
function drawLabels(t, r, visible) {
  const ph = phone();
  for (const L of LBL) {
    const [a, b] = L.show;
    const al = visible * clamp((t - a) / 0.25) * clamp((b - t) / 0.2 + (b >= C.duration - 0.01 ? 1 : 0));
    L.g.style.opacity = al.toFixed(3);
    if (al <= 0.001) continue;
    const grow = smooth(clamp((t - a) / 0.5));
    const k = keyAt(L.keys, t);
    const x = r.x + k[1] * r.w, y = clamp(r.y + k[2] * r.h, 30, H - 24);
    const dir = L.side === 'right' ? 1 : -1;
    const anchor = dir > 0 ? 'start' : 'end';
    let ex, tx, ty, nty, anc = anchor;
    if (ph) {
      const edgeX = dir > 0 ? W - 10 : 10;
      ex = lerp(x, edgeX, grow);
      tx = edgeX; anc = dir > 0 ? 'end' : 'start'; ty = y - 7; nty = y - 30;
    } else {
      const len = clamp(Math.min(clamp(W * 0.085, 60, 150), dir > 0 ? W - 166 - x : x - 166), 14, 400) * grow;
      ex = x + dir * len; tx = ex + dir * 10; ty = y + 10; nty = y - 16;
    }
    L.ln.setAttribute('x1', x); L.ln.setAttribute('y1', y); L.ln.setAttribute('x2', ex); L.ln.setAttribute('y2', y);
    L.ring.setAttribute('cx', x); L.ring.setAttribute('cy', y); L.dot.setAttribute('cx', x); L.dot.setAttribute('cy', y);
    L.n.setAttribute('x', tx); L.n.setAttribute('y', nty); L.n.setAttribute('text-anchor', anc);
    L.t.setAttribute('x', tx); L.t.setAttribute('y', ty); L.t.setAttribute('text-anchor', anc);
    L.t.style.fontSize = ph ? '20px' : '';
    L.t.style.opacity = grow.toFixed(3); L.n.style.opacity = grow.toFixed(3);
  }
}

// piecewise map: scroll fraction -> clip seconds
const pmap = (m, p) => {
  for (let i = 1; i < m.length; i++) if (p <= m[i][0]) return lerp(m[i - 1][1], m[i][1], (p - m[i - 1][0]) / (m[i][0] - m[i - 1][0]));
  return m[m.length - 1][1];
};
const frameAt = (t) => clamp(t / C.duration, 0, 1) * (C.frames - 1);

// ---------------------------------------------------------------- DOM bits driven by scroll
const el = {
  wit: $('.wit'), yt: $('.yourtime'), ytClock: $('.yt-clock'), hint: $('.hint'), model: $('.model'),
  capSet: $('.cap-set'), capParts: $('.cap-parts'), capBack: $('.cap-back'), capDive: $('.cap-dive'),
  beat: $('.beat'), beatNum: $('.beat-num'), beatCount: $('.beat-count'), shade: $('.shade'),
  straps: $('.straps'), strapName: $('.strap-name'), strapIdx: $('.strap-idx b'), picks: $$('.strap-picks button'),
  wrist: $('.wrist'), mark: $('.wrist-mark'), foot: $('.foot'),
};
// big counter: fixed-width digit cells so it never jitters
el.beatNum.innerHTML = '28,800'.split('').map((c) => `<span class="${c === ',' ? 'c' : ''}">${c}</span>`).join('');
const beatCells = $$('span', el.beatNum);
let beatShown = '';
function setBeat(n) {
  const s = Math.round(n).toLocaleString('en-US').padStart(6, ' ');
  if (s === beatShown) return;
  beatShown = s;
  const str = s.length > 6 ? s.slice(-6) : s;
  beatCells.forEach((c, i) => { c.textContent = str[i] === ' ' ? '' : str[i]; });
}
el.mark.innerHTML = 'AUREN'.split('').map((c) => `<span class="l">${c}</span>`).join('');
const markL = $$('.l', el.mark);

// straps
const STRAPS = [
  { key: 'watch-front', name: ['Green', 'leather'] },
  { key: 'strap-rubber', name: ['Black', 'rubber'] },
  { key: 'strap-steel', name: ['Steel', 'bracelet'] },
  { key: 'strap-suede', name: ['Tan', 'suede'] },
];
const strap = { shown: 0, next: 0, mix: 1, t0: 0, manual: null, scrollIdx: 0, label: -1 };
function pickStrap(i) {
  i = mod(i, 4);
  if (i === strap.next && strap.mix < 1) return;
  if (i === strap.shown && strap.mix >= 1) return;
  if (strap.mix < 1) strap.shown = strap.mix > 0.5 ? strap.next : strap.shown;
  strap.next = i; strap.mix = 0; strap.t0 = performance.now();
}
function strapLabel(i) {
  if (strap.label === i) return;
  strap.label = i;
  const [a, b] = STRAPS[i].name;
  el.strapName.classList.add('is-out');
  el.strapName.innerHTML = `<span>${a}</span><span>${b}</span>`;
  void el.strapName.offsetWidth;
  el.strapName.classList.remove('is-out');
  el.strapIdx.textContent = String(i + 1).padStart(2, '0');
  el.picks.forEach((p, j) => p.setAttribute('aria-pressed', String(j === i)));
}
el.picks.forEach((p, j) => {
  const go = () => { strap.manual = j; pickStrap(j); strapLabel(j); };
  p.addEventListener('pointerenter', go);
  p.addEventListener('click', go);
  p.addEventListener('focus', go);
});
{ // drag / swipe sideways
  let x0 = null;
  el.straps.style.touchAction = 'pan-y';
  el.straps.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    x0 = e.clientX; el.straps.classList.add('is-drag');
  });
  addEventListener('pointermove', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > Math.min(90, W * 0.08)) {
      const cur = strap.manual ?? strap.scrollIdx;
      const nx = mod(cur + (dx < 0 ? 1 : -1), 4);
      strap.manual = nx; pickStrap(nx); strapLabel(nx); x0 = e.clientX;
    }
  });
  const up = () => { x0 = null; el.straps.classList.remove('is-drag'); };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

// pre-order toast
const toast = $('.toast');
let toastT;
$$('[data-preorder]').forEach((b) => b.addEventListener('click', () => {
  toast.textContent = 'Reserved · AUREN 39 · CHF 4,800 — a concept, nothing charged';
  toast.classList.add('is-on');
  clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('is-on'), 2800);
}));

// ---------------------------------------------------------------- scroll
const lenis = window.Lenis && !reduce ? new window.Lenis({ lerp: 0.085, wheelMultiplier: 0.9, touchMultiplier: 1.4 }) : null;
$('.mark').addEventListener('click', (e) => { e.preventDefault(); lenis ? lenis.scrollTo(0, { duration: 2.2 }) : scrollTo(0, 0); });
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
scrollTo(0, 0);

video.src = phone() ? media.loop.srcM : media.loop.src;
let videoPlaying = false;
const t0 = performance.now();
const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { ptr.x = e.clientX / W * 2 - 1; ptr.y = e.clientY / H * 2 - 1; } });
const loaded = Date.now();

// ---------------------------------------------------------------- frame
function frame(now) {
  lenis?.raf(now);
  const s = scrollY / H;
  const g = geo();
  const it = reduce ? 1e5 : now - t0; // intro clock, ms
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);

  // intro: lines draw, the dial fills in, hands sweep to the real time
  const linesK = clamp((it - 0) / 1500);
  const fillA = smooth(clamp((it - 850) / 750));
  const linesA = 1 - smooth(clamp((it - 1350) / 650));
  const sweep = easeOut(clamp((it - 1150) / 1150));
  const textIn = smooth(clamp((it - 1750) / 700));

  const live = liveAngles();
  el.ytClock.textContent = fmt.format(new Date());

  let mode;
  if (s < T.hand[1]) mode = 'still';
  else if (s < T.dive[0]) mode = 'explode';
  else if (s < T.pull[0]) mode = 'dive';
  else if (s < T.toWrist[1]) mode = 'strap';
  else mode = 'wrist';

  // ---- still + live hands, then the handover to the clip's first frame
  let labelsVis = 0, exT = 0, exRect = null;
  if (mode === 'still') {
    const z = easeIO(seg(s, T.set));
    const k = lerp(g.kHero, g.kAlign, z);
    ptr.sx += (ptr.x - ptr.sx) * 0.08; ptr.sy += (ptr.y - ptr.sy) * 0.08;
    const drift = (1 - z) * Math.min(W, H) * 0.012;
    const cx = lerp(g.heroC.x, g.alignC.x, z) + ptr.sx * drift, cy = lerp(g.heroC.y, g.alignC.y, z) + ptr.sy * drift;
    drawStill('watch-dial-nohands', cx, cy, k, fillA);
    // hands: live time -> 10:10 like setting a real watch (minute hand turns 12x the hour hand)
    const gl = easeIO(seg(s, [T.set[0] + 0.05, T.set[1] - 0.06]));
    const dh = mod(H1010.hour - live.hour, 360);
    const dm = mod(H1010.minute - live.minute, 360) + 360 * Math.floor(dh / 30);
    const ds = mod(H1010.second - live.second, 360);
    let ang = { hour: live.hour + dh * gl, minute: live.minute + dm * gl, second: live.second + ds * gl };
    if (sweep < 1) ang = { hour: lerp(-360, ang.hour, sweep), minute: lerp(-720, ang.minute, sweep), second: lerp(-360, ang.second, sweep) };
    drawHands(cx, cy, dialS.r * k, ang, smooth(clamp((it - 1100) / 300)));
    // line art sits on the still
    if (linesA > 0.001) {
      const sk = k;
      Object.assign(svgLines.style, { display: 'block', left: `${cx - dialS.x * sk}px`, top: `${cy - dialS.y * sk}px`,
        width: `${1024 * sk}px`, height: `${1024 * sk}px`, opacity: linesA.toFixed(3) });
      const n = linePaths.length;
      linePaths.forEach((p, i) => { p.style.strokeDashoffset = (1 - smooth(clamp(linesK * 1.6 - (i / n) * 0.6))).toFixed(4); });
    } else svgLines.style.display = 'none';
    // handover: the clip's own first frame dissolves in exactly on top
    const hv = seg(s, T.hand);
    if (hv > 0) { ctx.globalAlpha = smooth(hv); drawSeq(explode, 0, g.clipRect(g.kClip)); ctx.globalAlpha = 1; }
  } else svgLines.style.display = 'none';

  if (mode === 'explode') {
    let t;
    if (s < T.explode[1]) t = pmap(media.explode.map, seg(s, T.explode));
    else if (s < T.rebuild[0]) t = C.duration;
    else t = pmap(media.explode.map, 1 - seg(s, T.rebuild));
    exT = t; exRect = g.clipRect(g.kClip);
    drawSeq(explode, frameAt(t), exRect);
    labelsVis = 1;
  }

  if (mode === 'dive') {
    const p = seg(s, T.dive);
    const t = pmap(media.dive.map, p);
    const k = lerp(g.kClip, g.kCover, smooth(clamp(t / C.duration * 1.6)));
    const r = g.clipRect(k);
    if (seg(s, T.loopIn) < 1 || !videoPlaying) drawSeq(dive, frameAt(t), r);
    // loop video: placed where the dive's last frame is (offset detected in prepare-media.py)
    const off = media.loop.fromDive;
    const e = seg(s, T.beat);
    const sc = lerp(1 / off.scale, 1, e);
    video.style.transformOrigin = '50% 50%';
    video.style.transform = `scale(${sc}) translate(${-off.dx * r.w * (1 - e)}px, ${-off.dy * r.h * (1 - e)}px)`;
    video.style.clipPath = 'none';
    video.style.opacity = smooth(seg(s, T.loopIn)).toFixed(3);
  }

  // ---- pull out of the movement into the strap picker, then straps, then the wrist
  if (mode === 'strap' || mode === 'wrist') {
    const k = g.kHero;
    const cx = g.heroC.x, cy = phone() ? H * 0.5 : g.heroC.y;
    const sIdx = Math.min(3, Math.floor(seg(s, T.straps) * 4));
    if (sIdx !== strap.scrollIdx) { strap.scrollIdx = sIdx; strap.manual = null; }
    const want = strap.manual ?? sIdx;
    pickStrap(want); strapLabel(want);
    strap.mix = strap.mix < 1 ? clamp((now - strap.t0) / 170) : 1;
    if (strap.mix >= 1) strap.shown = strap.next;
    const toW = smooth(seg(s, T.toWrist));
    const sa = 1 - smooth(clamp(toW * 2));          // strap fades out in the first half
    const wa = smooth(clamp(toW * 2 - 1));           // wrist fades in in the second: a fade through green
    const dr = (key, a) => drawStill(key, cx, cy, k * (1 + toW * 0.06), a);
    dr(STRAPS[strap.shown].key, sa);
    if (strap.mix < 1) dr(STRAPS[strap.next].key, sa * smooth(strap.mix));
    // wrist
    if (wa > 0 && stills.wrist) {
      const ph = phone();
      const size = ph ? Math.min(W * 1.2, H * 0.66) : Math.min(H * 1.02, W * 0.62);
      const wx = ph ? W / 2 : W * 0.68, wy = ph ? H * 0.38 : H / 2;
      const sz = size * lerp(1.08, 1, toW);
      ctx.globalAlpha = wa;
      ctx.drawImage(stills.wrist, wx - sz / 2, wy - sz / 2, sz, sz);
      ctx.globalAlpha = 1;
    }
    // the macro shrinks into the dial it came from
    const e = seg(s, T.pull);
    if (e < 1 && videoPlaying) {
      const rDial = (A['watch-front'].r) * k;
      const q = rDial / (0.5 * Math.min(W, H) * 0.95);
      const e1 = easeIO(clamp(e / 0.45)), e2 = easeIO(clamp((e - 0.4) / 0.6));
      const sc = lerp(1, q, e2);
      const rl = lerp(Math.hypot(W, H) / 2, 0.5 * Math.min(W, H) * 0.95, e1);
      video.style.transformOrigin = `${cx}px ${cy}px`;
      video.style.transform = `scale(${sc})`;
      video.style.clipPath = `circle(${rl}px at ${cx}px ${cy}px)`;
      video.style.opacity = (1 - smooth(clamp((e - 0.72) / 0.28))).toFixed(3);
    } else video.style.opacity = '0';
  }
  if (mode === 'still' || mode === 'explode') video.style.opacity = '0';

  // video only plays when it can be seen
  const wantVideo = s > T.dive[0] + 1 && s < T.pull[1] + 0.2;
  if (wantVideo && !videoPlaying) { videoPlaying = true; video.play().catch(() => { videoPlaying = false; }); }
  if (!wantVideo && videoPlaying) { videoPlaying = false; video.pause(); }

  drawLabels(exT, exRect || { x: 0, y: 0, w: W, h: H }, labelsVis);

  // ---- type
  const heroA = textIn * (1 - seg(s, T.heroOut));
  el.wit.style.opacity = heroA.toFixed(3);
  el.wit.style.transform = `translateY(${(-seg(s, T.heroOut) * 30).toFixed(1)}px)`;
  $$('.wit > span > span').forEach((sp, i) => { sp.style.transform = `translateY(${((1 - smooth(clamp(textIn * 1.4 - i * 0.12))) * 100).toFixed(1)}%)`; });
  el.yt.style.opacity = heroA.toFixed(3);
  el.hint.style.opacity = heroA.toFixed(3);
  el.model.style.opacity = heroA.toFixed(3);
  const cap = (node, a, b, c, d) => {
    const v = win(s, a, b, c, d);
    node.style.opacity = v.toFixed(3);
    node.style.transform = `translateY(${((1 - v) * 14).toFixed(1)}px)`;
  };
  cap(el.capSet, 0.5, 0.7, 1.0, 1.16);
  cap(el.capParts, 3.2, 3.45, 3.95, 4.15);
  cap(el.capBack, 5.05, 5.3, 5.62, 5.78);
  cap(el.capDive, 5.95, 6.2, 7.2, 7.5);

  const bv = win(s, T.beat[0] - 0.05, T.beat[0] + 0.2, T.beat[1] - 0.15, T.beat[1] + 0.05);
  el.beat.style.opacity = bv.toFixed(3);
  el.shade.style.opacity = bv.toFixed(3);
  setBeat(28800 * easeOut(seg(s, [T.beat[0], T.beat[0] + 0.95])));
  el.beatCount.textContent = Math.floor((Date.now() - loaded) / 125).toLocaleString('en-US');

  const sv = win(s, T.straps[0] - 0.15, T.straps[0] + 0.05, T.toWrist[0], T.toWrist[0] + 0.2);
  el.straps.style.opacity = sv.toFixed(3);
  el.straps.classList.toggle('is-on', sv > 0.5);

  const wv = seg(s, [T.toWrist[1] - 0.1, T.toWrist[1] + 0.15]);
  el.wrist.style.opacity = wv.toFixed(3);
  el.wrist.classList.toggle('is-on', wv > 0.5);
  const mk = seg(s, T.wrist);
  markL.forEach((l, i) => {
    const v = smooth(clamp(mk * 2.2 - i * 0.22));
    l.style.opacity = v.toFixed(3); l.style.transform = `translateY(${((1 - v) * 0.35).toFixed(3)}em)`;
  });
  $('.wrist-city').style.opacity = smooth(clamp(mk * 2 - 0.9)).toFixed(3);
  $('.wrist-buy').style.opacity = smooth(clamp(mk * 2 - 1)).toFixed(3);
  el.foot.style.opacity = seg(s, T.foot).toFixed(3);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__auren = { T, media, lenis, liveAngles };
