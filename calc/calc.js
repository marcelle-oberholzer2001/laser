// Quick price calculator for the therapist: laser hair removal (with package and course
// discounts) and the other treatments (skin, toenail fungus, tattoo, PMU; one price each).
// All prices and discounts come from ../site-data.js, so it always matches the website.
// Hair removal uses the same maths as the website's "Build your own package".
(function () {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  const rand = (n) => "R " + n.toLocaleString("en-ZA").replace(/,/g, " ");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const round10 = (n) => Math.round(n / 10) * 10;
  const tierFor = (table, n) => {
    let pct = 0;
    table.forEach(([min, p]) => { if (n >= min) pct = p; });
    return pct;
  };
  const areaDiscount = (n) => tierFor(PACKAGE_DISCOUNTS, n);
  const courseDiscount = (n) => tierFor(COURSE_DISCOUNTS, n);
  const combined = (areaPct, coursePct) =>
    Math.min(MAX_TOTAL_DISCOUNT, Math.round((100 - ((100 - areaPct) * (100 - coursePct)) / 100) * 10) / 10);

  const set = (el, v) => el.setAttribute("aria-pressed", String(v));
  const line = (label, value, cls = "") => `<div class="${cls}"><span>${label}</span><span>${value}</span></div>`;
  const showTotal = (lines, label, big, small = "") => {
    $("#lines").innerHTML = lines;
    $("#big-label").textContent = label;
    $("#big").textContent = big;
    $("#small").textContent = small;
  };

  let mode = "hair"; // "hair" or "other"

  // ── Laser hair removal ────────────────────────────────────────
  // Single areas: name → [female, male]
  const cats = PRICE_CATEGORIES.filter((c) => c.id !== "packages" && !c.calculated && !c.single);
  const single = {};
  cats.forEach((c) => c.items.forEach(([name, w, m]) => (single[name] = { w, m })));

  // Full Body: priced from its own area list at its own % (30%), like the website.
  const fullCat = PRICE_CATEGORIES.find((c) => c.id === "full");
  const fullBody = fullCat && fullCat.items.map(([name, parts, , pct]) => {
    const sum = (list, k) => list.reduce((a, p) => (a == null || single[p][k] == null ? null : a + single[p][k]), 0);
    const w = sum(parts.ladies, "w"), m = sum(parts.gents, "m");
    return { name, pct, separately: { w, m }, w: w == null ? null : round10((w * (100 - pct)) / 100), m: m == null ? null : round10((m * (100 - pct)) / 100) };
  })[0];

  let g = "w";
  let course = 1;

  // Session / course buttons
  $("#course").innerHTML = COURSE_DISCOUNTS.map(([n, p]) => `
    <button type="button" data-n="${n}" aria-pressed="${n === 1}">
      <strong>${n === 1 ? "Single" : n + "×"}</strong><small>${n === 1 ? "1 session" : `−${p}%`}</small>
    </button>`).join("");

  // Area chips, grouped like the website
  const groups = cats.map((c) => ({ title: c.title, items: c.items.map(([name]) => ({ name, ...single[name] })) }));
  if (fullBody) groups.push({ title: "Full Body", full: true, items: [fullBody] });
  $("#groups").innerHTML = groups.map((grp) => `
    <div class="group">
      <h3>${esc(grp.title)}</h3>
      <div class="chips">
        ${grp.items.map((it) => `
          <button type="button" class="chip${grp.full ? " full" : ""}" aria-pressed="false" data-name="${esc(it.name)}" data-w="${it.w ?? ""}" data-m="${it.m ?? ""}"${grp.full ? " data-full" : ""}>
            <span>${esc(it.name)}</span><small></small>
          </button>`).join("")}
      </div>
    </div>`).join("");

  const chips = $$(".chip");
  const priceOf = (chip) => (chip.dataset[g] === "" ? null : Number(chip.dataset[g]));
  const on = (chip) => chip.getAttribute("aria-pressed") === "true";

  const updateHair = () => {
    // Hide areas not offered for this client, and show each chip's single price.
    chips.forEach((c) => {
      const p = priceOf(c);
      c.hidden = p == null;
      if (p == null) set(c, false);
      c.querySelector("small").textContent = p == null ? "" : rand(p);
    });
    $$("#groups .group").forEach((grp) => (grp.hidden = grp.querySelectorAll(".chip:not([hidden])").length === 0));
    if (mode !== "hair") return;

    const picked = chips.filter(on);
    const full = picked.find((c) => c.hasAttribute("data-full"));
    const cPct = courseDiscount(course);
    const lines = [];
    let per, separately;

    if (!picked.length) return showTotal("", "Select areas", "R 0");

    if (full) {
      // Full Body already includes its 30%; a course adds on top (capped), as on the website.
      const base = priceOf(full);
      const aPct = fullBody.pct;
      const total = combined(aPct, cPct);
      separately = fullBody.separately[g];
      per = course === 1 ? base : round10((base * (100 - total)) / (100 - aPct));
      lines.push(line("Full Body (areas separately)", rand(separately)));
      lines.push(line(`Full Body discount`, `−${aPct}%`));
      if (course > 1) lines.push(line(`${course}-session course`, `−${cPct}%`));
      if (course > 1) lines.push(line("Total discount", `−${total}%`, "strong"));
    } else {
      const n = picked.length;
      separately = picked.reduce((a, c) => a + priceOf(c), 0);
      const aPct = areaDiscount(n);
      const total = combined(aPct, cPct);
      per = total ? round10((separately * (100 - total)) / 100) : separately;
      lines.push(line(`${n} area${n > 1 ? "s" : ""}`, rand(separately)));
      if (aPct) lines.push(line(`${n}-area discount`, `−${aPct}%`));
      if (course > 1) lines.push(line(`${course}-session course`, `−${cPct}%`));
      if (aPct && course > 1) lines.push(line("Total discount", `−${total}%`, "strong"));
      const next = PACKAGE_DISCOUNTS.find(([areas]) => areas > n);
      if (next) lines.push(line(`<em>+${next[0] - n} more area${next[0] - n > 1 ? "s" : ""} → ${next[1]}% off</em>`, "", "hint"));
    }

    const saved = (separately - per) * course;
    if (course === 1) showTotal(lines.join(""), "Price for this session", rand(per), saved > 0 ? `Saves ${rand(saved)}` : "");
    else showTotal(lines.join(""), `Pay upfront for ${course} sessions`, rand(per * course), `${rand(per)} per session · saves ${rand(saved)}`);
  };

  // ── Other treatments: skin, toenail fungus, tattoo and PMU removal ──
  // One price each, no package or course discounts (same as the website's pricelist).
  // Skin and toenail first, then tattoo and PMU (any other single-price treatments go last).
  const ORDER = ["skin", "toenail", "tattoo", "pmu"];
  const rank = (c) => (ORDER.includes(c.id) ? ORDER.indexOf(c.id) : ORDER.length);
  const otherCats = PRICE_CATEGORIES.filter((c) => c.single).sort((a, b) => rank(a) - rank(b));
  const otherItems = [];
  otherCats.forEach((c) => c.items.forEach(([name, price]) => otherItems.push({ cat: c.title, name, price, n: 0 })));
  $("#other-groups").innerHTML = otherCats.map((c) => `
    <div class="group">
      <h3>${esc(c.title)}</h3>
      <ul class="rows">
        ${otherItems.map((it, i) => (it.cat !== c.title ? "" : `
          <li class="row" data-i="${i}">
            <span class="row-name">${esc(it.name)}<small>${rand(it.price)}</small></span>
            <span class="stepper">
              <button type="button" class="minus" aria-label="One less: ${esc(it.name)}">−</button>
              <output>0</output>
              <button type="button" class="plus" aria-label="One more: ${esc(it.name)}">+</button>
            </span>
          </li>`)).join("")}
      </ul>
    </div>`).join("");
  const rows = $$(".row");

  const updateOther = () => {
    rows.forEach((r) => {
      const n = otherItems[r.dataset.i].n;
      r.querySelector("output").textContent = n;
      r.classList.toggle("on", n > 0);
      r.querySelector(".minus").disabled = n === 0;
    });
    if (mode !== "other") return;
    const picked = otherItems.filter((it) => it.n > 0);
    if (!picked.length) return showTotal("", "Select treatments", "R 0");
    const total = picked.reduce((a, it) => a + it.n * it.price, 0);
    // Short names like "Per nail" read better with their treatment in front.
    const label = (it) => (it.name.length < 22 ? `${it.cat}: ${it.name}` : it.name);
    showTotal(picked.map((it) => line(`${it.n} × ${esc(label(it))}`, rand(it.n * it.price))).join(""), "Total", rand(total));
  };

  const update = () => { updateHair(); updateOther(); };

  // ── Events ────────────────────────────────────────────────────
  $("#mode").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    mode = b.dataset.mode;
    $$("#mode button").forEach((x) => set(x, x === b));
    $("#hair").hidden = mode !== "hair";
    $("#other").hidden = mode !== "other";
    update();
  });

  $("#who").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    g = b.dataset.g;
    $$("#who button").forEach((x) => set(x, x === b));
    update();
  });

  $("#course").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    course = Number(b.dataset.n);
    $$("#course button").forEach((x) => set(x, x === b));
    update();
  });

  $("#groups").addEventListener("click", (e) => {
    const c = e.target.closest(".chip");
    if (!c) return;
    const now = !on(c);
    // Full Body is a complete package on its own, so it doesn't combine with single areas.
    if (now && c.hasAttribute("data-full")) chips.forEach((x) => set(x, false));
    if (now && !c.hasAttribute("data-full")) chips.filter((x) => x.hasAttribute("data-full")).forEach((x) => set(x, false));
    set(c, now);
    update();
  });

  $("#other-groups").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const it = otherItems[b.closest(".row").dataset.i];
    it.n = Math.max(0, it.n + (b.classList.contains("plus") ? 1 : -1));
    update();
  });

  // Clear starts over for the next client (both tabs).
  $("#clear").addEventListener("click", () => {
    chips.forEach((c) => set(c, false));
    otherItems.forEach((it) => (it.n = 0));
    update();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  update();
})();
