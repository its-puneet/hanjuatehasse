
/* Renders a 1080x1920 Instagram-story image in the browser.
   Everything important sits between y=250 and y=1670, clear of Instagram's own top and bottom UI. */
(function () {
  "use strict";
  var H = window.HAH, E = H.EVENT;
  var W = 1080, HT = 1920;
  var C = { plum: "#171436", deep: "#12102c", tear: "#8fe3d6", laugh: "#f7c98b", paper: "#fbf1e2", mist: "#cdc4ea" };
  var DISPLAY = '"Fraunces", Georgia, serif', BODY = '"DM Sans", system-ui, sans-serif';

  function rng(seedStr) {
    var s = 0;
    for (var i = 0; i < seedStr.length; i++) s = (s * 31 + seedStr.charCodeAt(i)) >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function wrap(ctx, text, maxWidth, maxLines) {
    var lines = [], line = "";
    function push() { if (line) lines.push(line); line = ""; }
    text.replace(/\s+/g, " ").trim().split(" ").forEach(function (word) {
      var test = line ? line + " " + word : word;
      if (ctx.measureText(test).width <= maxWidth) { line = test; return; }
      push();
      if (ctx.measureText(word).width <= maxWidth) { line = word; return; }
      Array.from(word).forEach(function (ch) { if (ctx.measureText(line + ch).width > maxWidth) push(); line += ch; }); // very long word
    });
    push();
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length && ctx.measureText(last + "…").width > maxWidth) { var i = last.lastIndexOf(" "); last = i > 0 ? last.slice(0, i) : last.slice(0, -1); }
      lines[maxLines - 1] = last.trimEnd() + "…";
    }
    return lines;
  }

  function extruded(ctx, text, x, y, color, shade, depth) {
    ctx.fillStyle = shade;
    for (var i = depth; i >= 1; i--) ctx.fillText(text, x + i, y + i);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function loadImage(src) {
    return new Promise(function (resolve) { var img = new Image(); img.onload = function () { resolve(img); }; img.onerror = function () { resolve(null); }; img.src = src; });
  }

  /** Circular photo, or the silhouette placeholder when the performer has no photo yet. */
  async function drawPhoto(ctx, ticket, cx, cy, r) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.closePath();
    ctx.fillStyle = "#ece4ff"; ctx.fill(); ctx.clip();
    var img = ticket.photo ? await loadImage("data:image/jpeg;base64," + ticket.photo) : null;
    if (img) {
      var s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, cx - r, cy - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = "#b2a1dc";
      ctx.beginPath(); ctx.arc(cx, cy - r * 0.18, r * 0.36, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.95, r * 0.78, r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.lineWidth = 8; ctx.strokeStyle = C.laugh;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  }

  async function renderStory(ticket) {
    try {
      await Promise.all([document.fonts.load("800 100px Fraunces"), document.fonts.load("italic 600 60px Fraunces"), document.fonts.load('700 40px "DM Sans"')]);
    } catch (e) { /* system fonts will do */ }

    var canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = HT;
    var ctx = canvas.getContext("2d");
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";

    var bg = ctx.createLinearGradient(0, 0, 0, HT);
    bg.addColorStop(0, "#1b1740"); bg.addColorStop(1, "#2b2560");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, HT);
    [[120, 330, 800, "rgba(143,227,214,.26)"], [980, 1550, 880, "rgba(247,201,139,.24)"]].forEach(function (g) {
      var rg = ctx.createRadialGradient(g[0], g[1], 0, g[0], g[1], g[2]);
      rg.addColorStop(0, g[3]); rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rg; ctx.fillRect(0, 0, W, HT);
    });

    var rand = rng(ticket.code);                       // confetti is seeded by the ticket code
    for (var i = 0; i < 46; i++) {
      var x = rand() * W, y = rand() * HT, s = 6 + rand() * 14, k = rand(), rot = rand() * 3;
      if (y > 250 && y < 1670 && x > 100 && x < 980) continue;  // keep the middle clean
      ctx.fillStyle = k < 0.5 ? "rgba(143,227,214,.7)" : "rgba(247,201,139,.7)";
      ctx.beginPath(); ctx.ellipse(x, y, s, s * (k < 0.25 ? 1 : 1.6), rot, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = C.mist; ctx.font = "500 38px " + BODY;
    ctx.fillText("Tribe & Toast presents", W / 2, 300);
    ctx.font = "800 150px " + DISPLAY; extruded(ctx, "Hanju", W / 2, 455, C.tear, "#4fa89b", 8);
    ctx.font = "italic 600 54px " + DISPLAY; ctx.fillStyle = C.paper; ctx.fillText("ate", W / 2, 520);
    ctx.font = "800 150px " + DISPLAY; extruded(ctx, "Hasse", W / 2, 650, C.laugh, "#c08a4b", 8);

    ctx.fillStyle = C.paper; ctx.font = "700 40px " + BODY;
    ctx.fillText(E.shortDate + ", " + E.timeLabel, W / 2, 725);
    ctx.fillStyle = C.mist; ctx.font = "500 38px " + BODY;
    ctx.fillText(E.venue + ", " + E.city, W / 2, 775);

    await drawPhoto(ctx, ticket, W / 2, 925, 105);

    // name on one line: shrink to fit, then trim if still too long
    ctx.fillStyle = C.paper;
    var size = 96, name = ticket.name;
    do { ctx.font = "800 " + size + "px " + DISPLAY; size -= 4; } while (ctx.measureText(name).width > 900 && size > 44);
    name = wrap(ctx, name, 900, 1)[0] || name;
    ctx.fillText(name, W / 2, 1135);

    ctx.font = "700 36px " + BODY;
    var pillW = ctx.measureText(ticket.genre).width + 80;
    ctx.fillStyle = C.laugh; roundRect(ctx, (W - pillW) / 2, 1165, pillW, 64, 32); ctx.fill();
    ctx.fillStyle = C.deep; ctx.fillText(ticket.genre, W / 2, 1209);

    if (ticket.about) {
      ctx.fillStyle = C.mist; ctx.font = "500 36px " + BODY;
      wrap(ctx, ticket.about.replace(/\n/g, " "), 860, 2).forEach(function (l, n) { ctx.fillText(l, W / 2, 1295 + n * 50); });
    }

    // QR: opens the event page, so anyone watching the story can find the event
    var card = 270, cx = (W - card) / 2, cy = 1385;
    ctx.fillStyle = C.paper; roundRect(ctx, cx, cy, card, card, 28); ctx.fill();
    var qr = document.createElement("canvas");
    H.qr.draw(qr, new URL("./", location.href).href, { ecc: "M", scale: 8, margin: 2, dark: C.plum, light: C.paper });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qr, cx + 14, cy + 14, card - 28, card - 28);
    ctx.imageSmoothingEnabled = true;

    return new Promise(function (resolve, reject) { canvas.toBlob(function (b) { b ? resolve(b) : reject(new Error("toBlob failed")); }, "image/png"); });
  }

  H.renderStory = renderStory;
})();
