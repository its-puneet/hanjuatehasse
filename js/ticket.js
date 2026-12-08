
(function () {
  "use strict";
  var H = window.HAH, E = H.EVENT, ui = H.ui;
  var $ = function (id) { return document.getElementById(id); };

  var DEMO = { code: "HAH-A2B3C4", name: "Your Name Here", genre: "Poetry", handle: "your.handle", slot: "Around 1:30 PM", photo: "",
    about: "This is where a short bio goes. Your photo sits in the frame beside your name." };

  function showError(msg) {
    $("state-loading").hidden = true;
    if (msg) $("error-text").textContent = msg;
    $("state-error").hidden = false;
  }

  function countdownText() {
    var s = H.countdown.getState();
    if (s.phase === "before") return "Doors open in " + s.days + "d " + s.hours + "h " + s.minutes + "m";
    return s.phase === "live" ? "The mic is live. See you inside." : "Thank you for being part of it.";
  }

  async function init() {
    var hash = location.hash.slice(1), isDemo = hash === "demo", t;
    if (isDemo) t = DEMO;
    else {
      try { t = await H.data.decode(hash); }
      catch (e) { return showError(e.reason === "unsupported" ? "This browser is too old to open the ticket. Update it, or open the link in Chrome or Safari." : "This ticket link looks incomplete. Ask Tribe & Toast to send it again."); }
    }

    // All text goes in through textContent, never innerHTML. The photo only ever comes from validated base64.
    $("t-name").textContent = t.name;
    $("t-genre").textContent = t.genre;
    $("t-about").textContent = t.about; $("t-about").hidden = !t.about;
    if (t.handle) { $("t-handle").textContent = "@" + t.handle; $("t-handle").hidden = false; }
    if (t.slot) { $("t-slot").textContent = t.slot; $("t-slot-row").hidden = false; }
    $("t-code").textContent = t.code;
    if (t.photo) {
      $("t-photo").src = "data:image/jpeg;base64," + t.photo;
      $("t-photo").alt = "Photo of " + t.name;
      $("t-photo").hidden = false; $("t-photo-ph").hidden = true;
    }
    $("demo-note").hidden = !isDemo;
    document.title = t.name + " | Hanju ate Hasse";

    // The QR carries the ticket details (without the photo, to keep the code easy to scan).
    try {
      var qrLink = isDemo ? location.href : await H.data.ticketLink(t, { photo: false });
      H.qr.draw($("t-qr"), qrLink, { ecc: "L", scale: 6, margin: 3 });
    } catch (e) { $("t-qr").hidden = true; }

    var tick = function () { $("t-countdown").textContent = countdownText(); };
    tick(); setInterval(tick, 30000);

    $("state-loading").hidden = true; $("ticket").hidden = false; $("actions").hidden = false;
    ui.tilt($("ticket"), 9);
    $("btn-calendar").addEventListener("click", ui.downloadCalendar);
    $("btn-copy").addEventListener("click", function () { ui.copyText(location.href); });
    setupStory(t);
  }

  function setupStory(t) {
    var dialog = $("story-dialog"), blob = null, objectUrl = null;
    var file = function () { return new File([blob], "hanju-ate-hasse-story.png", { type: "image/png" }); };
    var canShare = function () { return !!(blob && navigator.canShare && navigator.canShare({ files: [file()] })); };

    $("btn-story").addEventListener("click", async function () {
      var btn = $("btn-story");
      btn.disabled = true; btn.textContent = "Making your story...";
      try {
        blob = await H.renderStory(t);
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = URL.createObjectURL(blob);
        $("story-img").src = objectUrl;
        $("story-share").hidden = !canShare();
        $("story-open-ig").hidden = !/android|iphone|ipad/i.test(navigator.userAgent);
        dialog.showModal();
      } catch (e) { ui.toast("Could not make the story image. Try again."); }
      finally { btn.disabled = false; btn.textContent = "Share to Instagram story"; }
    });
    // Share is its own tap, so the browser still counts it as a user gesture.
    $("story-share").addEventListener("click", async function () {
      try { await navigator.share({ files: [file()], title: E.title, text: "I'm performing at " + E.title + " on " + E.shortDate + "." }); }
      catch (e) { if (!e || e.name !== "AbortError") ui.toast("Sharing did not work. Save the image instead."); }
    });
    $("story-save").addEventListener("click", function () { ui.saveBlob(blob, "hanju-ate-hasse-story.png"); ui.toast("Image saved. Add it to your story from your gallery."); });
    $("story-close").addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });
  }

  window.addEventListener("hashchange", function () { location.reload(); });
  init();
})();
