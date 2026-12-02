/* Gahn Lane. Motion and 3D, written by hand, no library.
   Everything in this file is decoration. The page reads in full without it,
   it stands still for anyone who asks for reduced motion,
   and it freezes itself on a device that cannot keep up. */
(function () {
  'use strict';
  var d = document, w = window, root = d.documentElement;
  var still = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var DPR = Math.min(2, w.devicePixelRatio || 1);
  var hasIO = 'IntersectionObserver' in w;

  /* 1. Reveal on scroll */
  var rv = [].slice.call(d.querySelectorAll('.reveal'));
  if (still || !hasIO) {
    rv.forEach(function (e) { e.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } });
    }, { rootMargin: '0px 0px -6% 0px' });
    rv.forEach(function (e) { io.observe(e); });
  }

  /* 2. Pointer tilt on the hero card, scroll drift inside picture frames */
  var px = 0, py = 0, tx = 0, ty = 0;
  var hero = d.querySelector('.hero'), card = d.querySelector('.hero-card');
  if (hero && !still) {
    hero.addEventListener('pointermove', function (e) {
      var r = hero.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5;
    }, { passive: true });
    hero.addEventListener('pointerleave', function () { tx = 0; ty = 0; });
  }
  var par = [].slice.call(d.querySelectorAll('[data-parallax]'));
  function ui() {
    px += (tx - px) * 0.06; py += (ty - py) * 0.06;
    if (card) { card.style.setProperty('--rx', (-py * 7).toFixed(2) + 'deg'); card.style.setProperty('--ry', (px * 9).toFixed(2) + 'deg'); }
    var vh = w.innerHeight;
    for (var i = 0; i < par.length; i++) {
      var r = par[i].parentNode.getBoundingClientRect();
      if (r.bottom < -60 || r.top > vh + 60) continue;
      var p = (r.top + r.height / 2 - vh / 2) / vh;
      par[i].style.transform = 'translate3d(0,' + (p * -7).toFixed(2) + '%,0) scale(1.15)';
    }
  }

  /* 3. The globe: a dotted world in WebGL with routes leaving North Texas */
  function Globe(cv) {
    var gl = null;
    try { gl = cv.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' }); } catch (e) { }
    if (!gl) return null;
    var VS = 'attribute vec3 p;attribute float k;uniform vec2 rot;uniform vec2 view;uniform float size;uniform float time;uniform float mode;varying float a;' +
      'void main(){float cy=cos(rot.x),sy=sin(rot.x),cx=cos(rot.y),sx=sin(rot.y);' +
      'vec3 q=vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy);q=vec3(q.x,q.y*cx-q.z*sx,q.y*sx+q.z*cx);' +
      'float ps=1.0/(1.0-q.z*0.2);gl_Position=vec4(q.xy*view*ps,0.0,1.0);' +
      'float f=smoothstep(-0.3,0.3,q.z);' +
      'if(mode<0.5){a=mix(0.12,0.95,f);gl_PointSize=size*ps*(0.75+0.45*f);}' +
      'else if(mode<1.5){float t=fract(k);float h=fract(time*0.11+floor(k)*0.29);float dl=h-t;if(dl<0.0){dl+=1.0;}' +
      'a=(0.16+0.84*exp(-dl*6.0))*mix(0.28,1.0,f);gl_PointSize=size*ps*(0.8+1.6*exp(-dl*16.0));}' +
      'else{float pu=0.5+0.5*sin(time*2.2+k*1.7);a=mix(0.2,1.0,f);gl_PointSize=size*ps*(2.2+1.0*pu);}}';
    var FS = 'precision mediump float;uniform vec3 col;varying float a;' +
      'void main(){float r=length(gl_PointCoord-0.5);if(r>0.5){discard;}float al=a*smoothstep(0.5,0.3,r);gl_FragColor=vec4(col*al,al);}';
    /* Compile without asking for the result, so a slow device is never made to wait for it. */
    var par2 = gl.getExtension('KHR_parallel_shader_compile');
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
    var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(pr, 0, 'p'); gl.bindAttribLocation(pr, 1, 'k'); gl.linkProgram(pr);
    var U = null, dead = false;
    function linked() {
      if (U) return true; if (dead) return false;
      if (par2 && !gl.getProgramParameter(pr, par2.COMPLETION_STATUS_KHR)) return false;
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { dead = true; root.classList.add('no-gl'); return false; }
      gl.useProgram(pr); U = {};
      ['rot', 'view', 'size', 'time', 'mode', 'col'].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
      gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
      return true;
    }

    function xyz(lat, lon) { var a = lat * Math.PI / 180, b = lon * Math.PI / 180, c = Math.cos(a); return [c * Math.sin(b), Math.sin(a), c * Math.cos(b)]; }
    function buf(arr) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return { b: b, n: arr.length / 4 }; }

    var i, ring = [];
    for (i = 0; i < 260; i++) { var an = i / 260 * Math.PI * 2; ring.push(Math.cos(an) * 1.012, Math.sin(an) * 1.012, 0, 0); }
    var home = [33.15, -96.82];                                             /* Frisco, Texas */
    var ends = [[48.5, 4.0], [34.5, 135.0], [3.5, 102.0], [-33.0, 149.0]];  /* Western Europe and Asia Pacific, as regions */
    var arcs = [], marks = [];
    var A = xyz(home[0], home[1]); marks.push(A[0], A[1], A[2], 0);
    ends.forEach(function (e, j) {
      var B = xyz(e[0], e[1]), dot = A[0] * B[0] + A[1] * B[1] + A[2] * B[2], om = Math.acos(Math.max(-1, Math.min(1, dot))), so = Math.sin(om), N = 190;
      for (var s = 0; s < N; s++) {
        var t = s / (N - 1), fa = Math.sin((1 - t) * om) / so, fb = Math.sin(t * om) / so, lift = 1 + (0.1 + 0.2 * om / Math.PI) * Math.sin(Math.PI * t);
        arcs.push((A[0] * fa + B[0] * fb) * lift, (A[1] * fa + B[1] * fb) * lift, (A[2] * fa + B[2] * fb) * lift, j + t * 0.999);
      }
      marks.push(B[0], B[1], B[2], j + 1);
    });
    var bRing = buf(ring), bArcs = buf(arcs), bMarks = buf(marks), bLand = null;

    w.fetch('/assets/data/land.bin').then(function (r) { return r.arrayBuffer(); }).then(function (ab) {
      var s = new Int16Array(ab), o = [];
      for (var j = 0; j < s.length; j += 2) { var v = xyz(s[j] / 100, s[j + 1] / 100); o.push(v[0], v[1], v[2], 0); }
      bLand = buf(o); cv.classList.add('on'); api.dirty = true;
    }).catch(function () { root.classList.add('no-gl'); });

    function bind(o) { gl.bindBuffer(gl.ARRAY_BUFFER, o.b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12); }
    var GOLD = [0.816, 0.706, 0.514], IVORY = [0.973, 0.961, 0.937];
    var api = {
      el: cv, half: false, dirty: true,
      draw: function (t) {
        if (!linked()) { api.dirty = true; return; }
        var cw = Math.round(cv.clientWidth * DPR), ch = Math.round(cv.clientHeight * DPR);
        if (!cw || !ch) return;
        if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
        gl.viewport(0, 0, cw, ch); gl.clear(gl.COLOR_BUFFER_BIT);
        var R = Math.min(cw, ch) * 0.43, yaw = 1.08 + t * 0.045 + px * 0.5, pitch = 0.44 + py * 0.22;
        gl.uniform2f(U.view, R / (cw / 2), R / (ch / 2)); gl.uniform1f(U.time, t);
        gl.uniform1f(U.mode, 0); gl.uniform3fv(U.col, GOLD);
        gl.uniform2f(U.rot, 0, 0); gl.uniform1f(U.size, 1.5 * DPR); bind(bRing); gl.drawArrays(gl.POINTS, 0, bRing.n);
        gl.uniform2f(U.rot, yaw, pitch);
        if (bLand) { gl.uniform1f(U.size, 2.15 * DPR); bind(bLand); gl.drawArrays(gl.POINTS, 0, bLand.n); }
        gl.uniform1f(U.mode, 1); gl.uniform3fv(U.col, IVORY); gl.uniform1f(U.size, 1.9 * DPR); bind(bArcs); gl.drawArrays(gl.POINTS, 0, bArcs.n);
        gl.uniform1f(U.mode, 2); gl.uniform1f(U.size, 2.0 * DPR); bind(bMarks); gl.drawArrays(gl.POINTS, 0, bMarks.n);
        api.dirty = !bLand;
      }
    };
    return api;
  }

  /* 4. The land: ridge lines in perspective, nearer ridges hiding farther ones */
  function Field(cv) {
    var c = cv.getContext && cv.getContext('2d'); if (!c) return null;
    var cs = w.getComputedStyle(cv), ink = cs.color, bg = (cs.getPropertyValue('--bg') || '').trim() || '#fff';
    function n(a, b) { return Math.sin(a * 1.7 + b * 2.1) * 0.5 + Math.sin(a * 3.1 - b * 1.3 + 1.7) * 0.3 + Math.sin(a * 5.3 + b * 0.7 + 4.1) * 0.2; }
    var api = {
      el: cv, half: true, dirty: true,
      draw: function (t) {
        var W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
        var cw = Math.round(W * DPR), ch = Math.round(H * DPR);
        if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
        c.setTransform(DPR, 0, 0, DPR, 0, 0); c.clearRect(0, 0, W, H);
        var rows = 15, seg = Math.max(48, Math.round(W / 12)), top = H * 0.34, xs = [], ys = [], i, s;
        c.lineWidth = 1; c.strokeStyle = ink; c.fillStyle = bg; c.lineJoin = 'round';
        for (i = 0; i < rows; i++) {
          var dd = i / (rows - 1), y0 = top + (H - top) * Math.pow(dd, 2.0), amp = (5 + 58 * dd) * (H / 260), fq = 1.5 / (0.22 + dd);
          for (s = 0; s <= seg; s++) { var u = s / seg; xs[s] = u * W; ys[s] = y0 - amp * (0.5 + 0.5 * n((u - 0.5) * fq + t * 0.035, dd * 3.4 - t * 0.06)); }
          c.globalAlpha = 1; c.beginPath(); c.moveTo(xs[0], ys[0]); for (s = 1; s <= seg; s++) c.lineTo(xs[s], ys[s]);
          c.lineTo(W, H + 2); c.lineTo(0, H + 2); c.closePath(); c.fill();
          c.globalAlpha = 0.2 + 0.62 * dd; c.beginPath(); c.moveTo(xs[0], ys[0]); for (s = 1; s <= seg; s++) c.lineTo(xs[s], ys[s]); c.stroke();
        }
        c.globalAlpha = 1; api.dirty = false;
      }
    };
    return api;
  }

  /* Start after the page has loaded and gone quiet, so nothing here competes with the first paint. */
  function boot() {
    var scenes = [];
    var g = d.getElementById('globe');
    if (g) { var G = Globe(g); if (G) scenes.push(G); else root.classList.add('no-gl'); }
    [].forEach.call(d.querySelectorAll('canvas.field'), function (cv) { var F = Field(cv); if (F) scenes.push(F); });
    scenes.forEach(function (s) {
      s.vis = !hasIO;
      if (hasIO) new IntersectionObserver(function (es) { s.vis = es[0].isIntersecting; }, { rootMargin: '120px' }).observe(s.el);
    });
    w.addEventListener('resize', function () { scenes.forEach(function (s) { s.dirty = true; }); });

    /* frozen = draw only when something changed. Used for reduced motion and for devices that cannot keep up. */
    var frozen = still, t0 = w.performance.now(), last = t0, fr = 0, slow = 0, ema = 16, skip = 1;
    (function loop(now) {
      now = now || w.performance.now();
      var dt = now - last; last = now; fr++;
      if (!frozen && dt < 500) {
        if (fr > 3 && fr < 20 && dt > 100 && ++slow >= 3) frozen = true;          /* cannot keep up at all: stand still */
        ema = ema * 0.92 + dt * 0.08;
        if (fr > 60 && ema > 34 && skip === 1) { skip = 3; DPR = 1; scenes.forEach(function (s) { s.dirty = true; }); }
        if (fr > 200 && ema > 70) frozen = true;
        if (frozen) scenes.forEach(function (s) { s.dirty = true; });
      }
      var t = frozen ? 0 : (now - t0) / 1000;
      if (!frozen) ui();
      for (var i = 0; i < scenes.length; i++) {
        var s = scenes[i];
        if (!s.vis) continue;
        if (frozen) { if (s.dirty) s.draw(t); }
        else if (fr % (s.half ? skip * 2 : skip) === 0) s.draw(t);
      }
      w.requestAnimationFrame(loop);
    })(t0);
  }
  function idle(f) { if ('requestIdleCallback' in w) w.requestIdleCallback(f, { timeout: 1200 }); else w.setTimeout(f, 250); }
  if (d.readyState === 'complete') idle(boot); else w.addEventListener('load', function () { idle(boot); });
})();

