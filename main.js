(function () {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const rand = (n) => (n == null ? "—" : "R " + n.toLocaleString("en-ZA").replace(/,/g, " "));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Every page has the header and footer; the other sections only run on the page that has them.

  // Booking links
  $$(".js-fresha").forEach((a) => (a.href = SITE.freshaUrl));

  // Mobile nav
  const toggle = $(".nav-toggle");
  const nav = $("#site-nav");
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") === "true";
    toggle.setAttribute("aria-expanded", String(!open));
    nav.classList.toggle("open", !open);
  });
  $$("a", nav).forEach((a) =>
    a.addEventListener("click", () => {
      toggle.setAttribute("aria-expanded", "false");
      nav.classList.remove("open");
    })
  );

  // ── Home slideshow: one slide per treatment ─────────────────
  // Changes every 6 seconds, pauses while hovered or focused, and can be swiped on phones.
  // People who turn off animations in their device settings get no automatic changes.
  if ($(".slider")) {
    const slides = $$(".slide");
    const dots = $$(".slider-dots button");
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let current = 0, timer = null;
    const go = (n) => {
      current = (n + slides.length) % slides.length;
      slides.forEach((s, k) => {
        const on = k === current;
        s.classList.toggle("is-active", on);
        s.setAttribute("aria-hidden", String(!on));
        s.inert = !on;
      });
      dots.forEach((d, k) => d.setAttribute("aria-current", String(k === current)));
    };
    const stop = () => { clearInterval(timer); timer = null; };
    const start = () => { stop(); if (!reduceMotion) timer = setInterval(() => go(current + 1), 6000); };
    const slider = $(".slider");
    $(".slider-prev").addEventListener("click", () => { go(current - 1); start(); });
    $(".slider-next").addEventListener("click", () => { go(current + 1); start(); });
    dots.forEach((d, k) => d.addEventListener("click", () => { go(k); start(); }));
    slider.addEventListener("mouseenter", stop);
    slider.addEventListener("mouseleave", start);
    slider.addEventListener("focusin", stop);
    slider.addEventListener("focusout", (e) => { if (!slider.contains(e.relatedTarget)) start(); });
    let touchX = null;
    slider.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; stop(); }, { passive: true });
    slider.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - touchX;
      if (Math.abs(dx) > 50) go(current + (dx < 0 ? 1 : -1));
      touchX = null;
      start();
    });
    go(0);
    start();
  }

  // Discounts
  const round10 = (n) => Math.round(n / 10) * 10;
  const tierFor = (table, n) => {
    let pct = 0;
    table.forEach(([min, p]) => { if (n >= min) pct = p; });
    return pct;
  };
  const discountFor = (areas) => tierFor(PACKAGE_DISCOUNTS, areas);
  const courseDiscount = (sessions) => tierFor(COURSE_DISCOUNTS, sessions);
  // Area and course discounts multiply, capped at MAX_TOTAL_DISCOUNT.
  const combined = (areaPct, coursePct) =>
    Math.min(MAX_TOTAL_DISCOUNT, Math.round((100 - ((100 - areaPct) * (100 - coursePct)) / 100) * 10) / 10);
  // Calculated items (ready-made packages and Full Body): price each from its single areas and
  // the multi-area discount (or the item's own %), then store it as [name, ladies, gents, badge].
  // Parts are either one list for both, or { ladies: [...], gents: [...] }.
  const isCalculated = (c) => c.id === "packages" || c.calculated;
  const single = {};
  PRICE_CATEGORIES.filter((c) => !isCalculated(c) && !c.single)
    .forEach((c) => c.items.forEach(([name, w, m]) => (single[name] = [w, m])));
  const areaPctOf = {};   // name → [ladies %, gents %] already included in the listed price
  const fullPriceOf = {}; // name → [ladies, gents] if the areas were booked separately (for "save" lines)
  PRICE_CATEGORIES.filter(isCalculated).forEach((cat) => {
    cat.items = cat.items.map(([name, parts, badge, pct]) => {
      const byGender = Array.isArray(parts) ? [parts, parts] : [parts.ladies, parts.gents];
      const pcts = byGender.map((list) => (pct != null ? pct : discountFor(list.length)));
      areaPctOf[name] = pcts;
      const sums = byGender.map((list, g) => {
        const vals = list.map((p) => single[p][g]);
        return vals.some((v) => v == null) ? null : vals.reduce((a, b) => a + b, 0);
      });
      if (cat.showSaving) fullPriceOf[name] = sums;
      const priceFor = (g) => (sums[g] == null ? null : round10((sums[g] * (100 - pcts[g])) / 100));
      return [name, priceFor(0), priceFor(1), badge];
    });
  });

  let course = 1;
  // "Up to X%" texts show the best discount actually reachable with the current tables.
  const maxArea = Math.max(PACKAGE_DISCOUNTS[PACKAGE_DISCOUNTS.length - 1][1], ...Object.values(areaPctOf).flat());
  const maxCourse = COURSE_DISCOUNTS[COURSE_DISCOUNTS.length - 1][1];
  $$(".js-max").forEach((el) => (el.textContent = Math.floor(combined(maxArea, maxCourse))));
  $$(".js-course-max").forEach((el) => (el.textContent = maxCourse));
  $$(".js-course-list").forEach((el) => {
    const parts = COURSE_DISCOUNTS.filter(([n]) => n > 1).map(([n, p]) => `${p}% on ${n}`);
    el.textContent = parts.slice(0, -1).join(", ") + " or " + parts[parts.length - 1];
  });

  // Prices on treatment cards and pages, read from PRICE_CATEGORIES so they never go out of date.
  // `spec` is a category id, several ids ("face,arms"), optionally with a name prefix ("skin:Black Diamond").
  const itemsFor = (spec) => {
    const [ids, prefix] = spec.split(":");
    return ids.split(",").flatMap((id) => PRICE_CATEGORIES.find((c) => c.id === id)?.items || [])
      .filter(([name]) => !prefix || name.startsWith(prefix));
  };
  // <span data-from="tattoo"></span> → "From R 280" (data-from-label="" leaves out the "From ")
  $$("[data-from]").forEach((el) => {
    const nums = itemsFor(el.dataset.from).flatMap(([, w, m]) => [w, m]).filter((v) => typeof v === "number");
    if (nums.length) el.textContent = (el.dataset.fromLabel ?? "From ") + rand(Math.min(...nums));
  });
  // <ul class="js-price-list" data-from-list="tattoo"></ul> → one line per treatment.
  // With a prefix ("skin:Black Diamond"), only the part after "—" is shown as the name.
  $$(".js-price-list").forEach((ul) => {
    const hasPrefix = ul.dataset.fromList.includes(":");
    ul.innerHTML = itemsFor(ul.dataset.fromList)
      .map(([name, price]) => `<li><span>${esc((hasPrefix && name.split("—")[1]?.trim()) || name)}</span><strong>${rand(price)}</strong></li>`)
      .join("");
  });

  // Course selectors (pricelist and builder share one choice)
  let renderPrices = () => {};
  let update = () => {};
  $$(".course-seg").forEach((seg) => {
    seg.innerHTML = COURSE_DISCOUNTS.map(([n, p]) => `
      <button type="button" data-n="${n}" aria-pressed="${n === course}" aria-label="${n === 1 ? "Single session" : `${n} sessions, ${p}% off`}">
        <strong>${n}</strong><span>${n === 1 ? "session" : "sessions"}</span><small>${p ? `−${p}%` : "single"}</small>
      </button>`).join("");
    seg.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      course = Number(b.dataset.n);
      $$(".course-seg button").forEach((x) => x.setAttribute("aria-pressed", String(Number(x.dataset.n) === course)));
      renderPrices();
      update();
    });
  });

  // ── Price list (pricelist page) ─────────────────────────────
  const tabs = $("#price-tabs");
  const panels = $("#price-panels");
  if (tabs && panels) {
    // Per-session price for a list price, given the area discount it already includes.
    const listPrice = (base, areaPct) => {
      if (base == null) return null;
      if (course === 1) return base;
      const total = combined(areaPct, courseDiscount(course));
      return round10((base * (100 - total)) / (100 - areaPct));
    };
    // `full` (optional) = what the areas cost booked separately; the saving is then shown against that.
    const priceCell = (base, areaPct, full) => {
      if (base == null) return `<td class="na">—</td>`;
      if (course === 1) {
        return full == null ? `<td>${rand(base)}</td>` : `<td class="course">
          <strong>${rand(base)}</strong>
          <span class="per">Separately ${rand(full)}</span>
          <span class="save">Save ${rand(full - base)}</span>
        </td>`;
      }
      const per = listPrice(base, areaPct);
      return `<td class="course">
        <strong>${rand(per * course)}</strong>
        <span class="per">${rand(per)} / session</span>
        <span class="save">Save ${rand(((full == null ? base : full) - per) * course)}</span>
      </td>`;
    };
    const rowsFor = (cat) => cat.single
      ? cat.items.map(([name, price]) => `
          <tr><th scope="row">${esc(name)}</th><td>${rand(price)}</td></tr>`).join("")
      : cat.items
      .map(([name, w, m, badge]) => {
        const [pctW, pctM] = areaPctOf[name] || [0, 0];
        const [fullW, fullM] = fullPriceOf[name] || [];
        return `
          <tr>
            <th scope="row">${esc(name)}${badge ? ` <span class="badge">${esc(badge)}</span>` : ""}</th>
            ${priceCell(w, pctW, fullW)}
            ${priceCell(m, pctM, fullM)}
          </tr>`;
      })
      .join("");

    renderPrices = () => {
      PRICE_CATEGORIES.forEach((cat) => { $(`#panel-${cat.id} tbody`).innerHTML = rowsFor(cat); });
      const pct = courseDiscount(course);
      $("#course-note").innerHTML = course === 1
        ? "Prices shown are for a single session."
        : `Showing the <strong>total you pay upfront for ${course} sessions (${pct}% off)</strong>, with the price per session and your total saving underneath.`;
      $$("#price-panels table:not(.single) thead th:not(:first-child)").forEach((th) => {
        th.textContent = (th.dataset.who ||= th.textContent) + (course === 1 ? "" : ` · ${course}×`);
      });
    };

    PRICE_CATEGORIES.forEach((cat, i) => {
      const tab = document.createElement("button");
      tab.className = "tab";
      tab.type = "button";
      tab.role = "tab";
      tab.id = "tab-" + cat.id;
      tab.setAttribute("aria-controls", "panel-" + cat.id);
      tab.setAttribute("aria-selected", String(i === 0));
      tab.tabIndex = i === 0 ? 0 : -1;
      tab.textContent = cat.title;
      tabs.appendChild(tab);

      const panel = document.createElement("div");
      panel.className = "panel";
      panel.id = "panel-" + cat.id;
      panel.role = "tabpanel";
      panel.setAttribute("aria-labelledby", tab.id);
      panel.hidden = i !== 0;
      panel.innerHTML = `
        <div class="panel-head">
          <h3>${esc(cat.title)}</h3>
          <p>${esc(cat.tagline)}</p>
        </div>
        <table class="prices${cat.single ? " single" : ""}">
          <thead><tr>${cat.single
            ? `<th scope="col">Treatment</th><th scope="col">Price</th>`
            : `<th scope="col">Area</th><th scope="col">Ladies</th><th scope="col">Gents</th>`}</tr></thead>
          <tbody></tbody>
        </table>
        ${cat.single ? `<p class="note">Package and course discounts don't apply to these treatments.</p>` : ""}
        <a class="btn btn-line js-fresha" href="${esc(SITE.freshaUrl)}" target="_blank" rel="noopener">Book ${esc(cat.title)} on Fresha</a>`;
      panels.appendChild(panel);
    });

    const select = (tab) => {
      $$(".tab", tabs).forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        $("#" + t.getAttribute("aria-controls")).hidden = !on;
      });
      // Course lengths don't apply to single-price treatments (tattoo, skin…), so hide the selector there.
      const cat = PRICE_CATEGORIES.find((c) => "tab-" + c.id === tab.id);
      $("#prices .course-box").hidden = !!(cat && cat.single);
    };
    tabs.addEventListener("click", (e) => {
      const t = e.target.closest(".tab");
      if (t) select(t);
    });
    tabs.addEventListener("keydown", (e) => {
      const all = $$(".tab", tabs);
      const i = all.indexOf(document.activeElement);
      if (i < 0) return;
      let n = null;
      if (e.key === "ArrowRight") n = all[(i + 1) % all.length];
      if (e.key === "ArrowLeft") n = all[(i - 1 + all.length) % all.length];
      if (n) { e.preventDefault(); n.focus(); select(n); }
    });

    // pricelist.html#tattoo opens the Tattoo Removal tab (links from the treatment pages).
    const openFromHash = () => {
      const t = $("#tab-" + location.hash.slice(1));
      if (t) select(t);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    renderPrices();
  }

  // ── Build-your-own package (pricelist page) ─────────────────
  if ($("#build")) {
    const maxTier = PACKAGE_DISCOUNTS[PACKAGE_DISCOUNTS.length - 1];

    $("#ladder").style.setProperty("--steps", PACKAGE_DISCOUNTS.length);
    $("#ladder").innerHTML = PACKAGE_DISCOUNTS.map(([n, p]) => `
      <li data-n="${n}"><strong>${p}%</strong><span>${n}${n === maxTier[0] ? "+" : ""} areas</span></li>`).join("");

    const buildCats = PRICE_CATEGORIES.filter((c) => c.id !== "packages" && c.id !== "full" && !c.single);
    $("#builder-groups").innerHTML = buildCats.map((cat, ci) => `
      <details class="group"${ci === 0 ? " open" : ""}>
        <summary>${esc(cat.title)} <span class="group-count" data-cat="${cat.id}"></span></summary>
        <div class="chips">
          ${cat.items.map(([name, w, m], ii) => `
            <label class="chip">
              <input type="checkbox" data-cat="${cat.id}" data-w="${w ?? ""}" data-m="${m ?? ""}" data-name="${esc(name)}" value="${cat.id}-${ii}">
              <span class="chip-name">${esc(name)}</span>
              <span class="chip-price"></span>
            </label>`).join("")}
        </div>
      </details>`).join("");

    const boxes = $$("#builder-groups input");
    const who = () => $('input[name="who"]:checked').value;

    update = () => {
      const g = who();
      let sub = 0;
      const picked = [];
      boxes.forEach((b) => {
        const price = b.dataset[g] === "" ? null : Number(b.dataset[g]);
        const chip = b.closest(".chip");
        chip.querySelector(".chip-price").textContent = rand(price);
        b.disabled = price == null;
        if (b.disabled) b.checked = false;
        chip.classList.toggle("off", b.disabled);
        if (b.checked) { sub += price; picked.push([b.dataset.name, price]); }
      });

      buildCats.forEach((cat) => {
        const n = boxes.filter((b) => b.dataset.cat === cat.id && b.checked).length;
        $(`.group-count[data-cat="${cat.id}"]`).textContent = n ? `${n} selected` : "";
      });

      const n = picked.length;
      const pct = discountFor(n);
      const cPct = courseDiscount(course);
      const totalPct = n ? combined(pct, cPct) : 0;
      const capped = n > 0 && totalPct === MAX_TOTAL_DISCOUNT && 100 - ((100 - pct) * (100 - cPct)) / 100 > MAX_TOTAL_DISCOUNT;
      const total = totalPct ? round10((sub * (100 - totalPct)) / 100) : sub;
      const upfront = total * course;

      $("#sum-list").innerHTML = picked.map(([name, p]) => `<li><span>${esc(name)}</span><span>${rand(p)}</span></li>`).join("");
      $("#sum-count").textContent = n;
      $("#sum-sub").textContent = rand(sub);
      $("#sum-disc").textContent = pct ? `−${pct}%` : "—";
      $("#sum-course").textContent = course === 1 ? "Single session" : `${course} sessions · −${cPct}%`;
      $("#sum-all").textContent = totalPct ? `−${totalPct}%${capped ? " (max)" : ""}` : "—";
      // With a course, the upfront total is the headline; per-session price sits underneath.
      $("#sum-total-label").textContent = course === 1 ? "You pay per session" : `You pay upfront for ${course} sessions`;
      $("#sum-total").textContent = rand(course === 1 ? total : upfront);
      $("#sum-per-row").hidden = course === 1;
      $("#sum-per").textContent = rand(total);

      const next = PACKAGE_DISCOUNTS.find(([areas]) => areas > n);
      let hint;
      if (n === 0) hint = "Choose two or more areas to unlock a discount.";
      else if (capped) hint = `You've reached the maximum ${MAX_TOTAL_DISCOUNT}% discount.`;
      else if (next) hint = `Add ${next[0] - n} more area${next[0] - n > 1 ? "s" : ""} for ${next[1]}% off.`;
      else hint = `You've reached the maximum ${maxTier[1]}% area discount.`;
      if (n && totalPct) {
        const saved = (sub - total) * course;
        hint = `You save ${rand(saved)}${course > 1 ? ` over ${course} sessions` : " per session"}. ` + hint;
      }
      $("#sum-hint").textContent = hint;

      $("#sum-bar-text").textContent = n
        ? `${n} area${n > 1 ? "s" : ""} · ${course === 1 ? `${rand(total)}/session` : `${rand(upfront)} for ${course}`}${totalPct ? ` (−${totalPct}%)` : ""}`
        : "";
      showBar();

      $$("#ladder li").forEach((li) => li.classList.toggle("on", Number(li.dataset.n) === PACKAGE_DISCOUNTS.filter(([a]) => n >= a).pop()?.[0]));
    };

    // Mobile: floating total while picking, hidden once the summary itself is on screen
    let pickVisible = false, sumVisible = false;
    const showBar = () => {
      $("#sum-bar").hidden = !(pickVisible && !sumVisible && $("#sum-bar-text").textContent);
    };
    new IntersectionObserver(([e]) => { pickVisible = e.isIntersecting; showBar(); }).observe($("#builder-groups"));
    new IntersectionObserver(([e]) => { sumVisible = e.isIntersecting; showBar(); }).observe($("#builder-sum"));

    $("#build").addEventListener("change", update);
    $("#sum-clear").addEventListener("click", () => { boxes.forEach((b) => (b.checked = false)); update(); });
    update();
  }

  // ── Aftercare tabs (hair / tattoo & PMU / skin) ─────────────
  if ($("#care-tabs")) {
    const careTabs = $$("#care-tabs .tab");
    const showCare = (tab) => careTabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      $("#" + t.getAttribute("aria-controls")).hidden = !on;
    });
    $("#care-tabs").addEventListener("click", (e) => {
      const t = e.target.closest(".tab");
      if (t) showCare(t);
    });
    $("#care-tabs").addEventListener("keydown", (e) => {
      const i = careTabs.indexOf(document.activeElement);
      if (i < 0 || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
      e.preventDefault();
      const n = careTabs[(i + (e.key === "ArrowRight" ? 1 : careTabs.length - 1)) % careTabs.length];
      n.focus();
      showCare(n);
    });
    // aftercare.html#tattoo or #skin opens that tab (links from the treatment pages).
    const fromHash = $("#care-tab-" + location.hash.slice(1));
    if (fromHash) showCare(fromHash);
  }

  // ── Before & after ──────────────────────────────────────────
  const shot = (src, label, alt) => `
    <figure class="ba-shot">
      ${src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" onerror="this.remove()">` : ""}
      <figcaption>${label}</figcaption>
    </figure>`;
  if ($("#results-grid")) {
    $("#results-grid").innerHTML = (RESULTS.length ? RESULTS : [{}, {}, {}])
      .map((r) => `
        <article class="result${r.before ? "" : " placeholder"}">
          <div class="ba">
            ${shot(r.before, "Before", `${r.area} before laser hair removal`)}
            ${shot(r.after, "After", `${r.area} after ${r.sessions || ""} sessions`)}
          </div>
          <p class="result-cap">${r.area
            ? `<strong>${esc(r.area)}</strong>${r.sessions ? ` · ${esc(r.sessions)} sessions` : ""}`
            : "Before &amp; after photos coming soon"}</p>
        </article>`)
      .join("");
  }

  // Black Diamond and Clear Diamond Laser Treatment™ results
  const treatmentResults = (el, list, name) => {
    if (!el) return;
    const n = (s) => `${s} treatment${s === 1 ? "" : "s"}`;
    el.innerHTML = list
      .map((r) => `
        <article class="result">
          <div class="ba">
            ${shot(r.before, "Before", `${r.area} before the ${name}`)}
            ${shot(r.after, "After", `${r.area} after ${r.sessions ? n(r.sessions) : "treatment"}`)}
          </div>
          <p class="result-cap"><strong>${esc(r.area)}</strong>${r.sessions ? ` · after ${esc(n(r.sessions))}` : ""}</p>
        </article>`)
      .join("");
  };
  treatmentResults($("#bd-results"), BLACK_DIAMOND_RESULTS, "Black Diamond Laser Treatment");
  treatmentResults($("#cd-results"), CLEAR_DIAMOND_RESULTS, "Clear Diamond Laser Treatment");

  // ── Reviews (home page) ─────────────────────────────────────
  if ($("#reviews-grid")) {
    const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);
    $("#reviews-grid").innerHTML = REVIEWS.length
      ? REVIEWS.map((r) => `
          <figure class="review">
            ${r.sample ? `<span class="sample-tag">Sample</span>` : ""}
            <div class="stars" aria-label="${r.stars || 5} out of 5 stars">${stars(r.stars || 5)}</div>
            <blockquote>${esc(r.text)}</blockquote>
            <figcaption><strong>${esc(r.name)}</strong>${r.treatment ? `<span>${esc(r.treatment)}</span>` : ""}</figcaption>
          </figure>`).join("")
      : [1, 2, 3].map(() => `
          <figure class="review placeholder">
            <div class="stars" aria-hidden="true">☆☆☆☆☆</div>
            <blockquote>Client review coming soon.</blockquote>
          </figure>`).join("");
    $("#reviews-note").hidden = !REVIEWS.some((r) => r.sample);
  }

  // ── Contact (contact page) ──────────────────────────────────
  if (SITE.phone) {
    $$(".js-phone").forEach((a) => {
      a.href = "tel:" + SITE.phone.replace(/\s/g, "");
      a.textContent = "Call " + SITE.phone;
      a.hidden = false;
    });
  }
  if ($("#address")) {
    $("#address").innerHTML = SITE.address.map(esc).join("<br>");
    const q = encodeURIComponent(SITE.mapsQuery);
    $("#directions").href = "https://www.google.com/maps/search/?api=1&query=" + q;
    $("#map").src = "https://www.google.com/maps?q=" + q + "&output=embed";

    $("#hours").innerHTML = SITE.hours.map(([d, t]) => `<dt>${esc(d)}</dt><dd>${esc(t)}</dd>`).join("");

    const contacts = [];
    if (SITE.phone) contacts.push(["Call", SITE.phone, "tel:" + SITE.phone.replace(/\s/g, "")]);
    if (SITE.whatsapp) contacts.push(["WhatsApp", "Send a message", "https://wa.me/" + SITE.whatsapp]);
    if (SITE.email) contacts.push(["Email", SITE.email, "mailto:" + SITE.email]);
    if (SITE.instagram) contacts.push(["Instagram", "@" + SITE.instagram, "https://instagram.com/" + SITE.instagram]);
    if (contacts.length) {
      $("#contact-list").innerHTML = contacts
        .map(([label, text, href]) => `<li><span>${label}</span><a href="${esc(href)}"${href.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${esc(text)}</a></li>`)
        .join("");
    } else {
      $("#contact-heading").hidden = true;
      $("#contact-list").hidden = true;
    }
  }

  $("#year").textContent = new Date().getFullYear();
})();
