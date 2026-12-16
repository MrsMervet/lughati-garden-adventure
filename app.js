(() => {
  "use strict";

  const { stations, stories, questions, finalIds } = window.LUGHATI;
  const questionById = new Map(questions.map(question => [question.id, question]));
  const stageQuestions = new Map(stations.map(station => [
    station.id,
    station.id === "final" ? finalIds.map(id => questionById.get(id)) : questions.filter(question => question.stage === station.id)
  ]));
  const main = document.querySelector("#main");
  const dialog = document.querySelector("#modal");
  const modalContent = document.querySelector("#modal-content");
  const soundButton = document.querySelector("#sound-toggle");
  const ar = new Intl.NumberFormat("ar-SA");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const letters = ["أ", "ب", "ج", "د"];
  const kinds = {
    write: "أَكْتُبُ", gaps: "أُكْمِلُ", pick: "أَخْتَارُ", sort: "أُصَنِّفُ",
    order: "أُرَتِّبُ", remove: "أَحْذِفُ", open: "أُعَبِّرُ", dictation: "أَسْمَعُ وَأَكْتُبُ", handwriting: "أُجَوِّدُ خَطِّي"
  };

  let drag = null;
  let suppressChipClick = false;
  let screen = { name: "map" };
  let current = null;
  let effects = null;
  let effectFrame = 0;
  let audioContext = null;
  let dictationPlayer = null;

  const worlds = {
    girls: {name:"مملكة الأحلام", group:"عالم البنات", start:"ابدئي مغامرتكِ", hero:["نورة","جنى","ريم"],
      prize:"جوهرة", stages:["قصر القراءة","وادي الكلمات","حديقة الأساليب","جزيرة القواعد","كهف الإملاء","التحدّي الملكي"]},
    boys: {name:"مغامرة الفضاء", group:"عالم الأولاد", start:"ابدأ مغامرتك", hero:["فوّاز","عمر","زياد"],
      prize:"قطعة للمركبة", stages:["كوكب القراءة","كوكب الكلمات","مجرّة الأساليب","محطّة القواعد","قمر الإملاء","تحدّي المجرّة"]}
  };
  const items = [["🌟","نجمة لامعة",10],["🎧","سمّاعات",20],["🦋","فراشة",25],["⚡","برق",30],["👑","تاج",40],["🛸","طبق طائر",50]];
  const sky = document.querySelector("#sky");
  const fallback = new Map();
  let world, storageKey, player, avatarIndex, flight;
  let state = blank(), streak = 0;
  function blank(){
    return {records:{},cursors:{},coins:0,owned:[],wear:-1,effects:true,streak:0,boxes:[]};
  }
  function read(key){
    try {return JSON.parse(fallback.get(key) ?? localStorage.getItem(key) ?? "null")}
    catch {return null}
  }
  function save(){
    if (!storageKey) return;
    state.streak = streak;
    const data = JSON.stringify(state);
    try {localStorage.setItem(storageKey,data); fallback.delete(storageKey)}
    catch {fallback.set(storageKey,data); document.querySelector("#storage-alert").hidden=false}
  }
  function keyFor(name){
    return "lughati-heroes-v2/"+world+"/"+name.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
  }
  const girl=()=>world==="girls";
  const title=id=>worlds[world].stages[stations.findIndex(s=>s.id===id)];
  function avatar(n=state.avatar,wear=state.wear){
    return `<span class="avatar" style="--col:${n*50}%;--row:${girl()?0:100}%">${items[wear]?`<i>${items[wear][0]}</i>`:""}</span>`;
  }
  function actionsHeader(){
    soundButton.setAttribute("aria-pressed",String(state.effects));
    soundButton.innerHTML=`<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/>${state.effects?'<path d="M16 8q4 4 0 8M19 5q7 7 0 14"/>':'<path d="m16 10 5 5m0-5-5 5"/>'}</svg>`;
    document.querySelector("#profile").innerHTML=player?
      `<button class="identity" data-action="player" title="ملفي وتغيير اللاعب">${avatar()}<b>${esc(player)}</b> ▾</button>
      <button class="wallet" data-action="shop" aria-label="المتجر، ${state.coins} عملة"><i class="coin">★</i>${ar.format(state.coins)} <small>المتجر</small></button>`
      :world?'<a class="pill" href="#home">→ العالمان</a>':'<span class="grade">الصَّفُّ الثَّالِثُ الابْتِدَائِيُّ</span>';
  }
  function welcome(){
    screen={name:"home"};
    main.innerHTML=`<section class="welcome">
      <h1 class="logo">أبطال <span>لُغَتي</span></h1>
      <div class="byline" aria-label="إعداد المعلّمة ميرفت أمين">
        <span class="by-orn" aria-hidden="true"></span>
        <span class="by-text"><small>إِعْدَادُ الْمُعَلِّمَةِ</small><strong>ميرفت أمين</strong></span>
        <span class="by-orn" aria-hidden="true"></span>
      </div>
      <div class="portals">${Object.entries(worlds).map(([id,w])=>`
        <a class="portal ${id}" href="#join/${id}">
          <span class="scene"></span><span class="flag">${w.group}</span>
          <span class="world-label">${w.name}</span>
          <span class="launch">${w.start} <b>←</b></span>
        </a>`).join("")}</div></section>`;
  }
  function join(){
    screen={name:"join"};
    const w=worlds[world];
    avatarIndex=0;
    main.innerHTML=`<form id="join" class="panel">
      <h1>${w.name}</h1><p>${girl()?"اختاري بطلتكِ":"اختر بطلك"}</p>
      <div class="portraits">${w.hero.map((name,i)=>`<button type="button" data-hero="${i}" aria-pressed="${!i}">${avatar(i,-1)}${name}</button>`).join("")}</div>
      <label for="name">اسمي في اللعبة</label>
      <input id="name" class="answer-input" autocomplete="off" required maxlength="32" placeholder="أكتب اسمي هنا">
      <p class="hint">يُحفظ التقدّم بهذا الاسم في هذا القسم على نفس المتصفّح. استخدم اسمًا مميّزًا أو لقبًا.</p>
      <button class="button" type="submit">${w.start} ←</button></form>`;
    const form=main.querySelector("form"), input=form.querySelector("input");
    input.oninput=()=>{
      input.setCustomValidity("");
      const existing=read(keyFor(input.value));
      if(existing) selectHero(existing.avatar);
      form.querySelector("[type=submit]").textContent=existing?"أُكْمِلُ مُغَامَرَتِي ←":w.start+" ←";
    };
    form.onsubmit=e=>{
      e.preventDefault();
      const name=input.value.trim().replace(/\s+/g," ");
      if(!/[\p{L}\p{N}]/u.test(name)){
        input.setCustomValidity("أكتب اسمي أولًا"); input.reportValidity();return;
      }
      login(name,avatarIndex);
      location.hash="map";
      playSound(true,"portal");
    };
  }
  function selectHero(n){
    avatarIndex=n;
    main.querySelectorAll("[data-hero]").forEach((el,i)=>el.setAttribute("aria-pressed",String(i===n)));
  }
  function login(name,n){
    player=name; storageKey=keyFor(name);
    const old=read(storageKey);
    state={...blank(),effects:state.effects,...old,avatar:n??old?.avatar??0};
    streak=state.streak;
    save();
    try{sessionStorage.setItem("heroes-active",JSON.stringify([world,name]))}catch{}
  }
  function signOut(){
    storageKey=player=world=null;
    state={...blank(),effects:state.effects}; streak=0;
    try{sessionStorage.removeItem("heroes-active")}catch{}
  }
  function showPlayer(){
    showModal(`<h2>${esc(player)}</h2><p>${worlds[world].name} · ${ar.format(completedStations())} من ٦ مراحل</p>
      <button class="button" data-action="logout">تغيير اللاعب</button>
      ${read("lughati-garden-v1")?.records && !Object.keys(state.records).length ? '<button class="button ghost" data-action="import">استيراد تقدّمي من الحديقة</button>':""}
      <button class="button ghost" data-action="reset-dialog">بدء الرحلة من جديد</button>`);
  }
  function shop(){
    showModal(`<h2>متجر الأبطال</h2><p>رصيدي ${ar.format(state.coins)} عملة ذهبية</p><div class="store">${items.map(([icon,name,cost],i)=>{
      const own=state.owned.includes(i);
      return `<button data-buy="${i}" ${!own&&state.coins<cost?"disabled":""}><span>${icon}</span>${name}<b>${own?(i===state.wear?"خلع":"ارتداء"):`شراء · ${ar.format(cost)} 🪙`}</b></button>`;
    }).join("")}</div><p class="hint">تظهر الزينة بجوار شخصيتك. الشراء بعملات اللعبة فقط.</p>`);
  }
  function renderMap(){
    screen={name:"map"};
    const count=completedStations();
    main.innerHTML=`<section class="map-view">
      <h1 class="game-title">${worlds[world].name}</h1>
      <div class="collection">${girl()?"👑 جواهر التاج":"🚀 أجزاء المركبة"} <span>${Array.from({length:6},(_,i)=>`<i class="${i<count?"got":""}">${girl()?"◆":"★"}</i>`).join("")}</span> ${ar.format(count)} / ٦</div>
      <div class="trail">
        <svg class="path" viewBox="0 0 1000 480" preserveAspectRatio="none" aria-hidden="true"><path d="M840 112 Q680 230 500 112 T160 112 Q5 238 160 350 Q330 470 500 350 T840 350"/></svg>
        ${stations.map(({id},i)=>{
          const done=stageComplete(id),open=isOpen(id);
          const icon=(girl()?[0,1,1,2,2,0]:[0,1,2,1,0,2])[i];
          return `<button type="button" data-stage="${id}" class="stop ${done?"complete":open?"active":"locked"}" ${open?"":"disabled"}>
            <span class="island" style="--col:${icon*50}%;--row:${girl()?0:100}%;--hue:${[0,0,65,110,0,-40][i]}deg"></span>
            <strong>${done?(state.boxes.includes(id)?"✓":"🎁"):open?ar.format(i+1):"🔒"}</strong>
            <span class="stop-name">${title(id)}</span>
            ${open&&!done?`<small>${stageProgress(id)?`أُكْمِلُ · ${ar.format(stageProgress(id))} من ${ar.format(stageQuestions.get(id).length)}`:"أَلْعَبُ الآنَ"}</small>`:""}
          </button>`;
        }).join("")}
      </div>
      ${count===6?'<a class="button" href="#done/final">شهادتي 🏆</a>':""}
    </section>`;
  }
  function travel(button){
    if(flight)return;
    const dest=button.getBoundingClientRect(), from=document.querySelector(".identity .avatar").getBoundingClientRect();
    const token=document.createElement("div"); token.className="travel";
    token.innerHTML=avatar();
    document.body.append(token);
    const x=dest.left+dest.width/2-29,y=dest.top+dest.height/2-38;
    const anim=token.animate([{left:from.left+"px",top:from.top+"px"},{left:(x+from.left)/2+"px",top:(y*.25)+"px",scale:1.5},{left:x+"px",top:y+"px"}],{duration:reduceMotion.matches?0:760,easing:"ease-in-out",fill:"forwards"});
    flight=anim;playSound(true,"portal");
    anim.onfinish=()=>{token.remove();flight=null;const id=button.dataset.stage;location.hash=(stageComplete(id)&&!state.boxes.includes(id)?"done/":"play/")+id};
    anim.oncancel=()=>token.remove();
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


  function challengeType(question){
    if(question.kind==="pick")return ["balloon","fish","target"][current.index%3];
    return question.kind;
  }
  function challengeName(question){
    return {balloon:"فَرْقَعَةُ الْبَالُونَاتِ",fish:"صَيْدُ الْكَلِمَاتِ",target:"إِصَابَةُ الْهَدَفِ",sort:"السِّلَالُ الذَّكِيَّةُ",order:"أُرَكِّبُ الْجُمْلَةَ",open:"الْكَاتِبُ الصَّغِيرُ"}[challengeType(question)]||kinds[question.kind];
  }
  function playStage(id){
    screen={name:"challenge",id};
    const list=stageQuestions.get(id);
    const pending=i=>!state.records[recordKey(id,list[i].id)];
    const saved=state.cursors[id];
    const start=list[saved]&&pending(saved)?saved:Math.max(0,list.findIndex((_,i)=>pending(i)));
    const pack={index:0,indexes:list.map((_,i)=>i)};
    startQuestion(id,start,stageComplete(id),pack);
  }
  function summary(id){
    screen={name:"done",id};
    const last=id==="final", closed=!state.boxes.includes(id);
    const w=worlds[world];
    main.innerHTML=`<section class="panel result">
      <div class="prize ${closed?"bounce":last?(girl()?"crown":"rocket"):""}">${closed?"🎁":last?(girl()?"👑":"🚀"):(girl()?"💎":"⚙️")}</div>
      <h1>${closed?`اكتملت مرحلة ${title(id)}!`:last?(girl()?"اكتمل تاج المملكة!":"انطلقت المركبة!"):`حصلت على ${w.prize}!`}</h1>
      <p>${esc(player)}، ${closed?"مفاجأة جديدة بانتظارك":last?"أنجزت جميع المهمّات الثمانين في رحلة لُغَتي.":`أنجزت ${ar.format(completedStations())} من ٦ مراحل`}</p>
      ${closed?'<button class="button gold" data-action="box">أفتح صندوقي</button>':
        `${last?'<button class="button" data-action="certificate">تحميل شهادة الإنجاز ↓</button>':`<a href="#play/${activeStation().id}" class="button">المرحلة التالية ←</a>`}`}
      <a class="text-button" href="#map">خريطة المغامرة</a>
    </section>`;
    celebrate(80);playSound(true,"portal");
  }
  async function certificate(){
    const name=player, kingdom=worlds[world].name, pink=girl();
    const canvas=document.createElement("canvas");canvas.width=1800;canvas.height=1270;
    const ctx=canvas.getContext("2d");
    await document.fonts.ready;
    const ink="#243374", hue=pink?"#aa2385":"#1c62c7";
    const grad=ctx.createLinearGradient(0,0,1800,1270);
    grad.addColorStop(0,hue);grad.addColorStop(1,pink?"#8156ed":"#00ccec");
    ctx.fillStyle=grad;ctx.fillRect(0,0,1800,1270);
    ctx.fillStyle="#fffdf4";ctx.beginPath();ctx.roundRect(44,44,1712,1182,44);ctx.fill();
    ctx.strokeStyle="#e9aa33";ctx.lineWidth=8;ctx.strokeRect(80,80,1640,1110);
    ctx.direction="rtl";ctx.textAlign="center";
    function line(text,y,size,color=ink,weight=800){
      ctx.font=`${weight} ${size}px Alexandria, sans-serif`;ctx.fillStyle=color;ctx.fillText(text,900,y,1480);
    }
    for(const x of [80,1720])for(const y of [80,1190]){
      ctx.fillStyle="#efad2d";ctx.beginPath();ctx.arc(x,y,32,0,Math.PI*2);ctx.fill();
    }
    line("أبطال لُغَتي",218,64,hue);
    line("شَهَادَةُ إِنْجَازٍ",405,118);
    line(pink?"تُمنح هذه الشهادة للبطلة":"تُمنح هذه الشهادة للبطل",542,48,ink,500);
    line(name,722,105,hue);
    ctx.fillStyle="#e9aa33";ctx.fillRect(440,774,920,5);
    line(`لإتمام جميع مراحل «${kingdom}» بنجاح`,907,54);
    line("مراجعة لغتي  •  الصف الثالث الابتدائي  •  الفصل الدراسي الأول",1032,37,ink,600);
    line(new Intl.DateTimeFormat("ar-EG",{dateStyle:"long"}).format(new Date()),1130,36,hue,600);
    const link=document.createElement("a");link.download=`شهادة أبطال لغتي - ${name}.png`;link.href=canvas.toDataURL();link.click();
  }
  function renderRoute(focus=false){
    if(dialog.open)dialog.close();
    flight?.cancel();flight=null;
    stopDictation();current=null;
    const [page,id]=location.hash.slice(1).split("/");

    if(page==="join" && Object.hasOwn(worlds,id)){signOut();world=id;join()}
    else if(!player||!page||page==="home"){signOut();welcome()}
    else if(page==="play"&&isOpen(id))playStage(id);
    else if(page==="done"&&isOpen(id)&&stageComplete(id))summary(id);
    else renderMap();
    document.body.className=world||"home";
    document.body.dataset.screen=main.dataset.view=screen.name;
    actionsHeader();
    window.scrollTo(0,0);
    if(focus)main.focus({preventScroll:true});
  }
  function handleMenu(button,action){
    const data=button.dataset;
    if(data.hero!==undefined){selectHero(Number(data.hero));playSound(true,"place")}
    else if(data.stage)travel(button);
    else if(data.buy!==undefined){
      const i=Number(data.buy);
      if(!state.owned.includes(i)){
        if(state.coins<items[i][2])return true;
        state.coins-=items[i][2];state.owned.push(i);
      }
      state.wear=state.wear===i?-1:i;save();actionsHeader();shop();playSound(true,"seed");
    }
    else if(action==="box"){
      const id=screen.id;
      if(!state.boxes.includes(id)){state.boxes.push(id);state.coins+=10;save();actionsHeader()}
      summary(id);
      main.querySelector(".result p").insertAdjacentHTML("afterend","<p>مكافأة الصندوق · ١٠ عملات ذهبية</p>");
    }
    else if(action==="certificate")void certificate();
    else if(action==="shop")shop();
    else if(action==="player")showPlayer();
    else if(action==="logout")location.hash="home";
    else if(action==="help")showModal(`<h2>كيف ألعب؟</h2><ol>
      <li>اختر عالمك وشخصيتك واكتب اسمًا مميّزًا. للمتابعة استخدم نفس القسم والاسم والمتصفّح.</li>
      <li>اضغط على المرحلة المضيئة، وافتح القطعة عند الحاجة. يمكنك تكبير الخط وإبقاء النص مفتوحًا أثناء الكتابة.</li>
      <li>إذا لم تجد الحروف العربية في جهازك، اضغط على زرّ «لوحة الحروف العربية» تحت مربّع الإجابة، واكتب بالحروف والتشكيل.</li>
      <li>في الإملاء يمكنك سماع الجملة كاملة أو كلمةً كلمةً. اضغط على رقم الكلمة لتسمعها من جديد، ثم اكتب ما سمعت.</li>
      <li>كل إجابة صحيحة جديدة تمنحك عملتين، وكل خمس إجابات صحيحة متتالية تمنحك خمس عملات إضافية. تُحفظ تدريبات التعبير والخط دون تقييم.</li>
      <li>أَكمِل المرحلة وافتح صندوقك. اضغط على العملات لشراء زينة، أو على اسمك لتغيير اللاعب.</li></ol>`);
    else if(action==="import"){
      const old=read("lughati-garden-v1");
      if(old?.records&&!Object.keys(state.records).length){
        state.records=old.records;state.coins=2*stars();
        save();renderRoute(true);
      }
    }
    else if(action==="reset-dialog")showModal(`<h2>بدء رحلة جديدة؟</h2><p>سيُمسح تقدّم ${esc(player)} وعملاته وزينته في ${worlds[world].name} فقط.</p><button class="button warn" data-action="reset-confirm">مسح تقدّمي</button><button class="button ghost" data-action="close">إلغاء</button>`);
    else if(action==="reset-confirm"){
      state={...blank(),avatar:state.avatar,effects:state.effects};streak=0;save();dialog.close();
      if(location.hash==="#map")renderRoute(true);else location.hash="map";
    }
    else if(action==="close")dialog.close();
    else if(action==="fullscreen")toggleFullscreen();
    else return false;
    return true;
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

  function streakMeter(){
    const filled=streak%5 || (streak?5:0);
    return '<span>مكافأة الخمس</span>'+Array.from({length:5},(_,i)=>'<i class="'+(filled>i?'lit':'')+'">★</i>').join("")+'<b>+٥ 🪙</b>';
  }

  function renderStage() {
    const { stageId, index, question, pack } = current;
    const list = stageQuestions.get(stageId);
    const round = pack.indexes.indexOf(index);
    const previouslyDone = current.record && !current.practice && !current.submitted;

    main.innerHTML = `<section class="challenge-window" aria-labelledby="question-title">
      <div class="challenge-top">
        <div class="challenge-locator">${title(stageId)}</div>
        <a class="challenge-close" href="#map">الخريطة ←</a>
      </div>
      <div class="challenge-content">
        <div class="challenge-meta">
          <span class="kind-tag">${challengeName(question)}</span>
          <div class="challenge-tracker" id="step-list" aria-label="خطوات التحدي">${stepMarkup(list, pack)}</div>
          <span class="question-count">${ar.format(round + 1)} من ${ar.format(pack.indexes.length)}</span>
        </div>
        <div class="streak" id="streak">${streakMeter()}</div>
        <section class="question-pane kind-${question.kind}" aria-labelledby="question-title">
          <h2 class="question-title" id="question-title" tabindex="-1">${esc(question.prompt)}</h2>
          ${readingTools(question)}
          ${question.context ? `<p class="question-context">${esc(question.context)}</p>` : ""}
          ${question.image ? `<img class="question-picture" src="${esc(question.image)}" alt="${question.id.endsWith("play") ? "طفلتان تلعبان قرب خيمة في الحديقة" : "أطفال يتعاونون في غرس شتلة"}">` : ""}
          <div class="question-content" id="answer-area">${previouslyDone ? "" : answerMarkup()}</div>
          <div class="kbd-zone" id="kbd-zone"></div>
          <div class="feedback${previouslyDone ? " info" : ""}" id="feedback" role="status" aria-live="polite">${previouslyDone ? "سبق أن أتممت هذه المهمّة." : ""}</div>
          <div class="question-footer">
            ${previouslyDone ? '<button class="button check-button" type="button" data-action="next">التَّالِي <span class="arrow" aria-hidden="true">←</span></button><button type="button" class="button ghost" data-action="practice">أُحَاوِلُ مِنْ جَدِيدٍ</button>' : `<button class="button check-button" type="button" data-action="check">${question.kind === "open" || question.kind === "handwriting" ? "أَحْفَظُ إِجَابَتِي" : "أَتَحَقَّقُ"} <span aria-hidden="true">✓</span></button>`}
            ${round > 0 ? '<button class="text-button" type="button" data-action="prev">السَّابِقُ</button>' : ""}
            ${previouslyDone ? "" : '<button class="text-button defer-button" type="button" data-action="defer">أَحُلُّهَا لاحِقًا</button>'}
          </div>
        </section>
      </div>
    </section>`;
    mountAnswer();
    centerStep();
  }

  function centerStep(){
    const steps=main.querySelector("#step-list"),active=steps.querySelector(".current");
    if(active)steps.scrollLeft+=active.getBoundingClientRect().left-steps.getBoundingClientRect().left+(active.offsetWidth-steps.clientWidth)/2;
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
      case "dictation": return dictationMarkup(question);
      case "pick": return `<div class="choice-list ${challengeType(question)}">${question.options.map((option, index) => `<button class="choice" type="button" data-option="${index}" aria-pressed="${current.selected === index}"><span aria-hidden="true">${letters[index]}</span>${esc(option)}</button>`).join("")}</div>`;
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
    syncKeyboard();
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
    if(style==="wrong"||style==="info")box.scrollIntoView({block:"nearest"});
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
    stopDictation();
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
      streak = 0; save();
      main.querySelector("#streak").innerHTML=streakMeter();
      main.querySelector(".challenge-window")?.animate([
        { transform: "translateX(0)" }, { transform: "translateX(6px)" },
        { transform: "translateX(-6px)" }, { transform: "translateX(0)" }
      ], reduceMotion.matches ? 0 : 220);
      const retries = (current.retries || 0) + 1;
      current.retries = retries;
      const reminder = retries > 1 && question.story ? " يمكنك الرجوع إلى النص." : "";
      feedback((girl()?"جرّبي مرّةً أخرى.":"جرّب مرّةً أخرى.") + reminder, "wrong");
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
    let reward=0;
    if(earned && result!=="saved"){
      streak++;
      reward=streak%5===0?7:2;
      state.coins+=reward;
    }
    save();
    actionsHeader();
    if(result==="saved")feedback("حُفِظَ التَّدْرِيبُ ✓","ok");
    else {
      feedback((girl()?"أَحْسَنْتِ!":"أَحْسَنْتَ!")+(reward===7?" مكافأة خمس إجابات متتالية! +٧ عملات":reward?" +٢ 🪙":" إجابة صحيحة"),"ok");
      main.querySelector(".challenge-window").classList.add("challenge-victory");
      document.querySelector(".identity .avatar").classList.add("cheer");
    }
    if (earned) celebrate(stageComplete(stageId) ? 45 : 16);
    playSound(true);
    main.querySelectorAll("#answer-area button:not(.studio-player button), #answer-area input, #answer-area textarea").forEach(control => {
      control.disabled = true;
    });
    closeKeyboard(true);
    main.querySelector("#streak").innerHTML=streakMeter();
    const check = main.querySelector(".check-button");
    check.dataset.action = "next";
    check.innerHTML = 'التَّالِي <span class="arrow" aria-hidden="true">←</span>';
    check.focus({ preventScroll: true });
    main.querySelector(".defer-button")?.remove();
    const rounds = stageQuestions.get(stageId);
    const pack = current.pack;
    const partDone = pack.indexes.every(i => state.records[recordKey(stageId, rounds[i].id)]);
    if (partDone && (!current.practice||current.index===rounds.length-1)) check.firstChild.textContent = state.boxes.includes(stageId)?"النتيجة ":"صندوق المفاجآت ";
    main.querySelector("#step-list").innerHTML = stepMarkup(rounds, pack);
    centerStep();
    main.querySelector(".question-footer").scrollIntoView({block:"nearest"});
  }

  function nextQuestion(deferred = false) {
    const { index, stageId, pack } = current;
    const rounds = stageQuestions.get(stageId);
    const pending = pack.indexes.filter(candidate => !state.records[recordKey(stageId, rounds[candidate].id)]);
    if (!pending.length) {
      if(current.practice&&index+1<rounds.length){moveQuestion(index+1,true);return}
      location.hash="done/"+stageId;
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
    startQuestion(current.stageId, index, practice||stageComplete(current.stageId), current.pack);
    window.scrollTo({ top: 0, behavior: "instant" });
    main.querySelector("#question-title")?.focus({ preventScroll: true });
  }

  function showModal(content) {
    stopDictation();
    modalContent.innerHTML = content;
    modalContent.querySelector("h2").id = "modal-title";
    dialog.showModal();
  }

  function readingTools(q) {
    const story=stories[q.story];
    if(!story && !q.guide)return "";
    const name=story?"أَقْرَأُ الْقِطْعَةَ":"أَسْتَعِينُ بِتَلْمِيحٍ";
    const note=q.supplement && window.LUGHATI.supplements[q.supplement];
    return `<div class="reading-tools">
      <button type="button" class="story-button" data-action="story" aria-expanded="false" aria-controls="reading-panel">
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14"/></svg>
        <span>${name}</span><b aria-hidden="true">⌄</b>
      </button>
      ${note?'<span class="with-note">مع فقرة مُكمِّلة</span>':""}
    </div>
    <section class="reading-panel" id="reading-panel" aria-labelledby="reader-title" hidden>
      <div class="reader-bar"><h3 id="reader-title">${esc(story?.title||"أُفَكِّرُ ثُمَّ أَكْتُبُ")}</h3>
        <button data-action="enlarge" type="button" aria-label="تكبير خط القراءة" aria-pressed="false">ع+</button>
        <button data-action="story" class="close-reader" type="button" aria-label="إخفاء القطعة">×</button>
      </div>
      <div class="reading-page" tabindex="0" role="region" aria-label="نص القراءة">
        ${note?`<aside><strong>${q.supplement==="dates"?"تَلْمِيحٌ مِنَ الْقِصَّةِ":"فِقْرَةٌ مُكَمِّلَةٌ مِنْ وَرَقَةِ الْمُرَاجَعَةِ"}</strong><p>${esc(note)}</p></aside>`:""}
        ${note?'<h4>نَصُّ الْقِرَاءَةِ</h4>':""}
        ${(story?.paragraphs||[q.guide]).map(p=>`<p>${esc(p)}</p>`).join("")}
      </div>
    </section>`;
  }

  function toggleReading(){
    const panel=main.querySelector("#reading-panel"),toggle=main.querySelector(".story-button");
    if(!panel)return;
    const open=panel.hidden;
    panel.hidden=!open;
    toggle.setAttribute("aria-expanded",String(open));
    toggle.querySelector("span").textContent=open?(current.question.story?"أُخْفِي الْقِطْعَةَ":"أُخْفِي التَّلْمِيحَ"):(current.question.story?"أَقْرَأُ الْقِطْعَةَ":"أَسْتَعِينُ بِتَلْمِيحٍ");
    if(open)panel.scrollIntoView({block:"nearest"});
    else toggle.focus({preventScroll:true});
  }

  function dictationMarkup(q){
    return `<div class="studio-player">
      <div class="studio-line">
        <button type="button" class="dictation-action" data-action="audio">▶ أَسْتَمِعُ إِلَى الْجُمْلَةِ</button>
        <button type="button" data-action="slower" aria-pressed="false">بِبُطْءٍ</button>
      </div>
      <div class="word-line">
        <button type="button" data-action="sequence">▶ كَلِمَةً كَلِمَةً</button>
        <div class="word-keys">${q.clips.map((_,i)=>`<button type="button" data-action="word" data-word="${i}" aria-label="سماع الكلمة رقم ${ar.format(i+1)}">${ar.format(i+1)}</button>`).join("")}</div>
      </div>
      <p class="listen-note" role="status">أَضْغَطُ عَلَى رَقْمِ الْكَلِمَةِ لِأَسْمَعَهَا مَرَّةً أُخْرَى.</p>
    </div>
    <label><span class="question-instruction">أَكْتُبُ مَا سَمِعْتُ.</span><textarea id="answer-text" class="answer-input" rows="2" maxlength="320" autocomplete="off" spellcheck="false"></textarea></label>`;
  }

  /* On-screen Arabic keyboard, for devices without an Arabic layout */
  const KEY_ROWS=[
    ["ض","ص","ث","ق","ف","غ","ع","ه","خ","ح","ج"],
    ["ش","س","ي","ب","ل","ا","ت","ن","م","ك","ط"],
    ["ذ","ء","ؤ","ر","ى","ة","و","ز","ظ","د"],
    ["أ","إ","آ","ئ","ـ","،","؛","؟","!",":","."]
  ];
  const MARKS=[["\u064E","فَتْحَة"],["\u064F","ضَمَّة"],["\u0650","كَسْرَة"],["\u0652","سُكُون"],["\u0651","شَدَّة"],["\u064B","تَنْوِينُ فَتْحٍ"],["\u064C","تَنْوِينُ ضَمٍّ"],["\u064D","تَنْوِينُ كَسْرٍ"]];
  let kbdOpen=false,kbdMarks=false,kbdField=null;
  const typable=()=>[...main.querySelectorAll("#answer-area textarea:not([disabled]), #answer-area input[type=text]:not([readonly]):not([disabled])")];

  function syncKeyboard(){
    const zone=main.querySelector("#kbd-zone");
    if(!zone)return;
    const fields=typable();
    if(!fields.length||current?.submitted){zone.innerHTML="";kbdField=null;return}
    if(!fields.includes(kbdField))kbdField=fields[0];
    renderKeyboard();
  }

  function renderKeyboard(){
    const zone=main.querySelector("#kbd-zone");
    if(!zone)return;
    typable().forEach(f=>{if(kbdOpen)f.setAttribute("inputmode","none");else f.removeAttribute("inputmode")});
    zone.innerHTML=`<button type="button" class="kbd-toggle" data-action="kbd" aria-expanded="${kbdOpen}" aria-controls="kbd-panel">
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h1M10 9h1M14 9h1M18 9h0M6 12h1M10 12h1M14 12h1M18 12h0M8 15h8" stroke-linecap="round"/></svg>
        <span>${kbdOpen?"أُخْفِي لَوْحَةَ الْحُرُوفِ":"لَوْحَةُ الْحُرُوفِ الْعَرَبِيَّةِ"}</span>
      </button>
      ${kbdOpen?`<div class="kbd-panel" id="kbd-panel" role="group" aria-label="لوحة الحروف العربية" dir="rtl">
        ${KEY_ROWS.map(row=>`<div class="kbd-row">${row.map(k=>`<button type="button" class="key" data-action="key" data-key="${esc(k)}">${esc(k)}</button>`).join("")}</div>`).join("")}
        ${kbdMarks?`<div class="kbd-row marks">${MARKS.map(([m,n])=>`<button type="button" class="key mark" data-action="key" data-key="${m}" aria-label="${n}" title="${n}">ـ${m}</button>`).join("")}</div>`:""}
        <div class="kbd-row tools">
          <button type="button" class="key wide back" data-action="key" data-key="back" aria-label="حذف حرف">⌫ حَذْفٌ</button>
          <button type="button" class="key space" data-action="key" data-key=" " aria-label="مسافة">مَسَافَةٌ</button>
          <button type="button" class="key wide" data-action="kbd-marks" aria-pressed="${kbdMarks}">تَشْكِيلٌ</button>
        </div>
      </div>`:""}`;
  }

  function toggleKeyboard(){
    kbdOpen=!kbdOpen;
    renderKeyboard();
    if(kbdOpen){main.querySelector("#kbd-panel")?.scrollIntoView({block:"nearest",behavior:"smooth"});kbdField?.focus({preventScroll:true})}
  }

  function closeKeyboard(clear){
    typable().forEach(f=>f.removeAttribute("inputmode"));
    const zone=main?.querySelector("#kbd-zone");
    if(clear&&zone)zone.innerHTML="";
    kbdField=null;
  }

  function typeKey(key){
    const field=kbdField&&main.contains(kbdField)&&!kbdField.disabled?kbdField:typable()[0];
    if(!field)return;
    const start=field.selectionStart??field.value.length,end=field.selectionEnd??field.value.length;
    let value=field.value,caret=start;
    if(key==="back"){
      if(start!==end)value=value.slice(0,start)+value.slice(end);
      else if(start>0){value=value.slice(0,start-1)+value.slice(start);caret=start-1}
    }else{
      const max=Number(field.maxLength)>0?field.maxLength:400;
      if(value.length-(end-start)+key.length>max)return;
      value=value.slice(0,start)+key+value.slice(end);caret=start+key.length;
    }
    field.value=value;
    field.focus({preventScroll:true});
    field.setSelectionRange(caret,caret);
    field.dispatchEvent(new Event("input",{bubbles:true}));
    kbdField=field;
  }

  function stopDictation() {
    const run=dictationPlayer;
    if(!run)return;
    dictationPlayer=null;
    clearTimeout(run.timer);
    run.audio.onended=run.audio.onerror=null;
    run.audio.pause();
    run.control.textContent=run.label;
    run.control.removeAttribute("aria-pressed");
    run.box.querySelectorAll(".playing").forEach(el=>el.classList.remove("playing"));
    run.box.querySelector(".listen-note").textContent=run.hint;
  }

  async function playDictation(control) {
    const q=current.question,box=control.closest(".studio-player");
    if(!box||q.kind!=="dictation")return;
    const action=control.dataset.action;
    if(action==="slower"){
      current.slow=!current.slow;
      control.setAttribute("aria-pressed",String(current.slow));
      if(dictationPlayer)dictationPlayer.audio.playbackRate=current.slow ? 0.78 : 1;
      return;
    }
    const again=dictationPlayer?.control===control;
    stopDictation();
    if(again)return;
    const audio=new Audio(),note=box.querySelector(".listen-note");
    const run={audio,control,box,label:control.textContent,hint:note.textContent};
    dictationPlayer=run;
    if(action!=="word")control.textContent="■ إِيقَافٌ";
    control.setAttribute("aria-pressed","true");
    const fail=()=>{
      if(dictationPlayer!==run)return;
      stopDictation();
      note.textContent="تعذّر تشغيل الصوت. أُحاول مرّةً أخرى.";
    };
    let index=Number(control.dataset.word||0);
    function start(){
      if(dictationPlayer!==run)return;
      const sentence=action==="audio";
      box.querySelectorAll(".playing").forEach(el=>el.classList.remove("playing"));
      if(!sentence)box.querySelector(`[data-word="${index}"]`).classList.add("playing");
      note.textContent=sentence?"أُصْغِي إِلَى الْجُمْلَةِ…":`الْكَلِمَةُ ${ar.format(index+1)} مِنْ ${ar.format(q.clips.length)}`;
      audio.src=sentence?q.audio:q.clips[index];
      audio.playbackRate=current.slow ? 0.78 : 1;
      audio.play().catch(fail);
    }
    audio.onerror=fail;
    audio.onended=()=>{
      if(dictationPlayer!==run)return;
      if(action==="sequence"&&++index<q.clips.length)run.timer=setTimeout(start,current.slow?900:500);
      else stopDictation();
    };
    start();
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
    const colors = ["#ffcc1c","#27e5bd","#f92082","#9732ff","#17bcff"];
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

    if(handleMenu(button,action))return;
    if(!current)return;
    const { question } = current;
    if (button.dataset.step !== undefined) {
      moveQuestion(Number(button.dataset.step));
      return;
    }
    if (action==="story"){toggleReading();return}
    if (action==="kbd"){toggleKeyboard();return}
    if (action==="kbd-marks"){kbdMarks=!kbdMarks;renderKeyboard();return}
    if (action==="key"){typeKey(button.dataset.key);return}
    if (action==="enlarge"){
      const large=main.querySelector(".reading-page").classList.toggle("large");
      button.setAttribute("aria-pressed",String(large));
      button.textContent=large?"ع−":"ع+";
      return;
    }
    if(["audio","sequence","word","slower"].includes(action)){void playDictation(button);return}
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
          current.selected = index;playSound(true,"place");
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

  main.addEventListener("mousedown", event => {
    if (event.target.closest(".kbd-panel .key")) event.preventDefault();
  });

  main.addEventListener("focusin", event => {
    if (event.target.matches?.("#answer-area textarea, #answer-area input[type=text]:not([readonly])")) kbdField = event.target;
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

    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  window.addEventListener("keydown", event => {
    if(event.key==="Escape" && !dialog.open && main.querySelector("#reading-panel:not([hidden])"))toggleReading();
    if (event.key.toLowerCase() === "f" && !event.repeat && !dialog.open && !event.target.closest?.("input,textarea,select")) toggleFullscreen();
  });
  window.addEventListener("hashchange", () => renderRoute(true));

  window.render_game_to_text=()=>JSON.stringify({
    screen:screen.name,world,player,avatar:state.avatar,coins:state.coins,streak,
    completedStations:completedStations(),station:screen.id, openStages:stations.filter(s=>isOpen(s.id)).map(s=>s.id),
    activity:current?{id:current.question.id,number:current.index+1,type:challengeType(current.question),prompt:current.question.prompt,
      choices:current.question.options||current.question.items||current.question.bank,selected:current.selected,submitted:current.submitted,status:main.querySelector("#feedback")?.textContent}:null
  });
  window.advanceTime=ms=>{
    if(flight)flight.currentTime+=ms;
    for(let i=0;i<Math.min(60,ms/16)&&effects;i++)paintEffects();
  };
  document.querySelector(".skip-link").onclick=e=>{e.preventDefault();main.focus()};
  sky.innerHTML=Array.from("أبجهرلغيتس", (letter,i)=>`<i style="left:${[7,87,13,91,3,83,20,76,5,93][i]}%;top:${[20,13,71,53,49,84,10,7,90,77][i]}%;animation-delay:-${i*1.3}s">${letter}</i>`).join("");
  try{
    const [w,name]=JSON.parse(sessionStorage.getItem("heroes-active"));
    if(Object.hasOwn(worlds,w)&&name){world=w;login(name)}
  }catch{}
  renderRoute();
})();
