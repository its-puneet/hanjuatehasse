

/* The 3D hero, in plain WebGL with no libraries:
   a microphone ringed by teardrops (hanju) and smiles (hasse), lit by one teal and one marigold light. */
(function () {
  "use strict";
  var H = window.HAH;

  /* ---------- tiny matrix helpers (column-major, like WebGL expects) ---------- */
  var M = {
    ident: function () { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    mul: function (a, b) {
      var o = new Float32Array(16);
      for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
      return o;
    },
    trans: function (x, y, z) { var m = M.ident(); m[12] = x; m[13] = y; m[14] = z; return m; },
    scale: function (s) { var m = M.ident(); m[0] = m[5] = m[10] = s; return m; },
    rotX: function (a) { var m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
    rotY: function (a) { var m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
    rotZ: function (a) { var m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
    euler: function (x, y, z) { return M.mul(M.mul(M.rotX(x), M.rotY(y)), M.rotZ(z)); },
    persp: function (fovy, aspect, n, f) {
      var t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
      m[0] = t / aspect; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = (2 * f * n) / (n - f);
      return m;
    },
  };
  function chain() { var m = arguments[0]; for (var i = 1; i < arguments.length; i++) m = M.mul(m, arguments[i]); return m; }

  /* ---------- geometry: parametric surfaces with numerically-derived normals ---------- */
  function surface(fn, nu, nv) {
    var pos = [], nrm = [], idx = [], h = 1e-3, i, j;
    for (j = 0; j <= nv; j++) {
      var v = 0.0005 + (j / nv) * 0.999;
      for (i = 0; i <= nu; i++) {
        var u = i / nu, p = fn(u, v), a = fn(u + h, v), b = fn(u - h, v), c = fn(u, v + h), d = fn(u, v - h);
        var du = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dv = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
        var n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
        var l = Math.hypot(n[0], n[1], n[2]);
        n = l > 1e-12 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 1, 0];
        pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]);
      }
    }
    for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) { var A = j * (nu + 1) + i, B = A + 1, C = A + nu + 1, D = C + 1; idx.push(A, C, B, B, C, D); }
    var lines = [];
    for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) {
      var q = j * (nu + 1) + i;
      if (i < nu) lines.push(q, q + 1);
      if (j < nv) lines.push(q, q + nu + 1);
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx), lines: new Uint16Array(lines) };
  }
  var TAU = Math.PI * 2;
  var sphere = function (r, nu, nv) { return surface(function (u, v) { var th = v * Math.PI, ph = u * TAU; return [r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), r * Math.sin(th) * Math.sin(ph)]; }, nu, nv); };
  var cylinder = function (rTop, rBot, h, nu) { return surface(function (u, v) { var r = rTop + (rBot - rTop) * v, a = u * TAU; return [r * Math.cos(a), h * (0.5 - v), r * Math.sin(a)]; }, nu, 2); };
  var torus = function (R, r, arc, nu, nv) { return surface(function (u, v) { var th = u * arc, ph = v * TAU; return [(R + r * Math.cos(ph)) * Math.cos(th), (R + r * Math.cos(ph)) * Math.sin(th), r * Math.sin(ph)]; }, nu, nv); };
  var tear = function () {
    return surface(function (u, v) {
      var y = Math.min(1.4, Math.max(-0.5, -0.5 + v * 1.9)), r = y <= 0 ? Math.sqrt(Math.max(0, 0.25 - y * y)) : 0.5 * Math.pow(Math.max(0, 1 - y / 1.4), 1.6), a = u * TAU;
      return [r * Math.cos(a), y, r * Math.sin(a)];
    }, 20, 24);
  };

  var VS = "attribute vec3 aPos;attribute vec3 aNrm;uniform mat4 uModel;uniform mat4 uVP;uniform float uPoint;varying vec3 vN;varying vec3 vW;" +
    "void main(){vec4 w=uModel*vec4(aPos,1.0);vW=w.xyz;vN=mat3(uModel[0].xyz,uModel[1].xyz,uModel[2].xyz)*aNrm;gl_Position=uVP*w;gl_PointSize=uPoint;}";
  var FS = "precision mediump float;varying vec3 vN;varying vec3 vW;" +
    "uniform vec3 uColor;uniform vec3 uEmis;uniform vec3 uCam;uniform vec3 uL1;uniform vec3 uL2;uniform vec3 uC1;uniform vec3 uC2;" +
    "uniform float uSpec;uniform float uShine;uniform float uAlpha;uniform float uUnlit;" +
    "vec3 lightAt(vec3 lp,vec3 lc,vec3 N,vec3 V){vec3 L=lp-vW;float d=length(L);L/=d;float att=1.0/(1.0+0.012*d*d);" +
    "float df=max(dot(N,L),0.0);vec3 Hv=normalize(L+V);float sp=pow(max(dot(N,Hv),0.0),uShine)*uSpec;return lc*(uColor*df+vec3(sp))*att*1.35;}" +
    "void main(){if(uUnlit>0.5){gl_FragColor=vec4(uColor*uAlpha,uAlpha);return;}" +
    "vec3 N=normalize(vN);vec3 V=normalize(uCam-vW);if(dot(N,V)<0.0)N=-N;" +
    "vec3 col=uColor*0.32+lightAt(uL1,uC1,N,V)+lightAt(uL2,uC2,N,V);" +
    "float rim=pow(1.0-max(dot(N,V),0.0),3.0);col+=rim*0.22*vec3(0.9,0.85,1.0);gl_FragColor=vec4(col+uEmis,1.0);}";

  H.initScene = function (canvas) {
    var gl;
    try { gl = canvas.getContext("webgl", { alpha: true, antialias: true }); } catch (e) { gl = null; }
    if (!gl) return false;

    function shader(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; }
    var vs = shader(gl.VERTEX_SHADER, VS), fs = shader(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return false;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "aPos"); gl.bindAttribLocation(prog, 1, "aNrm");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    var U = {};
    ["uModel", "uVP", "uPoint", "uColor", "uEmis", "uCam", "uL1", "uL2", "uC1", "uC2", "uSpec", "uShine", "uAlpha", "uUnlit"].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });

    function upload(target, data) { var b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; }
    function mesh(g) { return { pos: upload(gl.ARRAY_BUFFER, g.pos), nrm: upload(gl.ARRAY_BUFFER, g.nrm), idx: upload(gl.ELEMENT_ARRAY_BUFFER, g.idx), nIdx: g.idx.length, lines: g.lines ? upload(gl.ELEMENT_ARRAY_BUFFER, g.lines) : null, nLines: g.lines ? g.lines.length : 0 }; }
    function bind(m) {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pos); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.nrm); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    }
    function material(o) {
      gl.uniform3fv(U.uColor, o.color); gl.uniform3fv(U.uEmis, o.emis || [0, 0, 0]);
      gl.uniform1f(U.uSpec, o.spec == null ? 0.6 : o.spec); gl.uniform1f(U.uShine, o.shine || 40);
      gl.uniform1f(U.uAlpha, o.alpha == null ? 1 : o.alpha); gl.uniform1f(U.uUnlit, o.unlit ? 1 : 0); gl.uniform1f(U.uPoint, 1);
    }
    function drawTris(m, model, o) { bind(m); material(o); gl.uniformMatrix4fv(U.uModel, false, model); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx); gl.drawElements(gl.TRIANGLES, m.nIdx, gl.UNSIGNED_SHORT, 0); }
    function drawLines(m, model, o) { bind(m); material(o); gl.uniformMatrix4fv(U.uModel, false, model); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.lines); gl.drawElements(gl.LINES, m.nLines, gl.UNSIGNED_SHORT, 0); }

    /* ---- meshes ---- */
    var gHead = mesh(sphere(1, 48, 32)), gGrille = mesh(sphere(1.04, 24, 16)), gBand = mesh(torus(0.6, 0.07, TAU, 48, 12));
    var gNeck = mesh(cylinder(0.58, 0.4, 0.6, 32)), gBody = mesh(cylinder(0.4, 0.3, 2.6, 32)), gStripe = mesh(torus(0.37, 0.03, TAU, 40, 8));
    var gCap = mesh(sphere(0.3, 24, 16)), gTear = mesh(tear()), gSmile = mesh(torus(0.3, 0.075, Math.PI, 24, 10));
    var gRingTear = mesh(torus(2.9, 0.02, TAU, 160, 6)), gRingLaugh = mesh(torus(2.3, 0.02, TAU, 160, 6));

    var steel = { color: [0.7, 0.68, 0.86], spec: 0.7, shine: 55 }, plum = { color: [0.2, 0.15, 0.4], spec: 0.5, shine: 30 };
    var tealMat = { color: [0.56, 0.89, 0.84], emis: [0.02, 0.09, 0.08], spec: 0.5, shine: 60 };
    var gold = { color: [0.97, 0.79, 0.55], emis: [0.07, 0.04, 0.01], spec: 0.45, shine: 40 };

    /* ---- dust ---- */
    var N = 420, dp = new Float32Array(N * 3), i;
    for (i = 0; i < N; i++) {
      var r = 5 + Math.random() * 9, th = Math.random() * TAU, ph = Math.acos(2 * Math.random() - 1);
      dp[i * 3] = r * Math.sin(ph) * Math.cos(th); dp[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th); dp[i * 3 + 2] = r * Math.cos(ph) - 3;
    }
    var dust = { pos: upload(gl.ARRAY_BUFFER, dp), nrm: upload(gl.ARRAY_BUFFER, new Float32Array(N * 3)) };

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var px = 0, py = 0, tx = 0, ty = 0, scrollT = 0, scrollS = 0, wx = 0, wy = 0, ws = 1, aspect = 1, baseY = 0, lastOp = -1, last = 0;
    var drops = [], smiles = [];
    for (i = 0; i < 11; i++) drops.push({ a: (i / 11) * TAU, s: 0.28 + (i % 3) * 0.07 });
    for (i = 0; i < 8; i++) smiles.push({ a: (i / 8) * TAU + 0.3 });
    var easeOut = function (x) { return 1 - Math.pow(1 - x, 3); };

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    /* The camera sees 7.28 world units top to bottom (fov 40 at distance 10); the mic is 5.2 units tall.
       Wide screens: mic on the right. Portrait screens: mic sits in a band across the top, and the page
       leaves that band clear (--mic-zone) so the mic never sits behind readable text. */
    var VIEW_H = 2 * 10 * Math.tan((20 * Math.PI) / 180), root = document.documentElement;
    function resize() {
      var w = window.innerWidth, h = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, w < 700 ? 1.5 : 2);   // lighter on phones: smoother and cooler
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      aspect = w / h;
      if (aspect > 1.1) {
        wx = Math.min(3.4, VIEW_H * aspect * 0.245); baseY = 0; ws = Math.min(0.9, Math.max(0.66, aspect * 0.62));   // squarer screens: a bit smaller and further right
        root.style.setProperty("--mic-zone", "5.5rem"); root.style.setProperty("--hero-align", "center");
      } else {
        var frac = h < 640 ? 0.28 : aspect > 0.7 ? 0.4 : 0.33;           // share of the screen height the mic may use
        ws = (frac * VIEW_H) / 5.2; wx = 0;
        baseY = (0.5 - (0.075 + frac / 2)) * VIEW_H;
        root.style.setProperty("--mic-zone", Math.round((0.075 + frac + 0.035) * 100) + "svh");
        root.style.setProperty("--hero-align", "start");
      }
      if (!last) wy = baseY;
      if (reduce) { wy = baseY; render(10, 0); }
    }

    /* t = seconds since start, dt = seconds since last frame. All easing is frame-rate independent,
       so it feels the same on a 60 Hz phone and a 144 Hz monitor. */
    function render(t, dt) {
      var k = 1 - Math.exp(-dt * 3.2), ks = 1 - Math.exp(-dt * 2.2);
      px += (tx - px) * k; py += (ty - py) * k;
      scrollS += (scrollT - scrollS) * ks;
      wy += (baseY + Math.sin(t * 0.7) * 0.12 + scrollS * 1.6 - wy) * (1 - Math.exp(-dt * 4));

      // slow, eased entrance: the scene fades in while settling from slightly smaller
      var intro = easeOut(Math.min(1, Math.max(0, (t - 0.4) / 2.4)));
      var op = intro * Math.max(0.22, 1 - scrollS * 0.6);
      if (Math.abs(op - lastOp) > 0.004) { canvas.style.opacity = op.toFixed(3); lastOp = op; }

      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var vp = M.mul(M.persp((40 * Math.PI) / 180, aspect, 0.1, 100), M.trans(0, 0, -10));
      gl.uniformMatrix4fv(U.uVP, false, vp);
      gl.uniform3f(U.uCam, 0, 0, 10);
      gl.uniform3f(U.uL1, -6 + Math.sin(t * 0.35) * 1.5, 2, 6); gl.uniform3f(U.uC1, 0.56, 0.89, 0.84);
      gl.uniform3f(U.uL2, 6 + Math.cos(t * 0.35) * 1.5, -1, 6); gl.uniform3f(U.uC2, 0.97, 0.78, 0.5);

      var world = M.mul(M.trans(wx, wy, 0), M.scale(ws * (0.84 + 0.16 * intro)));
      var mic = M.mul(world, M.euler(py * 0.22, t * 0.26 + px * 0.6, -0.22));
      var at = function (y) { return M.mul(mic, M.trans(0, y, 0)); };

      drawTris(gHead, at(1.6), plum);
      drawTris(gNeck, at(0.45), steel);
      drawTris(gBand, chain(mic, M.trans(0, 0.74, 0), M.rotX(Math.PI / 2)), steel);
      drawTris(gBody, at(-1.0), steel);
      drawTris(gStripe, chain(mic, M.trans(0, -0.55, 0), M.rotX(Math.PI / 2)), tealMat);
      drawTris(gCap, at(-2.3), steel);

      var tearOrbit = M.mul(world, M.euler(1.15, 0.3, t * 0.08));
      drops.forEach(function (d) {
        var a = d.a + t * 0.24;
        drawTris(gTear, chain(tearOrbit, M.trans(Math.cos(a) * 2.9, Math.sin(a) * 2.9, 0), M.rotZ(a - Math.PI / 2), M.scale(d.s)), tealMat);
      });
      var laughOrbit = M.mul(world, M.euler(1.85, -0.35, 0.4 - t * 0.07));
      smiles.forEach(function (s) {
        var a = s.a - t * 0.2;
        drawTris(gSmile, chain(laughOrbit, M.trans(Math.cos(a) * 2.3, Math.sin(a) * 2.3, 0), M.rotY(t * 0.8 + s.a), M.rotZ(Math.PI)), gold);
      });

      gl.depthMask(false);
      drawLines(gGrille, at(1.6), { color: [0.97, 0.79, 0.55], alpha: 0.45, unlit: true });
      drawTris(gRingTear, tearOrbit, { color: [0.56, 0.89, 0.84], alpha: 0.5, unlit: true });
      drawTris(gRingLaugh, laughOrbit, { color: [0.97, 0.79, 0.55], alpha: 0.5, unlit: true });
      gl.bindBuffer(gl.ARRAY_BUFFER, dust.pos); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, dust.nrm); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      material({ color: [0.99, 0.95, 0.88], alpha: 0.42, unlit: true });
      gl.uniform1f(U.uPoint, 2.2 * dpr);
      gl.uniformMatrix4fv(U.uModel, false, M.rotY(t * 0.015));
      gl.drawArrays(gl.POINTS, 0, N);
      gl.depthMask(true);
    }

    window.addEventListener("resize", resize);
    resize();
    if (reduce) { canvas.style.opacity = "1"; return true; } // one calm still frame, no continuous motion

    window.addEventListener("pointermove", function (e) { tx = (e.clientX / window.innerWidth) * 2 - 1; ty = (e.clientY / window.innerHeight) * 2 - 1; }, { passive: true });
    window.addEventListener("scroll", function () { scrollT = Math.min(window.scrollY / window.innerHeight, 1.5); }, { passive: true });

    var t0 = performance.now(); last = t0;
    (function loop(now) {
      var dt = Math.min(0.05, (now - last) / 1000); last = now;   // clamp so a background tab never causes a jump
      render((now - t0) / 1000, dt);
      requestAnimationFrame(loop);
    })(t0);
    return true;
  };
})();
