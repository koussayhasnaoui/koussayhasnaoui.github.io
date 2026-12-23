/* Small interactive demos. They illustrate the tools; none of them runs the real tool. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  // Same choice as the motion portfolio: always full motion, even when Windows animation effects are off.

  /* Visual Lab: pull the poster apart */
  const lab = $('#lab'), split = $('#split');
  const setSplit = v => { split.value = v; lab.style.setProperty('--k', v / 100); };
  let touched = false;
  split.addEventListener('input', () => { touched = true; setSplit(split.value); });
  new IntersectionObserver(([e], io) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    const t0 = performance.now();
    const step = t => {
      if (touched) return;
      const k = Math.min(1, Math.max(0, (t - t0 - 500) / 1600));
      setSplit(80 * (1 - Math.pow(1 - k, 4)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, { threshold: .5 }).observe(lab);

  /* AI Asset Processor: before / after */
  function bottle(g, w, h) {
    const s = h / 720, x = w / 2;
    const box = (cx, y, bw, bh, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(cx - bw / 2 * s, y * s, bw * s, bh * s, r * s); g.fill(); };
    const body = g.createLinearGradient(x - 110 * s, 0, x + 110 * s, 0);
    [[0, '#a89f92'], [.22, '#fffdf8'], [.55, '#e4ded3'], [1, '#8b8377']].forEach(c => body.addColorStop(...c));
    const cap = g.createLinearGradient(x - 56 * s, 0, x + 56 * s, 0);
    [[0, '#0b0b0d'], [.3, '#4a4a52'], [1, '#0b0b0d']].forEach(c => cap.addColorStop(...c));
    box(x, 90, 112, 100, 16, cap);
    box(x, 178, 220, 460, 46, body);
    box(x, 320, 220, 190, 0, '#8f0b1c');
    g.fillStyle = '#ebe7df'; g.textAlign = 'center';
    g.font = `900 ${58 * s}px Outfit, sans-serif`; g.fillText('NUIT', x, 408 * s);
    g.font = `500 ${22 * s}px Outfit, sans-serif`; g.fillText('repair serum', x, 446 * s);
    g.fillText('30 ml', x, 482 * s);
  }
  function drawCompare() {
    const after = $('#cAfter'), a = after.getContext('2d'), W = after.width, H = after.height, c = 40;
    for (let y = 0; y < H; y += c) for (let x = 0; x < W; x += c) { a.fillStyle = (x + y) / c % 2 ? '#1b1b1d' : '#262629'; a.fillRect(x, y, c, c); }
    bottle(a, W, H);
    const tiny = document.createElement('canvas'); tiny.width = 96; tiny.height = 72;
    const t = tiny.getContext('2d'), wall = t.createLinearGradient(0, 0, 96, 72);
    wall.addColorStop(0, '#9c9a94'); wall.addColorStop(1, '#5d5a54');
    t.fillStyle = wall; t.fillRect(0, 0, 96, 72);
    t.fillStyle = '#4b4036'; t.fillRect(0, 60, 96, 12);
    t.fillStyle = 'rgba(0,0,0,.35)'; t.beginPath(); t.ellipse(54, 63, 18, 3, 0, 0, 7); t.fill();
    bottle(t, 96, 72);
    const b = $('#cBefore').getContext('2d'); b.imageSmoothingEnabled = true; b.drawImage(tiny, 0, 0, W, H);
  }
  drawCompare();
  document.fonts.load('900 40px Outfit').then(drawCompare).catch(() => {});
  $('#wipe').addEventListener('input', e => $('#compare').style.setProperty('--w', e.target.value + '%'));

  /* Color Pulse: four modes over one grid */
  const COLS = 9, ROWS = 5, PAL = [[224, 24, 47], [235, 231, 223], [92, 11, 20], [255, 122, 80], [26, 26, 30]];
  const cells = Array.from({ length: COLS * ROWS }, () => $('#cells').appendChild(document.createElement('i')));
  const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
  const noise = (i, n) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5; return v - Math.floor(v); };
  const modes = {
    cycle(i, t) { const p = t * .8 + (i % COLS + (i / COLS | 0)) * .22, n = Math.floor(p), k = p - n; return mix(PAL[n % 5], PAL[(n + 1) % 5], k * k * (3 - 2 * k)); },
    alternate(i, t) { return (Math.floor(t * 1.4) + i) % 2 ? PAL[0] : PAL[1]; },
    breathe(i, t) { return mix(PAL[2], PAL[0], .5 + .5 * Math.sin(t * 2 - Math.hypot(i % COLS - 4, (i / COLS | 0) - 2) * .6)); },
    flicker(i, t) { const n = noise(i, Math.floor(t * 3.2)); return n > .86 ? PAL[1] : n > .72 ? PAL[0] : PAL[4]; }
  };
  let mode = 'cycle', seen = false;
  const paint = t => cells.forEach((el, i) => { el.style.background = `rgb(${modes[mode](i, t)})`; });
  $$('#modes button').forEach(b => b.addEventListener('click', () => {
    mode = b.dataset.mode; $$('#modes button').forEach(o => o.setAttribute('aria-pressed', o === b)); paint(4);
  }));
  paint(4);
  new IntersectionObserver(([e]) => {
    const start = e.isIntersecting && !seen; seen = e.isIntersecting;
    if (start) requestAnimationFrame(function loop(t) { if (!seen) return; paint(t / 1000); requestAnimationFrame(loop); });
  }).observe($('#cells'));

  /* AE Copilot: propose, approve, undo */
  const PLANS = {
    fade: ['Set 2 opacity and 2 position keyframes', 'Layer 1 “TITLE”, over the first 1.4 seconds'],
    scale: ['Set scale to 140%', 'Layer 1 “TITLE”'],
    spin: ['Add a rotation expression', 'Layer 1 “TITLE”, swinging between -6° and 6°']
  };
  const title = $('#title'), plan = $('#plan'), ok = $('#approve'), undo = $('#undo'), asks = $$('.asks button');
  let ask = null;
  const say = (a, b) => { plan.replaceChildren(Object.assign(document.createElement('b'), { textContent: a }), b); };
  asks.forEach(b => b.addEventListener('click', () => {
    ask = b.dataset.ask; asks.forEach(o => o.setAttribute('aria-pressed', o === b));
    say(...PLANS[ask]); ok.disabled = false;
  }));
  ok.addEventListener('click', () => {
    title.className = ''; void title.offsetWidth; title.className = ask;
    say('Applied', 'One undo takes it all back.'); undo.disabled = false; undo.focus(); ok.disabled = true;
  });
  undo.addEventListener('click', () => {
    title.className = ''; say('Undone', 'The composition is back to how it was.');
    asks.forEach(o => o.setAttribute('aria-pressed', false)); asks[0].focus(); undo.disabled = true; ok.disabled = true;
  });
})();
