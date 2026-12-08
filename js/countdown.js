
(function () {
  "use strict";
  var H = window.HAH, start = Date.parse(H.EVENT.startISO), end = Date.parse(H.EVENT.liveUntilISO);

  /** A pure function of the clock, so it never drifts. */
  function getState(now) {
    now = now == null ? Date.now() : now;
    var diff = start - now;
    if (diff > 0) {
      var s = Math.floor(diff / 1000);
      return { phase: "before", days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
    }
    return { phase: now <= end ? "live" : "after" };
  }
  function onTick(cb) { cb(getState()); return setInterval(function () { cb(getState()); }, 1000); }
  H.countdown = { getState: getState, onTick: onTick, pad2: function (n) { return String(n).padStart(2, "0"); } };
})();
