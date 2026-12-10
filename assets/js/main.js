(() => {
  const SITE = window.SITE || {};
  const PROJECTS = (window.PROJECTS || []).map((p, i) => ({
    aspect: "9:16",
    tools: [],
    ...p,
    id: slugify(p.title) || `work-${i + 1}`,
  }));

  const $ = (sel, root = document) => root.querySelector(sel);
  const canHover = matchMedia("(hover: hover) and (pointer: fine)").matches;

  function slugify(s = "") {
    return s.toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  }
  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "text") node.textContent = v;
      else if (k === "html") node.innerHTML = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else if (v === true) node.setAttribute(k, "");
      else node.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c) node.append(c);
    return node;
  }
  function mutedVideo(p, { autoplay = false, lazy = false } = {}) {
    const v = el("video", {
      muted: true, loop: true, playsinline: true,
      preload: lazy ? "none" : "metadata",
      poster: p.poster,
    });
    v.muted = true; // attribute alone isn't enough for autoplay in some browsers
    // Cards / hero play the short light preview; the full clip only loads in the viewer.
    const src = p.preview || p.src;
    if (lazy) v.dataset.src = src;
    else v.src = src;
    if (autoplay) { v.autoplay = true; autoplayObserver.observe(v); }
    return v;
  }
  // Ambient videos (hero, strip) play only while on screen.
  const autoplayObserver = new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => {
      if (isIntersecting) target.play().catch(() => {});
      else target.pause();
    });
  }, { threshold: 0.1 });
  // Spinner while a video wants to play but doesn't have enough data yet. Every media event
  // re-checks the real state — individual events (e.g. "seeked") don't mean "ready to play".
  function watchLoading(v, host) {
    let t = 0;
    const stuck = () => !v.paused && !v.ended && !v.error && v.readyState < 3; // < HAVE_FUTURE_DATA
    const update = () => {
      if (stuck()) {
        if (!t && !host.classList.contains("loading")) t = setTimeout(() => { t = 0; if (stuck()) host.classList.add("loading"); }, 250);
      } else {
        clearTimeout(t); t = 0;
        host.classList.remove("loading");
      }
    };
    ["loadstart", "play", "waiting", "stalled", "seeking", "seeked", "loadeddata", "canplay", "canplaythrough",
     "playing", "pause", "ended", "error", "emptied", "abort"].forEach((evt) => v.addEventListener(evt, update));
    return el("span", { class: "spinner", "aria-hidden": "true" });
  }

  function loadSrc(v) {
    if (v.dataset.src && !v.src) v.src = v.dataset.src;
  }

  /* ---------- Site text ---------- */
  document.querySelectorAll("[data-site]").forEach((n) => {
    const val = SITE[n.dataset.site];
    if (val) n.textContent = val;
  });
  if (SITE.name) document.title = `${SITE.name} — ${SITE.role || "Portfolio"}`;
  $("#year").textContent = new Date().getFullYear();

  const mail = $("#contactMail");
  if (SITE.email) { mail.textContent = SITE.email; mail.href = `mailto:${SITE.email}`; }

  $("#socials").append(...(SITE.socials || []).map((s) =>
    el("li", {}, el("a", { href: s.url, target: "_blank", rel: "noopener", text: s.label }))));

  /* ---------- Photo, resume, skills ---------- */
  document.querySelectorAll("[data-photo]").forEach((n) => {
    // Above the fold now — load right away, not lazily.
    if (SITE.photo) n.append(el("img", { src: SITE.photo, alt: SITE.name || "", fetchpriority: "high" }));
    else { n.classList.add("no-photo"); n.textContent = (SITE.name || "?").trim().charAt(0).toUpperCase(); }
  });

  function timeline(list, title, sub) {
    return (list || []).filter((x) => x[title]).map((x) => el("li", {}, [
      x.period && el("span", { class: "tl-period", text: x.period }),
      el("strong", { class: "tl-title", text: x[title] }),
      x[sub] && el("span", { class: "tl-sub", text: x[sub] }),
      x.detail && el("p", { class: "tl-detail", text: x.detail }),
    ]));
  }
  const exp = timeline(SITE.experience, "role", "company");
  const edu = timeline(SITE.education, "degree", "school");
  $("#experience").append(...exp);
  $("#education").append(...edu);
  $("#expCol").hidden = !exp.length;
  $("#eduCol").hidden = !edu.length;
  $("#resume").hidden = !exp.length && !edu.length;
  if ($("#resume").hidden) document.querySelector('.nav a[href="#resume"]')?.remove();

  const skillGroups = (SITE.skills || []).filter((g) => g.items?.length);
  $("#skillGroups").append(...skillGroups.map((g) => el("div", { class: "skill-group" }, [
    g.group && el("h3", { class: "label", text: g.group }),
    el("ul", { class: "skill-list" }, g.items.map((s) => el("li", { text: s }))),
  ])));

  /* ---------- Hero + strip ---------- */
  const featured = PROJECTS.filter((p) => p.featured && p.aspect === "9:16");
  const heroPicks = (featured.length >= 3 ? featured : PROJECTS.filter((p) => p.aspect === "9:16")).slice(0, 3);
  // Put the first pick in the centre (2nd child) so it's the front phone.
  [heroPicks[1], heroPicks[0], heroPicks[2]].filter(Boolean).forEach((p) => {
    const v = mutedVideo(p, { autoplay: true });
    const phone = el("div", { class: "phone" }, v);
    phone.append(watchLoading(v, phone));
    $("#heroStack").append(phone);
  });

  const stripItems = (featured.length ? featured : PROJECTS).slice(0, 8);
  const stripTrack = $("#stripTrack");
  // Duplicate enough times to fill wide screens, then twice for the seamless -50% loop.
  const reps = Math.max(1, Math.ceil(12 / stripItems.length));
  const half = Array.from({ length: reps }, () => stripItems).flat();
  [...half, ...half].forEach((p, i) => {
    stripTrack.append(el("button", {
      class: "strip-item",
      "aria-label": `เปิด ${p.title}`,
      tabindex: i < half.length ? null : "-1",
      onclick: () => openViewer(PROJECTS, PROJECTS.indexOf(p)),
    }, p.poster ? el("img", { src: p.poster, alt: "", loading: "lazy" }) : mutedVideo(p, { autoplay: true })));
  });

  /* ---------- Filters + grid ---------- */
  const isLandscape = (p) => p.aspect === "16:9";
  // Which section of the page a clip belongs to: vertical (9:16, 4:5), square (1:1) or horizontal (16:9).
  const groupOf = (p) => (p.aspect === "16:9" ? "h" : p.aspect === "1:1" ? "s" : "v");
  const GROUP_ORDER = ["v", "s", "h"];
  const groups = {
    v: { wrap: $("#groupV"), grid: $("#grid") },
    s: { wrap: $("#groupS"), grid: $("#gridS") },
    h: { wrap: $("#groupH"), grid: $("#gridH") },
  };
  const filtersEl = $("#filters");
  const orientEl = $("#orient");
  const categories = ["All", ...new Set(PROJECTS.map((p) => p.category).filter(Boolean))];
  const state = { cat: "All", orient: "all" };
  let current = PROJECTS;

  function selectChip(container, btn) {
    container.querySelectorAll("button").forEach((c) => c.setAttribute("aria-selected", "false"));
    btn.setAttribute("aria-selected", "true");
  }

  categories.forEach((cat, i) => {
    const count = cat === "All" ? PROJECTS.length : PROJECTS.filter((p) => p.category === cat).length;
    filtersEl.append(el("button", {
      class: "chip", role: "tab",
      "aria-selected": i === 0 ? "true" : "false",
      onclick: (e) => { selectChip(filtersEl, e.currentTarget); state.cat = cat; renderGrid(); },
    }, [cat, el("sup", { text: count })]));
  });

  // Only offer shape buttons for shapes that actually exist, and only if there's more than one.
  const shapes = GROUP_ORDER.filter((g) => PROJECTS.some((p) => groupOf(p) === g));
  const SHAPE_LABEL = { v: "▯ แนวตั้ง", s: "◻ 1:1", h: "▭ แนวนอน" };
  if (shapes.length > 1) {
    [["all", "ทั้งหมด"], ...shapes.map((g) => [g, SHAPE_LABEL[g]])].forEach(([key, label]) => {
      orientEl.append(el("button", {
        role: "tab",
        "aria-selected": key === "all" ? "true" : "false",
        onclick: (e) => { selectChip(orientEl, e.currentTarget); state.orient = key; renderGrid(); },
        text: label,
      }));
    });
  } else {
    orientEl.remove();
  }

  // Touch devices: play the card that's mostly on screen.
  const inViewObserver = canHover ? null : new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => {
      const v = $("video", target);
      if (isIntersecting) { loadSrc(v); v.play().then(() => target.classList.add("playing")).catch(() => {}); }
      else { v.pause(); target.classList.remove("playing"); }
    });
  }, { threshold: 0.65 });

  function renderGrid() {
    const byCat = state.cat === "All" ? PROJECTS : PROJECTS.filter((p) => p.category === state.cat);
    // Viewer swipes through the groups in page order: vertical → 1:1 → horizontal.
    current = [];
    for (const g of GROUP_ORDER) {
      const list = state.orient === "all" || state.orient === g ? byCat.filter((p) => groupOf(p) === g) : [];
      groups[g].wrap.hidden = !list.length;
      renderCards(groups[g].grid, list, current.length);
      current.push(...list);
    }
  }

  function renderCards(grid, list, offset) {
    grid.replaceChildren();
    list.forEach((p, n) => {
      const i = offset + n;
      const video = mutedVideo(p, { lazy: true });
      const card = el("button", {
        class: "card",
        "data-aspect": p.aspect,
        style: `animation-delay:${Math.min(n, 12) * 40}ms`,
        "aria-label": `${p.title} — ${p.category || ""}`,
        onclick: () => openViewer(current, i),
      }, [
        video,
        p.poster && el("img", { src: p.poster, alt: "", loading: "lazy" }),
        p.category && el("span", { class: "card-tag", text: p.category }),
        el("span", { class: "card-play", text: "▶" }),
        el("span", { class: "spinner-slot" }),
        el("span", { class: "card-meta" }, [
          el("span", { class: "card-title", text: p.title }),
          el("span", { class: "card-sub", text: [p.client, p.year].filter(Boolean).join(" · ") }),
        ]),
      ]);
      if (canHover) {
        card.addEventListener("mouseenter", () => {
          loadSrc(video);
          video.play().then(() => card.classList.add("playing")).catch(() => {});
        });
        card.addEventListener("mouseleave", () => {
          video.pause();
          card.classList.remove("playing");
        });
      } else {
        inViewObserver.observe(card);
      }
      card.querySelector(".spinner-slot").replaceWith(watchLoading(video, card));
      grid.append(card);
    });
  }
  renderGrid();

  /* ---------- Viewer ---------- */
  const viewer = $("#viewer");
  const feed = $("#viewerFeed");
  const muteBtn = $("#viewerMute");
  let viewerList = [];
  let active = -1;
  let muted = false;
  let rafId = 0;
  let lastFocus = null;

  const slideObserver = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) setActive(Number(e.target.dataset.index)); });
  }, { root: feed, threshold: 0.6 });

  function buildSlide(p, i, total) {
    const v = el("video", { playsinline: true, loop: true, preload: i === 0 ? "auto" : "metadata", poster: p.poster });
    v.dataset.src = p.src;
    const bar = el("i");
    const time = el("span", { class: "slide-time", text: "0:00 / 0:00" });
    const seek = el("div", {
      class: "slide-progress", role: "slider", tabindex: "0",
      "aria-label": "เลื่อนเวลาวิดีโอ (← → ข้ามทีละ 5 วินาที)", "aria-valuemin": "0", "aria-valuenow": "0",
    }, el("div", { class: "seek-track" }, [bar, el("b", { class: "seek-thumb" })]));
    const slide = el("section", { class: "slide", "data-index": i }, [
      el("div", { class: "slide-media", "data-aspect": p.aspect }, [
        // The frame hugs the video, so the seek bar always sits on the video's bottom edge.
        el("div", { class: "frame" }, [v, el("div", { class: "slide-controls" }, [seek, time])]),
        el("span", { class: "spinner-slot" }),
        el("div", { class: "slide-paused", text: "❚❚" }),
        isLandscape(p) && el("button", {
          class: "slide-fs", "aria-label": "ดูเต็มจอ (F)",
          onclick: () => enterFullscreen(v),
          text: "⤢ เต็มจอ",
        }),
        isLandscape(p) && el("button", {
          class: "slide-fs-exit", "aria-label": "ออกจากเต็มจอ (Esc)",
          onclick: () => exitFallback(),
          text: "✕ ออกจากเต็มจอ",
        }),
      ]),
      el("div", { class: "slide-info" }, [
        el("div", { class: "slide-counter", text: `${String(i + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}` }),
        p.category && el("p", { class: "eyebrow", text: p.category }),
        el("h3", { text: p.title }),
        p.description && el("p", { text: p.description }),
        el("dl", {}, [
          ...(p.client ? [el("dt", { text: "Client" }), el("dd", { text: p.client })] : []),
          ...(p.role ? [el("dt", { text: "Role" }), el("dd", { text: p.role })] : []),
          ...(p.year ? [el("dt", { text: "Year" }), el("dd", { text: p.year })] : []),
        ]),
        p.tools.length && el("div", { class: "tools" }, p.tools.map((t) => el("span", { text: t }))),
        p.link && el("a", { class: "btn btn-ghost", href: p.link, target: "_blank", rel: "noopener", text: "ดูโพสต์ต้นฉบับ ↗" }),
      ]),
    ]);
    // On touch, the first tap while the overlay is hidden only brings it back — it doesn't pause.
    v.addEventListener("pointerdown", (e) => { v._tapWoke = e.pointerType !== "mouse" && viewer.classList.contains("idle"); });
    v.addEventListener("click", () => {
      if (v.controls) return;
      if (v._tapWoke) { v._tapWoke = false; return; }
      togglePlay(slide, v);
    });
    slide.querySelector(".spinner-slot").replaceWith(watchLoading(v, slide));
    slide._video = v;
    slide._bar = bar;
    slide._time = time;
    slide._seek = seek;
    bindSeek(slide);
    return slide;
  }

  function openViewer(list, index) {
    if (!list.length) return;
    lastFocus = document.activeElement;
    viewerList = list;
    active = -1;
    feed.replaceChildren(...list.map((p, i) => buildSlide(p, i, list.length)));
    viewer.hidden = false;
    document.body.classList.add("no-scroll");
    const target = feed.children[index];
    feed.scrollTop = target.offsetTop;
    [...feed.children].forEach((s) => slideObserver.observe(s));
    setActive(index);
    wake();
    $("#viewerClose").focus({ preventScroll: true });
  }

  function closeViewer() {
    clearTimeout(idleTimer);
    viewer.classList.remove("idle");
    exitFallback();
    slideObserver.disconnect();
    cancelAnimationFrame(rafId);
    [...feed.children].forEach((s) => { s._video.pause(); s._video.removeAttribute("src"); s._video.load(); });
    feed.replaceChildren();
    viewer.hidden = true;
    document.body.classList.remove("no-scroll");
    if (location.hash.startsWith("#v/")) history.replaceState(null, "", location.pathname + location.search);
    lastFocus?.focus?.({ preventScroll: true });
  }

  function setActive(i) {
    if (i === active || !feed.children[i]) return;
    exitFallback();
    active = i;
    [...feed.children].forEach((s, idx) => {
      const v = s._video;
      if (Math.abs(idx - i) <= 1) loadSrc(v); // preload neighbours
      // Buffer ahead for the clip you're most likely to swipe to next; keep the rest light.
      v.preload = idx === i || idx === i + 1 ? "auto" : "metadata";
      if (idx !== i) { v.pause(); s.classList.remove("paused"); }
    });
    const slide = feed.children[i];
    const v = slide._video;
    v.muted = muted;
    v.currentTime = 0;
    v.play().catch(() => {
      // Browser blocked audible autoplay — fall back to muted.
      muted = true; v.muted = true; updateMuteBtn();
      v.play().catch(() => slide.classList.add("paused"));
    });
    history.replaceState(null, "", `#v/${viewerList[i].id}`);
    trackProgress(slide);
    wake();
  }

  const fmt = (t) => (Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}` : "0:00");

  function paintProgress(slide) {
    const v = slide._video;
    if (!v.duration) return;
    const pct = (v.currentTime / v.duration) * 100;
    slide._bar.style.width = `${pct}%`;
    slide._seek.style.setProperty("--pct", `${pct}%`);
    slide._seek.setAttribute("aria-valuemax", String(Math.round(v.duration)));
    slide._seek.setAttribute("aria-valuenow", String(Math.round(v.currentTime)));
    slide._time.textContent = `${fmt(v.currentTime)} / ${fmt(v.duration)}`;
  }

  function trackProgress(slide) {
    cancelAnimationFrame(rafId);
    const tick = () => { paintProgress(slide); rafId = requestAnimationFrame(tick); };
    tick();
  }

  // Click or drag anywhere on the bar to seek (mouse and touch). Pauses while dragging, resumes after.
  function bindSeek(slide) {
    const bar = slide._seek;
    const v = slide._video;
    let dragging = false, wasPlaying = false;
    const seekTo = (clientX) => {
      if (!v.duration) return;
      const r = bar.getBoundingClientRect();
      v.currentTime = Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * v.duration;
      paintProgress(slide);
    };
    bar.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      loadSrc(v);
      dragging = true;
      wasPlaying = !v.paused;
      v.pause();
      try { bar.setPointerCapture(e.pointerId); } catch {} // keep getting moves if the finger leaves the bar
      bar.classList.add("dragging");
      seekTo(e.clientX);
      wake(); // stopPropagation above keeps this from reaching the viewer's own listener
    });
    bar.addEventListener("pointermove", (e) => { if (dragging) { seekTo(e.clientX); wake(); } });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      bar.classList.remove("dragging");
      if (wasPlaying) v.play().catch(() => {});
    };
    bar.addEventListener("pointerup", end);
    bar.addEventListener("pointercancel", end);
    bar.addEventListener("click", (e) => e.stopPropagation());
    bar.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      e.stopPropagation();
      skip(slide, e.key === "ArrowRight" ? 5 : -5);
    });
  }

  function skip(slide, secs) {
    const v = slide._video;
    if (!v.duration) return;
    v.currentTime = Math.min(v.duration, Math.max(0, v.currentTime + secs));
    paintProgress(slide);
  }

  /* ---------- auto-hide overlay while watching ---------- */

  const IDLE_MS = 2500;
  let idleTimer = 0;

  // Show text / seek bar / buttons, then fade them out again if the clip keeps playing untouched.
  function wake() {
    viewer.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      const slide = feed.children[active];
      // Stay visible while paused, while scrubbing, or while the seek bar has keyboard focus.
      const busy = !slide || slide._video.paused || slide._seek.classList.contains("dragging")
        || document.activeElement?.matches?.(".slide-progress:focus-visible");
      if (!busy && !viewer.hidden) viewer.classList.add("idle");
    }, IDLE_MS);
  }
  ["pointermove", "pointerdown", "wheel"].forEach((t) => viewer.addEventListener(t, wake, { passive: true }));
  feed.addEventListener("scroll", wake, { passive: true });

  function togglePlay(slide, v) {
    if (v.paused) { v.play().catch(() => {}); slide.classList.remove("paused"); }
    else { v.pause(); slide.classList.add("paused"); }
    wake();
  }

  // Landscape clips: native fullscreen so phones can rotate. If the browser refuses
  // (in-app browsers like LINE/Facebook, embedded webviews), fill the window instead.
  let fallbackSlide = null;

  function enterFullscreen(v) {
    const slide = v.closest(".slide");
    const request = v.requestFullscreen || v.webkitRequestFullscreen;
    if (request) {
      // Some embedded browsers neither grant nor reject the request — don't wait forever.
      const timer = setTimeout(() => {
        if (!(document.fullscreenElement || document.webkitFullscreenElement)) enterFallback(slide);
      }, 1000);
      Promise.resolve(request.call(v))
        .then(() => {
          clearTimeout(timer);
          exitFallback(); // native won after all
          screen.orientation?.lock?.("landscape").catch(() => {});
        })
        .catch(() => { clearTimeout(timer); enterFallback(slide); });
    } else if (v.webkitEnterFullscreen) {
      v.webkitEnterFullscreen(); // iPhone Safari: only the <video> itself can go fullscreen
    } else {
      enterFallback(slide);
    }
  }

  function enterFallback(slide) {
    if (fallbackSlide === slide) return;
    exitFallback();
    fallbackSlide = slide;
    slide.classList.add("fs-fallback");
    slide._video.controls = true;
  }

  function exitFallback() {
    if (!fallbackSlide) return;
    fallbackSlide.classList.remove("fs-fallback");
    fallbackSlide._video.controls = false;
    fallbackSlide = null;
  }

  // Native fullscreen has no custom UI — show the player's own controls while in it.
  ["fullscreenchange", "webkitfullscreenchange"].forEach((evt) =>
    document.addEventListener(evt, () => {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      feed.querySelectorAll("video").forEach((v) => (v.controls = v === fsEl));
      if (!fsEl) screen.orientation?.unlock?.();
    }));

  function go(delta) {
    const next = feed.children[active + delta];
    if (next) feed.scrollTo({ top: next.offsetTop, behavior: "smooth" });
  }

  function updateMuteBtn() {
    muteBtn.textContent = muted ? "🔇" : "🔊";
    muteBtn.setAttribute("aria-pressed", String(muted));
  }
  function toggleMute() {
    muted = !muted;
    const v = feed.children[active]?._video;
    if (v) v.muted = muted;
    updateMuteBtn();
  }
  updateMuteBtn();

  $("#viewerClose").addEventListener("click", closeViewer);
  $("#viewerPrev").addEventListener("click", () => go(-1));
  $("#viewerNext").addEventListener("click", () => go(1));
  muteBtn.addEventListener("click", toggleMute);

  document.addEventListener("keydown", (e) => {
    if (viewer.hidden) return;
    wake();
    const slide = feed.children[active];
    switch (e.key) {
      case "Escape": fallbackSlide ? exitFallback() : closeViewer(); break;
      case "ArrowDown": case "j": e.preventDefault(); go(1); break;
      case "ArrowRight": case "l": e.preventDefault(); if (slide) skip(slide, 5); break;
      case "ArrowLeft": case "h": e.preventDefault(); if (slide) skip(slide, -5); break;
      case "ArrowUp": case "k": e.preventDefault(); go(-1); break;
      case "m": case "M": toggleMute(); break;
      case "f": case "F":
        if (fallbackSlide) exitFallback();
        else if (slide && viewerList[active] && viewerList[active].aspect === "16:9") enterFullscreen(slide._video);
        break;
      case " ":
        if (e.target.tagName === "BUTTON" || e.target.tagName === "A") return;
        e.preventDefault(); if (slide) togglePlay(slide, slide._video); break;
    }
  });

  // Deep link: index.html#v/<project-id-or-1-based-index> opens that video directly.
  const m = location.hash.match(/^#v\/(.+)$/);
  if (m) {
    const key = decodeURIComponent(m[1]);
    const idx = /^\d+$/.test(key) ? Number(key) - 1 : PROJECTS.findIndex((p) => p.id === key);
    if (idx >= 0 && idx < PROJECTS.length) openViewer(PROJECTS, idx);
  }
})();
