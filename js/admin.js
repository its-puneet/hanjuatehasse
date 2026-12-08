
(function () {
  "use strict";
  var H = window.HAH, D = H.data, ui = H.ui;
  var $ = function (id) { return document.getElementById(id); };
  var KEYS = { auth: "hah.auth.v1", data: "hah.tickets.v1", session: "hah.session.v1", lock: "hah.lock.v1" };
  var ITER = 310000, SESSION_MS = 8 * 3600 * 1000;
  var tickets = [], editingCode = null, confirmAction = null, mode = "login", enter = {};

  /* ---------- helpers ---------- */
  function el(tag, opts) {
    var n = document.createElement(tag); opts = opts || {};
    if (opts.className) n.className = opts.className;
    if (opts.text !== undefined) n.textContent = opts.text;           // text only, so ticket data can never inject markup
    if (opts.attrs) Object.keys(opts.attrs).forEach(function (k) { n.setAttribute(k, opts.attrs[k]); });
    for (var i = 2; i < arguments.length; i++) n.appendChild(arguments[i]);
    return n;
  }
  function showError(node, msg) { node.textContent = msg; node.hidden = !msg; }
  var b64 = function (u8) { var s = ""; u8.forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s); };
  var unb64 = function (s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function save(key, val) { localStorage.setItem(key, JSON.stringify(val)); }

  /* ---------- sign-in: your own username and password, kept as a salted hash ---------- */
  async function derive(password, salt, iterations) {
    var key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: iterations }, key, 256));
  }
  function sameBytes(a, b) { if (a.length !== b.length) return false; var d = 0; for (var i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }

  async function createAccount(user, pass) {
    var salt = crypto.getRandomValues(new Uint8Array(16));
    save(KEYS.auth, { v: 1, u: user, s: b64(salt), h: b64(await derive(pass, salt, ITER)), i: ITER });
  }
  async function checkLogin(user, pass) {
    var a = load(KEYS.auth);
    if (!a) return false;
    var hash = await derive(pass, unb64(a.s), a.i);
    var passOk = sameBytes(hash, unb64(a.h)), userOk = user.trim().toLowerCase() === String(a.u).toLowerCase();
    return passOk && userOk;
  }
  var sessionValid = function () { var exp = Number(sessionStorage.getItem(KEYS.session)); return exp > Date.now(); };
  var startSession = function () { sessionStorage.setItem(KEYS.session, String(Date.now() + SESSION_MS)); };

  function lockedFor() { var l = load(KEYS.lock); return l && l.until > Date.now() ? Math.ceil((l.until - Date.now()) / 1000) : 0; }
  function recordFailure() {
    var l = load(KEYS.lock) || { n: 0, until: 0 }; l.n += 1;
    if (l.n % 5 === 0) l.until = Date.now() + Math.min(15 * 60, 30 * Math.pow(2, l.n / 5 - 1)) * 1000;
    save(KEYS.lock, l);
  }

  function showGate(which, message) {
    mode = which;
    $("app").hidden = true; $("gate").hidden = false;
    var setup = which === "setup";
    $("gate-title").textContent = setup ? "Set up the ticket desk" : "Ticket desk";
    $("gate-intro").textContent = setup
      ? "Choose your own username and password. They stay on this device as a salted hash, never in the site's files."
      : "Sign in to create and manage performer tickets for Hanju ate Hasse.";
    $("g-pass").autocomplete = setup ? "new-password" : "current-password";
    $("g-pass-hint").hidden = !setup; $("g-confirm-row").hidden = !setup; $("g-confirm").required = setup;
    $("gate-btn").textContent = setup ? "Create account" : "Sign in";
    $("btn-forgot").hidden = setup;
    if (setup && !$("g-user").value) $("g-user").value = "admin";
    $("g-pass").value = ""; $("g-confirm").value = "";
    showError($("gate-error"), message || "");
    (setup ? $("g-user") : ($("g-user").value ? $("g-pass") : $("g-user"))).focus();
  }
  function showApp() { $("gate").hidden = true; $("app").hidden = false; tickets = loadTickets(); tickets.forEach(function (t) { enter[t.code] = true; }); render(); }

  $("gate-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var user = $("g-user").value.trim(), pass = $("g-pass").value, btn = $("gate-btn");
    showError($("gate-error"), "");
    if (mode === "setup") {
      if (!/^[A-Za-z0-9._-]{3,32}$/.test(user)) return showError($("gate-error"), "Username must be 3 to 32 letters, numbers, dots, dashes or underscores.");
      if (pass.length < 8) return showError($("gate-error"), "Password must be at least 8 characters.");
      if (pass.toLowerCase() === user.toLowerCase()) return showError($("gate-error"), "Password cannot be the same as the username.");
      if (pass !== $("g-confirm").value) return showError($("gate-error"), "The two passwords do not match.");
      btn.disabled = true;
      try { await createAccount(user, pass); startSession(); showApp(); } catch (err) { showError($("gate-error"), "Could not save your account on this device."); }
      finally { btn.disabled = false; }
      return;
    }
    var wait = lockedFor();
    if (wait) return showError($("gate-error"), "Too many wrong attempts. Try again in " + wait + " seconds.");
    btn.disabled = true;
    try {
      if (await checkLogin(user, pass)) { save(KEYS.lock, { n: 0, until: 0 }); startSession(); showApp(); }
      else { recordFailure(); showError($("gate-error"), "That username and password did not match."); }
    } catch (err) { showError($("gate-error"), "Sign-in failed. Try again."); }
    finally { btn.disabled = false; $("g-pass").value = ""; }
  });

  $("btn-logout").addEventListener("click", function () { sessionStorage.removeItem(KEYS.session); tickets = []; showGate("login"); });
  $("btn-forgot").addEventListener("click", function () {
    askConfirm("Reset this device?", "This deletes the admin account and every ticket saved in this browser, so you can start again. Tickets you already sent keep working, because each link carries its own details.", "Reset and start over", function () {
      [KEYS.auth, KEYS.data, KEYS.lock].forEach(function (k) { localStorage.removeItem(k); }); sessionStorage.removeItem(KEYS.session);
      $("g-user").value = ""; showGate("setup");
    });
  });

  /* ---------- ticket storage ---------- */
  function loadTickets() {
    var raw = load(KEYS.data), out = [];
    (Array.isArray(raw) ? raw : []).forEach(function (r) {
      var res = D.validate(r);
      if (res.error || !D.CODE_RE.test(String(r.code))) return;
      res.value.code = r.code; res.value.checkedIn = r.checkedIn === true; res.value.createdAt = typeof r.createdAt === "string" ? r.createdAt.slice(0, 30) : "";
      out.push(res.value);
    });
    return out;
  }
  function persist() {
    try { save(KEYS.data, tickets); return true; }
    catch (e) { ui.toast("This browser has no room to save. Back up, then remove some photos."); return false; }
  }

  /* ---------- list ---------- */
  function render() {
    var q = $("q").value.trim().toLowerCase(), g = $("genre-filter").value;
    $("s-total").textContent = String(tickets.length);
    $("s-in").textContent = String(tickets.filter(function (t) { return t.checkedIn; }).length);
    $("s-photo").textContent = String(tickets.filter(function (t) { return t.photo; }).length);
    var counts = {}; tickets.forEach(function (t) { counts[t.genre] = (counts[t.genre] || 0) + 1; });
    var top = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
    $("s-genre").textContent = top ? top + " (" + counts[top] + ")" : "None yet";

    var shown = tickets.filter(function (t) {
      return (!g || t.genre === g) && (!q || [t.name, t.handle, t.code, t.slot].some(function (v) { return (v || "").toLowerCase().indexOf(q) !== -1; }));
    });
    $("rows").replaceChildren.apply($("rows"), shown.map(function (t, i) { var li = rowFor(t); if (enter[t.code]) { li.classList.add("row--enter"); li.style.setProperty("--i", Math.min(i, 12)); } return li; }));
    enter = {};
    $("empty").hidden = shown.length > 0;
    $("btn-sample").hidden = tickets.length > 0;
    $("empty-text").textContent = tickets.length ? "No tickets match that search. Clear it or pick All genres." : "No tickets yet. Choose New ticket to add your first performer.";
  }

  function avatar(t, large) {
    var box = el("div", { className: "avatar" + (large ? " avatar--lg" : "") });
    if (t.photo) { var img = el("img", { attrs: { alt: "", width: "96", height: "96" } }); img.src = "data:image/jpeg;base64," + t.photo; box.appendChild(img); }
    else {
      var ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 96 96"); svg.setAttribute("class", "avatar__ph"); svg.setAttribute("aria-hidden", "true");
      var c = document.createElementNS(ns, "circle"); c.setAttribute("cx", "48"); c.setAttribute("cy", "36"); c.setAttribute("r", "17");
      var p = document.createElementNS(ns, "path"); p.setAttribute("d", "M14 96c0-20 15-34 34-34s34 14 34 34z");
      svg.appendChild(c); svg.appendChild(p); box.appendChild(svg);
    }
    return box;
  }

  function rowFor(t) {
    var tags = el("div", { className: "row__tags" }, el("span", { className: "pill", text: t.genre }));
    if (t.checkedIn) tags.appendChild(el("span", { className: "pill pill--in", text: "Checked in" }));
    var meta = [t.code, t.handle ? "@" + t.handle : "", t.slot].filter(Boolean).join(", ");
    var info = el("div", {}, el("p", { className: "row__name", text: t.name }), el("p", { className: "row__meta", text: meta }), tags);
    var about = el("p", { className: "row__meta", text: t.about || "No bio added." });
    function btn(label, fn, cls) { var b = el("button", { className: cls || "btn btn--ghost btn--small", text: label, attrs: { type: "button" } }); b.addEventListener("click", fn); return b; }
    var actions = el("div", { className: "row__actions" },
      btn(t.checkedIn ? "Undo check-in" : "Check in", function () { toggleCheckIn(t); }, t.checkedIn ? "btn btn--ghost btn--small" : "btn btn--tear btn--small"),
      btn("Link and QR", function () { openQr(t); }),
      btn("Edit", function () { openEditor(t); }),
      btn("Delete", function () { askConfirm("Delete this ticket?", "This removes " + t.name + "'s ticket from the desk. A link you already sent still opens, because it carries its own details. Back up first if you may need the record.", "Delete ticket", function () { tickets = tickets.filter(function (x) { return x.code !== t.code; }); if (persist()) { render(); ui.toast("Ticket deleted"); } }); })
    );
    var li = el("li", { className: "row" }, avatar(t, false), info, about, actions);
    li.dataset.checked = String(!!t.checkedIn);
    return li;
  }

  function toggleCheckIn(t) {
    t.checkedIn = !t.checkedIn;
    if (persist()) { render(); ui.toast(t.checkedIn ? t.name + " checked in" : "Check-in undone"); }
  }

  /* ---------- editor ---------- */
  var genreSelect = $("f-genre"), photoData = "";
  D.GENRES.forEach(function (g) { genreSelect.appendChild(el("option", { text: g, attrs: { value: g } })); $("genre-filter").appendChild(el("option", { text: g, attrs: { value: g } })); });

  function setPhotoPreview(b64Data) {
    photoData = b64Data || "";
    $("f-photo-img").hidden = !photoData; $("f-photo-ph").hidden = !!photoData; $("f-photo-clear").hidden = !photoData;
    if (photoData) $("f-photo-img").src = "data:image/jpeg;base64," + photoData;
  }
  $("f-photo-clear").addEventListener("click", function () { setPhotoPreview(""); $("f-photo").value = ""; });

  /** Crops to a centred square, shrinks to 96px and keeps lowering quality until it is small enough for a link. */
  async function photoFromFile(file) {
    if (!/^image\//.test(file.type) || file.size > 15 * 1024 * 1024) throw new Error("Choose an image file under 15 MB.");
    var bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { bmp = await createImageBitmap(file); }
    var c = document.createElement("canvas"); c.width = c.height = 96;
    var ctx = c.getContext("2d"), s = Math.min(bmp.width, bmp.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 96, 96);
    var out = "";
    [0.7, 0.6, 0.5, 0.4, 0.3].some(function (q) { out = c.toDataURL("image/jpeg", q).split(",")[1]; return out.length <= D.PHOTO_MAX - 500; });
    return out;
  }
  $("f-photo").addEventListener("change", async function (e) {
    var f = e.target.files[0]; if (!f) return;
    try { setPhotoPreview(await photoFromFile(f)); showError($("editor-error"), ""); }
    catch (err) { showError($("editor-error"), err.message || "Could not read that image."); }
  });

  function updateCount() { $("about-count").textContent = $("f-about").value.length + " of " + D.LIMITS.about; }
  $("f-about").addEventListener("input", updateCount);

  function openEditor(t) {
    editingCode = t ? t.code : null;
    $("editor-h").textContent = t ? "Edit ticket" : "New ticket";
    $("f-name").value = t ? t.name : ""; genreSelect.value = t ? t.genre : D.GENRES[0];
    $("f-about").value = t ? t.about : ""; $("f-handle").value = t ? t.handle : ""; $("f-slot").value = t ? t.slot : "";
    $("f-photo").value = ""; setPhotoPreview(t ? t.photo : ""); showError($("editor-error"), ""); updateCount();
    $("editor").showModal(); $("f-name").focus();
  }
  $("btn-new").addEventListener("click", function () { openEditor(null); });
  $("editor-cancel").addEventListener("click", function () { $("editor").close(); });

  $("editor-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var res = D.validate({ name: $("f-name").value, genre: genreSelect.value, about: $("f-about").value, handle: $("f-handle").value, slot: $("f-slot").value, photo: photoData });
    if (res.error) return showError($("editor-error"), res.error);
    var saved;
    if (editingCode) {
      saved = tickets.filter(function (t) { return t.code === editingCode; })[0];
      Object.keys(res.value).forEach(function (k) { saved[k] = res.value[k]; });
    } else {
      var code; do { code = D.makeCode(); } while (tickets.some(function (t) { return t.code === code; }));
      saved = res.value; saved.code = code; saved.checkedIn = false; saved.createdAt = new Date().toISOString();
      tickets.unshift(saved); enter[saved.code] = true;
    }
    if (!persist()) return;
    $("editor").close(); render();
    if (editingCode) ui.toast("Ticket saved"); else openQr(saved); // new tickets go straight to the link so it can be sent
  });

  $("btn-sample").addEventListener("click", function () {
    var t = D.validate({ name: "Sample Performer", genre: "Poetry", about: "A short bio goes here. Replace this sample with a real performer.", handle: "sample.performer", slot: "Around 1:30 PM" }).value;
    t.code = D.makeCode(); t.checkedIn = false; t.createdAt = new Date().toISOString();
    tickets.unshift(t); enter[t.code] = true; if (persist()) render();
  });

  /* ---------- link + QR ---------- */
  async function openQr(t) {
    try {
      var full = await D.ticketLink(t), lite = await D.ticketLink(t, { photo: false });
      $("qr-who").textContent = t.name + ", " + t.genre + ". Anyone with this link can open this ticket, so send it only to " + t.name + ".";
      $("qr-link").value = full; $("qr-open").href = full;
      $("qr-note").textContent = t.photo ? "The link carries the photo. The QR code opens the same ticket without the photo, which keeps it easy to scan." : "No photo yet, so the ticket shows a placeholder. Edit the ticket to add one, then send the new link.";
      $("qr-canvas").dataset.name = "ticket-" + t.code;
      H.qr.draw($("qr-canvas"), lite, { ecc: "L", scale: 8, margin: 4 });
      $("qr-share").hidden = !navigator.share;
      $("qr-dialog").showModal();
    } catch (e) { ui.toast("Could not build the link. Try again."); }
  }
  $("qr-close").addEventListener("click", function () { $("qr-dialog").close(); });
  $("qr-copy").addEventListener("click", function () { ui.copyText($("qr-link").value); });
  $("qr-link").addEventListener("focus", function (e) { e.target.select(); });
  $("qr-share").addEventListener("click", function () { navigator.share({ title: "Your Hanju ate Hasse ticket", url: $("qr-link").value }).catch(function () {}); });
  $("qr-download").addEventListener("click", function () { $("qr-canvas").toBlob(function (b) { if (b) ui.saveBlob(b, ($("qr-canvas").dataset.name || "ticket-qr") + ".png"); }, "image/png"); });

  /* ---------- confirm dialog ---------- */
  function askConfirm(title, text, okLabel, action) {
    $("confirm-h").textContent = title; $("confirm-text").textContent = text; $("confirm-ok").textContent = okLabel;
    confirmAction = action; $("confirm-dialog").showModal();
  }
  $("confirm-cancel").addEventListener("click", function () { $("confirm-dialog").close(); });
  $("confirm-ok").addEventListener("click", function () { var a = confirmAction; confirmAction = null; $("confirm-dialog").close(); if (a) a(); });

  /* ---------- backup, restore, CSV ---------- */
  $("btn-backup").addEventListener("click", function () {
    var blob = new Blob([JSON.stringify({ app: "hanju-ate-hasse", version: 1, exportedAt: new Date().toISOString(), tickets: tickets })], { type: "application/json" });
    ui.saveBlob(blob, "hanju-ate-hasse-backup.json"); ui.toast("Backup saved to your downloads");
  });
  $("btn-restore").addEventListener("click", function () { $("restore-file").click(); });
  $("restore-file").addEventListener("change", async function (e) {
    var f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      if (f.size > 8 * 1024 * 1024) throw new Error("big");
      var data = JSON.parse(await f.text()), list = data && data.app === "hanju-ate-hasse" && Array.isArray(data.tickets) ? data.tickets : null;
      if (!list) throw new Error("shape");
      var added = 0, updated = 0;
      list.forEach(function (r) {
        var res = D.validate(r); if (res.error || !D.CODE_RE.test(String(r.code))) return;
        res.value.code = r.code; res.value.checkedIn = r.checkedIn === true; res.value.createdAt = typeof r.createdAt === "string" ? r.createdAt.slice(0, 30) : "";
        var i = tickets.findIndex(function (t) { return t.code === r.code; });
        if (i === -1) { tickets.push(res.value); added++; } else { tickets[i] = res.value; updated++; }
        enter[r.code] = true;
      });
      if (persist()) { render(); ui.toast("Restored: " + added + " added, " + updated + " updated"); }
    } catch (err) { ui.toast("That file is not a Hanju ate Hasse backup."); }
  });

  var csvCell = function (v) { var s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }; // stops spreadsheet formula injection
  $("btn-export").addEventListener("click", async function () {
    var rows = [["Code", "Name", "Genre", "Instagram", "Slot", "Checked in", "Created", "Ticket link"]];
    for (var i = 0; i < tickets.length; i++) { var t = tickets[i]; rows.push([t.code, t.name, t.genre, t.handle, t.slot, t.checkedIn ? "yes" : "no", t.createdAt, await D.ticketLink(t)]); }
    ui.saveBlob(new Blob(["\ufeff" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n")], { type: "text/csv;charset=utf-8" }), "hanju-ate-hasse-tickets.csv");
  });

  $("q").addEventListener("input", render);
  $("genre-filter").addEventListener("change", render);
  document.querySelectorAll("dialog").forEach(function (d) { d.addEventListener("click", function (e) { if (e.target === d) d.close(); }); });

  /* ---------- start ---------- */
  (function boot() {
    try { localStorage.setItem("hah.probe", "1"); localStorage.removeItem("hah.probe"); }
    catch (e) { $("gate").hidden = false; $("gate-form").replaceChildren(el("h1", { text: "Browser storage is off" }), el("p", { text: "The ticket desk saves your tickets in this browser. Turn off private browsing or allow site data, then reload." })); return; }
    if (!window.crypto || !crypto.subtle) { $("gate").hidden = false; $("gate-form").replaceChildren(el("h1", { text: "Open this page over https" }), el("p", { text: "Secure password storage only works on a secure address. Open the ticket desk from your Netlify (https) link." })); return; }
    if (!load(KEYS.auth)) showGate("setup");
    else if (sessionValid()) showApp();
    else showGate("login");
  })();
})();
