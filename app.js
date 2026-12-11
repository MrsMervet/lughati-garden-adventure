(() => {
  "use strict";

  const { stations, stories, questions, finalIds } = window.LUGHATI;
  const questionById = new Map(questions.map(question => [question.id, question]));
  const stageQuestions = new Map(stations.map(station => [
    station.id,
    station.id === "final" ? finalIds.map(id => questionById.get(id)) : questions.filter(question => question.stage === station.id)
  ]));
  const stageById = new Map(stations.map(station => [station.id, station]));
  const main = document.querySelector("#main");
  const dialog = document.querySelector("#modal");
  const modalContent = document.querySelector("#modal-content");
  const soundButton = document.querySelector("#sound-toggle");
  const starTotal = document.querySelector("#star-total");
  const storageKey = "lughati-garden-v1";
  const ar = new Intl.NumberFormat("ar-SA");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const letters = ["أ", "ب", "ج", "د"];
  const kinds = {
    write: "أَكْتُبُ", gaps: "أُكْمِلُ", pick: "أَخْتَارُ", sort: "أُصَنِّفُ",
    order: "أُرَتِّبُ", remove: "أَحْذِفُ", open: "أُعَبِّرُ", dictation: "أَسْمَعُ وَأَكْتُبُ", handwriting: "أُجَوِّدُ خَطِّي"
  };

  let state = readState();
  let screen = { name: "map" };
  let current = null;
  let effects = null;
  let effectFrame = 0;
  let audioContext = null;
  let dictationPlayer = null;

  function readState() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return { records: saved.records || {}, cursors: saved.cursors || {}, effects: saved.effects !== false };
    } catch {
      return { records: {}, cursors: {}, effects: true };
    }
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // The current session can continue when device storage is unavailable.
    }
  }

  function normalize(value, punctuation = false, reading = false) {
    const cleaned = value.normalize("NFKC").replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "").trim();
    if (punctuation) return cleaned;
    const words = cleaned.replace(/[\p{P}\p{S}]/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();
    return reading ? words.replace(/[أإآٱ]/g, "ا") : words;
  }

  function signature(value) {
    let hash = 2166136261;
    for (const char of String(value)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
    return (hash >>> 0).toString(36);
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function recordKey(stageId, questionId) {
    return stageId + "/" + questionId;
  }

  function stageProgress(id) {
    const rounds = stageQuestions.get(id);
    return rounds.filter(q => state.records[recordKey(id, q.id)]).length;
  }

  function stageComplete(id) {
    return stageProgress(id) === stageQuestions.get(id).length;
  }

  function isOpen(id) {
    const index = stations.findIndex(station => station.id === id);
    return index === 0 || (index > 0 && stageComplete(stations[index - 1].id));
  }

  function stars() {
    return Object.values(state.records).filter(record => record.type === "correct").length;
  }

  function completedStations() {
    return stations.filter(station => stageComplete(station.id)).length;
  }

  function activeStation() {
    return stations.find(station => !stageComplete(station.id)) || stations[stations.length - 1];
  }

  function progressBar(value, total, label) {
    const percent = Math.round(value * 100 / total);
    return `<div class="progress" role="progressbar" aria-label="${label}" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="${total}"><span style="width:${percent}%"></span></div>`;
  }

  function mapIcon(station) {
    return `<span class="station-icon" aria-hidden="true">${station.icon}</span>`;
  }

  function actionsHeader() {
    starTotal.textContent = ar.format(stars());
    document.querySelector("#star-meter").setAttribute("aria-label", "النجوم: " + ar.format(stars()));
    soundButton.setAttribute("aria-pressed", String(state.effects));
    soundButton.textContent = state.effects ? "♪" : "♪̸";
    soundButton.title = state.effects ? "إيقاف المؤثرات" : "تشغيل المؤثرات";
    for (const link of document.querySelectorAll("[data-nav]")) {
      if (link.dataset.nav === (screen.name === "garden" ? "garden" : "map")) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  }

  function stageCard(station, index, activeId) {
    const open = isOpen(station.id);
    const finished = stageComplete(station.id);
    const active = station.id === activeId && !finished;
    const status = finished ? "أَكْمَلْتَهَا" : active ? "محطّتك الحالية" : "مُغْلَقَةٌ";
    const cls = `station-card theme-${station.theme} ${active ? "current" : open ? "complete" : "locked"}`;
    const tag = open ? "a" : "div";
    const link = open ? ` href="#play/${station.id}"` : "";
    return `<li><${tag} class="${cls}"${link}>
      <div class="station-head">${mapIcon(station)}<span class="station-num">المحطّة ${ar.format(index + 1)}</span></div>
      <h3>${station.title}</h3><p>${station.tag}</p>
      <div class="card-foot"><span>${status}</span><span aria-hidden="true">${finished ? "✓" : active ? "←" : "🔒"}</span></div>
    </${tag}></li>`;
  }

  function gardenCard(standalone = false) {
    const completed = completedStations();
    const stageText = [
      "مع كل محطّة تُكْمِلها، تنمو حديقتك.",
      "أنبتت البذرة أولى أوراقها. واصِل الرحلة!",
      "كبرت الشتلة، وظهرت أوراقٌ جديدة.",
      "امتدّت الأغصان وبدأت البراعم تظهر.",
      "بدأت الزهور تتفتّح في الحديقة.",
      "بقيت محطّة واحدة لتزهر حديقتك.",
      "أزهرت الحديقة! لقد أتممت المغامرة."
    ][completed];
    return `<section class="garden-card">
      <canvas class="garden-art" aria-hidden="true"></canvas>
      <div class="garden-card-body">
        <div class="garden-card-head"><h2>حديقتي</h2><span>${ar.format(completed)} من ${ar.format(stations.length)}</span></div>
        <p>${stageText}</p>
        ${progressBar(completed, stations.length, "نمو الحديقة")}
        ${standalone ? "" : '<a class="button" href="#garden">شاهِدْ حديقتك <span aria-hidden="true">←</span></a>'}
      </div>
    </section>`;
  }

  function renderMap() {
    const next = activeStation();
    const journeyDone = completedStations();
    const label = journeyDone === stations.length ? "شاهِدْ حديقتك" : stars() || Object.keys(state.records).length ? "أَكْمِلِ الرِّحْلَةَ" : "ابْدَأِ الْمُغَامَرَةَ";
    const href = journeyDone === stations.length ? "#garden" : `#play/${next.id}`;
    main.innerHTML = `<section class="hero" aria-labelledby="hero-title">
      <div class="hero-copy">
        <div class="eyebrow"><span aria-hidden="true">✦</span> مُرَاجَعَةُ لُغَتِي · الفَصْلُ الدِّرَاسِيُّ الأَوَّلُ</div>
        <h1 id="hero-title">سِرُّ <br><em>الحَدِيقَةِ</em></h1>
        <p>رَافِقْ فَوَّازًا، وَحُلَّ مُهِمَّاتِ لُغَتِي حَتَّى تُزْهِرَ حَدِيقَتُكَ.</p>
        <div class="hero-action"><a class="button gold" href="${href}">${label}<span class="arrow" aria-hidden="true">←</span></a></div>
      </div>
      <div class="hero-picture"><img src="assets/garden-hero.webp" width="1400" height="933" alt="طفلان يرعيان شتلة مضيئة في حديقة المدرسة"></div>
    </section>
    <div class="map-layout">
      <section aria-labelledby="map-heading">
        <div class="section-heading"><div><h2 id="map-heading">خَرِيطَةُ الرِّحْلَةِ</h2><p>أَكْمِلْ كُلَّ مَحَطَّةٍ لِتَفْتَحَ الَّتِي تَلِيهَا.</p></div>
        <span class="section-count">${ar.format(stations.length)} مَحَطَّاتٍ</span></div>
        <ol class="station-grid">${stations.map((station, index) => stageCard(station, index, next.id)).join("")}</ol>
      </section>
      ${gardenCard()}
    </div>`;
    drawGarden();
  }

  function renderGarden() {
    main.innerHTML = `<div class="stage-header"><a class="breadcrumb" href="#map"><span aria-hidden="true">→</span> عَوْدَةٌ إِلَى الْخَرِيطَةِ</a></div>
      <div class="section-heading"><div><h1>حَدِيقَتِي</h1><p>كُلُّ مَحَطَّةٍ تُنْبِتُ وَرَقَةً وَتَمْنَحُكَ شَارَةً.</p></div></div>
      <div class="garden-layout">
        ${gardenCard(true)}
        <section class="garden-badges"><h2>شَارَاتِي</h2><ol class="badge-list">
        ${stations.map(station => {
          const has = stageComplete(station.id);
          return `<li class="theme-${station.theme} ${has ? "" : "unearned"}"><span aria-hidden="true">${has ? station.icon : "◌"}</span><span>${station.badge}</span><small>${has ? "اكتسبتها" : "قريبًا"}</small></li>`;
        }).join("")}</ol></section>
      </div>
      <div class="garden-settings"><p>يُحفَظ تقدّمك على هذا المتصفح.</p><button type="button" class="text-button" data-action="reset-dialog">مسح التقدّم</button></div>`;
    drawGarden();
  }

  function drawGarden() {
    const canvas = main.querySelector(".garden-art");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * scale));
    canvas.height = Math.max(1, Math.round(rect.height * scale));
    const ctx = canvas.getContext("2d");
    const wide = rect.width;
    const high = rect.height;
    ctx.scale(scale, scale);
    if (!wide || !high) return;
    const background = ctx.createLinearGradient(0, 0, 0, high);
    background.addColorStop(0, "#d4e8cc");
    background.addColorStop(1, "#f3edcd");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, wide, high);

    function ellipse(x, y, rx, ry, color, angle = 0) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }

    ellipse(wide * .28, high * .23, 15, 15, "#fff2b8");
    ellipse(wide * .2, high * 1.11, wide * .45, high * .31, "#b7d1ac");
    ellipse(wide * .77, high * 1.12, wide * .57, high * .35, "#a6c8a0");
    ellipse(wide * .51, high * .87, Math.min(wide * .23, 65), high * .055, "#89a976");
    ellipse(wide * .51, high * .85, Math.min(wide * .14, 38), high * .032, "#73915c");

    const completed = completedStations();
    const mid = wide * .51;
    const base = high * .84;
    if (completed === 0) {
      ellipse(mid, base - 3, 6, 3, "#986631", -.45);
      return;
    }
    const peak = high * (.68 - completed * .082);
    ctx.strokeStyle = "#326548";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(mid, base);
    ctx.quadraticCurveTo(mid + 4, .57 * high, mid - 6, peak);
    ctx.stroke();
    for (let index = 0; index <= completed; index++) {
      const direction = index % 2 === 0 ? -1 : 1;
      const y = base - (index + 1) * (base - peak) / (completed + 2);
      const size = Math.min(20, wide * .087) * (1 - index * .062);
      ellipse(mid + direction * size * .75, y - 5, size, 5 + size * .22, index % 2 ? "#6da158" : "#3e8656", direction * -.43);
    }
    if (completed >= 4) {
      const blooms = completed - 3;
      for (let index = 0; index < blooms; index++) {
        const angle = (index - (blooms - 1) / 2) * 1.3;
        const x = mid - 6 + Math.sin(angle) * 26;
        const y = peak + Math.abs(angle) * 14;
        ctx.beginPath();
        ctx.moveTo(mid - 4, peak + 22);
        ctx.lineTo(x, y);
        ctx.stroke();
        for (let petal = 0; petal < 5; petal++) {
          const phase = petal * Math.PI * .4;
          ellipse(x + Math.cos(phase) * 6, y + Math.sin(phase) * 6, 4.7, 4.7, index % 2 ? "#e7a88e" : "#ffda77");
        }
        ellipse(x, y, 4.3, 4.3, "#ad7740");
      }
    }
  }

  function initialIndex(stageId) {
    const rounds = stageQuestions.get(stageId);
    const saved = Number(state.cursors[stageId]);
    if (Number.isInteger(saved) && saved >= 0 && saved < rounds.length && !state.records[recordKey(stageId, rounds[saved].id)]) return saved;
    const next = rounds.findIndex(question => !state.records[recordKey(stageId, question.id)]);
    return next < 0 ? 0 : next;
  }

  function startQuestion(stageId, index, practice = false) {
    const list = stageQuestions.get(stageId);
    const question = list[index];
    const record = state.records[recordKey(stageId, question.id)];
    current = {
      stageId, index, question, record, practice, submitted: false, selected: null,
      ordered: [], deleted: new Set(), placements: Array(question.items?.length || 0).fill(null),
      item: null, activeGap: 0, fields: [], notes: "", strokes: [], handMode: "draw"
    };
    state.cursors[stageId] = index;
    save();
    renderStage();
    actionsHeader();
  }

  function renderStage() {
    const { stageId, index, question } = current;
    const station = stageById.get(stageId);
    const list = stageQuestions.get(stageId);
    const count = stageProgress(stageId);
    const previouslyDone = current.record && !current.practice && !current.submitted;
    main.innerHTML = `<div class="stage-header">
      <a class="breadcrumb" href="#map"><span aria-hidden="true">→</span> عَوْدَةٌ إِلَى الْخَرِيطَةِ</a>
      ${question.story ? '<button class="button quiet" type="button" data-action="story">📖 اقْرَأِ النَّصَّ</button>' : ""}
    </div>
    <div class="stage-top theme-${station.theme}">
      ${mapIcon(station)}<div><h1>${station.title}</h1><p>${station.tag}</p></div>
      <div class="stage-stat"><strong>${ar.format(count)} من ${ar.format(list.length)}</strong>${progressBar(count, list.length, "مهام المحطّة")}</div>
    </div>
    <div class="play-layout theme-${station.theme}">
      <section class="question-pane" aria-labelledby="question-title">
        <div class="question-meta"><span class="kind-tag">${kinds[question.kind]}</span><span class="question-count">المهمّة ${ar.format(index + 1)} من ${ar.format(list.length)}</span></div>
        <h2 class="question-title" id="question-title" tabindex="-1">${esc(question.prompt)}</h2>
        ${question.context ? `<p class="question-context">${esc(question.context)}</p>` : ""}
        ${question.image ? `<img class="question-picture" src="${esc(question.image)}" alt="${question.id.endsWith("play") ? "طفلتان تلعبان قرب خيمة في الحديقة" : "أطفال يتعاونون في غرس شتلة"}">` : ""}
        <div class="question-content" id="answer-area">${previouslyDone ? "" : answerMarkup()}</div>
        <div class="feedback${previouslyDone ? " info" : ""}" id="feedback" role="status" aria-live="polite">${previouslyDone ? "سبق أن أتممت هذه المهمّة." : ""}</div>
        <div class="question-footer">
          ${previouslyDone ? '<button class="button check-button" type="button" data-action="next">التَّالِي <span class="arrow" aria-hidden="true">←</span></button><button type="button" class="button ghost" data-action="practice">أُحَاوِلُ مِنْ جَدِيدٍ</button>' : `<button class="button check-button" type="button" data-action="check">${question.kind === "open" || question.kind === "handwriting" ? "أَحْفَظُ إِجَابَتِي" : "تَحَقَّقْ"} <span aria-hidden="true">✓</span></button>`}
          ${index > 0 ? '<button class="text-button" type="button" data-action="prev">السَّابِقُ</button>' : ""}
          ${previouslyDone ? "" : '<button class="text-button defer-button" type="button" data-action="defer">أَحُلُّهَا لاحِقًا</button>'}
        </div>
      </section>
      <aside class="quest-panel" aria-label="مهمّات المحطّة">
        <h2>مَهَمَّاتُ الْمَحَطَّةِ</h2>
        <p>اختر رقم المهمّة للعودة إليها.</p>
        <div class="steps" id="step-list">${stepMarkup(list)}</div>
      </aside>
    </div>`;
    mountAnswer();
  }

  function stepMarkup(list) {
    return list.map((item, index) => {
      const done = state.records[recordKey(current.stageId, item.id)];
      const active = index === current.index;
      return `<button type="button" class="step ${done ? "done" : ""} ${active ? "current" : ""}" data-step="${index}" aria-label="المهمّة ${ar.format(index + 1)}${done ? "، مكتملة" : ""}"${active ? ' aria-current="step"' : ""}>${done && !active ? "✓" : ar.format(index + 1)}</button>`;
    }).join("");
  }

  function answerMarkup() {
    const { question } = current;
    switch (question.kind) {
      case "write": return '<label><span class="question-instruction">أكتب إجابتي.</span><textarea id="answer-text" class="answer-input" rows="2" maxlength="320" autocomplete="off" spellcheck="false"></textarea></label>';
      case "open": return '<label><span class="question-instruction">أكتب جملتي.</span><textarea id="answer-text" class="answer-input" rows="3" maxlength="400" autocomplete="off" spellcheck="false"></textarea></label>';
      case "dictation": return '<button type="button" class="button quiet dictation-action" data-action="audio">▶ اِسْتَمِعْ لِلْإِمْلَاءِ</button><label><span class="question-instruction">أكتب ما سمعته.</span><textarea id="answer-text" class="answer-input" rows="2" maxlength="320" autocomplete="off" spellcheck="false"></textarea></label>';
      case "pick": return `<div class="choice-list">${question.options.map((option, index) => `<button class="choice" type="button" data-option="${index}" aria-pressed="${current.selected === index}"><span aria-hidden="true">${letters[index]}</span>${esc(option)}</button>`).join("")}</div>`;
      case "gaps": return gapMarkup(question);
      case "order": return orderMarkup();
      case "remove": return removeMarkup();
      case "sort": return sortMarkup();
      case "handwriting": return handwritingMarkup();
      default: return "";
    }
  }

  function gapMarkup(question) {
    function slot(index, cls = "") {
      const sizeClass = question.punctuation ? "short-gap" : question.bank ? "" : "long-gap";
      return `<input type="text" class="${cls || sizeClass} ${current.activeGap === index && question.bank ? "active-gap" : ""}" data-gap="${index}" dir="rtl" aria-label="الفراغ ${ar.format(index + 1)}" value="${esc(current.fields[index])}" maxlength="75" autocomplete="off" spellcheck="false"${question.bank ? ' readonly inputmode="none"' : ""}>`;
    }
    const count = question.check.length;
    const bank = question.bank ? `<p class="question-instruction">اضغط على الفراغ، ثم اختر من البطاقات.</p><div class="chip-bank">${question.bank.map((value, index) => `<button type="button" class="chip" data-bank="${index}">${esc(value)}</button>`).join("")}</div>` : "";
    if (question.layout === "map") {
      return `<div class="field-map">${question.lines.slice(0, count).map((label, index) => `<label>${esc(label)}${slot(index, "answer-input")}</label>`).join("")}</div>`;
    }
    if (question.layout === "syllables") {
      return `<p class="question-instruction">أكتب مقطعًا واحدًا في كل خانة.</p><div class="syllable-slots">${Array.from({ length: count }, (_, index) => slot(index, "answer-input")).join("")}</div>`;
    }
    return `<div class="inline-gaps">${question.lines.slice(0, count + 1).map((line, index) => `${esc(line).replaceAll("\n", "<br>")}${index < count ? slot(index) : ""}`).join("")}</div>${bank}`;
  }

  function itemChip(itemIndex, action, extra = "") {
    return `<button class="chip ${extra}" type="button" data-${action}="${itemIndex}">${esc(current.question.items[itemIndex])}</button>`;
  }

  function orderMarkup() {
    const choices = current.question.items.map((_, index) => current.ordered.includes(index) ? "" : itemChip(index, "order")).join("");
    const placed = current.ordered.map(index => itemChip(index, "unorder")).join("");
    return `<p class="question-instruction">المس الكلمات بالترتيب. لإرجاع كلمة، المسها في السطر.</p>
      <div class="order-slots" aria-label="الجملة التي رتّبتها">${placed || "<span>رتِّبْ جُمْلَتَكَ هُنا</span>"}</div>
      <div class="chip-bank" aria-label="الكلمات المتاحة">${choices}</div>`;
  }

  function removeMarkup() {
    return `<p class="question-instruction">المس الكلمة لحذفها، والمسها مرّة أخرى لإعادتها.</p>
      <div class="chip-bank">${current.question.items.map((_, index) => `<button type="button" class="chip ${current.deleted.has(index) ? "removed" : ""}" aria-pressed="${current.deleted.has(index)}" data-remove="${index}">${esc(current.question.items[index])}</button>`).join("")}</div>`;
  }

  function sortMarkup() {
    const { question, item, placements } = current;
    const chips = question.items.map((word, index) => placements[index] === null ? `<button type="button" class="chip ${item === index ? "selected" : ""}" aria-pressed="${item === index}" data-sortitem="${index}">${esc(word)}</button>` : "").join("");
    return `<p class="question-instruction">المس كلمة، ثم المس عنوان مجموعتها. المس الكلمة في مجموعتها لإرجاعها.</p>
      <div class="chip-bank">${chips}</div>
      <div class="sort-groups">${question.groups.map((label, groupIndex) => `<section class="sort-group ${item === null ? "" : "available"}">
        <button type="button" class="place-button" data-sortgroup="${groupIndex}" aria-disabled="${item === null}">${esc(label)}</button>
        <div>${placements.map((value, index) => value === groupIndex ? itemChip(index, "unsort") : "").join("")}</div>
      </section>`).join("")}</div>`;
  }

  function handwritingMarkup() {
    const drawing = current.handMode === "draw";
    return `<div class="hand-tools">
      <button type="button" class="button ghost" data-action="hand-draw" aria-pressed="${drawing}">أَكْتُبُ بِإِصْبَعِي</button>
      <button type="button" class="button ghost" data-action="hand-type" aria-pressed="${!drawing}">أَكْتُبُ بِلَوْحَةِ الْمَفَاتِيحِ</button>
      ${drawing ? '<button class="text-button" type="button" data-action="clear-draw">امْسَحِ اللَّوْحَةَ</button>' : ""}
    </div>
    <div class="draw-pad">${drawing ? '<canvas class="draw-area" aria-label="لوحة الخطّ، استخدم إصبعك أو الفأرة، أو اختر الكتابة بلوحة المفاتيح"></canvas>' : `<textarea id="answer-text" class="writing-pad" maxlength="320" aria-label="أكتب الجملة" spellcheck="false">${esc(current.notes)}</textarea>`}</div>`;
  }

  function drawWriting(canvas, ctx) {
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    for (const ratio of [.27, .53, .79]) {
      ctx.strokeStyle = "#bdd0b4";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(0, height * ratio);
      ctx.lineTo(width, height * ratio);
      ctx.stroke();
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#245743";
    ctx.lineWidth = 3.5;
    for (const stroke of current.strokes) {
      ctx.beginPath();
      for (const [index, point] of stroke.entries()) {
        const x = point[0] * width;
        const y = point[1] * height;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  function mountAnswer() {
    const canvas = main.querySelector(".draw-area");
    if (!canvas) return;
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    drawWriting(canvas, ctx);
    let activePointer = null;
    let activeStroke = null;
    function point(event) {
      const rect = canvas.getBoundingClientRect();
      return [
        Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
        Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
      ];
    }
    canvas.addEventListener("pointerdown", event => {
      if (activePointer !== null || current.submitted || current.strokes.length >= 100) return;
      activePointer = event.pointerId;
      canvas.setPointerCapture(activePointer);
      activeStroke = [point(event)];
      current.strokes.push(activeStroke);
    });
    canvas.addEventListener("pointermove", event => {
      if (activePointer !== event.pointerId || !activeStroke || activeStroke.length >= 190) return;
      activeStroke.push(point(event));
      drawWriting(canvas, ctx);
    });
    function finish(event) {
      if (event.pointerId !== activePointer) return;
      activePointer = null;
      activeStroke = null;
    }
    canvas.addEventListener("pointerup", finish);
    canvas.addEventListener("pointercancel", finish);
  }

  function feedback(label, style) {
    const box = main.querySelector("#feedback");
    if (!box) return;
    box.className = `feedback ${style}`;
    box.textContent = label;
  }

  function refreshAnswer(selector) {
    main.querySelector("#answer-area").innerHTML = answerMarkup();
    mountAnswer();
    if (selector) main.querySelector(selector)?.focus({ preventScroll: true });
    feedback("", "");
  }

  function evaluate() {
    const { question, selected, ordered, deleted, placements, notes, fields, strokes, handMode } = current;
    const value = main.querySelector("#answer-text")?.value.trim() || notes;
    const normal = entry => normalize(entry, question.punctuation, question.reading);
    const valueCheck = entry => signature(normal(entry));
    switch (question.kind) {
      case "pick": return selected === null ? "empty" : signature(selected) === question.check;
      case "order": return ordered.length !== question.items.length ? "empty" : signature(ordered.join(",")) === question.check;
      case "remove": return !deleted.size ? "empty" : signature([...deleted].sort((a, b) => a - b).join(",")) === question.check;
      case "sort": return placements.includes(null) ? "empty" : placements.every((group, index) => signature(group) === question.check[index]);
      case "gaps": {
        const ready = question.check.every((_, index) => fields[index]?.trim());
        if (!ready) return "empty";
        if (question.pairs) return question.pairs.includes(signature(fields.map(normal).join("|")));
        if (question.distinct && new Set(fields.map(normal)).size !== fields.length) return false;
        return question.check.every((group, index) => group.includes(valueCheck(fields[index])));
      }
      case "open": {
        const clean = normalize(value, false, true);
        if (clean.split(" ").filter(word => /\p{L}/u.test(word)).length < 2) return "sentence";
        return question.requiredWord && !clean.split(" ").includes(question.requiredWord) ? "required-word" : "saved";
      }
      case "handwriting":
        if (handMode === "draw") return strokes.some(stroke => stroke.length >= 3) ? "saved" : "empty";
        return normal(value) === normal(question.context) ? "saved" : value ? false : "empty";
      default:
        if (!value.trim()) return "empty";
        return question.check.includes(valueCheck(value));
    }
  }

  function commitAnswer() {
    if (current.submitted) return;
    const result = evaluate();
    const { question, stageId } = current;
    if (result === "empty") {
      const text = {
        order: "رتِّب جميع الكلمات أولًا.", sort: "ضع كل كلمة في إحدى المجموعات.", remove: "اختر كلمةً واحدةً على الأقل لحذفها.",
        pick: "اختر إجابةً أولًا.", gaps: "أكمل جميع الفراغات أولًا.", handwriting: "اكتب على السطر أولًا."
      }[question.kind] || "اكتب إجابتك أولًا.";
      feedback(text, "info");
      return;
    }
    if (result === "sentence" || result === "required-word") {
      feedback(result === "sentence" ? "اكتب جملةً مفيدة من كلمتين أو أكثر." : "استخدم الكلمة المطلوبة في جملتك.", "info");
      return;
    }
    if (!result) {
      const retries = (current.retries || 0) + 1;
      current.retries = retries;
      const reminder = retries > 1 && question.story ? " يمكنك الرجوع إلى النص." : "";
      feedback("جرّب مرّةً أخرى." + reminder, "wrong");
      playSound(false);
      return;
    }

    const key = recordKey(stageId, question.id);
    const earned = !state.records[key];
    current.submitted = true;
    const newRecord = { type: result === "saved" ? "saved" : "correct" };
    if (result === "saved") {
      if (question.kind === "handwriting" && current.handMode === "draw") {
        newRecord.strokes = current.strokes.map(stroke => stroke.map(point => point.map(value => Number(value.toFixed(3)))));
      } else {
        newRecord.response = main.querySelector("#answer-text")?.value.trim() || current.notes;
      }
    }
    state.records[key] = newRecord;
    save();
    actionsHeader();
    if (result === "saved") {
      feedback("حَفِظْنَا إِجَابَتَكَ ✓", "ok");
    } else {
      feedback(earned ? "أَحْسَنْتَ! إِجَابَةٌ صَحِيحَةٌ · +١ نجمة" : "أَحْسَنْتَ! إِجَابَةٌ صَحِيحَةٌ", "ok");
    }
    if (earned) celebrate(stageComplete(stageId) ? 45 : 16);
    playSound(true);
    main.querySelectorAll("#answer-area button:not(.dictation-action), #answer-area input, #answer-area textarea").forEach(control => {
      control.disabled = true;
    });
    const check = main.querySelector(".check-button");
    check.dataset.action = "next";
    check.innerHTML = 'التَّالِي <span class="arrow" aria-hidden="true">←</span>';
    check.focus({ preventScroll: true });
    main.querySelector(".defer-button")?.remove();
    const rounds = stageQuestions.get(stageId);
    const count = stageProgress(stageId);
    main.querySelector(".stage-stat").innerHTML = `<strong>${ar.format(count)} من ${ar.format(rounds.length)}</strong>${progressBar(count, rounds.length, "مهام المحطّة")}`;
    main.querySelector("#step-list").innerHTML = stepMarkup(rounds);
  }

  function nextQuestion(deferred = false) {
    const { index, stageId } = current;
    const rounds = stageQuestions.get(stageId);
    const count = stageProgress(stageId);
    if (count === rounds.length) {
      location.hash = "done/" + stageId;
      return;
    }
    const pending = rounds.map((question, candidate) => state.records[recordKey(stageId, question.id)] ? -1 : candidate).filter(candidate => candidate >= 0);
    const target = pending.find(candidate => candidate > index) ?? pending.find(candidate => candidate !== index);
    if (target === undefined && deferred) {
      feedback("بَقِيَتْ هَذِهِ الْمُهِمَّةُ لِتُكْمِلَ الْمَحَطَّةَ.", "info");
      return;
    }
    moveQuestion(target ?? index);
  }

  function moveQuestion(index, practice = false) {
    if (!current) return;
    if (!stageQuestions.get(current.stageId)[index]) return;
    stopDictation();
    startQuestion(current.stageId, index, practice);
    main.querySelector("#question-title")?.focus();
  }

  function renderSummary(stageId) {
    const station = stageById.get(stageId);
    const index = stations.indexOf(station);
    const next = stations[index + 1];
    const rounds = stageQuestions.get(stageId);
    const stageStars = rounds.filter(question => state.records[recordKey(stageId, question.id)]?.type === "correct").length;
    main.innerHTML = `<div class="stage-header"><a class="breadcrumb" href="#map"><span aria-hidden="true">→</span> عَوْدَةٌ إِلَى الْخَرِيطَةِ</a></div>
      <section class="summary-panel theme-${station.theme}">
        ${mapIcon(station)}
        <h1>${next ? "أَتْمَمْتَ الْمَحَطَّةَ!" : "أَزْهَرَتْ حَدِيقَتُكَ!"}</h1>
        <p>حَصَلْتَ عَلَى شَارَةِ «${station.badge}».</p>
        <ul class="summary-stats"><li><strong>${ar.format(rounds.length)}</strong> مهمّة مكتملة</li><li><strong>${ar.format(stageStars)}</strong> نجمة</li></ul>
        <div class="summary-actions">
          <a class="button" href="${next ? "#play/" + next.id : "#garden"}">${next ? "الْمَحَطَّةُ التَّالِيَةُ" : "شَاهِدْ حَدِيقَتَكَ"} <span aria-hidden="true">←</span></a>
          <a class="button ghost" href="#map">الْخَرِيطَةُ</a>
        </div>
      </section>`;
    celebrate(48);
  }

  function renderRoute(focus = false) {
    stopDictation();
    if (dialog.open) dialog.close();
    const [name, id] = location.hash.slice(1).split("/");
    current = null;
    if (name === "garden") {
      screen = { name: "garden" };
      renderGarden();
    } else if ((name === "play" || name === "done") && stageById.has(id) && isOpen(id)) {
      screen = { name, id };
      if (name === "done" && stageComplete(id)) renderSummary(id);
      else startQuestion(id, initialIndex(id));
    } else {
      screen = { name: "map" };
      renderMap();
    }
    actionsHeader();
    if (focus) {
      window.scrollTo({ top: 0, behavior: "instant" });
      main.focus({ preventScroll: true });
    }
  }

  function showModal(content) {
    modalContent.innerHTML = content;
    modalContent.querySelector("h2").id = "modal-title";
    dialog.showModal();
  }

  function stopDictation() {
    if (dictationPlayer) {
      dictationPlayer.pause();
      dictationPlayer = null;
    }
  }

  async function playDictation(button) {
    if (dictationPlayer && !dictationPlayer.paused) {
      stopDictation();
      button.textContent = "▶ اِسْتَمِعْ لِلْإِمْلَاءِ";
      return;
    }
    const player = new Audio(current.question.audio);
    dictationPlayer = player;
    button.textContent = "■ أَوْقِفِ الصَّوْتَ";
    player.addEventListener("ended", () => {
      button.textContent = "▶ أَعِدِ الاسْتِمَاعَ";
      if (dictationPlayer === player) dictationPlayer = null;
    }, { once: true });
    try {
      await player.play();
    } catch {
      if (dictationPlayer !== player) return;
      dictationPlayer = null;
      button.textContent = "▶ حَاوِلِ الاسْتِمَاعَ";
      feedback("لم يعمل الصوت. جرّب الاستماع مرّةً أخرى.", "info");
    }
  }

  function playSound(success) {
    if (!state.effects || !window.AudioContext) return;
    try {
      audioContext ||= new AudioContext();
      if (audioContext.state === "suspended") void audioContext.resume().catch(() => {});
      const melody = success ? [525, 662, 785] : [370, 320];
      melody.forEach((frequency, index) => {
        const tone = audioContext.createOscillator();
        const volume = audioContext.createGain();
        const start = audioContext.currentTime + index * .07;
        tone.type = "sine";
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(.0001, start);
        volume.gain.exponentialRampToValueAtTime(.08, start + .015);
        volume.gain.exponentialRampToValueAtTime(.0001, start + .14);
        tone.connect(volume);
        volume.connect(audioContext.destination);
        tone.start(start);
        tone.stop(start + .15);
      });
    } catch {
      // Optional feedback sound should never interrupt an activity.
    }
  }

  function celebrate(count) {
    if (reduceMotion.matches) return;
    const colors = ["#e1a83e", "#73ae75", "#f0ce75", "#cb877e", "#91bba2"];
    const canvas = document.querySelector("#effects");
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    const ctx = canvas.getContext("2d");
    const box = main.querySelector(".question-title, .summary-panel h1")?.getBoundingClientRect();
    const sourceX = box ? box.left + box.width * .55 : innerWidth / 2;
    const sourceY = box ? box.top + 70 : innerHeight * .35;
    const particles = Array.from({ length: count }, (_, index) => ({
      x: sourceX, y: sourceY, vx: (Math.random() - .5) * 9, vy: -2 - Math.random() * 6,
      color: colors[index % colors.length], length: 3 + Math.random() * 5, spin: (Math.random() - .5) * .25
    }));
    effects = { particles, ctx, canvas, age: 0 };
    cancelAnimationFrame(effectFrame);
    effectFrame = requestAnimationFrame(tickEffects);
  }

  function tickEffects() {
    paintEffects();
    if (effects) effectFrame = requestAnimationFrame(tickEffects);
  }

  function paintEffects() {
    if (!effects) return;
    const { ctx, canvas, particles } = effects;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    effects.age++;
    if (effects.age > 57) {
      effects = null;
      return;
    }
    for (const particle of particles) {
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.vy += .22;
      ctx.save();
      ctx.globalAlpha = 1 - effects.age / 58;
      ctx.translate(particle.x, particle.y);
      ctx.rotate(effects.age * particle.spin);
      ctx.fillStyle = particle.color;
      ctx.fillRect(-2, -2, particle.length, particle.length * .66);
      ctx.restore();
    }
  }

  soundButton.addEventListener("click", () => {
    state.effects = !state.effects;
    save();
    actionsHeader();
    if (state.effects) playSound(true);
  });

  dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });

  document.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const { action } = button.dataset;
    if (action === "help") {
      showModal('<h2>كَيْفَ أَلْعَبُ؟</h2><ol><li>افتح المحطّة المتاحة من الخريطة.</li><li>أجب، ثم اضغط «تَحَقَّقْ». يمكنك أن تحاول من جديد أو تؤجّل المهمّة.</li><li>عندما تُكمل كل المهمّات، تكسب شارةً وتنمو حديقتك.</li></ol>');
      return;
    }
    if (action === "reset-dialog") {
      showModal('<h2>مَسْحُ التَّقَدُّمِ</h2><p>إذا مسحت تقدّمك، ستعود إلى المحطّة الأولى وتبدأ حديقتك من جديد.</p><button class="button warn" type="button" data-action="reset-confirm">امْسَحِ التَّقَدُّمَ</button><button class="button ghost" type="button" data-action="close">إِلْغَاءٌ</button>');
      return;
    }
    if (action === "reset-confirm") {
      state = { records: {}, cursors: {}, effects: state.effects };
      save();
      dialog.close();
      location.hash = "map";
      return;
    }
    if (action === "close") {
      dialog.close();
      return;
    }
    if (!current) return;

    const { question } = current;
    if (button.dataset.step !== undefined) {
      moveQuestion(Number(button.dataset.step));
      return;
    }
    if (action === "story") {
      const story = stories[question.story];
      showModal(`<h2>${esc(story.title)}</h2>${story.paragraphs.map(paragraph => `<p>${esc(paragraph)}</p>`).join("")}`);
      return;
    }
    if (action === "audio") {
      void playDictation(button);
      return;
    }
    if (action === "practice") moveQuestion(current.index, true);
    else if (action === "prev") moveQuestion(current.index - 1);
    else if (action === "next") nextQuestion();
    else if (action === "defer") nextQuestion(true);
    else if (action === "check") commitAnswer();
    else if (!current.submitted) {
      const target = Object.keys(button.dataset)[0];
      const index = Number(button.dataset[target]);
      switch (target) {
        case "option": {
          current.selected = index;
          for (const option of main.querySelectorAll("[data-option]")) {
            const selected = Number(option.dataset.option) === index;
            option.classList.toggle("selected", selected);
            option.setAttribute("aria-pressed", String(selected));
          }
          feedback("", "");
          break;
        }
        case "order": current.ordered.push(index); refreshAnswer(`[data-unorder="${index}"]`); break;
        case "unorder": current.ordered = current.ordered.filter(option => option !== index); refreshAnswer(`[data-order="${index}"]`); break;
        case "remove":
          if (current.deleted.has(index)) current.deleted.delete(index);
          else current.deleted.add(index);
          refreshAnswer(`[data-remove="${index}"]`);
          break;
        case "sortitem":
          current.item = current.item === index ? null : index;
          refreshAnswer(current.item === null ? `[data-sortitem="${index}"]` : "[data-sortgroup]");
          break;
        case "sortgroup":
          if (current.item !== null) {
            const placed = current.item;
            current.placements[placed] = index;
            current.item = null;
            refreshAnswer(`[data-unsort="${placed}"]`);
          }
          break;
        case "unsort": current.placements[index] = null; refreshAnswer(`[data-sortitem="${index}"]`); break;
        case "bank": {
          current.fields[current.activeGap] = question.bank[index];
          const next = question.check.findIndex((_, candidate) => !current.fields[candidate]);
          if (next !== -1) current.activeGap = next;
          refreshAnswer(`[data-bank="${index}"]`);
          break;
        }
        case "action":
          if (action === "clear-draw") current.strokes = [];
          else if (action === "hand-draw") current.handMode = "draw";
          else if (action === "hand-type") current.handMode = "type";
          else break;
          refreshAnswer(`[data-action="${action}"]`);
          break;
      }
    }
  });

  main.addEventListener("input", event => {
    if (!current) return;
    if (event.target.matches("[data-gap]")) current.fields[Number(event.target.dataset.gap)] = event.target.value;
    if (event.target.id === "answer-text") current.notes = event.target.value;
    feedback("", "");
  });

  main.addEventListener("focusin", event => {
    if (!current?.question.bank || !event.target.matches("[data-gap]")) return;
    current.activeGap = Number(event.target.dataset.gap);
    main.querySelectorAll("[data-gap]").forEach(input => input.classList.toggle("active-gap", input === event.target));
  });

  main.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.target.tagName === "TEXTAREA" || !event.target.matches("[data-gap]") || current?.question.bank) return;
    event.preventDefault();
    commitAnswer();
  });

  window.addEventListener("hashchange", () => renderRoute(true));
  window.addEventListener("resize", () => {
    if (main.querySelector(".garden-art")) drawGarden();
  });

  window.render_game_to_text = () => JSON.stringify({
    screen: screen.name,
    station: screen.id || activeStation().id,
    completedStations: completedStations(),
    stars: stars(),
    openStations: stations.filter(station => isOpen(station.id)).map(station => station.id),
    activity: current ? {
      number: current.index + 1, total: stageQuestions.get(current.stageId).length,
      type: current.question.kind, prompt: current.question.prompt,
      choices: current.question.options || current.question.items || current.question.bank || [],
      submitted: current.submitted, status: main.querySelector("#feedback")?.textContent || ""
    } : null
  });

  window.advanceTime = milliseconds => {
    const frames = Math.min(60, Math.ceil(milliseconds / (1000 / 60)));
    for (let index = 0; index < frames && effects; index++) paintEffects();
  };

  renderRoute();
})();
