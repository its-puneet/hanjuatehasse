
/* Ticket data: validation, and the "ticket lives in the link" format.
   Everything that arrives from a URL or an imported file is untrusted, so decode() re-validates every field. */
(function () {
  "use strict";
  var H = (typeof window !== "undefined" ? (window.HAH = window.HAH || {}) : (globalThis.HAH = globalThis.HAH || {}));

  var GENRES = ["Poetry", "Shayari", "Singing", "Instrumental", "Stand-up comedy", "Storytelling", "Rap", "Something else"];
  var LIMITS = { name: 40, about: 160, handle: 30, slot: 30 };
  var PHOTO_MAX = 7000;                       // base64 characters of the 96px JPEG
  var CODE_RE = /^HAH-[A-Z2-9]{6}$/;
  var PHOTO_RE = /^[A-Za-z0-9+/]+={0,2}$/;
  var BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g; // control + bidi-override chars

  function clean(v, multiline) {
    var s = String(v == null ? "" : v).normalize("NFC").replace(BAD, "");
    s = multiline ? s.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n") : s.replace(/[\r\n\t]+/g, " ");
    return s.trim();
  }

  function makeCode() {
    var alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", bytes = new Uint8Array(6), out = "HAH-";
    crypto.getRandomValues(bytes);
    for (var i = 0; i < 6; i++) out += alphabet[bytes[i] % alphabet.length];
    return out;
  }

  /** Returns {value} or {error}. */
  function validate(input) {
    if (!input || typeof input !== "object") return { error: "Invalid ticket." };
    var name = clean(input.name);
    if (!name || name.length > LIMITS.name) return { error: "Name must be 1 to " + LIMITS.name + " characters." };
    if (GENRES.indexOf(input.genre) === -1) return { error: "Pick a genre from the list." };
    var about = clean(input.about, true);
    if (about.length > LIMITS.about) return { error: "About must be " + LIMITS.about + " characters or fewer." };
    var handle = clean(input.handle).replace(/^@/, "");
    if (handle && !/^[A-Za-z0-9._]{1,30}$/.test(handle)) return { error: "Instagram handle can only use letters, numbers, dots and underscores." };
    var slot = clean(input.slot);
    if (slot.length > LIMITS.slot) return { error: "Slot must be " + LIMITS.slot + " characters or fewer." };
    var photo = typeof input.photo === "string" ? input.photo : "";
    if (photo && (photo.length > PHOTO_MAX || !PHOTO_RE.test(photo))) photo = "";
    return { value: { name: name, genre: input.genre, about: about, handle: handle, slot: slot, photo: photo } };
  }

  /* ---- base64url + optional deflate ---- */
  function toB64u(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function fromB64u(str) {
    var s = str.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function deflate(bytes) {
    var cs = new CompressionStream("deflate-raw"), w = cs.writable.getWriter();
    w.write(bytes); w.close();
    return new Response(cs.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  /** Inflate with a hard output cap, so a crafted link cannot expand into something huge. */
  async function inflate(bytes, max) {
    var ds = new DecompressionStream("deflate-raw"), w = ds.writable.getWriter();
    w.write(bytes).catch(function () {}); w.close().catch(function () {});
    var reader = ds.readable.getReader(), chunks = [], total = 0;
    for (;;) {
      var r = await reader.read();
      if (r.done) break;
      total += r.value.length;
      if (total > max) { reader.cancel(); throw new Error("too big"); }
      chunks.push(r.value);
    }
    var out = new Uint8Array(total), off = 0;
    chunks.forEach(function (c) { out.set(c, off); off += c.length; });
    return out;
  }

  /** ticket: {code,name,genre,about,handle,slot,photo}. Returns a string for the part after '#'. */
  async function encode(t, opts) {
    var withPhoto = !opts || opts.photo !== false;
    var arr = [1, t.code, t.name, GENRES.indexOf(t.genre), t.about || "", t.handle || "", t.slot || ""];
    if (withPhoto && t.photo) arr.push(t.photo);
    var raw = new TextEncoder().encode(JSON.stringify(arr)), prefix = "0", bytes = raw;
    if (typeof CompressionStream === "function") {
      try { var z = await deflate(raw); if (z.length < raw.length) { prefix = "1"; bytes = z; } } catch (e) { /* send uncompressed */ }
    }
    return prefix + "." + toB64u(bytes);
  }

  /** Returns a validated ticket, or throws an Error whose .reason is "unsupported" or "invalid". */
  async function decode(str) {
    var fail = function (reason) { var e = new Error(reason); e.reason = reason; return e; };
    var m = /^([01])\.([A-Za-z0-9_-]{8,20000})$/.exec(str || "");
    if (!m) throw fail("invalid");
    try {
      var bytes = fromB64u(m[2]);
      if (m[1] === "1") {
        if (typeof DecompressionStream !== "function") throw fail("unsupported");
        bytes = await inflate(bytes, 30000);
      }
      var arr = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (!Array.isArray(arr) || arr[0] !== 1 || arr.length < 7 || arr.length > 8) throw fail("invalid");
      if (typeof arr[1] !== "string" || !CODE_RE.test(arr[1])) throw fail("invalid");
      if (!Number.isInteger(arr[3]) || arr[3] < 0 || arr[3] >= GENRES.length) throw fail("invalid");
      var res = validate({ name: arr[2], genre: GENRES[arr[3]], about: arr[4], handle: arr[5], slot: arr[6], photo: arr[7] });
      if (res.error) throw fail("invalid");
      res.value.code = arr[1];
      return res.value;
    } catch (e) {
      throw e.reason ? e : fail("invalid");
    }
  }

  /** Builds an absolute link to the ticket page, relative to whichever page is calling. */
  async function ticketLink(t, opts) {
    return new URL("ticket.html", location.href).href + "#" + (await encode(t, opts));
  }

  var api = { GENRES: GENRES, LIMITS: LIMITS, PHOTO_MAX: PHOTO_MAX, CODE_RE: CODE_RE, clean: clean, makeCode: makeCode, validate: validate, encode: encode, decode: decode, ticketLink: ticketLink };
  H.data = api;
})();
