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
  let streak = 0;
  let drag = null;
  let suppressChipClick = false;
  let screen = { name: "map" };
  let current = null;
  let effects = null;
  let effectFrame = 0;
  let audioContext = null;
  let dictationPlayer = null;

  function readState() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return { records: saved.records || {}, cursors: saved.cursors || {}, seeds: saved.seeds || {}, boosts: saved.boosts || 0, effects: saved.effects !== false };
    } catch {
      return { records: {}, cursors: {}, seeds: {}, boosts: 0, effects: true };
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
      const active = link.dataset.nav === (screen.name === "garden" ? "garden" : "map");
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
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

  function packsFor(stageId) {
    const rounds = stageQuestions.get(stageId);
    const count = rounds.length > 16 ? 4 : rounds.length < 7 ? 2 : 3;
    return Array.from({ length: count }, (_, index) => {
      const start = Math.floor(rounds.length * index / count);
      const stop = Math.floor(rounds.length * (index + 1) / count);
      const indexes = Array.from({ length: stop - start }, (_, offset) => start + offset);
      const done = indexes.every(i => state.records[recordKey(stageId, rounds[i].id)]);
      return { id: String(index), index, indexes, done, label: "الصندوق " + ar.format(index + 1) };
    }).map((pack, index, packs) => ({ ...pack, open: index === 0 || packs[index - 1].done }));
  }

  function gameGates(stageId) {
    if (stageId !== "hub") return packsFor(stageId);
    return stations.map(station => ({
      id: station.id, label: station.title, open: isOpen(station.id), done: stageComplete(station.id)
    }));
  }

  function lightCharge() {
    return Math.min(3, Math.max(0, Object.keys(state.seeds).length - state.boosts * 3));
  }

  function updateCharge() {
    const button = main.querySelector(".game-boost");
    if (!button) return;
    const charge = lightCharge();
    button.disabled = charge < 3;
    button.querySelector("small").textContent = ar.format(charge) + " من ٣";
  }

  function gameShell(stageId, paused = false) {
    const hub = stageId === "hub";
    const area = hub ? null : stageById.get(stageId);
    const gates = gameGates(stageId);
    const goal = gates.find(gate => gate.open && !gate.done);
    const progress = hub ? completedStations() : gates.filter(gate => gate.done).length;
    return `<section class="game-view game-${stageId} ${paused ? "game-in-puzzle" : ""}" aria-label="${hub ? "عالم مغامرة لغتي" : area.title}">
      <div class="game-hud">
        <div class="hud-identity">
          ${hub ? '<span class="hud-emblem" aria-hidden="true">✦</span>' : '<a class="game-back" href="#map" aria-label="العودة إلى عالم المغامرة">→</a>'}
          <div><div class="hud-kicker">${hub ? "مُغَامَرَةُ لُغَتِي" : "سِرُّ الحَدِيقَةِ"}</div>
          <h1>${hub ? 'سِرُّ <em>الحَدِيقَةِ</em>' : area.title}</h1></div>
        </div>
        <div class="hud-inventory">
          <span class="hud-token" title="بذور الضوء"><span aria-hidden="true">◆</span> <strong id="seed-meter">${ar.format(Object.keys(state.seeds).length)}</strong><small>بذرة</small></span>
          <span class="hud-token hud-doors"><span aria-hidden="true">◈</span> ${ar.format(progress)} من ${ar.format(gates.length)}</span>
          <button class="hud-icon" type="button" data-action="fullscreen" aria-label="شاشة كاملة" title="شاشة كاملة">⛶</button>
        </div>
      </div>
      <div class="game-frame">
        <canvas class="game-world" aria-label="حرّك فواز بالأسهم أو اضغط على الأرض واستخدم Enter لفتح البوابة." tabindex="0"></canvas>
        <div class="game-status"><span class="game-status-light" aria-hidden="true"></span><span data-game-notice role="status">${goal ? (hub ? "اعبر إلى " : "افتح ") + goal.label : "جميع البوابات مفتوحة!"}</span></div>
        ${paused ? "" : `<div class="game-dpad" role="group" aria-label="أزرار الحركة">
          <button type="button" class="dpad-up" data-direction="ArrowUp" aria-label="أعلى">↑</button>
          <button type="button" class="dpad-left" data-direction="ArrowLeft" aria-label="يسار">←</button>
          <button type="button" class="dpad-right" data-direction="ArrowRight" aria-label="يمين">→</button>
          <button type="button" class="dpad-down" data-direction="ArrowDown" aria-label="أسفل">↓</button>
        </div>
        <div class="game-controls">
          <button class="game-boost" type="button" data-action="boost" ${lightCharge() < 3 ? "disabled" : ""}><b aria-hidden="true">⚡</b><span>دَفْعَةُ ضَوْءٍ<small>${ar.format(lightCharge())} من ٣</small></span></button>
          <button class="game-target" type="button" data-action="guide" data-goal="${goal?.id || ""}" ${goal ? "" : "hidden"}><b aria-hidden="true">◎</b><span>دَلِيلُ الطَّرِيقِ</span></button>
          <button class="game-use" type="button" data-action="use" aria-label="تفاعل"><b aria-hidden="true">✦</b><span>افْتَحْ</span></button>
        </div>`}
      </div>
      <div class="game-toolbelt">
        <span class="game-desktop-help"><kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd> <kbd>←</kbd> للحركة · <kbd>Enter</kbd> للفتح · <kbd>Shift</kbd> لدفعة الضوء</span>
        <span class="game-touch-help">المس الأرض للتحرّك</span>
        ${hub ? `<div class="gate-select"><label for="travel-stop">بَوَّابَاتُ الْعَالَمِ</label><select id="travel-stop" aria-label="اختر بوابة مفتوحة">${gates.map(gate => `<option value="${gate.id}" ${gate.open ? "" : "disabled"} ${gate.id === goal?.id ? "selected" : ""}>${gate.done ? "✓ " : gate.open ? "" : "🔒 "}${gate.label}</option>`).join("")}</select><button class="hud-icon" data-action="travel" type="button" aria-label="اذهب إلى البوابة المختارة">←</button></div>` : '<a href="#map" class="game-return">← سَاحَةُ الْبَوَّابَاتِ</a>'}
      </div>
    </section>`;
  }

  function mountWorld(stageId, paused = false) {
    const world = main.querySelector(".game-world");
    LughatiAdventure.start({
      canvas: world,
      id: stageId,
      themeIndex: Math.max(0, stations.findIndex(station => station.id === stageId)),
      nodes: gameGates(stageId),
      paused,
      taken: id => state.seeds[id],
      onSeed(id) {
        state.seeds[id] = true;
        save();
        const meter = main.querySelector("#seed-meter");
        if (!meter) return;
        meter.textContent = ar.format(Object.keys(state.seeds).length);
        meter.closest(".hud-token").animate([{ transform: "scale(1)" }, { transform: "scale(1.16)" }, { transform: "scale(1)" }], reduceMotion.matches ? 0 : 380);
        updateCharge();
        playSound(true, "seed");
      },
      onBoost() {
        if (lightCharge() < 3) return false;
        state.boosts++;
        save();
        updateCharge();
        playSound(true, "portal");
        return true;
      },
      onNear(node) {
        const use = main.querySelector(".game-use");
        if (!use) return;
        use.classList.toggle("game-ready", !!node?.open);
        use.querySelector("span").textContent = node?.open ? (stageId === "hub" ? "ادْخُلْ" : "افْتَحِ الصُّنْدُوقَ") : "افْتَحْ";
      },
      onArrive(node) {
        main.querySelector("[data-game-notice]").textContent = "✦ " + node.label;
        playSound(true, "portal");
      },
      onActivate(node) {
        location.hash = stageId === "hub" ? "field/" + node.id : "play/" + stageId + "/" + node.id;
      }
    });
  }

  function renderMap() {
    main.dataset.view = "world";
    main.innerHTML = gameShell("hub");
    mountWorld("hub");
  }

  function renderField(stageId) {
    main.dataset.view = "world";
    main.innerHTML = gameShell(stageId);
    mountWorld(stageId);
  }

  function renderLoot(stageId, pack) {
    main.dataset.view = "reward";
    const station = stageById.get(stageId);
    const next = packsFor(stageId).find(box => box.open && !box.done);
    main.innerHTML = `<section class="quest-victory theme-${station.theme}">
      <div class="victory-keepsake" aria-hidden="true">✦</div>
      <div class="victory-symbol" aria-hidden="true">🗝️</div>
      <h1>فَتَحْتَ ${pack.label}!</h1>
      <p>${next ? "ظهر " + next.label + " في الساحة." : "أُنجِزَتْ مهمّات المحطّة."}</p>
      <a class="button gold" href="#field/${stageId}">أَكْمِلِ اللَّعِبَ <span aria-hidden="true">←</span></a>
    </section>`;
    celebrate(35);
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

  function initialIndex(stageId, pack) {
    const rounds = stageQuestions.get(stageId);
    const saved = Number(state.cursors[stageId]);
    if (Number.isInteger(saved) && pack.indexes.includes(saved) && !state.records[recordKey(stageId, rounds[saved].id)]) return saved;
    return pack.indexes.find(index => !state.records[recordKey(stageId, rounds[index].id)]) ?? pack.indexes[0];
  }

  function startQuestion(stageId, index, practice, pack) {
    const list = stageQuestions.get(stageId);
    const question = list[index];
    const record = state.records[recordKey(stageId, question.id)];
    current = {
      stageId, index, question, record, practice, pack, submitted: false, selected: null,
      ordered: [], deleted: new Set(), placements: Array(question.items?.length || 0).fill(null),
      item: null, activeGap: 0, fields: [], notes: "", strokes: [], handMode: "draw"
    };
    state.cursors[stageId] = index;
    save();
    renderStage();
    actionsHeader();
  }

  function renderStage() {
    const { stageId, index, question, pack } = current;
    const station = stageById.get(stageId);
    const list = stageQuestions.get(stageId);
    const round = pack.indexes.indexOf(index);
    const previouslyDone = current.record && !current.practice && !current.submitted;
    if (!main.querySelector(".challenge-overlay")) {
      main.dataset.view = "challenge";
      main.innerHTML = gameShell(stageId, true) + '<div class="challenge-overlay"></div>';
      mountWorld(stageId, true);
    }
    main.querySelector(".challenge-overlay").innerHTML = `<section class="challenge-window theme-${station.theme}" aria-labelledby="question-title">
      <div class="challenge-top">
        <div class="challenge-locator"><span aria-hidden="true">✦</span> ${station.title} <span aria-hidden="true">/</span> ${pack.label}</div>
        <a class="challenge-close" href="#field/${stageId}" aria-label="العودة إلى الساحة">×</a>
      </div>
      <div class="challenge-content">
        <div class="challenge-meta">
          <span class="kind-tag">${kinds[question.kind]}</span>
          <div class="challenge-tracker" id="step-list" aria-label="خطوات التحدي">${stepMarkup(list, pack)}</div>
          <span class="question-count">${ar.format(round + 1)} من ${ar.format(pack.indexes.length)}</span>
        </div>
        <section class="question-pane kind-${question.kind}" aria-labelledby="question-title">
          <h2 class="question-title" id="question-title" tabindex="-1">${esc(question.prompt)}</h2>
          ${question.story ? '<button class="button quiet story-button" type="button" data-action="story">📖 اقْرَأِ النَّصَّ</button>' : ""}
          ${question.context ? `<p class="question-context">${esc(question.context)}</p>` : ""}
          ${question.image ? `<img class="question-picture" src="${esc(question.image)}" alt="${question.id.endsWith("play") ? "طفلتان تلعبان قرب خيمة في الحديقة" : "أطفال يتعاونون في غرس شتلة"}">` : ""}
          <div class="question-content" id="answer-area">${previouslyDone ? "" : answerMarkup()}</div>
          <div class="feedback${previouslyDone ? " info" : ""}" id="feedback" role="status" aria-live="polite">${previouslyDone ? "سبق أن أتممت هذه المهمّة." : ""}</div>
          <div class="question-footer">
            ${previouslyDone ? '<button class="button check-button" type="button" data-action="next">التَّالِي <span class="arrow" aria-hidden="true">←</span></button><button type="button" class="button ghost" data-action="practice">أُحَاوِلُ مِنْ جَدِيدٍ</button>' : `<button class="button check-button" type="button" data-action="check">${question.kind === "open" || question.kind === "handwriting" ? "أَحْفَظُ إِجَابَتِي" : "تَحَقَّقْ"} <span aria-hidden="true">✓</span></button>`}
            ${round > 0 ? '<button class="text-button" type="button" data-action="prev">السَّابِقُ</button>' : ""}
            ${previouslyDone ? "" : '<button class="text-button defer-button" type="button" data-action="defer">أَحُلُّهَا لاحِقًا</button>'}
          </div>
        </section>
      </div>
    </section>`;
    mountAnswer();
  }

  function stepMarkup(list, pack) {
    return pack.indexes.map((index, number) => {
      const item = list[index];
      const done = state.records[recordKey(current.stageId, item.id)];
      const active = index === current.index;
      return `<button type="button" class="step ${done ? "done" : ""} ${active ? "current" : ""}" data-step="${index}" aria-label="المهمّة ${ar.format(number + 1)}${done ? "، مكتملة" : ""}"${active ? ' aria-current="step"' : ""}>${done && !active ? "✓" : ar.format(number + 1)}</button>`;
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
    return `<button class="chip ${action === "order" ? "draggable-chip " : ""}${extra}" type="button" data-${action}="${itemIndex}">${esc(current.question.items[itemIndex])}</button>`;
  }

  function orderMarkup() {
    const choices = current.question.items.map((_, index) => current.ordered.includes(index) ? "" : itemChip(index, "order")).join("");
    const placed = current.ordered.map(index => itemChip(index, "unorder")).join("");
    return `<p class="question-instruction">اسحب الكلمات إلى السطر بالترتيب، أو المسها. المس الكلمة في السطر لإرجاعها.</p>
      <div class="order-slots" data-drop="order" aria-label="الجملة التي رتّبتها">${placed || "<span>رتِّبْ جُمْلَتَكَ هُنا</span>"}</div>
      <div class="chip-bank" aria-label="الكلمات المتاحة">${choices}</div>`;
  }

  function removeMarkup() {
    return `<p class="question-instruction">المس الكلمة لحذفها، والمسها مرّة أخرى لإعادتها.</p>
      <div class="chip-bank">${current.question.items.map((_, index) => `<button type="button" class="chip ${current.deleted.has(index) ? "removed" : ""}" aria-pressed="${current.deleted.has(index)}" data-remove="${index}">${esc(current.question.items[index])}</button>`).join("")}</div>`;
  }

  function sortMarkup() {
    const { question, item, placements } = current;
    const chips = question.items.map((word, index) => placements[index] === null ? `<button type="button" class="chip draggable-chip ${item === index ? "selected" : ""}" aria-pressed="${item === index}" data-sortitem="${index}">${esc(word)}</button>` : "").join("");
    return `<p class="question-instruction">اسحب كل كلمة إلى مجموعتها، أو المس الكلمة ثم عنوان المجموعة.</p>
      <div class="chip-bank">${chips}</div>
      <div class="sort-groups">${question.groups.map((label, groupIndex) => `<section class="sort-group ${item === null ? "" : "available"}" data-drop="${groupIndex}">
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
      streak = 0;
      main.querySelector(".challenge-window")?.animate([
        { transform: "translateX(0)" }, { transform: "translateX(6px)" },
        { transform: "translateX(-6px)" }, { transform: "translateX(0)" }
      ], reduceMotion.matches ? 0 : 220);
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
      if (earned) streak++;
      const bonus = earned && streak > 1 ? " · سلسلة ×" + ar.format(streak) : "";
      feedback(earned ? "أَحْسَنْتَ! إِجَابَةٌ صَحِيحَةٌ · +١ نجمة" + bonus : "أَحْسَنْتَ! إِجَابَةٌ صَحِيحَةٌ", "ok");
      main.querySelector(".challenge-window").classList.add("challenge-victory");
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
    const pack = current.pack;
    const partDone = pack.indexes.every(i => state.records[recordKey(stageId, rounds[i].id)]);
    if (partDone) check.firstChild.textContent = "افتح الصندوق ";
    main.querySelector("#step-list").innerHTML = stepMarkup(rounds, pack);
  }

  function nextQuestion(deferred = false) {
    const { index, stageId, pack } = current;
    const rounds = stageQuestions.get(stageId);
    const pending = pack.indexes.filter(candidate => !state.records[recordKey(stageId, rounds[candidate].id)]);
    if (!pending.length) {
      location.hash = stageComplete(stageId) ? "done/" + stageId : "loot/" + stageId + "/" + pack.id;
      return;
    }
    const target = pending.find(candidate => candidate > index) ?? pending.find(candidate => candidate !== index);
    if (target === undefined && deferred) {
      feedback("بَقِيَتْ هَذِهِ الْمُهِمَّةُ لِتَفْتَحَ الصُّنْدُوقَ.", "info");
      return;
    }
    moveQuestion(target ?? index);
  }

  function moveQuestion(index, practice = false) {
    if (!current?.pack.indexes.includes(index)) return;
    stopDictation();
    startQuestion(current.stageId, index, practice, current.pack);
    window.scrollTo({ top: 0, behavior: "instant" });
    main.querySelector("#question-title")?.focus({ preventScroll: true });
  }

  function renderSummary(stageId) {
    main.dataset.view = "reward";
    const station = stageById.get(stageId);
    const index = stations.indexOf(station);
    const next = stations[index + 1];
    const rounds = stageQuestions.get(stageId);
    const stageStars = rounds.filter(question => state.records[recordKey(stageId, question.id)]?.type === "correct").length;
    main.innerHTML = `<div class="stage-header"><a class="breadcrumb" href="#map"><span aria-hidden="true">→</span> عَوْدَةٌ إِلَى الْخَرِيطَةِ</a></div>
      <section class="summary-panel quest-victory theme-${station.theme}">
        <div class="victory-keepsake" aria-hidden="true">✦</div>
        ${mapIcon(station)}
        <h1>${next ? "أَتْمَمْتَ الْمَحَطَّةَ!" : "أَزْهَرَتْ حَدِيقَتُكَ!"}</h1>
        <p>حَصَلْتَ عَلَى شَارَةِ «${station.badge}».</p>
        <ul class="summary-stats"><li><strong>${ar.format(rounds.length)}</strong> مهمّة مكتملة</li><li><strong>${ar.format(stageStars)}</strong> نجمة</li></ul>
        <div class="summary-actions">
          <a class="button gold" href="${next ? "#map" : "#garden"}">${next ? "اعْبُرْ لِلْمَحَطَّةِ التَّالِيَةِ" : "شَاهِدْ حَدِيقَتَكَ"} <span aria-hidden="true">←</span></a>
          <a class="button ghost" href="#map">الْخَرِيطَةُ</a>
        </div>
      </section>`;
    celebrate(48);
  }

  function renderRoute(focus = false) {
    if (drag) finishDrag({ pointerId: drag.pointer }, true);
    LughatiAdventure.stop();
    stopDictation();
    if (dialog.open) dialog.close();
    const [name, id, packId] = location.hash.slice(1).split("/");
    current = null;
    main.replaceChildren();
    main.dataset.view = "";
    if (name === "garden") {
      screen = { name: "garden" };
      renderGarden();
    } else if (stageById.has(id) && isOpen(id) && ["field", "play", "done", "loot"].includes(name)) {
      const pack = packsFor(id).find(item => item.id === packId);
      screen = { name, id };
      if (name === "done" && stageComplete(id)) renderSummary(id);
      else if (name === "loot" && pack?.done) renderLoot(id, pack);
      else if (name === "play" && pack?.open) startQuestion(id, initialIndex(id, pack), false, pack);
      else {
        screen = { name: "field", id };
        renderField(id);
      }
    } else {
      screen = { name: "map" };
      renderMap();
    }
    actionsHeader();
    if (focus) {
      window.scrollTo({ top: 0, behavior: "instant" });
      (main.querySelector(".question-title, .game-world:not(.game-in-puzzle .game-world)") || main).focus({ preventScroll: true });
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

  function playSound(success, variant = "answer") {
    if (!state.effects || !window.AudioContext) return;
    try {
      audioContext ||= new AudioContext();
      if (audioContext.state === "suspended") void audioContext.resume().catch(() => {});
      const melody = variant === "portal" ? [330, 440, 590, 870] : variant === "seed" ? [790, 1050] : variant === "place" ? [660] : success ? [525, 662, 785] : [370, 320];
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
      showModal('<h2>كَيْفَ أَلْعَبُ؟</h2><ol><li>المس الأرض أو استخدم الأسهم لتحريك فَوّاز.</li><li>اقترب من بوابة مضيئة واضغط «افتح» أو Enter. دليل الطريق يساعدك على الوصول إليها.</li><li>افتح الصناديق بحلّ أسئلة المراجعة، واجمع بذور الضوء أثناء الحركة.</li></ol>');
      return;
    }
    if (action === "reset-dialog") {
      showModal('<h2>مَسْحُ التَّقَدُّمِ</h2><p>إذا مسحت تقدّمك، ستعود إلى المحطّة الأولى وتبدأ حديقتك من جديد.</p><button class="button warn" type="button" data-action="reset-confirm">امْسَحِ التَّقَدُّمَ</button><button class="button ghost" type="button" data-action="close">إِلْغَاءٌ</button>');
      return;
    }
    if (action === "reset-confirm") {
      state = { records: {}, cursors: {}, seeds: {}, boosts: 0, effects: state.effects };
      streak = 0;
      LughatiAdventure.clearPositions();
      save();
      dialog.close();
      if (location.hash === "#map") renderRoute(true);
      else location.hash = "map";
      return;
    }
    if (action === "close") {
      dialog.close();
      return;
    }
    if (action === "guide") {
      LughatiAdventure.go(button.dataset.goal);
      return;
    }
    if (action === "travel") {
      LughatiAdventure.go(main.querySelector("#travel-stop").value);
      return;
    }
    if (action === "use") {
      LughatiAdventure.use();
      return;
    }
    if (action === "boost") {
      LughatiAdventure.boost();
      return;
    }
    if (action === "fullscreen") {
      toggleFullscreen();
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


  function finishDrag(event, cancelled = false) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const activeDrag = drag;
    drag = null;
    activeDrag.ghost?.remove();
    activeDrag.drop?.classList.remove("drag-ready");
    if (!activeDrag.ghost || cancelled) return;
    suppressChipClick = true;
    setTimeout(() => { suppressChipClick = false; }, 0);
    if (!activeDrag.drop || !current || current.submitted) return;
    if (activeDrag.drop.dataset.drop === "order") {
      current.ordered.push(activeDrag.index);
      refreshAnswer(`[data-unorder="${activeDrag.index}"]`);
    } else {
      current.placements[activeDrag.index] = Number(activeDrag.drop.dataset.drop);
      current.item = null;
      refreshAnswer(`[data-unsort="${activeDrag.index}"]`);
    }
    playSound(true, "place");
  }

  main.addEventListener("pointerdown", event => {
    const tile = event.target.closest("[data-order], [data-sortitem]");
    if (!tile || current?.submitted || drag || event.button !== 0) return;
    drag = {
      tile, pointer: event.pointerId,
      index: Number(tile.dataset.order ?? tile.dataset.sortitem),
      x: event.clientX, y: event.clientY, ghost: null, drop: null
    };
    tile.setPointerCapture(event.pointerId);
  });

  main.addEventListener("pointermove", event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (!drag.ghost && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 9) return;
    if (!drag.ghost) {
      drag.ghost = document.createElement("span");
      drag.ghost.className = "drag-ghost";
      drag.ghost.setAttribute("aria-hidden", "true");
      drag.ghost.textContent = drag.tile.textContent;
      document.body.append(drag.ghost);
    }
    drag.ghost.style.left = event.clientX + "px";
    drag.ghost.style.top = event.clientY + "px";
    drag.drop?.classList.remove("drag-ready");
    drag.drop = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-drop]") || null;
    drag.drop?.classList.add("drag-ready");
  });

  main.addEventListener("pointerup", finishDrag);
  main.addEventListener("pointercancel", event => finishDrag(event, true));
  main.addEventListener("click", event => {
    if (!suppressChipClick || !event.target.closest(".draggable-chip")) return;
    event.stopPropagation();
    event.preventDefault();
  }, true);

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

  function toggleFullscreen() {
    if (!main.querySelector(".game-view") || current) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  window.addEventListener("keydown", event => {
    if (event.key.toLowerCase() === "f" && !event.repeat && !dialog.open && !event.target.closest?.("input,textarea,select")) toggleFullscreen();
  });
  window.addEventListener("hashchange", () => renderRoute(true));
  window.addEventListener("resize", () => {
    if (main.querySelector(".garden-art")) drawGarden();
  });

  window.render_game_to_text = () => JSON.stringify({
    screen: screen.name,
    world: LughatiAdventure.snapshot(),
    seeds: Object.keys(state.seeds).length,
    charge: lightCharge(),
    station: screen.id || activeStation().id,
    completedStations: completedStations(),
    stars: stars(),
    openStations: stations.filter(station => isOpen(station.id)).map(station => station.id),
    activity: current ? {
      pack: current.pack.index,
      number: current.index + 1, total: stageQuestions.get(current.stageId).length,
      type: current.question.kind, prompt: current.question.prompt,
      choices: current.question.options || current.question.items || current.question.bank || [],
      submitted: current.submitted, status: main.querySelector("#feedback")?.textContent || ""
    } : null
  });

  window.advanceTime = milliseconds => {
    LughatiAdventure.steps(milliseconds);
    const frames = Math.min(60, Math.ceil(milliseconds / (1000 / 60)));
    for (let index = 0; index < frames && effects; index++) paintEffects();
  };

  renderRoute();
})();
