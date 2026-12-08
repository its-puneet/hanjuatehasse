
/* Dependency-free QR code generator (byte mode, versions 1-40, error correction L or M).
   Follows ISO/IEC 18004; structure after Project Nayuki's reference design. */
(function () {
  "use strict";
  var H = typeof window !== "undefined" ? (window.HAH = window.HAH || {}) : (globalThis.HAH = globalThis.HAH || {});

  var ECC_PER_BLOCK = {
    L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  };
  var NUM_BLOCKS = {
    L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  };
  var FORMAT_BITS = { L: 1, M: 0 };

  function rawModules(v) {
    var r = (16 * v + 128) * v + 64;
    if (v >= 2) { var n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
    return r;
  }
  function dataCodewords(v, ecc) { return Math.floor(rawModules(v) / 8) - ECC_PER_BLOCK[ecc][v] * NUM_BLOCKS[ecc][v]; }

  function gfMul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; }
  function rsDivisor(degree) {
    var res = new Array(degree).fill(0); res[degree - 1] = 1; var root = 1;
    for (var i = 0; i < degree; i++) {
      for (var j = 0; j < res.length; j++) { res[j] = gfMul(res[j], root); if (j + 1 < res.length) res[j] ^= res[j + 1]; }
      root = gfMul(root, 2);
    }
    return res;
  }
  function rsRemainder(data, div) {
    var res = div.map(function () { return 0; });
    data.forEach(function (b) {
      var f = b ^ res.shift(); res.push(0);
      div.forEach(function (c, i) { res[i] ^= gfMul(c, f); });
    });
    return res;
  }

  function addEcc(data, ver, ecc) {
    var nb = NUM_BLOCKS[ecc][ver], eccLen = ECC_PER_BLOCK[ecc][ver];
    var raw = Math.floor(rawModules(ver) / 8), nShort = nb - (raw % nb), shortLen = Math.floor(raw / nb);
    var blocks = [], div = rsDivisor(eccLen);
    for (var i = 0, k = 0; i < nb; i++) {
      var dat = data.slice(k, k + shortLen - eccLen + (i < nShort ? 0 : 1)); k += dat.length;
      var e = rsRemainder(dat, div); if (i < nShort) dat.push(0); blocks.push(dat.concat(e));
    }
    var out = [];
    for (var x = 0; x < blocks[0].length; x++) blocks.forEach(function (b, j) { if (x !== shortLen - eccLen || j >= nShort) out.push(b[x]); });
    return out;
  }

  function alignPositions(ver) {
    if (ver === 1) return [];
    var n = Math.floor(ver / 7) + 2, size = ver * 4 + 17;
    var step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
    var res = [6];
    for (var pos = size - 7; res.length < n; pos -= step) res.splice(1, 0, pos);
    return res;
  }

  function penalty(m, size) {
    var p = 0, x, y, i;
    function runs(get) {
      for (var a = 0; a < size; a++) {
        var run = 1;
        for (var b = 1; b < size; b++) {
          if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
        }
        // finder-like 1:1:3:1:1 patterns with light border
        for (var s = 0; s + 11 <= size; s++) {
          var A = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], B = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1], okA = true, okB = true;
          for (i = 0; i < 11; i++) { var v = get(a, s + i); if (v !== A[i]) okA = false; if (v !== B[i]) okB = false; }
          if (okA) p += 40; if (okB) p += 40;
        }
      }
    }
    runs(function (a, b) { return m[a][b]; });
    runs(function (a, b) { return m[b][a]; });
    var dark = 0;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) {
      if (m[y][x]) dark++;
      if (x < size - 1 && y < size - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
    }
    var total = size * size;
    p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return p;
  }

  function encode(text, ecc) {
    ecc = ecc || "L";
    var bytes = Array.prototype.slice.call(new TextEncoder().encode(String(text)));
    var ver, ccBits;
    for (ver = 1; ; ver++) {
      if (ver > 40) throw new Error("Too much data for a QR code");
      ccBits = ver <= 9 ? 8 : 16;
      if (4 + ccBits + bytes.length * 8 <= dataCodewords(ver, ecc) * 8) break;
    }
    var bits = [];
    function push(v, n) { for (var i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); }
    push(4, 4); push(bytes.length, ccBits); bytes.forEach(function (b) { push(b, 8); });
    var cap = dataCodewords(ver, ecc) * 8;
    push(0, Math.min(4, cap - bits.length));
    while (bits.length % 8) bits.push(0);
    for (var pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) push(pad, 8);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) { var byte = 0; for (var j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j]; data.push(byte); }
    var all = addEcc(data, ver, ecc);

    var size = ver * 4 + 17, m = [], fn = [];
    for (i = 0; i < size; i++) { m.push(new Array(size).fill(0)); fn.push(new Array(size).fill(0)); }
    function setFn(x, y, d) { m[y][x] = d ? 1 : 0; fn[y][x] = 1; }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) setFn(x, y, dist !== 2 && dist !== 4);
      }
    }
    function align(cx, cy) { for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) setFn(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
    function bit(v, n) { return ((v >>> n) & 1) !== 0; }
    function drawFormat(mask) {
      var d = (FORMAT_BITS[ecc] << 3) | mask, rem = d;
      for (var k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var b = ((d << 10) | rem) ^ 0x5412, t;
      for (t = 0; t <= 5; t++) setFn(8, t, bit(b, t));
      setFn(8, 7, bit(b, 6)); setFn(8, 8, bit(b, 7)); setFn(7, 8, bit(b, 8));
      for (t = 9; t < 15; t++) setFn(14 - t, 8, bit(b, t));
      for (t = 0; t < 8; t++) setFn(size - 1 - t, 8, bit(b, t));
      for (t = 8; t < 15; t++) setFn(8, size - 15 + t, bit(b, t));
      setFn(8, size - 8, true);
    }
    for (i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    var ap = alignPositions(ver), n = ap.length;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (!((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0))) align(ap[i], ap[j]);
    drawFormat(0);
    if (ver >= 7) {
      var rem = ver;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      var vb = (ver << 12) | rem;
      for (i = 0; i < 18; i++) { var c = bit(vb, i), a = size - 11 + (i % 3), b2 = Math.floor(i / 3); setFn(a, b2, c); setFn(b2, a, c); }
    }
    // zig-zag data placement
    var idx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (j = 0; j < 2; j++) {
        var x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (!fn[y][x] && idx < all.length * 8) { m[y][x] = bit(all[idx >>> 3], 7 - (idx & 7)) ? 1 : 0; idx++; }
      }
    }
    function applyMask(mask) {
      for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
        var inv;
        switch (mask) {
          case 0: inv = (x + y) % 2 === 0; break;
          case 1: inv = y % 2 === 0; break;
          case 2: inv = x % 3 === 0; break;
          case 3: inv = (x + y) % 3 === 0; break;
          case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: inv = ((x * y) % 2) + ((x * y) % 3) === 0; break;
          case 6: inv = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          default: inv = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
        }
        if (!fn[y][x] && inv) m[y][x] ^= 1;
      }
    }
    var best = 0, bestScore = Infinity;
    for (var mk = 0; mk < 8; mk++) {
      applyMask(mk); drawFormat(mk);
      var sc = penalty(m, size);
      if (sc < bestScore) { bestScore = sc; best = mk; }
      applyMask(mk);
    }
    applyMask(best); drawFormat(best);
    return { size: size, version: ver, modules: m };
  }

  /** Draws the QR onto a canvas as crisp square modules. */
  function draw(canvas, text, o) {
    o = o || {};
    var qr = encode(text, o.ecc || "L"), scale = o.scale || 8, margin = o.margin == null ? 4 : o.margin;
    var px = (qr.size + margin * 2) * scale;
    canvas.width = px; canvas.height = px;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = o.light || "#ffffff"; ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = o.dark || "#1b1033";
    for (var y = 0; y < qr.size; y++) for (var x = 0; x < qr.size; x++) if (qr.modules[y][x]) ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
    return qr;
  }

  H.qr = { encode: encode, draw: draw };
})();
