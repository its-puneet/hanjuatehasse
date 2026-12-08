(function () {
  "use strict";
  var H = window.HAH, E = H.EVENT;
  var reduce = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches; };

  /** Pointer-driven 3D tilt; sets --rx/--ry/--mx/--my for the CSS to read. */
  function tilt(el, max) {
    max = max || 8;
    if (reduce()) return;
    el.addEventListener("pointermove", function (e) {
      if (e.pointerType === "touch") return;
      var r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      el.style.setProperty("--ry", ((px - 0.5) * max * 2).toFixed(2) + "deg");
      el.style.setProperty("--rx", ((0.5 - py) * max * 2).toFixed(2) + "deg");
      el.style.setProperty("--mx", (px * 100).toFixed(1) + "%");
      el.style.setProperty("--my", (py * 100).toFixed(1) + "%");
    });
    el.addEventListener("pointerleave", function () { el.style.setProperty("--ry", "0deg"); el.style.setProperty("--rx", "0deg"); });
  }

  function saveBlob(blob, filename) {
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  var stamp = function (d) { return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); };
  function downloadCalendar() {
    var lines = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tribe & Toast//Hanju ate Hasse//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
      "UID:hanju-ate-hasse-2026-12-20@tribeandtoast",
      "DTSTAMP:" + stamp(new Date()),
      "DTSTART:" + stamp(new Date(E.startISO)),
      "DTEND:" + stamp(new Date(E.calendarEndISO)),
      "SUMMARY:" + E.title + " (open mic by " + E.host + ")",
      "LOCATION:" + E.venue + "\\, " + E.city,
      "DESCRIPTION:" + E.tagline + " Hosted by " + E.host + ".",
      "END:VEVENT", "END:VCALENDAR",
    ];
    saveBlob(new Blob([lines.join("\r\n")], { type: "text/calendar" }), "hanju-ate-hasse.ics");
  }

  var timer;
  function toast(message) {
    var el = document.getElementById("toast");
    if (!el) { el = document.createElement("p"); el.id = "toast"; el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.textContent = message;
    requestAnimationFrame(function () { el.classList.add("show"); });
    clearTimeout(timer);
    timer = setTimeout(function () { el.classList.remove("show"); }, 2600);
  }

  function copyText(text) {
    var done = function () { toast("Link copied"); };
    var fail = function () { toast("Copy failed. Select the link and copy it by hand."); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail); else fail();
  }

  /* Dialogs fade out instead of vanishing: close() plays the exit animation first. */
  var nativeClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.close = function (value) {
    var d = this;
    if (!d.open || d.classList.contains("closing") || reduce()) return nativeClose.call(d, value);
    d.classList.add("closing");
    setTimeout(function () { d.classList.remove("closing"); nativeClose.call(d, value); }, 230);
  };
  document.addEventListener("cancel", function (e) { if (e.target instanceof HTMLDialogElement) { e.preventDefault(); e.target.close(); } }, true);

  H.ui = { tilt: tilt, saveBlob: saveBlob, downloadCalendar: downloadCalendar, toast: toast, copyText: copyText };
})();



