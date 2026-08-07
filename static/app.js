/* A slide deck and two figure widgets, no dependencies.
 *
 * compare  a draggable split between two frames of the same shot
 * loupe    a magnifier that samples the largest source available, and that
 *          carries the split with it so you magnify the comparison rather
 *          than one side of it
 * deck     one slide at a time, keyboard first, with an outline overlay
 *
 * Everything the comparison does keys off `--split` on the .compare element,
 * in percent of the stage width, so the clip, the handle and the lens can
 * never disagree.
 */
(function () {
  "use strict";

  var root = document.documentElement;
  root.classList.add("js-ready");

  var LENS = 190;                 // px, matches --lens in the stylesheet
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)");

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  /* The magnifier is a reading mode, not a per-figure setting: flipping it on
   * one shot flips it everywhere, and the choice survives a reload. */
  var LENS_KEY = "loupe";
  var lensOn = true;
  try { lensOn = localStorage.getItem(LENS_KEY) !== "off"; } catch (e) { /* private mode */ }
  var lensSubs = [];

  function setLensOn(v) {
    lensOn = !!v;
    try { localStorage.setItem(LENS_KEY, lensOn ? "on" : "off"); } catch (e) { /* private mode */ }
    lensSubs.forEach(function (fn) { fn(lensOn); });
  }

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
      // The overlay controls act on click; they must not start a drag.
      if (e.target.closest(".tag, .loupe-toggle")) return;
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

    // The explorer swaps both frames underneath the lens; the source width it
    // samples changes with them, so it is re-probed rather than remembered.
    state.setSources = function (bUrl, aUrl, newZoom) {
      if (newZoom) zoom = parseFloat(newZoom) || zoom;
      layerB.style.backgroundImage = 'url("' + bUrl + '")';
      layerA.style.backgroundImage = 'url("' + aUrl + '")';
      srcW = 0;
      var probe = new Image();
      probe.decoding = "async";
      probe.onload = function () {
        srcW = probe.naturalWidth;
        if (state.on) draw();
      };
      probe.src = bUrl;
    };

    var toggle = box.querySelector("[data-loupe-toggle]");
    var last = null;                // last pointer position, so the lens can
                                    // reappear under a stationary cursor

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

    function hide() {
      state.on = false;
      lens.classList.remove("is-on");
    }

    function show(e) {
      if (!lensOn || !fine.matches) return;
      last = { clientX: e.clientX, clientY: e.clientY };
      var r = stage.getBoundingClientRect();
      state.x = clamp(e.clientX - r.left, 0, r.width);
      state.y = clamp(e.clientY - r.top, 0, r.height);
      if (!state.on) { state.on = true; lens.classList.add("is-on"); }
      draw();
    }

    stage.addEventListener("pointerenter", show);
    stage.addEventListener("pointermove", show);
    stage.addEventListener("pointerleave", function () {
      last = null;
      hide();
    });

    function sync(on) {
      box.classList.toggle("is-lens", on);
      if (toggle) toggle.setAttribute("aria-pressed", on ? "true" : "false");
      if (!on) hide();
      else if (last) show(last);
    }
    lensSubs.push(sync);
    sync(lensOn);

    if (toggle) {
      toggle.addEventListener("click", function () { setLensOn(!lensOn); });
    }

    if (compare) compare.attachLens(state);
    return state;
  }

  // Assigned by the deck below; the explorer needs to re-measure the figure
  // after a swap changes the image's shape.
  var relayout = function () {};

  Array.prototype.forEach.call(document.querySelectorAll(".compare"), function (box) {
    var compare = box.hasAttribute("data-compare") ? initCompare(box) : null;
    var lens = box.hasAttribute("data-loupe") ? initLoupe(box, compare) : null;
    var fig = box.closest("[data-explorer]");
    if (fig) initExplorer(fig, box, compare, lens);
  });

  /* ------------------------------------------------------------ explorer */

  /* One widget standing in for every comparison: pick a viewpoint, pick a
   * pairing, and the two frames underneath are swapped for that combination.
   * Only the pairing on screen is ever fetched. */
  function initExplorer(fig, box, compare, lens) {
    var payload = fig.querySelector("[data-explorer-data]");
    if (!payload) return;
    var data;
    try { data = JSON.parse(payload.textContent); } catch (e) { return; }

    var viewSel = fig.querySelector("[data-explorer-view]");
    var pairSel = fig.querySelector("[data-explorer-pair]");
    var imgB = box.querySelector(".compare__img--b");   // right, in flow
    var imgA = box.querySelector(".compare__img--a");   // left, clipped over it
    var tagA = box.querySelector(".tag--a");
    var tagB = box.querySelector(".tag--b");
    var handle = box.querySelector(".compare__handle");

    function apply() {
      var view = data.views[viewSel.selectedIndex];
      var pair = data.pairs[pairSel.selectedIndex];
      if (!view || !pair) return;
      var left = data.urls[view.id][pair.left];
      var right = data.urls[view.id][pair.right];

      // Dimensions first: a crop and a whole frame are different shapes, and
      // the layout has to be right before the bytes land, not after.
      [imgA, imgB].forEach(function (img) {
        img.width = view.w;
        img.height = view.h;
      });
      imgB.src = right[0];
      imgB.dataset.loupeSrc = right[1];
      imgB.alt = pair.right_label + " — " + view.label;
      imgA.src = left[0];
      imgA.dataset.loupeSrc = left[1];
      imgA.alt = pair.left_label + " — " + view.label;

      if (tagA) tagA.textContent = pair.left_short;
      if (tagB) tagB.textContent = pair.right_short;
      if (handle) {
        handle.setAttribute("aria-label", "Reveal " + pair.left_label + " against " + pair.right_label);
      }
      fig.classList.toggle("fig--pixelated", !!view.crop);
      box.dataset.zoom = view.zoom;
      if (lens) lens.setSources(right[1], left[1], view.zoom);
      relayout();
    }

    if (viewSel) viewSel.addEventListener("change", apply);
    if (pairSel) pairSel.addEventListener("change", apply);
  }

  // M flips the magnifier without having to find a button first.
  if (lensSubs.length) {
    document.addEventListener("keydown", function (e) {
      if (e.key !== "m" && e.key !== "M") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target;
      if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return;
      e.preventDefault();
      setLensOn(!lensOn);
    });
  }

  /* ---------------------------------------------------------------- deck */

  var slides = Array.prototype.slice.call(document.querySelectorAll(".slide"));
  var current = 1;

  if (slides.length) {
    var deck = document.getElementById("deck");
    var chrome = document.querySelector("[data-chrome]");
    // The talk ends at the colophon; the appendix past it is reference material,
    // so the counter and the bar measure the talk and stop there.
    var talkCount = parseInt((deck && deck.dataset.talkCount) || "", 10) || slides.length;
    var progress = document.querySelector("[data-progress]");
    var counter = document.querySelector("[data-current]");
    var prevBtn = document.querySelector('[data-nav="prev"]');
    var nextBtn = document.querySelector('[data-nav="next"]');
    var jumps = Array.prototype.slice.call(document.querySelectorAll("[data-goto]"));

    /* -- fitting ------------------------------------------------------- */

    /* A slide that overflows is a worse failure than a slide set slightly
     * small, so dense ones are scaled down until they fit rather than being
     * left to scroll or clip. Figure slides are excluded: the lens does its
     * own arithmetic on getBoundingClientRect and a zoomed ancestor is one
     * more coordinate space than it needs. */
    function fitText(slide) {
      var inner = slide.querySelector(".slide__inner");
      if (!inner) return;
      inner.style.zoom = "";
      var scale = 1;
      for (var i = 0; i < 10 && scale > 0.62; i++) {
        if (inner.scrollHeight <= inner.clientHeight + 1) break;
        scale -= 0.04;
        inner.style.zoom = scale;
      }
    }

    /* The image gets whatever height the heading and caption did not take. */
    function fitFigure(slide) {
      var fig = slide.querySelector(".fig");
      var body = slide.querySelector(".slide__body");
      if (!fig || !body) return;
      // Collapsed first so the measurement can never be contaminated by the
      // size the previous pass chose.
      fig.style.setProperty("--fig-max", "0px");
      // Everything in the figure that is not the image itself -- the caption,
      // and the explorer's two pickers -- is space the image cannot have.
      var taken = 0;
      Array.prototype.forEach.call(fig.children, function (el) {
        if (el.classList.contains("compare") || el.tagName === "SCRIPT") return;
        var cs = window.getComputedStyle(el);
        taken += el.getBoundingClientRect().height +
                 (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
      });
      fig.style.setProperty("--fig-max", Math.max(140, body.clientHeight - taken - 4) + "px");
    }

    function layout() {
      slides.forEach(function (slide) {
        if (slide.classList.contains("slide--figure")) fitFigure(slide);
        else fitText(slide);
      });
    }
    relayout = layout;

    /* -- navigation ---------------------------------------------------- */

    function preload(n) {
      [n - 1, n, n + 1].forEach(function (i) {
        var slide = slides[i - 1];
        if (!slide) return;
        Array.prototype.forEach.call(slide.querySelectorAll("img[loading]"), function (img) {
          img.loading = "eager";
        });
      });
    }

    function goTo(n, push) {
      n = clamp(Math.round(n), 1, slides.length);
      current = n;
      slides.forEach(function (slide, i) {
        slide.classList.toggle("is-current", i === n - 1);
        slide.setAttribute("aria-hidden", i === n - 1 ? "false" : "true");
      });
      var inAppendix = slides[n - 1].hasAttribute("data-appendix");
      if (counter) counter.textContent = slides[n - 1].dataset.num || n;
      if (chrome) chrome.classList.toggle("is-appendix", inAppendix);
      if (progress) progress.style.width = (Math.min(n, talkCount) / talkCount) * 100 + "%";
      if (prevBtn) prevBtn.disabled = n === 1;
      if (nextBtn) nextBtn.disabled = n === slides.length;
      jumps.forEach(function (btn) {
        if (parseInt(btn.dataset.goto, 10) === n) btn.setAttribute("aria-current", "true");
        else btn.removeAttribute("aria-current");
      });
      preload(n);
      var id = slides[n - 1].id;
      if (push !== false && window.location.hash.slice(1) !== id) {
        history.replaceState(null, "", "#" + id);
      }
    }

    function fromHash() {
      var want = decodeURIComponent(window.location.hash.slice(1));
      if (!want) return 1;
      // Accept both a slide id and a section id, so links written against the
      // earlier scrolling build still land somewhere sensible.
      for (var i = 0; i < slides.length; i++) {
        if (slides[i].id === want) return i + 1;
      }
      for (var j = 0; j < slides.length; j++) {
        if (slides[j].dataset.section === want) return j + 1;
      }
      return 1;
    }

    if (prevBtn) prevBtn.addEventListener("click", function () { goTo(current - 1); });
    if (nextBtn) nextBtn.addEventListener("click", function () { goTo(current + 1); });
    window.addEventListener("hashchange", function () { goTo(fromHash(), false); });

    /* -- outline ------------------------------------------------------- */

    var outline = document.querySelector("[data-outline]");
    var outlineOpen = document.querySelector("[data-outline-open]");

    function setOutline(on) {
      if (!outline) return;
      outline.hidden = !on;
      if (outlineOpen) outlineOpen.setAttribute("aria-expanded", on ? "true" : "false");
      if (on) {
        var cur = outline.querySelector('[aria-current="true"]');
        if (cur) cur.focus();
      } else if (outlineOpen) {
        outlineOpen.focus();
      }
    }

    if (outlineOpen) {
      outlineOpen.addEventListener("click", function () { setOutline(outline.hidden); });
    }
    Array.prototype.forEach.call(document.querySelectorAll("[data-outline-close]"), function (b) {
      b.addEventListener("click", function () { setOutline(false); });
    });
    if (outline) {
      outline.addEventListener("click", function (e) {
        if (e.target === outline) setOutline(false);
      });
    }
    jumps.forEach(function (btn) {
      btn.addEventListener("click", function () {
        goTo(parseInt(btn.dataset.goto, 10));
        setOutline(false);
      });
    });

    /* -- keys ---------------------------------------------------------- */

    var NEXT = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, Enter: 1, n: 1, j: 1 };
    var PREV = { ArrowLeft: 1, ArrowUp: 1, PageUp: 1, Backspace: 1, p: 1, k: 1 };

    document.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target;
      if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return;

      if (e.key === "Escape") {
        if (outline && !outline.hidden) { e.preventDefault(); setOutline(false); }
        return;
      }
      if (outline && !outline.hidden) return;

      // A focused split handle owns the arrow keys; it is the only control on
      // a slide for which they mean something else.
      if (t && t.closest && t.closest(".compare__handle") &&
          (e.key === "ArrowLeft" || e.key === "ArrowRight" ||
           e.key === "ArrowUp" || e.key === "ArrowDown" ||
           e.key === "Home" || e.key === "End")) return;

      if (e.key === "o" || e.key === "O") { e.preventDefault(); setOutline(true); return; }
      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        if (document.fullscreenElement) document.exitFullscreen();
        else if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen();
        }
        return;
      }
      if (e.key === "Home") { e.preventDefault(); goTo(1); return; }
      if (e.key === "End") { e.preventDefault(); goTo(slides.length); return; }
      if (NEXT[e.key]) { e.preventDefault(); goTo(current + (e.shiftKey && e.key === " " ? -1 : 1)); return; }
      if (PREV[e.key]) { e.preventDefault(); goTo(current - 1); }
    });

    /* -- swipe --------------------------------------------------------- */

    /* A horizontal drag inside a comparison is the split, not a page turn. */
    var touch = null;
    document.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse") return;
      if (e.target.closest && e.target.closest(".compare__stage, .outline")) return;
      touch = { x: e.clientX, y: e.clientY };
    }, { passive: true });

    document.addEventListener("pointerup", function (e) {
      if (!touch) return;
      var dx = e.clientX - touch.x;
      var dy = e.clientY - touch.y;
      touch = null;
      if (Math.abs(dx) > 60 && Math.abs(dy) < 60) goTo(current + (dx < 0 ? 1 : -1));
    }, { passive: true });

    /* -- go ------------------------------------------------------------ */

    var resizeTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { layout(); }, 120);
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(layout);
    }

    layout();
    goTo(fromHash(), false);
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
