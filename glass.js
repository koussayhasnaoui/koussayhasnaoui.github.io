/* Liquid glass engine v3.
 * Every [data-liquid] element gets a real refraction filter (Chromium):
 *  - depth:   a domed lens (magnifies the middle) + a strong bend in the bezel along the edge
 *  - RGB split: R / G / B are displaced by different amounts AND offset along the pointer angle
 *  - energy:  hovering / pressing pumps depth + split up with a spring, then it relaxes
 * Other browsers fall back to frosted glass (pure CSS). Every .glass also gets a pointer-tracked
 * specular highlight (--mx / --my) and an iridescent rim while hovered.
 *   data-refract = base strength (px)   data-depth = dome amount 0..1   data-bezel = edge width (px)
 */
(() => {
  const chromium = !!(navigator.userAgentData && navigator.userAgentData.brands.some(b => /Chromium/.test(b.brand)));
  const reduce = false; // motion portfolio: always full motion (Windows 'animation effects off' would otherwise kill it)
  document.documentElement.classList.toggle('liquid', chromium);

  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
  svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
  svg.setAttribute('aria-hidden', 'true');
  document.body.appendChild(svg);

  let n = 0;
  const maps = new Map();

  // displacement map of a convex glass slab: dome over the whole face + hard bend in the bezel
  function makeMap(w, h, r, bezel, depth) {
    const s = Math.min(1, 200 / Math.max(w, h));           // build small, the filter scales it up
    const cw = Math.max(8, Math.round(w * s)), ch = Math.max(8, Math.round(h * s));
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const g = c.getContext('2d'), img = g.createImageData(cw, ch), d = img.data;
    const R = Math.min(r * s, cw / 2, ch / 2), B = Math.max(2, bezel * s);
    const hx = cw / 2, hy = ch / 2;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const px = x + .5, py = y + .5;
      const qx = Math.abs(px - hx) - (hx - R), qy = Math.abs(py - hy) - (hy - R);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
      const dist = R - (Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0));   // inside distance to edge
      let nx = 0, ny = 0;
      if (qx > 0 && qy > 0) { const l = Math.hypot(ox, oy) || 1; nx = ox / l; ny = oy / l; }
      else if (qx > qy) nx = 1; else ny = 1;
      nx *= Math.sign(px - hx); ny *= Math.sign(py - hy);
      let m = 0;
      if (dist < B) { const t = 1 - Math.max(0, dist) / B; m = t * t * (3 - 2 * t); }
      // dome: pull samples toward the centre (= magnify), fading out where the bezel takes over
      const ux = (px - hx) / hx, uy = (py - hy) / hy;
      const dome = depth * (1 - m) * .45;
      const dx = Math.max(-1, Math.min(1, nx * m + ux * dome));
      const dy = Math.max(-1, Math.min(1, ny * m + uy * dome));
      const i = (y * cw + x) * 4;
      d[i] = 128 - dx * 127; d[i + 1] = 128 - dy * 127; d[i + 2] = 128; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL();
  }

  const CH = [
    '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
    '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
    '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'];

  function filterFor(el) {
    const w = el.offsetWidth, h = el.offsetHeight;         // layout size: ignores hover/scale transforms
    if (w < 4 || h < 4) return;
    const cs = getComputedStyle(el);
    const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, w / 2, h / 2);
    const small = Math.max(w, h) < 260;
    const bezel = +(el.dataset.bezel || Math.min(30, Math.min(w, h) * .34));
    const depth = +(el.dataset.depth || (small ? .7 : .25));
    const scale = +(el.dataset.refract || 46);
    const key = `${w}x${h}x${rad}x${bezel}x${depth}`;
    if (el._lgKey === key) return;
    el._lgKey = key;
    let id = el._lgId;
    if (!id) { id = el._lgId = 'lg' + (++n); }
    let f = svg.querySelector('#' + id);
    if (!f) { f = document.createElementNS(NS, 'filter'); f.id = id; svg.appendChild(f); }
    f.setAttribute('x', '0'); f.setAttribute('y', '0'); f.setAttribute('width', w); f.setAttribute('height', h);
    f.setAttribute('filterUnits', 'userSpaceOnUse'); f.setAttribute('color-interpolation-filters', 'sRGB');
    let url = maps.get(key);
    if (!url) { url = makeMap(w, h, rad, bezel, depth); maps.set(key, url); }
    // R / G / B: own displacement strength + own offset along the light angle = chromatic split
    f.innerHTML = `<feImage href="${url}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>` +
      ['r', 'g', 'b'].map((c, k) => `
      <feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" result="d${c}"/>
      <feOffset in="d${c}" result="o${c}"/>
      <feColorMatrix in="o${c}" type="matrix" values="${CH[k]}" result="${c}"/>`).join('') + `
      <feBlend in="r" in2="g" mode="screen" result="rg"/>
      <feBlend in="rg" in2="b" mode="screen"/>`;
    el._lg = { d: [...f.querySelectorAll('feDisplacementMap')], o: [...f.querySelectorAll('feOffset')], scale };
    el._lgE = el._lgE || 0; el._lgA = el._lgA ?? -Math.PI / 4;
    apply(el);
    el.style.setProperty('--lg', `url(#${id})`);
  }

  // push the live parameters (energy e, light angle a) into the filter nodes
  function apply(el) {
    const L = el._lg; if (!L) return;
    const e = el._lgE, S = L.scale * (1 + e * .55);
    const split = .1 + e * .22;                               // RGB split grows with energy
    L.d[0].setAttribute('scale', (S * (1 - split * .5)).toFixed(1));
    L.d[1].setAttribute('scale', S.toFixed(1));
    L.d[2].setAttribute('scale', (S * (1 + split)).toFixed(1));
    const off = .6 + e * 2.2, cx = Math.cos(el._lgA) * off, cy = Math.sin(el._lgA) * off;
    L.o[0].setAttribute('dx', cx.toFixed(2)); L.o[0].setAttribute('dy', cy.toFixed(2));
    L.o[1].setAttribute('dx', 0); L.o[1].setAttribute('dy', 0);
    L.o[2].setAttribute('dx', (-cx).toFixed(2)); L.o[2].setAttribute('dy', (-cy).toFixed(2));
  }

  // energy springs: hover -> 1, press -> 1.7, rest -> 0
  const live = new Set();
  let raf = 0;
  function tick() {
    raf = 0;
    live.forEach(el => {
      const v = (el._lgV || 0) + ((el._lgT || 0) - el._lgE) * .16;
      el._lgV = v * .72; el._lgE += el._lgV;
      el.style.setProperty('--e', Math.max(0, el._lgE).toFixed(3));
      apply(el);
      if (Math.abs(el._lgT - el._lgE) < .004 && Math.abs(el._lgV) < .004) { el._lgE = el._lgT; apply(el); live.delete(el); }
    });
    if (live.size) raf = requestAnimationFrame(tick);
  }
  function pump(el, target) {
    if (!el || reduce) return;
    el._lgT = target; live.add(el);
    if (!raf) raf = requestAnimationFrame(tick);
  }
  window.LiquidGlass = { pump };

  // rebuild a slab's map once its size settles (not on every frame of a morph)
  const ro = new ResizeObserver(es => es.forEach(e => {
    const el = e.target;
    clearTimeout(el._lgTo);
    el._lgTo = setTimeout(() => filterFor(el), 90);
  }));
  function scan(root = document) {
    if (!chromium) return;
    root.querySelectorAll('[data-liquid]').forEach(el => { if (!el._lgObs) { el._lgObs = 1; ro.observe(el); filterFor(el); } });
  }
  Object.assign(window.LiquidGlass, { scan, refresh: el => { el._lgKey = ''; filterFor(el); } });
  scan();

  // interactive slabs react: hover pumps them, press squeezes harder
  const INTERACTIVE = 'button[data-liquid],a[data-liquid],.orb[data-liquid],.play[data-liquid]';
  const hostOf = t => t && t.closest && (t.closest(INTERACTIVE) || (t.closest('.card') && t.closest('.card').querySelector('.play[data-liquid]')));
  let hovered = null;
  addEventListener('pointerover', e => {
    const h = hostOf(e.target);
    if (h === hovered) return;
    if (hovered) pump(hovered, 0);
    hovered = h; if (h) pump(h, 1);
  }, { passive: true });
  addEventListener('pointerdown', e => { const h = hostOf(e.target); if (h) pump(h, 1.7); }, { passive: true });
  addEventListener('pointerup', () => { if (hovered) pump(hovered, 1); }, { passive: true });

  // specular highlight + light angle follow the pointer
  if (!reduce) {
    let r2 = 0, ev = null;
    addEventListener('pointermove', e => {
      ev = e;
      if (r2) return;
      r2 = requestAnimationFrame(() => {
        r2 = 0;
        const t = ev.target.closest && ev.target.closest('.glass');
        if (!t) return;
        const r = t.getBoundingClientRect();
        t.style.setProperty('--mx', ((ev.clientX - r.left) / r.width * 100).toFixed(1) + '%');
        t.style.setProperty('--my', ((ev.clientY - r.top) / r.height * 100).toFixed(1) + '%');
        if (t._lg) {
          t._lgA = Math.atan2(ev.clientY - (r.top + r.height / 2), ev.clientX - (r.left + r.width / 2));
          if (!live.has(t)) apply(t);
        }
      });
    }, { passive: true });
  }
})();
