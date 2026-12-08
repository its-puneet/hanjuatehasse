


(function () {
  "use strict";
  var H = window.HAH, E = H.EVENT;
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  var canvas = document.getElementById("scene");
  if (!H.initScene(canvas)) canvas.remove(); // no WebGL: the gradient background still looks fine

  /* ---- countdown with rolling digits ---- */
  var clock = document.getElementById("countdown"), msg = document.getElementById("countdown-msg"), nums = {}, lastLabel = "";
  ["days", "hours", "minutes", "seconds"].forEach(function (u) { nums[u] = clock.querySelector('[data-unit="' + u + '"]'); });

  function setNum(box, value) {
    var cur = box.firstElementChild;
    if (cur.textContent === value) return;
    if (!reduce && cur.textContent !== "--") {
      var out = document.createElement("span");          // the old digits slide up and away
      out.className = "cd__out"; out.setAttribute("aria-hidden", "true"); out.textContent = cur.textContent;
      box.appendChild(out);
      var drop = function () { if (out.parentNode) out.remove(); };
      out.addEventListener("animationend", drop); setTimeout(drop, 900);
    }
    cur.textContent = value;
    cur.classList.remove("cd__in"); void cur.offsetWidth; cur.classList.add("cd__in"); // the new digits rise in
  }

  H.countdown.onTick(function (s) {
    if (s.phase === "before") {
      clock.hidden = false; msg.hidden = true;
      var p = H.countdown.pad2;
      setNum(nums.days, p(s.days)); setNum(nums.hours, p(s.hours)); setNum(nums.minutes, p(s.minutes)); setNum(nums.seconds, p(s.seconds));
      var label = "Starts in " + s.days + " days, " + s.hours + " hours and " + s.minutes + " minutes";
      if (label !== lastLabel) { clock.setAttribute("aria-label", label); lastLabel = label; }
    } else {
      clock.hidden = true; msg.hidden = false;
      msg.textContent = s.phase === "live" ? "The mic is live at " + E.venue + " right now. Come on in." : "The mic has gone quiet for this one. Thank you to everyone who showed up.";
    }
  });

  /* ---- header turns to frosted glass after the first scroll ---- */
  var head = document.getElementById("site-head"), scrolled = false;
  function onScroll() { var s = window.scrollY > 24; if (s !== scrolled) { scrolled = s; head.classList.toggle("scrolled", s); } }
  window.addEventListener("scroll", onScroll, { passive: true }); onScroll();

  /* ---- reveal on scroll, staggered inside groups ---- */
  document.querySelectorAll("[data-stagger]").forEach(function (group) {
    Array.prototype.forEach.call(group.children, function (child, i) { child.style.setProperty("--d", (i * 0.14).toFixed(2) + "s"); });
  });
  var items = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) {
          var t = en.target; t.classList.add("in"); io.unobserve(t);
          setTimeout(function () { t.style.setProperty("--d", "0s"); }, 1800); // stagger is only for the entrance; tilt should respond at once
        } });
    }, { threshold: 0.18, rootMargin: "0px 0px -6% 0px" });
    items.forEach(function (el) { io.observe(el); });
  } else items.forEach(function (el) { el.classList.add("in"); });

  /* ---- 3D tilt ---- */
  H.ui.tilt(document.querySelector(".hero"), 4);
  document.querySelectorAll(".stub").forEach(function (el) { H.ui.tilt(el, 7); });
  document.querySelectorAll("[data-calendar]").forEach(function (b) { b.addEventListener("click", H.ui.downloadCalendar); });
})();
