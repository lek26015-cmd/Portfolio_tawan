(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const listEl = $("#list");
  const queueEl = $("#queue");
  const saveState = $("#saveState");
  const drawer = $("#drawer");
  const scrim = $("#scrim");
  const form = $("#form");
  const previewVideo = $("#previewVideo");

  let projects = [];
  let editingKey = null;
  let saveTimer = 0;
  let pendingSave = false;
  let activeUploads = 0;
  const bust = {}; // poster cache-busting per project after a new frame is grabbed

  const keyOf = () => Math.random().toString(36).slice(2, 10);
  const byKey = (k) => projects.find((p) => p._key === k);

  function el(tag, attrs = {}, kids = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of [].concat(kids)) if (c) n.append(c);
    return n;
  }

  async function api(path, opts = {}) {
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  /* ---------- save ---------- */

  function setState(state, text) {
    saveState.dataset.state = state;
    saveState.textContent = text;
  }

  function scheduleSave() {
    pendingSave = true;
    setState("saving", "กำลังบันทึก…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 500);
  }

  async function save() {
    try {
      await api("/api/projects", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(projects),
      });
      pendingSave = false;
      setState("saved", `บันทึกแล้ว ${new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`);
    } catch (e) {
      setState("error", `บันทึกไม่สำเร็จ: ${e.message}`);
    }
  }

  /* ---------- list ---------- */

  function posterUrl(p) {
    return p.poster ? `${p.poster}${bust[p._key] ? `?v=${bust[p._key]}` : ""}` : null;
  }

  function render() {
    $("#count").textContent = `(${projects.length})`;
    if (!projects.length) {
      listEl.replaceChildren(el("li", { class: "empty", text: "ยังไม่มีผลงาน — ลากวิดีโอมาวางด้านบนได้เลย" }));
      return;
    }
    listEl.replaceChildren(...projects.map((p, i) => {
      const vertical = (p.aspect || "9:16") !== "16:9";
      return el("li", { class: "item", "data-key": p._key }, [
        el("button", { class: "thumb", type: "button", "aria-label": "แก้ไข", onclick: () => openEditor(p._key) },
          posterUrl(p) ? el("img", { src: posterUrl(p), alt: "", loading: "lazy" }) : el("span", { text: "▶" })),
        el("div", { class: "item-main", onclick: () => openEditor(p._key) }, [
          el("div", { class: "item-title", text: p.title || "(ไม่มีชื่อ)" }),
          el("div", { class: "item-meta" }, [
            el("span", { class: "tag", text: p.aspect || "9:16" }),
            [p.category, p.client, p.year].filter(Boolean).join(" · ") || "ยังไม่ได้ใส่รายละเอียด",
          ]),
        ]),
        el("div", { class: "item-actions" }, [
          el("button", {
            class: `icon star${p.featured ? " on" : ""}`, type: "button",
            title: vertical ? "ขึ้นหน้าแรก" : "หน้าแรกแสดงเฉพาะงานแนวตั้ง",
            disabled: !vertical,
            "aria-pressed": String(Boolean(p.featured)),
            onclick: () => { p.featured = !p.featured; render(); scheduleSave(); },
            text: "★",
          }),
          el("button", { class: "icon", type: "button", title: "เลื่อนขึ้น", disabled: i === 0, onclick: () => move(i, -1), text: "↑" }),
          el("button", { class: "icon", type: "button", title: "เลื่อนลง", disabled: i === projects.length - 1, onclick: () => move(i, 1), text: "↓" }),
          el("button", { class: "icon", type: "button", title: "แก้ไข", onclick: () => openEditor(p._key), text: "✎" }),
          el("button", { class: "icon del", type: "button", title: "ลบ", onclick: () => confirmDelete(p._key), text: "🗑" }),
        ]),
      ]);
    }));
  }

  function move(i, d) {
    const j = i + d;
    [projects[i], projects[j]] = [projects[j], projects[i]];
    render();
    scheduleSave();
  }

  /* ---------- delete ---------- */

  const dialog = $("#confirmDelete");
  let deletingKey = null;

  function confirmDelete(key) {
    const p = byKey(key);
    deletingKey = key;
    $("#delTitle").textContent = p.title || "งานนี้";
    $("#delFiles").checked = true;
    dialog.showModal();
  }

  dialog.querySelector('button[value="cancel"]').addEventListener("click", (e) => {
    e.preventDefault();
    deletingKey = null;
    dialog.close();
  });
  dialog.querySelector('button[value="ok"]').addEventListener("click", (e) => {
    e.preventDefault();
    const p = byKey(deletingKey);
    const removeFiles = $("#delFiles").checked;
    dialog.close();
    deletingKey = null;
    if (!p) return;
    projects = projects.filter((x) => x !== p);
    if (editingKey === p._key) closeEditor();
    render();
    scheduleSave();
    if (removeFiles) {
      // Only remove files no other project still points at.
      const inUse = new Set(projects.flatMap((x) => [x.src, x.poster, x.preview]));
      // Local files or cloud URLs — the server only deletes ones in our own folder / account.
      const files = [p.src, p.poster, p.preview].filter((f) => f && (f.startsWith("videos/") || /^https?:\/\//.test(f)) && !inUse.has(f));
      if (files.length) api("/api/delete-media", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ files }) }).catch(() => {});
    }
  });

  /* ---------- editor ---------- */

  function openEditor(key, { focusTitle = false } = {}) {
    const p = byKey(key);
    if (!p) return;
    editingKey = key;
    for (const field of form.elements) {
      if (!field.name) continue;
      const v = p[field.name];
      if (field.type === "checkbox") field.checked = Boolean(v);
      else if (field.name === "tools") field.value = (v || []).join(", ");
      else field.value = v ?? (field.name === "aspect" ? "9:16" : "");
    }
    fillCategories(p.category);
    previewVideo.poster = posterUrl(p) || "";
    previewVideo.src = p.src;
    $("#fileInfo").textContent = [p.src, p.poster].filter(Boolean).join("  ·  ");
    drawer.hidden = false;
    scrim.hidden = false;
    document.body.classList.add("lock");
    if (focusTitle || !p.title) {
      // Right after an upload the title is just the filename — select it so typing replaces it.
      const t = form.elements.title;
      t.focus({ preventScroll: true });
      t.select();
      t.scrollIntoView({ block: "center" });
    }
  }

  function closeEditor() {
    editingKey = null;
    previewVideo.pause();
    previewVideo.removeAttribute("src");
    previewVideo.load();
    drawer.hidden = true;
    scrim.hidden = true;
    document.body.classList.remove("lock");
  }

  /* ---------- category dropdown ---------- */

  const catSelect = $("#catSelect");
  const catNew = $("#catNew");
  const NEW = "__new__";

  function fillCategories(current = "") {
    const cats = [...new Set(projects.map((x) => x.category).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "th"));
    catSelect.replaceChildren(
      el("option", { value: "", text: "— ไม่ระบุ —" }),
      ...cats.map((c) => el("option", { value: c, text: c })),
      el("option", { value: NEW, text: "＋ เพิ่มหมวดใหม่…" }),
    );
    catSelect.value = current || "";
    $("#catNewWrap").hidden = true;
    catNew.value = "";
  }

  catSelect.addEventListener("change", () => {
    const p = byKey(editingKey);
    if (!p) return;
    if (catSelect.value === NEW) {
      $("#catNewWrap").hidden = false;
      catNew.focus();
      return;
    }
    $("#catNewWrap").hidden = true;
    p.category = catSelect.value;
    render();
    scheduleSave();
  });

  catNew.addEventListener("input", () => {
    const p = byKey(editingKey);
    if (!p) return;
    p.category = catNew.value.trim();
    render();
    scheduleSave();
  });

  // Enter / leaving the box turns the typed name into a normal option in the list.
  function commitNewCategory() {
    const p = byKey(editingKey);
    if (!p || $("#catNewWrap").hidden || !catNew.value.trim()) return;
    fillCategories(p.category);
  }
  catNew.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); commitNewCategory(); } });
  catNew.addEventListener("blur", commitNewCategory);

  form.addEventListener("input", (e) => {
    const p = byKey(editingKey);
    const f = e.target;
    if (!p || !f.name) return;
    if (f.type === "checkbox") p[f.name] = f.checked;
    else if (f.name === "tools") p.tools = f.value.split(",").map((s) => s.trim()).filter(Boolean);
    else if (f.name === "year") p.year = f.value ? Number(f.value) : "";
    else p[f.name] = f.value.trim();
    if (f.name === "aspect" && p.aspect === "16:9") p.featured = false;
    render();
    scheduleSave();
  });
  form.addEventListener("submit", (e) => e.preventDefault());

  $("#grabPoster").addEventListener("click", async () => {
    const p = byKey(editingKey);
    if (!p) return;
    const btn = $("#grabPoster");
    btn.textContent = "กำลังบันทึกภาพปก…";
    try {
      // The server grabs the frame with ffmpeg — works for local clips and clips on R2 alike.
      const q = new URLSearchParams({ for: p.src, t: previewVideo.currentTime || 0, old: p.poster || "" });
      const { poster } = await api(`/api/poster?${q}`, { method: "PUT" });
      p.poster = poster;
      bust[p._key] = Date.now();
      previewVideo.poster = posterUrl(p);
      render();
      scheduleSave();
      btn.textContent = "✓ ตั้งเป็นภาพปกแล้ว";
    } catch (e) {
      btn.textContent = `ผิดพลาด: ${e.message}`;
    }
    setTimeout(() => (btn.textContent = "📸 ใช้เฟรมนี้เป็นภาพปก"), 1800);
  });

  $("#drawerClose").addEventListener("click", closeEditor);
  scrim.addEventListener("click", closeEditor);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !drawer.hidden && !dialog.open) closeEditor(); });

  /* ---------- upload ---------- */

  let chain = Promise.resolve(); // one file at a time so ffmpeg doesn't hog the machine

  function enqueue(files) {
    const vids = [...files].filter((f) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(f.name));
    const single = vids.length === 1;
    vids.forEach((file) => {
      const bar = el("i");
      const stage = el("span", { class: "q-stage", text: "รอคิว" });
      const li = el("li", {}, [el("div", { class: "q-top" }, [el("span", { class: "q-name", text: file.name }), stage]), el("div", { class: "q-bar" }, bar)]);
      queueEl.append(li);
      activeUploads++;
      chain = chain.then(() => upload(file, { li, bar, stage }, single)).finally(() => activeUploads--);
    });
  }

  function upload(file, ui, openAfter) {
    const compress = $("#compress").checked;
    const fit = document.querySelector('input[name="fit"]:checked')?.value || "pad";
    const url = `/api/upload?name=${encodeURIComponent(file.name)}&compress=${compress ? 1 : 0}&fit=${fit}`;
    const set = (text, pct) => { ui.stage.textContent = text; ui.bar.style.width = `${pct * 100}%`; };

    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", url);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) set(`อัปโหลด ${Math.round((e.loaded / e.total) * 100)}%`, (e.loaded / e.total) * 0.4);
      };
      xhr.onerror = () => { fail(ui, "อัปโหลดไม่สำเร็จ"); resolve(); };
      xhr.onload = async () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status >= 400) { fail(ui, data.error || `HTTP ${xhr.status}`); return resolve(); }
        await poll(data.jobId, ui, set, openAfter);
        resolve();
      };
      set("อัปโหลด 0%", 0);
      xhr.send(file);
    });
  }

  async function poll(jobId, ui, set, openAfter) {
    for (;;) {
      await new Promise((r) => setTimeout(r, 600));
      let job;
      try { job = await api(`/api/jobs/${jobId}`); } catch (e) { return fail(ui, e.message); }
      if (job.status === "processing" || job.status === "queued") {
        set(job.stage === "uploading" ? "กำลังอัปขึ้นที่เก็บวิดีโอ…" : `แปลงไฟล์ ${Math.round(job.progress * 100)}%`, 0.4 + job.progress * 0.6);
      } else if (job.status === "error") {
        return fail(ui, job.error);
      } else if (job.status === "done") {
        const r = job.result;
        const mb = r.bytes ? ` · ${(r.bytes / 1e6).toFixed(1)}MB` : "";
        set(`เสร็จแล้ว ${r.width}×${r.height}${mb}`, 1);
        if (r.warning) ui.li.append(el("div", { class: "q-warn", text: `⚠ ${r.warning}` }));
        const p = {
          _key: keyOf(),
          title: r.title,
          year: new Date().getFullYear(),
          src: r.src,
          poster: r.poster,
          aspect: r.aspect,
          tools: [],
        };
        projects.unshift(p);
        render();
        listEl.firstElementChild?.classList.add("new");
        scheduleSave();
        if (openAfter) openEditor(p._key, { focusTitle: true });
        if (!r.warning) setTimeout(() => ui.li.remove(), 4000);
        return;
      }
    }
  }

  function fail(ui, msg) {
    ui.li.classList.add("error");
    ui.stage.textContent = msg;
    ui.bar.style.width = "100%";
  }

  // Pad/crop only matters when converting.
  $("#compress").addEventListener("change", (e) => ($("#fitGroup").disabled = !e.target.checked));

  const drop = $("#drop");
  $("#fileInput").addEventListener("change", (e) => { enqueue(e.target.files); e.target.value = ""; });
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, () => drop.classList.remove("over")));
  drop.addEventListener("drop", (e) => { e.preventDefault(); enqueue(e.dataTransfer.files); });
  // Dropping a file anywhere else on the page shouldn't navigate away from the admin.
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());

  window.addEventListener("beforeunload", (e) => {
    if (pendingSave || activeUploads) { e.preventDefault(); e.returnValue = ""; }
  });

  /* ---------- storage (local / Cloudinary / R2) ---------- */

  async function renderStorage(st) {
    const box = $("#storage");
    if (!st?.configured) {
      box.replaceChildren(
        el("span", { class: "st-dot" }),
        el("span", { text: "เก็บวิดีโอ: ในโปรเจกต์ (ขึ้น Vercel พร้อมเว็บ) — ตั้งค่า Cloudinary ได้ใน .env.local" }),
      );
      return;
    }
    const where = `${st.name} · ${st.label}`;
    box.replaceChildren(el("span", { class: "st-dot" }), el("span", { text: `เก็บวิดีโอ: ${where} — กำลังตรวจสอบ…` }));
    const check = await api("/api/storage/check").catch((e) => ({ ok: false, error: e.message }));
    box.dataset.ok = String(check.ok);
    const kids = [
      el("span", { class: "st-dot" }),
      el("span", { text: check.ok ? `เก็บวิดีโอ: ${where} ✓` : `เชื่อม ${st.name} ไม่ได้: ${check.error}` }),
    ];
    if (check.ok && st.localProjects > 0) {
      kids.push(el("button", {
        class: "btn btn-sm btn-primary", type: "button",
        text: `ย้ายงานเดิม ${st.localProjects} ชิ้นขึ้น ${st.name}`,
        onclick: (e) => migrate(e.currentTarget),
      }));
    }
    box.replaceChildren(...kids);
  }

  async function migrate(btn) {
    btn.disabled = true;
    activeUploads++; // warn before closing the tab mid-move
    $("#app").classList.add("busy");
    try {
      const { jobId } = await api("/api/storage/migrate", { method: "POST" });
      for (;;) {
        await new Promise((r) => setTimeout(r, 800));
        const job = await api(`/api/jobs/${jobId}`);
        btn.textContent = `กำลังย้าย ${job.done}/${job.total}${job.current ? ` — ${job.current}` : ""}`;
        if (job.status === "error") throw new Error(job.error);
        if (job.status === "done") {
          if (job.errors.length) alert(`ย้ายเสร็จ แต่มีปัญหา:\n${job.errors.join("\n")}`);
          break;
        }
      }
      activeUploads--;
      location.reload(); // pick up the new cloud URLs before anything autosaves the old ones
    } catch (e) {
      activeUploads--;
      $("#app").classList.remove("busy");
      btn.disabled = false;
      btn.textContent = `ย้ายไม่สำเร็จ: ${e.message} — ลองอีกครั้ง`;
    }
  }

  /* ---------- tabs ---------- */

  let online = false;
  function showTab() {
    if (!online) return;
    const tab = location.hash === "#profile" ? "profile" : "work";
    document.querySelectorAll("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== tab));
    document.querySelectorAll("[data-tab]").forEach((a) => a.setAttribute("aria-selected", String(a.dataset.tab === tab)));
    if (tab === "profile") window.Profile?.load();
  }
  window.addEventListener("hashchange", showTab);

  // Shared with profile.js
  window.Admin = { el, api, setState };

  /* ---------- boot ---------- */

  (async () => {
    try {
      const status = await api("/api/status");
      $("#noFfmpeg").hidden = status.ffmpeg;
      renderStorage(status.storage);
      if (!status.ffmpeg) $("#options").hidden = true;
      projects = (await api("/api/projects")).map((p) => ({ ...p, _key: keyOf() }));
      online = true;
      render();
      showTab();
      setState("saved", "บันทึกแล้ว");
    } catch {
      $("#offline").hidden = false;
      setState("error", "ไม่ได้เชื่อมต่อ");
    }
  })();
})();