/* V2 navigation: sticky transition, mobile panel */
(function () {
  var head = document.getElementById('site-head');
  var toggle = document.querySelector('.nav-toggle');
  var panel = document.getElementById('mobile-nav');
  if (head) {
    var onScroll = function () {
      head.classList.toggle('is-stuck', window.scrollY > 24);
      document.documentElement.style.setProperty('--mh', head.offsetHeight + 'px');
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
  }
  if (!toggle || !panel) return;
  var close = function () {
    toggle.setAttribute('aria-expanded', 'false');
    panel.classList.remove('is-open');
    document.body.classList.remove('nav-open');
    window.setTimeout(function () { if (toggle.getAttribute('aria-expanded') === 'false') panel.hidden = true; }, 320);
  };
  var open = function () {
    panel.hidden = false;
    window.requestAnimationFrame(function () {
      toggle.setAttribute('aria-expanded', 'true');
      panel.classList.add('is-open');
      document.body.classList.add('nav-open');
    });
  };
  toggle.addEventListener('click', function () {
    (toggle.getAttribute('aria-expanded') === 'true') ? close() : open();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { close(); toggle.focus(); }
  });
  panel.addEventListener('click', function (e) { if (e.target.closest('a')) close(); });
  window.addEventListener('resize', function () {
    if (window.innerWidth > 980 && toggle.getAttribute('aria-expanded') === 'true') close();
  });
})();

/* V2 radial competency ecosystem: tabs drive the diagram, arrows move between them */
(function () {
  var list = document.querySelector('.rx-tabs');
  if (!list) return;
  var tabs = Array.prototype.slice.call(list.querySelectorAll('.rx-tab'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('.rx-panel'));
  var nodes = Array.prototype.slice.call(document.querySelectorAll('.rx-node'));
  var spokes = Array.prototype.slice.call(document.querySelectorAll('.rx-spoke'));

  function select(i, focus) {
    tabs.forEach(function (t, k) {
      var on = k === i;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    panels.forEach(function (p, k) { p.hidden = k !== i; });
    nodes.forEach(function (n, k) { n.classList.toggle('is-on', k === i); });
    spokes.forEach(function (s, k) { s.classList.toggle('is-on', k === i); });
    if (focus) tabs[i].focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { select(i); });
    t.addEventListener('keydown', function (e) {
      var n = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % tabs.length;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + tabs.length) % tabs.length;
      if (e.key === 'Home') n = 0;
      if (e.key === 'End') n = tabs.length - 1;
      if (n === null) return;
      e.preventDefault();
      select(n, true);
    });
  });
  nodes.forEach(function (n, i) {
    n.style.cursor = 'pointer';
    n.addEventListener('click', function () { select(i); });
  });
  select(0);
})();

/* V2 international map: tabs light the marked regions */
(function () {
  var list = document.querySelector('.wm-tabs');
  if (!list) return;
  var tabs = Array.prototype.slice.call(list.querySelectorAll('.wm-tab'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('.wm-panel'));
  var regs = Array.prototype.slice.call(document.querySelectorAll('.wm-reg'));
  function select(i, focus) {
    var on = (tabs[i].getAttribute('data-regs') || '').split(',');
    tabs.forEach(function (t, k) {
      var sel = k === i;
      t.setAttribute('aria-selected', sel ? 'true' : 'false');
      t.tabIndex = sel ? 0 : -1;
    });
    panels.forEach(function (p, k) { p.hidden = k !== i; });
    regs.forEach(function (g) {
      g.classList.toggle('is-on', on.indexOf(g.getAttribute('data-reg')) > -1);
    });
    if (focus) tabs[i].focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { select(i); });
    t.addEventListener('keydown', function (e) {
      var n = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = tabs.length - 1;
      if (n === null) return;
      e.preventDefault();
      select(n, true);
    });
  });
  select(0);
})();

