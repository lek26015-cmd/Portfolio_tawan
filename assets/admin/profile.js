// Profile tab: edits assets/js/site.js through /api/site, autosaving like the work tab.
(() => {
  const { el, api, setState } = window.Admin;
  const $ = (s, r = document) => r.querySelector(s);

  let site = null;
  let saveTimer = 0;
  let photoBust = 0;

  // Fields for each repeatable list. `wide` spans both columns; `csv` edits an array as "a, b, c".
  const LISTS = {
    experience: {
      add: "＋ เพิ่มประสบการณ์",
      blank: { period: "", role: "", company: "", detail: "" },
      fields: [
        { key: "role", label: "ตำแหน่ง", placeholder: "Motion Designer" },
        { key: "company", label: "บริษัท / ลูกค้า", placeholder: "ชื่อบริษัท" },
        { key: "period", label: "ช่วงเวลา", placeholder: "2024 — ปัจจุบัน" },
        { key: "detail", label: "รายละเอียด", placeholder: "ทำอะไร ผลงานเด่น", wide: true, multiline: true },
      ],
    },
    education: {
      add: "＋ เพิ่มการศึกษา",
      blank: { period: "", degree: "", school: "", detail: "" },
      fields: [
        { key: "degree", label: "วุฒิ / สาขา", placeholder: "ปริญญาตรี นิเทศศาสตร์" },
        { key: "school", label: "สถาบัน", placeholder: "ชื่อมหาวิทยาลัย" },
        { key: "period", label: "ช่วงเวลา", placeholder: "2018 — 2022" },
        { key: "detail", label: "รายละเอียด (ไม่บังคับ)", placeholder: "เกียรตินิยม, โปรเจกต์จบ ฯลฯ", wide: true },
      ],
    },
    skills: {
      add: "＋ เพิ่มกลุ่ม",
      blank: { group: "", items: [] },
      fields: [
        { key: "group", label: "ชื่อกลุ่ม", placeholder: "Software" },
        { key: "items", label: "รายการ (คั่นด้วย ,)", placeholder: "After Effects, Premiere Pro", csv: true, wide: true },
      ],
    },
    socials: {
      add: "＋ เพิ่มโซเชียล",
      blank: { label: "", url: "" },
      fields: [
        { key: "label", label: "ชื่อ", placeholder: "Instagram" },
        { key: "url", label: "ลิงก์", placeholder: "https://instagram.com/yourname", type: "url" },
      ],
    },
  };

  function scheduleSave() {
    setState("saving", "กำลังบันทึก…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        await api("/api/site", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(site) });
        setState("saved", `บันทึกแล้ว ${new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`);
      } catch (e) {
        setState("error", `บันทึกไม่สำเร็จ: ${e.message}`);
      }
    }, 500);
  }

  /* ---------- photo ---------- */

  function renderPhoto() {
    const box = $("#photoPreview");
    box.replaceChildren();
    if (site.photo) {
      box.append(el("img", { src: `${site.photo}?v=${photoBust || 1}`, alt: "" }));
      box.classList.remove("empty");
    } else {
      box.classList.add("empty");
      box.append(el("span", { text: "＋ เพิ่มรูป" }));
    }
    $("#photoRemove").hidden = !site.photo;
  }

  async function uploadPhoto(file) {
    if (!file || !file.type.startsWith("image/")) return;
    const box = $("#photoPreview");
    box.replaceChildren(el("span", { text: "กำลังอัปโหลด…" }));
    try {
      const { photo } = await api("/api/photo", { method: "PUT", body: file });
      site.photo = photo;
      photoBust = Date.now();
      renderPhoto();
      scheduleSave();
    } catch (e) {
      box.replaceChildren(el("span", { class: "err", text: e.message }));
    }
  }

  $("#photoInput").addEventListener("change", (e) => { uploadPhoto(e.target.files[0]); e.target.value = ""; });
  const drop = $("#photoDrop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, () => drop.classList.remove("over")));
  drop.addEventListener("drop", (e) => { e.preventDefault(); uploadPhoto(e.dataTransfer.files[0]); });
  $("#photoRemove").addEventListener("click", () => { site.photo = ""; renderPhoto(); scheduleSave(); });

  /* ---------- basic fields ---------- */

  function renderBasics() {
    document.querySelectorAll("#basicFields [data-key]").forEach((f) => (f.value = site[f.dataset.key] || ""));
  }
  $("#basicFields").addEventListener("input", (e) => {
    const k = e.target.dataset.key;
    if (!k) return;
    site[k] = e.target.value;
    scheduleSave();
  });

  /* ---------- repeatable lists ---------- */

  function renderList(name) {
    const cfg = LISTS[name];
    const box = document.querySelector(`.repeater[data-list="${name}"]`);
    const list = (site[name] ||= []);

    const rows = list.map((item, i) => {
      const fields = cfg.fields.map((f) => {
        const value = f.csv ? (item[f.key] || []).join(", ") : item[f.key] || "";
        const input = f.multiline
          ? el("textarea", { rows: 2, placeholder: f.placeholder })
          : el("input", { type: f.type || "text", placeholder: f.placeholder });
        input.value = value;
        input.addEventListener("input", () => {
          item[f.key] = f.csv ? input.value.split(",").map((s) => s.trim()).filter(Boolean) : input.value;
          scheduleSave();
        });
        return el("label", { class: f.wide ? "wide" : null }, [f.label, input]);
      });
      return el("div", { class: "rep-row" }, [
        el("div", { class: "rep-fields" }, fields),
        el("div", { class: "rep-actions" }, [
          el("button", { class: "icon", type: "button", title: "เลื่อนขึ้น", disabled: i === 0, onclick: () => move(name, i, -1), text: "↑" }),
          el("button", { class: "icon", type: "button", title: "เลื่อนลง", disabled: i === list.length - 1, onclick: () => move(name, i, 1), text: "↓" }),
          el("button", { class: "icon del", type: "button", title: "ลบ", onclick: () => remove(name, i), text: "🗑" }),
        ]),
      ]);
    });

    box.replaceChildren(
      ...rows,
      el("button", {
        class: "btn btn-ghost btn-sm rep-add", type: "button", text: cfg.add,
        onclick: () => {
          list.push(structuredClone(cfg.blank));
          renderList(name);
          box.querySelectorAll(".rep-row")[list.length - 1]?.querySelector("input, textarea")?.focus();
        },
      }),
    );
  }

  function move(name, i, d) {
    const list = site[name];
    [list[i], list[i + d]] = [list[i + d], list[i]];
    renderList(name);
    scheduleSave();
  }

  function remove(name, i) {
    site[name].splice(i, 1);
    renderList(name);
    scheduleSave();
  }

  /* ---------- load ---------- */

  window.Profile = {
    async load() {
      if (site) return; // keep unsaved-in-memory edits when switching tabs back and forth
      site = await api("/api/site");
      renderPhoto();
      renderBasics();
      Object.keys(LISTS).forEach(renderList);
    },
  };
})();
