/* Two widgets, no dependencies.
 *
 * compare  a draggable split between two frames of the same shot
 * loupe    a magnifier that samples the largest source available, and that
 *          carries the split with it so you magnify the comparison rather
 *          than one side of it
 *
 * Everything keys off `--split` on the .compare element, in percent of the
 * stage width, so the clip, the handle and the lens can never disagree.
 */
(function () {
  "use strict";

  var root = document.documentElement;
  root.classList.add("js-ready");

  var LENS = 190;                 // px, matches --lens in the stylesheet
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)");

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  /* ------------------------------------------------------------- compare */

  function initCompare(box) {
    var stage = box.querySelector(".compare__stage");
    var handle = box.querySelector(".compare__handle");
    var split = parseFloat(box.dataset.split || "50");
    var lens = null;

    function apply(v) {
      split = clamp(v, 0, 100);
      box.style.setProperty("--split", split + "%");
      if (handle) handle.setAttribute("aria-valuenow", Math.round(split));
      if (lens && lens.on) lens.draw();
    }

    function fromPointer(e) {
      var r = stage.getBoundingClientRect();
      apply(((e.clientX - r.left) / r.width) * 100);
    }

    apply(split);

    var dragging = false;

    stage.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".tag")) return;          // the tags snap instead
      dragging = true;
      stage.setPointerCapture(e.pointerId);
      fromPointer(e);
      e.preventDefault();
    });

    stage.addEventListener("pointermove", function (e) {
      if (dragging) fromPointer(e);
    });

    function release(e) {
      if (!dragging) return;
      dragging = false;
      if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
    }
    stage.addEventListener("pointerup", release);
    stage.addEventListener("pointercancel", release);

    // Snap buttons: the fastest way to A/B a detail is to flip the split all
    // the way over and back, rather than hunt for it with the handle.
    Array.prototype.forEach.call(box.querySelectorAll("[data-snap]"), function (btn) {
      btn.addEventListener("click", function () { apply(parseFloat(btn.dataset.snap)); });
    });

    if (handle) {
      handle.addEventListener("keydown", function (e) {
        var step = e.shiftKey ? 10 : 2;
        var next = null;
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = split - step;
        else if (e.key === "ArrowRight" || e.key === "ArrowUp") next = split + step;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = 100;
        else if (e.key === "1") next = 0;
        else if (e.key === "2") next = 100;
        if (next === null) return;
        e.preventDefault();
        apply(next);
      });
    }

    return {
      stage: stage,
      getSplit: function () { return split; },
      attachLens: function (l) { lens = l; }
    };
  }

  /* --------------------------------------------------------------- loupe */

  function initLoupe(box, compare) {
    var stage = box.querySelector(".compare__stage");
    var imgs = box.querySelectorAll(".compare__img");
    var under = box.querySelector(".compare__img--b");
    var over = box.querySelector(".compare__img--a");
    var zoom = parseFloat(box.dataset.zoom || "1") || 1;

    var lens = document.createElement("div");
    lens.className = "loupe";
    var layerB = document.createElement("div");
    layerB.className = "loupe__layer";
    var layerA = document.createElement("div");
    layerA.className = "loupe__layer";
    var rule = document.createElement("div");
    rule.className = "loupe__rule";
    lens.appendChild(layerB);
    lens.appendChild(layerA);
    lens.appendChild(rule);
    stage.appendChild(lens);

    // The magnifier samples data-loupe-src, which for a full-frame figure is a
    // much larger encode than the one on screen -- that is where the extra
    // detail comes from. Sizes are read from a detached Image so lazy-loading
    // the visible <img> cannot leave us with naturalWidth 0.
    var srcW = 0;
    var probes = [];
    Array.prototype.forEach.call(imgs, function (img, i) {
      var url = img.dataset.loupeSrc || img.currentSrc || img.src;
      var probe = new Image();
      probe.decoding = "async";
      probe.onload = function () { if (!srcW) srcW = probe.naturalWidth; };
      probe.src = url;
      probes[i] = url;
      (i === 0 ? layerB : layerA).style.backgroundImage = 'url("' + url + '")';
    });
    if (!over) layerA.style.display = "none";

    var state = { on: false, x: 0, y: 0 };

    function draw() {
      var r = stage.getBoundingClientRect();
      if (!r.width || !srcW) return;

      var m = (srcW / r.width) * zoom;          // source px per CSS px in the lens
      var bg = srcW * zoom;
      var px = -(state.x * m - LENS / 2);
      var py = -(state.y * m - LENS / 2);

      layerB.style.backgroundSize = bg + "px auto";
      layerB.style.backgroundPosition = px + "px " + py + "px";
      layerA.style.backgroundSize = bg + "px auto";
      layerA.style.backgroundPosition = px + "px " + py + "px";

      lens.style.left = state.x + "px";
      lens.style.top = state.y + "px";

      if (over && compare) {
        // Where the page's split line lands inside the lens, in lens pixels.
        var xs = (compare.getSplit() / 100 * r.width - state.x) * m + LENS / 2;
        layerA.style.clipPath = "inset(0 " + clamp(LENS - xs, 0, LENS) + "px 0 0)";
        if (xs >= 0 && xs <= LENS) {
          rule.style.display = "block";
          rule.style.left = xs + "px";
        } else {
          rule.style.display = "none";
        }
      }
    }
    state.draw = draw;

    function show(e) {
      if (!fine.matches) return;
      var r = stage.getBoundingClientRect();
      state.x = clamp(e.clientX - r.left, 0, r.width);
      state.y = clamp(e.clientY - r.top, 0, r.height);
      if (!state.on) { state.on = true; lens.classList.add("is-on"); }
      draw();
    }

    stage.addEventListener("pointerenter", show);
    stage.addEventListener("pointermove", show);
    stage.addEventListener("pointerleave", function () {
      state.on = false;
      lens.classList.remove("is-on");
    });

    if (compare) compare.attachLens(state);
    return state;
  }

  Array.prototype.forEach.call(document.querySelectorAll(".compare"), function (box) {
    var compare = box.hasAttribute("data-compare") ? initCompare(box) : null;
    if (box.hasAttribute("data-loupe")) initLoupe(box, compare);
  });

  /* ------------------------------------------------------------ scrollspy */

  var links = {};
  Array.prototype.forEach.call(document.querySelectorAll("[data-toc-link]"), function (a) {
    links[a.dataset.tocLink] = a;
  });

  var sections = document.querySelectorAll("[data-section]");
  if (sections.length && "IntersectionObserver" in window) {
    var visible = new Set();
    var order = Array.prototype.map.call(sections, function (s) { return s.dataset.section; });

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var id = entry.target.dataset.section;
        if (entry.isIntersecting) visible.add(id); else visible.delete(id);
      });
      var current = order.find(function (id) { return visible.has(id); });
      Object.keys(links).forEach(function (id) {
        if (id === current) links[id].setAttribute("aria-current", "true");
        else links[id].removeAttribute("aria-current");
      });
    }, { rootMargin: "-15% 0px -70% 0px" });

    Array.prototype.forEach.call(sections, function (s) { io.observe(s); });
  }

  /* ---------------------------------------------------------------- theme */

  var toggle = document.querySelector("[data-theme-toggle]");
  if (toggle) {
    var label = toggle.querySelector("[data-theme-label]");
    var modes = ["auto", "light", "dark"];
    var mode = localStorage.getItem("theme") || "auto";

    function paint() {
      if (mode === "auto") root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", mode);
      if (label) label.textContent = mode.charAt(0).toUpperCase() + mode.slice(1);
      try { localStorage.setItem("theme", mode); } catch (e) { /* private mode */ }
    }
    paint();

    toggle.addEventListener("click", function () {
      mode = modes[(modes.indexOf(mode) + 1) % modes.length];
      paint();
    });
  }
})();