/* V2 photography gallery lightbox */
(function () {
  var box = document.getElementById('lightbox');
  if (!box) return;
  var btns = Array.prototype.slice.call(document.querySelectorAll('.pg-btn'));
  if (!btns.length) return;
  var img = box.querySelector('.lbx-img');
  var capT = box.querySelector('.lbx-cap-t');
  var capB = box.querySelector('.lbx-cap-b');
  var count = box.querySelector('.lbx-count');
  var closeBtn = box.querySelector('.lbx-close');
  var prevBtn = box.querySelector('.lbx-prev');
  var nextBtn = box.querySelector('.lbx-next');
  var root = document.documentElement;
  var at = 0, last = null, raf;

  function show(i) {
    at = (i + btns.length) % btns.length;
    var b = btns[at];
    img.src = b.getAttribute('data-full');
    img.alt = b.getAttribute('data-alt') || '';
    capT.textContent = b.getAttribute('data-cap') || '';
    capB.textContent = b.getAttribute('data-sub') || '';
    count.textContent = (at + 1) + ' of ' + btns.length;
  }
  function open(i) {
    last = document.activeElement;
    show(i);
    box.hidden = false;
    root.classList.add('is-lbx-open');
    raf = requestAnimationFrame(function () { box.classList.add('is-open'); });
    closeBtn.focus();
  }
  function close() {
    box.classList.remove('is-open');
    root.classList.remove('is-lbx-open');
    cancelAnimationFrame(raf);
    window.setTimeout(function () { box.hidden = true; }, 260);
    if (last && last.focus) last.focus();
  }
  btns.forEach(function (b, i) { b.addEventListener('click', function () { open(i); }); });
  closeBtn.addEventListener('click', close);
  prevBtn.addEventListener('click', function () { show(at - 1); });
  nextBtn.addEventListener('click', function () { show(at + 1); });
  box.addEventListener('click', function (e) {
    if (e.target === box || e.target.classList.contains('lbx-fig')) close();
  });
  document.addEventListener('keydown', function (e) {
    if (box.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(at - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); show(at + 1); }
    else if (e.key === 'Tab') {
      var f = [closeBtn, prevBtn, nextBtn];
      var k = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });
})();
