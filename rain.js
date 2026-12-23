/* Rain engine (WebGL2, written for this site).
 *  - #rainBg   : fixed full-page canvas, slanted rain streaks in depth layers + fog + lightning.
 *  - #heroGL   : the hero, a photo seen through a wet window: beading drops, drops that slide down and
 *                leave clear trails, fogged glass between them, refraction, specular light and lightning.
 * Both share one lightning clock and push its strength to CSS as --flash.
 */
(() => {
  const reduce = false; // motion portfolio: always full motion (Windows 'animation effects off' would otherwise kill it)
  const root = document.documentElement;

  // ---------- lightning: irregular double flashes every ~7-15 s ----------
  function hash(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
  function flashAt(t) {
    let v = 0;
    for (let k = Math.floor(t / 11) - 1; k <= Math.floor(t / 11); k++) {
      const t0 = k * 11 + hash(k) * 6, d = t - t0;
      if (d < 0 || d > 1.2 || hash(k + .5) < .25) continue;   // some windows have no strike
      v = Math.max(v, Math.exp(-d * 14) * 1.0, d > .18 ? Math.exp(-(d - .18) * 9) * .7 : 0);
    }
    return v;
  }

  const VERT = `#version 300 es
  in vec2 p; out vec2 vUv;
  void main(){ vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

  const COMMON = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 o;
  uniform vec2 uRes; uniform float uTime; uniform float uFlash;
  float h21(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
  vec3 h31(float p){ vec3 q = fract(vec3(p) * vec3(.1031, .1130, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
  `;

  // ---------- page background: rain streaks ----------
  const BG = COMMON + `
  float layer(vec2 px, float scale, float speed, float seed, float thick){
    vec2 uv = px / uRes.y;
    uv.x += uv.y * .18;                             // wind slant
    vec2 g = vec2(uv.x * scale, uv.y * scale * .06 + uTime * speed);
    float col = floor(g.x);
    g.y += h21(vec2(col, seed)) * 17.;
    vec2 id = vec2(col, floor(g.y));
    vec2 f = fract(g);
    float r = h21(id + seed);
    if (r < .72) return 0.;                        // sparse streaks
    float x = abs(f.x - .5 - (r - .86) * 1.8);
    float line = smoothstep(thick, 0., x);
    float tail = smoothstep(0., .55, f.y) * smoothstep(1., .9, f.y);
    return line * tail * (r - .72) * 3.6;
  }
  void main(){
    vec2 px = vUv * uRes;
    float t = uTime;
    float r = layer(px, 70., 1.9, 1., .05) * .35
            + layer(px, 38., 2.6, 7., .045) * .55
            + layer(px, 18., 3.6, 13., .04) * .8;
    // fog: darker on top, a little smoky light low, and a faint red glow far away
    float y = vUv.y;
    vec3 base = mix(vec3(.028, .028, .03), vec3(.012), y);
    base += vec3(.16, .015, .02) * smoothstep(.7, 0., length((vUv - vec2(.8, .05)) * vec2(1., 1.6))) * .35;
    vec3 rainC = vec3(.78, .8, .84);
    vec3 c = base + rainC * r * (.11 + uFlash * .5);
    c += vec3(.55, .6, .7) * uFlash * .09 * (1. - y * .6);   // sky flash
    o = vec4(c, 1.);
  }`;

  // ---------- hero: wet window over the photo ----------
  const HERO = COMMON + `
  uniform sampler2D uImg; uniform vec4 uRect; uniform float uDim;
  uniform vec3 uWipe[40];   // pointer trail: x, y (px), age (s)
  float wipe(vec2 px){
    float m = 0.;
    for (int i = 0; i < 40; i++) {
      vec3 w = uWipe[i];
      if (w.z > 5.) continue;
      float r = uRes.y * .07;
      float d = length(px - w.xy);
      m = max(m, smoothstep(r, r * .35, d) * smoothstep(5., 1.2, w.z));   // fog grows back
    }
    return m;
  }
  // beading drops that slowly appear and evaporate
  float beads(vec2 uv, float t){
    uv *= 24.;
    vec2 id = floor(uv), gv = fract(uv) - .5;
    vec3 n = h31(id.x * 71.3 + id.y * 1931.7);
    vec2 c = (n.xy - .5) * .62;
    float life = fract(t * .04 + n.z);
    float fade = smoothstep(0., .1, life) * smoothstep(1., .7, life);
    float rad = mix(.07, .24, n.z * n.z);
    float s = clamp(1. - length(gv - c) / rad, 0., 1.);
    return sqrt(s) * fade * step(.55, n.y);
  }
  // drops sliding down: one per column, with a trail of small beads behind
  // returns x = drop height, y = clear trail
  vec2 sliders(vec2 uv, float t, float cols, float seed){
    float aspect = uRes.x / uRes.y;
    vec2 g = vec2(uv.x * cols, uv.y);
    float col = floor(g.x);
    vec3 n = h31(col * 13.7 + seed);
    float speed = mix(.06, .16, n.x);
    float y = 1.15 - fract(t * speed + n.y) * 1.4;          // falls from top to bottom
    // stick-slip motion
    y += sin(t * (2. + n.z * 3.) + col) * .006;
    float cx = .5 + (n.z - .5) * .5 + sin(uv.y * 9. + n.x * 6.) * .06;
    vec2 d = vec2((fract(g.x) - cx) / cols * aspect, uv.y - y);
    float size = mix(.010, .018, n.x);
    float drop = clamp(1. - length(d * vec2(1., .75)) / size, 0., 1.);
    // trail above the drop
    float above = smoothstep(0., .02, d.y) * smoothstep(.45, .0, d.y);
    float trail = smoothstep(size * 1.1, size * .35, abs(d.x)) * above;
    float by = fract(uv.y * 38. + n.y * 5.) - .5;
    vec2 bd = vec2(d.x, by / 38.);
    float bead = clamp(1. - length(bd) / (size * .42 * (1. - d.y * 1.6)), 0., 1.) * above * step(.0, d.y);
    return vec2(max(sqrt(drop), sqrt(bead) * .9) , trail);
  }
  float height(vec2 uv, float t, out float clearM){
    vec2 a = sliders(uv, t, 9., 1.);
    vec2 b = sliders(uv + vec2(.031, 0.), t * 1.07, 6., 7.);
    clearM = max(a.y, b.y);
    float bd = beads(uv * vec2(uRes.x / uRes.y, 1.), t) * (1. - clearM);
    return max(max(a.x, b.x), bd);
  }
  vec3 photo(vec2 px, float lod, vec2 off){
    vec2 iu = (px - uRect.xy) / uRect.zw + off;
    if (iu.x < 0. || iu.x > 1. || iu.y < 0. || iu.y > 1.) return vec3(0.);
    vec3 c = textureLod(uImg, vec2(iu.x, 1. - iu.y), lod).rgb;
    float g = dot(c, vec3(.299, .587, .114));
    g = pow(g, 1.15) * 1.25;                                   // punchy black & white
    float fade = smoothstep(0., .38, iu.x) * smoothstep(0., .22, iu.y) * smoothstep(1., .9, iu.y);
    return vec3(g) * fade;
  }
  void main(){
    vec2 px = vUv * uRes;
    float t = uTime;
    float clearM;
    vec2 e = vec2(1.5 / uRes.y, 0.);
    float h = height(vUv, t, clearM);
    float c2; float hx = height(vUv + e.xy, t, c2); float hy = height(vUv + e.yx, t, c2);
    vec2 nrm = vec2(hx - h, hy - h);
    float wet = smoothstep(.0, .12, h);

    // fogged glass: soft disc blur of the photo
    vec3 fogged = photo(px, 2.1, vec2(0.)) * .2;
    float R = uRes.y * .007;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * .7854 + .4;
      fogged += photo(px + vec2(cos(a), sin(a)) * R, 2.1, vec2(0.)) * .1;
    }
    fogged = fogged * .8 + .012;                              // misty glass
    clearM = max(clearM * .9, wipe(px));
    vec3 clearC = photo(px, .4, -nrm * .07);                 // refraction through the drop
    vec3 col = mix(fogged, photo(px, .8, vec2(0.)) * 1.05, clearM);
    col = mix(col, clearC * 1.12 + .025, wet);

    // light on the glass: specular on drop edges + a lightning rim
    float spec = clamp(dot(normalize(vec3(nrm * 40., 1.)), normalize(vec3(-.5, .7, .6))), 0., 1.);
    spec = pow(spec, 10.) * wet;
    col += vec3(.9, .92, 1.) * spec * (.5 + uFlash * 1.2);
    float rim = smoothstep(.05, .25, h) * smoothstep(.55, .25, h);  // thin bright edge around each drop
    col += vec3(.07, .075, .08) * rim;
    // lightning washes the room
    col += vec3(.75, .8, .9) * uFlash * (.18 + photo(px, 3., vec2(0.)).r * .6);
    // faint red neon from the bottom right
    col += vec3(.35, .02, .04) * smoothstep(.9, 0., length((vUv - vec2(1., 0.)) * vec2(1.2, 1.8))) * .25;
    // vignette + dim for text legibility on the left
    float vig = smoothstep(1.25, .35, length((vUv - vec2(.6, .5)) * vec2(1., 1.2)));
    col *= mix(.55, 1., vig) * uDim;
    o = vec4(col, 1.);
  }`;

  function program(gl, fs) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(p);
    const u = {}; ['uRes', 'uTime', 'uFlash', 'uImg', 'uRect', 'uDim', 'uWipe'].forEach(n => u[n] = gl.getUniformLocation(p, n));
    return u;
  }

  function surface(canvas, fs, dprMax, onSize) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    let u;
    try { u = program(gl, fs); } catch (e) { console.warn('rain shader:', e.message); return null; }
    const s = { gl, u, canvas, visible: true, w: 0, h: 0 };
    s.resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, dprMax);
      const r = canvas.getBoundingClientRect();
      const w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
      if (w === s.w && h === s.h) return;
      s.w = canvas.width = w; s.h = canvas.height = h;
      gl.viewport(0, 0, w, h); gl.uniform2f(u.uRes, w, h);
      onSize && onSize(s);
    };
    new ResizeObserver(s.resize).observe(canvas);
    s.resize();
    return s;
  }

  const surfaces = [];
  const bgCanvas = document.getElementById('rainBg');
  if (bgCanvas) { const s = surface(bgCanvas, BG, 1, null); if (s) { surfaces.push(s); root.classList.add('rain-on'); } }

  const heroCanvas = document.getElementById('heroGL');
  if (heroCanvas) {
    const img = new Image();
    img.src = heroCanvas.dataset.photo;
    img.decode().then(() => {
      const s = surface(heroCanvas, HERO, 1.5, s => {
        // photo rectangle in canvas pixels (y up): right side on desktop, centred on phones
        const W = s.w, H = s.h, ar = img.naturalWidth / img.naturalHeight;
        const mobile = W / H < .9;
        const ph = H * (mobile ? .92 : 1.04), pw = ph * ar;
        const x = mobile ? (W - pw) / 2 : W - pw * .96;
        s.gl.uniform4f(s.u.uRect, x, mobile ? 0 : -H * .02, pw, ph);
        s.gl.uniform1f(s.u.uDim, mobile ? .55 : 1);
      });
      if (!s) return;
      const { gl } = s;
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(s.u.uImg, 0);
      s.resize(); s.w = 0; s.resize();
      new IntersectionObserver(([e]) => { s.visible = e.isIntersecting; }).observe(heroCanvas);
      // pointer wipes the fog: ring buffer of recent positions
      const N = 40, trail = new Float32Array(N * 3); let head = 0, lastAdd = 0;
      for (let i = 0; i < N; i++) trail[i * 3 + 2] = 99;
      const born = new Float32Array(N).fill(-99);
      heroCanvas.parentElement.addEventListener('pointermove', e => {
        const now = performance.now() / 1000;
        if (now - lastAdd < .03) return;
        lastAdd = now;
        const r = heroCanvas.getBoundingClientRect(), k = s.w / r.width;
        trail[head * 3] = (e.clientX - r.left) * k;
        trail[head * 3 + 1] = (r.bottom - e.clientY) * k;
        born[head] = now; head = (head + 1) % N;
      });
      s.before = () => {
        const now = performance.now() / 1000;
        for (let i = 0; i < N; i++) trail[i * 3 + 2] = now - born[i];
        gl.uniform3fv(s.u.uWipe, trail);
      };
      surfaces.push(s);
      heroCanvas.classList.add('ready');
    }).catch(() => {});
  }

  // reduced motion: rain keeps falling (it is the atmosphere of the page) but slower, and never flashes
  const t0 = performance.now(), pace = reduce ? .45 : 1;
  let lastFlash = -1, strikeAt = -1;
  // the intro's lightning cut calls this so the window flashes on the exact frame of the strike
  window.RainFX = { strike() { strikeAt = performance.now(); } };
  function draw(now) {
    const t = (now - t0) / 1000 * pace + 3;
    let f = reduce ? 0 : flashAt(t);
    if (strikeAt > 0) {
      const d = (now - strikeAt) / 1000;
      if (d < 1.6) f = Math.max(f, Math.exp(-d * 8) * 1.15, d > .17 ? Math.exp(-(d - .17) * 6) * .75 : 0);
    }
    for (const s of surfaces) {
      if (!s.visible) continue;
      s.before && s.before();
      s.gl.uniform1f(s.u.uTime, t);
      s.gl.uniform1f(s.u.uFlash, f);
      s.gl.drawArrays(s.gl.TRIANGLES, 0, 3);
    }
    if (Math.abs(f - lastFlash) > .01) { root.style.setProperty('--flash', f.toFixed(3)); lastFlash = f; }
  }
  function loop(now) { if (!document.hidden) draw(now); requestAnimationFrame(loop); }
  requestAnimationFrame(loop);
})();
